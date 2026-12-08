import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

interface LiturgyPassage {
  citation: string;
  heading?: string;
  text: string;
  response?: string;
}

interface DailyLiturgyResponse {
  date: string;
  season: string;
  liturgicalTitle: string;
  liturgicalColor: 'violet' | 'white' | 'green' | 'red' | 'rose';
  firstReading: LiturgyPassage;
  psalm: LiturgyPassage;
  secondReading: LiturgyPassage | null;
  gospelAcclamation?: LiturgyPassage | null;
  gospel: LiturgyPassage;
  usccbLink?: string;
  universalisLink?: string;
  syncedAt?: string;
  source: 'universalis' | 'lectionary-api' | 'offline-cache';
}

const SERVER_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const liturgyCache = new Map<string, { payload: DailyLiturgyResponse; cachedAt: number }>();

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–');
}

function htmlToReadableText(html: string): string {
  const withBreaks = html
    .replace(/<\/div>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  const decoded = decodeHtmlEntities(withBreaks);
  return decoded
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}

function decodeUniversalisJsonp(raw: string): Record<string, any> | null {
  try {
    let s = raw.trim().replace(/^universalisCallback\(/, '').replace(/\);\s*$/, '');
    const splitJoinRe =
      /"((?:[^"\\]|\\.)*)"((?:\.split\((?:"(?:[^"\\]|\\.)*"|\d+)\)\.join\((?:"(?:[^"\\]|\\.)*")\))+)/g;
    s = s.replace(splitJoinRe, (_, baseLiteral: string, chain: string) => {
      let val: string = JSON.parse(`"${baseLiteral}"`);
      const ops = [
        ...chain.matchAll(/\.split\(("(?:[^"\\]|\\.)*"|\d+)\)\.join\(("(?:[^"\\]|\\.)*")\)/g),
      ];
      for (const op of ops) {
        const k = op[1].startsWith('"') ? JSON.parse(op[1]) : op[1];
        const v = JSON.parse(op[2]);
        val = val.split(k).join(v);
      }
      return JSON.stringify(val);
    });
    return JSON.parse(s) as Record<string, any>;
  } catch {
    return null;
  }
}

function inferLiturgicalColor(
  season: string,
  title: string
): 'violet' | 'white' | 'green' | 'red' | 'rose' {
  const combined = `${season} ${title}`.toLowerCase();
  if (combined.includes('gaudete') || combined.includes('laetare')) return 'rose';
  if (
    combined.includes('pentecost') ||
    combined.includes('martyr') ||
    combined.includes('passion') ||
    combined.includes('palm sunday') ||
    combined.includes('good friday') ||
    combined.includes('apostle')
  ) {
    return 'red';
  }
  if (combined.includes('advent') || combined.includes('lent')) return 'violet';
  if (
    combined.includes('christmas') ||
    combined.includes('easter') ||
    combined.includes('solemnity') ||
    combined.includes('lord') ||
    combined.includes('mary')
  ) {
    return 'white';
  }
  return 'green';
}

function inferSeasonFromDate(dateStr: string): string {
  const [, mStr, dStr] = dateStr.split('-');
  const m = Number(mStr);
  const d = Number(dStr);
  if ((m === 11 && d >= 27) || (m === 12 && d <= 24)) return 'Advent';
  if ((m === 12 && d >= 25) || (m === 1 && d <= 12)) return 'Christmas';
  if (m === 3) return 'Lent';
  if (m === 4 || m === 5) return 'Eastertide';
  return 'Ordinary Time';
}

function normalizeCitationSegments(citation: string): string[] {
  const clean = citation
    .replace(/\([^)]*\)/g, '')
    .replace(/(\d+)[a-z]+\b/gi, '$1')
    .replace(/—/g, '-')
    .replace(/\.$/, '')
    .trim();

  const rawParts = clean
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);

  if (rawParts.length === 0) return [];
  const bookMatch = rawParts[0].match(/^((?:\d\s+)?[A-Za-z\s]+?)\s+\d+:/);
  const bookName = bookMatch ? bookMatch[1].trim() : '';

  return rawParts.map((part, idx) => {
    if (idx > 0 && /^\d+:/.test(part) && bookName) {
      return `${bookName} ${part}`;
    }
    return part;
  });
}

async function fetchPassageTextFromBibleApi(citation: string): Promise<string> {
  const segments = normalizeCitationSegments(citation);
  if (segments.length === 0) return '';

  const collected: string[] = [];
  for (const seg of segments) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(
        `https://bible-api.com/${encodeURIComponent(seg)}?translation=web`,
        {
          headers: { 'User-Agent': 'HomeManagementHub/1.0' },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);
      if (!resp.ok) continue;
      const data = (await resp.json()) as { text?: string; verses?: { verse: number; text: string }[] };
      if (Array.isArray(data.verses) && data.verses.length > 0) {
        const formatted = data.verses
          .map((v) => `${v.verse} ${v.text.replace(/\s+/g, ' ').trim()}`)
          .join(' ');
        collected.push(formatted);
      } else if (typeof data.text === 'string' && data.text.trim()) {
        collected.push(data.text.replace(/\s+/g, ' ').trim());
      }
    } catch {
      // Ignore single segment failure
    }
  }
  return collected.join('\n\n').trim();
}

interface CpbjrPayload {
  season?: string;
  usccbLink?: string;
  readings?: {
    firstReading?: string;
    psalm?: string;
    secondReading?: string;
    gospel?: string;
  };
}

async function fetchCpbjrLectionary(
  year: string,
  month: string,
  day: string
): Promise<CpbjrPayload | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    const resp = await fetch(
      `https://cpbjr.github.io/catholic-readings-api/readings/${year}/${month}-${day}.json`,
      { headers: { 'User-Agent': 'HomeManagementHub/1.0' }, signal: controller.signal }
    );
    clearTimeout(timeout);
    if (!resp.ok) return null;
    return (await resp.json()) as CpbjrPayload;
  } catch {
    return null;
  }
}

async function fetchDailyReadingsFromSources(
  dateStr: string,
  forceRefresh = false
): Promise<DailyLiturgyResponse | null> {
  const existing = liturgyCache.get(dateStr);
  if (!forceRefresh && existing && Date.now() - existing.cachedAt < SERVER_CACHE_TTL_MS) {
    return existing.payload;
  }

  const [year, month, day] = dateStr.split('-');
  const compactDate = `${year}${month}${day}`;
  const usccbCode = `${month}${day}${year.slice(-2)}`;
  const fallbackUsccbLink = `https://bible.usccb.org/bible/readings/${usccbCode}.cfm`;
  const universalisLink = `https://universalis.com/${compactDate}/mass.htm`;
  const syncedAt = new Date().toISOString();

  // 1. Fetch liturgical calendar + official USCCB citations (full year coverage)
  const cpbjrData = await fetchCpbjrLectionary(year, month, day);

  // 2. Try Universalis full liturgy JSONP (available for dates within active liturgical window)
  let uniObj: Record<string, any> | null = null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    const resp = await fetch(`https://universalis.com/${compactDate}/jsonpmass.js`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (resp.ok) {
      const raw = await resp.text();
      uniObj = decodeUniversalisJsonp(raw);
    }
  } catch {
    // Fallback to citations + Bible API
  }

  if (uniObj && uniObj.Mass_R1 && uniObj.Mass_G) {
    const season = cpbjrData?.season || inferSeasonFromDate(dateStr);
    const liturgicalTitle =
      htmlToReadableText(String(uniObj.day || '')) || `${season} Liturgy`;

    const psalmHtml = String(uniObj.Mass_Ps?.text || '');
    const italicMatch = psalmHtml.match(/<i>([\s\S]*?)<\/i>/i);
    const psalmResponse = italicMatch ? htmlToReadableText(italicMatch[1]) : undefined;

    const payload: DailyLiturgyResponse = {
      date: dateStr,
      season,
      liturgicalTitle,
      liturgicalColor: inferLiturgicalColor(season, liturgicalTitle),
      firstReading: {
        citation: decodeHtmlEntities(String(uniObj.Mass_R1.source || cpbjrData?.readings?.firstReading || '')),
        heading: uniObj.Mass_R1.heading ? decodeHtmlEntities(String(uniObj.Mass_R1.heading)) : undefined,
        text: htmlToReadableText(String(uniObj.Mass_R1.text || '')),
      },
      psalm: {
        citation: decodeHtmlEntities(String(uniObj.Mass_Ps?.source || cpbjrData?.readings?.psalm || '')),
        response: psalmResponse,
        text: htmlToReadableText(psalmHtml),
      },
      secondReading: uniObj.Mass_R2
        ? {
            citation: decodeHtmlEntities(String(uniObj.Mass_R2.source || cpbjrData?.readings?.secondReading || '')),
            heading: uniObj.Mass_R2.heading ? decodeHtmlEntities(String(uniObj.Mass_R2.heading)) : undefined,
            text: htmlToReadableText(String(uniObj.Mass_R2.text || '')),
          }
        : null,
      gospelAcclamation: uniObj.Mass_GA
        ? {
            citation: decodeHtmlEntities(String(uniObj.Mass_GA.source || '')),
            text: htmlToReadableText(String(uniObj.Mass_GA.text || '')),
          }
        : null,
      gospel: {
        citation: decodeHtmlEntities(String(uniObj.Mass_G.source || cpbjrData?.readings?.gospel || '')),
        heading: uniObj.Mass_G.heading ? decodeHtmlEntities(String(uniObj.Mass_G.heading)) : undefined,
        text: htmlToReadableText(String(uniObj.Mass_G.text || '')),
      },
      usccbLink: cpbjrData?.usccbLink || fallbackUsccbLink,
      universalisLink,
      syncedAt,
      source: 'universalis',
    };

    liturgyCache.set(dateStr, { payload, cachedAt: Date.now() });
    return payload;
  }

  // 3. Build full text from cpbjr citations + bible-api.com for any day of the year
  if (cpbjrData?.readings?.firstReading && cpbjrData?.readings?.gospel) {
    const season = cpbjrData.season || inferSeasonFromDate(dateStr);
    const dt = new Date(`${dateStr}T12:00:00Z`);
    const weekdayName = dt.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    const liturgicalTitle = `${weekdayName} of ${season}`;

    const [r1Text, psText, r2Text, gText] = await Promise.all([
      fetchPassageTextFromBibleApi(cpbjrData.readings.firstReading),
      cpbjrData.readings.psalm
        ? fetchPassageTextFromBibleApi(cpbjrData.readings.psalm)
        : Promise.resolve(''),
      cpbjrData.readings.secondReading
        ? fetchPassageTextFromBibleApi(cpbjrData.readings.secondReading)
        : Promise.resolve(''),
      fetchPassageTextFromBibleApi(cpbjrData.readings.gospel),
    ]);

    const payload: DailyLiturgyResponse = {
      date: dateStr,
      season,
      liturgicalTitle,
      liturgicalColor: inferLiturgicalColor(season, liturgicalTitle),
      firstReading: {
        citation: cpbjrData.readings.firstReading,
        text:
          r1Text ||
          `Scripture passage for ${cpbjrData.readings.firstReading}. Open the full USCCB reading link below if a multi-verse selection requires direct reference.`,
      },
      psalm: {
        citation: cpbjrData.readings.psalm || 'Responsorial Psalm',
        text:
          psText ||
          `Responsorial Psalm: ${cpbjrData.readings.psalm || 'See USCCB Lectionary.'}`,
      },
      secondReading: cpbjrData.readings.secondReading
        ? {
            citation: cpbjrData.readings.secondReading,
            text:
              r2Text ||
              `Scripture passage for ${cpbjrData.readings.secondReading}.`,
          }
        : null,
      gospel: {
        citation: cpbjrData.readings.gospel,
        text:
          gText ||
          `Gospel passage for ${cpbjrData.readings.gospel}.`,
      },
      usccbLink: cpbjrData.usccbLink || fallbackUsccbLink,
      universalisLink,
      syncedAt,
      source: 'lectionary-api',
    };

    liturgyCache.set(dateStr, { payload, cachedAt: Date.now() });
    return payload;
  }

  return null;
}

async function warmDailyReadingsCache(): Promise<void> {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10);
  await Promise.allSettled([
    fetchDailyReadingsFromSources(todayStr, true),
    fetchDailyReadingsFromSources(tomorrowStr, true),
  ]);
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '1mb' }));

  // Synchronize daily readings on server startup and every 30 minutes
  void warmDailyReadingsCache().catch(() => {});
  setInterval(() => {
    void warmDailyReadingsCache().catch(() => {});
  }, SERVER_CACHE_TTL_MS);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'home-management-hub' });
  });

  app.get('/api/daily-readings', async (req, res) => {
    const requestedDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
      ? requestedDate
      : new Date().toISOString().slice(0, 10);

    try {
      const payload = await fetchDailyReadingsFromSources(dateStr, forceRefresh);
      if (!payload) {
        res.status(404).json({
          ok: false,
          error: `Daily Catholic liturgy is not currently available from the remote lectionary for ${dateStr}.`,
        });
        return;
      }
      res.json({ ok: true, data: payload });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to fetch daily Catholic readings.',
      });
    }
  });

  app.post('/api/send-email', (_req, res) => {
    res.status(403).json({
      ok: false,
      delivered: false,
      error: 'External email sending has been disabled for household members.',
    });
  });

  app.post('/api/gemini/meeting-summary', async (req, res) => {
    const { title, date, agenda, attendees, notes, familyMembers } = req.body || {};
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(500).json({ ok: false, error: 'Gemini API key is not configured in environment secrets.' });
        return;
      }
      const { Type } = await import('@google/genai');
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      const meetingDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? date
        : new Date().toISOString().slice(0, 10);
      const memberList = Array.isArray(familyMembers) && familyMembers.length > 0
        ? familyMembers.map((m: unknown) => String(m)).join(', ')
        : 'Head of Household';
      const attendeesList = Array.isArray(attendees) && attendees.length > 0
        ? attendees.map((a: { name?: string; status?: string }) => `${a.name || 'Member'} (${a.status || 'Present'})`).join(', ')
        : 'None marked';

      const prompt = `You are an expert executive committee recorder. Generate a professional meeting minutes summary AND extract concrete, assignable action items based on the following details:
Meeting Title: ${title || 'Committee Meeting'}
Meeting Date: ${meetingDate}
Agenda: ${agenda || 'General Committee Matters'}
Household Members Available for Assignment: ${memberList}
Attendees: ${attendeesList}
Meeting Notes / Raw Discussions:
${notes || 'No raw notes provided.'}

For the "summary" field, write structured, professional meeting minutes covering:
1. Executive Summary
2. Key Discussions & Decisions Made
3. Action Items & Assignees
4. Next Steps / Closing Notes

For the "actionItems" array, extract every actionable follow-up or task discussed in the agenda or notes (or clear next steps if few are explicit). Match "assignedTo" to the closest name in Household Members Available for Assignment (defaulting to the first present attendee or Head of Household if unspecified). Set "category" strictly to one of: "Cleaning", "Maintenance", "Errands", "School", "Garden", "Kitchen". Set "priority" strictly to one of: "High", "Medium", "Low". Set "dueDate" in YYYY-MM-DD format (on or after ${meetingDate}).`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: 'You write concise, polished executive committee meeting minutes and extract structured household action items as JSON.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'Full structured executive meeting minutes summary.',
              },
              actionItems: {
                type: Type.ARRAY,
                description: 'Concrete action items extracted from the meeting to add to the household task manager.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: {
                      type: Type.STRING,
                      description: 'Short, actionable task title.',
                    },
                    assignedTo: {
                      type: Type.STRING,
                      description: 'Assigned household member name.',
                    },
                    category: {
                      type: Type.STRING,
                      description: 'One of: Cleaning, Maintenance, Errands, School, Garden, Kitchen.',
                    },
                    priority: {
                      type: Type.STRING,
                      description: 'One of: High, Medium, Low.',
                    },
                    dueDate: {
                      type: Type.STRING,
                      description: 'Due date in YYYY-MM-DD format.',
                    },
                    notes: {
                      type: Type.STRING,
                      description: 'Brief context from the meeting notes.',
                    },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text || '').trim();
      let summaryText = 'Summary generation completed.';
      let rawItems: Array<Record<string, unknown>> = [];

      try {
        const parsed = JSON.parse(rawText) as {
          summary?: string;
          actionItems?: Array<Record<string, unknown>>;
        };
        if (typeof parsed.summary === 'string' && parsed.summary.trim()) {
          summaryText = parsed.summary.trim();
        }
        if (Array.isArray(parsed.actionItems)) {
          rawItems = parsed.actionItems;
        }
      } catch {
        if (rawText) {
          summaryText = rawText;
        }
      }

      const validCategories = new Set(['Cleaning', 'Maintenance', 'Errands', 'School', 'Garden', 'Kitchen']);
      const validPriorities = new Set(['High', 'Medium', 'Low']);
      const fallbackDue = new Date(`${meetingDate}T12:00:00Z`);
      fallbackDue.setUTCDate(fallbackDue.getUTCDate() + 3);
      const fallbackDueStr = fallbackDue.toISOString().slice(0, 10);

      const actionItems = rawItems
        .filter((item) => typeof item.title === 'string' && item.title.trim().length > 0)
        .slice(0, 12)
        .map((item, idx) => {
          const catRaw = String(item.category || 'Errands').trim();
          const prioRaw = String(item.priority || 'Medium').trim();
          const dueRaw = String(item.dueDate || '').trim();
          return {
            id: `act-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            title: String(item.title).trim(),
            assignedTo: String(item.assignedTo || 'Head of Household').trim(),
            category: validCategories.has(catRaw) ? catRaw : 'Errands',
            priority: validPriorities.has(prioRaw) ? prioRaw : 'Medium',
            dueDate: /^\d{4}-\d{2}-\d{2}$/.test(dueRaw) ? dueRaw : fallbackDueStr,
            notes: typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim() : undefined,
          };
        });

      res.json({ ok: true, summary: summaryText, actionItems });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to generate AI meeting summary.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output missing. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Home Management Hub listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

import { DAILY_CATHOLIC_READINGS } from '../data/householdCatalog';
import { DailyLiturgyPayload } from '../types/hub';

export const DAILY_READINGS_STORAGE_KEY = 'basaliza_hub_daily_readings_cache_v1';
export const DAILY_READINGS_SYNC_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
export const DAILY_READINGS_STALE_FOCUS_MS = 15 * 60 * 1000; // 15 minutes on tab focus

type CacheListener = (cache: Record<string, DailyLiturgyPayload>) => void;

let inMemoryReadingsCache: Record<string, DailyLiturgyPayload> | null = null;
const cacheListeners = new Set<CacheListener>();

export function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDateLocal(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const dt = parseIsoDateLocal(iso);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalIsoDate(dt);
}

export function getDayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  return Math.floor((date.getTime() - start.getTime()) / 86_400_000);
}

export function buildDailyReadingsLinks(dateStr: string): {
  usccbLink: string;
  universalisLink: string;
} {
  const [year = '2026', month = '01', day = '01'] = dateStr.split('-');
  const mm = month.padStart(2, '0');
  const dd = day.padStart(2, '0');
  const yy = year.slice(-2).padStart(2, '0');
  return {
    usccbLink: `https://bible.usccb.org/bible/readings/${mm}${dd}${yy}.cfm`,
    universalisLink: `https://universalis.com/${year}${mm}${dd}/mass.htm`,
  };
}

function hydrateReadingsCache(): Record<string, DailyLiturgyPayload> {
  if (inMemoryReadingsCache) {
    return inMemoryReadingsCache;
  }
  const restored: Record<string, DailyLiturgyPayload> = {};
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(DAILY_READINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, DailyLiturgyPayload>;
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && v.firstReading && v.gospel) {
              const links = buildDailyReadingsLinks(k);
              restored[k] = {
                ...v,
                usccbLink: v.usccbLink || links.usccbLink,
                universalisLink: v.universalisLink || links.universalisLink,
              };
            }
          }
        }
      }
    } catch {
      // Ignore corrupt cache in localStorage
    }
  }
  inMemoryReadingsCache = restored;
  return restored;
}

function persistReadingsCache(cache: Record<string, DailyLiturgyPayload>): void {
  const keys = Object.keys(cache).sort();
  if (keys.length > 60) {
    for (const oldKey of keys.slice(0, keys.length - 60)) {
      delete cache[oldKey];
    }
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(DAILY_READINGS_STORAGE_KEY, JSON.stringify(cache));
    } catch {
      // Trim aggressively if quota is tight
      const trimmedKeys = Object.keys(cache).sort().slice(-14);
      const compact: Record<string, DailyLiturgyPayload> = {};
      for (const k of trimmedKeys) {
        compact[k] = cache[k];
      }
      try {
        window.localStorage.setItem(DAILY_READINGS_STORAGE_KEY, JSON.stringify(compact));
      } catch {
        // Ignore storage errors
      }
    }
  }
}

export function getAllCachedReadings(): Record<string, DailyLiturgyPayload> {
  return hydrateReadingsCache();
}

export function getCachedDailyReading(dateStr: string): DailyLiturgyPayload | undefined {
  return hydrateReadingsCache()[dateStr];
}

export function saveCachedDailyReading(payload: DailyLiturgyPayload): void {
  const cache = hydrateReadingsCache();
  const links = buildDailyReadingsLinks(payload.date);
  const normalized: DailyLiturgyPayload = {
    ...payload,
    usccbLink: payload.usccbLink || links.usccbLink,
    universalisLink: payload.universalisLink || links.universalisLink,
    syncedAt: payload.syncedAt || new Date().toISOString(),
  };
  cache[payload.date] = normalized;
  persistReadingsCache(cache);
  for (const listener of cacheListeners) {
    listener({ ...cache });
  }
}

export function subscribeDailyReadingsCache(listener: CacheListener): () => void {
  cacheListeners.add(listener);
  return () => {
    cacheListeners.delete(listener);
  };
}

export function isReadingStale(
  payload: DailyLiturgyPayload | undefined,
  maxAgeMs = DAILY_READINGS_SYNC_INTERVAL_MS
): boolean {
  if (!payload) return true;
  if (payload.source === 'offline-cache') return true;
  if (!payload.syncedAt) return true;
  const ts = Date.parse(payload.syncedAt);
  if (!Number.isFinite(ts)) return true;
  return Date.now() - ts > maxAgeMs;
}

export function buildOfflineFallbackLiturgy(dateStr: string): DailyLiturgyPayload {
  const dt = parseIsoDateLocal(dateStr);
  const doy = getDayOfYear(dt);
  const entry = DAILY_CATHOLIC_READINGS[doy % DAILY_CATHOLIC_READINGS.length];
  const isSunday = dt.getDay() === 0;
  const links = buildDailyReadingsLinks(dateStr);

  return {
    date: dateStr,
    season: isSunday ? 'Sunday Lectionary' : 'Daily Lectionary (Offline Archive)',
    liturgicalTitle: entry.liturgicalContext,
    liturgicalColor: 'green',
    firstReading: {
      citation: entry.firstReadingCitation,
      text: entry.firstReadingText,
    },
    psalm: {
      citation: entry.psalmCitation,
      response: entry.psalmResponse,
      text: entry.psalmResponse,
    },
    secondReading: entry.secondReadingCitation
      ? {
          citation: entry.secondReadingCitation,
          text: entry.secondReadingText,
        }
      : null,
    gospel: {
      citation: entry.gospelCitation,
      text: entry.gospelText,
    },
    usccbLink: links.usccbLink,
    universalisLink: links.universalisLink,
    source: 'offline-cache',
  };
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

function inferLiturgicalColor(
  season: string,
  title: string
): DailyLiturgyPayload['liturgicalColor'] {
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

async function fetchPassageTextDirect(citation: string): Promise<string> {
  const segments = normalizeCitationSegments(citation);
  if (segments.length === 0) return '';

  const collected: string[] = [];
  for (const seg of segments) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(
        `https://bible-api.com/${encodeURIComponent(seg)}?translation=web`,
        { signal: controller.signal }
      );
      window.clearTimeout(timeout);
      if (!resp.ok) continue;
      const data = (await resp.json()) as {
        text?: string;
        verses?: { verse: number; text: string }[];
      };
      if (Array.isArray(data.verses) && data.verses.length > 0) {
        collected.push(
          data.verses.map((v) => `${v.verse} ${v.text.replace(/\s+/g, ' ').trim()}`).join(' ')
        );
      } else if (typeof data.text === 'string' && data.text.trim()) {
        collected.push(data.text.replace(/\s+/g, ' ').trim());
      }
    } catch {
      // Ignore single segment failure
    }
  }
  return collected.join('\n\n').trim();
}

interface CpbjrClientPayload {
  season?: string;
  usccbLink?: string;
  readings?: {
    firstReading?: string;
    psalm?: string;
    secondReading?: string;
    gospel?: string;
  };
}

async function fetchDirectFromLectionaryCdn(dateStr: string): Promise<DailyLiturgyPayload | null> {
  const [year, month, day] = dateStr.split('-');
  if (!year || !month || !day) return null;
  const links = buildDailyReadingsLinks(dateStr);

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(
      `https://cpbjr.github.io/catholic-readings-api/readings/${year}/${month}-${day}.json`,
      { signal: controller.signal }
    );
    window.clearTimeout(timeout);
    if (!resp.ok) return null;
    const data = (await resp.json()) as CpbjrClientPayload;
    if (!data?.readings?.firstReading || !data?.readings?.gospel) return null;

    const season = data.season || inferSeasonFromDate(dateStr);
    const dt = parseIsoDateLocal(dateStr);
    const weekdayName = dt.toLocaleDateString('en-US', { weekday: 'long' });
    const liturgicalTitle = `${weekdayName} of ${season}`;

    const [r1Text, psText, r2Text, gText] = await Promise.all([
      fetchPassageTextDirect(data.readings.firstReading),
      data.readings.psalm ? fetchPassageTextDirect(data.readings.psalm) : Promise.resolve(''),
      data.readings.secondReading
        ? fetchPassageTextDirect(data.readings.secondReading)
        : Promise.resolve(''),
      fetchPassageTextDirect(data.readings.gospel),
    ]);

    return {
      date: dateStr,
      season,
      liturgicalTitle,
      liturgicalColor: inferLiturgicalColor(season, liturgicalTitle),
      firstReading: {
        citation: data.readings.firstReading,
        text:
          r1Text ||
          `Scripture passage for ${data.readings.firstReading}. Open the official USCCB or Universalis link to read the complete liturgical text.`,
      },
      psalm: {
        citation: data.readings.psalm || 'Responsorial Psalm',
        text: psText || `Responsorial Psalm: ${data.readings.psalm || 'See USCCB Lectionary.'}`,
      },
      secondReading: data.readings.secondReading
        ? {
            citation: data.readings.secondReading,
            text:
              r2Text ||
              `Scripture passage for ${data.readings.secondReading}.`,
          }
        : null,
      gospel: {
        citation: data.readings.gospel,
        text: gText || `Gospel passage for ${data.readings.gospel}.`,
      },
      usccbLink: data.usccbLink || links.usccbLink,
      universalisLink: links.universalisLink,
      syncedAt: new Date().toISOString(),
      source: 'lectionary-api',
    };
  } catch {
    window.clearTimeout(timeout);
    return null;
  }
}

export async function fetchDailyReadingsLive(
  dateStr: string,
  options?: { forceRefresh?: boolean }
): Promise<DailyLiturgyPayload> {
  const forceRefresh = Boolean(options?.forceRefresh);
  const links = buildDailyReadingsLinks(dateStr);

  // 1. Try app backend endpoint first (returns Universalis + USCCB links)
  try {
    const refreshParam = forceRefresh ? '&refresh=1' : '';
    const response = await fetch(
      `/api/daily-readings?date=${encodeURIComponent(dateStr)}${refreshParam}`
    );
    const contentType = response.headers.get('content-type') || '';
    if (response.ok && contentType.includes('application/json')) {
      const json = (await response.json()) as {
        ok?: boolean;
        data?: DailyLiturgyPayload;
      };
      if (json.ok && json.data) {
        const enriched: DailyLiturgyPayload = {
          ...json.data,
          usccbLink: json.data.usccbLink || links.usccbLink,
          universalisLink: json.data.universalisLink || links.universalisLink,
          syncedAt: json.data.syncedAt || new Date().toISOString(),
        };
        saveCachedDailyReading(enriched);
        return enriched;
      }
    }
  } catch {
    // Fall through to direct CORS lectionary endpoints
  }

  // 2. Direct CORS-enabled lectionary fallback (works on static hosts like Vercel / Netlify / Firebase Hosting)
  const directPayload = await fetchDirectFromLectionaryCdn(dateStr);
  if (directPayload) {
    saveCachedDailyReading(directPayload);
    return directPayload;
  }

  throw new Error(`Unable to retrieve live Catholic readings for ${dateStr}.`);
}

let inFlightWindowSync: Promise<void> | null = null;

/**
 * Synchronizes the active date and proactively caches nearby upcoming days
 * so the daily readings and official links remain synchronized and available offline.
 */
export async function syncDailyReadingsWindow(
  centerDateStr: string,
  options?: { forceRefresh?: boolean }
): Promise<DailyLiturgyPayload | null> {
  const forceRefresh = Boolean(options?.forceRefresh);
  let centerResult: DailyLiturgyPayload | null = null;

  try {
    centerResult = await fetchDailyReadingsLive(centerDateStr, { forceRefresh });
  } catch {
    centerResult = getCachedDailyReading(centerDateStr) ?? null;
  }

  // Pre-sync today + next 3 days quietly in the background if missing or stale
  if (!inFlightWindowSync) {
    inFlightWindowSync = (async () => {
      try {
        const todayIso = toLocalIsoDate(new Date());
        const targets = Array.from(
          new Set([
            todayIso,
            shiftIsoDate(todayIso, 1),
            shiftIsoDate(todayIso, 2),
            shiftIsoDate(todayIso, 3),
            shiftIsoDate(centerDateStr, -1),
            shiftIsoDate(centerDateStr, 1),
          ])
        );
        for (const targetDate of targets) {
          if (targetDate === centerDateStr) continue;
          const cached = getCachedDailyReading(targetDate);
          if (forceRefresh || isReadingStale(cached)) {
            try {
              await fetchDailyReadingsLive(targetDate, { forceRefresh });
            } catch {
              // Ignore background pre-fetch error for a single date
            }
          }
        }
      } finally {
        inFlightWindowSync = null;
      }
    })();
  }

  return centerResult;
}

import {
  Bell,
  BookOpen,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Heart,
  Moon,
  Plus,
  RefreshCw,
  Sparkles,
  Sun,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CATHOLIC_SAINTS_BY_MONTH_DAY,
  DAILY_EVENING_PRAYERS,
  DAILY_MORNING_PRAYERS,
  SERENITY_PRAYER,
  WEEKDAY_NAMES,
  WEEKLY_SAINT_PRAYERS,
  getSaintPrayerForDayOfWeek,
} from '../data/householdCatalog';
import {
  getCachedDevotionState,
  saveDevotionStateToSupabase,
  subscribeDevotionState,
} from '../lib/supabaseSync';
import { DailyLiturgyPayload, PrayerRequest } from '../types/hub';
import {
  DAILY_READINGS_STALE_FOCUS_MS,
  DAILY_READINGS_SYNC_INTERVAL_MS,
  buildDailyReadingsLinks,
  buildOfflineFallbackLiturgy,
  getCachedDailyReading,
  getDayOfYear,
  isReadingStale,
  parseIsoDateLocal,
  shiftIsoDate,
  subscribeDailyReadingsCache,
  syncDailyReadingsWindow,
  toLocalIsoDate,
} from '../utils/dailyReadings';

type TextScale = 'compact' | 'standard' | 'large';
type PrayerSectionTab = 'prayers' | 'readings' | 'requests';

const LITURGICAL_STYLE: Record<
  DailyLiturgyPayload['liturgicalColor'],
  {
    bannerBg: string;
    label: string;
    accentText: string;
    borderAccent: string;
  }
> = {
  violet: {
    bannerBg: 'from-violet-950 via-indigo-950 to-slate-900',
    label: 'Liturgical Violet',
    accentText: 'text-violet-800 dark:text-violet-300',
    borderAccent: 'border-violet-200 dark:border-violet-900/60',
  },
  white: {
    bannerBg: 'from-amber-900 via-amber-800 to-slate-900',
    label: 'Liturgical White & Gold',
    accentText: 'text-amber-800 dark:text-amber-300',
    borderAccent: 'border-amber-200 dark:border-amber-900/60',
  },
  green: {
    bannerBg: 'from-teal-950 via-emerald-900 to-slate-900',
    label: 'Liturgical Green',
    accentText: 'text-teal-800 dark:text-teal-300',
    borderAccent: 'border-teal-200 dark:border-teal-900/60',
  },
  red: {
    bannerBg: 'from-rose-950 via-red-900 to-slate-900',
    label: 'Liturgical Red',
    accentText: 'text-rose-800 dark:text-rose-300',
    borderAccent: 'border-rose-200 dark:border-rose-900/60',
  },
  rose: {
    bannerBg: 'from-pink-950 via-rose-900 to-slate-900',
    label: 'Liturgical Rose',
    accentText: 'text-pink-800 dark:text-pink-300',
    borderAccent: 'border-pink-200 dark:border-pink-900/60',
  },
};

interface DailyReadingsViewProps {
  householdName?: string;
  isOnline?: boolean;
  prayerRequests?: PrayerRequest[];
  activeMemberId?: string;
  isAdmin?: boolean;
  onAddPrayerRequest?: (input: {
    intention: string;
    category?: PrayerRequest['category'];
  }) => void;
  onTogglePrayedRequest?: (id: string) => void;
  onDeletePrayerRequest?: (id: string) => void;
}

export function DailyReadingsView({
  householdName = 'Basaliza Hub',
  isOnline = true,
  prayerRequests = [],
  activeMemberId,
  isAdmin = false,
  onAddPrayerRequest,
  onTogglePrayedRequest,
  onDeletePrayerRequest,
}: DailyReadingsViewProps) {
  const [todayIso, setTodayIso] = useState<string>(() => toLocalIsoDate(new Date()));
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalIsoDate(new Date()));
  const [activeSection, setActiveSection] = useState<PrayerSectionTab>('prayers');
  const [liturgy, setLiturgy] = useState<DailyLiturgyPayload | null>(
    () => getCachedDailyReading(toLocalIsoDate(new Date())) ?? null
  );
  const [loading, setLoading] = useState<boolean>(() => !getCachedDailyReading(toLocalIsoDate(new Date())));
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [textScale, setTextScale] = useState<TextScale>('standard');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSerenity, setCopiedSerenity] = useState(false);
  const wasOnlineRef = useRef<boolean>(isOnline);

  const [prayerMode, setPrayerMode] = useState<'morning' | 'evening'>(() =>
    new Date().getHours() < 12 ? 'morning' : 'evening'
  );
  const [selectedSaintDayOverride, setSelectedSaintDayOverride] = useState<number | null>(null);
  const [prayerCategoryInput, setPrayerCategoryInput] =
    useState<NonNullable<PrayerRequest['category']>>('Family Peace');
  const initialDevotion = useMemo(() => getCachedDevotionState(), []);
  const [morningReminderTime, setMorningReminderTime] = useState<string>(
    initialDevotion.morningReminderTime
  );
  const [eveningReminderTime, setEveningReminderTime] = useState<string>(
    initialDevotion.eveningReminderTime
  );
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [reminderFeedback, setReminderFeedback] = useState<string | null>(null);

  const [morningPrayedDates, setMorningPrayedDates] = useState<Record<string, boolean>>(
    initialDevotion.morningPrayedDates
  );

  const [eveningPrayedDates, setEveningPrayedDates] = useState<Record<string, boolean>>(
    initialDevotion.eveningPrayedDates
  );

  const [customIntentions, setCustomIntentions] = useState<Record<string, string[]>>(
    initialDevotion.customIntentions
  );

  useEffect(() => {
    return subscribeDevotionState((next) => {
      setMorningReminderTime(next.morningReminderTime);
      setEveningReminderTime(next.eveningReminderTime);
      setMorningPrayedDates(next.morningPrayedDates);
      setEveningPrayedDates(next.eveningPrayedDates);
      setCustomIntentions(next.customIntentions);
    });
  }, []);

  const [newIntentionInput, setNewIntentionInput] = useState('');

  const parsedSelectedDate = useMemo(
    () => parseIsoDateLocal(selectedDate),
    [selectedDate]
  );

  const selectedDayOfWeek = parsedSelectedDate.getDay();
  const activeSaintDay = selectedSaintDayOverride ?? selectedDayOfWeek;

  // Reset manual weekday saint preview when changing the calendar date
  const handleSelectDate = (nextIso: string) => {
    setSelectedDate(nextIso);
    setSelectedSaintDayOverride(null);
  };

  const assignedSaintForDate = useMemo(
    () => getSaintPrayerForDayOfWeek(selectedDayOfWeek),
    [selectedDayOfWeek]
  );

  const displayedSaintPrayer = useMemo(
    () => getSaintPrayerForDayOfWeek(activeSaintDay),
    [activeSaintDay]
  );

  const dailyTraditionalPrayer = useMemo(() => {
    return prayerMode === 'morning'
      ? DAILY_MORNING_PRAYERS[selectedDayOfWeek % DAILY_MORNING_PRAYERS.length]
      : DAILY_EVENING_PRAYERS[selectedDayOfWeek % DAILY_EVENING_PRAYERS.length];
  }, [selectedDayOfWeek, prayerMode]);

  // Split opening/petition from the 4 core traditional prayers so each renders cleanly without duplication
  const devotionSections = useMemo(() => {
    const opening = dailyTraditionalPrayer.paragraphs[0] ?? '';
    const petition = dailyTraditionalPrayer.paragraphs[1] ?? '';
    const traditionalList = dailyTraditionalPrayer.paragraphs.slice(2).map((line) => {
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0) {
        return {
          name: line.slice(0, colonIdx).trim(),
          text: line.slice(colonIdx + 1).trim(),
        };
      }
      return { name: 'Prayer', text: line };
    });

    return {
      opening,
      petition,
      scripture: dailyTraditionalPrayer.scriptureVerse ?? '',
      traditionalList,
      intercessions: dailyTraditionalPrayer.intercessions ?? [],
      closingBlessing: dailyTraditionalPrayer.closingBlessing ?? '',
    };
  }, [dailyTraditionalPrayer]);

  const isMorningPrayed = Boolean(morningPrayedDates[selectedDate]);
  const isEveningPrayed = Boolean(eveningPrayedDates[selectedDate]);

  const toggleMorningPrayed = () => {
    const next = { ...morningPrayedDates, [selectedDate]: !isMorningPrayed };
    setMorningPrayedDates(next);
    void saveDevotionStateToSupabase({ morningPrayedDates: next }).catch(() => {});
  };

  const toggleEveningPrayed = () => {
    const next = { ...eveningPrayedDates, [selectedDate]: !isEveningPrayed };
    setEveningPrayedDates(next);
    void saveDevotionStateToSupabase({ eveningPrayedDates: next }).catch(() => {});
  };

  const handleSaveReminderSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveDevotionStateToSupabase({
        morningReminderTime,
        eveningReminderTime,
      });
      setReminderFeedback('Prayer reminder schedule synced across devices.');
      setTimeout(() => {
        setReminderFeedback(null);
        setShowSettingsModal(false);
      }, 1600);
    } catch {
      setReminderFeedback('Error saving reminder schedule.');
    }
  };

  const handleAddIntention = (e: React.FormEvent) => {
    e.preventDefault();
    const text = newIntentionInput.trim();
    if (!text) return;
    if (onAddPrayerRequest) {
      onAddPrayerRequest({
        intention: text,
        category: prayerCategoryInput,
      });
      setNewIntentionInput('');
      return;
    }
    const currentList = customIntentions[selectedDate] ?? [];
    const nextList = [...currentList, text];
    const nextMap = { ...customIntentions, [selectedDate]: nextList };
    setCustomIntentions(nextMap);
    setNewIntentionInput('');
    void saveDevotionStateToSupabase({ customIntentions: nextMap }).catch(() => {});
  };

  const loadReadingsForDate = useCallback(
    async (dateStr: string, forceRefresh = false) => {
      setFetchError(null);
      const cached = getCachedDailyReading(dateStr);

      if (cached) {
        setLiturgy(cached);
        setLoading(false);
        if (!forceRefresh && (!isOnline || !isReadingStale(cached))) {
          return;
        }
      } else {
        setLoading(true);
      }

      if (!isOnline) {
        if (!cached) {
          setLiturgy(buildOfflineFallbackLiturgy(dateStr));
        }
        setLoading(false);
        return;
      }

      try {
        const synced = await syncDailyReadingsWindow(dateStr, { forceRefresh });
        if (synced) {
          setLiturgy(synced);
        } else if (!cached) {
          throw new Error(`Unable to retrieve live Catholic readings for ${dateStr}.`);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to contact the Catholic liturgy service.';
        setFetchError(msg);
        if (!cached) {
          setLiturgy(buildOfflineFallbackLiturgy(dateStr));
        }
      } finally {
        setLoading(false);
      }
    },
    [isOnline]
  );

  // Sync on date selection change & subscribe to shared cache updates
  useEffect(() => {
    void loadReadingsForDate(selectedDate);
    return subscribeDailyReadingsCache((cache) => {
      const updated = cache[selectedDate];
      if (updated) {
        setLiturgy(updated);
      }
    });
  }, [selectedDate, loadReadingsForDate]);

  // Automatic midnight date rollover detection
  useEffect(() => {
    const timer = window.setInterval(() => {
      const currentToday = toLocalIsoDate(new Date());
      if (currentToday !== todayIso) {
        setTodayIso(currentToday);
        setSelectedDate((prev) => (prev === todayIso ? currentToday : prev));
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [todayIso]);

  // Regular background sync every 30 minutes while online
  useEffect(() => {
    if (!isOnline) return;
    const interval = window.setInterval(() => {
      void loadReadingsForDate(selectedDate, true);
    }, DAILY_READINGS_SYNC_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [isOnline, selectedDate, loadReadingsForDate]);

  // Immediate auto-sync when reconnecting or refocusing tab if readings are stale
  useEffect(() => {
    if (isOnline && !wasOnlineRef.current) {
      void loadReadingsForDate(selectedDate, true);
    }
    wasOnlineRef.current = isOnline;
  }, [isOnline, selectedDate, loadReadingsForDate]);

  useEffect(() => {
    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'hidden' || !isOnline) return;
      const currentToday = toLocalIsoDate(new Date());
      if (currentToday !== todayIso) {
        setTodayIso(currentToday);
      }
      const cached = getCachedDailyReading(selectedDate);
      if (isReadingStale(cached, DAILY_READINGS_STALE_FOCUS_MS)) {
        void loadReadingsForDate(selectedDate, true);
      }
    };
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    return () => {
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [isOnline, selectedDate, todayIso, loadReadingsForDate]);

  const dayNumberInYear = useMemo(
    () => getDayOfYear(parsedSelectedDate),
    [parsedSelectedDate]
  );

  const weekStripDates = useMemo(() => {
    return [-3, -2, -1, 0, 1, 2, 3].map((offset) => {
      const iso = shiftIsoDate(selectedDate, offset);
      const dt = parseIsoDateLocal(iso);
      const saint = getSaintPrayerForDayOfWeek(dt.getDay());
      return {
        iso,
        weekdayShort: dt.toLocaleDateString('en-US', { weekday: 'short' }),
        dayNum: dt.getDate(),
        monthShort: dt.toLocaleDateString('en-US', { month: 'short' }),
        saintShort: saint.shortLabel,
      };
    });
  }, [selectedDate]);

  const liturgicalCalendarSaint = useMemo(() => {
    const [, mm, dd] = selectedDate.split('-');
    return CATHOLIC_SAINTS_BY_MONTH_DAY[`${mm}-${dd}`] ?? null;
  }, [selectedDate]);

  const theme = LITURGICAL_STYLE[liturgy?.liturgicalColor ?? 'green'];

  const bodyTextClass =
    textScale === 'compact'
      ? 'text-xs leading-relaxed'
      : textScale === 'large'
      ? 'text-base leading-loose'
      : 'text-sm leading-relaxed';

  const handleCopyReadings = async () => {
    if (!liturgy) return;
    const formattedDate = parsedSelectedDate.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

    const lines = [
      `Daily Prayers & Catholic Liturgy — ${formattedDate}`,
      `Assigned Saint's Prayer: ${assignedSaintForDate.title}`,
      `${liturgy.liturgicalTitle} (${liturgy.season})`,
      '',
      `First Reading: ${liturgy.firstReading.citation}`,
      liturgy.firstReading.text,
      '',
      `Responsorial Psalm: ${liturgy.psalm.citation}`,
      liturgy.psalm.response ? `R. ${liturgy.psalm.response}` : liturgy.psalm.text,
      '',
      liturgy.secondReading
        ? `Second Reading: ${liturgy.secondReading.citation}\n${liturgy.secondReading.text}\n`
        : 'Second Reading: Weekday liturgy (First Reading, Psalm, and Gospel only)\n',
      `Gospel: ${liturgy.gospel.citation}`,
      liturgy.gospel.text,
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2400);
    } catch {
      // Clipboard blocked
    }
  };

  const activeRequestCount = onAddPrayerRequest
    ? prayerRequests.length
    : (customIntentions[selectedDate] ?? []).length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section
        aria-label="Daily Prayers and Liturgy Header"
        className={`rounded-2xl bg-gradient-to-r ${theme.bannerBg} p-6 text-white shadow-xs`}
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-white/80">
              <span>{householdName}</span>
              <span aria-hidden="true">·</span>
              <span>{liturgy?.season || 'Roman Catholic Lectionary'}</span>
              <span aria-hidden="true">·</span>
              <span>{theme.label}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Day {dayNumberInYear} of {parsedSelectedDate.getFullYear()}
              </span>
            </div>

            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Prayers &amp; Daily Readings
            </h1>

            <p className="text-sm text-white/85">
              {parsedSelectedDate.toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}{' '}
              · Assigned Saint: <strong className="text-white">{assignedSaintForDate.shortLabel}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadReadingsForDate(selectedDate, true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh Readings</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyReadings()}
              disabled={!liturgy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedSummary ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Copied Readings</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Readings</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Date Picker, Week Strip & Primary Section Tabs */}
      <section
        aria-label="Date and Prayer Section Controls"
        className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSelectDate(shiftIsoDate(selectedDate, -1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Previous Day</span>
            </button>

            {selectedDate !== todayIso && (
              <button
                type="button"
                onClick={() => handleSelectDate(todayIso)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:bg-teal-700 dark:hover:bg-teal-600 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Today</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSelectDate(shiftIsoDate(selectedDate, 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Next Day</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Calendar className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span className="sr-only">Jump to any date</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) handleSelectDate(e.target.value);
                }}
                aria-label="Jump to date of the year"
                className="bg-transparent font-mono tabular-nums text-xs text-slate-900 focus:outline-none dark:text-slate-100"
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Text Size
            </span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              {(['compact', 'standard', 'large'] as const).map((scale) => (
                <button
                  key={scale}
                  type="button"
                  onClick={() => setTextScale(scale)}
                  aria-pressed={textScale === scale}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize transition-colors whitespace-nowrap shrink-0 ${
                    textScale === scale
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {scale}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 7-Day Rolling Week Strip */}
        <div className="grid grid-cols-7 gap-1.5">
          {weekStripDates.map((item) => {
            const isSelected = item.iso === selectedDate;
            const isToday = item.iso === todayIso;
            return (
              <button
                key={item.iso}
                type="button"
                onClick={() => handleSelectDate(item.iso)}
                className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-2 text-center transition-colors ${
                  isSelected
                    ? 'border-teal-900 bg-teal-900 text-white dark:border-teal-500 dark:bg-teal-700'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-teal-700 hover:bg-white dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:border-teal-500 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className={`text-[11px] font-medium ${
                    isSelected ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.weekdayShort}
                </span>
                <span className="mt-0.5 font-mono tabular-nums text-sm font-bold">
                  {item.dayNum}
                </span>
                <span
                  className={`text-[10px] truncate max-w-full ${
                    isSelected ? 'text-teal-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isToday ? 'Today' : item.monthShort}
                </span>
              </button>
            );
          })}
        </div>

        {/* Organized Section Navigation Tabs — Zero Overlapping */}
        <div
          role="tablist"
          aria-label="Prayer and Readings Sections"
          className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'prayers'}
            onClick={() => setActiveSection('prayers')}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'prayers'
                ? 'border-teal-900 bg-teal-900 text-white dark:border-teal-500 dark:bg-teal-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Daily Prayers &amp; Saint</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'readings'}
            onClick={() => setActiveSection('readings')}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'readings'
                ? 'border-teal-900 bg-teal-900 text-white dark:border-teal-500 dark:bg-teal-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Mass Readings</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'requests'}
            onClick={() => setActiveSection('requests')}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'requests'
                ? 'border-teal-900 bg-teal-900 text-white dark:border-teal-500 dark:bg-teal-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Heart className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Family Prayer Requests</span>
            <span
              className={`font-mono tabular-nums text-[11px] ${
                activeSection === 'requests'
                  ? 'text-teal-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              ({activeRequestCount})
            </span>
          </button>
        </div>
      </section>

      {/* SECTION 1: DAILY PRAYERS & WEEKLY SAINT'S PRAYER */}
      {activeSection === 'prayers' && (
        <div className="space-y-6">
          {/* 1A. Weekly Assigned Saint's Prayer (Sunday–Saturday) */}
          <section
            aria-label="Weekly Assigned Saint Prayer"
            className="rounded-xl border border-amber-200 bg-white overflow-hidden dark:border-amber-900/50 dark:bg-slate-900"
          >
            <div className="flex flex-col gap-3 border-b border-amber-100 bg-amber-50/60 px-6 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/40 dark:bg-amber-950/25">
              <div>
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                  {activeSaintDay === selectedDayOfWeek
                    ? `Assigned for ${WEEKDAY_NAMES[selectedDayOfWeek]}`
                    : `Previewing ${WEEKDAY_NAMES[activeSaintDay]} (Selected date is ${WEEKDAY_NAMES[selectedDayOfWeek]})`}
                </p>
                <h2 className="font-display mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {displayedSaintPrayer.title}
                </h2>
              </div>

              {selectedSaintDayOverride !== null &&
                selectedSaintDayOverride !== selectedDayOfWeek && (
                  <button
                    type="button"
                    onClick={() => setSelectedSaintDayOverride(null)}
                    className="self-start sm:self-auto rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-50 dark:border-amber-700 dark:bg-slate-800 dark:text-amber-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    Return to {WEEKDAY_NAMES[selectedDayOfWeek]}&apos;s Saint
                  </button>
                )}
            </div>

            {/* 7-Day Saint Schedule Bar (Sunday -> Saturday) */}
            <div
              role="tablist"
              aria-label="Weekly Saint Prayer Schedule"
              className="grid grid-cols-2 gap-1.5 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:grid-cols-4 lg:grid-cols-7 dark:border-slate-800 dark:bg-slate-900/70"
            >
              {WEEKLY_SAINT_PRAYERS.map((saintPrayer, dayIdx) => {
                const isViewed = dayIdx === activeSaintDay;
                const isDateAssigned = dayIdx === selectedDayOfWeek;
                const weekdayShort = WEEKDAY_NAMES[dayIdx].slice(0, 3);
                return (
                  <button
                    key={saintPrayer.id}
                    type="button"
                    role="tab"
                    aria-selected={isViewed}
                    onClick={() =>
                      setSelectedSaintDayOverride(dayIdx === selectedDayOfWeek ? null : dayIdx)
                    }
                    className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      isViewed
                        ? 'border-amber-700 bg-amber-800 text-white dark:border-amber-500 dark:bg-amber-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-amber-400 hover:bg-amber-50/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-amber-600'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wide ${
                        isViewed
                          ? 'text-amber-100'
                          : isDateAssigned
                          ? 'text-amber-800 dark:text-amber-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {weekdayShort}
                      {isDateAssigned ? ' · Assigned' : ''}
                    </span>
                    <span className="mt-0.5 text-xs font-bold truncate w-full">
                      {saintPrayer.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {displayedSaintPrayer.tradition} · {displayedSaintPrayer.occasion}
              </p>

              <div className={`max-w-[74ch] space-y-3 text-slate-800 dark:text-slate-200 ${bodyTextClass}`}>
                {displayedSaintPrayer.paragraphs.map((para, idx) => (
                  <p key={idx} className={idx === 0 ? 'italic' : ''}>
                    {para}
                  </p>
                ))}
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {displayedSaintPrayer.reflection}
                </p>
              </div>
            </div>
          </section>

          {/* 1B. Morning & Evening Family Devotion (Cleanly Structured, Zero Duplication) */}
          <section
            aria-label="Morning and Evening Family Devotion"
            className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 px-6 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/70">
              <div>
                <p className="text-xs font-semibold text-teal-800 dark:text-teal-300">
                  {dailyTraditionalPrayer.tradition} · {WEEKDAY_NAMES[selectedDayOfWeek]}
                </p>
                <h2 className="font-display mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {dailyTraditionalPrayer.title}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setPrayerMode('morning')}
                    aria-pressed={prayerMode === 'morning'}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      prayerMode === 'morning'
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Morning</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrayerMode('evening')}
                    aria-pressed={prayerMode === 'evening'}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      prayerMode === 'evening'
                        ? 'bg-indigo-700 text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Evening</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={prayerMode === 'morning' ? toggleMorningPrayed : toggleEveningPrayed}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    (prayerMode === 'morning' ? isMorningPrayed : isEveningPrayed)
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {(prayerMode === 'morning' ? isMorningPrayed : isEveningPrayed)
                      ? 'Prayed Today'
                      : `Mark ${prayerMode === 'morning' ? 'Morning' : 'Evening'} Prayed`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  aria-label="Configure daily prayer reminder schedule"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    {prayerMode === 'morning' ? morningReminderTime : eveningReminderTime}
                  </span>
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Single Scripture Focus */}
              {devotionSections.scripture && (
                <blockquote className="border-b border-slate-100 pb-4 text-sm italic text-slate-700 dark:border-slate-800 dark:text-slate-300">
                  &ldquo;{devotionSections.scripture}&rdquo;
                </blockquote>
              )}

              {/* Opening & Petition */}
              <div className={`max-w-[74ch] space-y-2.5 text-slate-800 dark:text-slate-200 ${bodyTextClass}`}>
                <p>{devotionSections.opening}</p>
                {devotionSections.petition && <p>{devotionSections.petition}</p>}
              </div>

              {/* Traditional Prayers (Our Father, Hail Mary, Glory Be, O My Jesus) */}
              <div className="divide-y divide-slate-100 border-t border-b border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {devotionSections.traditionalList.map((prayer) => (
                  <div key={prayer.name} className="py-3 grid grid-cols-1 gap-1 sm:grid-cols-12 sm:gap-4">
                    <p className="text-xs font-bold text-slate-900 sm:col-span-3 dark:text-slate-100">
                      {prayer.name}
                    </p>
                    <p className={`text-slate-700 sm:col-span-9 dark:text-slate-300 ${bodyTextClass}`}>
                      {prayer.text}
                    </p>
                  </div>
                ))}
              </div>

              {/* Daily Intercessions & Closing Blessing */}
              {devotionSections.intercessions.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Daily Family Intercessions
                  </p>
                  <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {devotionSections.intercessions.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                {devotionSections.closingBlessing && (
                  <p className="text-xs font-semibold text-teal-900 dark:text-teal-300">
                    {devotionSections.closingBlessing}
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => setActiveSection('requests')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300 whitespace-nowrap shrink-0"
                >
                  <span>Include Family Prayer Requests ({activeRequestCount}) →</span>
                </button>
              </div>
            </div>
          </section>

          {/* 1C. The Serenity Prayer */}
          <section
            aria-label="The Serenity Prayer"
            className="rounded-xl border border-teal-200 bg-white overflow-hidden dark:border-teal-900/50 dark:bg-slate-900"
          >
            <div className="flex flex-col gap-3 border-b border-teal-100 bg-teal-50/60 px-6 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-teal-900/40 dark:bg-teal-950/25">
              <div>
                <p className="text-xs font-semibold text-teal-900 dark:text-teal-300">
                  {SERENITY_PRAYER.tradition} · {SERENITY_PRAYER.occasion}
                </p>
                <h2 className="font-display mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {SERENITY_PRAYER.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `${SERENITY_PRAYER.title}\n\n${SERENITY_PRAYER.paragraphs.join('\n\n')}`
                    );
                    setCopiedSerenity(true);
                    window.setTimeout(() => setCopiedSerenity(false), 2400);
                  } catch {
                    // Clipboard blocked
                  }
                }}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-50 dark:border-teal-800 dark:bg-slate-800 dark:text-teal-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedSerenity ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                    <span>Copied Prayer</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Prayer</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-6 space-y-4">
              {SERENITY_PRAYER.scriptureVerse && (
                <blockquote className="border-b border-slate-100 pb-4 text-sm italic text-slate-700 dark:border-slate-800 dark:text-slate-300">
                  &ldquo;{SERENITY_PRAYER.scriptureVerse}&rdquo;
                </blockquote>
              )}

              <div className={`max-w-[74ch] space-y-3 text-slate-800 dark:text-slate-200 ${bodyTextClass}`}>
                {SERENITY_PRAYER.paragraphs.map((para, idx) => (
                  <p
                    key={idx}
                    className={
                      idx === 0
                        ? 'font-medium text-slate-900 dark:text-white'
                        : ''
                    }
                  >
                    {para}
                  </p>
                ))}
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {SERENITY_PRAYER.reflection}
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* SECTION 2: DAILY CATHOLIC MASS READINGS */}
      {activeSection === 'readings' && (
        <div className="space-y-5">
          {/* Offline / Fallback Status Notice */}
          {(!isOnline || fetchError || liturgy?.source === 'offline-cache') && (
            <div
              role="status"
              className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <div className="flex items-start gap-2.5">
                <WifiOff className="mt-0.5 h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold">
                    {!isOnline
                      ? 'Offline Mode — Showing Cached Lectionary Archive'
                      : 'Using Cached Lectionary Archive'}
                  </p>
                  <p className="mt-0.5 text-amber-900/90 dark:text-amber-300/90">
                    {fetchError ||
                      'Connect to the internet and select Refresh Readings to download live scripture texts for this date.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadReadingsForDate(selectedDate, true)}
                className="self-start sm:self-auto rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 shrink-0"
              >
                Retry Live Fetch
              </button>
            </div>
          )}

          {/* Loading Skeleton */}
          {loading && (
            <div className="space-y-4" aria-busy="true" aria-label="Loading daily Catholic readings">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 animate-pulse dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
                  <div className="h-3 w-11/12 rounded bg-slate-100 dark:bg-slate-800/70" />
                  <div className="h-3 w-4/5 rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
              ))}
            </div>
          )}

          {/* Liturgy Title Sub-header + Mass Readings */}
          {!loading && liturgy && (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
                <p className={`text-xs font-semibold ${theme.accentText}`}>
                  {liturgy.season} · {theme.label}
                </p>
                <h2 className="font-display mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {liturgy.liturgicalTitle}
                </h2>
              </div>

              {/* 1. First Reading */}
              <article
                aria-label="First Reading"
                className={`rounded-xl border ${theme.borderAccent} bg-white p-6 space-y-3 dark:bg-slate-900`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div>
                    <p className={`text-xs font-semibold ${theme.accentText}`}>
                      01. First Reading
                    </p>
                    <h3 className="font-display mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                      {liturgy.firstReading.citation}
                    </h3>
                  </div>
                  {liturgy.firstReading.heading && (
                    <span className="text-xs italic text-slate-500 dark:text-slate-400">
                      {liturgy.firstReading.heading}
                    </span>
                  )}
                </div>

                <div className={`max-w-[72ch] space-y-3 text-slate-800 dark:text-slate-200 ${bodyTextClass}`}>
                  {liturgy.firstReading.text.split(/\n{2,}/).map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>
              </article>

              {/* 2. Responsorial Psalm */}
              <article
                aria-label="Responsorial Psalm"
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-6 space-y-3 dark:border-slate-800 dark:bg-slate-900/70"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200/70 pb-3 dark:border-slate-800">
                  <div>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      Responsorial Psalm
                    </p>
                    <h3 className="font-display mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100">
                      {liturgy.psalm.citation}
                    </h3>
                  </div>
                  {liturgy.psalm.response && (
                    <p className="text-xs font-semibold italic text-teal-900 dark:text-teal-300">
                      R. {liturgy.psalm.response}
                    </p>
                  )}
                </div>

                <div className={`max-w-[72ch] space-y-2 text-slate-700 dark:text-slate-300 ${bodyTextClass}`}>
                  {liturgy.psalm.text.split(/\n{2,}/).map((stanza, idx) => (
                    <p key={idx}>{stanza}</p>
                  ))}
                </div>
              </article>

              {/* 3. Second Reading */}
              <article
                aria-label="Second Reading"
                className={`rounded-xl border ${theme.borderAccent} bg-white p-6 space-y-3 dark:bg-slate-900`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div>
                    <p className={`text-xs font-semibold ${theme.accentText}`}>
                      02. Second Reading
                    </p>
                    <h3 className="font-display mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                      {liturgy.secondReading
                        ? liturgy.secondReading.citation
                        : 'Not Appointed for Weekday Liturgy'}
                    </h3>
                  </div>
                  {liturgy.secondReading?.heading && (
                    <span className="text-xs italic text-slate-500 dark:text-slate-400">
                      {liturgy.secondReading.heading}
                    </span>
                  )}
                </div>

                {liturgy.secondReading ? (
                  <div className={`max-w-[72ch] space-y-3 text-slate-800 dark:text-slate-200 ${bodyTextClass}`}>
                    {liturgy.secondReading.text.split(/\n{2,}/).map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    In the Roman Catholic Lectionary, the Second Reading is proclaimed on Sundays,
                    Solemnities, and major Feasts. Weekday Masses include the First Reading,
                    Responsorial Psalm, and Gospel.
                  </p>
                )}
              </article>

              {/* Gospel Acclamation (when provided) */}
              {liturgy.gospelAcclamation?.text && (
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 px-6 py-4 dark:border-amber-900/50 dark:bg-amber-950/20">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
                    <span>Gospel Acclamation</span>
                    {liturgy.gospelAcclamation.citation && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{liturgy.gospelAcclamation.citation}</span>
                      </>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm italic text-slate-800 dark:text-slate-200">
                    {liturgy.gospelAcclamation.text}
                  </p>
                </div>
              )}

              {/* 4. The Holy Gospel */}
              <article
                aria-label="Holy Gospel"
                className="rounded-xl border border-amber-300/90 bg-gradient-to-b from-amber-50/50 via-white to-white p-6 space-y-3 dark:border-amber-800/60 dark:from-amber-950/25 dark:via-slate-900 dark:to-slate-900"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-amber-200/60 pb-3 dark:border-amber-900/40">
                  <div>
                    <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                      03. The Holy Gospel
                    </p>
                    <h3 className="font-display mt-0.5 text-xl font-bold text-slate-900 dark:text-slate-100">
                      {liturgy.gospel.citation}
                    </h3>
                  </div>
                  {liturgy.gospel.heading && (
                    <span className="text-xs italic text-amber-900/80 dark:text-amber-300/80">
                      {liturgy.gospel.heading}
                    </span>
                  )}
                </div>

                <div className={`max-w-[72ch] space-y-3 text-slate-900 dark:text-slate-100 ${bodyTextClass}`}>
                  {liturgy.gospel.text.split(/\n{2,}/).map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>
              </article>

              {/* Liturgical Calendar Memorial & Source Footer */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                {liturgicalCalendarSaint && (
                  <section
                    aria-label="Calendar Feast Memorial"
                    className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-1.5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                      Calendar Feast Memorial · {liturgicalCalendarSaint.feastTitle}
                    </p>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                      {liturgicalCalendarSaint.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Patronage: {liturgicalCalendarSaint.patronage}
                    </p>
                    <p className="pt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {liturgicalCalendarSaint.biography}
                    </p>
                  </section>
                )}

                <section
                  aria-label="Lectionary Source Reference and Daily Links"
                  className={`${
                    liturgicalCalendarSaint ? '' : 'lg:col-span-3'
                  } rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-3 dark:border-slate-800 dark:bg-slate-900`}
                >
                  {(() => {
                    const resolvedLinks = buildDailyReadingsLinks(selectedDate);
                    const usccbHref = liturgy.usccbLink || resolvedLinks.usccbLink;
                    const universalisHref = liturgy.universalisLink || resolvedLinks.universalisLink;
                    const syncLabel = liturgy.syncedAt
                      ? `Synced ${new Date(liturgy.syncedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : 'Cached offline archive';

                    return (
                      <>
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                            <span className="inline-flex items-center gap-2">
                              <BookOpen className="h-4 w-4 text-teal-800 dark:text-teal-400" aria-hidden="true" />
                              <span>Lectionary Source &amp; Auto-Sync</span>
                            </span>
                            <span className="font-mono tabular-nums text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              {syncLabel}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {liturgy.source === 'universalis'
                              ? 'Full Roman Rite Mass readings synced automatically every 30 min and daily.'
                              : liturgy.source === 'lectionary-api'
                              ? 'Official USCCB Lectionary citations & scripture synced automatically every 30 min and daily.'
                              : 'Served from local offline archive; updates automatically when online.'}
                          </p>
                        </div>

                        <div className="space-y-2">
                          <a
                            href={usccbHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:border-teal-800 hover:bg-white hover:text-teal-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-500 transition-colors whitespace-nowrap"
                          >
                            <span>Official USCCB Daily Readings</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>

                          <div className="flex items-center gap-2">
                            <a
                              href={universalisHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-800 hover:text-teal-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-teal-500 transition-colors whitespace-nowrap"
                            >
                              <span>Universalis Mass</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>

                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(usccbHref);
                                  setCopiedLink(true);
                                  window.setTimeout(() => setCopiedLink(false), 2000);
                                } catch {
                                  // Clipboard unavailable
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 whitespace-nowrap"
                            >
                              {copiedLink ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                  <span>Copy Link</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </section>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: HOUSEHOLD FAMILY PRAYER REQUESTS */}
      {activeSection === 'requests' && (
        <section
          aria-label="Family Prayer Requests"
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <p className="text-xs font-semibold text-indigo-800 dark:text-indigo-300">
                {householdName} · Daily Synced Intentions
              </p>
              <h2 className="font-display mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                Family Prayer Requests
              </h2>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-slate-600 dark:text-slate-400">
              {activeRequestCount} active
            </span>
          </div>

          <form onSubmit={handleAddIntention} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {onAddPrayerRequest && (
              <select
                aria-label="Prayer request category"
                value={prayerCategoryInput}
                onChange={(e) =>
                  setPrayerCategoryInput(e.target.value as NonNullable<PrayerRequest['category']>)
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-teal-800 focus:outline-none sm:w-40 shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="Family Peace">Family Peace</option>
                <option value="Healing">Healing</option>
                <option value="Thanksgiving">Thanksgiving</option>
                <option value="Guidance">Guidance</option>
                <option value="Provision">Provision</option>
              </select>
            )}
            <input
              type="text"
              value={newIntentionInput}
              onChange={(e) => setNewIntentionInput(e.target.value)}
              placeholder="Write a prayer request or family intention..."
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-800 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!newIntentionInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 dark:bg-teal-700 dark:hover:bg-teal-600"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Prayer Request</span>
            </button>
          </form>

          {onAddPrayerRequest ? (
            prayerRequests.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                No family prayer requests submitted yet. Add an intention above to share it with your household.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {prayerRequests.map((req) => {
                  const hasPrayed = activeMemberId
                    ? req.prayedByMemberIds.includes(activeMemberId)
                    : false;
                  const canDelete = Boolean(
                    isAdmin || (activeMemberId && req.authorId === activeMemberId)
                  );
                  return (
                    <div
                      key={req.id}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {req.intention}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {req.category || 'Family Peace'} · {req.authorName} ·{' '}
                          <span className="font-mono tabular-nums">{req.createdAt.slice(0, 10)}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onTogglePrayedRequest && (
                          <button
                            type="button"
                            onClick={() => onTogglePrayedRequest(req.id)}
                            aria-pressed={hasPrayed}
                            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                              hasPrayed
                                ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Heart
                              className={`h-3 w-3 ${hasPrayed ? 'fill-current' : ''}`}
                              aria-hidden="true"
                            />
                            <span className="font-mono tabular-nums">
                              Prayed ({req.prayedByMemberIds.length})
                            </span>
                          </button>
                        )}
                        {onDeletePrayerRequest && canDelete && (
                          <button
                            type="button"
                            onClick={() => onDeletePrayerRequest(req.id)}
                            aria-label="Delete prayer request"
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            (customIntentions[selectedDate] ?? []).length > 0 && (
              <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {(customIntentions[selectedDate] ?? []).map((item, idx) => (
                  <li
                    key={idx}
                    className="py-2.5 text-xs text-slate-800 dark:text-slate-200"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            )
          )}
        </section>
      )}

      {/* Prayer Reminder Modal */}
      {showSettingsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Prayer Reminder Schedule"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl space-y-4 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Daily Prayer Reminder Schedule
              </h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                aria-label="Close reminder schedule modal"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveReminderSettings} className="space-y-3">
              <div>
                <label
                  htmlFor="morning-prayer-time"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Morning Prayer Time
                </label>
                <input
                  id="morning-prayer-time"
                  type="time"
                  value={morningReminderTime}
                  onChange={(e) => setMorningReminderTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="evening-prayer-time"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Evening Prayer Time
                </label>
                <input
                  id="evening-prayer-time"
                  type="time"
                  value={eveningReminderTime}
                  onChange={(e) => setEveningReminderTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              {reminderFeedback && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {reminderFeedback}
                </p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Save Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

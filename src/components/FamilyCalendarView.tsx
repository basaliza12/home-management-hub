import {
  Calendar as CalendarIcon,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  ListTodo,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { syncMemberBirthdaysToEvents } from '../data/householdCatalog';
import { BillEntry, EventCategory, FamilyEvent, FamilyMember } from '../types/hub';
import { isSystemAdminMember } from '../utils/auth';
import { toLocalDateKey } from '../utils/storage';

interface FamilyCalendarViewProps {
  events: FamilyEvent[];
  bills: BillEntry[];
  members: FamilyMember[];
  globalSearch?: string;
  onAddEvent: (input: Omit<FamilyEvent, 'id'>) => void;
  onDeleteEvent: (id: string) => void;
}

const EVENT_CATEGORIES: EventCategory[] = [
  'Family',
  'School',
  'Appointment',
  'Maintenance',
  'Celebration',
];

const EVENT_CATEGORY_EMOJI: Record<EventCategory, string> = {
  Family: '👨‍👩‍👧‍👦',
  School: '🎒',
  Appointment: '🩺',
  Maintenance: '🔧',
  Celebration: '🎉',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function FamilyCalendarView({
  events,
  bills,
  members,
  globalSearch = '',
  onAddEvent,
  onDeleteEvent,
}: FamilyCalendarViewProps) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const todayStr = toLocalDateKey(now);

  const [calYear, setCalYear] = useState(currentYear);
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [showBillOverlay, setShowBillOverlay] = useState(true);
  const [agendaMode, setAgendaMode] = useState<'month' | 'all'>('month');
  const [eventFeedback, setEventFeedback] = useState<string | null>(null);

  const householdMembers = useMemo(
    () =>
      members.filter(
        (m) =>
          !isSystemAdminMember(m) &&
          m.name.trim().toLowerCase() !== 'system administrator'
      ),
    [members]
  );

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayStr);
  const [time, setTime] = useState('10:00');
  const [location, setLocation] = useState('Family Residence');
  const [category, setCategory] = useState<EventCategory>('Family');
  const [selectedAttendees, setSelectedAttendees] = useState<string[]>(
    householdMembers.slice(0, 2).map((m) => m.name)
  );
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const validNames = new Set(householdMembers.map((m) => m.name));
    setSelectedAttendees((prev) => {
      const pruned = prev.filter((name) => validNames.has(name));
      if (pruned.length === 0 && householdMembers.length > 0 && prev.length === 0) {
        return householdMembers.slice(0, 2).map((m) => m.name);
      }
      return pruned.length === prev.length ? prev : pruned;
    });
  }, [householdMembers]);

  const monthKey = `${calYear}-${pad2(calMonth + 1)}`;
  const monthLabel = new Date(calYear, calMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const calendarCells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const totalDays = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: { day: number | null; dateStr: string | null }[] = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, dateStr: null });
    for (let d = 1; d <= totalDays; d++) {
      cells.push({ day: d, dateStr: `${calYear}-${pad2(calMonth + 1)}-${pad2(d)}` });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, dateStr: null });
    return cells;
  }, [calYear, calMonth]);

  const projectedEvents = useMemo(
    () => syncMemberBirthdaysToEvents(members, events, calYear),
    [members, events, calYear]
  );

  const filteredEvents = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    if (!gq) return projectedEvents;
    return projectedEvents.filter(
      (e) =>
        e.title.toLowerCase().includes(gq) ||
        e.location.toLowerCase().includes(gq) ||
        e.category.toLowerCase().includes(gq) ||
        e.attendees.some((a) => a.toLowerCase().includes(gq)) ||
        (e.notes ?? '').toLowerCase().includes(gq)
    );
  }, [projectedEvents, globalSearch]);

  const filteredBillsOverlay = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    if (!gq) return bills;
    return bills.filter(
      (b) =>
        b.title.toLowerCase().includes(gq) ||
        b.category.toLowerCase().includes(gq) ||
        b.dueDate.toLowerCase().includes(gq)
    );
  }, [bills, globalSearch]);

  const monthEvents = useMemo(
    () =>
      filteredEvents
        .filter((e) => e.date.startsWith(monthKey))
        .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)),
    [filteredEvents, monthKey]
  );

  const allScheduledAndBirthdayEvents = useMemo(() => {
    const currentYearBirthdays = syncMemberBirthdaysToEvents(members, events, currentYear);
    const combined =
      calYear === currentYear
        ? filteredEvents
        : [
            ...currentYearBirthdays.filter((ev) => Boolean(ev.autoBirthdayMemberId)),
            ...filteredEvents,
          ];
    const seen = new Set<string>();
    return combined
      .filter((ev) => {
        const key = ev.autoBirthdayMemberId ? `bday-${ev.autoBirthdayMemberId}-${ev.date}` : ev.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
  }, [filteredEvents, members, events, calYear, currentYear]);

  const toggleAttendee = (name: string) => {
    setSelectedAttendees((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const targetDate = date || todayStr;
    const eventTitle = title.trim();
    onAddEvent({
      title: eventTitle,
      date: targetDate,
      time: time || '09:00',
      location: location.trim() || 'Home',
      category,
      attendees: selectedAttendees,
      notes: notes.trim() || undefined,
    });

    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetDate);
    if (dateMatch) {
      setCalYear(Number(dateMatch[1]));
      setCalMonth(Number(dateMatch[2]) - 1);
    }

    setEventFeedback(`Added "${eventTitle}" on ${targetDate}.`);
    window.setTimeout(() => setEventFeedback(null), 3500);
    setTitle('');
    setNotes('');
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(calYear, calMonth + delta, 1);
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-900 text-white shadow-xs shrink-0">
            <CalendarIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Appointments, School Dates, Auto-Synced Member Birthdays 🎂 &amp; Home Maintenance
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              📅 Family Calendar &amp; Events
            </h1>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={showBillOverlay}
            onChange={(e) => setShowBillOverlay(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-teal-900 focus:ring-teal-800"
          />
          <span>🧾 Show Bill Due Dates on Calendar</span>
        </label>
      </div>

      {/* Add Event Form */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-700 text-white shrink-0">
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              📌 Schedule Family Event
            </h2>
          </div>
          {eventFeedback && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {eventFeedback}
            </span>
          )}
        </div>
        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="evt-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Event Title
            </label>
            <input
              id="evt-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Term Report Pickup"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="evt-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Category
            </label>
            <select
              id="evt-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as EventCategory)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {EVENT_CATEGORY_EMOJI[c]} {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="evt-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Date
            </label>
            <input
              id="evt-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="evt-time" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Time
            </label>
            <input
              id="evt-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="evt-loc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Location
            </label>
            <input
              id="evt-loc"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-5 flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Attendees:</span>
            {householdMembers.map((m) => {
              const selected = selectedAttendees.includes(m.name);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleAttendee(m.name)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? 'bg-slate-900 dark:bg-teal-700 text-white'
                      : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Event</span>
            </button>
          </div>
        </form>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Calendar Grid */}
        <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-900/10 dark:bg-teal-500/15 text-teal-900 dark:text-teal-300 shrink-0">
                <CalendarIcon className="h-4 w-4" aria-hidden="true" />
              </div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                🗓️ {monthLabel}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalYear(now.getFullYear());
                  setCalMonth(now.getMonth());
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-2">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.dateStr) {
                return <div key={`e-${idx}`} className="min-h-[84px] bg-slate-50/50 dark:bg-slate-950/50 p-1.5" />;
              }
              const dayEvents = filteredEvents.filter((ev) => ev.date === cell.dateStr);
              const dayBills = showBillOverlay
                ? filteredBillsOverlay.filter((b) => b.dueDate === cell.dateStr)
                : [];
              const isToday = cell.dateStr === todayStr;

              return (
                <div
                  key={cell.dateStr}
                  className={`min-h-[90px] p-1.5 ${
                    isToday ? 'bg-teal-50/40 dark:bg-teal-950/35' : 'bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-mono tabular-nums text-[11px] font-semibold ${
                        isToday ? 'text-teal-900 dark:text-teal-300 underline underline-offset-4' : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {cell.day}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDate(cell.dateStr!)}
                      className="rounded p-0.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                      title={`Select ${cell.dateStr}`}
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="mt-1 space-y-1">
                    {dayEvents.map((ev) => {
                      const isBirthday = Boolean(ev.autoBirthdayMemberId);
                      return (
                        <div
                          key={ev.id}
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold truncate ${
                            isBirthday
                              ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50/85 dark:bg-rose-950/60 text-rose-950 dark:text-rose-200'
                              : 'border-teal-200 dark:border-teal-800/70 bg-teal-50/80 dark:bg-teal-950/60 text-teal-950 dark:text-teal-200'
                          }`}
                          title={`${ev.time} ${ev.title} (${ev.location})`}
                        >
                          {isBirthday ? '' : `${EVENT_CATEGORY_EMOJI[ev.category]} ${ev.time} `}
                          {ev.title}
                        </div>
                      );
                    })}
                    {dayBills.map((b) => (
                      <div
                        key={b.id}
                        className="rounded border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/50 px-1.5 py-0.5 text-[10px] text-amber-900 dark:text-amber-200 truncate"
                        title={`Bill Due: ${b.category}`}
                      >
                        🧾 {b.category}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Events & Birthdays List */}
        <section className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-700 text-white shrink-0">
                <ListTodo className="h-4 w-4" aria-hidden="true" />
              </div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {agendaMode === 'month'
                  ? `${monthLabel} Events (${monthEvents.length})`
                  : `All Events & Birthdays (${allScheduledAndBirthdayEvents.length})`}
              </h2>
            </div>

            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setAgendaMode('month')}
                className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                  agendaMode === 'month'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Month
              </button>
              <button
                type="button"
                onClick={() => setAgendaMode('all')}
                className={`rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                  agendaMode === 'all'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                All ({allScheduledAndBirthdayEvents.length})
              </button>
            </div>
          </div>

          {(() => {
            const displayedEvents =
              agendaMode === 'month' ? monthEvents : allScheduledAndBirthdayEvents;
            if (displayedEvents.length === 0) {
              return (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No events or birthdays scheduled for {monthLabel}. Switch to &ldquo;All&rdquo; to
                  view events and member birthdays across the year.
                </p>
              );
            }
            return (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto pr-1">
                {displayedEvents.map((ev) => {
                  const isBirthday = Boolean(ev.autoBirthdayMemberId);
                  return (
                    <div key={ev.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p
                          className={`text-[11px] font-mono tabular-nums font-semibold ${
                            isBirthday
                              ? 'text-rose-800 dark:text-rose-300'
                              : 'text-teal-900 dark:text-teal-300'
                          }`}
                        >
                          {isBirthday ? '🎂' : EVENT_CATEGORY_EMOJI[ev.category]} {ev.date} · {ev.time} ·{' '}
                          {isBirthday ? 'Birthday' : ev.category}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {ev.title}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{ev.location}</span>
                        </p>
                        {ev.attendees.length > 0 && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            Attendees: {ev.attendees.join(', ')}
                          </p>
                        )}
                        {isBirthday && (
                          <p className="mt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                            Auto-synced from Family Directory
                          </p>
                        )}
                      </div>
                      {!isBirthday && (
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(ev.id)}
                          aria-label={`Delete ${ev.title}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400 shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </section>
      </div>
    </div>
  );
}

import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  ListTodo,
  MapPin,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { syncMemberBirthdaysToEvents } from '../data/householdCatalog';
import {
  BillEntry,
  EventCategory,
  FamilyEvent,
  FamilyMember,
  MeetingAttendee,
  MeetingEntry,
} from '../types/hub';
import { isSystemAdminMember } from '../utils/auth';
import { toLocalDateKey } from '../utils/storage';

interface FamilyCalendarViewProps {
  events: FamilyEvent[];
  bills: BillEntry[];
  members: FamilyMember[];
  meetings?: MeetingEntry[];
  activeMember?: FamilyMember;
  focusedDate?: string | null;
  globalSearch?: string;
  onClearFocusedDate?: () => void;
  onAddEvent: (input: Omit<FamilyEvent, 'id'>) => void;
  onDeleteEvent: (id: string) => void;
  onAddMeeting?: (input: Omit<MeetingEntry, 'id' | 'createdAt'>) => MeetingEntry | void;
  onDeleteMeeting?: (id: string) => void;
  onOpenMeeting?: (meetingId: string) => void;
}

const EVENT_CATEGORIES: EventCategory[] = [
  'Family',
  'School',
  'Appointment',
  'Maintenance',
  'Celebration',
  'Committee Meeting',
];

const EVENT_CATEGORY_EMOJI: Record<EventCategory, string> = {
  Family: '👨‍👩‍👧‍👦',
  School: '🎒',
  Appointment: '🩺',
  Maintenance: '🔧',
  Celebration: '🎉',
  'Committee Meeting': '🏛️',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

type UnifiedScheduleItem =
  | {
      kind: 'meeting';
      id: string;
      date: string;
      time: string;
      title: string;
      location: string;
      meeting: MeetingEntry;
    }
  | {
      kind: 'event';
      id: string;
      date: string;
      time: string;
      title: string;
      location: string;
      event: FamilyEvent;
    };

export function FamilyCalendarView({
  events,
  bills,
  members,
  meetings = [],
  activeMember,
  focusedDate,
  globalSearch = '',
  onClearFocusedDate,
  onAddEvent,
  onDeleteEvent,
  onAddMeeting,
  onDeleteMeeting,
  onOpenMeeting,
}: FamilyCalendarViewProps) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const todayStr = toLocalDateKey(now);

  const [calYear, setCalYear] = useState(currentYear);
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [showBillOverlay, setShowBillOverlay] = useState(true);
  const [showMeetingsOverlay, setShowMeetingsOverlay] = useState(true);
  const [agendaMode, setAgendaMode] = useState<'month' | 'all'>('month');
  const [scheduleFilterMemberId, setScheduleFilterMemberId] = useState<string>('all');
  const [scheduleMode, setScheduleMode] = useState<'event' | 'meeting'>('event');
  const [eventFeedback, setEventFeedback] = useState<{
    message: string;
    meetingId?: string;
  } | null>(null);

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const formSectionRef = useRef<HTMLElement | null>(null);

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
  const [meetingAgenda, setMeetingAgenda] = useState('');

  useEffect(() => {
    if (!focusedDate) return;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(focusedDate);
    if (match) {
      setCalYear(Number(match[1]));
      setCalMonth(Number(match[2]) - 1);
      setDate(focusedDate);
    }
    onClearFocusedDate?.();
  }, [focusedDate, onClearFocusedDate]);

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

  const selectedFilterMember = useMemo(
    () => householdMembers.find((m) => m.id === scheduleFilterMemberId) ?? null,
    [householdMembers, scheduleFilterMemberId]
  );

  const projectedEvents = useMemo(
    () => syncMemberBirthdaysToEvents(members, events, calYear),
    [members, events, calYear]
  );

  const filteredEvents = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    return projectedEvents.filter((e) => {
      if (selectedFilterMember) {
        const matchesMember =
          e.autoBirthdayMemberId === selectedFilterMember.id ||
          e.attendees.includes(selectedFilterMember.name);
        if (!matchesMember) return false;
      }
      if (!gq) return true;
      return (
        e.title.toLowerCase().includes(gq) ||
        e.location.toLowerCase().includes(gq) ||
        e.category.toLowerCase().includes(gq) ||
        e.attendees.some((a) => a.toLowerCase().includes(gq)) ||
        (e.notes ?? '').toLowerCase().includes(gq)
      );
    });
  }, [projectedEvents, globalSearch, selectedFilterMember]);

  // Every committee member sees committee meeting blocks in their schedule
  const filteredMeetings = useMemo(() => {
    if (!showMeetingsOverlay) return [];
    const gq = globalSearch.trim().toLowerCase();
    return meetings.filter((m) => {
      if (!gq) return true;
      return (
        m.title.toLowerCase().includes(gq) ||
        m.location.toLowerCase().includes(gq) ||
        m.agenda.toLowerCase().includes(gq) ||
        m.attendees.some((a) => a.name.toLowerCase().includes(gq)) ||
        m.status.toLowerCase().includes(gq)
      );
    });
  }, [meetings, showMeetingsOverlay, globalSearch]);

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

  const monthScheduleItems = useMemo<UnifiedScheduleItem[]>(() => {
    const evItems: UnifiedScheduleItem[] = filteredEvents
      .filter((e) => e.date.startsWith(monthKey))
      .map((event) => ({
        kind: 'event',
        id: event.id,
        date: event.date,
        time: event.time,
        title: event.title,
        location: event.location,
        event,
      }));
    const mtItems: UnifiedScheduleItem[] = filteredMeetings
      .filter((m) => m.date.startsWith(monthKey))
      .map((meeting) => ({
        kind: 'meeting',
        id: meeting.id,
        date: meeting.date,
        time: meeting.time,
        title: meeting.title,
        location: meeting.location,
        meeting,
      }));
    return [...mtItems, ...evItems].sort((a, b) =>
      `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)
    );
  }, [filteredEvents, filteredMeetings, monthKey]);

  const allScheduledAndBirthdayItems = useMemo<UnifiedScheduleItem[]>(() => {
    const currentYearBirthdays = syncMemberBirthdaysToEvents(members, events, currentYear).filter(
      (ev) => !selectedFilterMember || ev.autoBirthdayMemberId === selectedFilterMember.id
    );
    const combined =
      calYear === currentYear
        ? filteredEvents
        : [
            ...currentYearBirthdays.filter((ev) => Boolean(ev.autoBirthdayMemberId)),
            ...filteredEvents,
          ];
    const seen = new Set<string>();
    const dedupedEvents = combined.filter((ev) => {
      const key = ev.autoBirthdayMemberId ? `bday-${ev.autoBirthdayMemberId}-${ev.date}` : ev.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const evItems: UnifiedScheduleItem[] = dedupedEvents.map((event) => ({
      kind: 'event',
      id: event.id,
      date: event.date,
      time: event.time,
      title: event.title,
      location: event.location,
      event,
    }));
    const mtItems: UnifiedScheduleItem[] = filteredMeetings.map((meeting) => ({
      kind: 'meeting',
      id: meeting.id,
      date: meeting.date,
      time: meeting.time,
      title: meeting.title,
      location: meeting.location,
      meeting,
    }));

    return [...mtItems, ...evItems].sort((a, b) =>
      `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)
    );
  }, [filteredEvents, filteredMeetings, members, events, calYear, currentYear, selectedFilterMember]);

  const toggleAttendee = (name: string) => {
    setSelectedAttendees((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const openMeetingScheduler = (targetDate?: string) => {
    setScheduleMode('meeting');
    if (targetDate) {
      setDate(targetDate);
    }
    if (location === 'Family Residence') {
      setLocation('Basaliza Hub Main Lounge');
    }
    setTime((prev) => (prev === '10:00' ? '14:00' : prev));
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    window.setTimeout(() => titleInputRef.current?.focus(), 80);
  };

  const openEventScheduler = (targetDate?: string) => {
    setScheduleMode('event');
    if (targetDate) {
      setDate(targetDate);
    }
    if (location === 'Basaliza Hub Main Lounge') {
      setLocation('Family Residence');
    }
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    window.setTimeout(() => titleInputRef.current?.focus(), 80);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const targetDate = date || todayStr;
    const itemTitle = title.trim();

    if (scheduleMode === 'meeting' && onAddMeeting) {
      const committeeAttendees: MeetingAttendee[] = householdMembers.map((m) => ({
        memberId: m.id,
        name: m.name,
        status: 'Present',
        rsvpStatus: 'Pending',
      }));
      const created = onAddMeeting({
        title: itemTitle,
        date: targetDate,
        time: time || '14:00',
        location: location.trim() || 'Basaliza Hub Main Lounge',
        agenda: meetingAgenda.trim() || 'Committee Meeting Agenda',
        attendees: committeeAttendees,
        notes: '',
        documents: [],
        whiteboardStrokes: [],
        extractedActionItems: [],
        status: 'Scheduled',
      });

      const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetDate);
      if (dateMatch) {
        setCalYear(Number(dateMatch[1]));
        setCalMonth(Number(dateMatch[2]) - 1);
      }
      setShowMeetingsOverlay(true);
      setEventFeedback({
        message: `Scheduled committee meeting "${itemTitle}" on ${targetDate} for all ${committeeAttendees.length} committee members.`,
        meetingId: created?.id,
      });
      window.setTimeout(() => setEventFeedback(null), 6000);
      setTitle('');
      setMeetingAgenda('');
      return;
    }

    onAddEvent({
      title: itemTitle,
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

    setEventFeedback({ message: `Added "${itemTitle}" on ${targetDate}.` });
    window.setTimeout(() => setEventFeedback(null), 3500);
    setTitle('');
    setNotes('');
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(calYear, calMonth + delta, 1);
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth());
  };

  const isActiveHouseholdMember = Boolean(
    activeMember && householdMembers.some((m) => m.id === activeMember.id)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-900 text-white shadow-xs shrink-0">
            <CalendarIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Appointments, School Dates, Committee Meeting Blocks 🏛️ &amp; Auto-Synced Birthdays 🎂
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              📅 Family Calendar &amp; Schedules
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showMeetingsOverlay}
              onChange={(e) => setShowMeetingsOverlay(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-700 focus:ring-indigo-600"
            />
            <span>🏛️ Show Committee Meetings</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showBillOverlay}
              onChange={(e) => setShowBillOverlay(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-teal-900 focus:ring-teal-800"
            />
            <span>🧾 Show Bill Due Dates</span>
          </label>

          {onAddMeeting && (
            <button
              type="button"
              onClick={() => openMeetingScheduler(date)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-600 transition-colors whitespace-nowrap"
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Schedule Committee Meeting</span>
            </button>
          )}
        </div>
      </div>

      {/* Add Event or Committee Meeting Form */}
      <section
        ref={formSectionRef}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-lg text-white shrink-0 ${
                scheduleMode === 'meeting' ? 'bg-indigo-700' : 'bg-teal-800'
              }`}
            >
              {scheduleMode === 'meeting' ? (
                <Users className="h-4 w-4" aria-hidden="true" />
              ) : (
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {scheduleMode === 'meeting'
                  ? '🏛️ Schedule Committee Meeting (Synced to Meetings Tab)'
                  : '📌 Schedule Family Event'}
              </h2>
            </div>

            {onAddMeeting && (
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                <button
                  type="button"
                  onClick={() => openEventScheduler()}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    scheduleMode === 'event'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  Family Event
                </button>
                <button
                  type="button"
                  onClick={() => openMeetingScheduler()}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    scheduleMode === 'meeting'
                      ? 'bg-indigo-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  Committee Meeting
                </button>
              </div>
            )}
          </div>

          {eventFeedback && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <span>{eventFeedback.message}</span>
              {eventFeedback.meetingId && onOpenMeeting && (
                <button
                  type="button"
                  onClick={() => onOpenMeeting(eventFeedback.meetingId!)}
                  className="inline-flex items-center gap-1 font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                >
                  <span>Open in Meetings</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="evt-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {scheduleMode === 'meeting' ? 'Meeting Title' : 'Event Title'}
            </label>
            <input
              ref={titleInputRef}
              id="evt-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                scheduleMode === 'meeting'
                  ? 'e.g. Monthly Household Finance Committee'
                  : 'e.g. Term Report Pickup'
              }
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          {scheduleMode === 'event' ? (
            <div>
              <label htmlFor="evt-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Category
              </label>
              <select
                id="evt-cat"
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value as EventCategory;
                  if (nextCat === 'Committee Meeting' && onAddMeeting) {
                    openMeetingScheduler(date);
                    return;
                  }
                  setCategory(nextCat);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
              >
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {EVENT_CATEGORY_EMOJI[c]} {c}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label htmlFor="evt-agenda" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Agenda Topics
              </label>
              <input
                id="evt-agenda"
                type="text"
                value={meetingAgenda}
                onChange={(e) => setMeetingAgenda(e.target.value)}
                placeholder="e.g. Bills, Chores, School Prep"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-700 focus:outline-none"
              />
            </div>
          )}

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
              placeholder={scheduleMode === 'meeting' ? 'Main Lounge or In-App Call' : 'Family Residence'}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          {scheduleMode === 'event' ? (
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
          ) : (
            <div className="lg:col-span-5 flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 text-xs font-semibold text-indigo-900 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>All {householdMembers.length} Committee Members Scheduled</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                {householdMembers.map((m) => (
                  <span
                    key={m.id}
                    className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 font-medium text-slate-700 dark:text-slate-300"
                  >
                    {m.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-end">
            <button
              type="submit"
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors ${
                scheduleMode === 'meeting'
                  ? 'bg-indigo-700 hover:bg-indigo-600'
                  : 'bg-teal-900 dark:bg-teal-700 hover:bg-teal-800 dark:hover:bg-teal-600'
              }`}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{scheduleMode === 'meeting' ? 'Schedule Meeting' : 'Add Event'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Member Schedule View Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Member Schedule:
          </span>
          <button
            type="button"
            onClick={() => setScheduleFilterMemberId('all')}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              scheduleFilterMemberId === 'all'
                ? 'bg-teal-900 text-white dark:bg-teal-700'
                : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
            }`}
          >
            All Members
          </button>
          {isActiveHouseholdMember && activeMember && (
            <button
              type="button"
              onClick={() => setScheduleFilterMemberId(activeMember.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                scheduleFilterMemberId === activeMember.id
                  ? 'bg-indigo-700 text-white'
                  : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
              }`}
            >
              My Schedule ({activeMember.name.split(' ')[0]})
            </button>
          )}
          {householdMembers
            .filter((m) => m.id !== activeMember?.id)
            .map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setScheduleFilterMemberId(m.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  scheduleFilterMemberId === m.id
                    ? 'bg-indigo-700 text-white font-semibold'
                    : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                }`}
              >
                {m.name}
              </button>
            ))}
        </div>

        <p className="text-[11px] font-medium text-indigo-800 dark:text-indigo-300">
          🏛️ {filteredMeetings.length} committee meeting block{filteredMeetings.length === 1 ? '' : 's'} active across all member schedules
        </p>
      </div>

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
                {selectedFilterMember ? ` · ${selectedFilterMember.name}'s Schedule` : ''}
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
              const dayMeetings = filteredMeetings.filter((m) => m.date === cell.dateStr);
              const dayEvents = filteredEvents.filter((ev) => ev.date === cell.dateStr);
              const dayBills = showBillOverlay
                ? filteredBillsOverlay.filter((b) => b.dueDate === cell.dateStr)
                : [];
              const isToday = cell.dateStr === todayStr;

              return (
                <div
                  key={cell.dateStr}
                  className={`min-h-[96px] p-1.5 ${
                    isToday ? 'bg-teal-50/40 dark:bg-teal-950/35' : 'bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`font-mono tabular-nums text-[11px] font-semibold ${
                        isToday ? 'text-teal-900 dark:text-teal-300 underline underline-offset-4' : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {cell.day}
                    </span>
                    <div className="flex items-center gap-0.5">
                      {onAddMeeting && (
                        <button
                          type="button"
                          onClick={() => openMeetingScheduler(cell.dateStr!)}
                          className="rounded p-0.5 text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-700 dark:hover:text-indigo-300"
                          title={`Schedule meeting on ${cell.dateStr}`}
                          aria-label={`Schedule meeting on ${cell.dateStr}`}
                        >
                          <Users className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEventScheduler(cell.dateStr!)}
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                        title={`Add event on ${cell.dateStr}`}
                        aria-label={`Add event on ${cell.dateStr}`}
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1 space-y-1">
                    {dayMeetings.map((mt) => (
                      <button
                        key={mt.id}
                        type="button"
                        onClick={() => onOpenMeeting?.(mt.id)}
                        className="w-full text-left rounded border border-indigo-300 dark:border-indigo-700/80 bg-indigo-50/90 dark:bg-indigo-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-950 dark:text-indigo-100 truncate hover:bg-indigo-100 dark:hover:bg-indigo-900/70 transition-colors"
                        title={`Committee Meeting: ${mt.time} ${mt.title} (${mt.location}) — Click to open in Meetings tab`}
                      >
                        🏛️ {mt.time} {mt.title}
                      </button>
                    ))}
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

        {/* Events, Meeting Blocks & Birthdays List */}
        <section className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-700 text-white shrink-0">
                <ListTodo className="h-4 w-4" aria-hidden="true" />
              </div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {agendaMode === 'month'
                  ? `${monthLabel} Schedule (${monthScheduleItems.length})`
                  : `All Schedules (${allScheduledAndBirthdayItems.length})`}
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
                All ({allScheduledAndBirthdayItems.length})
              </button>
            </div>
          </div>

          {(() => {
            const displayedItems =
              agendaMode === 'month' ? monthScheduleItems : allScheduledAndBirthdayItems;
            if (displayedItems.length === 0) {
              return (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No meetings, events, or birthdays scheduled for {monthLabel}. Switch to &ldquo;All&rdquo; or schedule a committee meeting above.
                </p>
              );
            }
            return (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto pr-1">
                {displayedItems.map((item) => {
                  if (item.kind === 'meeting') {
                    const mt = item.meeting;
                    return (
                      <div key={`mt-${mt.id}`} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-[11px] font-mono tabular-nums font-semibold text-indigo-800 dark:text-indigo-300">
                              🏛️ {mt.date} · {mt.time} · Committee Meeting
                            </p>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                mt.status === 'Completed'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200'
                              }`}
                            >
                              {mt.status}
                            </span>
                          </div>
                          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {mt.title}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{mt.location}</span>
                          </p>
                          {mt.agenda && (
                            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                              Agenda: {mt.agenda}
                            </p>
                          )}
                          <p className="mt-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                            Committee Block ·{' '}
                            {mt.attendees.filter((a) => a.rsvpStatus === 'Confirmed').length}/
                            {householdMembers.length} RSVP&apos;d · Visible to all members
                          </p>
                          {onOpenMeeting && (
                            <button
                              type="button"
                              onClick={() => onOpenMeeting(mt.id)}
                              className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 px-2 py-1 text-[11px] font-semibold text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors"
                            >
                              <span>Open in Meetings</span>
                              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        {onDeleteMeeting && (
                          <button
                            type="button"
                            onClick={() => onDeleteMeeting(mt.id)}
                            aria-label={`Delete meeting ${mt.title}`}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400 shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  }

                  const ev = item.event;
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

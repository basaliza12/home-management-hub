import {
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Paperclip,
  PhoneCall,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FamilyMember,
  HouseholdTask,
  MeetingActionItem,
  MeetingAttendee,
  MeetingDocument,
  MeetingEntry,
  ProofAttachment,
  TaskCategory,
  TaskPriority,
  WhiteboardStroke,
} from '../types/hub';
import { readFileAsProofAttachment } from '../utils/storage';
import { MeetingWhiteboard } from './MeetingWhiteboard';
import { MemberAvatar } from './MemberAvatar';
import { ProofViewerModal } from './ProofViewerModal';

interface MeetingsViewProps {
  meetings: MeetingEntry[];
  familyMembers: FamilyMember[];
  activeMember: FamilyMember;
  existingTasks?: HouseholdTask[];
  currency: string;
  onAddMeeting: (meeting: Omit<MeetingEntry, 'id' | 'createdAt'>) => MeetingEntry | void;
  onUpdateMeeting: (meeting: MeetingEntry) => void;
  onDeleteMeeting: (id: string) => void;
  onAddTasksFromMeeting?: (
    tasks: Array<Omit<HouseholdTask, 'id' | 'createdAt'>>
  ) => HouseholdTask[];
  onOpenTasksTab?: () => void;
  onOpenCalendar?: (date?: string) => void;
  selectedMeetingId?: string | null;
  onSelectMeetingId?: (id: string) => void;
  onStartVideoCall?: (callee: FamilyMember, mode?: 'audio' | 'video') => void;
}

function validateExternalDocumentUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function MeetingsView({
  meetings = [],
  familyMembers = [],
  activeMember,
  existingTasks = [],
  onAddMeeting,
  onUpdateMeeting,
  onDeleteMeeting,
  onAddTasksFromMeeting,
  onOpenTasksTab,
  onOpenCalendar,
  selectedMeetingId: propSelectedMeetingId,
  onSelectMeetingId,
  onStartVideoCall,
}: MeetingsViewProps) {
  const [selectedMeetingId, setSelectedMeetingId] = useState<string>(
    propSelectedMeetingId || meetings[0]?.id || ''
  );

  useEffect(() => {
    if (propSelectedMeetingId && meetings.some((m) => m.id === propSelectedMeetingId)) {
      setSelectedMeetingId(propSelectedMeetingId);
    }
  }, [propSelectedMeetingId, meetings]);

  const handleSelectMeeting = useCallback(
    (id: string) => {
      setSelectedMeetingId(id);
      onSelectMeetingId?.(id);
    },
    [onSelectMeetingId]
  );
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isAttendanceModalOpen, setIsAttendanceModalOpen] = useState(false);
  const [isCallMenuOpen, setIsCallMenuOpen] = useState(false);
  const callMenuRef = useRef<HTMLDivElement | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [taskSyncBanner, setTaskSyncBanner] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    if (!isCallMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (callMenuRef.current && !callMenuRef.current.contains(e.target as Node)) {
        setIsCallMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isCallMenuOpen]);

  useEffect(() => {
    if (!isAttendanceModalOpen && !isNewModalOpen && !isCallMenuOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isAttendanceModalOpen) setIsAttendanceModalOpen(false);
      if (isNewModalOpen) setIsNewModalOpen(false);
      if (isCallMenuOpen) setIsCallMenuOpen(false);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isAttendanceModalOpen, isNewModalOpen, isCallMenuOpen]);

  // Reference Document States
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [docUploadNote, setDocUploadNote] = useState('');
  const [docError, setDocError] = useState<string | null>(null);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [isLinkFormOpen, setIsLinkFormOpen] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [viewerProof, setViewerProof] = useState<ProofAttachment | null>(null);

  // New Meeting Form State
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(new Date().toISOString().slice(0, 10));
  const [newTime, setNewTime] = useState('14:00');
  const [newLocation, setNewLocation] = useState('Basaliza Hub Main Lounge');
  const [newAgenda, setNewAgenda] = useState('');

  const selectedMeeting =
    meetings.find((m) => m.id === selectedMeetingId) ?? meetings[0] ?? null;

  const selectedMeetingRef = useRef<MeetingEntry | null>(selectedMeeting);
  selectedMeetingRef.current = selectedMeeting;

  const handleCreateMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const initialAttendees: MeetingAttendee[] = familyMembers.map((m) => ({
      memberId: m.id,
      name: m.name,
      status: 'Present',
      rsvpStatus: 'Pending',
    }));

    const created = onAddMeeting({
      title: newTitle.trim(),
      date: newDate,
      time: newTime,
      location: newLocation.trim() || 'Basaliza Hub',
      agenda: newAgenda.trim() || 'General Committee Discussions',
      attendees: initialAttendees,
      notes: '',
      documents: [],
      whiteboardStrokes: [],
      extractedActionItems: [],
      status: 'Scheduled',
    });

    if (created && created.id) {
      handleSelectMeeting(created.id);
    }

    setNewTitle('');
    setNewAgenda('');
    setIsNewModalOpen(false);
  };

  const handleToggleRsvp = (meeting: MeetingEntry, nextRsvp: 'Confirmed' | 'Declined') => {
    const nowIso = new Date().toISOString();
    const exists = meeting.attendees.some((a) => a.memberId === activeMember.id);
    const updatedAttendees: MeetingAttendee[] = exists
      ? meeting.attendees.map((a) => {
          if (a.memberId !== activeMember.id) return a;
          return {
            ...a,
            rsvpStatus: nextRsvp,
            rsvpAt: nowIso,
            status: nextRsvp === 'Confirmed' ? 'Present' : 'Apology',
          };
        })
      : [
          ...meeting.attendees,
          {
            memberId: activeMember.id,
            name: activeMember.name,
            status: nextRsvp === 'Confirmed' ? 'Present' : 'Apology',
            rsvpStatus: nextRsvp,
            rsvpAt: nowIso,
          },
        ];

    onUpdateMeeting({
      ...meeting,
      attendees: updatedAttendees,
    });
    handleSelectMeeting(meeting.id);
  };

  const handleSetAttendanceStatus = (
    memberId: string,
    targetStatus?: MeetingAttendee['status']
  ) => {
    if (!selectedMeeting) return;
    const exists = selectedMeeting.attendees.some((a) => a.memberId === memberId);
    const updatedAttendees: MeetingAttendee[] = exists
      ? selectedMeeting.attendees.map((a): MeetingAttendee => {
          if (a.memberId !== memberId) return a;
          const nextStatus: MeetingAttendee['status'] =
            targetStatus ??
            (a.status === 'Present' ? 'Absent' : a.status === 'Absent' ? 'Apology' : 'Present');
          return {
            ...a,
            status: nextStatus,
            rsvpStatus: a.rsvpStatus ?? (nextStatus === 'Present' ? 'Confirmed' : 'Pending'),
          };
        })
      : [
          ...selectedMeeting.attendees,
          {
            memberId,
            name: familyMembers.find((m) => m.id === memberId)?.name ?? 'Member',
            status: targetStatus ?? 'Present',
            rsvpStatus: (targetStatus ?? 'Present') === 'Present' ? 'Confirmed' : 'Pending',
          },
        ];

    onUpdateMeeting({
      ...selectedMeeting,
      attendees: updatedAttendees,
    });
  };

  const handleUpdateNotes = (notes: string) => {
    if (!selectedMeeting) return;
    onUpdateMeeting({
      ...selectedMeeting,
      notes,
    });
  };

  const handleUploadDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedMeeting) return;

    setDocError(null);
    setIsUploadingDoc(true);
    try {
      const attachment = await readFileAsProofAttachment(
        file,
        activeMember.name,
        docUploadNote.trim() || undefined
      );
      const newDoc: MeetingDocument = {
        id: attachment.id,
        kind: 'file',
        title: attachment.fileName,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        dataUrl: attachment.dataUrl,
        uploadedBy: attachment.uploadedBy,
        uploadedAt: attachment.uploadedAt,
        note: attachment.note,
      };
      onUpdateMeeting({
        ...selectedMeeting,
        documents: [newDoc, ...(selectedMeeting.documents || [])],
      });
      setDocUploadNote('');
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to attach file.');
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleAddLinkDocument = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMeeting) return;
    setDocError(null);

    const validatedUrl = validateExternalDocumentUrl(linkUrl);
    if (!validatedUrl) {
      setDocError('Please enter a valid http:// or https:// document URL.');
      return;
    }

    const cleanTitle = linkTitle.trim() || validatedUrl;
    const newDoc: MeetingDocument = {
      id: `mdoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'link',
      title: cleanTitle,
      url: validatedUrl,
      uploadedBy: activeMember.name,
      uploadedAt: new Date().toISOString(),
      note: linkNote.trim() || undefined,
    };

    onUpdateMeeting({
      ...selectedMeeting,
      documents: [newDoc, ...(selectedMeeting.documents || [])],
    });
    setLinkTitle('');
    setLinkUrl('');
    setLinkNote('');
    setIsLinkFormOpen(false);
  };

  const handleDeleteDocument = (docId: string) => {
    if (!selectedMeeting) return;
    onUpdateMeeting({
      ...selectedMeeting,
      documents: (selectedMeeting.documents || []).filter((d) => d.id !== docId),
    });
  };

  const handleOpenDocument = (doc: MeetingDocument) => {
    if (doc.kind === 'link' && doc.url) {
      return;
    }
    if (!doc.dataUrl) {
      setDocError('Document binary payload is unavailable in offline compact cache.');
      return;
    }
    setViewerProof({
      id: doc.id,
      fileName: doc.fileName || doc.title,
      mimeType: doc.mimeType || 'application/octet-stream',
      dataUrl: doc.dataUrl,
      uploadedBy: doc.uploadedBy,
      uploadedAt: doc.uploadedAt,
      note: doc.note,
    });
  };

  const handleUpdateWhiteboardStrokes = useCallback(
    (nextStrokes: WhiteboardStroke[], updatedBy: string) => {
      const current = selectedMeetingRef.current;
      if (!current) return;
      onUpdateMeeting({
        ...current,
        whiteboardStrokes: nextStrokes,
        whiteboardUpdatedBy: updatedBy,
        whiteboardUpdatedAt: new Date().toISOString(),
      });
    },
    [onUpdateMeeting]
  );

  const handleSaveWhiteboardSnapshot = useCallback(
    (dataUrl: string, fileName: string, note?: string) => {
      const current = selectedMeetingRef.current;
      if (!current) return;
      const snapshotDoc: MeetingDocument = {
        id: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'whiteboard',
        title: note || 'Whiteboard Snapshot',
        fileName,
        mimeType: 'image/jpeg',
        dataUrl,
        uploadedBy: activeMember.name,
        uploadedAt: new Date().toISOString(),
        note: note || `Whiteboard annotation captured during ${current.title}`,
      };
      onUpdateMeeting({
        ...current,
        documents: [snapshotDoc, ...(current.documents || [])],
      });
    },
    [activeMember.name, onUpdateMeeting]
  );

  const handleGenerateAiSummary = async () => {
    if (!selectedMeeting) return;
    setIsAiLoading(true);
    setAiError(null);
    setTaskSyncBanner(null);

    try {
      const res = await fetch('/api/gemini/meeting-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: selectedMeeting.title,
          date: selectedMeeting.date,
          agenda: selectedMeeting.agenda,
          attendees: selectedMeeting.attendees,
          notes: selectedMeeting.notes,
          familyMembers: familyMembers.map((m) => m.name),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        summary?: string;
        actionItems?: Array<{
          id?: string;
          title: string;
          assignedTo: string;
          category: TaskCategory;
          priority: TaskPriority;
          dueDate: string;
          notes?: string;
        }>;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.summary) {
        throw new Error(data.error || 'Failed to generate AI meeting summary.');
      }

      const incomingItems = Array.isArray(data.actionItems) ? data.actionItems : [];
      const priorItems = selectedMeeting.extractedActionItems || [];
      const existingTitlesInMeeting = new Set(
        priorItems.map((item) => item.title.trim().toLowerCase())
      );
      const existingTaskTitles = new Set(
        existingTasks.map((t) => `${t.title.trim().toLowerCase()}::${t.dueDate}`)
      );

      const newActionItemsToCreate = incomingItems.filter((item) => {
        const titleNorm = item.title.trim().toLowerCase();
        return (
          !existingTitlesInMeeting.has(titleNorm) &&
          !existingTaskTitles.has(`${titleNorm}::${item.dueDate}`)
        );
      });

      let addedTasks: HouseholdTask[] = [];
      if (onAddTasksFromMeeting && newActionItemsToCreate.length > 0) {
        addedTasks = onAddTasksFromMeeting(
          newActionItemsToCreate.map((item) => ({
            title: item.title,
            category: item.category || 'Errands',
            assignedTo: item.assignedTo || activeMember.name,
            dueDate: item.dueDate || selectedMeeting.date,
            recurrence: 'Once',
            priority: item.priority || 'Medium',
            status: 'To Do',
            notes: [
              item.notes,
              `Extracted from meeting "${selectedMeeting.title}" (${selectedMeeting.date})`,
            ]
              .filter(Boolean)
              .join(' — '),
          }))
        );
      }

      const mergedActionItems: MeetingActionItem[] = [
        ...priorItems,
        ...newActionItemsToCreate.map((item, idx) => ({
          id: item.id || `act-${Date.now()}-${idx}`,
          title: item.title,
          assignedTo: item.assignedTo || activeMember.name,
          category: item.category || 'Errands',
          priority: item.priority || 'Medium',
          dueDate: item.dueDate || selectedMeeting.date,
          notes: item.notes,
          taskId: addedTasks[idx]?.id,
        })),
      ];

      onUpdateMeeting({
        ...selectedMeeting,
        aiSummary: data.summary,
        extractedActionItems: mergedActionItems,
        status: 'Completed',
      });

      if (addedTasks.length > 0) {
        setTaskSyncBanner(
          `${addedTasks.length} action item${addedTasks.length === 1 ? '' : 's'} automatically added to Task Manager.`
        );
      } else if (mergedActionItems.length > 0) {
        setTaskSyncBanner('Meeting summary updated. Extracted action items are already in Task Manager.');
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI meeting summary.');
    } finally {
      setIsAiLoading(false);
    }
  };

  const meetingDocuments = selectedMeeting?.documents || [];
  const extractedItems = selectedMeeting?.extractedActionItems || [];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col gap-4 rounded-2xl bg-gradient-to-r from-teal-950 via-teal-900 to-indigo-950 p-6 text-white shadow-sm md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-300">
            Committee Governance &amp; Collaboration
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white md:text-3xl">
            Meetings, Whiteboard &amp; AI Minutes
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-300">
            Review pre-read documents, collaborate on the live meeting whiteboard, mark attendance, and auto-sync extracted AI action items to Task Manager.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsNewModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-600 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Schedule Meeting</span>
        </button>
      </div>

      {meetings.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400">
            <Calendar className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              No Committee Meetings Scheduled
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Schedule your first committee meeting to attach documents, sketch on the shared whiteboard, mark attendance, and extract AI action items.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsNewModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-900 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create First Meeting</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Left Column: Meetings Sidebar List */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
              All Meetings ({meetings.length})
            </h3>
            <div className="space-y-2.5 max-h-[820px] overflow-y-auto pr-1">
              {meetings.map((meeting) => {
                const isSelected = meeting.id === selectedMeeting?.id;
                const presentCount = meeting.attendees.filter((a) => a.status === 'Present').length;
                const rsvpConfirmedCount = meeting.attendees.filter(
                  (a) => a.rsvpStatus === 'Confirmed'
                ).length;
                const myAttendee = meeting.attendees.find((a) => a.memberId === activeMember.id);
                const myRsvp = myAttendee?.rsvpStatus || 'Pending';
                const docCount = meeting.documents?.length || 0;
                const actionCount = meeting.extractedActionItems?.length || 0;
                return (
                  <div
                    key={meeting.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectMeeting(meeting.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectMeeting(meeting.id);
                      }
                    }}
                    className={`w-full cursor-pointer text-left rounded-xl border p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                      isSelected
                        ? 'border-teal-700 bg-teal-50/80 dark:border-teal-500 dark:bg-teal-950/40'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {meeting.title}
                      </h4>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          meeting.status === 'Completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {meeting.status}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span>{meeting.date}</span>
                      <span aria-hidden="true">·</span>
                      <span>{meeting.time}</span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800/80 pt-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          {rsvpConfirmedCount}/{familyMembers.length} RSVP&apos;d
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{presentCount} present</span>
                        {docCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{docCount} doc{docCount === 1 ? '' : 's'}</span>
                          </>
                        )}
                        {actionCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-teal-700 dark:text-teal-400 font-semibold">
                              {actionCount} task{actionCount === 1 ? '' : 's'}
                            </span>
                          </>
                        )}
                      </div>

                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {myRsvp === 'Confirmed' ? (
                          <>
                            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white">
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>RSVP Confirmed</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleRsvp(meeting, 'Declined')}
                              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300 transition-colors"
                              title="Decline meeting RSVP"
                            >
                              Decline
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleRsvp(meeting, 'Confirmed')}
                              className="inline-flex items-center gap-1 rounded-lg bg-teal-900 dark:bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors"
                              title="Confirm your attendance in advance"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>RSVP</span>
                            </button>
                            {myRsvp === 'Declined' ? (
                              <span className="rounded-lg bg-red-50 dark:bg-red-950/60 px-2 py-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                                Declined
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleToggleRsvp(meeting, 'Declined')}
                                aria-label={`Decline ${meeting.title}`}
                                title="Decline RSVP"
                                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-300 transition-colors"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 2 Columns: Selected Meeting Workspace */}
          {selectedMeeting && (
            <div className="lg:col-span-2 space-y-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
                {/* Meeting Title & Actions */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 dark:border-slate-800 pb-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-teal-800 dark:text-teal-300">
                      <span>{selectedMeeting.location}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {selectedMeeting.date} at {selectedMeeting.time}
                      </span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                      {selectedMeeting.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenCalendar && (
                      <button
                        type="button"
                        onClick={() => onOpenCalendar(selectedMeeting.date)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-2 text-xs font-semibold text-indigo-900 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors whitespace-nowrap shrink-0"
                        title={`View ${selectedMeeting.date} in Family Calendar`}
                      >
                        <Calendar className="h-4 w-4 text-indigo-700 dark:text-indigo-300" aria-hidden="true" />
                        <span>View on Calendar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setIsAttendanceModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Users className="h-4 w-4 text-teal-600" aria-hidden="true" />
                      <span>
                        Attendance ({selectedMeeting.attendees.filter((a) => a.status === 'Present').length})
                      </span>
                    </button>

                    {onStartVideoCall && familyMembers.some((m) => m.id !== activeMember.id) && (
                      <div ref={callMenuRef} className="relative">
                        <button
                          type="button"
                          onClick={() => setIsCallMenuOpen((v) => !v)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3 py-2 text-xs font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Video className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                          <span>Call Member</span>
                        </button>

                        {isCallMenuOpen && (
                          <div className="absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 shadow-xl">
                            <p className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                              Start In-App Call
                            </p>
                            <div className="max-h-52 overflow-y-auto py-1 divide-y divide-slate-50 dark:divide-slate-800">
                              {familyMembers
                                .filter((m) => m.id !== activeMember.id)
                                .map((member) => (
                                  <div
                                    key={member.id}
                                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-teal-50/70 dark:hover:bg-slate-800/80"
                                  >
                                    <MemberAvatar member={member} size="sm" showOnlineStatus />
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                        {member.name}
                                      </p>
                                      <p className="text-[10px] text-slate-500">{member.role}</p>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setIsCallMenuOpen(false);
                                          onStartVideoCall(member, 'audio');
                                        }}
                                        aria-label={`Audio call ${member.name}`}
                                        title={`Audio Call ${member.name}`}
                                        className="rounded-md border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 p-1.5 text-teal-800 dark:text-teal-300 hover:bg-teal-800 hover:text-white transition-colors"
                                      >
                                        <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setIsCallMenuOpen(false);
                                          onStartVideoCall(member, 'video');
                                        }}
                                        aria-label={`Video call ${member.name}`}
                                        title={`Video Call ${member.name}`}
                                        className="rounded-md bg-teal-800 p-1.5 text-white hover:bg-teal-700 transition-colors"
                                      >
                                        <Video className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const deletingId = selectedMeeting.id;
                        const nextId = meetings.find((m) => m.id !== deletingId)?.id || '';
                        onDeleteMeeting(deletingId);
                        handleSelectMeeting(nextId);
                      }}
                      className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-2 text-red-600 dark:text-red-400 hover:bg-red-100"
                      title="Delete Meeting"
                      aria-label="Delete Meeting"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Agenda & Attendance + RSVP Roster */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Meeting Agenda</p>
                    <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                      {selectedMeeting.agenda}
                    </p>
                  </div>

                  {(() => {
                    const confirmedCount = familyMembers.filter(
                      (m) =>
                        selectedMeeting.attendees.find((a) => a.memberId === m.id)?.rsvpStatus ===
                        'Confirmed'
                    ).length;
                    const declinedCount = familyMembers.filter(
                      (m) =>
                        selectedMeeting.attendees.find((a) => a.memberId === m.id)?.rsvpStatus ===
                        'Declined'
                    ).length;
                    const pendingCount = Math.max(
                      0,
                      familyMembers.length - confirmedCount - declinedCount
                    );
                    const myRsvpStatus =
                      selectedMeeting.attendees.find((a) => a.memberId === activeMember.id)
                        ?.rsvpStatus || 'Pending';

                    return (
                      <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                              RSVP &amp; Attendance Roster
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-0.5">
                              {confirmedCount} Confirmed · {pendingCount} Pending · {declinedCount} Declined
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsAttendanceModalOpen(true)}
                            className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                          >
                            Mark Attendance →
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
                          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            Your RSVP:{' '}
                            <span
                              className={
                                myRsvpStatus === 'Confirmed'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : myRsvpStatus === 'Declined'
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }
                            >
                              {myRsvpStatus}
                            </span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleToggleRsvp(selectedMeeting, 'Confirmed')}
                              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                myRsvpStatus === 'Confirmed'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-teal-900 dark:bg-teal-700 text-white hover:bg-teal-800'
                              }`}
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              <span>{myRsvpStatus === 'Confirmed' ? 'Confirmed' : 'Confirm RSVP'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleRsvp(selectedMeeting, 'Declined')}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                myRsvpStatus === 'Declined'
                                  ? 'bg-red-600 text-white'
                                  : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-red-50 hover:text-red-700'
                              }`}
                            >
                              Decline
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 text-xs">
                          {familyMembers.map((m) => {
                            const att = selectedMeeting.attendees.find((a) => a.memberId === m.id);
                            const status = att?.status || 'Present';
                            const rsvp = att?.rsvpStatus || 'Pending';
                            const isConfirmed = rsvp === 'Confirmed';
                            const isDeclined = rsvp === 'Declined';
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setIsAttendanceModalOpen(true)}
                                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                                  isConfirmed
                                    ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                                    : isDeclined
                                    ? 'bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-200'
                                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                                title={`${m.name} · RSVP: ${rsvp} · Attendance: ${status}`}
                              >
                                <span>{m.name.split(' ')[0]}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold">
                                  {isConfirmed
                                    ? 'RSVP ✓'
                                    : isDeclined
                                    ? 'Declined'
                                    : 'Pending'}
                                </span>
                                <span className="opacity-75">({status})</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Reference Documents & Pre-Read Materials */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                        Reference Documents &amp; Pre-Read Files ({meetingDocuments.length})
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Upload files or link external documents for committee members to review before or during the meeting.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,image/*"
                        onChange={(e) => void handleUploadDocument(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={isUploadingDoc}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Upload className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                        <span>{isUploadingDoc ? 'Uploading...' : 'Upload File'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsLinkFormOpen((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 px-3 py-1.5 text-xs font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Link Document</span>
                      </button>
                    </div>
                  </div>

                  {/* Optional upload note */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={docUploadNote}
                      onChange={(e) => setDocUploadNote(e.target.value)}
                      placeholder="Optional note before uploading a file (e.g. Q4 Budget Spreadsheet)"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  {/* Add External Link Inline Form */}
                  {isLinkFormOpen && (
                    <form
                      onSubmit={handleAddLinkDocument}
                      className="rounded-lg border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 p-3.5 space-y-3"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            Document Title *
                          </label>
                          <input
                            type="text"
                            required
                            value={linkTitle}
                            onChange={(e) => setLinkTitle(e.target.value)}
                            placeholder="e.g. School Fee Schedule PDF"
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            Document URL (https://) *
                          </label>
                          <input
                            type="url"
                            required
                            value={linkUrl}
                            onChange={(e) => setLinkUrl(e.target.value)}
                            placeholder="https://docs.google.com/..."
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={linkNote}
                          onChange={(e) => setLinkNote(e.target.value)}
                          placeholder="Optional review guidance for members..."
                          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none"
                        />
                        <div className="flex items-center justify-end gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setIsLinkFormOpen(false)}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="rounded-lg bg-teal-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                          >
                            Attach Link
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {docError && (
                    <p className="rounded-lg bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                      {docError}
                    </p>
                  )}

                  {meetingDocuments.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                      No reference documents or whiteboard snapshots attached yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                      {meetingDocuments.map((doc) => {
                        const isLink = doc.kind === 'link' && doc.url;
                        const isWhiteboard = doc.kind === 'whiteboard';
                        return (
                          <div
                            key={doc.id}
                            className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-teal-700 dark:text-teal-300 shrink-0">
                                {isLink ? (
                                  <Link2 className="h-4 w-4" aria-hidden="true" />
                                ) : isWhiteboard || doc.mimeType?.startsWith('image/') ? (
                                  <ImageIcon className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <Paperclip className="h-4 w-4" aria-hidden="true" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                  {doc.title}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  <span>{isWhiteboard ? 'Whiteboard Snapshot' : isLink ? 'External Link' : 'Uploaded File'}</span>
                                  <span aria-hidden="true"> · </span>
                                  <span>Added by {doc.uploadedBy}</span>
                                  <span aria-hidden="true"> · </span>
                                  <span className="font-mono tabular-nums">
                                    {new Date(doc.uploadedAt).toLocaleDateString()}
                                  </span>
                                </p>
                                {doc.note && (
                                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                                    {doc.note}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {isLink ? (
                                <a
                                  href={doc.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-2.5 py-1 text-[11px] font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-100 whitespace-nowrap"
                                >
                                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                  <span>Open Link</span>
                                </a>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenDocument(doc)}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                                  >
                                    <FileText className="h-3 w-3" aria-hidden="true" />
                                    <span>Preview</span>
                                  </button>
                                  {doc.dataUrl && (
                                    <a
                                      href={doc.dataUrl}
                                      download={doc.fileName || `${doc.title}.jpg`}
                                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 whitespace-nowrap"
                                    >
                                      <Download className="h-3 w-3" aria-hidden="true" />
                                      <span>Download</span>
                                    </a>
                                  )}
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteDocument(doc.id)}
                                aria-label={`Remove ${doc.title}`}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Collaborative Digital Whiteboard */}
                <MeetingWhiteboard
                  meetingId={selectedMeeting.id}
                  meetingTitle={selectedMeeting.title}
                  strokes={selectedMeeting.whiteboardStrokes || []}
                  activeMember={activeMember}
                  lastUpdatedBy={selectedMeeting.whiteboardUpdatedBy}
                  lastUpdatedAt={selectedMeeting.whiteboardUpdatedAt}
                  onUpdateStrokes={handleUpdateWhiteboardStrokes}
                  onSaveSnapshot={handleSaveWhiteboardSnapshot}
                />

                {/* Meeting Notes Editor */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-900 dark:text-slate-100">
                      Raw Meeting Notes &amp; Discussions
                    </label>
                    <span className="text-[11px] text-slate-500">Auto-saved to hub state</span>
                  </div>
                  <textarea
                    rows={6}
                    value={selectedMeeting.notes}
                    onChange={(e) => handleUpdateNotes(e.target.value)}
                    placeholder="Type discussion points, motions, budget decisions, and who is responsible for follow-up tasks..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none leading-relaxed"
                  />
                </div>

                {/* AI Summary & Auto-Extracted Tasks Section */}
                <div className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/50 dark:bg-teal-950/20 p-5 space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                        AI Meeting Minutes &amp; Action Item Extractor
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Synthesizes executive minutes from attendance and notes, and automatically adds action items to Task Manager.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleGenerateAiSummary()}
                      disabled={isAiLoading}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-900 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isAiLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                      <span>{isAiLoading ? 'Generating & Extracting...' : 'Generate AI Summary'}</span>
                    </button>
                  </div>

                  {aiError && (
                    <p className="rounded-lg bg-red-50 dark:bg-red-950/50 p-3 text-xs text-red-700 dark:text-red-300">
                      {aiError}
                    </p>
                  )}

                  {taskSyncBanner && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>{taskSyncBanner}</span>
                      </span>
                      {onOpenTasksTab && (
                        <button
                          type="button"
                          onClick={onOpenTasksTab}
                          className="font-semibold text-teal-800 dark:text-teal-300 hover:underline whitespace-nowrap"
                        >
                          Open Task Manager →
                        </button>
                      )}
                    </div>
                  )}

                  {selectedMeeting.aiSummary && (
                    <div className="rounded-lg border border-teal-200/80 dark:border-teal-900/50 bg-white dark:bg-slate-950 p-4 space-y-2">
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                        <span className="text-xs font-semibold text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Executive Meeting Summary
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(selectedMeeting.aiSummary || '');
                              setCopiedSummary(true);
                              window.setTimeout(() => setCopiedSummary(false), 2000);
                            } catch {
                              // Clipboard error
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                            copiedSummary
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                          }`}
                        >
                          {copiedSummary && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          <span>{copiedSummary ? 'Copied' : 'Copy Summary'}</span>
                        </button>
                      </div>
                      <div className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed pt-1">
                        {selectedMeeting.aiSummary}
                      </div>
                    </div>
                  )}

                  {extractedItems.length > 0 && (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                          <ClipboardList className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                          <span>Extracted Action Items ({extractedItems.length} synced to Task Manager)</span>
                        </span>
                        {onOpenTasksTab && (
                          <button
                            type="button"
                            onClick={onOpenTasksTab}
                            className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                          >
                            View All in Tasks →
                          </button>
                        )}
                      </div>

                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {extractedItems.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {item.title}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span>Assigned to {item.assignedTo}</span>
                                <span aria-hidden="true"> · </span>
                                <span>{item.category}</span>
                                <span aria-hidden="true"> · </span>
                                <span className="font-mono tabular-nums">Due {item.dueDate}</span>
                              </p>
                            </div>
                            <span
                              className={`text-[11px] font-semibold shrink-0 ${
                                item.priority === 'High'
                                  ? 'text-red-700 dark:text-red-400'
                                  : item.priority === 'Medium'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {item.priority} Priority
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Attendance Modal */}
      {isAttendanceModalOpen && selectedMeeting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mark Meeting Attendance"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAttendanceModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-fadeIn"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Mark Committee Attendance
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedMeeting.title} · Select Present, Absent, or Apology for each member
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAttendanceModalOpen(false)}
                aria-label="Close attendance modal"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
              {familyMembers.map((member) => {
                const att = selectedMeeting.attendees.find((a) => a.memberId === member.id);
                const status = att?.status || 'Present';
                const rsvpStatus = att?.rsvpStatus || 'Pending';
                return (
                  <div
                    key={member.id}
                    className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3"
                  >
                    <div className="flex items-center gap-3">
                      <MemberAvatar member={member} size="sm" showOnlineStatus />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{member.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {member.role} ·{' '}
                          <span
                            className={
                              rsvpStatus === 'Confirmed'
                                ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                : rsvpStatus === 'Declined'
                                ? 'font-semibold text-red-700 dark:text-red-400'
                                : 'font-medium text-amber-700 dark:text-amber-400'
                            }
                          >
                            RSVP: {rsvpStatus}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(['Present', 'Absent', 'Apology'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleSetAttendanceStatus(member.id, st)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            status === st
                              ? st === 'Present'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : st === 'Absent'
                                ? 'bg-red-600 text-white shadow-xs'
                                : 'bg-amber-600 text-white shadow-xs'
                              : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {st}
                        </button>
                      ))}

                      {onStartVideoCall && member.id !== activeMember.id && (
                        <div className="ml-2 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setIsAttendanceModalOpen(false);
                              onStartVideoCall(member, 'audio');
                            }}
                            className="rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-200 p-1.5 hover:bg-teal-800 hover:text-white transition-colors"
                            title={`Audio Call ${member.name}`}
                            aria-label={`Audio Call ${member.name}`}
                          >
                            <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsAttendanceModalOpen(false);
                              onStartVideoCall(member, 'video');
                            }}
                            className="rounded-lg bg-teal-800 text-white p-1.5 hover:bg-teal-700 transition-colors"
                            title={`Video Call ${member.name}`}
                            aria-label={`Video Call ${member.name}`}
                          >
                            <Video className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsAttendanceModalOpen(false)}
                className="rounded-xl bg-teal-900 px-5 py-2 text-xs font-bold text-white hover:bg-teal-800"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule New Meeting Modal */}
      {isNewModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Schedule Committee Meeting"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsNewModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-fadeIn"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Schedule New Committee Meeting
              </h3>
              <button
                type="button"
                onClick={() => setIsNewModalOpen(false)}
                aria-label="Close schedule meeting modal"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateMeeting} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Meeting Title *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Q1 Budget & Utility Review"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Date</label>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Time</label>
                  <input
                    type="time"
                    required
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Location</label>
                <input
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="e.g. Main Lounge or In-App Call"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Agenda Topics</label>
                <textarea
                  rows={3}
                  value={newAgenda}
                  onChange={(e) => setNewAgenda(e.target.value)}
                  placeholder="List agenda items to be discussed..."
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/30 px-3.5 py-2.5 text-[11px] text-indigo-900 dark:text-indigo-200">
                All {familyMembers.length} committee members will automatically see this meeting block on their Family Calendar schedules.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-teal-900 px-5 py-2 text-xs font-bold text-white hover:bg-teal-800"
                >
                  Schedule Meeting
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Document & Whiteboard Image Preview Modal */}
      <ProofViewerModal
        proof={viewerProof}
        subjectLabel={selectedMeeting?.title}
        headingLabel="Meeting Document & Attachment"
        onClose={() => setViewerProof(null)}
      />
    </div>
  );
}

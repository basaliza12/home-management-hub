import { ArrowUpDown, CheckCircle2, CheckSquare, ClipboardList, Clock, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  FamilyMember,
  HouseholdTask,
  TaskCategory,
  TaskPriority,
  TaskStatus,
} from '../types/hub';
import { toLocalDateKey } from '../utils/storage';

interface TaskManagerViewProps {
  tasks: HouseholdTask[];
  members: FamilyMember[];
  globalSearch?: string;
  onAddTask: (input: Omit<HouseholdTask, 'id' | 'createdAt'>) => void;
  onUpdateTaskStatus: (id: string, status: TaskStatus) => void;
  onUpdateTaskPriority: (id: string, priority: TaskPriority) => void;
  onDeleteTask: (id: string) => void;
  onDeleteMultipleTasks?: (ids: string[]) => void;
  onBatchUpdateTaskStatus?: (ids: string[], status: TaskStatus) => void;
  onAutoDistributeTasks?: () => void;
}

const TASK_CATEGORIES: TaskCategory[] = [
  'Cleaning',
  'Maintenance',
  'Errands',
  'School',
  'Garden',
  'Kitchen',
];

const CATEGORY_EMOJI: Record<TaskCategory, string> = {
  Cleaning: '🧹',
  Maintenance: '🔧',
  Errands: '🛒',
  School: '📚',
  Garden: '🌿',
  Kitchen: '🍳',
};

type TaskSortOption = 'priority-desc' | 'priority-asc' | 'due-asc' | 'due-desc';

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

export function TaskManagerView({
  tasks,
  members,
  globalSearch = '',
  onAddTask,
  onUpdateTaskStatus,
  onUpdateTaskPriority,
  onDeleteTask,
  onDeleteMultipleTasks,
  onBatchUpdateTaskStatus,
  onAutoDistributeTasks,
}: TaskManagerViewProps) {
  const todayStr = toLocalDateKey();

  const assignableMembers = useMemo(
    () =>
      members.filter(
        (m) =>
          m.name.trim().toLowerCase() !== 'system administrator' &&
          String(m.role).trim().toLowerCase() !== 'system administrator'
      ),
    [members]
  );

  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'All'>('All');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'All'>('All');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<TaskSortOption>('priority-desc');
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>('Cleaning');
  const [assignedTo, setAssignedTo] = useState(assignableMembers[0]?.name ?? 'Head of Household');
  const [dueDate, setDueDate] = useState(todayStr);
  const [recurrence, setRecurrence] = useState<HouseholdTask['recurrence']>('Once');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (assignableMembers.length === 0) return;
    if (!assignableMembers.some((m) => m.name === assignedTo)) {
      setAssignedTo(assignableMembers[0].name);
    }
  }, [assignableMembers, assignedTo]);

  const filteredTasks = useMemo(() => {
    const gq = globalSearch.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (statusFilter !== 'All' && t.status !== statusFilter) return false;
        if (priorityFilter !== 'All' && t.priority !== priorityFilter) return false;
        if (assigneeFilter !== 'All' && t.assignedTo !== assigneeFilter) return false;
        if (gq) {
          return (
            t.title.toLowerCase().includes(gq) ||
            t.category.toLowerCase().includes(gq) ||
            t.assignedTo.toLowerCase().includes(gq) ||
            t.priority.toLowerCase().includes(gq) ||
            t.status.toLowerCase().includes(gq) ||
            (t.notes ?? '').toLowerCase().includes(gq)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'priority-desc') {
          const diff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
          return diff !== 0 ? diff : a.dueDate.localeCompare(b.dueDate);
        }
        if (sortBy === 'priority-asc') {
          const diff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
          return diff !== 0 ? diff : a.dueDate.localeCompare(b.dueDate);
        }
        if (sortBy === 'due-desc') {
          return b.dueDate.localeCompare(a.dueDate);
        }
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [tasks, statusFilter, priorityFilter, assigneeFilter, sortBy, globalSearch]);

  const counts = useMemo(() => {
    return {
      todo: tasks.filter((t) => t.status === 'To Do').length,
      inProgress: tasks.filter((t) => t.status === 'In Progress').length,
      done: tasks.filter((t) => t.status === 'Done').length,
      highPriorityOpen: tasks.filter((t) => t.priority === 'High' && t.status !== 'Done').length,
    };
  }, [tasks]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddTask({
      title: title.trim(),
      category,
      assignedTo,
      dueDate: dueDate || todayStr,
      recurrence,
      priority,
      status: 'To Do',
      notes: notes.trim() || undefined,
    });
    setTitle('');
    setNotes('');
  };

  const togglePriorityColumnSort = () => {
    setSortBy((prev) => (prev === 'priority-desc' ? 'priority-asc' : 'priority-desc'));
  };

  const toggleSelectAllTasks = () => {
    if (selectedTaskIds.length === filteredTasks.length) {
      setSelectedTaskIds([]);
    } else {
      setSelectedTaskIds(filteredTasks.map((t) => t.id));
    }
  };

  const toggleSelectOneTask = (id: string) => {
    setSelectedTaskIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmBulkDeleteTasks = () => {
    if (selectedTaskIds.length === 0) return;
    if (onDeleteMultipleTasks) {
      onDeleteMultipleTasks(selectedTaskIds);
    } else {
      selectedTaskIds.forEach((id) => onDeleteTask(id));
    }
    setSelectedTaskIds([]);
    setConfirmBulkDelete(false);
  };

  const handleBulkStatusUpdate = (status: TaskStatus) => {
    if (selectedTaskIds.length === 0) return;
    if (onBatchUpdateTaskStatus) {
      onBatchUpdateTaskStatus(selectedTaskIds, status);
    } else {
      selectedTaskIds.forEach((id) => onUpdateTaskStatus(id, status));
    }
    setSelectedTaskIds([]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-900 text-white shrink-0">
            <CheckSquare className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Organize chores, errands, and family responsibilities by priority
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              ✅ Household Task Management
            </h1>
          </div>
        </div>
      </div>

      {/* Colorful Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">📋 To Do</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-950 dark:text-amber-100">
            {counts.todo}
          </p>
        </div>
        <div className="rounded-xl border border-teal-200 dark:border-teal-900/50 bg-teal-50/70 dark:bg-teal-950/30 px-4 py-3">
          <p className="text-xs font-semibold text-teal-800 dark:text-teal-300">⚡ In Progress</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-teal-950 dark:text-teal-100">
            {counts.inProgress}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">✅ Completed</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-950 dark:text-emerald-100">
            {counts.done}
          </p>
        </div>
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 px-4 py-3">
          <p className="text-xs font-semibold text-rose-800 dark:text-rose-300">🔥 High Priority Open</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-950 dark:text-rose-100">
            {counts.highPriorityOpen}
          </p>
        </div>
      </div>

      {/* Add Task Form */}
      <section className="rounded-xl border border-teal-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-teal-100 dark:border-slate-800 bg-gradient-to-r from-teal-50/80 to-white dark:from-slate-800/80 dark:to-slate-900 px-5 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-900 text-white shrink-0">
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              📝 Assign New Household Task
            </h2>
          </div>
          <span className="hidden sm:inline text-[11px] font-medium text-teal-800 dark:text-teal-300">
            Assigned tasks are automatically sent to the member&apos;s inbox
          </span>
        </div>
        <form onSubmit={handleSubmit} className="p-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="task-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Task Title
            </label>
            <input
              id="task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Service kitchen water filter"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="task-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Category
            </label>
            <select
              id="task-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskCategory)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              {TASK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_EMOJI[c]} {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="task-assignee" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Assigned To
            </label>
            <select
              id="task-assignee"
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              {assignableMembers.map((m) => (
                <option key={m.id} value={m.name}>
                  {m.accountLabel ? `${m.name} (${m.accountLabel})` : m.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="task-due" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Due Date
            </label>
            <input
              id="task-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="task-rec" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Recurrence
            </label>
            <select
              id="task-rec"
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as HouseholdTask['recurrence'])}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              <option value="Once">Once</option>
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
            </select>
          </div>

          <div>
            <label htmlFor="task-prio" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Priority
            </label>
            <select
              id="task-prio"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            >
              <option value="High">🔴 High</option>
              <option value="Medium">🟡 Medium</option>
              <option value="Low">🟢 Low</option>
            </select>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="task-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Notes (Optional)
            </label>
            <input
              id="task-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any instructions or checklist items..."
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2 flex items-end gap-2">
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-900 dark:bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 dark:hover:bg-teal-600 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Task</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkMode(!bulkMode);
                if (bulkMode) setSelectedTaskIds([]);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                bulkMode
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
              title="Toggle bulk deletion and batch status mode"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{bulkMode ? 'Cancel Bulk' : 'Bulk Delete'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Filters & Priority Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['All', 'To Do', 'In Progress', 'Done'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-teal-900 dark:bg-teal-700 text-white font-semibold'
                  : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter tasks by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'All')}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
          >
            <option value="All">All Priorities</option>
            <option value="High">🔴 High Priority</option>
            <option value="Medium">🟡 Medium Priority</option>
            <option value="Low">🟢 Low Priority</option>
          </select>

          <select
            aria-label="Filter tasks by assignee"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
          >
            <option value="All">All Family Members</option>
            {assignableMembers.map((m) => (
              <option key={m.id} value={m.name}>
                {m.accountLabel ? `${m.name} (${m.accountLabel})` : m.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort tasks"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as TaskSortOption)}
            className="rounded-lg border border-teal-300 dark:border-teal-700 bg-teal-50/60 dark:bg-teal-950/60 px-3 py-1.5 text-xs font-semibold text-teal-950 dark:text-teal-200 focus:border-teal-800 dark:focus:border-teal-500 focus:outline-none"
          >
            <option value="priority-desc">Sort: Priority (High to Low)</option>
            <option value="priority-asc">Sort: Priority (Low to High)</option>
            <option value="due-asc">Sort: Due Date (Earliest)</option>
            <option value="due-desc">Sort: Due Date (Latest)</option>
          </select>

          {onAutoDistributeTasks && assignableMembers.length > 0 && (
            <button
              type="button"
              onClick={onAutoDistributeTasks}
              title="Automatically distribute active chores evenly across all family members"
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/60 px-3 py-1.5 text-xs font-semibold text-teal-950 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors whitespace-nowrap shrink-0"
            >
              <span>⚖️ Auto-Balance Chores</span>
            </button>
          )}
        </div>
      </div>

      {/* Tasks Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {bulkMode && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-200 bg-rose-50/70 px-5 py-3 dark:border-rose-900/60 dark:bg-rose-950/30">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleSelectAllTasks}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {selectedTaskIds.length === filteredTasks.length && filteredTasks.length > 0
                  ? 'Deselect All'
                  : `Select All (${filteredTasks.length})`}
              </button>
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {selectedTaskIds.length} task{selectedTaskIds.length === 1 ? '' : 's'} selected
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={selectedTaskIds.length === 0}
                onClick={() => handleBulkStatusUpdate('Done')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mark Done ({selectedTaskIds.length})</span>
              </button>
              <button
                type="button"
                disabled={selectedTaskIds.length === 0}
                onClick={() => handleBulkStatusUpdate('In Progress')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>In Progress ({selectedTaskIds.length})</span>
              </button>
              {confirmBulkDelete ? (
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-2.5 py-1 dark:border-rose-800 dark:bg-slate-900">
                  <span className="text-[11px] font-semibold text-rose-800 dark:text-rose-200">
                    Delete {selectedTaskIds.length}?
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmBulkDeleteTasks}
                    className="rounded bg-rose-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-800"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(false)}
                    className="rounded px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={selectedTaskIds.length === 0}
                  onClick={() => setConfirmBulkDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete Selected ({selectedTaskIds.length})</span>
                </button>
              )}
            </div>
          </div>
        )}
        {filteredTasks.length === 0 ? (
          <p className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No matching tasks found.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {bulkMode && (
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all tasks"
                        checked={
                          filteredTasks.length > 0 &&
                          selectedTaskIds.length === filteredTasks.length
                        }
                        onChange={toggleSelectAllTasks}
                        className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800 dark:border-slate-600 dark:bg-slate-950"
                      />
                    </th>
                  )}
                  <th className="px-5 py-3">Task</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Assigned To</th>
                  <th className="px-4 py-3">Due &amp; Cadence</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={togglePriorityColumnSort}
                      className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200 hover:text-teal-900 dark:hover:text-teal-300 whitespace-nowrap"
                      title="Toggle priority sort order"
                    >
                      <span>Priority</span>
                      <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTasks.map((t) => (
                  <tr
                    key={t.id}
                    className={`hover:bg-teal-50/25 dark:hover:bg-slate-800/60 transition-colors ${
                      bulkMode && selectedTaskIds.includes(t.id)
                        ? 'bg-teal-50/50 dark:bg-teal-950/20'
                        : ''
                    }`}
                  >
                    {bulkMode && (
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${t.title}`}
                          checked={selectedTaskIds.includes(t.id)}
                          onChange={() => toggleSelectOneTask(t.id)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-900 focus:ring-teal-800 dark:border-slate-600 dark:bg-slate-950"
                        />
                      </td>
                    )}
                    <td className="px-5 py-3.5">
                      <p
                        className={`text-sm font-medium ${
                          t.status === 'Done'
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {t.title}
                      </p>
                      {t.notes && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t.notes}</p>}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-indigo-800 dark:text-indigo-300 whitespace-nowrap">
                      {CATEGORY_EMOJI[t.category]} {t.category}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {(() => {
                        const matched = assignableMembers.find((m) => m.name === t.assignedTo);
                        return matched?.accountLabel
                          ? `${t.assignedTo} (${matched.accountLabel})`
                          : t.assignedTo;
                      })()}
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {t.dueDate} · {t.recurrence}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <select
                        aria-label={`Priority for ${t.title}`}
                        value={t.priority}
                        onChange={(e) => onUpdateTaskPriority(t.id, e.target.value as TaskPriority)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-semibold focus:outline-none ${
                          t.priority === 'High'
                            ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                            : t.priority === 'Medium'
                            ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                            : 'border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200'
                        }`}
                      >
                        <option value="High">🔴 High</option>
                        <option value="Medium">🟡 Medium</option>
                        <option value="Low">🟢 Low</option>
                      </select>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <select
                        aria-label={`Status for ${t.title}`}
                        value={t.status}
                        onChange={(e) => onUpdateTaskStatus(t.id, e.target.value as TaskStatus)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-semibold focus:outline-none ${
                          t.status === 'Done'
                            ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                            : t.status === 'In Progress'
                            ? 'border-teal-200 dark:border-teal-800/70 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                            : 'border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        <option value="To Do">📋 To Do</option>
                        <option value="In Progress">⚡ In Progress</option>
                        <option value="Done">✅ Done</option>
                      </select>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onDeleteTask(t.id)}
                        aria-label={`Delete ${t.title}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

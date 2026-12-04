import {
  AlertTriangle,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react';

export type ErrorCategory = 'network' | 'permission' | 'validation' | 'storage' | 'unknown';

export interface AppError {
  id: string;
  category: ErrorCategory;
  title: string;
  message: string;
  hint?: string;
  timestamp: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export interface NormalizeErrorOptions {
  category?: ErrorCategory;
  title?: string;
  context?: 'member-registration' | 'household-record' | 'request' | 'proof' | 'sync' | 'general';
  hint?: string;
  retryLabel?: string;
  onRetry?: () => void;
}

function extractRawErrorMessage(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '');
  }
  return '';
}

function extractErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '').toLowerCase();
  }
  return '';
}

export function normalizeAppError(
  error: unknown,
  options: NormalizeErrorOptions = {}
): AppError {
  if (
    error &&
    typeof error === 'object' &&
    'id' in error &&
    'category' in error &&
    'title' in error &&
    'message' in error
  ) {
    const existing = error as AppError;
    return {
      ...existing,
      onRetry: options.onRetry ?? existing.onRetry,
      retryLabel: options.retryLabel ?? existing.retryLabel,
    };
  }

  const raw = extractRawErrorMessage(error).trim();
  const code = extractErrorCode(error);
  const lower = `${code} ${raw}`.toLowerCase();

  let category: ErrorCategory = options.category ?? 'unknown';
  if (!options.category) {
    if (
      lower.includes('timeout') ||
      lower.includes('timed out') ||
      lower.includes('deadline-exceeded') ||
      lower.includes('network') ||
      lower.includes('failed to fetch') ||
      lower.includes('offline') ||
      lower.includes('unavailable') ||
      lower.includes('econn') ||
      lower.includes('aborterror')
    ) {
      category = 'network';
    } else if (
      lower.includes('permission') ||
      lower.includes('permission-denied') ||
      lower.includes('unauthorized') ||
      lower.includes('forbidden') ||
      lower.includes('not permitted') ||
      lower.includes('only admin') ||
      lower.includes('only dad') ||
      lower.includes('only mum') ||
      lower.includes('only the requesting member') ||
      lower.includes('only requestor') ||
      lower.includes('validate requests right') ||
      lower.includes('approve requests right') ||
      lower.includes('access denied')
    ) {
      category = 'permission';
    } else if (lower.includes('quota') || lower.includes('storage')) {
      category = 'storage';
    } else if (
      lower.includes('invalid') ||
      lower.includes('required') ||
      lower.includes('proof of purchase') ||
      lower.includes('marked purchased') ||
      lower.includes('under 4 mb') ||
      lower.includes('under 1.5 mb') ||
      lower.includes('must be') ||
      lower.includes('please enter') ||
      lower.includes('please choose')
    ) {
      category = 'validation';
    }
  }

  let title = options.title ?? '';
  let message = raw;
  let hint = options.hint;

  if (category === 'network') {
    title = title || 'Connection Timed Out';
    if (!message || lower.includes('failed to fetch') || lower.includes('aborterror')) {
      message =
        options.context === 'member-registration'
          ? 'Member registration timed out while contacting the server. Please check your connection and try again.'
          : 'Unable to reach the server before the request timed out. Please check your internet connection.';
    } else if (options.context === 'member-registration' && !lower.includes('member')) {
      message = `Member registration could not complete due to a network timeout (${raw}).`;
    }
    hint = hint ?? 'Verify your internet connection or try again in a moment.';
  } else if (category === 'permission') {
    title = title || 'Permission Denied';
    if (!message || lower === 'permission-denied' || lower.includes('missing or insufficient permissions')) {
      message =
        options.context === 'household-record' || options.context === 'request'
          ? 'You do not have permission to update this household record.'
          : options.context === 'member-registration'
          ? 'Only an Admin account can register or update family members and member rights.'
          : 'Your current account does not have permission to perform this action.';
    }
    hint = hint ?? 'Switch to an authorized member account or ask the household Admin to update your Member Rights.';
  } else if (category === 'storage') {
    title = title || 'Storage Limit Reached';
    message =
      message ||
      'Device storage is full. Export a backup or remove large attachments before saving more records.';
    hint = hint ?? 'Check Backup & Deploy or remove older receipt attachments.';
  } else if (category === 'validation') {
    title = title || 'Action Requirements Not Met';
    message = message || 'Please review the highlighted fields and try again.';
  } else {
    title = title || 'Unable to Complete Action';
    message =
      message ||
      'An unexpected issue occurred while updating household records. Please try again.';
  }

  return {
    id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category,
    title,
    message,
    hint,
    timestamp: new Date().toISOString(),
    retryLabel: options.retryLabel,
    onRetry: options.onRetry,
  };
}

interface ErrorDisplayProps {
  error?: AppError | string | null;
  errors?: AppError[];
  variant?: 'banner' | 'toast';
  onDismiss?: (id?: string) => void;
  className?: string;
}

const CATEGORY_STYLES: Record<
  ErrorCategory,
  {
    container: string;
    iconWrap: string;
    title: string;
    body: string;
    hint: string;
    Icon: typeof AlertTriangle;
  }
> = {
  network: {
    container:
      'border-amber-300 bg-amber-50/95 text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/90 dark:text-amber-100',
    iconWrap: 'bg-amber-100 text-amber-800 dark:bg-amber-900/70 dark:text-amber-300',
    title: 'text-amber-950 dark:text-amber-100',
    body: 'text-amber-900 dark:text-amber-200',
    hint: 'text-amber-800/90 dark:text-amber-300/90',
    Icon: WifiOff,
  },
  permission: {
    container:
      'border-rose-300 bg-rose-50/95 text-rose-950 dark:border-rose-800/80 dark:bg-rose-950/90 dark:text-rose-100',
    iconWrap: 'bg-rose-100 text-rose-800 dark:bg-rose-900/70 dark:text-rose-300',
    title: 'text-rose-950 dark:text-rose-100',
    body: 'text-rose-900 dark:text-rose-200',
    hint: 'text-rose-800/90 dark:text-rose-300/90',
    Icon: ShieldAlert,
  },
  storage: {
    container:
      'border-orange-300 bg-orange-50/95 text-orange-950 dark:border-orange-800/80 dark:bg-orange-950/90 dark:text-orange-100',
    iconWrap: 'bg-orange-100 text-orange-800 dark:bg-orange-900/70 dark:text-orange-300',
    title: 'text-orange-950 dark:text-orange-100',
    body: 'text-orange-900 dark:text-orange-200',
    hint: 'text-orange-800/90 dark:text-orange-300/90',
    Icon: HardDrive,
  },
  validation: {
    container:
      'border-red-300 bg-red-50/95 text-red-950 dark:border-red-800/80 dark:bg-red-950/90 dark:text-red-100',
    iconWrap: 'bg-red-100 text-red-800 dark:bg-red-900/70 dark:text-red-300',
    title: 'text-red-950 dark:text-red-100',
    body: 'text-red-900 dark:text-red-200',
    hint: 'text-red-800/90 dark:text-red-300/90',
    Icon: AlertTriangle,
  },
  unknown: {
    container:
      'border-red-300 bg-red-50/95 text-red-950 dark:border-red-800/80 dark:bg-red-950/90 dark:text-red-100',
    iconWrap: 'bg-red-100 text-red-800 dark:bg-red-900/70 dark:text-red-300',
    title: 'text-red-950 dark:text-red-100',
    body: 'text-red-900 dark:text-red-200',
    hint: 'text-red-800/90 dark:text-red-300/90',
    Icon: AlertTriangle,
  },
};

function ErrorCard({
  item,
  variant,
  onDismiss,
}: {
  item: AppError;
  variant: 'banner' | 'toast';
  onDismiss?: (id?: string) => void;
}) {
  const styles = CATEGORY_STYLES[item.category];
  const Icon = styles.Icon;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`flex items-start gap-3 rounded-xl border p-3.5 ${
        variant === 'toast' ? 'shadow-lg backdrop-blur-xs' : ''
      } ${styles.container}`}
    >
      <span
        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${styles.iconWrap}`}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>

      <div className="min-w-0 flex-1">
        <p className={`font-display text-xs font-bold ${styles.title}`}>{item.title}</p>
        <p className={`mt-0.5 text-xs leading-relaxed ${styles.body}`}>{item.message}</p>
        {item.hint && (
          <p className={`mt-1 text-[11px] leading-snug ${styles.hint}`}>{item.hint}</p>
        )}
        {item.onRetry && (
          <div className="mt-2">
            <button
              type="button"
              onClick={item.onRetry}
              className="inline-flex items-center gap-1.5 rounded-md border border-current/25 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-slate-900 hover:bg-white dark:bg-slate-900/80 dark:text-slate-100 dark:hover:bg-slate-900 transition-colors"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>{item.retryLabel ?? 'Try Again'}</span>
            </button>
          </div>
        )}
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={() => onDismiss(item.id)}
          aria-label="Dismiss error notification"
          className="rounded-md p-1 opacity-70 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10 transition-colors shrink-0"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function ErrorDisplay({
  error,
  errors,
  variant = 'banner',
  onDismiss,
  className = '',
}: ErrorDisplayProps) {
  const items: AppError[] = [];

  if (errors && errors.length > 0) {
    items.push(...errors);
  }
  if (error) {
    items.push(typeof error === 'string' ? normalizeAppError(error) : error);
  }

  if (items.length === 0) return null;

  if (variant === 'toast') {
    return (
      <div
        aria-label="Application error notifications"
        className={`fixed top-4 right-4 z-50 flex w-full max-w-md flex-col gap-2 px-4 sm:px-0 ${className}`}
      >
        {items.map((item) => (
          <ErrorCard key={item.id} item={item} variant="toast" onDismiss={onDismiss} />
        ))}
      </div>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      {items.map((item) => (
        <ErrorCard key={item.id} item={item} variant="banner" onDismiss={onDismiss} />
      ))}
    </div>
  );
}

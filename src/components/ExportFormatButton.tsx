import { Download, FileText } from 'lucide-react';
import { ExportFormat } from '../utils/exportReport';

interface ExportFormatButtonProps {
  label?: string;
  onExport: (format: ExportFormat) => void;
  compact?: boolean;
  disabled?: boolean;
}

export function ExportFormatButton({
  label = 'Export',
  onExport,
  compact = false,
  disabled = false,
}: ExportFormatButtonProps) {
  return (
    <div
      role="group"
      aria-label={`${label} as CSV or PDF`}
      className={`inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shrink-0 ${
        disabled ? 'opacity-50' : ''
      }`}
    >
      <span
        className={`hidden sm:inline-flex items-center gap-1 border-r border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
        }`}
      >
        <Download className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <span>{label}</span>
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onExport('csv')}
        title={`${label} as CSV`}
        className={`inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200 hover:bg-teal-50 dark:hover:bg-teal-900/40 hover:text-teal-900 dark:hover:text-teal-200 disabled:cursor-not-allowed transition-colors whitespace-nowrap ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
        }`}
      >
        <Download className="h-3 w-3 sm:hidden" aria-hidden="true" />
        <span>CSV</span>
      </button>
      <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
      <button
        type="button"
        disabled={disabled}
        onClick={() => onExport('pdf')}
        title={`${label} as PDF`}
        className={`inline-flex items-center gap-1 font-semibold text-indigo-800 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-950 dark:hover:text-indigo-200 disabled:cursor-not-allowed transition-colors whitespace-nowrap ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
        }`}
      >
        <FileText className="h-3 w-3" aria-hidden="true" />
        <span>PDF</span>
      </button>
    </div>
  );
}

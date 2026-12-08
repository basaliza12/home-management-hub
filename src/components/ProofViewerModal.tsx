import { Download, FileText, Paperclip, X } from 'lucide-react';
import { useEffect } from 'react';
import { ProofAttachment } from '../types/hub';

interface ProofViewerModalProps {
  proof: ProofAttachment | null;
  subjectLabel?: string;
  headingLabel?: string;
  onClose: () => void;
}

export function ProofViewerModal({
  proof,
  subjectLabel,
  headingLabel = '📎 Proof of Purchase',
  onClose,
}: ProofViewerModalProps) {
  useEffect(() => {
    if (!proof) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [proof, onClose]);

  if (!proof) return null;

  const isImage = proof.mimeType.startsWith('image/');
  const isPdf = proof.mimeType === 'application/pdf' || proof.fileName.toLowerCase().endsWith('.pdf');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${headingLabel}: ${proof.fileName}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-900/10 dark:bg-teal-500/15 text-teal-900 dark:text-teal-300 shrink-0">
              <Paperclip className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                {headingLabel}{subjectLabel ? ` · ${subjectLabel}` : ''}
              </p>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {proof.fileName}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={proof.dataUrl}
              download={proof.fileName}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close proof viewer"
              className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="bg-slate-100/70 dark:bg-slate-950/70 p-4 max-h-[65vh] overflow-auto flex items-center justify-center">
          {isImage ? (
            <img
              src={proof.dataUrl}
              alt={proof.fileName}
              className="max-h-[58vh] w-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 object-contain shadow-xs"
            />
          ) : isPdf ? (
            <div className="w-full space-y-3">
              <iframe
                src={proof.dataUrl}
                title={proof.fileName}
                className="h-[54vh] w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white"
              />
              <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                If the embedded PDF preview is blocked by your browser, click Download above to open it.
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                <FileText className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{proof.fileName}</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Preview unavailable for {proof.mimeType}. Use Download to view this attachment.
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3 text-xs text-slate-600 dark:text-slate-400">
          <span>
            👤 Uploaded by <strong className="text-slate-900 dark:text-slate-100">{proof.uploadedBy}</strong> ·{' '}
            <span className="font-mono tabular-nums">
              {new Date(proof.uploadedAt).toLocaleString()}
            </span>
          </span>
          {proof.note && <span className="italic text-slate-700 dark:text-slate-300">📝 {proof.note}</span>}
        </div>
      </div>
    </div>
  );
}

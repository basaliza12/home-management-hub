import {
  Camera,
  Eraser,
  Grid,
  Highlighter,
  Maximize2,
  Minimize2,
  PenTool,
  Redo2,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '../lib/supabase';
import { FamilyMember, WhiteboardPoint, WhiteboardStroke } from '../types/hub';

interface MeetingWhiteboardProps {
  meetingId: string;
  meetingTitle: string;
  strokes: WhiteboardStroke[];
  activeMember: FamilyMember;
  lastUpdatedBy?: string;
  lastUpdatedAt?: string;
  onUpdateStrokes: (nextStrokes: WhiteboardStroke[], updatedBy: string) => void;
  onSaveSnapshot: (dataUrl: string, fileName: string, note?: string) => void;
}

const CANVAS_WIDTH = 1200;
const CANVAS_HEIGHT = 675;

const PALETTE_COLORS = [
  { label: 'Ink Slate', hex: '#0f172a' },
  { label: 'Teal', hex: '#0f766e' },
  { label: 'Crimson', hex: '#dc2626' },
  { label: 'Amber', hex: '#d97706' },
  { label: 'Indigo', hex: '#4f46e5' },
  { label: 'Emerald', hex: '#16a34a' },
];

const STROKE_SIZES = [
  { label: 'Fine', value: 3 },
  { label: 'Medium', value: 6 },
  { label: 'Bold', value: 12 },
];

function drawGridBackground(ctx: CanvasRenderingContext2D, showGrid: boolean) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  if (showGrid) {
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    const step = 30;
    for (let x = step; x < CANVAS_WIDTH; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_HEIGHT);
      ctx.stroke();
    }
    for (let y = step; y < CANVAS_HEIGHT; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_WIDTH, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function renderStroke(ctx: CanvasRenderingContext2D, stroke: WhiteboardStroke) {
  if (stroke.tool === 'text') {
    const pt = stroke.points[0];
    if (!pt || !stroke.text) return;
    ctx.save();
    const fontSize = Math.max(18, stroke.size * 4);
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = stroke.color;
    ctx.textBaseline = 'top';
    const lines = stroke.text.split('\n');
    lines.forEach((line, idx) => {
      ctx.fillText(line, pt.x, pt.y + idx * (fontSize * 1.3));
    });
    ctx.restore();
    return;
  }

  if (stroke.points.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.tool === 'eraser') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = stroke.size * 3;
    ctx.globalAlpha = 1;
  } else if (stroke.tool === 'highlighter') {
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size * 3.2;
    ctx.globalAlpha = 0.28;
  } else {
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.globalAlpha = 1;
  }

  ctx.beginPath();
  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    ctx.arc(p.x, p.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
  } else {
    ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
    for (let i = 1; i < stroke.points.length; i += 1) {
      const prev = stroke.points[i - 1];
      const curr = stroke.points[i];
      const midX = (prev.x + curr.x) / 2;
      const midY = (prev.y + curr.y) / 2;
      ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    }
    const last = stroke.points[stroke.points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

export function MeetingWhiteboard({
  meetingId,
  meetingTitle,
  strokes = [],
  activeMember,
  lastUpdatedBy,
  lastUpdatedAt,
  onUpdateStrokes,
  onSaveSnapshot,
}: MeetingWhiteboardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const channelRef = useRef<ReturnType<NonNullable<ReturnType<typeof getSupabaseClient>>['channel']> | null>(null);

  const [tool, setTool] = useState<'pen' | 'highlighter' | 'eraser' | 'text'>('pen');
  const [color, setColor] = useState<string>('#0f172a');
  const [size, setSize] = useState<number>(6);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [activeStroke, setActiveStroke] = useState<WhiteboardStroke | null>(null);
  const [redoStack, setRedoStack] = useState<WhiteboardStroke[]>([]);
  const [textDraftPos, setTextDraftPos] = useState<WhiteboardPoint | null>(null);
  const [textDraftValue, setTextDraftValue] = useState('');
  const [snapshotNote, setSnapshotNote] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [remoteDrawer, setRemoteDrawer] = useState<string | null>(null);

  const strokesRef = useRef<WhiteboardStroke[]>(strokes);
  strokesRef.current = strokes;

  // Redraw canvas whenever strokes, activeStroke, or grid setting changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawGridBackground(ctx, showGrid);
    for (const s of strokes) {
      renderStroke(ctx, s);
    }
    if (activeStroke) {
      renderStroke(ctx, activeStroke);
    }
  }, [strokes, activeStroke, showGrid]);

  // Reset draft tools when switching meetings
  useEffect(() => {
    setActiveStroke(null);
    setRedoStack([]);
    setTextDraftPos(null);
    setTextDraftValue('');
    setSavedNotice(null);
  }, [meetingId]);

  // Real-time collaborative broadcast channel when Supabase is configured
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    const channel = client.channel(`meeting-whiteboard-${meetingId}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'stroke-sync' }, ({ payload }) => {
        if (!payload || !Array.isArray(payload.strokes)) return;
        const authorName = typeof payload.authorName === 'string' ? payload.authorName : 'Committee Member';
        setRemoteDrawer(authorName);
        onUpdateStrokes(payload.strokes as WhiteboardStroke[], authorName);
        window.setTimeout(() => {
          setRemoteDrawer((curr) => (curr === authorName ? null : curr));
        }, 2500);
      })
      .subscribe();

    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      void client.removeChannel(channel);
    };
  }, [meetingId, onUpdateStrokes]);

  const commitStrokes = useCallback(
    (nextStrokes: WhiteboardStroke[]) => {
      onUpdateStrokes(nextStrokes, activeMember.name);
      if (channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'stroke-sync',
          payload: {
            strokes: nextStrokes,
            authorName: activeMember.name,
          },
        });
      }
    },
    [activeMember.name, onUpdateStrokes]
  );

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): WhiteboardPoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / rect.width;
    const scaleY = CANVAS_HEIGHT / rect.height;
    return {
      x: Math.max(0, Math.min(CANVAS_WIDTH, (e.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(CANVAS_HEIGHT, (e.clientY - rect.top) * scaleY)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);

    if (tool === 'text') {
      setTextDraftPos(pt);
      setTextDraftValue('');
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const newStroke: WhiteboardStroke = {
      id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: activeMember.id,
      authorName: activeMember.name,
      tool,
      color,
      size,
      points: [pt],
      createdAt: new Date().toISOString(),
    };
    setActiveStroke(newStroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStroke) return;
    const pt = getCanvasPoint(e);
    setActiveStroke((prev) =>
      prev ? { ...prev, points: [...prev.points, pt] } : null
    );
  };

  const finalizeStroke = () => {
    if (!activeStroke) return;
    const nextStrokes = [...strokesRef.current, activeStroke];
    setActiveStroke(null);
    setRedoStack([]);
    commitStrokes(nextStrokes);
  };

  const handleCommitTextAnnotation = () => {
    if (!textDraftPos || !textDraftValue.trim()) {
      setTextDraftPos(null);
      setTextDraftValue('');
      return;
    }
    const textStroke: WhiteboardStroke = {
      id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      authorId: activeMember.id,
      authorName: activeMember.name,
      tool: 'text',
      color,
      size,
      points: [textDraftPos],
      text: textDraftValue.trim(),
      createdAt: new Date().toISOString(),
    };
    const nextStrokes = [...strokesRef.current, textStroke];
    setRedoStack([]);
    setTextDraftPos(null);
    setTextDraftValue('');
    commitStrokes(nextStrokes);
  };

  const handleUndo = () => {
    if (strokes.length === 0) return;
    const last = strokes[strokes.length - 1];
    setRedoStack((prev) => [...prev, last]);
    commitStrokes(strokes.slice(0, -1));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const restored = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    commitStrokes([...strokes, restored]);
  };

  const handleClear = () => {
    if (strokes.length === 0) return;
    setRedoStack([]);
    commitStrokes([]);
  };

  const handleSaveSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const safeSlug = meetingTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'meeting';
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const fileName = `whiteboard-${safeSlug}-${stamp}.jpg`;
    onSaveSnapshot(
      dataUrl,
      fileName,
      snapshotNote.trim() || `Collaborative whiteboard snapshot by ${activeMember.name}`
    );
    setSnapshotNote('');
    setSavedNotice('Whiteboard saved as image attachment in this meeting.');
    window.setTimeout(() => setSavedNotice(null), 4000);
  };

  const containerClasses = isExpanded
    ? 'fixed inset-4 z-50 flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4 overflow-auto'
    : 'rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3';

  return (
    <div className={containerClasses}>
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Collaborative Meeting Whiteboard
            </h3>
            {remoteDrawer && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{remoteDrawer} is drawing</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Draw diagrams or annotate notes during the call, then save directly to meeting attachments.
            {lastUpdatedBy && (
              <span className="ml-1.5 font-mono tabular-nums">
                · Last edit by {lastUpdatedBy}
                {lastUpdatedAt ? ` (${new Date(lastUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : ''}
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          {isExpanded ? (
            <>
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exit Full View</span>
            </>
          ) : (
            <>
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Expand Board</span>
            </>
          )}
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
        {/* Drawing Tools */}
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'pen', label: 'Pen', icon: PenTool },
              { id: 'highlighter', label: 'Highlight', icon: Highlighter },
              { id: 'text', label: 'Text', icon: TypeIcon },
              { id: 'eraser', label: 'Eraser', icon: Eraser },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTool(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-teal-900 text-white dark:bg-teal-700'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Color Swatches */}
        <div className="flex items-center gap-1.5 px-1">
          {PALETTE_COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              onClick={() => {
                setColor(c.hex);
                if (tool === 'eraser') setTool('pen');
              }}
              aria-label={`Select color ${c.label}`}
              title={c.label}
              className={`h-6 w-6 rounded-full border-2 transition-transform ${
                color === c.hex && tool !== 'eraser'
                  ? 'border-slate-900 dark:border-white scale-110'
                  : 'border-transparent hover:scale-105'
              }`}
              style={{ backgroundColor: c.hex }}
            />
          ))}
        </div>

        {/* Stroke Width + Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center rounded-md bg-slate-100 dark:bg-slate-800 p-0.5">
            {STROKE_SIZES.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => setSize(s.value)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  size === s.value
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Toggle background grid"
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showGrid
                ? 'border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Grid className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Grid</span>
          </button>

          <button
            type="button"
            onClick={handleUndo}
            disabled={strokes.length === 0}
            aria-label="Undo stroke"
            title="Undo"
            className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Redo stroke"
            title="Redo"
            className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleClear}
            disabled={strokes.length === 0}
            aria-label="Clear whiteboard"
            title="Clear Board"
            className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/60 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Drawing Canvas */}
      <div className="relative w-full overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700 bg-white shadow-inner">
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finalizeStroke}
          onPointerCancel={finalizeStroke}
          className={`block w-full aspect-video touch-none select-none ${
            tool === 'text' ? 'cursor-text' : 'cursor-crosshair'
          }`}
        />

        {textDraftPos && (
          <div
            className="absolute z-10 rounded-lg border border-teal-600 bg-white p-2 shadow-xl space-y-2"
            style={{
              left: `${Math.min(72, (textDraftPos.x / CANVAS_WIDTH) * 100)}%`,
              top: `${Math.min(72, (textDraftPos.y / CANVAS_HEIGHT) * 100)}%`,
            }}
          >
            <input
              type="text"
              autoFocus
              value={textDraftValue}
              onChange={(e) => setTextDraftValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCommitTextAnnotation();
                } else if (e.key === 'Escape') {
                  setTextDraftPos(null);
                  setTextDraftValue('');
                }
              }}
              placeholder="Type note label..."
              className="w-48 rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setTextDraftPos(null);
                  setTextDraftValue('');
                }}
                className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCommitTextAnnotation}
                className="rounded bg-teal-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
              >
                Place Note
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Save Snapshot Footer */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="text"
          value={snapshotNote}
          onChange={(e) => setSnapshotNote(e.target.value)}
          placeholder="Optional caption for this whiteboard snapshot (e.g. Renovation Floor Plan)"
          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
        />
        <button
          type="button"
          onClick={handleSaveSnapshot}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-900 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Save as Image Attachment</span>
        </button>
      </div>

      {savedNotice && (
        <p className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          {savedNotice}
        </p>
      )}
    </div>
  );
}

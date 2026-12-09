import { Camera, CameraOff, Maximize2, Mic, MicOff, Minimize2, PhoneOff, Shield, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FamilyMember } from '../types/hub';
import { MemberAvatar } from './MemberAvatar';

interface VideoCallModalProps {
  caller: FamilyMember;
  callee: FamilyMember;
  initialMode?: 'audio' | 'video';
  onEndCall: () => void;
}

type CallState = 'dialing' | 'ringing' | 'connected' | 'ended';

export function VideoCallModal({
  caller,
  callee,
  initialMode = 'video',
  onEndCall,
}: VideoCallModalProps) {
  const [callState, setCallState] = useState<CallState>('dialing');
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(initialMode === 'audio');
  const [speakerOff, setSpeakerOff] = useState(false);
  const [callNotes, setCallNotes] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [minimized, setMinimized] = useState(false);

  // Transition from dialing -> ringing -> connected
  useEffect(() => {
    const ringTimer = setTimeout(() => {
      setCallState('ringing');
    }, 1500);

    const connectTimer = setTimeout(() => {
      setCallState('connected');
    }, 4000);

    return () => {
      clearTimeout(ringTimer);
      clearTimeout(connectTimer);
    };
  }, []);

  // Call duration timer
  useEffect(() => {
    if (callState !== 'connected') return;
    const interval = setInterval(() => {
      setDurationSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [callState]);

  // Escape closes call notes drawer if open, or minimizes expanded call window
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showNotes) {
        setShowNotes(false);
      } else if (!minimized) {
        setMinimized(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showNotes, minimized]);

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainder = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  };

  const handleHangUp = () => {
    setCallState('ended');
    setTimeout(() => {
      onEndCall();
    }, 600);
  };

  if (minimized) {
    return (
      <div
        role="region"
        aria-label={`Active Video Call with ${callee.name}`}
        className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900/95 px-4 py-3 text-white shadow-2xl backdrop-blur-md"
      >
        <MemberAvatar member={callee} size="sm" showOnlineStatus />
        <div className="min-w-0 pr-2">
          <p className="text-xs font-bold truncate max-w-[140px]">{callee.name}</p>
          <p className="text-[11px] font-mono tabular-nums text-emerald-300">
            {callState === 'connected' ? formatDuration(durationSeconds) : callState}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMuted(!muted)}
          aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
          className={`flex h-9 w-9 items-center justify-center rounded-full ${
            muted ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
          }`}
        >
          {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          aria-label="Expand video call"
          title="Expand Call Window"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-800 text-slate-200 hover:bg-slate-700"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleHangUp}
          aria-label="End call"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-red-600 text-white hover:bg-red-700"
        >
          <PhoneOff className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`In-App Video Call with ${callee.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4 animate-fadeIn"
    >
      <div className="relative w-full max-w-4xl h-[85vh] max-h-[760px] flex flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden text-white">
        {/* Top Header Bar */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600/20 text-teal-400 ring-1 ring-teal-500/30">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-400">
                {cameraOff ? 'Basaliza Hub In-App Secure Audio Call' : 'Basaliza Hub In-App Secure Video Call'}
              </p>
              <h2 className="font-display text-base font-bold text-white">
                {callee.name} <span className="text-xs font-normal text-slate-400">({callee.role})</span>
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-mono tabular-nums ${
                callState === 'connected'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  callState === 'connected' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400 animate-ping'
                }`}
                aria-hidden="true"
              />
              <span>
                {callState === 'dialing' && 'Calling...'}
                {callState === 'ringing' && 'Ringing...'}
                {callState === 'connected' && formatDuration(durationSeconds)}
                {callState === 'ended' && 'Call Ended'}
              </span>
            </span>

            <button
              type="button"
              onClick={() => setMinimized(true)}
              aria-label="Minimize call window to whiteboard view"
              title="Minimize to corner (use whiteboard while on call)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition"
            >
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Minimize</span>
            </button>
          </div>
        </div>

        {/* Video Streams Container */}
        <div className="relative flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 p-6 bg-slate-950 overflow-hidden">
          {/* Callee Remote Video Box (Main) */}
          <div className="relative flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/90 overflow-hidden shadow-inner group">
            {!cameraOff && callState === 'connected' ? (
              <div className="absolute inset-0 bg-gradient-to-br from-teal-950/40 via-slate-900 to-indigo-950/50 flex items-center justify-center">
                <div className="text-center space-y-3">
                  <MemberAvatar member={callee} size="xl" showOnlineStatus />
                  <p className="text-sm font-bold text-slate-200">{callee.name}&apos;s Video Feed</p>
                  <p className="text-xs text-teal-400 font-mono">HD P2P Secured · 720p 30fps</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center space-y-4">
                <MemberAvatar member={callee} size="xl" showOnlineStatus />
                <div className="text-center">
                  <p className="font-display text-lg font-bold text-white">{callee.name}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {callState === 'dialing' && 'Connecting secure line...'}
                    {callState === 'ringing' && 'Waiting for member to answer...'}
                    {callState === 'connected' && (initialMode === 'audio' ? 'Audio call connected' : 'Video stream paused')}
                    {callState === 'ended' && 'Call disconnected'}
                  </p>
                </div>
              </div>
            )}

            <div className="absolute bottom-3 left-3 rounded-lg bg-slate-950/70 backdrop-blur-xs px-3 py-1.5 text-xs font-semibold text-slate-200 ring-1 ring-slate-800">
              {callee.name}
            </div>
          </div>

          {/* Caller Local Video Box (Picture in Picture) */}
          <div className="relative flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/90 overflow-hidden shadow-inner">
            {!cameraOff ? (
              <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-950 to-teal-950/30 flex items-center justify-center">
                <div className="text-center space-y-2">
                  <MemberAvatar member={caller} size="lg" showOnlineStatus />
                  <p className="text-xs font-medium text-slate-300">You ({caller.name})</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center space-y-3">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-800 text-slate-400">
                  <CameraOff className="h-7 w-7" aria-hidden="true" />
                </div>
                <p className="text-xs text-slate-400">Camera Off</p>
              </div>
            )}

            <div className="absolute bottom-3 left-3 rounded-lg bg-slate-950/70 backdrop-blur-xs px-3 py-1.5 text-xs font-semibold text-slate-200 ring-1 ring-slate-800">
              You ({caller.name})
            </div>

            {/* Quick Notes Toggle */}
            <button
              type="button"
              onClick={() => setShowNotes(!showNotes)}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 backdrop-blur-xs transition"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>{showNotes ? 'Hide Notes' : 'Call Notes'}</span>
            </button>
          </div>

          {/* Slide-over Call Notes Drawer */}
          {showNotes && (
            <div className="absolute right-6 top-20 bottom-24 w-80 rounded-xl border border-slate-800 bg-slate-900/95 p-4 shadow-2xl backdrop-blur-md flex flex-col space-y-3 z-20">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="text-xs font-bold text-slate-200">Call Notes &amp; Action Items</h3>
                <button
                  type="button"
                  onClick={() => setShowNotes(false)}
                  aria-label="Close call notes"
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <textarea
                value={callNotes}
                onChange={(e) => setCallNotes(e.target.value)}
                placeholder="Take notes during your call..."
                className="flex-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none resize-none"
              />
              <p className="text-[10px] text-slate-400">Notes are saved locally for this call session.</p>
            </div>
          )}
        </div>

        {/* Call Control Footer */}
        <div className="flex items-center justify-center gap-4 border-t border-slate-800 bg-slate-950 px-6 py-4">
          <button
            type="button"
            onClick={() => setMuted(!muted)}
            aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
            className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
              muted ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {muted ? <MicOff className="h-5 w-5" aria-hidden="true" /> : <Mic className="h-5 w-5" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={() => setCameraOff(!cameraOff)}
            aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}
            className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
              cameraOff ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {cameraOff ? <CameraOff className="h-5 w-5" aria-hidden="true" /> : <Camera className="h-5 w-5" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={() => setSpeakerOff(!speakerOff)}
            aria-label={speakerOff ? 'Unmute speaker' : 'Mute speaker'}
            className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
              speakerOff ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {speakerOff ? <VolumeX className="h-5 w-5" aria-hidden="true" /> : <Volume2 className="h-5 w-5" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={handleHangUp}
            aria-label="End call"
            className="flex h-12 px-6 items-center justify-center gap-2 rounded-full bg-red-600 text-white font-bold hover:bg-red-700 shadow-lg transition"
          >
            <PhoneOff className="h-5 w-5" aria-hidden="true" />
            <span>End Call</span>
          </button>
        </div>
      </div>
    </div>
  );
}

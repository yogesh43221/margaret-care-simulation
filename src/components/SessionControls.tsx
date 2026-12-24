import { useState } from 'react';
import {
  ClipboardCheck,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';

export interface SessionControlsProps {
  isMuted: boolean;
  isSpeaking: boolean;
  canReplay: boolean;
  speechSupported: boolean;
  onToggleMute: () => void;
  onReplayLast: () => void;
  onStopSpeaking: () => void;
  onEndSession: () => void;
  onResetSession: () => void;
}

export function SessionControls({
  isMuted,
  isSpeaking,
  canReplay,
  speechSupported,
  onToggleMute,
  onReplayLast,
  onStopSpeaking,
  onEndSession,
  onResetSession,
}: SessionControlsProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  const handleResetConfirm = () => {
    setConfirmingReset(false);
    onResetSession();
  };

  return (
    <div
      role="toolbar"
      aria-label="Session audio and workflow controls"
      className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#dde2e6]"
    >
      {/* Audio controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={isMuted}
          disabled={!speechSupported}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#dde2e6] bg-white text-xs font-medium text-[#18222b] hover:bg-[#eff2f4] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isMuted ? (
            <VolumeX className="w-3.5 h-3.5 text-[#606f7d]" aria-hidden="true" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-[#0f5e63]" aria-hidden="true" />
          )}
          <span>{isMuted ? 'Unmute' : 'Mute'}</span>
        </button>

        <button
          type="button"
          onClick={onReplayLast}
          disabled={!speechSupported || !canReplay}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#dde2e6] bg-white text-xs font-medium text-[#18222b] hover:bg-[#eff2f4] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5 text-[#465462]" aria-hidden="true" />
          <span>Replay</span>
        </button>

        <button
          type="button"
          onClick={onStopSpeaking}
          disabled={!isSpeaking}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#dde2e6] bg-white text-xs font-medium text-[#18222b] hover:bg-[#eff2f4] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Square className="w-3 h-3 fill-current text-[#465462]" aria-hidden="true" />
          <span>Stop</span>
        </button>

        {isSpeaking && (
          <span
            role="status"
            aria-live="polite"
            className="text-xs font-medium text-[#0f5e63] pl-1 whitespace-nowrap"
          >
            Speaking…
          </span>
        )}
      </div>

      {/* Session lifecycle controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onEndSession}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#0f5e63] text-white text-xs font-semibold hover:bg-[#0b4a4e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
          <span>End Session</span>
        </button>

        {confirmingReset ? (
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleResetConfirm}
              className="inline-flex items-center min-h-[38px] px-3 py-1.5 rounded-lg bg-[#8f2a2a] text-white text-xs font-semibold hover:bg-[#772121] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Confirm reset
            </button>
            <button
              type="button"
              onClick={() => setConfirmingReset(false)}
              className="inline-flex items-center min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#465462] hover:bg-[#eff2f4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmingReset(true)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#dde2e6] bg-white text-xs font-medium text-[#465462] hover:bg-[#eff2f4] hover:text-[#18222b] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
}

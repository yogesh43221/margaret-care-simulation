import { useEffect, useRef } from 'react';
import { Mic, Volume2 } from 'lucide-react';
import { MARGARET_PROFILE } from '../data/margaretProfile.ts';
import type { TranscriptTurn } from '../types/conversation.ts';
import { MargaretPortrait } from './MargaretPortrait.tsx';

export interface TranscriptPanelProps {
  transcript: TranscriptTurn[];
  isProcessing: boolean;
  isSpeaking: boolean;
  currentSpokenText: string | null;
  speechSupported: boolean;
  onReplayTurn: (text: string) => void;
}

function formatTurnLabel(turn: TranscriptTurn): string {
  if (turn.role === 'system') {
    return 'Session notice';
  }
  if (turn.index === 0) {
    return 'Opening';
  }
  return `Turn ${String(turn.index).padStart(2, '0')}`;
}

export function TranscriptPanel({
  transcript,
  isProcessing,
  isSpeaking,
  currentSpokenText,
  speechSupported,
  onReplayTurn,
}: TranscriptPanelProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcript.length, isProcessing]);

  return (
    <div
      role="log"
      aria-live="polite"
      aria-label="Conversation transcript with Margaret Evans"
      className="flex-1 overflow-y-auto bg-white border border-[#dde2e6] rounded-xl divide-y divide-[#dde2e6]"
    >
      {transcript.map((turn) => {
        const isMargaret = turn.role === 'margaret';
        const isStudent = turn.role === 'student';
        const isCurrentlySpoken =
          isMargaret && isSpeaking && currentSpokenText === turn.text;

        if (turn.role === 'system') {
          return (
            <article
              key={turn.id}
              className="px-5 py-4 bg-[#faf2e6] text-xs leading-[1.6] text-[#6a3f0b]"
            >
              <p className="font-semibold">Session notice</p>
              <p className="mt-0.5">{turn.text}</p>
            </article>
          );
        }

        return (
          <article
            key={turn.id}
            className={`px-4 sm:px-6 py-4 sm:py-5 transition-colors ${
              isMargaret
                ? isCurrentlySpoken
                  ? 'bg-[#e9f2f2]/65'
                  : 'bg-[#faf9f6]'
                : 'bg-white'
            }`}
          >
            <div className="flex items-start gap-3.5">
              {isMargaret ? (
                <div className="w-9 h-9 rounded-lg overflow-hidden bg-[#e9eeef] shrink-0 mt-0.5">
                  <MargaretPortrait size="thumb" className="w-full h-full" />
                </div>
              ) : (
                <div
                  aria-hidden="true"
                  className="w-9 h-9 rounded-lg bg-[#e9f2f2] text-[#0f5e63] flex items-center justify-center text-xs font-semibold shrink-0 mt-0.5"
                >
                  You
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#18222b]">
                      {isMargaret ? MARGARET_PROFILE.name : 'Student (You)'}
                    </span>
                    <span aria-hidden="true" className="text-[#9aa5b1]">
                      ·
                    </span>
                    <span className="tabular-nums text-[#606f7d]">
                      {formatTurnLabel(turn)}
                    </span>
                    {isStudent && turn.inputMode === 'speech' && (
                      <>
                        <span aria-hidden="true" className="text-[#9aa5b1]">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#606f7d]">
                          <Mic className="w-3 h-3" aria-hidden="true" />
                          Spoken
                        </span>
                      </>
                    )}
                    {isCurrentlySpoken && (
                      <>
                        <span aria-hidden="true" className="text-[#9aa5b1]">
                          ·
                        </span>
                        <span className="font-medium text-[#0f5e63]">
                          Speaking aloud
                        </span>
                      </>
                    )}
                  </div>

                  {isMargaret && speechSupported && (
                    <button
                      type="button"
                      onClick={() => onReplayTurn(turn.text)}
                      aria-label={`Replay Margaret's ${formatTurnLabel(turn)} response`}
                      className="inline-flex items-center gap-1 min-h-[30px] px-2 rounded-md text-xs font-medium text-[#465462] hover:text-[#0f5e63] hover:bg-[#e9f2f2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Replay</span>
                    </button>
                  )}
                </div>

                <p
                  className={`mt-2 max-w-[68ch] text-[15px] leading-[1.68] ${
                    isMargaret ? 'text-[#18222b]' : 'text-[#2b3945]'
                  }`}
                >
                  {turn.text}
                </p>
              </div>
            </div>
          </article>
        );
      })}

      {isProcessing && (
        <div
          role="status"
          aria-live="polite"
          className="px-6 py-4 bg-[#faf9f6] text-xs text-[#606f7d]"
        >
          Margaret is thinking about how to respond…
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}

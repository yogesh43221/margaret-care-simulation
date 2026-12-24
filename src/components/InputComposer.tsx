import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { Mic, MicOff, Send, Square, X } from 'lucide-react';
import type { UseSpeechRecognitionResult } from '../hooks/useSpeechRecognition.ts';

export interface InputComposerProps {
  isProcessing: boolean;
  isSpeaking: boolean;
  sessionError: string | null;
  speechRecognition: UseSpeechRecognitionResult;
  onSendText: (text: string) => Promise<void>;
  onStopSpeaking: () => void;
}

export function InputComposer({
  isProcessing,
  isSpeaking,
  sessionError,
  speechRecognition,
  onSendText,
  onStopSpeaking,
}: InputComposerProps) {
  const [draft, setDraft] = useState('');

  const canSend = draft.trim().length > 0 && !isProcessing;

  const submitDraft = async () => {
    const text = draft.trim();
    if (!text || isProcessing) {
      return;
    }
    setDraft('');
    await onSendText(text);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitDraft();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitDraft();
    }
  };

  const handleMicToggle = () => {
    if (speechRecognition.isListening || speechRecognition.isCheckingPermission) {
      speechRecognition.stopListening();
    } else {
      void speechRecognition.startListening();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Send a response to Margaret"
      className="bg-white border border-[#dde2e6] rounded-xl p-3.5 sm:p-4 space-y-3"
    >
      {/* Non-blocking voice or session errors */}
      {speechRecognition.error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 px-3 py-2.5 rounded-lg bg-[#faf2e6] text-xs leading-[1.55] text-[#6a3f0b]"
        >
          <span>{speechRecognition.error}</span>
          <button
            type="button"
            onClick={speechRecognition.clearError}
            aria-label="Dismiss voice notice"
            className="p-0.5 rounded hover:bg-[#edd9bc] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {sessionError && (
        <div
          role="alert"
          className="px-3 py-2.5 rounded-lg bg-[#faeded] text-xs leading-[1.55] text-[#8f2a2a]"
        >
          {sessionError}
        </div>
      )}

      {/* Live listening / permission checking status */}
      {speechRecognition.isCheckingPermission && (
        <div
          role="status"
          aria-live="polite"
          className="px-3 py-2 rounded-lg bg-[#eff2f4] text-xs text-[#465462]"
        >
          Requesting microphone access…
        </div>
      )}

      {speechRecognition.isListening && (
        <div
          role="status"
          aria-live="polite"
          className="px-3 py-2 rounded-lg bg-[#e9f2f2] text-xs text-[#0f5e63] flex flex-wrap items-center justify-between gap-2"
        >
          <span className="font-semibold">
            Listening… speak naturally and pause when finished
          </span>
          {speechRecognition.interimTranscript && (
            <span className="italic text-[#18222b]">
              “{speechRecognition.interimTranscript}”
            </span>
          )}
        </div>
      )}

      {/* Live speaking cue with quick stop */}
      {isSpeaking && (
        <div className="flex items-center justify-between gap-3 px-3 py-1.5 rounded-lg bg-[#eff2f4] text-xs text-[#465462]">
          <span>Margaret is speaking her response aloud.</span>
          <button
            type="button"
            onClick={onStopSpeaking}
            className="inline-flex items-center gap-1 font-medium text-[#18222b] hover:text-[#0f5e63] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" aria-hidden="true" />
            <span>Stop audio</span>
          </button>
        </div>
      )}

      <div>
        <label htmlFor="student-response-input" className="sr-only">
          Your response to Margaret
        </label>
        <textarea
          id="student-response-input"
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isProcessing}
          placeholder="Type what you would say to Margaret… (Press Enter to send, Shift+Enter for a new line)"
          className="w-full resize-none rounded-lg border border-[#dde2e6] bg-[#fafbfc] px-3.5 py-2.5 text-[15px] leading-[1.55] text-[#18222b] placeholder:text-[#6e7d8c] focus:bg-white focus:border-[#0f5e63] focus:outline-none disabled:opacity-60 transition-colors"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleMicToggle}
            disabled={!speechRecognition.isSupported || isProcessing}
            aria-pressed={speechRecognition.isListening}
            aria-label={
              speechRecognition.isListening
                ? 'Stop voice input'
                : speechRecognition.isCheckingPermission
                  ? 'Cancel microphone permission request'
                  : speechRecognition.isSupported
                    ? 'Start voice input'
                    : 'Voice input unavailable in this browser'
            }
            className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              speechRecognition.isListening
                ? 'bg-[#8f2a2a] text-white hover:bg-[#772121]'
                : 'border border-[#dde2e6] bg-white text-[#18222b] hover:bg-[#eff2f4]'
            }`}
          >
            {speechRecognition.isListening ? (
              <MicOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Mic className="w-4 h-4 text-[#0f5e63]" aria-hidden="true" />
            )}
            <span>
              {speechRecognition.isListening
                ? 'Stop listening'
                : speechRecognition.isCheckingPermission
                  ? 'Checking mic…'
                  : speechRecognition.isSupported
                    ? 'Speak'
                    : 'Mic unavailable'}
            </span>
          </button>

          <p className="text-[11.5px] leading-[1.45] text-[#606f7d] max-w-[44ch]">
            {speechRecognition.isSupported
              ? 'Browser speech recognition may use your browser provider’s speech service. Text input is always available.'
              : 'Voice input is unavailable in this browser. Text input works fully.'}
          </p>
        </div>

        <button
          type="submit"
          disabled={!canSend}
          className="inline-flex items-center gap-2 min-h-[40px] px-5 py-2 rounded-lg bg-[#0f5e63] text-white text-sm font-semibold hover:bg-[#0b4a4e] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span>Send</span>
        </button>
      </div>
    </form>
  );
}

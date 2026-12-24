/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PauseCircle } from 'lucide-react';
import { DistressOverlay } from './components/DistressOverlay.tsx';
import { FeedbackReportView } from './components/FeedbackReport.tsx';
import { InputComposer } from './components/InputComposer.tsx';
import { MargaretProfileCard } from './components/MargaretProfileCard.tsx';
import { SessionControls } from './components/SessionControls.tsx';
import { TranscriptPanel } from './components/TranscriptPanel.tsx';
import { WelcomeScreen } from './components/WelcomeScreen.tsx';
import { useMargaretSession } from './hooks/useMargaretSession.ts';

export default function App() {
  const session = useMargaretSession();
  const { state, speechRecognition, speechSynthesis } = session;

  const hasMargaretUtterance = state.transcript.some(
    (t) => t.role === 'margaret',
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f7f8] text-[#18222b]">
      {/* Minimal single-row sticky header kept well within 15% mobile height */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-[#dde2e6]">
        <div className="mx-auto max-w-[1280px] h-14 px-4 sm:px-6 flex items-center justify-between gap-6">
          <span className="font-display text-lg font-medium tracking-[-0.01em] text-[#18222b] whitespace-nowrap shrink-0">
            Margaret
          </span>

          <nav
            aria-label="Session stages"
            className="hidden sm:flex items-center gap-6 text-xs font-medium text-[#606f7d]"
          >
            <span
              className={
                state.phase === 'briefing' ? 'text-[#0f5e63] font-semibold' : ''
              }
            >
              Briefing
            </span>
            <span
              className={
                state.phase === 'chat' ? 'text-[#0f5e63] font-semibold' : ''
              }
            >
              Conversation
            </span>
            <span
              className={
                state.phase === 'report' ? 'text-[#0f5e63] font-semibold' : ''
              }
            >
              Feedback
            </span>
          </nav>

          <div className="flex items-center shrink-0">
            {state.phase === 'chat' ? (
              <button
                type="button"
                onClick={session.pauseForSupport}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#d9b2b2] bg-[#faeded] text-[#8f2a2a] text-xs font-semibold hover:bg-[#f5dddd] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PauseCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Pause / Need Support</span>
              </button>
            ) : state.phase === 'briefing' ? (
              <button
                type="button"
                onClick={session.startSession}
                className="inline-flex items-center min-h-[38px] px-4 py-1.5 rounded-lg bg-[#0f5e63] text-white text-xs font-semibold hover:bg-[#0b4a4e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Start Session
              </button>
            ) : (
              <button
                type="button"
                onClick={session.resetSession}
                className="inline-flex items-center min-h-[38px] px-4 py-1.5 rounded-lg border border-[#dde2e6] bg-white text-[#18222b] text-xs font-semibold hover:bg-[#eff2f4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                New Session
              </button>
            )}
          </div>
        </div>
      </header>

      {state.phase === 'briefing' && (
        <WelcomeScreen
          onStartSession={session.startSession}
          speechRecognitionSupported={speechRecognition.isSupported}
        />
      )}

      {state.phase === 'chat' && (
        <main className="flex-1 mx-auto w-full max-w-[1280px] px-4 sm:px-6 py-4 sm:py-6 flex flex-col lg:grid lg:grid-cols-12 gap-5 lg:gap-7">
          {/* Left column: Resident profile & calm live memory context */}
          <div className="lg:col-span-4 xl:col-span-3 lg:self-start lg:sticky lg:top-20">
            <MargaretProfileCard memory={state.memory} />
          </div>

          {/* Right column: Controls, clinical transcript & input composer */}
          <section
            aria-label="Conversation workspace"
            className="lg:col-span-8 xl:col-span-9 flex flex-col gap-3.5 min-h-[540px] lg:h-[calc(100vh-108px)]"
          >
            <SessionControls
              isMuted={speechSynthesis.isMuted}
              isSpeaking={speechSynthesis.isSpeaking}
              canReplay={hasMargaretUtterance}
              speechSupported={speechSynthesis.isSupported}
              onToggleMute={session.toggleMute}
              onReplayLast={session.replayLastReply}
              onStopSpeaking={session.stopSpeaking}
              onEndSession={session.endSession}
              onResetSession={session.resetSession}
            />

            <TranscriptPanel
              transcript={state.transcript}
              isProcessing={state.isProcessing}
              isSpeaking={speechSynthesis.isSpeaking}
              currentSpokenText={speechSynthesis.currentText}
              speechSupported={speechSynthesis.isSupported}
              onReplayTurn={session.replayTurn}
            />

            <InputComposer
              isProcessing={state.isProcessing}
              isSpeaking={speechSynthesis.isSpeaking}
              sessionError={state.lastError}
              speechRecognition={speechRecognition}
              onSendText={async (text) => {
                await session.sendMessage(text, 'text');
              }}
              onStopSpeaking={session.stopSpeaking}
            />
          </section>
        </main>
      )}

      {state.phase === 'distress' && (
        <DistressOverlay
          distress={state.distress}
          onViewSummary={session.endSession}
          onResetSession={session.resetSession}
        />
      )}

      {state.phase === 'report' && state.report && (
        <FeedbackReportView
          report={state.report}
          onResetSession={session.resetSession}
        />
      )}
    </div>
  );
}

import { ClipboardList, PauseCircle, RotateCcw } from 'lucide-react';
import { MARGARET_PROFILE } from '../data/margaretProfile.ts';
import type { DistressAssessment } from '../types/safety.ts';

export interface DistressOverlayProps {
  distress: DistressAssessment | null;
  onViewSummary: () => void;
  onResetSession: () => void;
}

export function DistressOverlay({
  distress,
  onViewSummary,
  onResetSession,
}: DistressOverlayProps) {
  const isManual = distress?.source === 'manual';

  return (
    <main className="mx-auto max-w-[720px] px-5 sm:px-8 py-12 sm:py-16">
      <section
        role="alertdialog"
        aria-modal="false"
        aria-labelledby="distress-heading"
        aria-describedby="distress-body"
        className="bg-white border border-[#dde2e6] rounded-xl p-6 sm:p-10"
      >
        <div className="flex items-center gap-2.5 text-[#8f2a2a]">
          <PauseCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold tracking-wide">
            Simulation paused · Audio and microphone stopped
          </span>
        </div>

        <h1
          id="distress-heading"
          className="mt-4 font-display text-[clamp(1.75rem,3vw,2.25rem)] font-medium leading-[1.2] text-[#18222b] text-balance"
        >
          {isManual
            ? 'You paused this session for support'
            : 'We paused this session to check in on your wellbeing'}
        </h1>

        <p
          id="distress-body"
          className="mt-4 text-[15.5px] leading-[1.7] text-[#465462]"
        >
          {MARGARET_PROFILE.distressSupportNotice}
        </p>

        <div className="mt-7 pt-6 border-t border-[#dde2e6] space-y-3 text-sm leading-[1.65] text-[#465462]">
          <h2 className="text-sm font-semibold text-[#18222b]">
            Suggested next steps
          </h2>
          <ol className="space-y-2">
            <li className="flex items-baseline gap-3">
              <span className="tabular-nums text-xs font-semibold text-[#0f5e63]">
                01.
              </span>
              <span>
                Let your trainer, tutor, or clinical supervisor know that you
                paused the simulation and would like to speak with them.
              </span>
            </li>
            <li className="flex items-baseline gap-3">
              <span className="tabular-nums text-xs font-semibold text-[#0f5e63]">
                02.
              </span>
              <span>
                Take a break away from the screen before deciding whether to
                return to practice.
              </span>
            </li>
            <li className="flex items-baseline gap-3">
              <span className="tabular-nums text-xs font-semibold text-[#0f5e63]">
                03.
              </span>
              <span>
                If you are in immediate danger or need urgent support, contact
                your institution’s wellbeing team or local emergency services.
              </span>
            </li>
          </ol>
        </div>

        <p className="mt-6 text-xs leading-[1.6] text-[#606f7d]">
          Roleplay is locked while paused so Margaret will not reply or speak
          automatically.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onResetSession}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0f5e63] text-white text-sm font-semibold hover:bg-[#0b4a4e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Start New Session</span>
          </button>

          <button
            type="button"
            onClick={onViewSummary}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg border border-[#dde2e6] bg-white text-sm font-medium text-[#18222b] hover:bg-[#eff2f4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ClipboardList className="w-4 h-4 text-[#465462]" aria-hidden="true" />
            <span>View Session Summary</span>
          </button>
        </div>
      </section>
    </main>
  );
}

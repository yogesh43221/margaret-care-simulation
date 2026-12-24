import { ArrowRight, Info, ShieldCheck } from 'lucide-react';
import { MARGARET_PROFILE } from '../data/margaretProfile.ts';
import { MargaretPortrait } from './MargaretPortrait.tsx';

export interface WelcomeScreenProps {
  onStartSession: () => void;
  speechRecognitionSupported: boolean;
}

export function WelcomeScreen({
  onStartSession,
  speechRecognitionSupported,
}: WelcomeScreenProps) {
  return (
    <main className="mx-auto max-w-[1160px] px-5 sm:px-8 py-8 sm:py-12">
      {/* Primary two-column editorial briefing */}
      <section
        aria-labelledby="briefing-title"
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch"
      >
        <div className="lg:col-span-7 flex flex-col justify-center">
          <p className="text-xs font-medium tracking-wide text-[#0f5e63]">
            Elderly-care communication training simulator
          </p>

          <h1
            id="briefing-title"
            className="mt-3 text-[clamp(2rem,3.6vw,3rem)] font-medium leading-[1.12] tracking-[-0.02em] text-[#18222b] text-balance"
          >
            Practise calm, person-centred care conversations with Margaret
          </h1>

          <p className="mt-5 text-[15.5px] leading-[1.68] text-[#465462] max-w-[62ch]">
            {MARGARET_PROFILE.scenarioBriefing}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onStartSession}
              className="inline-flex items-center justify-center gap-2.5 min-h-[44px] px-6 py-2.5 rounded-lg bg-[#0f5e63] text-white text-sm font-semibold hover:bg-[#0b4a4e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Start Session</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <span className="text-xs text-[#606f7d]">
              Replies speak aloud automatically after starting (Mute available)
            </span>
          </div>

          <div className="mt-10 pt-8 border-t border-[#dde2e6]">
            <h2 className="text-base font-semibold text-[#18222b]">
              Learning objectives
            </h2>
            <ol className="mt-4 divide-y divide-[#dde2e6]/80">
              {MARGARET_PROFILE.learningObjectives.map((objective, idx) => (
                <li
                  key={objective}
                  className="py-2.5 flex items-baseline gap-4 text-sm leading-[1.55] text-[#465462]"
                >
                  <span className="tabular-nums text-xs font-semibold text-[#0f5e63] shrink-0">
                    0{idx + 1}.
                  </span>
                  <span>{objective}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <aside
          aria-label="Fictional resident profile preview"
          className="lg:col-span-5 flex flex-col"
        >
          <div className="bg-white border border-[#dde2e6] rounded-xl overflow-hidden flex flex-col h-full">
            <div className="relative aspect-[4/4.4] lg:aspect-auto lg:flex-1 lg:min-h-[340px] bg-[#e9eeef] overflow-hidden">
              <MargaretPortrait size="hero" className="w-full h-full" />
            </div>
            <div className="p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-xl font-medium text-[#18222b]">
                  {MARGARET_PROFILE.name}
                </h2>
                <span className="text-xs text-[#606f7d] tabular-nums">
                  Age {MARGARET_PROFILE.age} · Fictional resident
                </span>
              </div>
              <p className="mt-1 text-xs text-[#606f7d]">
                {MARGARET_PROFILE.formerOccupation} · {MARGARET_PROFILE.pronouns}
              </p>
              <p className="mt-3.5 text-sm leading-[1.6] text-[#465462]">
                {MARGARET_PROFILE.mobilityAndHealth}
              </p>
              <p className="mt-3 pt-3 border-t border-[#dde2e6]/80 text-xs leading-[1.55] text-[#606f7d]">
                Setting: {MARGARET_PROFILE.setting}
              </p>
            </div>
          </div>
        </aside>
      </section>

      {/* Transparent disclosures separated cleanly by hairline rule */}
      <section
        aria-label="Simulation disclosures"
        className="mt-12 pt-8 border-t border-[#dde2e6] grid grid-cols-1 md:grid-cols-2 gap-8"
      >
        <div className="flex items-start gap-3">
          <Info
            className="w-4 h-4 text-[#0f5e63] mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <div>
            <h3 className="text-sm font-semibold text-[#18222b]">
              Simulation &amp; safety notice
            </h3>
            <p className="mt-1.5 text-xs leading-[1.65] text-[#465462]">
              {MARGARET_PROFILE.ruleBasedDisclaimer}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <ShieldCheck
            className="w-4 h-4 text-[#0f5e63] mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <div>
            <h3 className="text-sm font-semibold text-[#18222b]">
              Speech input & privacy disclosure
            </h3>
            <p className="mt-1.5 text-xs leading-[1.65] text-[#465462]">
              {MARGARET_PROFILE.speechPrivacyNotice}
            </p>
            <p className="mt-2 text-xs font-medium text-[#465462]">
              {speechRecognitionSupported
                ? 'Microphone input appears available in this browser, and text input is always enabled.'
                : 'Voice input is not supported in this browser — full text input is available below.'}
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

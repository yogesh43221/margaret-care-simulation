import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ALTERNATIVE_LABELS } from '../data/dialogueLibrary.ts';
import { MARGARET_PROFILE } from '../data/margaretProfile.ts';
import type { ConsentState } from '../types/conversation.ts';
import type { SessionMemory } from '../types/memory.ts';
import { MargaretPortrait } from './MargaretPortrait.tsx';

export interface MargaretProfileCardProps {
  memory: SessionMemory;
}

const CONSENT_STATE_LABELS: Record<ConsentState, string> = {
  reluctant: 'Reluctant to shower right now',
  expressing_concern: 'Sharing what feels difficult',
  considering_alternative: 'Considering a gentler alternative',
  open_to_later: 'Open to revisiting later',
  agrees_with_conditions: 'Open on her own agreed terms',
  firm_refusal: 'Declined the shower for now',
  boundary_set: 'Set a clear personal boundary',
  withdrawn: 'Withdrew earlier openness',
};

export function MargaretProfileCard({ memory }: MargaretProfileCardProps) {
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const activeRefusal = memory.activeRefusalId
    ? memory.refusals.find((r) => r.id === memory.activeRefusalId) ?? null
    : memory.refusals[memory.refusals.length - 1] ?? null;

  const discussedAlternatives = Array.from(
    new Set([...memory.alternativesOffered, ...memory.alternativesAccepted]),
  );

  return (
    <aside
      aria-label="Margaret Evans resident profile and care context"
      className="bg-white border border-[#dde2e6] rounded-xl overflow-hidden"
    >
      {/* Compact header visible on all viewports; toggles details on mobile */}
      <div className="p-4 sm:p-5 flex items-start gap-3.5">
        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden bg-[#e9eeef] shrink-0">
          <MargaretPortrait size="thumb" className="w-full h-full" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-medium leading-snug text-[#18222b]">
                {MARGARET_PROFILE.name}
              </h2>
              <p className="text-xs text-[#606f7d] mt-0.5 tabular-nums">
                Age {MARGARET_PROFILE.age} · {MARGARET_PROFILE.pronouns} · Fictional
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobileExpanded((prev) => !prev)}
              aria-expanded={mobileExpanded}
              aria-controls="margaret-profile-details"
              className="lg:hidden inline-flex items-center gap-1 min-h-[36px] px-2.5 text-xs font-medium text-[#0f5e63] rounded-md hover:bg-[#e9f2f2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{mobileExpanded ? 'Hide info' : 'Profile'}</span>
              {mobileExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          <p className="mt-2 text-xs font-medium text-[#18222b]">
            Current stance:{' '}
            <span className="font-normal text-[#465462]">
              {CONSENT_STATE_LABELS[memory.consentState]}
            </span>
          </p>
        </div>
      </div>

      {/* Detailed care notes — always shown on desktop, collapsible on mobile */}
      <div
        id="margaret-profile-details"
        className={`${
          mobileExpanded ? 'block' : 'hidden'
        } lg:block border-t border-[#dde2e6] divide-y divide-[#dde2e6]/80`}
      >
        <div className="p-4 sm:p-5 space-y-2.5">
          <h3 className="text-xs font-semibold text-[#18222b]">
            Care context
          </h3>
          <p className="text-xs leading-[1.6] text-[#465462]">
            {MARGARET_PROFILE.formerOccupation}. {MARGARET_PROFILE.mobilityAndHealth}
          </p>
          <p className="text-xs leading-[1.6] text-[#606f7d]">
            {MARGARET_PROFILE.communicationStyle}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <h3 className="text-xs font-semibold text-[#18222b]">
            Known preferences
          </h3>
          <ul className="mt-2.5 space-y-1.5 text-xs leading-[1.55] text-[#465462]">
            {MARGARET_PROFILE.preferences.map((pref) => (
              <li key={pref} className="pl-3 relative">
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-[0.55em] w-1 h-1 rounded-full bg-[#606f7d]"
                />
                {pref}
              </li>
            ))}
          </ul>
        </div>

        {(activeRefusal || discussedAlternatives.length > 0) && (
          <div className="p-4 sm:p-5 bg-[#faf9f6] space-y-2.5">
            <h3 className="text-xs font-semibold text-[#18222b]">
              Noted in this conversation
            </h3>
            {activeRefusal && (
              <p className="text-xs leading-[1.55] text-[#465462]">
                <span className="font-medium text-[#18222b]">Refusal noted:</span>{' '}
                {activeRefusal.whatRefused}
                {activeRefusal.statedReason
                  ? ` (${activeRefusal.statedReason})`
                  : ''}
                .
              </p>
            )}
            {discussedAlternatives.length > 0 && (
              <p className="text-xs leading-[1.55] text-[#465462]">
                <span className="font-medium text-[#18222b]">
                  Options discussed:
                </span>{' '}
                {discussedAlternatives
                  .map((alt) => ALTERNATIVE_LABELS[alt])
                  .join(', ')}
                .
              </p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

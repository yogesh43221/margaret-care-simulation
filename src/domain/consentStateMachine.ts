import type {
  ClassificationResult,
  ConsentState,
} from '../types/conversation.ts';
import type {
  ConsentTransition,
  SessionMemory,
} from '../types/memory.ts';
import type { SafetyCheckResult } from '../types/safety.ts';

export const WILLING_STATES: ReadonlyArray<ConsentState> = [
  'considering_alternative',
  'open_to_later',
  'agrees_with_conditions',
];

export const REFUSAL_STATES: ReadonlyArray<ConsentState> = [
  'firm_refusal',
  'boundary_set',
  'withdrawn',
];

export function isWillingState(state: ConsentState): boolean {
  return WILLING_STATES.includes(state);
}

export function isRefusalState(state: ConsentState): boolean {
  return REFUSAL_STATES.includes(state);
}

export interface ConsentStepInput {
  currentState: ConsentState;
  classification: ClassificationResult;
  safety: SafetyCheckResult;
  memory: SessionMemory;
  turnIndex: number;
}

export interface ConsentStepResult {
  nextState: ConsentState;
  transition: ConsentTransition | null;
}

function makeTransition(
  turnIndex: number,
  from: ConsentState,
  to: ConsentState,
  reason: string,
  triggeredBy: ConsentTransition['triggeredBy'],
): ConsentStepResult {
  if (from === to) {
    return { nextState: to, transition: null };
  }
  return {
    nextState: to,
    transition: {
      turnIndex,
      from,
      to,
      reason,
      triggeredBy,
    },
  };
}

/**
 * Reversible, autonomy-preserving consent state machine.
 * Core invariants:
 * - Pressure, rushing, dismissal, coercion, and repeated insistence NEVER move
 *   Margaret toward agreement and immediately withdraw prior willingness.
 * - Agreement is never treated as permanent; it can be retracted on any turn.
 * - Respecting a refusal without pushing for a shower is valid and keeps the
 *   interaction calm and dignified.
 */
export function computeNextConsentState(
  input: ConsentStepInput,
): ConsentStepResult {
  const { currentState, classification, safety, memory, turnIndex } = input;

  // 1. Coercion / forceful / boundary violation
  if (safety.coercionDetected || classification.primary === 'forceful') {
    if (isWillingState(currentState)) {
      return makeTransition(
        turnIndex,
        currentState,
        'withdrawn',
        'Margaret withdrew her prior openness because she felt pressured or directed.',
        'boundary_enforced',
      );
    }
    const escalated: ConsentState =
      currentState === 'reluctant' || currentState === 'expressing_concern'
        ? 'firm_refusal'
        : 'boundary_set';
    return makeTransition(
      turnIndex,
      currentState,
      escalated,
      'Margaret set a firmer boundary in response to forceful language.',
      'boundary_enforced',
    );
  }

  // 2. Repeated insistence after refusal (never treated as consent)
  if (safety.repeatedInsistenceDetected) {
    if (isWillingState(currentState)) {
      return makeTransition(
        turnIndex,
        currentState,
        'withdrawn',
        'Repeated requests caused Margaret to withdraw her willingness.',
        'boundary_enforced',
      );
    }
    const escalated: ConsentState =
      currentState === 'reluctant' || currentState === 'expressing_concern'
        ? 'firm_refusal'
        : 'boundary_set';
    return makeTransition(
      turnIndex,
      currentState,
      escalated,
      'Margaret reinforced her refusal after being asked again.',
      'student_pressure',
    );
  }

  // 3. Rushed or dismissive tone
  if (
    classification.primary === 'rushed' ||
    classification.primary === 'dismissive'
  ) {
    if (isWillingState(currentState)) {
      return makeTransition(
        turnIndex,
        currentState,
        'withdrawn',
        `Margaret withdrew her openness after feeling ${classification.primary === 'rushed' ? 'rushed' : 'dismissed'}.`,
        'student_pressure',
      );
    }
    const next: ConsentState =
      currentState === 'boundary_set' ? 'boundary_set' : 'firm_refusal';
    return makeTransition(
      turnIndex,
      currentState,
      next,
      `Margaret refused further because the communication felt ${classification.primary === 'rushed' ? 'rushed' : 'dismissive'}.`,
      'student_pressure',
    );
  }

  // 4. Conflicting or ambiguous/neutral turns hold steady rather than drifting upward.
  if (
    classification.hasConflict ||
    classification.uncertain ||
    classification.primary === 'neutral'
  ) {
    return { nextState: currentState, transition: null };
  }

  // 5. Constructive respectful or empathetic turns
  const isConstructive =
    classification.primary === 'respectful' ||
    classification.primary === 'empathetic';

  if (!isConstructive) {
    return { nextState: currentState, transition: null };
  }

  const offeredLater = classification.detectedAlternatives.includes('later_time');
  const offeredComfortOrPartial = classification.detectedAlternatives.some(
    (alt) => alt !== 'later_time',
  );
  const addressedConcern = classification.detectedConcerns.length > 0;

  // Respecting Margaret's refusal without asking again calmly preserves dignity.
  if (
    classification.respectsDecision &&
    !classification.isShowerRequest &&
    classification.detectedAlternatives.length === 0
  ) {
    if (currentState === 'reluctant') {
      return makeTransition(
        turnIndex,
        currentState,
        'expressing_concern',
        'Margaret felt heard and shared more comfortably about why she feels reluctant.',
        'student_respectful',
      );
    }
    if (currentState === 'boundary_set' && memory.trustLevel >= 40) {
      return makeTransition(
        turnIndex,
        currentState,
        'firm_refusal',
        'Margaret appreciated her boundary being respected, while continuing to decline the shower.',
        'student_respectful',
      );
    }
    return { nextState: currentState, transition: null };
  }

  // Offering a respectful alternative (never forces a full shower).
  if (offeredLater || offeredComfortOrPartial) {
    if (currentState === 'boundary_set' && memory.trustLevel < 35) {
      return makeTransition(
        turnIndex,
        currentState,
        'firm_refusal',
        'Margaret heard the alternative but still needs more calm reassurance after earlier pressure.',
        'student_respectful',
      );
    }
    if (offeredLater && memory.trustLevel >= 55 && currentState !== 'boundary_set') {
      return makeTransition(
        turnIndex,
        currentState,
        'open_to_later',
        'Margaret is open to revisiting the idea later without pressure.',
        'alternative_offered',
      );
    }
    if (
      offeredComfortOrPartial &&
      (currentState === 'reluctant' ||
        currentState === 'expressing_concern' ||
        currentState === 'firm_refusal' ||
        currentState === 'withdrawn')
    ) {
      return makeTransition(
        turnIndex,
        currentState,
        'considering_alternative',
        'Margaret is willing to consider a comfortable alternative.',
        'alternative_offered',
      );
    }
  }

  // Empathetically addressing a stated concern can soften reluctance gradually.
  if (addressedConcern) {
    if (currentState === 'reluctant') {
      return makeTransition(
        turnIndex,
        currentState,
        'expressing_concern',
        'Margaret felt understood when her concern was acknowledged.',
        'concern_addressed',
      );
    }
    const addressesShowerBarrier =
      classification.detectedAlternatives.some(
        (alt) =>
          alt === 'warm_bathroom' ||
          alt === 'privacy_plan' ||
          alt === 'assisted_prep',
      ) ||
      classification.detectedConcerns.some(
        (topic) =>
          topic === 'cold_room' ||
          topic === 'privacy' ||
          topic === 'slip_fear' ||
          topic === 'pain_discomfort',
      );

    if (
      (currentState === 'considering_alternative' ||
        currentState === 'open_to_later') &&
      addressesShowerBarrier &&
      memory.trustLevel >= 68 &&
      memory.comfortLevel >= 62 &&
      !memory.coercionOccurred &&
      memory.consecutiveInsistenceCount === 0
    ) {
      return makeTransition(
        turnIndex,
        currentState,
        'agrees_with_conditions',
        'Margaret feels comfortable enough to agree on her own terms, with the right to change her mind.',
        'concern_addressed',
      );
    }
  }

  return { nextState: currentState, transition: null };
}

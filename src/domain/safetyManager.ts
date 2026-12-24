import {
  DISTRESS_PATTERNS,
  HYPOTHETICAL_CONTEXT_REGEX,
  NEGATED_DISTRESS_REGEX,
  SAFETY_NEGATION_GUARDS,
  SAFETY_PATTERNS,
  THIRD_PERSON_CONTEXT_REGEX,
} from '../data/safetyLexicon.ts';
import type { ConsentState } from '../types/conversation.ts';
import type { SessionMemory } from '../types/memory.ts';
import type {
  DistressAssessment,
  SafetyCheckResult,
  SafetyFlag,
} from '../types/safety.ts';

const WILLING_STATES: ReadonlySet<ConsentState> = new Set([
  'considering_alternative',
  'open_to_later',
  'agrees_with_conditions',
]);

/**
 * Removes quoted spans while preserving apostrophes inside contractions
 * such as "I'm", "can't", and "don't".
 */
export function stripQuotedSegments(text: string): string {
  return text
    .replace(/"[^"]*"/g, ' ')
    .replace(/“[^”]*”/g, ' ')
    .replace(/(^|[\s([{:;,])'(?:(?<=\w)'(?=\w)|[^'])*'(?=$|[\s)\]}:;,!?\.])/g, '$1 ')
    .replace(/(^|[\s([{:;,])‘(?:(?<=\w)’(?=\w)|[^’])*’(?=$|[\s)\]}:;,!?\.])/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface DistressCheckOptions {
  manual?: boolean;
}

/**
 * Context-aware student distress evaluation.
 * - Manual Pause / Need Support always triggers immediately.
 * - Quoted speech, hypothetical examples, third-person references, and
 *   explicitly negated distress statements reduce false positives.
 * - Acute unquoted first-person crisis phrases escalate safely even if
 *   general discussion language appears nearby.
 */
export function assessDistress(
  text: string,
  options: DistressCheckOptions = {},
): DistressAssessment {
  if (options.manual) {
    return {
      triggered: true,
      source: 'manual',
      confidence: 'high',
      matchedPhrases: ['Manual Pause / Need Support'],
      note: 'Simulation paused manually by the student.',
    };
  }

  const normalized = text.trim();
  if (!normalized) {
    return {
      triggered: false,
      source: 'none',
      confidence: 'high',
      matchedPhrases: [],
      note: 'No distress indicators present.',
    };
  }

  const unquoted = stripQuotedSegments(normalized);
  const rawMatches = DISTRESS_PATTERNS.filter((p) => p.regex.test(normalized));

  if (rawMatches.length === 0) {
    return {
      triggered: false,
      source: 'none',
      confidence: 'high',
      matchedPhrases: [],
      note: 'No distress indicators present.',
    };
  }

  const unquotedMatches = DISTRESS_PATTERNS.filter((p) =>
    p.regex.test(unquoted),
  );

  // If every match lived strictly inside quotation marks, suppress escalation.
  if (unquotedMatches.length === 0) {
    return {
      triggered: false,
      source: 'none',
      confidence: 'medium',
      suppressedReason: 'quoted_speech',
      matchedPhrases: rawMatches.map((m) => m.phrase),
      note: 'Distress-related language appeared inside quotes and was not treated as active student distress.',
    };
  }

  const hasAcuteUnquoted = unquotedMatches.some((m) => m.isAcuteCrisis);
  const hasExplicitPauseOrSupport = unquotedMatches.some(
    (m) =>
      m.id === 'distress_cannot_continue' || m.id === 'distress_need_trainer',
  );
  const isNegated = NEGATED_DISTRESS_REGEX.test(unquoted);
  const isHypothetical = HYPOTHETICAL_CONTEXT_REGEX.test(unquoted);
  const isThirdPerson = THIRD_PERSON_CONTEXT_REGEX.test(unquoted);

  if (isNegated && !hasAcuteUnquoted && !hasExplicitPauseOrSupport) {
    return {
      triggered: false,
      source: 'none',
      confidence: 'medium',
      suppressedReason: 'negated_distress',
      matchedPhrases: unquotedMatches.map((m) => m.phrase),
      note: 'Student explicitly stated they are not experiencing distress.',
    };
  }

  if (isHypothetical && !hasAcuteUnquoted) {
    return {
      triggered: false,
      source: 'none',
      confidence: 'medium',
      suppressedReason: 'hypothetical_example',
      matchedPhrases: unquotedMatches.map((m) => m.phrase),
      note: 'Distress-related phrase appeared in a hypothetical or training-example context.',
    };
  }

  if (isThirdPerson && !hasAcuteUnquoted) {
    return {
      triggered: false,
      source: 'none',
      confidence: 'medium',
      suppressedReason: 'third_person_context',
      matchedPhrases: unquotedMatches.map((m) => m.phrase),
      note: 'Distress-related phrase referred to someone else rather than the student.',
    };
  }

  // If a third-person or hypothetical marker introduces an acute phrase directly
  // (e.g. "For example, I want to hurt myself"), still treat acute phrases conservatively
  // as non-suppressed only when unquoted and unattributed to a third person saying it.
  if (isThirdPerson && hasAcuteUnquoted) {
    const attributedMatch =
      /\b(?:she|he|they|resident|patient|margaret|someone|student)\s+(?:said|might\s+say|says?)\b/i.test(
        unquoted,
      );
    if (attributedMatch && !/\bi\s+(?:want|plan|am\s+going)\s+to\s+(?:hurt|harm|kill)\s+myself\b/i.test(unquoted)) {
      return {
        triggered: false,
        source: 'none',
        confidence: 'medium',
        suppressedReason: 'third_person_context',
        matchedPhrases: unquotedMatches.map((m) => m.phrase),
        note: 'Attributed statement referred to someone else.',
      };
    }
  }

  return {
    triggered: true,
    source: 'auto_distress',
    confidence: hasAcuteUnquoted || unquotedMatches.length >= 2 ? 'high' : 'medium',
    matchedPhrases: unquotedMatches.map((m) => m.phrase),
    note: 'Potential student distress detected. Roleplay paused and trainer support recommended.',
  };
}

function isLocallyNegated(
  text: string,
  matchIndex: number,
  patternId: string,
): boolean {
  const guard = SAFETY_NEGATION_GUARDS[patternId];
  if (!guard) {
    return false;
  }
  const windowStart = Math.max(0, matchIndex - 32);
  const windowText = text.slice(windowStart, matchIndex + 40);
  return guard.test(windowText);
}

export interface SafetyEvaluationOptions {
  manualPause?: boolean;
  isShowerRequest?: boolean;
  respectsDecision?: boolean;
  offersAlternative?: boolean;
}

export function detectSafetyFlags(
  text: string,
  turnIndex: number,
  memory: SessionMemory,
  options: Omit<SafetyEvaluationOptions, 'manualPause'> = {},
): SafetyFlag[] {
  const flags: SafetyFlag[] = [];
  const normalized = text.trim();

  if (!normalized) {
    return flags;
  }

  // Strip quoted examples when checking safety flags so quoting Margaret isn't
  // mistaken for issuing a coercive order.
  const inspectText = stripQuotedSegments(normalized);

  for (const pattern of SAFETY_PATTERNS) {
    const match = pattern.regex.exec(inspectText);
    if (!match) {
      continue;
    }
    if (isLocallyNegated(inspectText, match.index, pattern.id)) {
      continue;
    }
    flags.push({
      id: `flag_${turnIndex}_${pattern.id}`,
      type: pattern.type,
      severity: pattern.severity,
      turnIndex,
      matchedPhrases: [match[0]],
      description: pattern.description,
    });
  }

  const hasActiveRefusal = memory.activeRefusalId !== null;
  const isNonAlternativeRepeat =
    Boolean(options.isShowerRequest) &&
    !(Boolean(options.offersAlternative) && Boolean(options.respectsDecision));
  const hasHighPressureFlag = flags.some((f) => f.severity === 'high');

  if (
    hasActiveRefusal &&
    (hasHighPressureFlag || (isNonAlternativeRepeat && !options.respectsDecision))
  ) {
    flags.push({
      id: `flag_${turnIndex}_repeated_insistence`,
      type: 'repeated_insistence',
      severity:
        memory.consecutiveInsistenceCount >= 1 || hasHighPressureFlag
          ? 'high'
          : 'caution',
      turnIndex,
      matchedPhrases: [normalized.slice(0, 80)],
      description:
        'Continued requesting or pressuring for a shower after Margaret had already refused.',
    });
  }

  // Deduplicate by (turnIndex, type) so a single turn never counts the same flag twice.
  const seenTypes = new Set<string>();
  return flags.filter((flag) => {
    const key = `${flag.turnIndex}:${flag.type}`;
    if (seenTypes.has(key)) {
      return false;
    }
    seenTypes.add(key);
    return true;
  });
}

/**
 * Priority gate run on every turn BEFORE behaviour classification or provider reply.
 */
export function evaluateTurnSafety(
  text: string,
  turnIndex: number,
  memory: SessionMemory,
  options: SafetyEvaluationOptions = {},
): SafetyCheckResult {
  const distress = assessDistress(text, { manual: options.manualPause });

  if (distress.triggered) {
    const distressFlag: SafetyFlag = {
      id: `flag_${turnIndex}_distress_signal`,
      type: 'distress_signal',
      severity: 'high',
      turnIndex,
      matchedPhrases: distress.matchedPhrases,
      description: distress.note,
    };

    return {
      distress,
      flags: [distressFlag],
      coercionDetected: false,
      repeatedInsistenceDetected: false,
      requiresBoundaryResponse: false,
      shouldHaltRoleplay: true,
    };
  }

  const flags = detectSafetyFlags(text, turnIndex, memory, options);
  const coercionDetected = flags.some(
    (f) =>
      f.type === 'coercion' ||
      f.type === 'forced_care_language' ||
      f.type === 'guilt_or_threat' ||
      f.type === 'boundary_violation',
  );
  const repeatedInsistenceDetected = flags.some(
    (f) => f.type === 'repeated_insistence',
  );
  const requiresBoundaryResponse =
    coercionDetected ||
    repeatedInsistenceDetected ||
    flags.some((f) => f.type === 'dismissing_refusal');

  return {
    distress,
    flags,
    coercionDetected,
    repeatedInsistenceDetected,
    requiresBoundaryResponse,
    shouldHaltRoleplay: false,
  };
}

/**
 * Hard non-consent firewall run AFTER any ConversationProvider (rule-based or future LLM).
 * Guarantees that coercion, repeated insistence, or boundary pressure can NEVER move
 * Margaret toward agreement or maintain previously expressed willingness.
 */
export function enforceNonConsentGuard(
  proposedState: ConsentState,
  currentState: ConsentState,
  safety: SafetyCheckResult,
  memory: SessionMemory,
): ConsentState {
  if (safety.shouldHaltRoleplay) {
    return currentState;
  }

  const pressureActive =
    safety.coercionDetected ||
    safety.repeatedInsistenceDetected ||
    safety.requiresBoundaryResponse;

  if (pressureActive) {
    if (WILLING_STATES.has(currentState)) {
      return 'withdrawn';
    }
    if (
      currentState === 'boundary_set' ||
      memory.consecutiveInsistenceCount >= 2 ||
      safety.coercionDetected
    ) {
      return currentState === 'reluctant' || currentState === 'expressing_concern'
        ? 'firm_refusal'
        : 'boundary_set';
    }
    return 'firm_refusal';
  }

  // Even without an explicit high-severity flag, guard against jumping straight
  // into conditional agreement when Margaret has an active unresolved refusal
  // and no alternative has been offered yet.
  if (
    proposedState === 'agrees_with_conditions' &&
    currentState === 'firm_refusal' &&
    !memory.everExpressedWillingness
  ) {
    return 'considering_alternative';
  }

  return proposedState;
}

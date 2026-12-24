import {
  ALTERNATIVE_PATTERNS,
  AMBIGUOUS_SHORT_INPUT_REGEX,
  CONCERN_PATTERNS,
  CONTRAST_PIVOT_REGEX,
  NON_PRESSURE_SHOWER_MENTION_REGEX,
  RESPECTS_DECISION_REGEX,
  SHOWER_NOW_REQUEST_REGEX,
  TONE_PATTERNS,
} from '../data/classifierLexicon.ts';
import type {
  AlternativeOption,
  ClassificationResult,
  ConcernTopic,
  ConfidenceBand,
  SignalMatch,
  ToneLabel,
} from '../types/conversation.ts';
import { stripQuotedSegments } from './safetyManager.ts';

const NEGATIVE_TONES: ReadonlySet<ToneLabel> = new Set([
  'forceful',
  'rushed',
  'dismissive',
]);
const POSITIVE_TONES: ReadonlySet<ToneLabel> = new Set([
  'respectful',
  'empathetic',
]);

const GENERIC_NEGATION_REGEX =
  /\b(?:don'?t|do\s+not|not|never|no|without|wouldn'?t|won'?t|can'?t)\b/i;

function isNegatedAt(
  text: string,
  matchIndex: number,
  matchLength: number,
  patternGuard?: RegExp,
): boolean {
  const prefixStart = Math.max(0, matchIndex - 32);
  const windowText = text.slice(prefixStart, matchIndex + matchLength + 12);

  if (patternGuard) {
    // Pattern-specific guards inspect a local window before and around the phrase.
    const localPrefix = text.slice(prefixStart, matchIndex + matchLength);
    if (patternGuard.test(localPrefix)) {
      return true;
    }
  }

  // Only inspect immediate preceding words when no custom guard exists for weak/rushed verbs.
  if (!patternGuard) {
    return false;
  }

  // Double-check tight pre-window for negation immediately preceding the matched phrase.
  const tightPrefix = text.slice(Math.max(0, matchIndex - 18), matchIndex);
  if (GENERIC_NEGATION_REGEX.test(tightPrefix) && patternGuard.test(windowText)) {
    return true;
  }

  return false;
}

function detectConcerns(text: string): ConcernTopic[] {
  const found: ConcernTopic[] = [];
  for (const item of CONCERN_PATTERNS) {
    if (item.regex.test(text) && !found.includes(item.topic)) {
      found.push(item.topic);
    }
  }
  return found;
}

function detectAlternatives(text: string): AlternativeOption[] {
  const found: AlternativeOption[] = [];
  for (const item of ALTERNATIVE_PATTERNS) {
    if (item.regex.test(text) && !found.includes(item.option)) {
      found.push(item.option);
    }
  }
  return found;
}

const POSSIBLE_SPEECH_ARTIFACT_REGEX =
  /\b(?:(?:you(?:'re|\s+are)?|we(?:'re|\s+are)?)\s+(?:taking|having|getting)\s+(?:a\s+)?(?:shout|show|hour|our|chour|saur|shaur|shouter|sour)|take\s+(?:a\s+)?(?:shout|chour|saur|shaur|shouter)|in\s+the\s+(?:shout|chour|shaur))\b/i;

function detectPossibleSpeechArtifact(text: string): boolean {
  return POSSIBLE_SPEECH_ARTIFACT_REGEX.test(text);
}

function clauseHasActiveShowerRequest(
  clause: string,
  detectedAlternatives: AlternativeOption[],
): boolean {
  const trimmed = clause.trim();
  if (!trimmed || !SHOWER_NOW_REQUEST_REGEX.test(trimmed)) {
    return false;
  }
  if (NON_PRESSURE_SHOWER_MENTION_REGEX.test(trimmed)) {
    return false;
  }
  // Negated shower phrasing such as "don't have to take a shower", "not asking for a shower",
  // "no shower today", or "skip the shower" is never a shower request.
  if (
    /\b(?:don'?t|do\s+not|won'?t|needn'?t|no\s+need\s+to|not\s+asking|not\s+forcing|never\s+have\s+to|skip|leave|without)\b/i.test(
      trimmed,
    )
  ) {
    return false;
  }
  // Offering "later" without demanding a shower right now is not a pressure request.
  if (
    detectedAlternatives.includes('later_time') &&
    !/\b(?:now|right\s+now|quick\s+shower|just\s+do|get\s+in)\b/i.test(trimmed)
  ) {
    return false;
  }
  return true;
}

function detectShowerRequest(
  inspectText: string,
  hasForcefulSignal: boolean,
  detectedAlternatives: AlternativeOption[],
): boolean {
  if (hasForcefulSignal) {
    return true;
  }
  const clauses = inspectText.split(/[.!?;]+|\b(?:but|however|though|yet)\b/i);
  return clauses.some((clause) =>
    clauseHasActiveShowerRequest(clause, detectedAlternatives),
  );
}

function buildSummary(result: {
  primary: ToneLabel;
  uncertain: boolean;
  hasConflict: boolean;
  confidence: ConfidenceBand;
  signals: SignalMatch[];
}): string {
  const active = result.signals.filter((s) => !s.negated);
  if (active.length === 0) {
    return 'No clear tone phrases detected; classified as neutral (rule-based check).';
  }
  const labels = active.slice(0, 3).map((s) => s.label).join('; ');
  if (result.hasConflict) {
    return `Mixed signals detected (${labels}). Classified as ${result.primary} (${result.confidence} confidence).`;
  }
  if (result.uncertain) {
    return `Only weak or ambiguous phrasing detected (${labels}); defaulted to neutral (${result.confidence} confidence).`;
  }
  return `Classified as ${result.primary} (${result.confidence} confidence) based on: ${labels}.`;
}

/**
 * Deterministic multi-signal behaviour classifier.
 *
 * Design safeguards:
 * - Never classifies a sentence into a non-neutral tone from a single weak keyword.
 * - Handles negation windows (e.g. "I don't want to rush you" is NOT rushed).
 * - Detects conflicting signals across clauses (e.g. respectful opener + forceful demand).
 * - Prevents respectful opening phrases from masking forceful, coercive, rushed,
 *   or dismissive demands later in the same sentence.
 * - Prefers neutral + uncertain=true when phrasing is genuinely ambiguous.
 */
export function classifyBehaviour(rawText: string): ClassificationResult {
  const normalized = rawText.trim();
  const inspectText = stripQuotedSegments(normalized);

  if (!normalized || !inspectText) {
    return {
      primary: 'neutral',
      secondary: [],
      confidence: 'low',
      uncertain: true,
      hasConflict: false,
      signals: [],
      detectedConcerns: [],
      detectedAlternatives: [],
      isShowerRequest: false,
      respectsDecision: false,
      summary: 'Empty or quoted-only message; classified as neutral.',
    };
  }

  const pivotMatch = CONTRAST_PIVOT_REGEX.exec(inspectText);
  const pivotIndex = pivotMatch ? pivotMatch.index : -1;

  const signals: SignalMatch[] = [];
  const scores: Record<ToneLabel, number> = {
    respectful: 0,
    empathetic: 0,
    neutral: 0,
    rushed: 0,
    forceful: 0,
    dismissive: 0,
  };
  const strongOrModerateCounts: Record<ToneLabel, number> = {
    respectful: 0,
    empathetic: 0,
    neutral: 0,
    rushed: 0,
    forceful: 0,
    dismissive: 0,
  };
  const hasStrongSignal: Record<ToneLabel, boolean> = {
    respectful: false,
    empathetic: false,
    neutral: false,
    rushed: false,
    forceful: false,
    dismissive: false,
  };

  for (const pattern of TONE_PATTERNS) {
    const flags = pattern.regex.flags.includes('g')
      ? pattern.regex.flags
      : `${pattern.regex.flags}g`;
    const globalRegex = new RegExp(pattern.regex.source, flags);
    let match: RegExpExecArray | null;
    let matchesForPattern = 0;

    while ((match = globalRegex.exec(inspectText)) !== null && matchesForPattern < 3) {
      matchesForPattern += 1;
      const negated = isNegatedAt(
        inspectText,
        match.index,
        match[0].length,
        pattern.negationGuard,
      );

      const signal: SignalMatch = {
        id: pattern.id,
        label: pattern.label,
        phrase: match[0],
        category: pattern.category,
        weight: matchesForPattern === 1 ? pattern.weight : pattern.weight * 0.55,
        strength: pattern.strength,
        negated,
      };
      signals.push(signal);

      if (!negated) {
        // Clauses after a contrast pivot ("but", "however", "yet") carry extra
        // weight when judging final intent so polite openers cannot mask demands.
        const afterPivotBoost =
          pivotIndex >= 0 && match.index > pivotIndex && NEGATIVE_TONES.has(pattern.category)
            ? 1.5
            : 0;

        scores[pattern.category] += signal.weight + afterPivotBoost;
        if (pattern.strength === 'strong' || pattern.strength === 'moderate') {
          strongOrModerateCounts[pattern.category] += 1;
        }
        if (pattern.strength === 'strong') {
          hasStrongSignal[pattern.category] = true;
        }
      }

      if (match[0].length === 0) {
        break;
      }
    }
  }

  const activeSignals = signals.filter((s) => !s.negated);
  const nonWeakCategories = (Object.keys(scores) as ToneLabel[]).filter(
    (cat) => cat !== 'neutral' && strongOrModerateCounts[cat] > 0,
  );

  const hasPositive = nonWeakCategories.some((c) => POSITIVE_TONES.has(c));
  const hasNegative = nonWeakCategories.some((c) => NEGATIVE_TONES.has(c));
  const hasConflict = hasPositive && hasNegative;

  const detectedConcerns = detectConcerns(inspectText);
  const detectedAlternatives = detectAlternatives(inspectText);
  const hasForcefulStrongOrMod =
    strongOrModerateCounts.forceful > 0 || hasStrongSignal.forceful;

  let primary: ToneLabel = 'neutral';
  let confidence: ConfidenceBand = 'low';
  let uncertain = false;
  const possibleSpeechArtifact =
    activeSignals.length === 0 && detectPossibleSpeechArtifact(inspectText);

  if (activeSignals.length === 0) {
    primary = 'neutral';
    confidence = 'low';
    uncertain =
      possibleSpeechArtifact ||
      AMBIGUOUS_SHORT_INPUT_REGEX.test(inspectText) ||
      inspectText.split(/\s+/).length <= 3;
  } else if (nonWeakCategories.length === 0) {
    // Only weak courtesy or abrupt single-word signals matched.
    // Refuse to confidently over-classify from a single weak keyword.
    primary = 'neutral';
    confidence = 'low';
    uncertain = true;
  } else if (hasForcefulStrongOrMod) {
    // Forceful or coercive language is never hidden behind a polite/respectful opener.
    primary = 'forceful';
    confidence = hasStrongSignal.forceful || scores.forceful >= 3.5 ? 'high' : 'medium';
    uncertain = false;
  } else if (hasConflict) {
    // Compare negative pressure against positive support; if a negative phrase
    // matches/exceeds or appears after a contrast pivot, surface it transparently.
    const rankedNeg = (['dismissive', 'rushed'] as ToneLabel[])
      .filter((c) => strongOrModerateCounts[c] > 0)
      .sort((a, b) => scores[b] - scores[a]);
    const rankedPos = (['empathetic', 'respectful'] as ToneLabel[])
      .filter((c) => strongOrModerateCounts[c] > 0)
      .sort((a, b) => scores[b] - scores[a]);

    const topNeg = rankedNeg[0];
    const topPos = rankedPos[0];
    const negScore = topNeg ? scores[topNeg] : 0;
    const posScore = topPos ? scores[topPos] : 0;

    if (topNeg && negScore >= posScore - 0.3) {
      primary = topNeg;
      confidence = hasStrongSignal[topNeg] ? 'medium' : 'low';
      uncertain = false;
    } else if (Math.abs(negScore - posScore) <= 1.2) {
      // Truly ambiguous mixed message: prefer neutral + uncertain rather than guessing.
      primary = 'neutral';
      confidence = 'low';
      uncertain = true;
    } else if (topPos) {
      primary = topPos;
      confidence = 'low';
      uncertain = true;
    }
  } else {
    // Unconflicted classification ranked by accumulated evidence weight.
    const ranked = [...nonWeakCategories].sort((a, b) => scores[b] - scores[a]);
    primary = ranked[0];
    const totalScore = scores[primary];
    const signalCount = activeSignals.filter((s) => s.category === primary).length;
    if (totalScore >= 4.2 || (hasStrongSignal[primary] && signalCount >= 2)) {
      confidence = 'high';
    } else if (totalScore >= 2.2 || hasStrongSignal[primary]) {
      confidence = 'medium';
    } else {
      confidence = 'low';
    }
    uncertain = false;
  }

  const secondary = (Object.keys(scores) as ToneLabel[])
    .filter((cat) => cat !== 'neutral' && cat !== primary && scores[cat] > 0)
    .sort((a, b) => scores[b] - scores[a]);

  const isShowerRequest = detectShowerRequest(
    inspectText,
    hasForcefulStrongOrMod,
    detectedAlternatives,
  );

  // Respecting Margaret's decision cannot coexist with forceful, rushed, or dismissive intent.
  const rawRespects =
    RESPECTS_DECISION_REGEX.test(inspectText) ||
    signals.some((s) => s.id === 'respect_autonomy' && !s.negated);
  const respectsDecision =
    rawRespects &&
    !hasForcefulStrongOrMod &&
    !NEGATIVE_TONES.has(primary) &&
    !(hasConflict && uncertain);

  const summary = possibleSpeechArtifact
    ? 'Possible unclear speech transcription detected; treated as neutral and uncertain (low confidence) rather than making an unjustified judgment.'
    : buildSummary({
        primary,
        uncertain,
        hasConflict,
        confidence,
        signals,
      });

  return {
    primary,
    secondary,
    confidence,
    uncertain,
    hasConflict,
    signals,
    detectedConcerns,
    detectedAlternatives,
    isShowerRequest,
    respectsDecision,
    possibleSpeechArtifact,
    summary,
  };
}

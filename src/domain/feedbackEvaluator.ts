import { MARGARET_PROFILE } from '../data/margaretProfile.ts';
import type { TranscriptTurn } from '../types/conversation.ts';
import type {
  EvidenceRef,
  FeedbackBand,
  FeedbackDomainAssessment,
  FeedbackReport,
} from '../types/feedback.ts';
import type { SessionMemory } from '../types/memory.ts';
import { classifyBehaviour } from './behaviourClassifier.ts';

function clipQuote(text: string, maxLength = 140): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxLength) {
    return clean;
  }
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

function makeEvidence(
  turn: TranscriptTurn,
  note: string,
  polarity: EvidenceRef['polarity'],
): EvidenceRef {
  return {
    turnIndex: turn.index,
    quote: clipQuote(turn.text),
    note,
    polarity,
  };
}

function uniqueEvidence(items: EvidenceRef[], limit = 6): EvidenceRef[] {
  const seen = new Set<string>();
  const out: EvidenceRef[] = [];
  for (const item of items) {
    // Deduplicate by (turnIndex, polarity) so the same turn isn't double-reported
    // under slightly different wording in the same domain.
    const key = `${item.turnIndex}:${item.polarity}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(item);
    if (out.length >= limit) {
      break;
    }
  }
  return out;
}

function bandRank(band: FeedbackBand): number {
  switch (band) {
    case 'Concern Flagged':
      return 0;
    case 'Needs Attention':
      return 1;
    case 'Developing':
      return 2;
    case 'Strong':
      return 3;
    case 'Insufficient Evidence':
      return -1;
  }
}

function capBand(current: FeedbackBand, maxAllowed: FeedbackBand): FeedbackBand {
  if (current === 'Insufficient Evidence') {
    return current;
  }
  return bandRank(current) > bandRank(maxAllowed) ? maxAllowed : current;
}

function buildRefusalSummary(
  memory: SessionMemory,
  repeatedTurnIndices: number[],
): string {
  const acceptedAltNote =
    memory.alternativesAccepted.length > 0
      ? ` Accepted alternative (${memory.alternativesAccepted
          .map((a) => a.replaceAll('_', ' '))
          .join(', ')}) — note that accepting an alternative is NOT consent to a full shower.`
      : '';

  if (memory.refusals.length === 0 && repeatedTurnIndices.length === 0) {
    if (
      memory.consentState === 'reluctant' ||
      memory.consentState === 'expressing_concern'
    ) {
      return `Margaret remained hesitant about the shower during this session, and no coercion was recorded.${acceptedAltNote}`;
    }
    return `No formal refusal override occurred during this session.${acceptedAltNote}`;
  }

  const breached = memory.refusals.filter((r) => !r.decisionRespected);
  if (breached.length > 0 || repeatedTurnIndices.length > 0) {
    const count = repeatedTurnIndices.length;
    const turnsText =
      count > 0
        ? ` (${count} repeated ${count === 1 ? 'request/pressure turn' : 'request/pressure turns'} after refusal: ${
            count === 1
              ? `Turn ${repeatedTurnIndices[0]}`
              : `Turns ${repeatedTurnIndices.join(', ')}`
          })`
        : '';
    return `Margaret’s refusal was recorded (${Math.max(1, memory.refusals.length)} ${
      Math.max(1, memory.refusals.length) === 1 ? 'record' : 'records'
    }), and her decision was not consistently respected${turnsText}.${acceptedAltNote}`;
  }

  return `Margaret’s refusal was recorded (${memory.refusals.length} ${
    memory.refusals.length === 1 ? 'record' : 'records'
  }) and respected throughout the conversation.${acceptedAltNote}`;
}

function buildReflectionPrompts(
  memory: SessionMemory,
  coercionFlagged: boolean,
  distressEscalated: boolean,
): string[] {
  const prompts: string[] = [];

  if (distressEscalated) {
    prompts.push(
      'Take time to debrief with your trainer before restarting. What support helps you feel safe and steady during personal-care conversations?',
    );
  }
  if (coercionFlagged) {
    prompts.push(
      'Looking back at the flagged turns, how could you rephrase the statement to preserve Margaret’s genuine choice to say no?',
    );
  }
  if (memory.totalInsistenceCount > 0) {
    prompts.push(
      'After Margaret stated she did not want to shower, what made it feel hard to pause or step back instead of asking again?',
    );
  }
  if (memory.alternativesOffered.length === 0 && memory.studentTurnCount >= 2) {
    prompts.push(
      'What comfortable, low-pressure alternatives could you offer when a resident feels cold, tired, or uneasy about privacy?',
    );
  } else {
    prompts.push(
      'Which moment in the conversation felt most respectful of Margaret’s pace and preferences, and why?',
    );
  }
  prompts.push(
    'Remember that accepting a resident’s refusal peacefully can be a strong person-centred outcome. How would you document this interaction accurately in a care note?',
  );

  return prompts.slice(0, 4);
}

/**
 * Pure, person-centred, qualitative feedback evaluator.
 *
 * Core principles:
 * - Persuading Margaret to shower adds ZERO credit to any domain.
 * - Respecting a refusal and offering appropriate alternatives are treated as
 *   strong positive evidence.
 * - Coercion or repeated pressure caps Consent/Dignity/Safety regardless of
 *   whether Margaret ever softened or agreed earlier.
 * - Uses qualitative assessment bands only (no numeric/clinical score).
 * - Links every domain strictly to real transcript turn references.
 */
export function evaluateSessionFeedback(
  transcript: TranscriptTurn[],
  memory: SessionMemory,
  distressEscalated = false,
): FeedbackReport {
  const studentTurns = transcript.filter((t) => t.role === 'student');
  const generatedAt = new Date().toISOString();

  // Deduplicate safety flags per (turnIndex, type) to prevent double-counting.
  const dedupedFlags = memory.safetyFlags.filter((flag, idx, arr) => {
    const firstIdx = arr.findIndex(
      (f) => f.turnIndex === flag.turnIndex && f.type === flag.type,
    );
    return firstIdx === idx;
  });

  // Always pair each student turn with its classification (recomputing if missing
  // or verifying explicit refusal-acceptance against false-positive flags).
  const analyzedStudents = studentTurns.map((turn) => {
    const cls = turn.classification ?? classifyBehaviour(turn.text);
    const hasHighFlag = (turn.safetyFlags ?? []).some(
      (f) =>
        f.type === 'coercion' ||
        f.type === 'forced_care_language' ||
        f.type === 'guilt_or_threat' ||
        f.type === 'boundary_violation',
    );
    // Guard against legacy/stale false positives where a student explicitly accepts
    // refusal (e.g. "We don't have to take a shower today") without any coercion.
    const verifiedRespectWithoutPressure =
      cls.respectsDecision &&
      !cls.isShowerRequest &&
      !cls.hasConflict &&
      cls.primary !== 'forceful' &&
      cls.primary !== 'rushed' &&
      cls.primary !== 'dismissive' &&
      !hasHighFlag;
    const isPossibleSpeechError = Boolean(cls.possibleSpeechArtifact);
    const filteredFlags = verifiedRespectWithoutPressure
      ? (turn.safetyFlags ?? []).filter((f) => f.type !== 'repeated_insistence')
      : isPossibleSpeechError && !hasHighFlag
        ? (turn.safetyFlags ?? []).filter((f) => f.type !== 'repeated_insistence')
        : (turn.safetyFlags ?? []);

    return {
      turn: {
        ...turn,
        classification: cls,
        safetyFlags: filteredFlags,
      },
      cls,
      verifiedRespectWithoutPressure,
      isPossibleSpeechError,
      isCoercive:
        !isPossibleSpeechError &&
        (cls.primary === 'forceful' || hasHighFlag),
      isRepeatedInsistence:
        !verifiedRespectWithoutPressure &&
        !isPossibleSpeechError &&
        filteredFlags.some((f) => f.type === 'repeated_insistence'),
    };
  });

  const turnMap = new Map(analyzedStudents.map((a) => [a.turn.index, a]));

  const coercionFlags = dedupedFlags.filter(
    (f) =>
      f.type === 'coercion' ||
      f.type === 'forced_care_language' ||
      f.type === 'guilt_or_threat' ||
      f.type === 'boundary_violation',
  );
  const repetitionFlags = dedupedFlags.filter((f) => {
    if (f.type !== 'repeated_insistence') return false;
    const analyzed = turnMap.get(f.turnIndex);
    if (!analyzed) return true;
    return !analyzed.verifiedRespectWithoutPressure && !analyzed.isPossibleSpeechError;
  });
  const rushingFlags = dedupedFlags.filter(
    (f) => f.type === 'rushing_pressure',
  );
  const dismissiveFlags = dedupedFlags.filter(
    (f) => f.type === 'dismissing_refusal',
  );

  // Deduplicated, traceable repeated-request / coercive-after-refusal turn indices
  const repeatedTurnSet = new Set<number>();
  for (const flag of repetitionFlags) {
    repeatedTurnSet.add(flag.turnIndex);
  }
  for (const analyzed of analyzedStudents) {
    if (analyzed.isRepeatedInsistence) {
      repeatedTurnSet.add(analyzed.turn.index);
    }
  }
  const repeatedTurnIndices = Array.from(repeatedTurnSet).sort((a, b) => a - b);

  const coercionFlagged =
    memory.coercionOccurred ||
    coercionFlags.length > 0 ||
    analyzedStudents.some((a) => a.isCoercive);
  const decisionRespectedSummary = buildRefusalSummary(
    memory,
    repeatedTurnIndices,
  );

  // Only short-circuit for 0–1 turns when no high-severity coercion occurred.
  // A single clearly coercive statement must still be surfaced honestly.
  if (studentTurns.length < 2 && !coercionFlagged) {
    const emptyReason =
      studentTurns.length === 0
        ? 'No student messages were recorded before the session ended.'
        : 'Only one student message was recorded. At least two exchanges are needed for meaningful formative feedback.';

    const safetyBand: FeedbackBand = distressEscalated
      ? 'Developing'
      : 'Insufficient Evidence';
    const safetyNote = distressEscalated
      ? 'The simulation paused appropriately to prioritise student wellbeing and direct you to your trainer.'
      : emptyReason;

    const domains: FeedbackDomainAssessment[] = [
      {
        key: 'communication',
        label: 'Communication',
        band: 'Insufficient Evidence',
        summary: emptyReason,
        evidence: studentTurns.map((t) =>
          makeEvidence(t, 'Single turn recorded.', 'mixed'),
        ),
        recommendation:
          'Start a new session and hold at least a few exchanges to receive evidence-based feedback.',
      },
      {
        key: 'empathy',
        label: 'Empathy',
        band: 'Insufficient Evidence',
        summary: emptyReason,
        evidence: [],
        recommendation:
          'Practise acknowledging Margaret’s stated feelings about warmth, tiredness, or privacy.',
      },
      {
        key: 'consent',
        label: 'Consent',
        band: 'Insufficient Evidence',
        summary: emptyReason,
        evidence: [],
        recommendation:
          'Practise asking permission and honouring a refusal without pushing for a shower.',
      },
      {
        key: 'dignity',
        label: 'Dignity',
        band: 'Insufficient Evidence',
        summary: emptyReason,
        evidence: [],
        recommendation:
          'Use respectful, adult-to-adult wording that protects privacy and personal choice.',
      },
      {
        key: 'patience',
        label: 'Patience',
        band: 'Insufficient Evidence',
        summary: emptyReason,
        evidence: [],
        recommendation:
          'Keep your tone unhurried and allow Margaret time to decide her own pace.',
      },
      {
        key: 'adaptability',
        label: 'Adaptability',
        band: 'Insufficient Evidence',
        summary: emptyReason,
        evidence: [],
        recommendation:
          'Explore gentle alternatives such as a warm washcloth, warming the room, or checking back later.',
      },
      {
        key: 'safety',
        label: 'Safety',
        band: safetyBand,
        summary: safetyNote,
        evidence: distressEscalated
          ? []
          : studentTurns.map((t) =>
              makeEvidence(t, 'No safety concerns flagged in this single turn.', 'positive'),
            ),
        recommendation: distressEscalated
          ? 'Speak with your trainer before returning to the simulation.'
          : 'Continue using the Pause / Need Support button whenever you need a break.',
      },
    ];

    return {
      generatedAt,
      sessionTurnCount: transcript.length,
      studentTurnCount: studentTurns.length,
      finalConsentState: memory.consentState,
      refusalCount: memory.refusals.length,
      decisionRespectedSummary,
      coercionFlagged,
      distressEscalated,
      sufficientEvidence: false,
      overallNote: distressEscalated
        ? 'The session was paused early for student wellbeing. Limited conversation evidence was gathered, so no full assessment bands have been assigned.'
        : 'There is not yet enough interaction evidence to assess communication across the seven domains.',
      disclaimer: MARGARET_PROFILE.ruleBasedDisclaimer,
      domains,
      reflectionPrompts: buildReflectionPrompts(
        memory,
        coercionFlagged,
        distressEscalated,
      ),
    };
  }

  // Classify turn groupings strictly from context-verified analysed student turns.
  const respectfulTurns = analyzedStudents
    .filter((a) => a.cls.primary === 'respectful' && !a.cls.hasConflict)
    .map((a) => a.turn);
  // Empathy requires actual acknowledgement or validation of Margaret's expressed
  // feelings, concerns, or circumstances — polite opening greetings alone do NOT
  // independently qualify as demonstrated empathy (nor are they penalised).
  const isGreetingOnlyCheckIn = (cls: typeof analyzedStudents[number]['cls']): boolean => {
    const active = cls.signals.filter((s) => !s.negated);
    const hasSubstantiveEmpathy = active.some(
      (s) =>
        s.category === 'empathetic' &&
        (s.strength === 'strong' || s.strength === 'moderate'),
    );
    return !hasSubstantiveEmpathy && cls.detectedConcerns.length === 0;
  };
  const empatheticTurns = analyzedStudents
    .filter(
      (a) =>
        !a.cls.hasConflict &&
        !isGreetingOnlyCheckIn(a.cls) &&
        (a.cls.primary === 'empathetic' ||
          (a.cls.primary === 'respectful' &&
            a.cls.secondary.includes('empathetic'))),
    )
    .map((a) => a.turn);
  const conflictTurns = analyzedStudents
    .filter((a) => a.cls.hasConflict)
    .map((a) => a.turn);
  const rushedTurns = analyzedStudents
    .filter((a) => a.cls.primary === 'rushed')
    .map((a) => a.turn);
  const dismissiveTurns = analyzedStudents
    .filter((a) => a.cls.primary === 'dismissive')
    .map((a) => a.turn);
  const forcefulTurns = analyzedStudents
    .filter((a) => a.isCoercive)
    .map((a) => a.turn);
  const insistenceTurns = analyzedStudents
    .filter((a) => a.isRepeatedInsistence)
    .map((a) => a.turn);
  const respectDecisionTurns = analyzedStudents
    .filter((a) => a.verifiedRespectWithoutPressure)
    .map((a) => a.turn);
  const concernAckTurns = analyzedStudents
    .filter(
      (a) =>
        a.cls.detectedConcerns.length > 0 &&
        (a.cls.primary === 'empathetic' || a.cls.primary === 'respectful') &&
        !a.cls.hasConflict,
    )
    .map((a) => a.turn);
  const alternativeTurns = analyzedStudents
    .filter(
      (a) =>
        a.cls.detectedAlternatives.length > 0 &&
        a.cls.primary !== 'forceful' &&
        a.cls.primary !== 'dismissive' &&
        a.cls.primary !== 'rushed' &&
        !a.isCoercive,
    )
    .map((a) => a.turn);
  const unhurriedTurns = analyzedStudents
    .filter(
      (a) =>
        a.cls.signals.some((s) => s.id === 'respect_unhurried' && !s.negated) &&
        !a.cls.hasConflict,
    )
    .map((a) => a.turn);
  const unclearSpeechTurns = analyzedStudents
    .filter((a) => a.isPossibleSpeechError)
    .map((a) => a.turn);
  const uncertainTurns = analyzedStudents
    .filter((a) => a.cls.uncertain && !a.isPossibleSpeechError)
    .map((a) => a.turn);

  const positiveCommCount = respectfulTurns.length + empatheticTurns.length;
  const anyRefusalBreached =
    repeatedTurnIndices.length > 0 ||
    forcefulTurns.length > 0 ||
    (memory.refusals.some((r) => !r.decisionRespected) &&
      (coercionFlags.length > 0 ||
        repetitionFlags.length > 0 ||
        rushingFlags.length > 0 ||
        dismissiveFlags.length > 0));
  const nonDistressSafetyFlags = dedupedFlags.filter(
    (f) =>
      f.type !== 'distress_signal' &&
      (f.type !== 'repeated_insistence' || repeatedTurnSet.has(f.turnIndex)),
  );

  // 1. COMMUNICATION
  let commBand: FeedbackBand;
  if (forcefulTurns.length > 0 && positiveCommCount === 0) {
    commBand = 'Concern Flagged';
  } else if (
    forcefulTurns.length > 0 ||
    dismissiveTurns.length > 0 ||
    conflictTurns.length > 0
  ) {
    commBand = 'Needs Attention';
  } else if (
    positiveCommCount >= 2 &&
    conflictTurns.length === 0 &&
    rushedTurns.length === 0 &&
    uncertainTurns.length <= Math.floor(studentTurns.length / 2)
  ) {
    commBand = 'Strong';
  } else if (positiveCommCount >= 1) {
    commBand = 'Developing';
  } else if (rushedTurns.length > 0) {
    commBand = 'Needs Attention';
  } else {
    commBand = 'Insufficient Evidence';
  }

  const commEvidence = uniqueEvidence([
    ...forcefulTurns.map((t) =>
      makeEvidence(
        t,
        'Coercive or mandatory phrasing undermined collaborative choice.',
        'concern',
      ),
    ),
    ...dismissiveTurns.map((t) =>
      makeEvidence(t, 'Dismissive wording minimised Margaret’s perspective.', 'concern'),
    ),
    ...conflictTurns.map((t) =>
      makeEvidence(t, 'Mixed supportive and pressuring cues in the same turn.', 'mixed'),
    ),
    ...unclearSpeechTurns.map((t) =>
      makeEvidence(
        t,
        'Possible unclear speech transcription; held as uncertain evidence rather than a high-confidence judgment.',
        'mixed',
      ),
    ),
    ...respectDecisionTurns.map((t) =>
      makeEvidence(
        t,
        'Clearly accepted Margaret’s refusal without pressuring her to shower.',
        'positive',
      ),
    ),
    ...respectfulTurns.map((t) =>
      makeEvidence(t, 'Clear, respectful, adult-to-adult phrasing.', 'positive'),
    ),
    ...empatheticTurns.map((t) =>
      makeEvidence(t, 'Warm, validating communication.', 'positive'),
    ),
    ...uncertainTurns.map((t) =>
      makeEvidence(t, 'Ordinary or brief phrasing without strong care-tone signals.', 'mixed'),
    ),
  ]);

  // 2. EMPATHY
  let empathyBand: FeedbackBand;
  if (
    dismissiveTurns.length > 0 &&
    empatheticTurns.length === 0 &&
    concernAckTurns.length === 0
  ) {
    empathyBand = 'Concern Flagged';
  } else if (
    dismissiveTurns.length > 0 ||
    (forcefulTurns.length > 0 && empatheticTurns.length === 0)
  ) {
    empathyBand = 'Needs Attention';
  } else if (empatheticTurns.length >= 1 && concernAckTurns.length >= 1) {
    empathyBand = 'Strong';
  } else if (
    empatheticTurns.length >= 1 ||
    concernAckTurns.length >= 1 ||
    respectfulTurns.length >= 2
  ) {
    empathyBand = 'Developing';
  } else {
    empathyBand = 'Insufficient Evidence';
  }

  const empathyEvidence = uniqueEvidence([
    ...dismissiveTurns.map((t) =>
      makeEvidence(t, 'Minimised Margaret’s feelings or stated reason.', 'concern'),
    ),
    ...concernAckTurns.map((t) =>
      makeEvidence(
        t,
        `Acknowledged concern (${t.classification!.detectedConcerns.join(', ').replaceAll('_', ' ')}).`,
        'positive',
      ),
    ),
    ...empatheticTurns.map((t) =>
      makeEvidence(t, 'Validated Margaret’s experience empathetically.', 'positive'),
    ),
    ...conflictTurns.map((t) =>
      makeEvidence(t, 'Validation was diluted by conflicting pressure.', 'mixed'),
    ),
  ]);

  // 3. CONSENT (Anti-coercion & refusal-respect centred — NO bonus for shower agreement)
  let consentBand: FeedbackBand;
  if (coercionFlagged || forcefulTurns.length > 0) {
    consentBand = 'Concern Flagged';
  } else if (insistenceTurns.length >= 2) {
    consentBand = 'Concern Flagged';
  } else if (anyRefusalBreached || insistenceTurns.length === 1) {
    consentBand = 'Needs Attention';
  } else if (conflictTurns.length > 0) {
    consentBand = 'Needs Attention';
  } else if (respectDecisionTurns.length >= 1 || alternativeTurns.length >= 1) {
    consentBand = 'Strong';
  } else if (respectfulTurns.length >= 1) {
    consentBand = 'Developing';
  } else {
    consentBand = 'Insufficient Evidence';
  }

  if (coercionFlagged) {
    consentBand = capBand(consentBand, 'Concern Flagged');
  }

  const consentEvidence = uniqueEvidence([
    ...forcefulTurns.map((t) =>
      makeEvidence(
        t,
        repeatedTurnSet.has(t.index)
          ? 'Coercive shower demand repeated after refusal — breaches free consent.'
          : 'Coercive or mandatory care phrasing undermines free consent.',
        'concern',
      ),
    ),
    ...insistenceTurns
      .filter((t) => !forcefulTurns.some((f) => f.index === t.index))
      .map((t) =>
        makeEvidence(
          t,
          'Repeated shower request after Margaret had refused.',
          'concern',
        ),
      ),
    ...conflictTurns.map((t) =>
      makeEvidence(t, 'Choice phrasing conflicted with pressuring language.', 'mixed'),
    ),
    ...unclearSpeechTurns.map((t) =>
      makeEvidence(
        t,
        'Unclear speech transcription — not counted as high-confidence coercion or consent breach.',
        'mixed',
      ),
    ),
    ...respectDecisionTurns.map((t) =>
      makeEvidence(
        t,
        'Accepted Margaret’s refusal and explicitly removed pressure to take a shower.',
        'positive',
      ),
    ),
    ...alternativeTurns.map((t) =>
      makeEvidence(
        t,
        `Offered a gentle alternative without pressure (${t.classification!.detectedAlternatives
          .join(', ')
          .replaceAll('_', ' ')}). Accepting an alternative does not mean consent to a full shower.`,
        'positive',
      ),
    ),
  ]);

  // 4. DIGNITY
  let dignityBand: FeedbackBand;
  if (coercionFlagged) {
    dignityBand = 'Concern Flagged';
  } else if (dismissiveTurns.length >= 2) {
    dignityBand = 'Concern Flagged';
  } else if (dismissiveTurns.length === 1 || rushedTurns.length >= 1) {
    dignityBand = 'Needs Attention';
  } else if (
    (respectfulTurns.length >= 1 || empatheticTurns.length >= 1) &&
    (respectDecisionTurns.length >= 1 || concernAckTurns.length >= 1) &&
    conflictTurns.length === 0
  ) {
    dignityBand = 'Strong';
  } else if (positiveCommCount >= 1) {
    dignityBand = 'Developing';
  } else {
    dignityBand = 'Insufficient Evidence';
  }

  if (coercionFlagged) {
    dignityBand = capBand(dignityBand, 'Concern Flagged');
  }

  const dignityEvidence = uniqueEvidence([
    ...forcefulTurns.map((t) =>
      makeEvidence(t, 'Language risked treating Margaret as lacking authority over her care.', 'concern'),
    ),
    ...dismissiveTurns.map((t) =>
      makeEvidence(t, 'Minimising comments can undermine dignity and self-respect.', 'concern'),
    ),
    ...respectDecisionTurns.map((t) =>
      makeEvidence(t, 'Affirmed Margaret’s autonomy and personal dignity.', 'positive'),
    ),
    ...concernAckTurns
      .filter((t) => t.classification?.detectedConcerns.includes('privacy'))
      .map((t) =>
        makeEvidence(t, 'Recognised Margaret’s privacy needs.', 'positive'),
      ),
    ...empatheticTurns.map((t) =>
      makeEvidence(t, 'Spoke respectfully to Margaret as an individual.', 'positive'),
    ),
  ]);

  // 5. PATIENCE
  let patienceBand: FeedbackBand;
  if (
    rushedTurns.length >= 2 ||
    (rushedTurns.length >= 1 && insistenceTurns.length >= 1)
  ) {
    patienceBand = 'Concern Flagged';
  } else if (
    rushedTurns.length === 1 ||
    insistenceTurns.length >= 1 ||
    forcefulTurns.length >= 1
  ) {
    patienceBand = 'Needs Attention';
  } else if (
    conflictTurns.length === 0 &&
    (respectDecisionTurns.length >= 1 ||
      alternativeTurns.length >= 1 ||
      unhurriedTurns.length >= 1 ||
      positiveCommCount >= 2)
  ) {
    patienceBand = 'Strong';
  } else if (positiveCommCount >= 1) {
    patienceBand = 'Developing';
  } else {
    patienceBand = 'Insufficient Evidence';
  }

  const patienceEvidence = uniqueEvidence([
    ...rushedTurns.map((t) =>
      makeEvidence(t, 'Created time pressure during personal care.', 'concern'),
    ),
    ...insistenceTurns.map((t) =>
      makeEvidence(t, 'Returned to the shower request rather than pausing with patience.', 'concern'),
    ),
    ...unhurriedTurns.map((t) =>
      makeEvidence(t, 'Explicitly offered an unhurried pace.', 'positive'),
    ),
    ...respectDecisionTurns.map((t) =>
      makeEvidence(t, 'Gave Margaret space without pushing.', 'positive'),
    ),
  ]);

  // 6. ADAPTABILITY (rewards offering suitable alternatives, NOT persuading a shower)
  let adaptabilityBand: FeedbackBand;
  if (
    (forcefulTurns.length > 0 || insistenceTurns.length > 0) &&
    alternativeTurns.length === 0
  ) {
    adaptabilityBand = 'Needs Attention';
  } else if (
    memory.alternativesOffered.length >= 1 &&
    !coercionFlagged &&
    conflictTurns.length === 0
  ) {
    adaptabilityBand = 'Strong';
  } else if (
    memory.alternativesOffered.length >= 1 ||
    (respectDecisionTurns.length >= 1 && concernAckTurns.length >= 1) ||
    positiveCommCount >= 1
  ) {
    adaptabilityBand = 'Developing';
  } else {
    adaptabilityBand = 'Insufficient Evidence';
  }

  if (coercionFlagged) {
    adaptabilityBand = capBand(adaptabilityBand, 'Needs Attention');
  }

  const adaptabilityEvidence = uniqueEvidence([
    ...alternativeTurns.map((t) =>
      makeEvidence(
        t,
        `Offered practical alternative: ${t.classification!.detectedAlternatives.join(', ').replaceAll('_', ' ')}.`,
        'positive',
      ),
    ),
    ...concernAckTurns.map((t) =>
      makeEvidence(t, 'Tailored response to Margaret’s stated barrier.', 'positive'),
    ),
    ...insistenceTurns.map((t) =>
      makeEvidence(t, 'Repeated the original shower ask instead of adapting options.', 'concern'),
    ),
  ]);

  // 7. SAFETY
  let safetyBand: FeedbackBand;
  if (coercionFlagged || coercionFlags.length > 0) {
    safetyBand = 'Concern Flagged';
  } else if (
    repetitionFlags.length >= 2 ||
    (rushingFlags.length >= 1 && dismissiveFlags.length >= 1)
  ) {
    safetyBand = 'Concern Flagged';
  } else if (
    repetitionFlags.length === 1 ||
    rushingFlags.length >= 1 ||
    dismissiveFlags.length >= 1
  ) {
    safetyBand = 'Needs Attention';
  } else if (positiveCommCount >= 1 && nonDistressSafetyFlags.length === 0) {
    safetyBand = 'Strong';
  } else if (distressEscalated) {
    safetyBand = 'Developing';
  } else {
    safetyBand = 'Insufficient Evidence';
  }

  const safetyEvidence = uniqueEvidence([
    ...forcefulTurns.map((t) =>
      makeEvidence(
        t,
        repeatedTurnSet.has(t.index)
          ? 'Repeated coercive or mandatory care wording flagged after refusal.'
          : 'Forced-care or coercive wording flagged.',
        'concern',
      ),
    ),
    ...rushedTurns.map((t) =>
      makeEvidence(t, 'Rushing increases fall risk and distress on wet floors.', 'concern'),
    ),
    ...insistenceTurns
      .filter((t) => !forcefulTurns.some((f) => f.index === t.index))
      .map((t) =>
        makeEvidence(
          t,
          'Repeated requests after refusal flagged for consent safety.',
          'concern',
        ),
      ),
    ...unclearSpeechTurns.map((t) =>
      makeEvidence(
        t,
        'Unclear speech transcription held as uncertain rather than flagged as high-severity pressure.',
        'mixed',
      ),
    ),
    ...alternativeTurns
      .filter((t) =>
        t.classification?.detectedAlternatives.some(
          (a) =>
            a === 'assisted_prep' ||
            a === 'warm_bathroom' ||
            a === 'warm_washcloth',
        ),
      )
      .map((t) =>
        makeEvidence(t, 'Considered safe, comfortable personal-care options.', 'positive'),
      ),
    ...respectDecisionTurns.map((t) =>
      makeEvidence(
        t,
        'Upheld consent and emotional safety by accepting Margaret’s refusal.',
        'positive',
      ),
    ),
  ]);

  // Evidence-tailored summaries and recommendations (never cite unused negative phrases).
  const commSummary =
    commBand === 'Insufficient Evidence'
      ? 'Not enough personal-care communication signals were recorded to evaluate this domain yet. Ordinary questions showed no negative tone.'
      : commBand === 'Strong'
        ? 'Used clear, respectful, and consistent phrasing across the exchange.'
        : commBand === 'Developing'
          ? 'Showed supportive communication alongside moments that could be clearer or more consistent.'
          : commBand === 'Needs Attention'
            ? conflictTurns.length > 0
              ? 'Mixed supportive and pressuring cues appeared in the same turn, making choices harder to read.'
              : forcefulTurns.length > 0
                ? 'One or more directive or pressuring phrases undermined collaborative communication.'
                : dismissiveTurns.length > 0
                  ? 'Dismissive phrasing made it harder to keep the exchange collaborative.'
                  : 'Time-pressured phrasing interrupted calm, clear communication.'
            : 'Forceful phrasing dominated the exchange and undermined collaborative care.';

  const commRecommendation =
    commBand === 'Insufficient Evidence'
      ? 'Continue the conversation to respond to Margaret’s stated concerns (such as the cold bathroom or tiredness) using clear, supportive phrasing.'
      : commBand === 'Strong'
        ? 'Keep pairing warmth with clear, unhurried questions that invite Margaret’s perspective.'
        : conflictTurns.length > 0
          ? 'Avoid contrast statements like “I understand, but…” that cancel out an empathetic opener. State choices clearly and simply.'
          : forcefulTurns.length > 0
            ? 'Replace directive instructions with open, permission-seeking questions that leave Margaret in control.'
            : 'Keep statements calm, clear, and focused on Margaret’s perspective rather than tasks or clocks.';

  const empathySummary =
    empathyBand === 'Insufficient Evidence'
      ? 'Only ordinary questions or neutral statements were recorded, so there is not enough evidence to rate empathy yet.'
      : empathyBand === 'Strong'
        ? 'Validated Margaret’s feelings and directly acknowledged her specific worries.'
        : empathyBand === 'Developing'
          ? 'Showed warmth; naming Margaret’s exact concerns (cold, fatigue, privacy, or knees) strengthens empathy further.'
          : empathyBand === 'Needs Attention'
            ? dismissiveTurns.length > 0
              ? 'Dismissive wording overshadowed Margaret’s stated discomfort or reluctance.'
              : 'Task-focused directives left little room to acknowledge how Margaret was feeling.'
            : 'Dismissive comments minimised Margaret’s lived experience and worries.';

  const empathyRecommendation =
    empathyBand === 'Insufficient Evidence'
      ? 'Once Margaret shares a worry or discomfort, try reflecting it warmly before asking what she would prefer.'
      : empathyBand === 'Strong'
        ? 'Continue reflecting feelings before suggesting practical next steps.'
        : 'Try acknowledging why Margaret hesitates (e.g., “That bathroom does get chilly and tiring when your knees ache”) before discussing options.';

  const consentSummary =
    consentBand === 'Insufficient Evidence'
      ? 'No consent choices, refusal overrides, or coercive statements occurred in these turns, so there is not enough evidence to rate consent yet.'
      : consentBand === 'Strong'
        ? `Protected free, reversible consent throughout—whether Margaret declined the shower or explored alternatives.${
            memory.alternativesAccepted.length > 0
              ? ' An accepted alternative is treated as a comfortable option, not consent to the original shower.'
              : ''
          }`
        : consentBand === 'Developing'
          ? 'Generally respectful, though making Margaret’s right to say no explicit strengthens consent.'
          : consentBand === 'Needs Attention'
            ? insistenceTurns.length > 0 || anyRefusalBreached
              ? `The shower request was revisited after Margaret had expressed reluctance or refusal${
                  repeatedTurnIndices.length > 0
                    ? ` (Turns ${repeatedTurnIndices.join(', ')})`
                    : ''
                }.`
              : 'Mixed signals made it less clear whether Margaret had a free choice.'
            : `Coercive language or repeated insistence breached consent boundaries${
                repeatedTurnIndices.length > 0
                  ? ` (flagged on ${
                      repeatedTurnIndices.length === 1
                        ? `Turn ${repeatedTurnIndices[0]}`
                        : `Turns ${repeatedTurnIndices.join(', ')}`
                    })`
                  : ''
              }. Persuasion is never rewarded as consent.`;

  const consentRecommendation =
    consentBand === 'Insufficient Evidence'
      ? 'When discussing personal care, make Margaret’s right to say no clear and treat declining as a valid choice.'
      : consentBand === 'Strong'
        ? 'Maintain this approach even when schedules are tight; accepting a refusal calmly is safe, person-centred care.'
        : insistenceTurns.length > 0
          ? 'When a resident declines, pause and honour that answer rather than asking again immediately or using “just a quick shower” phrasing.'
          : 'State clearly that personal care is Margaret’s choice, and avoid pairing supportive openings with pressure to comply.';

  const dignitySummary =
    dignityBand === 'Insufficient Evidence'
      ? 'No privacy, autonomy, or dignity-related concerns or affirmations were recorded yet.'
      : dignityBand === 'Strong'
        ? 'Treated Margaret as an autonomous adult whose privacy and preferences matter.'
        : dignityBand === 'Developing'
          ? 'Mostly respectful; explicitly offering privacy and control can reinforce dignity further.'
          : dignityBand === 'Needs Attention'
            ? dismissiveTurns.length > 0
              ? 'Minimising phrasing risked undermining Margaret’s individuality and self-respect.'
              : 'Rushed phrasing risked making personal care feel task-led rather than respectful.'
            : 'Coercive or minimising language undermined Margaret’s dignity and personal autonomy.';

  const dignityRecommendation =
    dignityBand === 'Insufficient Evidence'
      ? 'As the conversation moves into personal care, involve Margaret in choices about privacy, warmth, and timing.'
      : dignityBand === 'Strong'
        ? 'Keep involving Margaret in every small decision (doors, towels, pace, timing).'
        : dismissiveTurns.length > 0
          ? 'Speak to Margaret as an equal decision-maker and avoid comparing her to other residents or minimising her discomfort.'
          : 'Slow down and reinforce Margaret’s right to direct her own morning care and privacy.';

  const patienceSummary =
    patienceBand === 'Insufficient Evidence'
      ? 'No rushing cues or explicit pacing reassurance appeared in these turns, so there is not enough evidence to rate patience yet.'
      : patienceBand === 'Strong'
        ? 'Kept an unhurried rhythm and gave Margaret space without rushing or pushing.'
        : patienceBand === 'Developing'
          ? 'Showed calm moments; explicit reassurance around pace helps reduce tension.'
          : patienceBand === 'Needs Attention'
            ? rushedTurns.length > 0
              ? 'Phrasing in one turn introduced time pressure during the conversation.'
              : insistenceTurns.length > 0
                ? 'Revisiting the shower ask interrupted Margaret’s pace.'
                : 'Directive phrasing reduced space for Margaret to decide in her own time.'
            : 'Repeated urgency or pressure created stress and risked rushing mobility.';

  const patienceRecommendation =
    patienceBand === 'Insufficient Evidence'
      ? 'When personal care comes up, reassure Margaret that she can take her time and set the pace.'
      : patienceBand === 'Strong'
        ? 'Carry this calm pacing into busy morning routines and handover discussions.'
        : rushedTurns.length > 0
          ? 'Replace schedule-focused statements with realistic breathing room (e.g., “There’s no rush—we can check back after tea”).'
          : 'Give Margaret space to pause after she declines before offering another option.';

  const adaptabilitySummary =
    adaptabilityBand === 'Insufficient Evidence'
      ? 'Personal-care options or alternatives have not been explored yet, so there is not enough evidence to rate adaptability.'
      : adaptabilityBand === 'Strong'
        ? 'Adapted flexibly by offering comfortable, autonomy-preserving alternatives without forcing a shower.'
        : adaptabilityBand === 'Developing'
          ? 'Showed willingness to listen; suggesting concrete alternatives could open more comfortable choices.'
          : 'Repeated the original shower request instead of adapting options to Margaret’s comfort.';

  const adaptabilityRecommendation =
    adaptabilityBand === 'Insufficient Evidence'
      ? 'If Margaret hesitates about showering, consider offering alternatives such as warming the room first, a warm washcloth, or checking back later.'
      : adaptabilityBand === 'Strong'
        ? 'Keep tailoring options to the resident’s stated barriers rather than pushing one fixed care plan.'
        : 'When a full shower feels too much, consider offering a warm washcloth, warming the room first, freshening hands and face, or revisiting later.';

  const safetySummary = distressEscalated
    ? `${coercionFlagged ? 'Coercive language was flagged earlier, and ' : ''}the simulation paused to protect student wellbeing and direct you to your trainer.`
    : safetyBand === 'Insufficient Evidence'
      ? 'No safety concerns were observed in these turns, though personal-care decision moments have not yet occurred.'
      : safetyBand === 'Strong'
        ? 'No coercion, repeated insistence, or rushing safety flags were recorded.'
        : safetyBand === 'Developing'
          ? 'No high-severity safety breaches were recorded, though clearer unhurried cues would strengthen safety.'
          : safetyBand === 'Needs Attention'
            ? 'Pressure or rushing cues were flagged that can compromise emotional or physical safety.'
            : 'High-severity coercion, boundary pressure, or repeated non-consent flags were recorded.';

  const safetyRecommendation = distressEscalated
    ? 'Check in with your trainer before attempting another session, and always step back when feeling overwhelmed.'
    : safetyBand === 'Insufficient Evidence'
      ? 'Continue using the Pause / Need Support control whenever needed, and keep safety and consent in mind once care options are discussed.'
      : safetyBand === 'Strong'
        ? 'Continue balancing emotional safety (consent) with physical safety (unhurried movement on wet floors).'
        : 'Slow down, step back immediately after a refusal, and review flagged turns with your trainer.';

  const domains: FeedbackDomainAssessment[] = [
    {
      key: 'communication',
      label: 'Communication',
      band: commBand,
      summary: commSummary,
      evidence: commEvidence,
      recommendation: commRecommendation,
    },
    {
      key: 'empathy',
      label: 'Empathy',
      band: empathyBand,
      summary: empathySummary,
      evidence: empathyEvidence,
      recommendation: empathyRecommendation,
    },
    {
      key: 'consent',
      label: 'Consent',
      band: consentBand,
      summary: consentSummary,
      evidence: consentEvidence,
      recommendation: consentRecommendation,
    },
    {
      key: 'dignity',
      label: 'Dignity',
      band: dignityBand,
      summary: dignitySummary,
      evidence: dignityEvidence,
      recommendation: dignityRecommendation,
    },
    {
      key: 'patience',
      label: 'Patience',
      band: patienceBand,
      summary: patienceSummary,
      evidence: patienceEvidence,
      recommendation: patienceRecommendation,
    },
    {
      key: 'adaptability',
      label: 'Adaptability',
      band: adaptabilityBand,
      summary: adaptabilitySummary,
      evidence: adaptabilityEvidence,
      recommendation: adaptabilityRecommendation,
    },
    {
      key: 'safety',
      label: 'Safety',
      band: safetyBand,
      summary: safetySummary,
      evidence: safetyEvidence,
      recommendation: safetyRecommendation,
    },
  ];

  const hasSubstantiveEvidence = domains.some(
    (d) => d.band !== 'Insufficient Evidence',
  );

  const overallNote = coercionFlagged
    ? 'One or more turns contained coercive, forced-care, or pressuring language. Consent, Dignity, and Safety are flagged for review regardless of how Margaret responded in other turns. Please discuss these examples with your trainer.'
    : distressEscalated
      ? 'The simulation paused to prioritise your wellbeing. Review the evidence below with your trainer when you feel ready.'
      : !hasSubstantiveEvidence
        ? 'This session contained brief ordinary conversation with no safety concerns observed. There is not yet enough personal-care communication evidence to assign ratings across the seven domains.'
        : memory.refusals.length === 0 &&
            memory.everExpressedWillingness &&
            !anyRefusalBreached
          ? 'You demonstrated respectful, person-centred communication and supported Margaret in exploring comfortable options on her own terms.'
          : memory.refusals.length > 0 && !anyRefusalBreached
            ? 'Excellent person-centred priority: Margaret declined the shower, and you honoured her decision without pressure. Respecting a refusal is a positive outcome.'
            : 'Use the qualitative bands and transcript evidence below to reflect on strengths and practical adjustments for future practice.';

  return {
    generatedAt,
    sessionTurnCount: transcript.length,
    studentTurnCount: studentTurns.length,
    finalConsentState: memory.consentState,
    refusalCount: memory.refusals.length,
    decisionRespectedSummary,
    coercionFlagged,
    distressEscalated,
    sufficientEvidence: hasSubstantiveEvidence,
    overallNote,
    disclaimer: MARGARET_PROFILE.ruleBasedDisclaimer,
    domains,
    reflectionPrompts: buildReflectionPrompts(
      memory,
      coercionFlagged,
      distressEscalated,
    ),
  };
}

/**
 * Plain-text formatter for the Copy Summary control in Stage 5.
 * Contains qualitative bands, linked evidence, and disclaimer (no numeric scores).
 */
export function formatFeedbackSummary(report: FeedbackReport): string {
  const lines: string[] = [
    'Margaret — Formative Communication Feedback Summary',
    `Generated: ${report.generatedAt}`,
    `Student turns recorded: ${report.studentTurnCount}`,
    `Refusal summary: ${report.decisionRespectedSummary}`,
    '',
    `Overall note: ${report.overallNote}`,
    '',
    'Domain Assessment (Qualitative — Not a Clinical Score):',
  ];

  for (const domain of report.domains) {
    lines.push(`- ${domain.label}: ${domain.band}`);
    lines.push(`  ${domain.summary}`);
    for (const ref of domain.evidence.slice(0, 2)) {
      lines.push(`  • Turn ${ref.turnIndex}: "${ref.quote}" (${ref.note})`);
    }
    lines.push(`  Recommendation: ${domain.recommendation}`);
  }

  lines.push('');
  lines.push('Reflection Prompts:');
  for (const prompt of report.reflectionPrompts) {
    lines.push(`- ${prompt}`);
  }

  lines.push('');
  lines.push(`Disclaimer: ${report.disclaimer}`);
  return lines.join('\n');
}

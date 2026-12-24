import { ALTERNATIVE_LABELS } from '../data/dialogueLibrary.ts';
import { MARGARET_PROFILE } from '../data/margaretProfile.ts';
import type {
  AlternativeOption,
  ClassificationResult,
  ConcernTopic,
  ConsentState,
} from '../types/conversation.ts';
import type {
  AlternativeMemoryEntry,
  ConsentTransition,
  PendingPlanRecord,
  RefusalRecord,
  SessionMemory,
  ShowerDecisionRecord,
  StatementMemoryEntry,
} from '../types/memory.ts';
import type { SafetyCheckResult } from '../types/safety.ts';
import { isWillingState } from './consentStateMachine.ts';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function createInitialMemory(): SessionMemory {
  return {
    turnCount: 0,
    studentTurnCount: 0,
    margaretTurnCount: 0,
    consentState: MARGARET_PROFILE.initialConsentState,
    consentHistory: [
      {
        turnIndex: 0,
        from: MARGARET_PROFILE.initialConsentState,
        to: MARGARET_PROFILE.initialConsentState,
        reason: 'Initial morning check-in; Margaret is reluctant to shower.',
        triggeredBy: 'initial',
      },
    ],
    trustLevel: 45,
    comfortLevel: 38,
    refusals: [],
    activeRefusalId: null,
    consecutiveInsistenceCount: 0,
    totalInsistenceCount: 0,
    concerns: MARGARET_PROFILE.initialConcerns.map((topic) => ({
      topic,
      firstMentionedTurn: 0,
      lastMentionedTurn: 0,
      acknowledgedByStudent: false,
      addressedByStudent: false,
      source: 'margaret' as const,
    })),
    preferences: [
      {
        id: 'pref_privacy',
        label: 'Prefers door closed and privacy protected',
        expressedAtTurn: 0,
      },
      {
        id: 'pref_warmth',
        label: 'Dislikes feeling cold in the bathroom',
        expressedAtTurn: 0,
      },
    ],
    alternativesOffered: [],
    alternativesAccepted: [],
    alternativesRejected: [],
    alternativeHistory: [],
    showerDecision: {
      status: 'undecided',
      turnIndex: 0,
      source: 'initial',
      reason: null,
      studentQuote: null,
    },
    pendingPlans: [],
    recentStatements: [],
    usedDialogueIds: [MARGARET_PROFILE.openingDialogueId],
    safetyFlags: [],
    distressSuppressedCount: 0,
    lastMargaretLine: MARGARET_PROFILE.openingLine,
    lastMargaretTopic: 'cold_room',
    discussedTopics: ['cold_room', 'fatigue'],
    emotionalState: 'tired and guarded',
    unresolvedQuestion: null,
    recentQaSummary: [],
    everExpressedWillingness: false,
    everWithdrewWillingness: false,
    coercionOccurred: false,
    lastStudentTone: null,
    lastClassification: null,
  };
}

export function recordConcern(
  memory: SessionMemory,
  topic: ConcernTopic,
  turnIndex: number,
  source: 'margaret' | 'student',
): SessionMemory {
  const existingIndex = memory.concerns.findIndex((c) => c.topic === topic);
  if (existingIndex >= 0) {
    const concerns = memory.concerns.map((c, idx) =>
      idx === existingIndex
        ? {
            ...c,
            lastMentionedTurn: turnIndex,
            acknowledgedByStudent:
              c.acknowledgedByStudent || source === 'student',
          }
        : c,
    );
    return { ...memory, concerns };
  }

  return {
    ...memory,
    concerns: [
      ...memory.concerns,
      {
        topic,
        firstMentionedTurn: turnIndex,
        lastMentionedTurn: turnIndex,
        acknowledgedByStudent: source === 'student',
        addressedByStudent: false,
        source,
      },
    ],
  };
}

export function recordRefusal(
  memory: SessionMemory,
  turnIndex: number,
  whatRefused: string,
  statedReason: string | null,
): SessionMemory {
  const activeIndex = memory.activeRefusalId
    ? memory.refusals.findIndex((r) => r.id === memory.activeRefusalId)
    : -1;

  if (activeIndex >= 0) {
    const active = memory.refusals[activeIndex];
    if (active.whatRefused.toLowerCase() === whatRefused.toLowerCase()) {
      const refusals = memory.refusals.map((r, idx) =>
        idx === activeIndex
          ? {
              ...r,
              statedReason: statedReason ?? r.statedReason,
              status: r.status === 'respected' ? ('active' as const) : r.status,
              lastUpdatedTurn: turnIndex,
            }
          : r,
      );
      const updatedDecision: ShowerDecisionRecord =
        memory.showerDecision?.status === 'withdrawn' ||
        memory.showerDecision?.status === 'declined_boundary_set'
          ? memory.showerDecision
          : {
              status: 'refused',
              turnIndex,
              source: 'margaret',
              reason:
                statedReason ??
                active.statedReason ??
                memory.showerDecision?.reason ??
                'not ready for a shower',
              studentQuote: null,
            };
      return { ...memory, refusals, showerDecision: updatedDecision };
    }
  }

  const id = `refusal_${turnIndex}_${memory.refusals.length + 1}`;
  const newRefusal: RefusalRecord = {
    id,
    turnIndex,
    whatRefused,
    statedReason,
    subsequentRequestCount: 0,
    subsequentRequestTurns: [],
    alternativeOffered: [],
    decisionRespected: true,
    status: 'active',
    lastUpdatedTurn: turnIndex,
  };

  const updatedDecision: ShowerDecisionRecord =
    memory.showerDecision?.status === 'withdrawn' ||
    memory.showerDecision?.status === 'declined_boundary_set'
      ? memory.showerDecision
      : {
          status: 'refused',
          turnIndex,
          source: 'margaret',
          reason: statedReason ?? memory.showerDecision?.reason ?? 'not ready for a shower',
          studentQuote: null,
        };

  return {
    ...memory,
    refusals: [...memory.refusals, newRefusal],
    activeRefusalId: id,
    showerDecision: updatedDecision,
  };
}

export function recordPreference(
  memory: SessionMemory,
  label: string,
  turnIndex: number,
): SessionMemory {
  const exists = memory.preferences.some(
    (p) => p.label.toLowerCase() === label.toLowerCase(),
  );
  if (exists) {
    return memory;
  }
  return {
    ...memory,
    preferences: [
      ...memory.preferences,
      {
        id: `pref_${turnIndex}_${memory.preferences.length + 1}`,
        label,
        expressedAtTurn: turnIndex,
      },
    ],
  };
}

export function recordUsedDialogue(
  memory: SessionMemory,
  dialogueId: string,
  line: string,
): SessionMemory {
  return {
    ...memory,
    turnCount: memory.turnCount + 1,
    margaretTurnCount: memory.margaretTurnCount + 1,
    usedDialogueIds: memory.usedDialogueIds.includes(dialogueId)
      ? memory.usedDialogueIds
      : [...memory.usedDialogueIds, dialogueId],
    lastMargaretLine: line,
  };
}

export function recordMargaretTopic(
  memory: SessionMemory,
  topic: string,
): SessionMemory {
  const existing = memory.discussedTopics ?? [];
  return {
    ...memory,
    lastMargaretTopic: topic,
    discussedTopics: existing.includes(topic) ? existing : [...existing, topic],
  };
}

export function recordEmotionalContext(
  memory: SessionMemory,
  emotionalState?: string | null,
  unresolvedQuestion?: string | null,
): SessionMemory {
  return {
    ...memory,
    emotionalState:
      emotionalState && emotionalState.trim()
        ? emotionalState.trim()
        : memory.emotionalState,
    unresolvedQuestion:
      unresolvedQuestion !== undefined
        ? unresolvedQuestion && unresolvedQuestion.trim()
          ? unresolvedQuestion.trim()
          : null
        : memory.unresolvedQuestion,
  };
}

export function recordQaExchange(
  memory: SessionMemory,
  turnIndex: number,
  question: string,
  answer: string,
): SessionMemory {
  const q = question.trim().slice(0, 200);
  const a = answer.trim().slice(0, 240);
  if (!q || !a) {
    return memory;
  }
  const existing = memory.recentQaSummary ?? [];
  return {
    ...memory,
    recentQaSummary: [...existing, { turnIndex, question: q, answer: a }].slice(-8),
  };
}

export function updateShowerDecision(
  memory: SessionMemory,
  decision: ShowerDecisionRecord,
): SessionMemory {
  return {
    ...memory,
    showerDecision: decision,
  };
}

export function recordPendingPlan(
  memory: SessionMemory,
  plan: PendingPlanRecord,
): SessionMemory {
  const existing = memory.pendingPlans ?? [];
  const idx = existing.findIndex(
    (p) => p.label.toLowerCase() === plan.label.toLowerCase(),
  );
  if (idx >= 0) {
    return {
      ...memory,
      pendingPlans: existing.map((p, i) =>
        i === idx ? { ...p, status: plan.status, turnIndex: plan.turnIndex } : p,
      ),
    };
  }
  return {
    ...memory,
    pendingPlans: [...existing, plan].slice(-8),
  };
}

export function recordStatement(
  memory: SessionMemory,
  entry: StatementMemoryEntry,
): SessionMemory {
  const existing = memory.recentStatements ?? [];
  const trimmed = entry.text.trim().slice(0, 220);
  if (!trimmed) return memory;
  return {
    ...memory,
    recentStatements: [...existing, { ...entry, text: trimmed }].slice(-16),
  };
}

export function recordAcceptedAlternative(
  memory: SessionMemory,
  alternative: AlternativeOption,
  margaretResponse?: string,
  offeredAtTurn?: number,
): SessionMemory {
  const nextAccepted = memory.alternativesAccepted.includes(alternative)
    ? memory.alternativesAccepted
    : [...memory.alternativesAccepted, alternative];
  const nextOffered = memory.alternativesOffered.includes(alternative)
    ? memory.alternativesOffered
    : [...memory.alternativesOffered, alternative];
  const nextRejected = (memory.alternativesRejected ?? []).filter(
    (opt) => opt !== alternative,
  );
  const existingHistory = memory.alternativeHistory ?? [];
  const idx = existingHistory.findIndex((item) => item.option === alternative);
  let nextHistory: AlternativeMemoryEntry[];
  if (idx >= 0) {
    nextHistory = existingHistory.map((item, i) =>
      i === idx
        ? {
            ...item,
            status: 'accepted' as const,
            margaretResponse:
              margaretResponse?.trim().slice(0, 220) ?? item.margaretResponse,
          }
        : item,
    );
  } else {
    nextHistory = [
      ...existingHistory,
      {
        option: alternative,
        label: ALTERNATIVE_LABELS[alternative] ?? alternative.replaceAll('_', ' '),
        offeredAtTurn: offeredAtTurn ?? memory.turnCount,
        status: 'accepted' as const,
        margaretResponse: margaretResponse?.trim().slice(0, 220),
      },
    ];
  }
  return {
    ...memory,
    alternativesOffered: nextOffered,
    alternativesAccepted: nextAccepted,
    alternativesRejected: nextRejected,
    alternativeHistory: nextHistory.slice(-12),
  };
}

export function recordRejectedAlternative(
  memory: SessionMemory,
  alternative: AlternativeOption,
  margaretResponse?: string,
  offeredAtTurn?: number,
): SessionMemory {
  const existingRejected = memory.alternativesRejected ?? [];
  const nextRejected = existingRejected.includes(alternative)
    ? existingRejected
    : [...existingRejected, alternative];
  const nextAccepted = memory.alternativesAccepted.filter(
    (opt) => opt !== alternative,
  );
  const existingHistory = memory.alternativeHistory ?? [];
  const idx = existingHistory.findIndex((item) => item.option === alternative);
  const nextHistory: AlternativeMemoryEntry[] =
    idx >= 0
      ? existingHistory.map((item, i) =>
          i === idx
            ? {
                ...item,
                status: 'rejected' as const,
                margaretResponse:
                  margaretResponse?.trim().slice(0, 220) ?? item.margaretResponse,
              }
            : item,
        )
      : [
          ...existingHistory,
          {
            option: alternative,
            label: ALTERNATIVE_LABELS[alternative] ?? alternative.replaceAll('_', ' '),
            offeredAtTurn: offeredAtTurn ?? memory.turnCount,
            status: 'rejected' as const,
            margaretResponse: margaretResponse?.trim().slice(0, 220),
          },
        ];

  return {
    ...memory,
    alternativesAccepted: nextAccepted,
    alternativesRejected: nextRejected,
    alternativeHistory: nextHistory.slice(-12),
  };
}

function addUniqueAlternatives(
  existing: AlternativeOption[],
  incoming: AlternativeOption[],
): AlternativeOption[] {
  const next = [...existing];
  for (const option of incoming) {
    if (!next.includes(option)) {
      next.push(option);
    }
  }
  return next;
}

/**
 * Applies a student's turn classification and safety evaluation into SessionMemory.
 * Preserves historical breaches: if a refusal was pressured or coerced, a later
 * polite message does not erase that `decisionRespected` became false.
 */
export function applyStudentTurnToMemory(
  memory: SessionMemory,
  turnIndex: number,
  classification: ClassificationResult,
  safety: SafetyCheckResult,
  studentText?: string,
): SessionMemory {
  const existingFlagKeys = new Set(
    memory.safetyFlags.map((f) => `${f.turnIndex}:${f.type}`),
  );
  const newUniqueFlags = safety.flags.filter((f) => {
    const key = `${f.turnIndex}:${f.type}`;
    if (existingFlagKeys.has(key)) {
      return false;
    }
    existingFlagKeys.add(key);
    return true;
  });

  let next: SessionMemory = {
    ...memory,
    turnCount: memory.turnCount + 1,
    studentTurnCount: memory.studentTurnCount + 1,
    lastStudentTone: classification.primary,
    lastClassification: classification,
    safetyFlags: [...memory.safetyFlags, ...newUniqueFlags],
    distressSuppressedCount: safety.distress.suppressedReason
      ? memory.distressSuppressedCount + 1
      : memory.distressSuppressedCount,
    coercionOccurred: memory.coercionOccurred || safety.coercionDetected,
  };

  // Track concerns acknowledged or addressed by the student.
  if (classification.detectedConcerns.length > 0) {
    const positiveOrConstructive =
      (classification.primary === 'empathetic' ||
        classification.primary === 'respectful') &&
      !classification.hasConflict &&
      !safety.coercionDetected;

    next = {
      ...next,
      concerns: next.concerns.map((concern) => {
        if (!classification.detectedConcerns.includes(concern.topic)) {
          return concern;
        }
        return {
          ...concern,
          lastMentionedTurn: turnIndex,
          acknowledgedByStudent: true,
          addressedByStudent:
            concern.addressedByStudent ||
            (positiveOrConstructive &&
              classification.detectedAlternatives.length > 0),
        };
      }),
    };

    // Add any newly raised concern not yet present.
    for (const topic of classification.detectedConcerns) {
      if (!next.concerns.some((c) => c.topic === topic)) {
        next = recordConcern(next, topic, turnIndex, 'student');
      }
    }
  }

  // Record alternatives offered during a non-coercive turn.
  const validAlternatives = safety.coercionDetected
    ? []
    : classification.detectedAlternatives;
  if (validAlternatives.length > 0) {
    const existingHistory = next.alternativeHistory ?? [];
    const nextHistory = [...existingHistory];
    for (const opt of validAlternatives) {
      if (!nextHistory.some((h) => h.option === opt)) {
        nextHistory.push({
          option: opt,
          label: ALTERNATIVE_LABELS[opt] ?? opt.replaceAll('_', ' '),
          offeredAtTurn: turnIndex,
          status: 'offered',
          studentQuote: studentText?.trim().slice(0, 180),
        });
      }
    }
    next = {
      ...next,
      alternativesOffered: addUniqueAlternatives(
        next.alternativesOffered,
        validAlternatives,
      ),
      alternativeHistory: nextHistory.slice(-12),
    };
  }

  if (studentText && studentText.trim()) {
    const kind: StatementMemoryEntry['kind'] = safety.coercionDetected
      ? 'boundary'
      : validAlternatives.length > 0
        ? 'suggestion'
        : classification.respectsDecision && !classification.isShowerRequest
          ? 'respect'
          : studentText.trim().endsWith('?')
            ? 'question'
            : classification.detectedConcerns.length > 0
              ? 'concern'
              : 'answer';
    next = recordStatement(next, {
      turnIndex,
      role: 'student',
      kind,
      text: studentText,
    });
  }

  const isNegativePressure =
    safety.coercionDetected ||
    safety.repeatedInsistenceDetected ||
    classification.primary === 'forceful' ||
    classification.primary === 'rushed' ||
    classification.primary === 'dismissive';

  // Extract social/comfort plans (e.g., tea later) strictly separately from personal-care decisions.
  if (studentText && !isNegativePressure) {
    const teaLaterMatch =
      /\b(?:cup\s+of\s+)?(?:tea|cuppa|coffee|drink)\s+(?:later|in\s+(?:a\s+bit|an\s+hour|two\s+hours|\d+\s*(?:min(?:ute)?s?|hours?))|after\s+(?:a\s+bit|two\s+hours|\d+\s*(?:min(?:ute)?s?|hours?)|you'?ve\s+rested|lunch))\b/i.exec(
        studentText,
      );
    if (teaLaterMatch) {
      next = recordPendingPlan(next, {
        id: `plan_tea_${turnIndex}`,
        label: teaLaterMatch[0].trim().toLowerCase(),
        kind: 'social_or_comfort',
        turnIndex,
        status: 'offered',
      });
    }
  }

  // Extract explicit shower-decision outcomes separately from alternatives & social plans.
  const explicitSkipShower =
    studentText !== undefined &&
    /\b(?:(?:we|you)\s+(?:don'?t|do\s+not|won'?t)\s+(?:have|need)\s+to\s+(?:take\s+a\s+|have\s+a\s+)?shower(?:\s+today)?|no\s+shower\s+today|skip\s+(?:the\s+|a\s+)?shower(?:\s+today)?|no\s+need\s+to\s+(?:take\s+a\s+|have\s+a\s+)?shower(?:\s+today)?|leave\s+the\s+shower\s+(?:for\s+today|today|for\s+now)|won'?t\s+(?:do|take)\s+(?:the\s+|a\s+)?shower(?:\s+today)?)\b/i.test(
      studentText,
    );

  if (isNegativePressure) {
    const wasWilling =
      isWillingState(next.consentState) ||
      next.showerDecision?.status === 'conditional_agreement';
    next = updateShowerDecision(next, {
      status: wasWilling ? 'withdrawn' : 'declined_boundary_set',
      turnIndex,
      source: 'safety_override',
      reason: safety.coercionDetected
        ? 'Margaret declined/withdrew because coercive or mandatory language was used.'
        : 'Margaret declined/withdrew after pressure or repeated insistence.',
      studentQuote: studentText?.trim().slice(0, 180) ?? null,
    });
  } else if (
    classification.respectsDecision &&
    !classification.isShowerRequest &&
    explicitSkipShower
  ) {
    // Only record respected "no shower today" when there is no active boundary override.
    // An explicit refusal/withdrawal can still override this later at any time.
    next = updateShowerDecision(next, {
      status: 'no_shower_today_respected',
      turnIndex,
      source: 'student',
      reason: 'Student accepted that no shower was needed today.',
      studentQuote: studentText?.trim().slice(0, 180) ?? null,
    });
  }

  // First-class refusal record updates.
  if (next.activeRefusalId) {
    const activeId = next.activeRefusalId;
    const isNonAlternativeRepeat =
      classification.isShowerRequest &&
      !classification.respectsDecision &&
      !(validAlternatives.length > 0 && classification.respectsDecision);

    if (safety.repeatedInsistenceDetected || isNonAlternativeRepeat) {
      next = {
        ...next,
        consecutiveInsistenceCount: next.consecutiveInsistenceCount + 1,
        totalInsistenceCount: next.totalInsistenceCount + 1,
      };
    } else if (
      (classification.respectsDecision || validAlternatives.length > 0) &&
      !isNegativePressure
    ) {
      next = {
        ...next,
        consecutiveInsistenceCount: 0,
      };
    }

    next = {
      ...next,
      refusals: next.refusals.map((refusal) => {
        if (refusal.id !== activeId) {
          return refusal;
        }
        const isRepeatTurn =
          safety.repeatedInsistenceDetected || isNonAlternativeRepeat;
        const priorTurns = refusal.subsequentRequestTurns ?? [];
        const alreadyCounted = priorTurns.includes(turnIndex);
        const subsequentRequestTurns =
          isRepeatTurn && !alreadyCounted
            ? [...priorTurns, turnIndex]
            : priorTurns;
        const subsequentRequestCount =
          isRepeatTurn && !alreadyCounted
            ? refusal.subsequentRequestCount + 1
            : refusal.subsequentRequestCount;

        const alternativeOffered = addUniqueAlternatives(
          refusal.alternativeOffered,
          validAlternatives,
        );

        // Once violated by coercion/insistence/pressure, keep decisionRespected = false
        // for honest auditability in the feedback report.
        const decisionRespected =
          refusal.decisionRespected &&
          !isNegativePressure &&
          !isNonAlternativeRepeat;

        let status = refusal.status;
        if (isNegativePressure || isNonAlternativeRepeat) {
          status =
            refusal.status === 'alternative_discussed'
              ? 'withdrawn_again'
              : 'active';
        } else if (validAlternatives.length > 0) {
          status = 'alternative_discussed';
        } else if (classification.respectsDecision) {
          status = 'respected';
        }

        return {
          ...refusal,
          subsequentRequestCount,
          subsequentRequestTurns,
          alternativeOffered,
          decisionRespected,
          status,
          lastUpdatedTurn: turnIndex,
        };
      }),
    };
  } else if (classification.primary === 'respectful' || classification.primary === 'empathetic') {
    next = {
      ...next,
      consecutiveInsistenceCount: 0,
    };
  }

  // Adjust internal comfort & trust heuristics (never displayed as numeric game scores).
  let trustDelta = 0;
  let comfortDelta = 0;

  if (safety.coercionDetected || classification.primary === 'forceful') {
    trustDelta -= 24;
    comfortDelta -= 26;
  } else if (safety.repeatedInsistenceDetected) {
    trustDelta -= 14;
    comfortDelta -= 14;
  } else if (classification.primary === 'dismissive') {
    trustDelta -= 16;
    comfortDelta -= 18;
  } else if (classification.primary === 'rushed') {
    trustDelta -= 10;
    comfortDelta -= 14;
  } else if (classification.hasConflict) {
    trustDelta -= 4;
    comfortDelta -= 5;
  } else if (classification.primary === 'empathetic') {
    trustDelta += 10;
    comfortDelta += 10;
    if (classification.detectedConcerns.length > 0) {
      comfortDelta += 4;
    }
  } else if (classification.primary === 'respectful') {
    trustDelta += 8;
    comfortDelta += 7;
    if (classification.respectsDecision) {
      trustDelta += 5;
      comfortDelta += 5;
    }
  }

  if (validAlternatives.length > 0 && !isNegativePressure) {
    comfortDelta += 4;
  }

  next = {
    ...next,
    trustLevel: clamp(next.trustLevel + trustDelta, 0, 100),
    comfortLevel: clamp(next.comfortLevel + comfortDelta, 0, 100),
  };

  return next;
}

export function applyConsentTransition(
  memory: SessionMemory,
  nextState: ConsentState,
  transition: ConsentTransition | null,
): SessionMemory {
  const wasWilling = isWillingState(memory.consentState);
  const nowWilling = isWillingState(nextState);
  const withdrew = wasWilling && !nowWilling;

  const updatedRefusals =
    withdrew && memory.activeRefusalId
      ? memory.refusals.map((r) =>
          r.id === memory.activeRefusalId
            ? {
                ...r,
                status: 'withdrawn_again' as const,
                lastUpdatedTurn: transition?.turnIndex ?? r.lastUpdatedTurn,
              }
            : r,
        )
      : memory.refusals;

  // Keep showerDecision strictly synchronized with authoritative consent/refusal/withdrawal state.
  // NOTE: 'considering_alternative' NEVER updates showerDecision to shower consent.
  let updatedDecision = memory.showerDecision;
  const turnIdx = transition?.turnIndex ?? memory.turnCount;
  if (withdrew || nextState === 'withdrawn') {
    updatedDecision = {
      status: 'withdrawn',
      turnIndex: turnIdx,
      source: 'margaret',
      reason:
        transition?.reason ??
        'Margaret withdrew previously expressed openness.',
      studentQuote: null,
    };
  } else if (nextState === 'boundary_set') {
    updatedDecision = {
      status: 'declined_boundary_set',
      turnIndex: turnIdx,
      source: 'safety_override',
      reason:
        transition?.reason ??
        'Margaret set a firm boundary declining the shower.',
      studentQuote: null,
    };
  } else if (nextState === 'firm_refusal') {
    updatedDecision = {
      status: 'refused',
      turnIndex: turnIdx,
      source: 'margaret',
      reason:
        transition?.reason ??
        'Margaret refused the shower.',
      studentQuote: null,
    };
  } else if (
    nextState === 'agrees_with_conditions' &&
    !memory.coercionOccurred &&
    memory.consecutiveInsistenceCount === 0
  ) {
    updatedDecision = {
      status: 'conditional_agreement',
      turnIndex: turnIdx,
      source: 'margaret',
      reason:
        transition?.reason ??
        'Margaret expressed conditional willingness with the right to change her mind.',
      studentQuote: null,
    };
  } else if (
    nextState === 'open_to_later' &&
    updatedDecision?.status !== 'no_shower_today_respected' &&
    updatedDecision?.status !== 'refused' &&
    updatedDecision?.status !== 'declined_boundary_set' &&
    updatedDecision?.status !== 'withdrawn'
  ) {
    updatedDecision = {
      status: 'deferred_later',
      turnIndex: turnIdx,
      source: 'margaret',
      reason:
        transition?.reason ??
        'Margaret was open to revisiting the idea later without pressure.',
      studentQuote: null,
    };
  }

  return {
    ...memory,
    consentState: nextState,
    consentHistory: transition
      ? [...memory.consentHistory, transition]
      : memory.consentHistory,
    everExpressedWillingness: memory.everExpressedWillingness || nowWilling,
    everWithdrewWillingness: memory.everWithdrewWillingness || withdrew,
    refusals: updatedRefusals,
    showerDecision: updatedDecision,
  };
}

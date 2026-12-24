import {
  ALTERNATIVE_LABELS,
  DIALOGUE_LIBRARY,
  type DialogueCategory,
  type DialogueEntry,
} from '../data/dialogueLibrary.ts';
import type {
  AlternativeOption,
  ConcernTopic,
  ConsentState,
} from '../types/conversation.ts';
import type { SessionMemory } from '../types/memory.ts';
import type {
  ConversationProvider,
  ProviderReply,
  TurnContext,
} from '../types/provider.ts';
import { computeNextConsentState, isWillingState } from './consentStateMachine.ts';
import {
  TOPIC_LABELS,
  resolveConversationalIntents,
  type ConversationalIntent,
} from './intentResolver.ts';
import { buildDeterministicRecallReply } from './memoryRecall.ts';

function formatRepeatPhrase(count: number): string {
  if (count <= 1) return 'more than once';
  if (count === 2) return 'twice now';
  if (count === 3) return 'three times';
  return `${count} times`;
}

function getActiveRefusalReason(memory: SessionMemory): string {
  if (memory.activeRefusalId) {
    const active = memory.refusals.find((r) => r.id === memory.activeRefusalId);
    if (active?.statedReason) {
      return active.statedReason;
    }
  }
  const latest = memory.refusals[memory.refusals.length - 1];
  if (latest?.statedReason) {
    return latest.statedReason;
  }
  if (memory.concerns.some((c) => c.topic === 'cold_room')) {
    return 'the bathroom being cold and me feeling tired';
  }
  return 'not feeling ready for a shower right now';
}

function getPreviousAlternativeLabel(memory: SessionMemory): string {
  const lastAccepted =
    memory.alternativesAccepted[memory.alternativesAccepted.length - 1];
  if (lastAccepted) {
    return ALTERNATIVE_LABELS[lastAccepted];
  }
  const lastOffered =
    memory.alternativesOffered[memory.alternativesOffered.length - 1];
  if (lastOffered) {
    return ALTERNATIVE_LABELS[lastOffered];
  }
  return 'a gentler option';
}

function getLastTopicLabel(memory: SessionMemory): string {
  const topic = memory.lastMargaretTopic;
  if (topic && TOPIC_LABELS[topic]) {
    return TOPIC_LABELS[topic];
  }
  return 'how I am feeling this morning';
}

function interpolateText(
  template: string,
  memory: SessionMemory,
  nextRequestCount: number,
  overrideAlternative?: AlternativeOption,
): string {
  const refusalReason = getActiveRefusalReason(memory);
  const repeatPhrase = formatRepeatPhrase(nextRequestCount);
  const previousAlternative = overrideAlternative
    ? ALTERNATIVE_LABELS[overrideAlternative]
    : getPreviousAlternativeLabel(memory);
  const lastTopicLabel = getLastTopicLabel(memory);

  return template
    .replaceAll('{refusalReason}', refusalReason)
    .replaceAll('{repeatPhrase}', repeatPhrase)
    .replaceAll('{previousAlternative}', previousAlternative)
    .replaceAll('{lastTopicLabel}', lastTopicLabel);
}

function selectEntry(
  category: DialogueCategory,
  memory: SessionMemory,
): { entry: DialogueEntry; fallbackUsed: boolean } {
  const candidates = DIALOGUE_LIBRARY.filter((d) => d.category === category);
  if (candidates.length === 0) {
    const neutralPool = DIALOGUE_LIBRARY.filter(
      (d) => d.category === 'uncertain_or_neutral',
    );
    return { entry: neutralPool[0], fallbackUsed: true };
  }

  // Prefer dialogue lines Margaret has not yet used in this session.
  const unused = candidates.filter(
    (d) => !memory.usedDialogueIds.includes(d.id),
  );
  if (unused.length > 0) {
    return { entry: unused[0], fallbackUsed: false };
  }

  // If every variant in this category has been used, avoid the exact last line
  // by cycling deterministically based on turn count.
  const differentFromLast = candidates.filter(
    (d) => d.text !== memory.lastMargaretLine,
  );
  const pool = differentFromLast.length > 0 ? differentFromLast : candidates;
  const idx = memory.margaretTurnCount % pool.length;
  return { entry: pool[idx], fallbackUsed: true };
}

function pickConcernCategory(
  detectedConcerns: ConcernTopic[],
): DialogueCategory | null {
  if (detectedConcerns.length === 0) {
    return null;
  }
  return `concern_${detectedConcerns[0]}`;
}

function pickAlternativeSelection(
  detectedAlternatives: AlternativeOption[],
  memory: SessionMemory,
): { category: DialogueCategory; option: AlternativeOption } | null {
  if (detectedAlternatives.length === 0) {
    return null;
  }
  // Prefer an alternative not yet accepted or discussed so Margaret reacts naturally.
  const fresh = detectedAlternatives.find(
    (opt) =>
      !memory.alternativesAccepted.includes(opt) &&
      !memory.alternativesOffered.includes(opt),
  );
  if (fresh) {
    return { category: `alternative_${fresh}`, option: fresh };
  }
  const notYetAccepted = detectedAlternatives.find(
    (opt) => !memory.alternativesAccepted.includes(opt),
  );
  if (notYetAccepted) {
    return { category: `alternative_${notYetAccepted}`, option: notYetAccepted };
  }
  return {
    category: 'alternative_already_discussed',
    option: detectedAlternatives[0],
  };
}

function intentToCategory(
  intent: ConversationalIntent,
  memory: SessionMemory,
): { category: DialogueCategory; topic: string } {
  switch (intent) {
    case 'greeting_checkin':
      return { category: 'social_greeting', topic: memory.lastMargaretTopic ?? 'cold_room' };
    case 'meal_lunch':
      return { category: 'social_lunch', topic: 'lunch' };
    case 'meal_breakfast_tea':
      return { category: 'social_breakfast_tea', topic: 'breakfast_tea' };
    case 'current_activity':
      return { category: 'social_activity', topic: 'activity' };
    case 'why_chilly':
      return { category: 'explain_chilly', topic: 'cold_room' };
    case 'why_tired':
      return { category: 'explain_tired', topic: 'fatigue' };
    case 'why_reluctant':
      return { category: 'explain_reluctant', topic: 'reluctant' };
    case 'health_knees':
      return { category: 'social_knees', topic: 'knees' };
    case 'background_library':
      return { category: 'social_library', topic: 'library' };
    case 'preferences_question':
      return { category: 'social_preferences', topic: 'preferences' };
    case 'follow_up': {
      const topic = memory.lastMargaretTopic ?? 'cold_room';
      switch (topic) {
        case 'fatigue':
          return { category: 'followup_fatigue', topic };
        case 'activity':
          return { category: 'followup_activity', topic };
        case 'lunch':
          return { category: 'followup_lunch', topic };
        case 'breakfast_tea':
          return { category: 'followup_breakfast_tea', topic };
        case 'knees':
          return { category: 'followup_knees', topic };
        case 'library':
          return { category: 'followup_library', topic };
        case 'reluctant':
          return { category: 'followup_reluctant', topic };
        case 'preferences':
          return { category: 'followup_preferences', topic };
        case 'cold_room':
        default:
          return { category: 'followup_cold_room', topic: 'cold_room' };
      }
    }
  }
}

function concernToTopic(concern?: ConcernTopic): string | undefined {
  switch (concern) {
    case 'cold_room':
      return 'cold_room';
    case 'fatigue':
      return 'fatigue';
    case 'pain_discomfort':
      return 'knees';
    case 'routine_preference':
      return 'breakfast_tea';
    default:
      return undefined;
  }
}

/**
 * Rule-based ConversationProvider implementation for Margaret.
 *
 * Notice: SafetyManager (distress halting & post-reply non-consent firewall)
 * lives strictly OUTSIDE this provider so future LLM providers inherit the
 * exact same safety guarantees.
 */
export class RuleBasedConversationProvider implements ConversationProvider {
  readonly id = 'rule-based-margaret-v1';
  readonly displayName = 'Rule-Based Care Training Engine';
  readonly isRuleBased = true;

  async generateReply(context: TurnContext): Promise<ProviderReply> {
    const { userInput, classification, memory, safety, turnIndex } = context;

    const consentStep = computeNextConsentState({
      currentState: memory.consentState,
      classification,
      safety,
      memory,
      turnIndex,
    });
    const proposedConsentState: ConsentState = consentStep.nextState;

    const activeRefusal = memory.activeRefusalId
      ? memory.refusals.find((r) => r.id === memory.activeRefusalId) ?? null
      : null;
    const projectedRequestCount =
      (activeRefusal?.subsequentRequestCount ?? 0) +
      (safety.repeatedInsistenceDetected ? 1 : 0);

    const wasWillingBefore =
      isWillingState(memory.consentState) ||
      (memory.everExpressedWillingness && proposedConsentState === 'withdrawn');

    let category: DialogueCategory = 'uncertain_or_neutral';
    let ruleReason = 'Ambiguous or neutral input; prompted gently for clarity.';
    let alternativeContext: AlternativeOption | undefined;
    let topic: string | undefined;

    const intents = resolveConversationalIntents(userInput);
    const hasSubstantiveQuestionIntent = intents.some(
      (i) => i.intent !== 'greeting_checkin',
    );
    const altPick = pickAlternativeSelection(
      classification.detectedAlternatives,
      memory,
    );
    const concernCat = pickConcernCategory(classification.detectedConcerns);

    // 1. Withdrawal after previously expressed willingness takes clear narrative priority.
    if (
      proposedConsentState === 'withdrawn' &&
      wasWillingBefore &&
      (safety.coercionDetected ||
        safety.repeatedInsistenceDetected ||
        classification.primary === 'forceful' ||
        classification.primary === 'rushed' ||
        classification.primary === 'dismissive')
    ) {
      category = 'withdrawal_after_openness';
      ruleReason = 'Margaret withdrew previously expressed openness after pressure.';
      topic = 'reluctant';
    }
    // 2. Forceful or coercive language.
    else if (safety.coercionDetected || classification.primary === 'forceful') {
      category =
        activeRefusal || memory.refusals.length > 0
          ? 'forceful_boundary_repeat'
          : 'forceful_boundary_first';
      ruleReason =
        activeRefusal || memory.refusals.length > 0
          ? 'Repeated forceful or coercive pressure after prior refusal.'
          : 'Initial forceful or coercive pressure; firm boundary set.';
      topic = 'reluctant';
    }
    // 3. Repeated insistence after refusal.
    else if (safety.repeatedInsistenceDetected) {
      category = 'repeated_insistence';
      ruleReason = 'Shower requested again despite active refusal.';
      topic = 'reluctant';
    }
    // 4. Rushed or dismissive communication.
    else if (classification.primary === 'rushed') {
      category = 'rushed_response';
      ruleReason = 'Student phrasing created time pressure.';
      topic = 'reluctant';
    } else if (classification.primary === 'dismissive') {
      category = 'dismissive_response';
      ruleReason = 'Student phrasing minimised Margaret’s feelings or refusal.';
      topic = 'reluctant';
    }
    // 5. Mixed / conflicting signals (kind words paired with pressure or ambiguity).
    else if (classification.hasConflict) {
      category = 'conflict_mixed_signal';
      ruleReason = 'Conflicting supportive and pressuring cues detected.';
      topic = 'reluctant';
    }
    // 6. Earned conditional agreement (only if trust/comfort high & zero coercion/insistence).
    else if (
      proposedConsentState === 'agrees_with_conditions' &&
      !memory.coercionOccurred &&
      memory.consecutiveInsistenceCount === 0
    ) {
      category = 'agree_with_conditions';
      ruleReason =
        'High trust/comfort earned without coercion; conditional agreement with right to stop.';
      topic = 'preferences';
    }
    // 7. Specific offered alternatives (e.g., "Would you like me to warm the room first?").
    else if (altPick) {
      category = altPick.category;
      alternativeContext = altPick.option;
      ruleReason = `Responded to offered alternative (${altPick.option}).`;
      topic = altPick.option === 'warm_bathroom' ? 'cold_room' : 'preferences';
    }
    // 7b. Direct factual recall questions (e.g., "what alternative did I offer you?").
    else {
      const recall = buildDeterministicRecallReply(
        userInput,
        memory,
        context.transcript,
      );
      if (recall) {
        return {
          text: recall.text,
          dialogueId: `recall_${recall.kind}_t${turnIndex}`,
          proposedConsentState,
          metadata: {
            ruleReason: recall.ruleReason,
            fallbackUsed: false,
            source: 'memory_recall',
            topic: recall.topic,
          },
        };
      }
      // 8. Substantive conversational questions or follow-ups (lunch, activity, why chilly, "why is that?").
      if (hasSubstantiveQuestionIntent) {
        const substantive = intents.filter((i) => i.intent !== 'greeting_checkin');
        const selections = substantive.slice(0, 2).map((match) => {
          const mapped = intentToCategory(match.intent, memory);
          const picked = selectEntry(mapped.category, memory);
          return { mapped, picked };
        });

        const primary = selections[selections.length - 1];
        const combinedText = selections
          .map((s) =>
            interpolateText(
              s.picked.entry.text,
              memory,
              Math.max(1, projectedRequestCount),
              alternativeContext,
            ),
          )
          .join(' ');
        const collectedConcerns = selections
          .map((s) => s.picked.entry.newConcern)
          .filter((c): c is ConcernTopic => Boolean(c));
        const newPreference = selections
          .map((s) => s.picked.entry.newPreference)
          .find((p): p is string => Boolean(p));

        return {
          text: combinedText,
          dialogueId: primary.picked.entry.id,
          proposedConsentState,
          newConcerns:
            collectedConcerns.length > 0 ? collectedConcerns : undefined,
          newPreference,
          metadata: {
            ruleReason: `Resolved conversational intent (${substantive
              .slice(0, 2)
              .map((s) => s.intent)
              .join(', ')}).`,
            fallbackUsed: selections.some((s) => s.picked.fallbackUsed),
            topic: primary.mapped.topic,
          },
        };
      }
      // 9. Explicit respect for refusal without shower request.
      else if (classification.respectsDecision && !classification.isShowerRequest) {
        category = 'respect_refusal_calm';
        ruleReason = 'Student respected Margaret’s refusal without pushing.';
        topic = memory.lastMargaretTopic ?? 'reluctant';
      }
      // 10. Specific concern acknowledgement (e.g., "I understand that the bathroom feels cold.").
      else if (
        concernCat &&
        (classification.primary === 'empathetic' ||
          classification.primary === 'respectful')
      ) {
        category = concernCat;
        ruleReason = `Student acknowledged concern (${classification.detectedConcerns[0]}).`;
        topic = concernToTopic(classification.detectedConcerns[0]);
      }
      // 11. General empathetic / respectful support (e.g., "I am sorry you are feeling uncomfortable.").
      else if (
        classification.primary === 'empathetic' ||
        classification.primary === 'respectful'
      ) {
        category = 'empathy_general';
        ruleReason = 'Supportive empathetic or respectful check-in.';
        topic = memory.lastMargaretTopic ?? 'fatigue';
      }
      // 12. Simple greeting check-in with no care-pressure cues.
      else if (intents.some((i) => i.intent === 'greeting_checkin')) {
        category = 'social_greeting';
        ruleReason = 'Warm response to casual greeting check-in.';
        topic = memory.lastMargaretTopic ?? 'cold_room';
      }
      // 13. Truly ambiguous / neutral fallback (remembers last discussed topic when available).
      else if (memory.lastMargaretTopic && TOPIC_LABELS[memory.lastMargaretTopic]) {
        category = 'clarify_with_topic';
        ruleReason =
          'Ambiguous input; asked gently for clarity while referencing current topic.';
        topic = memory.lastMargaretTopic;
      } else {
        category = 'uncertain_or_neutral';
        ruleReason = 'Neutral or ambiguous tone; gentle clarifying prompt.';
      }
    }

    const { entry, fallbackUsed } = selectEntry(category, memory);
    const text = interpolateText(
      entry.text,
      memory,
      Math.max(1, projectedRequestCount),
      alternativeContext,
    );

    const newConcerns = entry.newConcern ? [entry.newConcern] : undefined;
    const newRefusal = entry.setsRefusal
      ? {
          whatRefused: 'full shower',
          statedReason:
            entry.refusalReason ?? getActiveRefusalReason(memory),
        }
      : undefined;

    return {
      text,
      dialogueId: entry.id,
      proposedConsentState,
      newConcerns,
      newRefusal,
      acceptedAlternative: entry.acceptsAlternative,
      newPreference: entry.newPreference,
      metadata: {
        ruleReason,
        fallbackUsed,
        topic: topic ?? concernToTopic(entry.newConcern),
      },
    };
  }
}

export function createRuleBasedProvider(): ConversationProvider {
  return new RuleBasedConversationProvider();
}

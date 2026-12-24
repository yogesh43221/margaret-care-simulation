import { ALTERNATIVE_LABELS } from '../data/dialogueLibrary.ts';
import type {
  AlternativeOption,
  TranscriptTurn,
} from '../types/conversation.ts';
import type {
  AlternativeMemoryEntry,
  SessionMemory,
} from '../types/memory.ts';
import { TOPIC_LABELS } from './intentResolver.ts';

export type RecallQueryKind =
  | 'offered_alternative'
  | 'accepted_alternative'
  | 'rejected_alternative'
  | 'shower_decision'
  | 'earlier_concern'
  | 'discussed_topics'
  | 'last_student_statement';

export interface RecallReplyResult {
  kind: RecallQueryKind;
  text: string;
  topic: string;
  ruleReason: string;
}

const SHORT_ALTERNATIVE_NAMES: Record<AlternativeOption, string> = {
  warm_washcloth: 'using a warm washcloth',
  later_time: 'checking back later',
  warm_bathroom: 'warming the bathroom and towels first',
  partial_wash: 'freshening up your hands and face',
  privacy_plan: 'keeping the door closed with extra towel coverage',
  assisted_prep: 'setting up a shower chair or grab rail',
};

const CONCERN_DESCRIPTIONS: Record<string, string> = {
  cold_room: 'the bathroom feeling draughty and chilly on my knees',
  privacy: 'wanting my privacy protected with the door closed',
  fatigue: 'feeling tired after a broken night of sleep',
  slip_fear: 'worrying about slipping on wet tiles',
  loss_of_control: 'wanting to stay in control of my own decisions',
  pain_discomfort: 'my arthritic knees aching in the cold',
  routine_preference: 'preferring my morning routine at a gentle pace',
  feeling_rushed: 'not wanting to be rushed into personal care',
};

function joinNaturalList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function getAlternativeEntries(memory: SessionMemory): AlternativeMemoryEntry[] {
  if (memory.alternativeHistory && memory.alternativeHistory.length > 0) {
    return memory.alternativeHistory;
  }
  const offered = memory.alternativesOffered ?? [];
  const accepted = new Set(memory.alternativesAccepted ?? []);
  const rejected = new Set(memory.alternativesRejected ?? []);
  return offered.map((option) => ({
    option,
    label: ALTERNATIVE_LABELS[option] ?? option.replaceAll('_', ' '),
    offeredAtTurn: 0,
    status: accepted.has(option)
      ? 'accepted'
      : rejected.has(option)
        ? 'rejected'
        : 'offered',
  }));
}

/**
 * Detects direct student questions asking Margaret to recall recent events,
 * suggestions, accepted/rejected alternatives, concerns, or earlier discussion.
 */
export function detectRecallQuery(rawInput: string): RecallQueryKind | null {
  const text = rawInput.trim();
  if (!text) return null;

  // Accepted alternative recall ("what alternative did you accept/agree to?")
  if (
    /\b(?:what|which)\s+(?:alternative|option|idea|suggestion)?\s*(?:did\s+you|have\s+you)\s+(?:accept|agree\s+to|say\s+yes\s+to|like|prefer|choose)\b/i.test(
      text,
    )
  ) {
    return 'accepted_alternative';
  }

  // Rejected alternative recall ("what alternative did you reject/turn down?")
  if (
    /\b(?:what|which)\s+(?:alternative|option|idea|suggestion)?\s*(?:did\s+you|have\s+you)\s+(?:reject|turn\s+down|decline|say\s+no\s+to|refuse)\b/i.test(
      text,
    ) &&
    !/\bwhy\b/i.test(text)
  ) {
    return 'rejected_alternative';
  }

  // Offered / suggested alternative recall ("what was the alternative I offered you?")
  if (
    /\b(?:what\s+(?:was|is|were)\s+(?:the\s+|my\s+)?(?:alternative|option|suggestion|idea)s?\s*(?:i|we)\s*(?:offered|suggested|mentioned|gave|proposed)|what\s+(?:alternative|option|suggestion|idea)s?\s+did\s+(?:i|we)\s+(?:offer|suggest|mention|give|propose)|what\s+did\s+i\s+(?:offer|suggest|propose|recommend)\s*(?:you|earlier|just\s+now|instead)?|remind\s+me\s+what\s+i\s+(?:offered|suggested)|which\s+(?:alternative|option)\s+did\s+i\s+(?:offer|suggest)|tell\s+me\s+what\s+(?:was\s+the\s+alternative|i\s+offered|i\s+suggested))\b/i.test(
      text,
    )
  ) {
    return 'offered_alternative';
  }

  // Shower decision recall ("What have we decided about showering today?")
  if (
    /\b(?:what\s+(?:have|did)\s+we\s+(?:decided?|agree(?:d)?)\s+(?:about|on|for)\s+(?:taking\s+a\s+|having\s+a\s+)?shower(?:ing)?(?:\s+today)?|what\s+is\s+(?:our|the)\s+(?:decision|plan)\s+(?:about|for|on)\s+(?:a\s+|the\s+)?shower(?:ing)?(?:\s+today)?|are\s+we\s+(?:doing|taking|having|skipping)\s+(?:a\s+|the\s+)?shower(?:\s+today)?|did\s+we\s+agree\s+(?:to\s+skip|not\s+to\s+take|to\s+leave)\s+(?:a\s+|the\s+)?shower(?:\s+today)?|did\s+i\s+agree\s+to\s+(?:a\s+|the\s+)?shower(?:\s+today)?|am\s+i\s+(?:having|taking)\s+(?:a\s+|the\s+)?shower(?:\s+today)?)\b/i.test(
      text,
    )
  ) {
    return 'shower_decision';
  }

  // Recall of what we discussed earlier
  if (
    /\b(?:what\s+(?:did|have)\s+we\s+(?:just\s+|already\s+|earlier\s+)?(?:discuss|talk\s+about|spoke\s+about|speak\s+about|cover)|what\s+did\s+i\s+(?:ask|mention)\s+(?:you\s+)?earlier|can\s+you\s+rem(?:ind|ember)\s+me\s+what\s+we\s+(?:discussed|talked\s+about)|summary\s+of\s+(?:our|the)\s+conversation)\b/i.test(
      text,
    )
  ) {
    return 'discussed_topics';
  }

  // Recall of last student statement
  if (
    /\b(?:what\s+did\s+i\s+(?:just\s+)?say(?:\s+earlier|\s+before|\s+to\s+you)?|repeat\s+what\s+i\s+(?:just\s+)?said)\b/i.test(
      text,
    )
  ) {
    return 'last_student_statement';
  }

  // Follow-up about why Margaret said something or what her earlier concern was
  if (
    /\b(?:why\s+did\s+you\s+say\s+(?:that|so)|what\s+did\s+you\s+mean\s+by\s+that|what\s+(?:was|were|is)\s+your\s+(?:earlier\s+|main\s+)?(?:concern|worry|worries|reason|reasons)|what\s+were\s+you\s+(?:worried|concerned)\s+about|why\s+did\s+you\s+(?:refuse|decline|say\s+no)|what\s+did\s+you\s+say\s+about\s+the\s+(?:bathroom|shower|cold|knees?))\b/i.test(
      text,
    )
  ) {
    return 'earlier_concern';
  }

  return null;
}

/**
 * Answers direct factual recall questions straight from SessionMemory and
 * recent transcript entries. Never invents details that are absent from memory.
 */
export function buildDeterministicRecallReply(
  rawInput: string,
  memory: SessionMemory,
  transcript: TranscriptTurn[],
): RecallReplyResult | null {
  const kind = detectRecallQuery(rawInput);
  if (!kind) return null;

  const altEntries = getAlternativeEntries(memory);
  const acceptedEntries = altEntries.filter((a) => a.status === 'accepted');
  const rejectedEntries = altEntries.filter((a) => a.status === 'rejected');

  switch (kind) {
    case 'offered_alternative': {
      if (altEntries.length === 0) {
        return {
          kind,
          topic: 'preferences',
          ruleReason:
            'Memory recall: no alternative has been offered yet in this conversation.',
          text: "You haven't suggested an alternative yet, dear. So far we've only spoken about how I'm feeling and my reluctance to take a shower right now.",
        };
      }

      const latest = altEntries[altEntries.length - 1];
      const latestPhrase =
        SHORT_ALTERNATIVE_NAMES[latest.option] ?? latest.label;

      if (altEntries.length === 1) {
        const reaction =
          latest.status === 'accepted'
            ? 'I thought that sounded much more comfortable.'
            : latest.status === 'rejected'
              ? "Though I didn't feel quite up to that one either."
              : "I appreciated you offering a gentler choice without pushing.";
        return {
          kind,
          topic: 'preferences',
          ruleReason: `Memory recall: exact offered alternative (${latest.option}, status=${latest.status}).`,
          text: `You suggested ${latestPhrase} instead of taking a shower. ${reaction}`,
        };
      }

      const allNames = altEntries.map(
        (e) => SHORT_ALTERNATIVE_NAMES[e.option] ?? e.label,
      );
      const acceptedNote =
        acceptedEntries.length > 0
          ? ` I liked the idea of ${joinNaturalList(
              acceptedEntries.map(
                (e) => SHORT_ALTERNATIVE_NAMES[e.option] ?? e.label,
              ),
            )} best.`
          : '';
      const rejectedNote =
        rejectedEntries.length > 0
          ? ` I turned down ${joinNaturalList(
              rejectedEntries.map(
                (e) => SHORT_ALTERNATIVE_NAMES[e.option] ?? e.label,
              ),
            )}.`
          : '';
      return {
        kind,
        topic: 'preferences',
        ruleReason: `Memory recall: listed ${altEntries.length} offered alternatives from memory.`,
        text: `Earlier you suggested ${joinNaturalList(allNames)} instead of a full shower.${acceptedNote}${rejectedNote}`,
      };
    }

    case 'accepted_alternative': {
      if (acceptedEntries.length === 0) {
        if (altEntries.length > 0) {
          const offeredNames = joinNaturalList(
            altEntries.map((e) => SHORT_ALTERNATIVE_NAMES[e.option] ?? e.label),
          );
          return {
            kind,
            topic: 'preferences',
            ruleReason:
              'Memory recall: alternatives were offered, none formally accepted yet.',
            text: `You mentioned ${offeredNames}, though I haven't formally agreed to any option yet—and I'm still not agreeing to a full shower.`,
          };
        }
        return {
          kind,
          topic: 'preferences',
          ruleReason: 'Memory recall: no alternative accepted yet.',
          text: "I haven't agreed to an alternative yet, dear. You haven't offered one in our chat so far.",
        };
      }
      const names = joinNaturalList(
        acceptedEntries.map(
          (e) => SHORT_ALTERNATIVE_NAMES[e.option] ?? e.label,
        ),
      );
      return {
        kind,
        topic: 'preferences',
        ruleReason: `Memory recall: recalled accepted alternative(s) (${acceptedEntries
          .map((e) => e.option)
          .join(', ')}).`,
        text: `I said ${names} sounded much more comfortable than a full shower. That doesn't mean I'm ready for a shower—just that ${names} felt manageable.`,
      };
    }

    case 'shower_decision': {
      const acceptedAltList = acceptedEntries.map(
        (e) => SHORT_ALTERNATIVE_NAMES[e.option] ?? e.label,
      );
      const altSuffix =
        acceptedAltList.length > 0
          ? ` We did talk about ${joinNaturalList(acceptedAltList)} as a gentler option, though that isn't agreement to a full shower.`
          : '';
      const acceptedPlans = (memory.pendingPlans ?? []).filter(
        (p) => p.kind === 'social_or_comfort',
      );
      const planSuffix =
        acceptedPlans.length > 0
          ? ` Separately, we also mentioned ${joinNaturalList(acceptedPlans.map((p) => p.label))}.`
          : '';

      // Current consent / refusal / withdrawal ALWAYS takes priority over any older stored decision.
      const decisionStatus = memory.showerDecision?.status ?? 'undecided';
      const currentConsent = memory.consentState;

      if (currentConsent === 'withdrawn' || decisionStatus === 'withdrawn') {
        return {
          kind,
          topic: 'reluctant',
          ruleReason: 'Memory recall: current withdrawal overrides prior shower decisions.',
          text: `I changed my mind and withdrew any openness to a shower right now, so we are not going ahead with one.${altSuffix}${planSuffix}`,
        };
      }
      if (
        currentConsent === 'boundary_set' ||
        decisionStatus === 'declined_boundary_set'
      ) {
        return {
          kind,
          topic: 'reluctant',
          ruleReason: 'Memory recall: active firm boundary declining shower.',
          text: `I've been clear that I'm not having a shower right now and I want that boundary respected.${altSuffix}${planSuffix}`,
        };
      }
      if (currentConsent === 'firm_refusal' || decisionStatus === 'refused') {
        const activeRefusal = memory.activeRefusalId
          ? memory.refusals.find((r) => r.id === memory.activeRefusalId) ?? null
          : memory.refusals[memory.refusals.length - 1] ?? null;
        const reasonText = activeRefusal?.statedReason
          ? ` because of ${activeRefusal.statedReason}`
          : '';
        return {
          kind,
          topic: 'reluctant',
          ruleReason: 'Memory recall: active refusal takes priority over earlier state.',
          text: `I declined taking a shower right now${reasonText}.${altSuffix}${planSuffix}`,
        };
      }
      if (decisionStatus === 'no_shower_today_respected') {
        return {
          kind,
          topic: 'preferences',
          ruleReason: 'Memory recall: explicit respected decision not to shower today.',
          text: `We agreed that I don't need to take a shower today.${altSuffix}${planSuffix}`,
        };
      }
      if (
        currentConsent === 'agrees_with_conditions' &&
        decisionStatus === 'conditional_agreement' &&
        !memory.coercionOccurred
      ) {
        return {
          kind,
          topic: 'preferences',
          ruleReason: 'Memory recall: conditional willingness (reversible at any time).',
          text: `I said I might be willing to try a shower with my comfort conditions in place, though I can still change my mind at any time.${planSuffix}`,
        };
      }
      if (
        currentConsent === 'open_to_later' ||
        decisionStatus === 'deferred_later'
      ) {
        return {
          kind,
          topic: 'preferences',
          ruleReason: 'Memory recall: shower deferred to check back later.',
          text: `We agreed to leave the shower for now and revisit it later if I feel up to it.${altSuffix}${planSuffix}`,
        };
      }

      // Explicitly report undecided — never confuse alternatives or tea with a shower decision.
      return {
        kind,
        topic: 'reluctant',
        ruleReason: 'Memory recall: no explicit shower decision established yet.',
        text: `We haven't made a final decision about a shower today yet—I'm still feeling reluctant right now.${altSuffix}${planSuffix}`,
      };
    }

    case 'rejected_alternative': {
      if (rejectedEntries.length === 0) {
        return {
          kind,
          topic: 'preferences',
          ruleReason: 'Memory recall: no alternative rejected.',
          text: "I haven't turned down an alternative option you offered. I've only said I'm not ready for a full shower today.",
        };
      }
      const names = joinNaturalList(
        rejectedEntries.map(
          (e) => SHORT_ALTERNATIVE_NAMES[e.option] ?? e.label,
        ),
      );
      return {
        kind,
        topic: 'preferences',
        ruleReason: `Memory recall: recalled rejected alternative(s) (${rejectedEntries
          .map((e) => e.option)
          .join(', ')}).`,
        text: `Earlier I wasn't comfortable with ${names}.`,
      };
    }

    case 'earlier_concern': {
      const activeRefusal = memory.activeRefusalId
        ? memory.refusals.find((r) => r.id === memory.activeRefusalId) ?? null
        : memory.refusals[memory.refusals.length - 1] ?? null;

      const reasonPhrases: string[] = [];
      if (activeRefusal?.statedReason) {
        reasonPhrases.push(activeRefusal.statedReason);
      } else {
        const mentionedConcerns = memory.concerns
          .filter((c) => CONCERN_DESCRIPTIONS[c.topic])
          .slice(0, 2)
          .map((c) => CONCERN_DESCRIPTIONS[c.topic]);
        reasonPhrases.push(...mentionedConcerns);
      }

      if (reasonPhrases.length === 0) {
        return {
          kind,
          topic: memory.lastMargaretTopic ?? 'reluctant',
          ruleReason: 'Memory recall: no specific recorded concern beyond initial reluctance.',
          text: "I said that simply because I'm not feeling up to a shower this morning.",
        };
      }

      const lastTopic = memory.lastMargaretTopic;
      if (
        /why\s+did\s+you\s+say\s+(?:that|so)/i.test(rawInput) &&
        lastTopic === 'preferences' &&
        acceptedEntries.length > 0
      ) {
        const latestAcc = acceptedEntries[acceptedEntries.length - 1];
        const phrase =
          SHORT_ALTERNATIVE_NAMES[latestAcc.option] ?? latestAcc.label;
        return {
          kind,
          topic: 'preferences',
          ruleReason:
            'Memory recall: explained why Margaret welcomed the last accepted alternative.',
          text: `Because ${phrase} felt much gentler on me than stepping into a cold shower when ${joinNaturalList(reasonPhrases)}.`,
        };
      }

      return {
        kind,
        topic: lastTopic ?? 'cold_room',
        ruleReason: 'Memory recall: explained earlier concern/refusal reason from memory.',
        text: `I said that because of ${joinNaturalList(reasonPhrases)}.`,
      };
    }

    case 'discussed_topics': {
      const parts: string[] = [];
      const topicLabels = (memory.discussedTopics ?? [])
        .map((t) => TOPIC_LABELS[t])
        .filter((label): label is string => Boolean(label));
      if (topicLabels.length > 0) {
        parts.push(joinNaturalList(topicLabels.slice(-4)));
      }
      if (altEntries.length > 0) {
        const altSummary = altEntries
          .map((e) => {
            const name = SHORT_ALTERNATIVE_NAMES[e.option] ?? e.label;
            return e.status === 'accepted'
              ? `${name} (which sounded better to me)`
              : e.status === 'rejected'
                ? `${name} (which I declined)`
                : `${name} (which you offered)`;
          });
        parts.push(`your suggestion of ${joinNaturalList(altSummary)}`);
      }
      if (memory.refusals.length > 0) {
        parts.push('my decision not to take a full shower right now');
      }
      if (parts.length === 0) {
        return {
          kind,
          topic: 'other',
          ruleReason: 'Memory recall: minimal prior conversation.',
          text: "We've only just started talking, dear, so we haven't covered much yet beyond how I'm feeling this morning.",
        };
      }
      return {
        kind,
        topic: memory.lastMargaretTopic ?? 'preferences',
        ruleReason: 'Memory recall: summarised actual discussed topics and alternatives.',
        text: `So far we've talked about ${joinNaturalList(parts)}.`,
      };
    }

    case 'last_student_statement': {
      const priorStudents = transcript.filter(
        (t) =>
          t.role === 'student' &&
          t.text.trim().toLowerCase() !== rawInput.trim().toLowerCase(),
      );
      const last = priorStudents[priorStudents.length - 1];
      if (!last) {
        return {
          kind,
          topic: 'other',
          ruleReason: 'Memory recall: no earlier student statement found.',
          text: "You haven't said anything else before this question, dear.",
        };
      }
      return {
        kind,
        topic: memory.lastMargaretTopic ?? 'other',
        ruleReason: `Memory recall: quoted previous student turn (Turn ${last.index}).`,
        text: `Just before this, you said: "${last.text.trim()}".`,
      };
    }
  }
}

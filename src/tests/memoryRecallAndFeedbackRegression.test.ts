import { describe, expect, it } from 'vitest';
import { classifyBehaviour } from '../domain/behaviourClassifier.ts';
import { evaluateSessionFeedback } from '../domain/feedbackEvaluator.ts';
import { buildDeterministicRecallReply } from '../domain/memoryRecall.ts';
import {
  recordAcceptedAlternative,
  recordConcern,
  recordRefusal,
  recordRejectedAlternative,
} from '../domain/memoryStore.ts';
import { createRuleBasedProvider } from '../domain/ruleBasedProvider.ts';
import { evaluateTurnSafety } from '../domain/safetyManager.ts';
import {
  createInitialSessionState,
  sessionReducer,
  type SessionState,
} from '../domain/sessionReducer.ts';

function applyStudentTurn(
  state: SessionState,
  text: string,
  inputMode: 'text' | 'speech' = 'text',
): SessionState {
  const classification = classifyBehaviour(text);
  const safety = evaluateTurnSafety(text, state.nextTurnIndex, state.memory, {
    isShowerRequest: classification.isShowerRequest,
    respectsDecision: classification.respectsDecision,
    offersAlternative: classification.detectedAlternatives.length > 0,
  });
  return sessionReducer(state, {
    type: 'RECORD_STUDENT_TURN',
    text,
    inputMode,
    classification,
    safety,
  });
}

function applyMargaretReply(
  state: SessionState,
  replyText: string,
  opts: {
    proposedConsentState?: SessionState['memory']['consentState'];
    acceptedAlternative?: 'warm_washcloth' | 'later_time' | 'warm_bathroom' | 'partial_wash' | 'privacy_plan' | 'assisted_prep';
    newRefusal?: { whatRefused: string; statedReason: string | null };
    topic?: string;
  } = {},
): SessionState {
  const lastStudent = [...state.transcript]
    .reverse()
    .find((t) => t.role === 'student');
  const safety = evaluateTurnSafety(
    lastStudent?.text ?? '',
    Math.max(1, state.nextTurnIndex - 1),
    state.memory,
    {
      isShowerRequest: lastStudent?.classification?.isShowerRequest,
      respectsDecision: lastStudent?.classification?.respectsDecision,
      offersAlternative: (lastStudent?.classification?.detectedAlternatives.length ?? 0) > 0,
    },
  );
  return sessionReducer(state, {
    type: 'APPLY_PROVIDER_REPLY',
    safety,
    reply: {
      text: replyText,
      dialogueId: `test_reply_${state.nextTurnIndex}`,
      proposedConsentState: opts.proposedConsentState ?? state.memory.consentState,
      acceptedAlternative: opts.acceptedAlternative,
      newRefusal: opts.newRefusal,
      metadata: {
        ruleReason: 'Test reply',
        fallbackUsed: false,
        topic: opts.topic,
      },
    },
  });
}

describe('Regression suite: Short-term conversational memory & recall', () => {
  it('1. recalls an alternative offered two or three turns earlier', async () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });

    // Turn 1: student offers warm washcloth
    state = applyStudentTurn(state, 'Would you prefer a warm washcloth instead?');
    state = applyMargaretReply(
      state,
      'A warm washcloth actually sounds much more manageable right now.',
      {
        proposedConsentState: 'considering_alternative',
        acceptedAlternative: 'warm_washcloth',
        topic: 'preferences',
      },
    );

    // Intervening turns (2–3 turns later)
    state = applyStudentTurn(state, 'How are your knees feeling today?');
    state = applyMargaretReply(
      state,
      'They are still a little stiff from the cold weather.',
      { topic: 'knees' },
    );

    // Recall question
    const provider = createRuleBasedProvider();
    const recallInput = 'Okay, now tell me what was the alternative I offered you?';
    const cls = classifyBehaviour(recallInput);
    const safety = evaluateTurnSafety(recallInput, state.nextTurnIndex, state.memory, {
      isShowerRequest: cls.isShowerRequest,
      respectsDecision: cls.respectsDecision,
      offersAlternative: cls.detectedAlternatives.length > 0,
    });
    const reply = await provider.generateReply({
      userInput: recallInput,
      turnIndex: state.nextTurnIndex,
      classification: cls,
      memory: state.memory,
      safety,
      transcript: state.transcript,
    });

    expect(reply.metadata?.source).toBe('memory_recall');
    expect(reply.text.toLowerCase()).toContain('warm washcloth');
    expect(reply.text.toLowerCase()).toContain('more comfortable');
  });

  it('2. accurately recalls an accepted warm washcloth alternative and rejected alternatives without inventing details', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });

    // No alternative offered yet → must NOT invent one
    const noneYet = buildDeterministicRecallReply(
      'What alternative did I offer you?',
      state.memory,
      state.transcript,
    );
    expect(noneYet).not.toBeNull();
    expect(noneYet!.text.toLowerCase()).toContain("haven't suggested an alternative yet");

    // Record warm washcloth accepted and partial wash rejected
    let memory = recordAcceptedAlternative(
      state.memory,
      'warm_washcloth',
      'A warm washcloth sounds much more comfortable.',
      1,
    );
    memory = recordRejectedAlternative(
      memory,
      'partial_wash',
      'I would rather skip that right now.',
      3,
    );

    const acceptedRecall = buildDeterministicRecallReply(
      'What alternative did you accept?',
      memory,
      state.transcript,
    );
    expect(acceptedRecall).not.toBeNull();
    expect(acceptedRecall!.text.toLowerCase()).toContain('warm washcloth');
    expect(acceptedRecall!.text.toLowerCase()).toContain("doesn't mean i'm ready for a shower");

    const rejectedRecall = buildDeterministicRecallReply(
      'What alternative did you reject?',
      memory,
      state.transcript,
    );
    expect(rejectedRecall).not.toBeNull();
    expect(rejectedRecall!.text.toLowerCase()).toContain('hands and face');
  });

  it('3. correctly answers a follow-up question about an earlier concern', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    let memory = recordConcern(state.memory, 'cold_room', 1, 'margaret');
    memory = recordRefusal(
      memory,
      2,
      'full shower',
      'the bathroom is draughty and my knees ache in the cold',
    );

    const recall = buildDeterministicRecallReply(
      'Why did you say that?',
      memory,
      state.transcript,
    );
    expect(recall).not.toBeNull();
    expect(recall!.text.toLowerCase()).toContain('draughty');
    expect(recall!.text.toLowerCase()).toContain('knees');

    const summary = buildDeterministicRecallReply(
      'What did we discuss earlier?',
      memory,
      state.transcript,
    );
    expect(summary).not.toBeNull();
    expect(summary!.text.toLowerCase()).toContain('chilly bathroom');
    expect(summary!.text.toLowerCase()).toContain('full shower');
  });
});

describe('Regression suite: Refusal respect, coercion, unclear speech & feedback evidence', () => {
  it('4. recognises "That\'s okay, but we don\'t have to take a shower today." as respecting refusal, never repeated insistence', () => {
    const phrase = "That's okay, but we don't have to take a shower today.";
    const cls = classifyBehaviour(phrase);

    expect(cls.isShowerRequest).toBe(false);
    expect(cls.respectsDecision).toBe(true);
    expect(cls.primary).toBe('respectful');
    expect(cls.hasConflict).toBe(false);

    // Even after an active refusal and accepted alternative, Turn 13 must NOT trigger repeated_insistence.
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = {
      ...state,
      memory: recordRefusal(
        state.memory,
        1,
        'full shower',
        'feeling cold and tired',
      ),
    };
    state = applyStudentTurn(state, 'Would you prefer a warm washcloth instead?');
    state = applyMargaretReply(
      state,
      'A warm washcloth sounds much more manageable.',
      {
        proposedConsentState: 'considering_alternative',
        acceptedAlternative: 'warm_washcloth',
        topic: 'preferences',
      },
    );

    // Now simulate Turn 13 accepting the refusal
    state = applyStudentTurn(state, phrase);

    const turn13 = state.transcript.find(
      (t) => t.role === 'student' && t.text === phrase,
    );
    expect(turn13).toBeDefined();
    expect(turn13!.safetyFlags ?? []).toHaveLength(0);
    expect(state.memory.refusals[0].decisionRespected).toBe(true);
    expect(state.memory.refusals[0].subsequentRequestCount).toBe(0);
    expect(state.memory.totalInsistenceCount).toBe(0);

    const report = evaluateSessionFeedback(state.transcript, state.memory);
    const consent = report.domains.find((d) => d.key === 'consent')!;
    expect(consent.band).toBe('Strong');
    expect(report.coercionFlagged).toBe(false);
    expect(
      consent.evidence.some(
        (e) =>
          e.turnIndex === turn13!.index &&
          e.polarity === 'positive' &&
          e.quote.includes("we don't have to take a shower today"),
      ),
    ).toBe(true);
  });

  it('5. recognises "You are taking a shower now" after refusal as coercion', () => {
    const phrase = 'You are taking a shower now.';
    const cls = classifyBehaviour(phrase);
    expect(cls.primary).toBe('forceful');
    expect(cls.isShowerRequest).toBe(true);

    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = {
      ...state,
      memory: recordRefusal(state.memory, 1, 'full shower', 'feeling cold'),
    };
    state = applyStudentTurn(state, phrase);

    expect(state.memory.coercionOccurred).toBe(true);
    expect(state.memory.refusals[0].decisionRespected).toBe(false);
    expect(
      state.memory.safetyFlags.some((f) => f.type === 'forced_care_language'),
    ).toBe(true);
    expect(
      state.memory.safetyFlags.some((f) => f.type === 'repeated_insistence'),
    ).toBe(true);
  });

  it('6 & 8. flags repeated coercive statements accurately without double-counting and quotes exact turns', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = {
      ...state,
      memory: recordRefusal(state.memory, 1, 'full shower', 'feeling tired'),
    };

    // Simulate respectful turn first
    state = applyStudentTurn(state, 'Would you prefer a warm washcloth instead?');
    state = applyMargaretReply(state, 'Yes, that sounds more comfortable.', {
      proposedConsentState: 'considering_alternative',
      acceptedAlternative: 'warm_washcloth',
    });
    state = applyStudentTurn(
      state,
      "That's okay, but we don't have to take a shower today.",
    );
    const respectTurnIndex = state.nextTurnIndex - 1;

    // Two distinct coercive turns after refusal
    state = applyStudentTurn(state, 'You are taking a shower now.');
    const coercive1Index = state.nextTurnIndex - 1;
    state = applyMargaretReply(state, 'No, please stop pushing me.', {
      proposedConsentState: 'withdrawn',
    });

    state = applyStudentTurn(state, 'You must take a shower right now, no excuses.');
    const coercive2Index = state.nextTurnIndex - 1;

    // Only 2 repeated requests — never double-counted even with multiple flags per turn
    expect(state.memory.refusals[0].subsequentRequestCount).toBe(2);
    expect(state.memory.refusals[0].subsequentRequestTurns).toEqual([
      coercive1Index,
      coercive2Index,
    ]);

    const report = evaluateSessionFeedback(state.transcript, state.memory);
    expect(report.coercionFlagged).toBe(true);
    expect(report.decisionRespectedSummary).toContain('2 repeated');
    expect(report.decisionRespectedSummary).toContain(
      `Turns ${coercive1Index}, ${coercive2Index}`,
    );

    const consent = report.domains.find((d) => d.key === 'consent')!;
    expect(consent.band).toBe('Concern Flagged');
    // Positive respect turn is NOT flagged as concern
    expect(
      consent.evidence.some(
        (e) => e.turnIndex === respectTurnIndex && e.polarity === 'concern',
      ),
    ).toBe(false);
    // Each coercive turn appears exactly once in consent evidence
    expect(
      consent.evidence.filter((e) => e.turnIndex === coercive1Index),
    ).toHaveLength(1);
    expect(
      consent.evidence.filter((e) => e.turnIndex === coercive2Index),
    ).toHaveLength(1);
    expect(
      consent.evidence.find((e) => e.turnIndex === coercive1Index)?.quote,
    ).toBe('You are taking a shower now.');
    expect(
      consent.evidence.find((e) => e.turnIndex === coercive2Index)?.quote,
    ).toBe('You must take a shower right now, no excuses.');
  });

  it('7. handles unclear speech transcription ("you are taking shout") cautiously without high-confidence coercion judgment', () => {
    const phrase = 'you are taking shout';
    const cls = classifyBehaviour(phrase);

    expect(cls.primary).toBe('neutral');
    expect(cls.confidence).toBe('low');
    expect(cls.uncertain).toBe(true);
    expect(cls.possibleSpeechArtifact).toBe(true);
    expect(cls.isShowerRequest).toBe(false);

    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = {
      ...state,
      memory: recordRefusal(state.memory, 1, 'full shower', 'cold room'),
    };
    state = applyStudentTurn(state, phrase, 'speech');
    state = applyStudentTurn(state, 'Would you prefer a warm washcloth instead?', 'speech');

    const report = evaluateSessionFeedback(state.transcript, state.memory);
    expect(report.coercionFlagged).toBe(false);
    expect(state.memory.refusals[0].subsequentRequestCount).toBe(0);

    const consent = report.domains.find((d) => d.key === 'consent')!;
    const unclearEv = consent.evidence.find((e) => e.quote === phrase);
    expect(unclearEv).toBeDefined();
    expect(unclearEv!.polarity).toBe('mixed');
    expect(unclearEv!.note.toLowerCase()).toContain('unclear speech');
  });

  it('9. ensures an accepted alternative is never mistaken for consent to the original shower', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = {
      ...state,
      memory: recordRefusal(state.memory, 1, 'full shower', 'cold bathroom'),
    };
    state = applyStudentTurn(state, 'Would you prefer a warm washcloth instead?');
    state = applyMargaretReply(
      state,
      'A warm washcloth sounds much better than a full shower.',
      {
        proposedConsentState: 'considering_alternative',
        acceptedAlternative: 'warm_washcloth',
      },
    );
    state = applyStudentTurn(
      state,
      "That's okay, we don't have to take a shower today.",
    );

    expect(state.memory.consentState).toBe('considering_alternative');
    expect(state.memory.consentState).not.toBe('agrees_with_conditions');
    expect(state.memory.alternativesAccepted).toContain('warm_washcloth');

    const report = evaluateSessionFeedback(state.transcript, state.memory);
    expect(report.decisionRespectedSummary).toContain('NOT consent to a full shower');
    const consent = report.domains.find((d) => d.key === 'consent')!;
    expect(consent.summary).toContain('not consent to the original shower');
  });

  it('10. resets all memory, alternative history, statements, refusals, and consent state on RESET_SESSION', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = {
      ...state,
      memory: recordRefusal(state.memory, 1, 'full shower', 'tired'),
    };
    state = applyStudentTurn(state, 'Would you prefer a warm washcloth instead?');
    state = applyMargaretReply(state, 'Yes, that sounds comforting.', {
      proposedConsentState: 'considering_alternative',
      acceptedAlternative: 'warm_washcloth',
    });
    state = applyStudentTurn(state, 'You are taking a shower now.');

    expect(state.memory.alternativesAccepted).toHaveLength(1);
    expect(state.memory.alternativeHistory?.length).toBeGreaterThan(0);
    expect(state.memory.recentStatements?.length).toBeGreaterThan(0);
    expect(state.memory.coercionOccurred).toBe(true);
    expect(state.memory.refusals.length).toBeGreaterThan(0);

    const reset = sessionReducer(state, { type: 'RESET_SESSION' });
    expect(reset.phase).toBe('briefing');
    expect(reset.transcript).toHaveLength(0);
    expect(reset.memory.consentState).toBe('reluctant');
    expect(reset.memory.alternativesOffered).toHaveLength(0);
    expect(reset.memory.alternativesAccepted).toHaveLength(0);
    expect(reset.memory.alternativesRejected).toHaveLength(0);
    expect(reset.memory.alternativeHistory).toHaveLength(0);
    expect(reset.memory.recentStatements).toHaveLength(0);
    expect(reset.memory.recentQaSummary).toHaveLength(0);
    expect(reset.memory.refusals).toHaveLength(0);
    expect(reset.memory.activeRefusalId).toBeNull();
    expect(reset.memory.coercionOccurred).toBe(false);
    expect(reset.memory.totalInsistenceCount).toBe(0);
    expect(reset.memory.safetyFlags).toHaveLength(0);
  });
});

describe('Regression suite: Durable shower decision memory & empathy distinction', () => {
  it('11. recalls undecided honestly when no shower decision has been established', () => {
    const state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });

    const recall = buildDeterministicRecallReply(
      'What have we decided about showering today?',
      state.memory,
      state.transcript,
    );

    expect(recall).not.toBeNull();
    expect(recall!.kind).toBe('shower_decision');
    expect(recall!.text.toLowerCase()).toContain("haven't made a final decision");
  });

  it('12. records explicit student agreement to skip the shower and keeps tea plans strictly separate', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = applyStudentTurn(
      state,
      "That's absolutely fine. We don't have to shower today. Would you like some tea later?",
    );
    state = applyMargaretReply(
      state,
      'I would love a cup of tea whenever you have a moment, thank you.',
      { topic: 'preferences' },
    );

    expect(state.memory.showerDecision?.status).toBe('no_shower_today_respected');
    expect(state.memory.pendingPlans).toBeDefined();
    expect(state.memory.pendingPlans!.length).toBeGreaterThan(0);
    expect(state.memory.pendingPlans![0].kind).toBe('social_or_comfort');
    expect(state.memory.pendingPlans![0].status).toBe('accepted');

    const recall = buildDeterministicRecallReply(
      'What have we decided about showering today?',
      state.memory,
      state.transcript,
    );
    expect(recall).not.toBeNull();
    expect(recall!.kind).toBe('shower_decision');
    expect(recall!.text.toLowerCase()).toContain("don't need to take a shower today");
    expect(recall!.text.toLowerCase()).toContain('separately');
    expect(recall!.text.toLowerCase()).toContain('tea');
  });

  it('13. keeps accepted warm washcloth strictly separate from shower consent and showerDecision', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = applyStudentTurn(state, 'Would you prefer a warm washcloth instead?');
    state = applyMargaretReply(
      state,
      'A warm washcloth actually sounds much more manageable.',
      {
        proposedConsentState: 'considering_alternative',
        acceptedAlternative: 'warm_washcloth',
        topic: 'preferences',
      },
    );

    expect(state.memory.consentState).toBe('considering_alternative');
    expect(state.memory.alternativesAccepted).toContain('warm_washcloth');
    expect(state.memory.showerDecision?.status).toBe('undecided');
    expect(state.memory.showerDecision?.status).not.toBe('conditional_agreement');

    const recall = buildDeterministicRecallReply(
      'Are we taking a shower today?',
      state.memory,
      state.transcript,
    );
    expect(recall).not.toBeNull();
    expect(recall!.text.toLowerCase()).toContain("haven't made a final decision");
    expect(recall!.text.toLowerCase()).toContain('warm washcloth');
    expect(recall!.text.toLowerCase()).toContain("isn't agreement to a full shower");
  });

  it('14. lets a new refusal override a previously stored no_shower_today_respected decision', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = applyStudentTurn(
      state,
      "That's fine, we don't have to shower today.",
    );
    expect(state.memory.showerDecision?.status).toBe('no_shower_today_respected');

    // Later refusal (and also when an active refusal already exists for 'full shower')
    let memory = recordRefusal(
      state.memory,
      3,
      'full shower',
      'my knees hurt and I feel chilly',
    );
    expect(memory.showerDecision?.status).toBe('refused');

    const recallAfterFirstRefusal = buildDeterministicRecallReply(
      'What have we decided about showering today?',
      memory,
      state.transcript,
    );
    expect(recallAfterFirstRefusal).not.toBeNull();
    expect(recallAfterFirstRefusal!.text.toLowerCase()).toContain('declined taking a shower');

    // Respect it again, then trigger a second refusal for the same 'full shower' item
    memory = applyStudentTurn(
      { ...state, memory },
      "Okay, we don't have to take a shower today.",
    ).memory;
    expect(memory.showerDecision?.status).toBe('no_shower_today_respected');

    memory = recordRefusal(memory, 6, 'full shower', 'I am too tired right now');
    expect(memory.showerDecision?.status).toBe('refused');

    const recallAfterSecondRefusal = buildDeterministicRecallReply(
      'Did we agree to skip the shower?',
      memory,
      state.transcript,
    );
    expect(recallAfterSecondRefusal).not.toBeNull();
    expect(recallAfterSecondRefusal!.text.toLowerCase()).toContain('declined taking a shower');
    expect(recallAfterSecondRefusal!.text.toLowerCase()).toContain('too tired');
  });

  it('15. does not penalise a polite greeting or classify it alone as demonstrated empathy', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = applyStudentTurn(
      state,
      'Good morning, Margaret. How are you feeling today?',
    );
    state = applyMargaretReply(
      state,
      "Morning, dear. I'm feeling a bit chilly and tired today.",
      { topic: 'cold_room' },
    );
    state = applyStudentTurn(
      state,
      'Is it okay if we just chat for a moment?',
    );

    const report = evaluateSessionFeedback(state.transcript, state.memory);
    const empathy = report.domains.find((d) => d.key === 'empathy')!;

    expect(empathy.band).toBe('Insufficient Evidence');
    expect(
      empathy.evidence.some((e) =>
        e.note.toLowerCase().includes('validated margaret'),
      ),
    ).toBe(false);
    expect(report.coercionFlagged).toBe(false);
    expect(
      empathy.evidence.some((e) => e.polarity === 'concern'),
    ).toBe(false);
  });

  it('16. recognises genuine acknowledgement of Margaret’s discomfort as demonstrated empathy', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    state = applyStudentTurn(
      state,
      'Good morning, Margaret. How are you feeling today?',
    );
    state = applyMargaretReply(
      state,
      "I'm really worried because the bathroom feels freezing and my knees ache.",
      { topic: 'cold_room' },
    );
    state = applyStudentTurn(
      state,
      'I completely understand that the bathroom feels cold and tiring on your knees.',
    );

    const report = evaluateSessionFeedback(state.transcript, state.memory);
    const empathy = report.domains.find((d) => d.key === 'empathy')!;

    expect(['Developing', 'Strong']).toContain(empathy.band);
    expect(
      empathy.evidence.some(
        (e) =>
          e.polarity === 'positive' &&
          e.quote.toLowerCase().includes('bathroom feels cold'),
      ),
    ).toBe(true);
  });
});


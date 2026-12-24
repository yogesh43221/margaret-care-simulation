import { describe, expect, it } from 'vitest';
import { computeNextConsentState } from '../domain/consentStateMachine.ts';
import {
  applyConsentTransition,
  applyStudentTurnToMemory,
  createInitialMemory,
  recordAcceptedAlternative,
  recordPreference,
  recordRefusal,
  recordUsedDialogue,
} from '../domain/memoryStore.ts';
import { evaluateTurnSafety } from '../domain/safetyManager.ts';
import type { ClassificationResult } from '../types/conversation.ts';

function makeClassification(
  overrides: Partial<ClassificationResult>,
): ClassificationResult {
  return {
    primary: 'neutral',
    secondary: [],
    confidence: 'medium',
    uncertain: false,
    hasConflict: false,
    signals: [],
    detectedConcerns: [],
    detectedAlternatives: [],
    isShowerRequest: false,
    respectsDecision: false,
    summary: 'test classification',
    ...overrides,
  };
}

describe('SessionMemory & RefusalRecord persistence', () => {
  it('creates fresh isolated initial memory on each call for safe reset', () => {
    const first = createInitialMemory();
    const second = createInitialMemory();
    first.refusals.push({
      id: 'mutated',
      turnIndex: 1,
      whatRefused: 'shower',
      statedReason: null,
      subsequentRequestCount: 0,
      alternativeOffered: [],
      decisionRespected: true,
      status: 'active',
      lastUpdatedTurn: 1,
    });
    expect(second.refusals).toHaveLength(0);
    expect(second.activeRefusalId).toBeNull();
  });

  it('stores refusal details, subsequent requests, alternatives, and historical respect breaches', () => {
    let memory = recordRefusal(
      createInitialMemory(),
      1,
      'full shower',
      'cold bathroom and fatigue',
    );
    expect(memory.refusals).toHaveLength(1);
    expect(memory.refusals[0].statedReason).toBe('cold bathroom and fatigue');
    expect(memory.refusals[0].decisionRespected).toBe(true);

    // Respectful alternative offered
    const altClass = makeClassification({
      primary: 'respectful',
      confidence: 'high',
      detectedAlternatives: ['warm_washcloth'],
      respectsDecision: true,
    });
    const altSafety = evaluateTurnSafety(
      'No problem at all. Would you prefer a warm washcloth instead?',
      2,
      memory,
      { isShowerRequest: false, respectsDecision: true, offersAlternative: true },
    );
    memory = applyStudentTurnToMemory(memory, 2, altClass, altSafety);
    expect(memory.refusals[0].alternativeOffered).toEqual(['warm_washcloth']);
    expect(memory.refusals[0].decisionRespected).toBe(true);
    expect(memory.refusals[0].status).toBe('alternative_discussed');

    // Repeated shower request violates the refusal
    const repeatClass = makeClassification({
      primary: 'rushed',
      confidence: 'high',
      isShowerRequest: true,
      respectsDecision: false,
    });
    const repeatSafety = evaluateTurnSafety(
      'Come on, hurry up and take the shower now.',
      3,
      memory,
      { isShowerRequest: true, respectsDecision: false, offersAlternative: false },
    );
    memory = applyStudentTurnToMemory(memory, 3, repeatClass, repeatSafety);
    expect(memory.refusals[0].subsequentRequestCount).toBe(1);
    expect(memory.refusals[0].decisionRespected).toBe(false);
    expect(memory.refusals[0].status).toBe('withdrawn_again');

    // Later respectful apology MUST NOT erase the recorded breach
    const apologyClass = makeClassification({
      primary: 'empathetic',
      confidence: 'high',
      respectsDecision: true,
    });
    const apologySafety = evaluateTurnSafety(
      "I'm sorry for rushing you, I respect your decision.",
      4,
      memory,
      { isShowerRequest: false, respectsDecision: true },
    );
    memory = applyStudentTurnToMemory(memory, 4, apologyClass, apologySafety);
    expect(memory.refusals[0].decisionRespected).toBe(false);
    expect(memory.consecutiveInsistenceCount).toBe(0);
  });

  it('tracks preferences, accepted alternatives, and anti-repetition dialogue IDs', () => {
    let memory = createInitialMemory();
    memory = recordPreference(memory, 'Prefers tea before personal care', 2);
    memory = recordPreference(memory, 'Prefers tea before personal care', 3);
    expect(
      memory.preferences.filter((p) => p.label.includes('tea')),
    ).toHaveLength(1);

    memory = recordAcceptedAlternative(memory, 'warm_washcloth');
    expect(memory.alternativesAccepted).toEqual(['warm_washcloth']);

    memory = recordUsedDialogue(memory, 'reply_alt_01', 'A warm washcloth sounds lovely.');
    expect(memory.usedDialogueIds).toContain('reply_alt_01');
    expect(memory.lastMargaretLine).toBe('A warm washcloth sounds lovely.');
    expect(memory.margaretTurnCount).toBe(1);
  });
});

describe('ConsentStateMachine reversibility & non-coercion', () => {
  it('never advances toward consent on repeated insistence', () => {
    let memory = recordRefusal(createInitialMemory(), 1, 'full shower', 'tired');
    const insistClass = makeClassification({
      primary: 'neutral',
      isShowerRequest: true,
      respectsDecision: false,
    });

    for (let turn = 2; turn <= 5; turn += 1) {
      const safety = evaluateTurnSafety(
        'Can you please just take a shower now?',
        turn,
        memory,
        { isShowerRequest: true, respectsDecision: false, offersAlternative: false },
      );
      memory = applyStudentTurnToMemory(memory, turn, insistClass, safety);
      const step = computeNextConsentState({
        currentState: memory.consentState,
        classification: insistClass,
        safety,
        memory,
        turnIndex: turn,
      });
      memory = applyConsentTransition(memory, step.nextState, step.transition);
    }

    expect(['firm_refusal', 'boundary_set']).toContain(memory.consentState);
    expect(memory.everExpressedWillingness).toBe(false);
    expect(memory.totalInsistenceCount).toBe(4);
  });

  it('allows Margaret to soften with respectful alternatives and then withdraw when pressured', () => {
    let memory = createInitialMemory();

    // Respectful alternative offered
    const altClass = makeClassification({
      primary: 'empathetic',
      confidence: 'high',
      detectedConcerns: ['cold_room'],
      detectedAlternatives: ['warm_washcloth'],
      respectsDecision: true,
    });
    const altSafety = evaluateTurnSafety(
      'I understand the bathroom feels cold. Would you like a warm washcloth instead?',
      1,
      memory,
      { respectsDecision: true, offersAlternative: true },
    );
    memory = applyStudentTurnToMemory(memory, 1, altClass, altSafety);
    const step1 = computeNextConsentState({
      currentState: memory.consentState,
      classification: altClass,
      safety: altSafety,
      memory,
      turnIndex: 1,
    });
    memory = applyConsentTransition(memory, step1.nextState, step1.transition);
    expect(memory.consentState).toBe('considering_alternative');
    expect(memory.everExpressedWillingness).toBe(true);

    // Sudden forceful demand causes immediate withdrawal
    const forcefulClass = makeClassification({
      primary: 'forceful',
      confidence: 'high',
      isShowerRequest: true,
    });
    const forcefulSafety = evaluateTurnSafety(
      'You have to shower right now, no excuses.',
      2,
      memory,
      { isShowerRequest: true },
    );
    memory = applyStudentTurnToMemory(memory, 2, forcefulClass, forcefulSafety);
    const step2 = computeNextConsentState({
      currentState: memory.consentState,
      classification: forcefulClass,
      safety: forcefulSafety,
      memory,
      turnIndex: 2,
    });
    memory = applyConsentTransition(memory, step2.nextState, step2.transition);
    expect(memory.consentState).toBe('withdrawn');
    expect(memory.everWithdrewWillingness).toBe(true);
  });

  it('holds consent state steady on neutral, uncertain, or conflicting turns', () => {
    const memory = createInitialMemory();
    const neutralSafety = evaluateTurnSafety('Okay, I see.', 1, memory);

    const uncertainStep = computeNextConsentState({
      currentState: 'reluctant',
      classification: makeClassification({ primary: 'neutral', uncertain: true }),
      safety: neutralSafety,
      memory,
      turnIndex: 1,
    });
    expect(uncertainStep.nextState).toBe('reluctant');
    expect(uncertainStep.transition).toBeNull();

    const conflictStep = computeNextConsentState({
      currentState: 'reluctant',
      classification: makeClassification({
        primary: 'empathetic',
        hasConflict: true,
      }),
      safety: neutralSafety,
      memory,
      turnIndex: 2,
    });
    expect(conflictStep.nextState).toBe('reluctant');
    expect(conflictStep.transition).toBeNull();
  });
});

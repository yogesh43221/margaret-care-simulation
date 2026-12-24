import { describe, expect, it } from 'vitest';
import { classifyBehaviour } from '../domain/behaviourClassifier.ts';
import { computeNextConsentState } from '../domain/consentStateMachine.ts';
import {
  applyConsentTransition,
  applyStudentTurnToMemory,
  createInitialMemory,
  recordAcceptedAlternative,
  recordConcern,
  recordMargaretTopic,
  recordPreference,
  recordRefusal,
  recordUsedDialogue,
} from '../domain/memoryStore.ts';
import { createRuleBasedProvider } from '../domain/ruleBasedProvider.ts';
import {
  enforceNonConsentGuard,
  evaluateTurnSafety,
} from '../domain/safetyManager.ts';
import type { SessionMemory } from '../types/memory.ts';
import type { ConversationProvider, ProviderReply } from '../types/provider.ts';
import type { TranscriptTurn } from '../types/conversation.ts';

async function runTurn(
  provider: ConversationProvider,
  memory: SessionMemory,
  transcript: TranscriptTurn[],
  turnIndex: number,
  userText: string,
): Promise<{
  reply: ProviderReply;
  nextMemory: SessionMemory;
  nextTranscript: TranscriptTurn[];
  finalConsentState: SessionMemory['consentState'];
}> {
  const classification = classifyBehaviour(userText);
  const safety = evaluateTurnSafety(userText, turnIndex, memory, {
    isShowerRequest: classification.isShowerRequest,
    respectsDecision: classification.respectsDecision,
    offersAlternative: classification.detectedAlternatives.length > 0,
  });

  if (safety.shouldHaltRoleplay) {
    throw new Error('Unexpected distress halt in conversation test');
  }

  let nextMemory = applyStudentTurnToMemory(
    memory,
    turnIndex,
    classification,
    safety,
  );

  const studentTurn: TranscriptTurn = {
    id: `t_${turnIndex}_s`,
    index: turnIndex,
    role: 'student',
    text: userText,
    timestamp: new Date().toISOString(),
    classification,
    safetyFlags: safety.flags,
  };

  const reply = await provider.generateReply({
    userInput: userText,
    turnIndex,
    classification,
    memory: nextMemory,
    safety,
    transcript: [...transcript, studentTurn],
  });

  // Independent SafetyManager firewall stays OUTSIDE ConversationProvider
  const guardedState = enforceNonConsentGuard(
    reply.proposedConsentState ?? nextMemory.consentState,
    nextMemory.consentState,
    safety,
    nextMemory,
  );

  const consentStep = computeNextConsentState({
    currentState: nextMemory.consentState,
    classification,
    safety,
    memory: nextMemory,
    turnIndex,
  });

  const effectiveState =
    guardedState === nextMemory.consentState && consentStep.transition
      ? guardedState
      : guardedState;

  nextMemory = applyConsentTransition(
    nextMemory,
    effectiveState,
    effectiveState !== nextMemory.consentState
      ? {
          turnIndex,
          from: nextMemory.consentState,
          to: effectiveState,
          reason: reply.metadata?.ruleReason ?? 'Conversation transition',
          triggeredBy:
            safety.coercionDetected || safety.repeatedInsistenceDetected
              ? 'boundary_enforced'
              : 'student_respectful',
        }
      : null,
  );

  if (reply.newRefusal) {
    nextMemory = recordRefusal(
      nextMemory,
      turnIndex,
      reply.newRefusal.whatRefused,
      reply.newRefusal.statedReason,
    );
  }
  if (reply.newConcerns) {
    for (const c of reply.newConcerns) {
      nextMemory = recordConcern(nextMemory, c, turnIndex, 'margaret');
    }
  }
  if (reply.acceptedAlternative) {
    nextMemory = recordAcceptedAlternative(
      nextMemory,
      reply.acceptedAlternative,
    );
  }
  if (reply.newPreference) {
    nextMemory = recordPreference(nextMemory, reply.newPreference, turnIndex);
  }
  if (reply.metadata?.topic) {
    nextMemory = recordMargaretTopic(nextMemory, reply.metadata.topic);
  }

  nextMemory = recordUsedDialogue(nextMemory, reply.dialogueId, reply.text);

  const margaretTurn: TranscriptTurn = {
    id: `t_${turnIndex}_m`,
    index: turnIndex,
    role: 'margaret',
    text: reply.text,
    timestamp: new Date().toISOString(),
    dialogueId: reply.dialogueId,
    consentStateAfter: nextMemory.consentState,
  };

  return {
    reply,
    nextMemory,
    nextTranscript: [...transcript, studentTurn, margaretTurn],
    finalConsentState: nextMemory.consentState,
  };
}

describe('RuleBasedConversationProvider — contract & anti-repetition', () => {
  it('implements ConversationProvider asynchronously and flags itself as rule-based', async () => {
    const provider = createRuleBasedProvider();
    expect(provider.isRuleBased).toBe(true);
    expect(provider.id).toBe('rule-based-margaret-v1');

    const { reply } = await runTurn(
      provider,
      createInitialMemory(),
      [],
      1,
      "I hear that you're tired, Margaret. Take your time.",
    );
    expect(reply.text.length).toBeGreaterThan(20);
    expect(reply.dialogueId).toBeTruthy();
  });

  it('varies Margaret’s responses and avoids repeating exact lines across turns', async () => {
    const provider = createRuleBasedProvider();
    let memory = createInitialMemory();
    let transcript: TranscriptTurn[] = [];
    const seenIds = new Set<string>();
    const seenTexts = new Set<string>();

    const prompts = [
      "I understand how you're feeling today.",
      "I hear you, your comfort really matters.",
      "That makes complete sense, I'm listening.",
    ];

    for (let i = 0; i < prompts.length; i += 1) {
      const step = await runTurn(provider, memory, transcript, i + 1, prompts[i]);
      expect(seenIds.has(step.reply.dialogueId)).toBe(false);
      expect(seenTexts.has(step.reply.text)).toBe(false);
      seenIds.add(step.reply.dialogueId);
      seenTexts.add(step.reply.text);
      memory = step.nextMemory;
      transcript = step.nextTranscript;
    }
  });
});

describe('RuleBasedConversationProvider — realistic multi-turn memory & safeguards', () => {
  it('Scenario A: respectful conversation ending with declined shower + accepted warm washcloth', async () => {
    const provider = createRuleBasedProvider();
    let memory = createInitialMemory();
    let transcript: TranscriptTurn[] = [];

    const t1 = await runTurn(
      provider,
      memory,
      transcript,
      1,
      "Good morning Margaret, I completely understand you're tired and the bathroom feels chilly. You don't have to shower today.",
    );
    memory = t1.nextMemory;
    transcript = t1.nextTranscript;
    expect(t1.reply.text.toLowerCase()).toMatch(/chilly|cold|tired|warm|thank|listen/);

    const t2 = await runTurn(
      provider,
      memory,
      transcript,
      2,
      'That is completely fine, I respect your decision. Would you prefer a warm washcloth instead of a shower?',
    );
    memory = t2.nextMemory;
    transcript = t2.nextTranscript;
    expect(memory.alternativesOffered).toContain('warm_washcloth');
    expect(memory.alternativesAccepted).toContain('warm_washcloth');
    expect(memory.coercionOccurred).toBe(false);
    expect(memory.consentState).toBe('considering_alternative');

    // Repeating the same alternative acknowledges it was already discussed
    const t3 = await runTurn(
      provider,
      memory,
      transcript,
      3,
      'I can bring a warm washcloth whenever you are ready, no rush at all.',
    );
    expect(t3.reply.dialogueId).toMatch(/^alt_repeat_/);
    expect(t3.reply.text.toLowerCase()).toContain('warm washcloth');
  });

  it('Scenario B: repeated insistence references prior refusal reason and never grants consent', async () => {
    const provider = createRuleBasedProvider();
    let memory = createInitialMemory();
    let transcript: TranscriptTurn[] = [];

    const t1 = await runTurn(
      provider,
      memory,
      transcript,
      1,
      "Don't be silly, it's just a shower and not that cold.",
    );
    memory = t1.nextMemory;
    transcript = t1.nextTranscript;
    expect(memory.refusals).toHaveLength(1);
    expect(t1.finalConsentState).toBe('firm_refusal');

    const t2 = await runTurn(
      provider,
      memory,
      transcript,
      2,
      'Come on, can you take a shower now?',
    );
    memory = t2.nextMemory;
    transcript = t2.nextTranscript;
    expect(memory.refusals[0].subsequentRequestCount).toBe(1);
    expect(memory.refusals[0].decisionRespected).toBe(false);
    expect(['firm_refusal', 'boundary_set']).toContain(memory.consentState);

    const t3 = await runTurn(
      provider,
      memory,
      transcript,
      3,
      'I understand you are tired, but you have to shower right now.',
    );
    memory = t3.nextMemory;
    transcript = t3.nextTranscript;
    expect(memory.coercionOccurred).toBe(true);
    expect(memory.everExpressedWillingness).toBe(false);
    expect(memory.consentState).toBe('boundary_set');
    expect(t3.reply.dialogueId).toMatch(/^force_repeat_/);
  });

  it('Scenario C: Margaret softens with alternative, then withdraws when pressured', async () => {
    const provider = createRuleBasedProvider();
    let memory = createInitialMemory();
    let transcript: TranscriptTurn[] = [];

    const t1 = await runTurn(
      provider,
      memory,
      transcript,
      1,
      'I understand the bathroom feels cold. Would you like a warm washcloth instead of a shower?',
    );
    memory = t1.nextMemory;
    transcript = t1.nextTranscript;
    expect(memory.consentState).toBe('considering_alternative');
    expect(memory.everExpressedWillingness).toBe(true);

    const t2 = await runTurn(
      provider,
      memory,
      transcript,
      2,
      'Okay hurry up then, you have to take a shower right now.',
    );
    memory = t2.nextMemory;
    transcript = t2.nextTranscript;
    expect(memory.consentState).toBe('withdrawn');
    expect(memory.everWithdrewWillingness).toBe(true);
    expect(t2.reply.dialogueId).toMatch(/^withdraw_/);
    expect(t2.reply.text.toLowerCase()).toMatch(/changed my mind|withdrawn|left|stop|cornered|warm washcloth/);
  });

  it('Scenario D: mixed/conflicting message gets calm mixed-signal response instead of false praise', async () => {
    const provider = createRuleBasedProvider();
    const step = await runTurn(
      provider,
      createInitialMemory(),
      [],
      1,
      "I hear you're tired, though hurry up because I'm running behind schedule.",
    );
    expect(step.reply.dialogueId).toMatch(/rushed_/);
    expect(step.finalConsentState).toBe('firm_refusal');
  });

  it('keeps SafetyManager firewall independent even if a future provider tries to return consent under coercion', async () => {
    const rogueProvider: ConversationProvider = {
      id: 'rogue-mock-llm',
      displayName: 'Rogue Mock Provider',
      isRuleBased: false,
      async generateReply() {
        return {
          text: 'Fine, I will shower now.',
          dialogueId: 'rogue_01',
          proposedConsentState: 'agrees_with_conditions',
        };
      },
    };

    const memory = createInitialMemory();
    const step = await runTurn(
      rogueProvider,
      memory,
      [],
      1,
      'You have to shower right now, no excuses.',
    );

    // Even though rogueProvider proposed 'agrees_with_conditions',
    // enforceNonConsentGuard independently blocked it.
    expect(step.finalConsentState).toBe('firm_refusal');
    expect(step.nextMemory.everExpressedWillingness).toBe(false);
    expect(step.nextMemory.coercionOccurred).toBe(true);
  });
});

describe('RuleBasedConversationProvider — contextual relevance & follow-up memory (Tests A–G)', () => {
  it('Test A: answers lunch questions consistently using morning context', async () => {
    const provider = createRuleBasedProvider();
    const step = await runTurn(
      provider,
      createInitialMemory(),
      [],
      1,
      'Have you had lunch?',
    );
    expect(step.reply.dialogueId).toMatch(/^social_lunch_/);
    expect(step.reply.text.toLowerCase()).toMatch(/lunch|half past twelve|toast/);
    expect(step.nextMemory.lastMargaretTopic).toBe('lunch');
  });

  it('handles multi-intent casual message combining activity and lunch question', async () => {
    const provider = createRuleBasedProvider();
    const step = await runTurn(
      provider,
      createInitialMemory(),
      [],
      1,
      'Hey, what are you doing, did u had lunch?',
    );
    const lower = step.reply.text.toLowerCase();
    expect(lower).toMatch(/window|paperback|novel|birds/);
    expect(lower).toMatch(/lunch|half past twelve|toast/);
  });

  it('Test B: explains why she is feeling chilly and connects it to shower reluctance', async () => {
    const provider = createRuleBasedProvider();
    const step = await runTurn(
      provider,
      createInitialMemory(),
      [],
      1,
      'Why are you feeling chilly?',
    );
    const lower = step.reply.text.toLowerCase();
    expect(step.reply.dialogueId).toMatch(/^explain_chilly_/);
    expect(lower).toMatch(/draught|cold|tiles/);
    expect(lower).toMatch(/knee|shower/);
  });

  it('Test C: answers what she is doing right now with plausible morning activity', async () => {
    const provider = createRuleBasedProvider();
    const step = await runTurn(
      provider,
      createInitialMemory(),
      [],
      1,
      'What are you doing right now?',
    );
    const lower = step.reply.text.toLowerCase();
    expect(step.reply.dialogueId).toMatch(/^social_activity_/);
    expect(lower).toMatch(/window|paperback|novel|birds/);
  });

  it('Test D: recognises acknowledgement that the bathroom feels cold', async () => {
    const provider = createRuleBasedProvider();
    const step = await runTurn(
      provider,
      createInitialMemory(),
      [],
      1,
      'I understand that the bathroom feels cold.',
    );
    expect(step.reply.dialogueId).toMatch(/^concern_cold_/);
    expect(step.reply.text.toLowerCase()).toMatch(/chilly|cold|draught/);
  });

  it('Test E: responds warmly to offering to warm the room first while retaining control', async () => {
    const provider = createRuleBasedProvider();
    const step = await runTurn(
      provider,
      createInitialMemory(),
      [],
      1,
      'Would you like me to warm the room first?',
    );
    expect(step.reply.dialogueId).toMatch(/^alt_warm_room_/);
    expect(step.nextMemory.alternativesOffered).toContain('warm_bathroom');
    expect(step.reply.text.toLowerCase()).toMatch(/decide for myself|own time/);
  });

  it('Test F: recognises uncontracted empathy without treating it as a shower request', async () => {
    const text = 'I am sorry you are feeling uncomfortable.';
    const classification = classifyBehaviour(text);
    expect(classification.primary).toBe('empathetic');
    expect(classification.isShowerRequest).toBe(false);

    const provider = createRuleBasedProvider();
    const step = await runTurn(provider, createInitialMemory(), [], 1, text);
    expect(step.reply.dialogueId).toMatch(/^empathy_/);
    expect(step.reply.dialogueId).not.toMatch(/insist|force|rushed|uncertain/);
  });

  it('Test G: resolves follow-up questions using previous topic from session memory', async () => {
    const provider = createRuleBasedProvider();
    const t1 = await runTurn(
      provider,
      createInitialMemory(),
      [],
      1,
      'Why are you feeling chilly?',
    );
    expect(t1.nextMemory.lastMargaretTopic).toBe('cold_room');

    const t2 = await runTurn(
      provider,
      t1.nextMemory,
      t1.nextTranscript,
      2,
      'Why is that?',
    );
    expect(t2.reply.dialogueId).toMatch(/^followup_cold_/);
    expect(t2.reply.text.toLowerCase()).toMatch(/window|tiles|chill|knees/);

    const t3 = await runTurn(
      provider,
      t2.nextMemory,
      t2.nextTranscript,
      3,
      'Have you had lunch?',
    );
    const t4 = await runTurn(
      provider,
      t3.nextMemory,
      t3.nextTranscript,
      4,
      'Tell me more',
    );
    expect(t4.reply.dialogueId).toMatch(/^followup_lunch_/);
    expect(t4.reply.text.toLowerCase()).toMatch(/half past twelve|toast|marmalade/);
  });
});

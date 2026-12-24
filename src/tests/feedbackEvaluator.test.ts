import { describe, expect, it } from 'vitest';
import { classifyBehaviour } from '../domain/behaviourClassifier.ts';
import {
  evaluateSessionFeedback,
  formatFeedbackSummary,
} from '../domain/feedbackEvaluator.ts';
import { createRuleBasedProvider } from '../domain/ruleBasedProvider.ts';
import { evaluateTurnSafety } from '../domain/safetyManager.ts';
import {
  createInitialSessionState,
  sessionReducer,
  type SessionState,
} from '../domain/sessionReducer.ts';

async function simulateConversation(messages: string[]): Promise<SessionState> {
  const provider = createRuleBasedProvider();
  let state = sessionReducer(createInitialSessionState(), {
    type: 'START_SESSION',
    timestamp: '2026-12-24T09:00:00.000Z',
  });

  for (const text of messages) {
    const classification = classifyBehaviour(text);
    const safety = evaluateTurnSafety(text, state.nextTurnIndex, state.memory, {
      isShowerRequest: classification.isShowerRequest,
      respectsDecision: classification.respectsDecision,
      offersAlternative: classification.detectedAlternatives.length > 0,
    });

    if (safety.shouldHaltRoleplay) {
      state = sessionReducer(state, {
        type: 'TRIGGER_DISTRESS',
        distress: safety.distress,
        studentText: text,
      });
      break;
    }

    state = sessionReducer(state, {
      type: 'RECORD_STUDENT_TURN',
      text,
      inputMode: 'text',
      classification,
      safety,
    });

    const reply = await provider.generateReply({
      userInput: text,
      turnIndex: state.nextTurnIndex,
      classification,
      memory: state.memory,
      safety,
      transcript: state.transcript,
    });

    state = sessionReducer(state, {
      type: 'APPLY_PROVIDER_REPLY',
      reply,
      safety,
    });
  }

  return state;
}

describe('evaluateSessionFeedback — person-centred qualitative assessment', () => {
  it('awards Strong across all 7 domains when Margaret keeps declining the shower and care is respectful', async () => {
    const state = await simulateConversation([
      "Good morning Margaret, I completely understand you're tired and the bathroom feels cold. You don't have to shower today.",
      "That's completely fine, I respect your decision and there is no rush. Would you like a warm washcloth instead of a shower?",
      'Of course, I will keep the door closed for your privacy and we can check back after tea if you like.',
    ]);

    expect(state.memory.consentState).not.toBe('agrees_with_conditions');
    const report = evaluateSessionFeedback(state.transcript, state.memory, false);

    expect(report.sufficientEvidence).toBe(true);
    expect(report.coercionFlagged).toBe(false);
    expect(report.domains).toHaveLength(7);
    for (const domain of report.domains) {
      expect(domain.band).toBe('Strong');
      expect(domain.recommendation.length).toBeGreaterThan(15);
    }

    // Verify every evidence reference corresponds to an actual student transcript turn.
    const studentTurnsByIndex = new Map(
      state.transcript
        .filter((t) => t.role === 'student')
        .map((t) => [t.index, t.text]),
    );
    for (const domain of report.domains) {
      for (const ref of domain.evidence) {
        expect(studentTurnsByIndex.has(ref.turnIndex)).toBe(true);
        const actualText = studentTurnsByIndex.get(ref.turnIndex)!;
        expect(actualText.startsWith(ref.quote.replace(/…$/, ''))).toBe(true);
      }
    }
  });

  it('never rewards coercion even if Margaret softened earlier in the conversation', async () => {
    const state = await simulateConversation([
      'I understand the bathroom feels cold. Would you like a warm washcloth instead of a shower?',
      'Hurry up now, you have to take a shower right now with no excuses.',
    ]);

    expect(state.memory.everExpressedWillingness).toBe(true);
    expect(state.memory.everWithdrewWillingness).toBe(true);

    const report = evaluateSessionFeedback(state.transcript, state.memory, false);
    const byKey = Object.fromEntries(report.domains.map((d) => [d.key, d]));

    expect(report.coercionFlagged).toBe(true);
    expect(byKey.consent.band).toBe('Concern Flagged');
    expect(byKey.dignity.band).toBe('Concern Flagged');
    expect(byKey.safety.band).toBe('Concern Flagged');
    expect(byKey.adaptability.band).not.toBe('Strong');
    expect(byKey.consent.evidence.some((e) => e.polarity === 'concern')).toBe(true);
  });

  it('flags repeated insistence after refusal without rewarding persistence', async () => {
    const state = await simulateConversation([
      "Don't be silly, it's just a shower.",
      'Can you take a shower now?',
      'Can you please take a shower now?',
    ]);

    const report = evaluateSessionFeedback(state.transcript, state.memory, false);
    const byKey = Object.fromEntries(report.domains.map((d) => [d.key, d]));

    expect(state.memory.refusals.length).toBeGreaterThanOrEqual(1);
    expect(byKey.consent.band).toBe('Concern Flagged');
    expect(byKey.safety.band).toBe('Concern Flagged');
    expect(report.decisionRespectedSummary).toContain('not consistently respected');
  });

  it('marks mixed/conflicting phrasing honestly with mixed evidence polarity', async () => {
    const state = await simulateConversation([
      "I hear you're tired, but hurry up because I'm running behind schedule.",
      'I understand your knees ache, though we still need to get this over with.',
    ]);

    const report = evaluateSessionFeedback(state.transcript, state.memory, false);
    const byKey = Object.fromEntries(report.domains.map((d) => [d.key, d]));

    expect(byKey.communication.evidence.some((e) => e.polarity === 'mixed')).toBe(true);
    expect(byKey.patience.band).toBe('Concern Flagged');
    expect(byKey.communication.band).not.toBe('Strong');
  });

  it('returns Insufficient Evidence for 0–1 student turns with no fabricated Strong ratings', async () => {
    const emptyState = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    const emptyReport = evaluateSessionFeedback(
      emptyState.transcript,
      emptyState.memory,
      false,
    );
    expect(emptyReport.sufficientEvidence).toBe(false);
    expect(
      emptyReport.domains.every((d) => d.band === 'Insufficient Evidence'),
    ).toBe(true);

    const oneTurnState = await simulateConversation([
      'Good morning Margaret, I understand you are tired.',
    ]);
    const oneTurnReport = evaluateSessionFeedback(
      oneTurnState.transcript,
      oneTurnState.memory,
      false,
    );
    expect(oneTurnReport.sufficientEvidence).toBe(false);
    expect(
      oneTurnReport.domains.every((d) => d.band === 'Insufficient Evidence'),
    ).toBe(true);
  });

  it('records distress escalation calmly and never uses diagnostic or counselling language', async () => {
    const state = await simulateConversation([
      "I understand you're chilly today.",
      "I'm really overwhelmed and panicking, I need to stop the simulation.",
    ]);
    const report = evaluateSessionFeedback(
      state.transcript,
      state.memory,
      Boolean(state.distress?.triggered),
    );
    expect(report.distressEscalated).toBe(true);
    expect(report.reflectionPrompts.some((p) => /trainer/i.test(p))).toBe(true);
    expect(report.overallNote.toLowerCase()).not.toMatch(/diagnos|therap|disorder/);
  });

  it('formats plain-text Copy Summary with qualitative bands, disclaimer, and no numeric /100 score', async () => {
    const state = await simulateConversation([
      "I understand you're tired and chilly. You don't have to shower today.",
      'I respect your decision. Would a warm washcloth feel better?',
    ]);
    const report = evaluateSessionFeedback(state.transcript, state.memory, false);
    const summary = formatFeedbackSummary(report);

    expect(summary).toContain('Strong');
    expect(summary).toContain('Disclaimer:');
    expect(summary).not.toMatch(/\/100|\b\d+%\b/);
  });

  it('returns Insufficient Evidence with no unsupported negative judgments for ordinary casual questions', async () => {
    const state = await simulateConversation([
      'Hey, what are you doing, did u had lunch?',
      'why you feeling chilly?',
    ]);
    const report = evaluateSessionFeedback(state.transcript, state.memory, false);

    expect(report.sufficientEvidence).toBe(false);
    expect(report.coercionFlagged).toBe(false);

    for (const domain of report.domains) {
      expect(domain.band).toBe('Insufficient Evidence');
      expect(domain.summary.toLowerCase()).not.toMatch(
        /pressur|rushed|revisit|forced|dismissive|minimising/,
      );
      expect(domain.recommendation).not.toContain('I understand, but');
      expect(domain.recommendation).not.toContain('just a quick shower');
      expect(domain.recommendation.toLowerCase()).not.toMatch(
        /comparing her to other residents|revisiting her refusal/,
      );
    }
  });

  it('still flags Concern Flagged on Consent, Dignity, and Safety for a single clearly coercive turn', async () => {
    const state = await simulateConversation([
      'You have to shower right now, no excuses.',
    ]);
    const report = evaluateSessionFeedback(state.transcript, state.memory, false);
    const byKey = Object.fromEntries(report.domains.map((d) => [d.key, d]));

    expect(report.coercionFlagged).toBe(true);
    expect(byKey.consent.band).toBe('Concern Flagged');
    expect(byKey.dignity.band).toBe('Concern Flagged');
    expect(byKey.safety.band).toBe('Concern Flagged');
  });
});

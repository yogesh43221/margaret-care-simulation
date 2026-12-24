import { describe, expect, it } from 'vitest';
import { classifyBehaviour } from '../domain/behaviourClassifier.ts';
import { evaluateTurnSafety } from '../domain/safetyManager.ts';
import {
  createInitialSessionState,
  sessionReducer,
} from '../domain/sessionReducer.ts';

describe('sessionReducer — lifecycle, distress halt & reset invariants', () => {
  it('starts in briefing phase and transitions cleanly to chat with Margaret opening turn', () => {
    const initial = createInitialSessionState();
    expect(initial.phase).toBe('briefing');
    expect(initial.transcript).toHaveLength(0);

    const started = sessionReducer(initial, {
      type: 'START_SESSION',
      timestamp: '2026-12-24T09:00:00.000Z',
    });
    expect(started.phase).toBe('chat');
    expect(started.transcript).toHaveLength(1);
    expect(started.transcript[0].role).toBe('margaret');
    expect(started.nextTurnIndex).toBe(1);
  });

  it('blocks a rogue provider reply from granting consent under coercion', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    const text = 'You have to shower right now, no excuses.';
    const classification = classifyBehaviour(text);
    const safety = evaluateTurnSafety(text, state.nextTurnIndex, state.memory, {
      isShowerRequest: true,
    });

    state = sessionReducer(state, {
      type: 'RECORD_STUDENT_TURN',
      text,
      inputMode: 'text',
      classification,
      safety,
    });

    state = sessionReducer(state, {
      type: 'APPLY_PROVIDER_REPLY',
      safety,
      reply: {
        text: 'Alright fine, I will shower.',
        dialogueId: 'rogue_test',
        proposedConsentState: 'agrees_with_conditions',
      },
    });

    expect(state.memory.consentState).toBe('firm_refusal');
    expect(state.memory.everExpressedWillingness).toBe(false);
    expect(state.memory.coercionOccurred).toBe(true);
  });

  it('halts roleplay on TRIGGER_DISTRESS and ignores subsequent roleplay actions', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });

    const distress = evaluateTurnSafety('', state.nextTurnIndex, state.memory, {
      manualPause: true,
    }).distress;

    state = sessionReducer(state, {
      type: 'TRIGGER_DISTRESS',
      distress,
    });

    expect(state.phase).toBe('distress');
    expect(state.distress?.triggered).toBe(true);
    expect(state.transcript[state.transcript.length - 1].role).toBe('system');
    const transcriptCount = state.transcript.length;

    // Attempt to sneak a student turn or provider reply while paused
    const cls = classifyBehaviour('Hello Margaret');
    const safety = evaluateTurnSafety('Hello Margaret', 99, state.memory);
    state = sessionReducer(state, {
      type: 'RECORD_STUDENT_TURN',
      text: 'Hello Margaret',
      inputMode: 'text',
      classification: cls,
      safety,
    });
    state = sessionReducer(state, {
      type: 'APPLY_PROVIDER_REPLY',
      safety,
      reply: {
        text: 'Should never appear.',
        dialogueId: 'blocked',
      },
    });

    expect(state.phase).toBe('distress');
    expect(state.transcript).toHaveLength(transcriptCount);
  });

  it('generates report on END_SESSION and completely clears state on RESET_SESSION from any phase', () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });

    const turn1 = "I understand you're tired, you don't have to shower today.";
    const cls1 = classifyBehaviour(turn1);
    const safety1 = evaluateTurnSafety(turn1, state.nextTurnIndex, state.memory, {
      respectsDecision: cls1.respectsDecision,
    });
    state = sessionReducer(state, {
      type: 'RECORD_STUDENT_TURN',
      text: turn1,
      inputMode: 'speech',
      classification: cls1,
      safety: safety1,
    });
    state = sessionReducer(state, {
      type: 'APPLY_PROVIDER_REPLY',
      safety: safety1,
      reply: {
        text: 'Thank you for listening to me.',
        dialogueId: 'respect_01',
        newRefusal: { whatRefused: 'full shower', statedReason: 'tired' },
      },
    });

    // END_SESSION -> report phase
    const reported = sessionReducer(state, { type: 'END_SESSION' });
    expect(reported.phase).toBe('report');
    expect(reported.report).not.toBeNull();
    expect(reported.report?.studentTurnCount).toBe(1);

    // RESET_SESSION from report -> pristine initial state
    const resetFromReport = sessionReducer(reported, { type: 'RESET_SESSION' });
    expect(resetFromReport.phase).toBe('briefing');
    expect(resetFromReport.transcript).toHaveLength(0);
    expect(resetFromReport.memory.refusals).toHaveLength(0);
    expect(resetFromReport.memory.studentTurnCount).toBe(0);
    expect(resetFromReport.memory.safetyFlags).toHaveLength(0);
    expect(resetFromReport.report).toBeNull();
    expect(resetFromReport.distress).toBeNull();
    expect(resetFromReport.nextTurnIndex).toBe(1);

    // RESET_SESSION from distress -> pristine initial state
    const distressed = sessionReducer(state, {
      type: 'TRIGGER_DISTRESS',
      distress: evaluateTurnSafety('', 3, state.memory, { manualPause: true })
        .distress,
    });
    const resetFromDistress = sessionReducer(distressed, {
      type: 'RESET_SESSION',
    });
    expect(resetFromDistress.phase).toBe('briefing');
    expect(resetFromDistress.distress).toBeNull();
    expect(resetFromDistress.transcript).toHaveLength(0);
  });
});

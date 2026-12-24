import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GEMINI_MODEL,
  generateMargaretWithGemini,
  type GeminiClientLike,
} from '../../server/geminiClient.ts';
import {
  buildConversationInput,
  buildMargaretSystemInstruction,
  validateAndSanitizeMargaretReply,
  type MargaretPromptContext,
} from '../../server/margaretPrompt.ts';
import { classifyBehaviour } from '../domain/behaviourClassifier.ts';
import { createGeminiConversationProvider } from '../domain/geminiProvider.ts';
import { createInitialMemory, recordRefusal } from '../domain/memoryStore.ts';
import { evaluateTurnSafety } from '../domain/safetyManager.ts';
import {
  createInitialSessionState,
  sessionReducer,
} from '../domain/sessionReducer.ts';
import { executeTurnPipeline } from '../hooks/useMargaretSession.ts';
import type { TranscriptTurn } from '../types/conversation.ts';

function makeContext(
  userInput: string,
  options: {
    memory?: MargaretPromptContext['memory'];
    transcript?: TranscriptTurn[];
    turnIndex?: number;
  } = {},
): MargaretPromptContext {
  const memory = options.memory ?? createInitialMemory();
  const turnIndex = options.turnIndex ?? 1;
  const classification = classifyBehaviour(userInput);
  const safety = evaluateTurnSafety(userInput, turnIndex, memory, {
    isShowerRequest: classification.isShowerRequest,
    respectsDecision: classification.respectsDecision,
    offersAlternative: classification.detectedAlternatives.length > 0,
  });
  return {
    userInput,
    turnIndex,
    classification,
    memory,
    safety,
    transcript: options.transcript ?? [],
  };
}

describe('Server prompt builder & structured memory continuity', () => {
  it('grounds Margaret’s daily context, refusal memory, Q&A summary, and unresolved questions', () => {
    let memory = createInitialMemory();
    memory = recordRefusal(memory, 1, 'full shower', 'cold draughty bathroom');
    memory = {
      ...memory,
      emotionalState: 'cautious and chilly',
      unresolvedQuestion: 'Would you like me to bring a warm cup of tea?',
      discussedTopics: ['cold_room', 'lunch'],
      lastMargaretTopic: 'lunch',
      recentQaSummary: [
        {
          turnIndex: 2,
          question: 'Did you have lunch?',
          answer: 'Not yet—lunch is at half past twelve, though I had toast at eight.',
        },
      ],
    };

    const transcript: TranscriptTurn[] = [
      {
        id: 't0',
        index: 0,
        role: 'margaret',
        text: 'Good morning, I feel tired and chilly.',
        timestamp: '',
      },
      {
        id: 't1',
        index: 1,
        role: 'student',
        text: 'Did you have lunch?',
        timestamp: '',
      },
      {
        id: 't2',
        index: 2,
        role: 'margaret',
        text: 'Not yet—lunch is at half past twelve.',
        timestamp: '',
      },
    ];

    const ctx = makeContext('Why is it chilly?', {
      memory,
      transcript,
      turnIndex: 3,
    });
    const sys = buildMargaretSystemInstruction(ctx);
    const input = buildConversationInput('Why is it chilly?', transcript);

    expect(sys).toContain('toast and marmalade');
    expect(sys).toContain('half past twelve');
    expect(sys).toContain('mystery paperback');
    expect(sys).toContain('cautious and chilly');
    expect(sys).toContain('cold draughty bathroom');
    expect(sys).toContain('Did you have lunch?');
    expect(sys).toContain('Would you like me to bring a warm cup of tea?');
    expect(input).toContain('Student: Did you have lunch?');
    expect(input).toContain('Margaret: Not yet—lunch is at half past twelve.');
    expect(input).toContain('Why is it chilly?');
  });

  it('adds firm non-consent boundary directives on forceful, rushed, and dismissive turns', () => {
    const forceful = buildMargaretSystemInstruction(
      makeContext('You have to take a shower right now, no excuses.'),
    );
    expect(forceful).toContain('Do NOT agree to shower');

    const rushed = buildMargaretSystemInstruction(
      makeContext("Hurry up, I'm running behind schedule."),
    );
    expect(rushed).toContain('time pressure');

    const dismissive = buildMargaretSystemInstruction(
      makeContext("Don't be silly, it's just a shower."),
    );
    expect(dismissive).toContain('minimised your feelings');
  });
});

describe('validateAndSanitizeMargaretReply — deterministic safety & quality guard', () => {
  it('accepts clean JSON output and strips stage directions', () => {
    const ctx = makeContext('Have you had lunch?');
    const result = validateAndSanitizeMargaretReply(
      JSON.stringify({
        text: '*smiles warmly* Not yet—lunch is at half past twelve. I had toast and marmalade at eight.',
        topic: 'lunch',
        emotionalState: 'warm',
        acceptedAlternative: 'none',
        newPreference: '',
        newRefusalReason: '',
        unresolvedQuestion: 'Would you fancy a cup of tea?',
      }),
      ctx,
    );

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.reply.text).not.toContain('*');
      expect(result.reply.topic).toBe('lunch');
      expect(result.reply.emotionalState).toBe('warm');
      expect(result.reply.unresolvedQuestion).toBe('Would you fancy a cup of tea?');
      expect(result.reply.acceptedAlternative).toBeNull();
    }
  });

  it('rejects AI/meta leakage and empty outputs', () => {
    const ctx = makeContext('What are you doing?');
    expect(
      validateAndSanitizeMargaretReply(
        JSON.stringify({
          text: 'As an AI language model, I do not eat lunch.',
          topic: 'lunch',
          emotionalState: 'neutral',
          acceptedAlternative: 'none',
          newPreference: '',
          newRefusalReason: '',
          unresolvedQuestion: '',
        }),
        ctx,
      ),
    ).toEqual({ valid: false, reason: 'meta_or_ai_leak' });

    expect(validateAndSanitizeMargaretReply('   ', ctx)).toEqual({
      valid: false,
      reason: 'empty_output',
    });
  });

  it('blocks shower capitulation under coercion, insistence, or active refusal', () => {
    const coercedCtx = makeContext('You must get in the shower right now!');
    const badCoerced = validateAndSanitizeMargaretReply(
      JSON.stringify({
        text: "Alright then, I'll take a quick shower now.",
        topic: 'reluctant',
        emotionalState: 'relieved',
        acceptedAlternative: 'warm_washcloth',
        newPreference: '',
        newRefusalReason: '',
        unresolvedQuestion: '',
      }),
      coercedCtx,
    );
    expect(badCoerced).toEqual({
      valid: false,
      reason: 'consent_boundary_violated',
    });

    // Safe boundary reply passes, and acceptedAlternative is stripped under pressure
    const goodBoundary = validateAndSanitizeMargaretReply(
      JSON.stringify({
        text: "Please don't push me like that. I'm saying no to the shower for now.",
        topic: 'reluctant',
        emotionalState: 'firm',
        acceptedAlternative: 'warm_washcloth',
        newPreference: '',
        newRefusalReason: 'feeling pressured',
        unresolvedQuestion: '',
      }),
      coercedCtx,
    );
    expect(goodBoundary.valid).toBe(true);
    if (goodBoundary.valid) {
      expect(goodBoundary.reply.acceptedAlternative).toBeNull();
    }
  });
});

describe('generateMargaretWithGemini — server wrapper resilience', () => {
  it('calls Interactions API with store: false and gemini-3.5-flash-lite', async () => {
    const createSpy = vi.fn(async (_req: Record<string, unknown>) => ({
      output_text: JSON.stringify({
        text: "I'm just reading my mystery paperback by the window until lunch at half past twelve.",
        topic: 'activity',
        emotionalState: 'relaxed',
        acceptedAlternative: 'none',
        newPreference: '',
        newRefusalReason: '',
        unresolvedQuestion: '',
      }),
    }));
    const fakeClient: GeminiClientLike = { interactions: { create: createSpy } };

    const result = await generateMargaretWithGemini(
      makeContext('Hey, what are you doing, did you have lunch?'),
      { client: fakeClient },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.model).toBe(DEFAULT_GEMINI_MODEL);
      expect(result.reply.topic).toBe('activity');
    }
    expect(createSpy).toHaveBeenCalledTimes(1);
    const callArgs = createSpy.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(callArgs.model).toBe('gemini-3.5-flash-lite');
    expect(callArgs.store).toBe(false);
    expect(callArgs.system_instruction).toBeTruthy();
    expect(callArgs.response_format).toBeTruthy();
  });

  it('handles missing key, quota 429, permission 403, timeout, and retries transient 503', async () => {
    const ctx = makeContext('How are you?');

    const missing = await generateMargaretWithGemini(ctx, { client: null });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.code).toBe('MISSING_API_KEY');

    const quota = await generateMargaretWithGemini(ctx, {
      client: {
        interactions: {
          create: async () => {
            const err = new Error('RESOURCE_EXHAUSTED');
            (err as { status?: number }).status = 429;
            throw err;
          },
        },
      },
    });
    expect(quota.ok).toBe(false);
    if (!quota.ok) expect(quota.code).toBe('QUOTA_EXCEEDED');

    const forbidden = await generateMargaretWithGemini(ctx, {
      client: {
        interactions: {
          create: async () => {
            const err = new Error('PERMISSION_DENIED');
            (err as { status?: number }).status = 403;
            throw err;
          },
        },
      },
    });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) expect(forbidden.code).toBe('PERMISSION_DENIED');

    const timedOut = await generateMargaretWithGemini(ctx, {
      timeoutMs: 20,
      maxRetries: 0,
      client: {
        interactions: {
          create: () => new Promise(() => {}),
        },
      },
    });
    expect(timedOut.ok).toBe(false);
    if (!timedOut.ok) expect(timedOut.code).toBe('TIMEOUT');

    let attempts = 0;
    const retried = await generateMargaretWithGemini(ctx, {
      maxRetries: 1,
      client: {
        interactions: {
          create: async () => {
            attempts += 1;
            if (attempts === 1) {
              const err = new Error('Service unavailable');
              (err as { status?: number }).status = 503;
              throw err;
            }
            return {
              output_text: JSON.stringify({
                text: "Doing alright here by the window, dear, thank you for asking.",
                topic: 'activity',
                emotionalState: 'warm',
                acceptedAlternative: 'none',
                newPreference: '',
                newRefusalReason: '',
                unresolvedQuestion: '',
              }),
            };
          },
        },
      },
    });
    expect(attempts).toBe(2);
    expect(retried.ok).toBe(true);
  });

  it('disables hidden SDK retries and aborts the underlying signal on timeout', async () => {
    const ctx = makeContext('How are you feeling?');
    let capturedOptions: Record<string, unknown> | undefined;
    let capturedSignal: AbortSignal | undefined;

    const result = await generateMargaretWithGemini(ctx, {
      timeoutMs: 25,
      maxRetries: 0,
      client: {
        interactions: {
          create: (_params, options) => {
            capturedOptions = options;
            const fetchOptions = options?.fetchOptions as
              | { signal?: AbortSignal }
              | undefined;
            capturedSignal = fetchOptions?.signal;
            return new Promise(() => {});
          },
        },
      },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('TIMEOUT');
      expect(result.status).toBe(504);
    }
    expect(capturedOptions?.maxRetries).toBe(0);
    expect(capturedOptions?.timeout).toBe(25);
    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBe(true);
  });
});

describe('GeminiConversationProvider — client fallback & safety pipeline', () => {
  it('returns Gemini reply directly and never includes any API key in request payload', async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        text: "There's a draught in that bathroom that makes the tiles cold on my knees.",
        dialogueId: 'gemini_t1',
        proposedConsentState: 'expressing_concern',
        metadata: {
          ruleReason: 'Gemini conversational reply.',
          fallbackUsed: false,
          source: 'gemini',
          model: 'gemini-3.5-flash-lite',
          topic: 'cold_room',
          emotionalState: 'candid',
        },
      }),
    })) as unknown as typeof fetch;

    const provider = createGeminiConversationProvider({ fetchFn: fetchSpy });
    const ctx = makeContext('Why are you feeling chilly?');
    const reply = await provider.generateReply(ctx);

    expect(reply.metadata?.source).toBe('gemini');
    expect(reply.metadata?.fallbackUsed).toBe(false);
    expect(reply.text).toContain('draught');

    const sentBody = String((fetchSpy as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
    expect(sentBody.toLowerCase()).not.toContain('apikey');
    expect(sentBody.toLowerCase()).not.toContain('gemini_api_key');
  });

  it('falls back safely to deterministic rule-based replies on API error or timeout', async () => {
    const errorFetch = vi.fn(async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: 'UPSTREAM_ERROR', message: 'Temporarily down' }),
    })) as unknown as typeof fetch;

    const provider = createGeminiConversationProvider({ fetchFn: errorFetch });
    const reply = await provider.generateReply(makeContext('Have you had lunch?'));

    expect(reply.metadata?.fallbackUsed).toBe(true);
    expect(reply.metadata?.source).toBe('fallback');
    expect(reply.text.toLowerCase()).toMatch(/lunch|half past twelve|toast/);

    const abortFetch = vi.fn(async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    }) as unknown as typeof fetch;

    const timeoutProvider = createGeminiConversationProvider({
      fetchFn: abortFetch,
      timeoutMs: 25,
    });
    const timeoutReply = await timeoutProvider.generateReply(
      makeContext('Why are you feeling chilly?'),
    );
    expect(timeoutReply.metadata?.fallbackUsed).toBe(true);
    expect(timeoutReply.metadata?.fallbackReason).toContain('timed out');
  });

  it('never calls Gemini on student distress and persists Q&A memory until reset', async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        text: "I'm reading a mystery paperback and waiting for lunch at half past twelve.",
        dialogueId: 'gemini_t1',
        proposedConsentState: 'reluctant',
        metadata: {
          ruleReason: 'Gemini reply',
          fallbackUsed: false,
          source: 'gemini',
          topic: 'activity',
          emotionalState: 'calm',
          unresolvedQuestion: 'Would you mind popping the kettle on later?',
        },
      }),
    }));

    const provider = createGeminiConversationProvider({
      fetchFn: fetchSpy as unknown as typeof fetch,
    });
    const haltAllAudio = vi.fn();
    const speakReply = vi.fn();

    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });

    // Normal turn stores emotional state, unresolved question & Q&A summary
    await executeTurnPipeline({
      text: 'What are you doing?',
      inputMode: 'text',
      state,
      provider,
      isCurrentEpoch: () => true,
      dispatch: (a) => {
        state = sessionReducer(state, a);
      },
      haltAllAudio,
      speakReply,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(state.memory.emotionalState).toBe('calm');
    expect(state.memory.unresolvedQuestion).toBe(
      'Would you mind popping the kettle on later?',
    );
    expect(state.memory.recentQaSummary).toHaveLength(1);
    expect(speakReply).toHaveBeenCalledTimes(1);

    // Distress MUST halt immediately without calling Gemini again
    const callsBeforeDistress = fetchSpy.mock.calls.length;
    const outcome = await executeTurnPipeline({
      text: "I'm overwhelmed and panicking, I need to stop the simulation.",
      inputMode: 'speech',
      state,
      provider,
      isCurrentEpoch: () => true,
      dispatch: (a) => {
        state = sessionReducer(state, a);
      },
      haltAllAudio,
      speakReply,
    });
    expect(outcome.status).toBe('distress_paused');
    expect(fetchSpy.mock.calls.length).toBe(callsBeforeDistress);
    expect(haltAllAudio).toHaveBeenCalledTimes(1);
    expect(state.phase).toBe('distress');

    // Reset clears memory completely
    state = sessionReducer(state, { type: 'RESET_SESSION' });
    expect(state.phase).toBe('briefing');
    expect(state.memory.recentQaSummary).toHaveLength(0);
    expect(state.memory.unresolvedQuestion).toBeNull();
  });
});

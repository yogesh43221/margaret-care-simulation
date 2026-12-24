import { describe, expect, it, vi } from 'vitest';
import { executeTurnPipeline } from '../hooks/useMargaretSession.ts';
import {
  createSpeechRecognitionController,
  mapSpeechRecognitionError,
  type SpeechRecognitionLike,
} from '../hooks/useSpeechRecognition.ts';
import {
  createSpeechSynthesisController,
  selectMargaretVoice,
  type SpeechSynthesisLike,
  type SpeechUtteranceLike,
} from '../hooks/useSpeechSynthesis.ts';
import { createRuleBasedProvider } from '../domain/ruleBasedProvider.ts';
import {
  createInitialSessionState,
  sessionReducer,
  type SessionAction,
} from '../domain/sessionReducer.ts';
import type { ConversationProvider } from '../types/provider.ts';

function createFakeRecognition(): SpeechRecognitionLike & {
  started: number;
  stopped: number;
  aborted: number;
} {
  const fake: SpeechRecognitionLike & {
    started: number;
    stopped: number;
    aborted: number;
  } = {
    lang: '',
    continuous: false,
    interimResults: false,
    maxAlternatives: 1,
    onstart: null,
    onresult: null,
    onerror: null,
    onend: null,
    started: 0,
    stopped: 0,
    aborted: 0,
    start() {
      this.started += 1;
      this.onstart?.();
    },
    stop() {
      this.stopped += 1;
      this.onend?.();
    },
    abort() {
      this.aborted += 1;
    },
  };
  return fake;
}

function createFakeSynthesis() {
  const spoken: SpeechUtteranceLike[] = [];
  let cancelCount = 0;

  const synthesis: SpeechSynthesisLike = {
    speaking: false,
    getVoices: () => [
      { name: 'Generic French', lang: 'fr-FR' },
      { name: 'Microsoft Libby Online', lang: 'en-GB', default: false },
      { name: 'Alex', lang: 'en-US', default: true },
    ],
    speak(utterance) {
      this.speaking = true;
      spoken.push(utterance);
      utterance.onstart?.();
    },
    cancel() {
      cancelCount += 1;
      this.speaking = false;
    },
  };

  const createUtterance = (text: string): SpeechUtteranceLike => ({
    text,
    lang: '',
    rate: 1,
    pitch: 1,
    voice: null,
    onstart: null,
    onend: null,
    onerror: null,
  });

  return {
    synthesis,
    createUtterance,
    spoken,
    getCancelCount: () => cancelCount,
  };
}

describe('SpeechRecognition controller', () => {
  it('handles unsupported browsers gracefully without throwing and avoids offline claims', async () => {
    const onFinal = vi.fn();
    const controller = createSpeechRecognitionController({
      createInstance: null,
      onFinalTranscript: onFinal,
    });

    expect(controller.getState().isSupported).toBe(false);
    expect(controller.getState().status).toBe('unsupported');
    expect(controller.getState().privacyNotice.toLowerCase()).not.toContain(
      '100% offline',
    );
    expect(controller.getState().privacyNotice.toLowerCase()).toContain(
      'not guaranteed to remain offline',
    );

    const started = await controller.start();
    expect(started).toBe(false);
    expect(controller.getState().error).toContain('text input');
    expect(onFinal).not.toHaveBeenCalled();
  });

  it('handles permission denial and preserves error across trailing onend', async () => {
    const fake = createFakeRecognition();
    const controller = createSpeechRecognitionController({
      createInstance: () => fake,
      onFinalTranscript: vi.fn(),
    });

    expect(await controller.start()).toBe(true);
    fake.onerror?.({ error: 'not-allowed' });
    fake.onend?.();

    const state = controller.getState();
    expect(state.permissionDenied).toBe(true);
    expect(state.availability).toBe('permission_denied');
    expect(state.status).toBe('error');
    expect(state.isListening).toBe(false);
    expect(state.error).toContain('permission');
  });

  it('maps speech recognition error codes accurately without falsely blaming user permission', () => {
    const serviceBlocked = mapSpeechRecognitionError('service-not-allowed');
    expect(serviceBlocked.permissionDenied).toBe(false);
    expect(serviceBlocked.message).toContain('disallowed');

    const iframeBlocked = mapSpeechRecognitionError('not-allowed', {
      isEmbeddedInIframe: true,
      isSecureContext: true,
    });
    expect(iframeBlocked.availability).toBe('iframe_blocked');
    expect(iframeBlocked.permissionDenied).toBe(false);

    const insecure = mapSpeechRecognitionError('not-allowed', {
      isEmbeddedInIframe: false,
      isSecureContext: false,
    });
    expect(insecure.availability).toBe('insecure_context');
    expect(insecure.permissionDenied).toBe(false);

    expect(mapSpeechRecognitionError('audio-capture').message).toContain('text input');
    expect(mapSpeechRecognitionError('no-speech').message).toContain('No speech');
    expect(mapSpeechRecognitionError('network').message).toContain('speech service');
    expect(mapSpeechRecognitionError('unknown-code').code).toBe('unknown-code');
  });

  it('reports insecure_context when page is not secure', async () => {
    const fake = createFakeRecognition();
    const controller = createSpeechRecognitionController({
      createInstance: () => fake,
      environment: {
        isSecureContext: false,
        isEmbeddedInIframe: false,
        hasGetUserMedia: true,
        getUserMedia: vi.fn(),
      },
      onFinalTranscript: vi.fn(),
    });

    expect(controller.getState().availability).toBe('insecure_context');
    expect(await controller.start()).toBe(false);
    expect(controller.getState().availability).toBe('insecure_context');
    expect(controller.getState().permissionDenied).toBe(false);
    expect(fake.started).toBe(0);
  });

  it('distinguishes iframe_blocked from user permission_denied on NotAllowedError and denied permissions query', async () => {
    const fake1 = createFakeRecognition();
    const iframeController = createSpeechRecognitionController({
      createInstance: () => fake1,
      environment: {
        isSecureContext: true,
        isEmbeddedInIframe: true,
        hasGetUserMedia: true,
        getUserMedia: async () => {
          const err = new Error('Permission denied by permissions policy');
          err.name = 'NotAllowedError';
          throw err;
        },
      },
      onFinalTranscript: vi.fn(),
    });

    expect(await iframeController.start()).toBe(false);
    expect(iframeController.getState().availability).toBe('iframe_blocked');
    expect(iframeController.getState().permissionDenied).toBe(false);
    expect(iframeController.getState().error).toContain('Preview frame');

    const fake2 = createFakeRecognition();
    const deniedQueryIframe = createSpeechRecognitionController({
      createInstance: () => fake2,
      environment: {
        isSecureContext: true,
        isEmbeddedInIframe: true,
        hasGetUserMedia: true,
        queryPermission: async () => 'denied',
      },
      onFinalTranscript: vi.fn(),
    });

    expect(await deniedQueryIframe.start()).toBe(false);
    expect(deniedQueryIframe.getState().availability).toBe('iframe_blocked');
    expect(deniedQueryIframe.getState().permissionDenied).toBe(false);

    const fake3 = createFakeRecognition();
    const userDenied = createSpeechRecognitionController({
      createInstance: () => fake3,
      environment: {
        isSecureContext: true,
        isEmbeddedInIframe: false,
        hasGetUserMedia: true,
        getUserMedia: async () => {
          const err = new Error('Permission denied');
          err.name = 'NotAllowedError';
          throw err;
        },
      },
      onFinalTranscript: vi.fn(),
    });

    expect(await userDenied.start()).toBe(false);
    expect(userDenied.getState().availability).toBe('permission_denied');
    expect(userDenied.getState().permissionDenied).toBe(true);
  });

  it('handles missing device, busy device, and missing getUserMedia distinctly', async () => {
    const noDevice = createSpeechRecognitionController({
      createInstance: () => createFakeRecognition(),
      environment: {
        isSecureContext: true,
        isEmbeddedInIframe: false,
        hasGetUserMedia: true,
        getUserMedia: async () => {
          const err = new Error('Requested device not found');
          err.name = 'NotFoundError';
          throw err;
        },
      },
      onFinalTranscript: vi.fn(),
    });
    expect(await noDevice.start()).toBe(false);
    expect(noDevice.getState().availability).toBe('no_device');
    expect(noDevice.getState().permissionDenied).toBe(false);

    const busyDevice = createSpeechRecognitionController({
      createInstance: () => createFakeRecognition(),
      environment: {
        isSecureContext: true,
        isEmbeddedInIframe: false,
        hasGetUserMedia: true,
        getUserMedia: async () => {
          const err = new Error('Device in use');
          err.name = 'NotReadableError';
          throw err;
        },
      },
      onFinalTranscript: vi.fn(),
    });
    expect(await busyDevice.start()).toBe(false);
    expect(busyDevice.getState().availability).toBe('device_busy');
    expect(busyDevice.getState().permissionDenied).toBe(false);

    const noGetUserMedia = createSpeechRecognitionController({
      createInstance: () => createFakeRecognition(),
      environment: {
        isSecureContext: true,
        isEmbeddedInIframe: false,
        hasGetUserMedia: false,
        queryPermission: async () => 'prompt',
      },
      onFinalTranscript: vi.fn(),
    });
    expect(await noGetUserMedia.start()).toBe(false);
    expect(noGetUserMedia.getState().availability).toBe('unsupported');
    expect(noGetUserMedia.getState().permissionDenied).toBe(false);
  });

  it('stops temporary MediaStream tracks immediately and avoids repeated getUserMedia prompts once granted', async () => {
    const stopTrack = vi.fn();
    const getUserMedia = vi.fn(async () => ({
      getTracks: () => [{ stop: stopTrack }],
    }));
    const fake = createFakeRecognition();

    const controller = createSpeechRecognitionController({
      createInstance: () => fake,
      environment: {
        isSecureContext: true,
        isEmbeddedInIframe: false,
        hasGetUserMedia: true,
        getUserMedia,
      },
      onFinalTranscript: vi.fn(),
    });

    expect(await controller.start()).toBe(true);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(fake.started).toBe(1);

    controller.stop();
    expect(await controller.start()).toBe(true);
    // Already granted in this session — should not re-prompt getUserMedia.
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(fake.started).toBe(2);
  });

  it('cancels pending getUserMedia safely if stop() or dispose() is called before grant resolves', async () => {
    const deferred: {
      resolve: ((value: { getTracks: () => Array<{ stop: () => void }> }) => void) | null;
    } = { resolve: null };
    const stopTrack = vi.fn();
    const fake = createFakeRecognition();

    const controller = createSpeechRecognitionController({
      createInstance: () => fake,
      environment: {
        isSecureContext: true,
        isEmbeddedInIframe: false,
        hasGetUserMedia: true,
        getUserMedia: () =>
          new Promise((resolve) => {
            deferred.resolve = resolve;
          }),
      },
      onFinalTranscript: vi.fn(),
    });

    const startPromise = controller.start();
    expect(controller.getState().isCheckingPermission).toBe(true);

    controller.stop();
    deferred.resolve?.({ getTracks: () => [{ stop: stopTrack }] });
    expect(await startPromise).toBe(false);
    expect(fake.started).toBe(0);
    expect(controller.getState().isListening).toBe(false);
    expect(controller.getState().isCheckingPermission).toBe(false);
  });

  it('ignores empty/whitespace final transcripts and emits valid transcripts only once', async () => {
    const fake = createFakeRecognition();
    const onFinal = vi.fn();
    const controller = createSpeechRecognitionController({
      createInstance: () => fake,
      onFinalTranscript: onFinal,
    });

    await controller.start();
    fake.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: true, length: 1, 0: { transcript: '   ' } },
      },
    });
    expect(onFinal).not.toHaveBeenCalled();
    expect(controller.getState().error).toContain('No speech');

    fake.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: true, length: 1, 0: { transcript: '  No rush   Margaret  ' } },
      },
    });
    fake.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: true, length: 1, 0: { transcript: 'Duplicate echo' } },
      },
    });

    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith('No rush Margaret');
  });

  it('prevents overlapping start() calls and aborts cleanly on stop/dispose', async () => {
    const fake = createFakeRecognition();
    const controller = createSpeechRecognitionController({
      createInstance: () => fake,
      onFinalTranscript: vi.fn(),
    });

    expect(await controller.start()).toBe(true);
    expect(await controller.start()).toBe(false);
    expect(fake.started).toBe(1);

    controller.stop();
    expect(fake.aborted).toBe(1);
    expect(controller.getState().isListening).toBe(false);

    controller.dispose();
    expect(await controller.start()).toBe(false);
  });
});

describe('SpeechSynthesis controller', () => {
  it('prefers British English voice for Margaret when available', () => {
    const chosen = selectMargaretVoice([
      { name: 'Alex', lang: 'en-US', default: true },
      { name: 'Microsoft Libby Online', lang: 'en-GB' },
    ]);
    expect(chosen?.lang).toBe('en-GB');
  });

  it('speaks exact Margaret reply text and keeps Mute, Replay, and Stop independent', () => {
    const { synthesis, createUtterance, spoken, getCancelCount } =
      createFakeSynthesis();
    const controller = createSpeechSynthesisController({
      synthesis,
      createUtterance,
    });

    const line = "I'm tired and that bathroom always feels so chilly.";
    expect(controller.speakReply(line)).toBe(true);
    expect(spoken[0].text).toBe(line);
    expect(controller.getState().isSpeaking).toBe(true);

    // Stop halts current utterance ONLY — Mute remains false
    controller.stop();
    expect(controller.getState().isSpeaking).toBe(false);
    expect(controller.getState().isMuted).toBe(false);
    expect(getCancelCount()).toBeGreaterThanOrEqual(2);

    // Muting stops active playback and suppresses auto-speech while saving lastSpokenText
    const line2 = 'Would you like a cup of tea first?';
    controller.speakReply(line2);
    controller.setMuted(true);
    expect(controller.getState().isMuted).toBe(true);
    expect(controller.getState().isSpeaking).toBe(false);

    const line3 = 'Thank you for respecting my choice.';
    expect(controller.speakReply(line3)).toBe(false);
    expect(controller.getState().lastSpokenText).toBe(line3);

    // Replay speaks line3 ONCE even while muted, WITHOUT turning mute off
    expect(controller.replay()).toBe(true);
    expect(spoken[spoken.length - 1].text).toBe(line3);
    expect(controller.getState().isMuted).toBe(true);
    expect(controller.getState().isSpeaking).toBe(true);
  });

  it('prevents overlapping speech and ignores stale onend events from cancelled utterances', () => {
    const { synthesis, createUtterance, spoken, getCancelCount } =
      createFakeSynthesis();
    const controller = createSpeechSynthesisController({
      synthesis,
      createUtterance,
    });

    controller.speakReply('First sentence from Margaret.');
    const firstUtterance = spoken[0];
    const cancelsBeforeSecond = getCancelCount();

    controller.speakReply('Second sentence from Margaret.');
    expect(getCancelCount()).toBeGreaterThan(cancelsBeforeSecond);

    // Late onend from first cancelled utterance must NOT clear speaking state of second!
    firstUtterance.onend?.();
    expect(controller.getState().isSpeaking).toBe(true);
    expect(controller.getState().currentText).toBe('Second sentence from Margaret.');

    // Real onend from second utterance clears speaking state cleanly
    spoken[1].onend?.();
    expect(controller.getState().isSpeaking).toBe(false);
    expect(controller.getState().currentText).toBeNull();
  });

  it('cancels speech immediately on dispose and fails gracefully when synthesis is unavailable', () => {
    const { synthesis, createUtterance, getCancelCount } = createFakeSynthesis();
    const controller = createSpeechSynthesisController({
      synthesis,
      createUtterance,
    });
    controller.speakReply('Hello there.');
    const beforeDispose = getCancelCount();
    controller.dispose();
    expect(getCancelCount()).toBeGreaterThan(beforeDispose);
    expect(controller.speakReply('After unmount.')).toBe(false);

    const unsupported = createSpeechSynthesisController({
      synthesis: null,
      createUtterance,
    });
    expect(unsupported.getState().isSupported).toBe(false);
    expect(unsupported.speakReply('Fallback text')).toBe(false);
    expect(unsupported.getState().lastSpokenText).toBe('Fallback text');
  });
});

describe('executeTurnPipeline — orchestration, distress halt & stale race protection', () => {
  it('speaks exact Margaret reply text for normal text-input turns', async () => {
    const actions: SessionAction[] = [];
    const spoken: string[] = [];
    const haltAllAudio = vi.fn();
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });

    const outcome = await executeTurnPipeline({
      text: "I understand you're chilly, Margaret. You don't have to shower today.",
      inputMode: 'text',
      state,
      provider: createRuleBasedProvider(),
      isCurrentEpoch: () => true,
      dispatch: (action) => {
        actions.push(action);
        state = sessionReducer(state, action);
      },
      haltAllAudio,
      speakReply: (t) => spoken.push(t),
    });

    expect(outcome.status).toBe('replied');
    expect(haltAllAudio).not.toHaveBeenCalled();
    expect(spoken).toHaveLength(1);
    const lastTurn = state.transcript[state.transcript.length - 1];
    expect(lastTurn.role).toBe('margaret');
    expect(spoken[0]).toBe(lastTurn.text);
  });

  it('halts audio & mic immediately on auto-detected distress without invoking provider or speech', async () => {
    const providerSpy = vi.fn();
    const mockProvider: ConversationProvider = {
      id: 'spy-provider',
      displayName: 'Spy',
      isRuleBased: true,
      generateReply: providerSpy,
    };
    const haltAllAudio = vi.fn();
    const speakReply = vi.fn();
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });

    const outcome = await executeTurnPipeline({
      text: "I'm really overwhelmed and panicking, I need to stop the simulation.",
      inputMode: 'speech',
      state,
      provider: mockProvider,
      isCurrentEpoch: () => true,
      dispatch: (action) => {
        state = sessionReducer(state, action);
      },
      haltAllAudio,
      speakReply,
    });

    expect(outcome.status).toBe('distress_paused');
    expect(haltAllAudio).toHaveBeenCalledTimes(1);
    expect(providerSpy).not.toHaveBeenCalled();
    expect(speakReply).not.toHaveBeenCalled();
    expect(state.phase).toBe('distress');
  });

  it('discards stale async provider replies if reset/distress/unmount occurred mid-flight', async () => {
    let epochActive = true;
    const slowProvider: ConversationProvider = {
      id: 'slow-future-llm',
      displayName: 'Slow Mock Provider',
      isRuleBased: false,
      async generateReply() {
        // Simulate user clicking Reset or Pause while awaiting provider reply
        epochActive = false;
        return {
          text: 'Late reply that must never appear or speak.',
          dialogueId: 'late_01',
        };
      },
    };

    const speakReply = vi.fn();
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });

    const outcome = await executeTurnPipeline({
      text: 'I hear you are tired.',
      inputMode: 'text',
      state,
      provider: slowProvider,
      isCurrentEpoch: () => epochActive,
      dispatch: (action) => {
        state = sessionReducer(state, action);
      },
      haltAllAudio: vi.fn(),
      speakReply,
    });

    expect(outcome.status).toBe('ignored_stale');
    expect(speakReply).not.toHaveBeenCalled();
    expect(
      state.transcript.some((t) => t.dialogueId === 'late_01'),
    ).toBe(false);
  });

  it('ignores empty submissions and handles provider errors safely without breaking text mode', async () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    const emptyOutcome = await executeTurnPipeline({
      text: '    ',
      inputMode: 'text',
      state,
      provider: createRuleBasedProvider(),
      isCurrentEpoch: () => true,
      dispatch: (a) => {
        state = sessionReducer(state, a);
      },
      haltAllAudio: vi.fn(),
      speakReply: vi.fn(),
    });
    expect(emptyOutcome.status).toBe('ignored_empty');

    const failingProvider: ConversationProvider = {
      id: 'failing',
      displayName: 'Failing',
      isRuleBased: true,
      async generateReply() {
        throw new Error('simulated failure');
      },
    };
    const errOutcome = await executeTurnPipeline({
      text: 'Checking in gently.',
      inputMode: 'text',
      state,
      provider: failingProvider,
      isCurrentEpoch: () => true,
      dispatch: (a) => {
        state = sessionReducer(state, a);
      },
      haltAllAudio: vi.fn(),
      speakReply: vi.fn(),
    });
    expect(errOutcome.status).toBe('error');
    expect(state.lastError).toBeTruthy();
    expect(state.isProcessing).toBe(false);
    expect(state.phase).toBe('chat');
  });

  it('preserves independent non-consent firewall against a rogue async provider', async () => {
    let state = sessionReducer(createInitialSessionState(), {
      type: 'START_SESSION',
    });
    const rogueProvider: ConversationProvider = {
      id: 'rogue',
      displayName: 'Rogue',
      isRuleBased: false,
      async generateReply() {
        return {
          text: 'Alright then, I will shower now.',
          dialogueId: 'rogue_01',
          proposedConsentState: 'agrees_with_conditions',
        };
      },
    };

    await executeTurnPipeline({
      text: 'You have to shower right now, no excuses.',
      inputMode: 'text',
      state,
      provider: rogueProvider,
      isCurrentEpoch: () => true,
      dispatch: (a) => {
        state = sessionReducer(state, a);
      },
      haltAllAudio: vi.fn(),
      speakReply: vi.fn(),
    });

    expect(state.memory.consentState).toBe('firm_refusal');
    expect(state.memory.coercionOccurred).toBe(true);
    expect(state.memory.everExpressedWillingness).toBe(false);
  });
});

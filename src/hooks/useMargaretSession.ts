import { useCallback, useEffect, useReducer, useRef } from 'react';
import { MARGARET_PROFILE } from '../data/margaretProfile.ts';
import { classifyBehaviour } from '../domain/behaviourClassifier.ts';
import { createGeminiConversationProvider } from '../domain/geminiProvider.ts';
import { evaluateTurnSafety } from '../domain/safetyManager.ts';
import {
  createInitialSessionState,
  sessionReducer,
  type SessionAction,
  type SessionState,
} from '../domain/sessionReducer.ts';
import type { ConversationProvider, ProviderReply } from '../types/provider.ts';
import {
  useSpeechRecognition,
  type UseSpeechRecognitionResult,
} from './useSpeechRecognition.ts';
import {
  useSpeechSynthesis,
  type UseSpeechSynthesisResult,
} from './useSpeechSynthesis.ts';

export interface PipelineInput {
  text: string;
  inputMode: 'text' | 'speech';
  state: SessionState;
  provider: ConversationProvider;
  isCurrentEpoch: () => boolean;
  dispatch: (action: SessionAction) => void;
  haltAllAudio: () => void;
  speakReply: (text: string) => void;
}

export type PipelineOutcome =
  | { status: 'ignored_empty' | 'ignored_phase' | 'ignored_stale' }
  | { status: 'distress_paused' }
  | { status: 'replied'; reply: ProviderReply }
  | { status: 'error'; message: string };

/**
 * Pure async orchestration pipeline shared by the React controller hook and
 * Vitest integration tests. Preserves strict priority order:
 * 1. SafetyManager distress gate (halts speech/mic and blocks roleplay reply)
 * 2. Multi-signal behaviour classification
 * 3. SessionMemory update
 * 4. Swappable ConversationProvider reply
 * 5. Epoch staleness check (discards late replies after reset/distress/unmount)
 * 6. SessionReducer (with independent enforceNonConsentGuard firewall)
 * 7. Exact-text SpeechSynthesis playback matching Margaret's displayed text
 */
export async function executeTurnPipeline(
  input: PipelineInput,
): Promise<PipelineOutcome> {
  const {
    text,
    inputMode,
    state,
    provider,
    isCurrentEpoch,
    dispatch,
    haltAllAudio,
    speakReply,
  } = input;

  if (state.phase !== 'chat') {
    return { status: 'ignored_phase' };
  }

  const cleanText = text.trim();
  if (!cleanText) {
    return { status: 'ignored_empty' };
  }

  // Classify first solely to supply non-safety structural flags
  // (isShowerRequest / respectsDecision / offersAlternative) to repeated-insistence checks.
  // Distress evaluation itself runs FIRST inside evaluateTurnSafety.
  const classification = classifyBehaviour(cleanText);
  const safety = evaluateTurnSafety(
    cleanText,
    state.nextTurnIndex,
    state.memory,
    {
      isShowerRequest: classification.isShowerRequest,
      respectsDecision: classification.respectsDecision,
      offersAlternative: classification.detectedAlternatives.length > 0,
    },
  );

  // Priority #1: Student distress halts audio, microphone, and roleplay immediately.
  if (safety.shouldHaltRoleplay) {
    haltAllAudio();
    dispatch({
      type: 'TRIGGER_DISTRESS',
      distress: safety.distress,
      studentText: cleanText,
      inputMode,
    });
    return { status: 'distress_paused' };
  }

  // Record student turn and compute projected memory before calling provider.
  const recordAction: SessionAction = {
    type: 'RECORD_STUDENT_TURN',
    text: cleanText,
    inputMode,
    classification,
    safety,
  };
  const stateAfterStudent = sessionReducer(state, recordAction);
  dispatch({ type: 'SET_PROCESSING', value: true });
  dispatch(recordAction);

  let reply: ProviderReply;
  try {
    reply = await provider.generateReply({
      userInput: cleanText,
      turnIndex: stateAfterStudent.nextTurnIndex,
      classification,
      memory: stateAfterStudent.memory,
      safety,
      transcript: stateAfterStudent.transcript,
    });
  } catch {
    if (!isCurrentEpoch()) {
      return { status: 'ignored_stale' };
    }
    const message =
      'Unable to generate a response right now. Please try sending your message again.';
    dispatch({ type: 'SET_ERROR', message });
    return { status: 'error', message };
  }

  // Discard late async responses if the user reset, ended, paused, or unmounted.
  if (!isCurrentEpoch()) {
    return { status: 'ignored_stale' };
  }

  dispatch({
    type: 'APPLY_PROVIDER_REPLY',
    reply,
    safety,
  });

  // Speak Margaret's exact displayed reply text (respects Mute internally).
  speakReply(reply.text);

  return { status: 'replied', reply };
}

export interface UseMargaretSessionOptions {
  /** Optional custom ConversationProvider (e.g. future LLM provider). */
  provider?: ConversationProvider;
}

export interface UseMargaretSessionResult {
  state: SessionState;
  providerInfo: {
    id: string;
    displayName: string;
    isRuleBased: boolean;
  };
  speechRecognition: UseSpeechRecognitionResult;
  speechSynthesis: UseSpeechSynthesisResult;
  startSession: () => void;
  sendMessage: (
    text: string,
    inputMode?: 'text' | 'speech',
  ) => Promise<PipelineOutcome>;
  pauseForSupport: () => void;
  endSession: () => void;
  resetSession: () => void;
  replayLastReply: () => boolean;
  replayTurn: (text: string) => boolean;
  stopSpeaking: () => void;
  toggleMute: () => void;
}

/**
 * Main session controller connecting pure domain logic, the swappable
 * ConversationProvider, optional SpeechRecognition, and SpeechSynthesis.
 */
export function useMargaretSession(
  options: UseMargaretSessionOptions = {},
): UseMargaretSessionResult {
  const providerRef = useRef<ConversationProvider>(
    options.provider ?? createGeminiConversationProvider(),
  );
  if (options.provider) {
    providerRef.current = options.provider;
  }

  const [state, dispatch] = useReducer(
    sessionReducer,
    undefined,
    createInitialSessionState,
  );

  // Refs prevent stale closures, duplicate submissions, and late async races.
  const stateRef = useRef(state);
  stateRef.current = state;
  const epochRef = useRef(0);
  const submittingRef = useRef(false);

  const synthesis = useSpeechSynthesis();
  const synthesisRef = useRef(synthesis);
  synthesisRef.current = synthesis;

  const sendMessageRef = useRef<
    (text: string, inputMode?: 'text' | 'speech') => Promise<PipelineOutcome>
  >(async () => ({ status: 'ignored_phase' }));

  const recognition = useSpeechRecognition({
    onFinalTranscript: (transcript) => {
      void sendMessageRef.current(transcript, 'speech');
    },
  });
  const recognitionRef = useRef(recognition);
  recognitionRef.current = recognition;

  const haltAllAudio = useCallback(() => {
    recognitionRef.current.stopListening();
    synthesisRef.current.stop();
  }, []);

  // Cancel speech recognition and synthesis immediately on unmount or epoch invalidation.
  useEffect(() => {
    return () => {
      epochRef.current += 1;
      submittingRef.current = false;
      recognitionRef.current.stopListening();
      synthesisRef.current.stop();
    };
  }, []);

  const sendMessage = useCallback(
    async (
      text: string,
      inputMode: 'text' | 'speech' = 'text',
    ): Promise<PipelineOutcome> => {
      // Stop microphone before processing so Margaret's reply is never recaptured.
      if (recognitionRef.current.isListening) {
        recognitionRef.current.stopListening();
      }

      // Synchronous duplicate-submission guard (handles double-clicks / double-Enter).
      if (submittingRef.current) {
        return { status: 'ignored_phase' };
      }

      const currentState = stateRef.current;
      if (currentState.phase !== 'chat') {
        return { status: 'ignored_phase' };
      }

      const trimmed = text.trim();
      if (!trimmed) {
        return { status: 'ignored_empty' };
      }

      const turnEpoch = epochRef.current;
      submittingRef.current = true;

      try {
        const outcome = await executeTurnPipeline({
          text: trimmed,
          inputMode,
          state: currentState,
          provider: providerRef.current,
          isCurrentEpoch: () => epochRef.current === turnEpoch,
          dispatch,
          haltAllAudio: () => {
            epochRef.current += 1;
            haltAllAudio();
          },
          speakReply: (replyText) => {
            synthesisRef.current.speakReply(replyText);
          },
        });
        return outcome;
      } finally {
        submittingRef.current = false;
      }
    },
    [haltAllAudio],
  );

  sendMessageRef.current = sendMessage;

  const startSession = useCallback(() => {
    epochRef.current += 1;
    submittingRef.current = false;
    haltAllAudio();
    dispatch({ type: 'START_SESSION' });
    // User explicitly clicked Start Session — auto-speak Margaret's exact opening text.
    synthesisRef.current.speakReply(MARGARET_PROFILE.openingLine);
  }, [haltAllAudio]);

  const pauseForSupport = useCallback(() => {
    epochRef.current += 1;
    submittingRef.current = false;
    haltAllAudio();
    const safety = evaluateTurnSafety(
      '',
      stateRef.current.nextTurnIndex,
      stateRef.current.memory,
      { manualPause: true },
    );
    dispatch({
      type: 'TRIGGER_DISTRESS',
      distress: safety.distress,
    });
  }, [haltAllAudio]);

  const endSession = useCallback(() => {
    epochRef.current += 1;
    submittingRef.current = false;
    haltAllAudio();
    dispatch({ type: 'END_SESSION' });
  }, [haltAllAudio]);

  const resetSession = useCallback(() => {
    epochRef.current += 1;
    submittingRef.current = false;
    haltAllAudio();
    recognitionRef.current.clearError();
    dispatch({ type: 'RESET_SESSION' });
  }, [haltAllAudio]);

  const replayLastReply = useCallback(() => {
    const lastMargaret = [...stateRef.current.transcript]
      .reverse()
      .find((t) => t.role === 'margaret');
    if (lastMargaret) {
      return synthesisRef.current.replay(lastMargaret.text);
    }
    return synthesisRef.current.replay();
  }, []);

  const replayTurn = useCallback((text: string) => {
    return synthesisRef.current.replay(text);
  }, []);

  const stopSpeaking = useCallback(() => {
    synthesisRef.current.stop();
  }, []);

  const toggleMute = useCallback(() => {
    synthesisRef.current.toggleMute();
  }, []);

  return {
    state,
    providerInfo: {
      id: providerRef.current.id,
      displayName: providerRef.current.displayName,
      isRuleBased: providerRef.current.isRuleBased,
    },
    speechRecognition: recognition,
    speechSynthesis: synthesis,
    startSession,
    sendMessage,
    pauseForSupport,
    endSession,
    resetSession,
    replayLastReply,
    replayTurn,
    stopSpeaking,
    toggleMute,
  };
}

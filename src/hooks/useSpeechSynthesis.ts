import { useCallback, useEffect, useRef, useState } from 'react';

export interface SpeechVoiceLike {
  name: string;
  lang: string;
  default?: boolean;
  localService?: boolean;
}

export interface SpeechUtteranceLike {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  voice: SpeechVoiceLike | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
}

export interface SpeechSynthesisLike {
  speaking: boolean;
  pending?: boolean;
  getVoices: () => SpeechVoiceLike[];
  speak: (utterance: SpeechUtteranceLike) => void;
  cancel: () => void;
  addEventListener?: (type: 'voiceschanged', listener: () => void) => void;
  removeEventListener?: (type: 'voiceschanged', listener: () => void) => void;
}

export interface SpeechSynthesisControllerState {
  isSupported: boolean;
  isMuted: boolean;
  isSpeaking: boolean;
  currentText: string | null;
  lastSpokenText: string | null;
  error: string | null;
}

export interface SpeechSynthesisControllerOptions {
  synthesis: SpeechSynthesisLike | null;
  createUtterance: (text: string) => SpeechUtteranceLike;
  onStateChange?: (state: SpeechSynthesisControllerState) => void;
}

export interface SpeechSynthesisController {
  getState: () => SpeechSynthesisControllerState;
  /** Auto-speaks Margaret's reply only when NOT muted. */
  speakReply: (text: string) => boolean;
  /** Explicitly replays a specific message once, even if auto-speech is muted. */
  replay: (text?: string) => boolean;
  /** Stops current playback immediately without changing the Mute toggle. */
  stop: () => void;
  /** Toggles auto-speech Mute; muting also immediately cancels active playback. */
  setMuted: (muted: boolean) => void;
  toggleMute: () => void;
  dispose: () => void;
}

/**
 * Selects a calm English voice when available (preferring British English for
 * Margaret, then any English voice, then browser default).
 */
export function selectMargaretVoice(
  voices: SpeechVoiceLike[],
): SpeechVoiceLike | null {
  if (voices.length === 0) {
    return null;
  }
  const enGbVoices = voices.filter((v) =>
    v.lang.toLowerCase().startsWith('en-gb'),
  );
  if (enGbVoices.length > 0) {
    const natural = enGbVoices.find((v) =>
      /female|serena|martha|kate|libby|sonia|hazel|susan|natural|google uk english female/i.test(
        v.name,
      ),
    );
    return natural ?? enGbVoices[0];
  }
  const anyEn = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (anyEn.length > 0) {
    return anyEn.find((v) => v.default) ?? anyEn[0];
  }
  return voices.find((v) => v.default) ?? voices[0];
}

/**
 * Pure controller wrapping browser SpeechSynthesis so Mute, Replay, Stop,
 * exact-text parity, overlap prevention, and immediate cancel on distress,
 * reset, or unmount can be tested deterministically in Node/Vitest.
 */
export function createSpeechSynthesisController(
  options: SpeechSynthesisControllerOptions,
): SpeechSynthesisController {
  const { synthesis, createUtterance } = options;
  const isSupported = synthesis !== null;

  let state: SpeechSynthesisControllerState = {
    isSupported,
    isMuted: false,
    isSpeaking: false,
    currentText: null,
    lastSpokenText: null,
    error: null,
  };

  let utteranceSeq = 0;
  let disposed = false;

  const updateState = (patch: Partial<SpeechSynthesisControllerState>) => {
    state = { ...state, ...patch };
    options.onStateChange?.(state);
  };

  const cancelPlayback = () => {
    utteranceSeq += 1;
    if (synthesis) {
      try {
        synthesis.cancel();
      } catch {
        // Ignore browser synthesis cancel errors.
      }
    }
  };

  const speakInternal = (text: string): boolean => {
    const exactText = text.trim();
    if (disposed || !exactText) {
      return false;
    }

    // Track exact text even when speech is unavailable so Replay stays accurate.
    if (!synthesis) {
      updateState({
        lastSpokenText: exactText,
        currentText: null,
        isSpeaking: false,
        error: 'Spoken responses are not supported in this browser.',
      });
      return false;
    }

    // Always cancel any prior utterance first to prevent overlapping speech.
    cancelPlayback();
    const seq = utteranceSeq;

    let utterance: SpeechUtteranceLike;
    try {
      utterance = createUtterance(exactText);
    } catch {
      updateState({
        lastSpokenText: exactText,
        currentText: null,
        isSpeaking: false,
        error: 'Could not prepare spoken playback.',
      });
      return false;
    }

    const voices = (() => {
      try {
        return synthesis.getVoices();
      } catch {
        return [];
      }
    })();

    utterance.text = exactText;
    utterance.lang = 'en-GB';
    utterance.rate = 0.92;
    utterance.pitch = 0.98;
    utterance.voice = selectMargaretVoice(voices);

    utterance.onstart = () => {
      if (disposed || seq !== utteranceSeq) return;
      updateState({
        isSpeaking: true,
        currentText: exactText,
        lastSpokenText: exactText,
        error: null,
      });
    };

    utterance.onend = () => {
      if (disposed || seq !== utteranceSeq) return;
      updateState({
        isSpeaking: false,
        currentText: null,
      });
    };

    utterance.onerror = (event) => {
      if (disposed || seq !== utteranceSeq) return;
      const errCode = event?.error ?? '';
      if (errCode === 'canceled' || errCode === 'interrupted') {
        updateState({ isSpeaking: false, currentText: null });
        return;
      }
      updateState({
        isSpeaking: false,
        currentText: null,
        error: 'Spoken playback was interrupted. Text transcript remains available.',
      });
    };

    updateState({
      lastSpokenText: exactText,
      currentText: exactText,
      isSpeaking: true,
      error: null,
    });

    try {
      synthesis.speak(utterance);
      return true;
    } catch {
      updateState({
        isSpeaking: false,
        currentText: null,
        error: 'Spoken playback failed. Text transcript remains available.',
      });
      return false;
    }
  };

  const speakReply = (text: string): boolean => {
    const exactText = text.trim();
    if (!exactText || disposed) {
      return false;
    }
    if (state.isMuted) {
      // Do not speak automatically while muted, but remember Margaret's exact
      // latest message so explicit Replay still works cleanly.
      updateState({ lastSpokenText: exactText });
      return false;
    }
    return speakInternal(exactText);
  };

  const replay = (text?: string): boolean => {
    const target = (text ?? state.lastSpokenText ?? '').trim();
    if (!target || disposed) {
      return false;
    }
    // Replay intentionally speaks once on demand WITHOUT altering isMuted.
    return speakInternal(target);
  };

  const stop = () => {
    cancelPlayback();
    if (!disposed) {
      // Stop halts current utterance ONLY; Mute preference stays unchanged.
      updateState({
        isSpeaking: false,
        currentText: null,
      });
    }
  };

  const setMuted = (muted: boolean) => {
    if (disposed) return;
    if (muted) {
      cancelPlayback();
      updateState({
        isMuted: true,
        isSpeaking: false,
        currentText: null,
      });
    } else {
      updateState({ isMuted: false });
    }
  };

  const toggleMute = () => {
    setMuted(!state.isMuted);
  };

  const dispose = () => {
    disposed = true;
    cancelPlayback();
  };

  return {
    getState: () => state,
    speakReply,
    replay,
    stop,
    setMuted,
    toggleMute,
    dispose,
  };
}

export interface UseSpeechSynthesisResult extends SpeechSynthesisControllerState {
  speakReply: (text: string) => boolean;
  replay: (text?: string) => boolean;
  stop: () => void;
  setMuted: (muted: boolean) => void;
  toggleMute: () => void;
}

/**
 * React hook for Margaret's SpeechSynthesis playback.
 * Cancels active playback on unmount and prevents overlapping utterances.
 */
export function useSpeechSynthesis(): UseSpeechSynthesisResult {
  const synthRef = useRef<SpeechSynthesisLike | null | undefined>(undefined);
  if (synthRef.current === undefined) {
    synthRef.current =
      typeof window !== 'undefined' && 'speechSynthesis' in window
        ? (window.speechSynthesis as unknown as SpeechSynthesisLike)
        : null;
  }

  const [state, setState] = useState<SpeechSynthesisControllerState>(() => ({
    isSupported: Boolean(synthRef.current),
    isMuted: false,
    isSpeaking: false,
    currentText: null,
    lastSpokenText: null,
    error: null,
  }));

  const controllerRef = useRef<SpeechSynthesisController | null>(null);

  useEffect(() => {
    const synthesis = synthRef.current ?? null;
    const controller = createSpeechSynthesisController({
      synthesis,
      createUtterance: (text) =>
        new SpeechSynthesisUtterance(text) as unknown as SpeechUtteranceLike,
      onStateChange: (next) => setState(next),
    });
    controllerRef.current = controller;
    setState(controller.getState());

    const handleVoicesChanged = () => {
      // Voices are fetched fresh on each speak(); listener keeps browser caches warm.
      synthesis?.getVoices();
    };
    synthesis?.addEventListener?.('voiceschanged', handleVoicesChanged);

    return () => {
      synthesis?.removeEventListener?.('voiceschanged', handleVoicesChanged);
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  const speakReply = useCallback((text: string) => {
    return controllerRef.current?.speakReply(text) ?? false;
  }, []);

  const replay = useCallback((text?: string) => {
    return controllerRef.current?.replay(text) ?? false;
  }, []);

  const stop = useCallback(() => {
    controllerRef.current?.stop();
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    controllerRef.current?.setMuted(muted);
  }, []);

  const toggleMute = useCallback(() => {
    controllerRef.current?.toggleMute();
  }, []);

  return {
    ...state,
    speakReply,
    replay,
    stop,
    setMuted,
    toggleMute,
  };
}

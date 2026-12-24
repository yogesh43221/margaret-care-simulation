import { useCallback, useEffect, useRef, useState } from 'react';
import { MARGARET_PROFILE } from '../data/margaretProfile.ts';

export type SpeechRecognitionStatus =
  | 'unsupported'
  | 'checking'
  | 'idle'
  | 'listening'
  | 'error';

export type MicrophoneAvailability =
  | 'ready'
  | 'checking'
  | 'granted'
  | 'unsupported'
  | 'insecure_context'
  | 'iframe_blocked'
  | 'permission_denied'
  | 'no_device'
  | 'device_busy'
  | 'error';

export interface SpeechRecognitionResultItemLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultItemLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export interface MediaTrackLike {
  stop: () => void;
}

export interface MediaStreamLike {
  getTracks: () => MediaTrackLike[];
}

export interface MicrophoneEnvironment {
  isSecureContext: boolean;
  isEmbeddedInIframe: boolean;
  hasGetUserMedia: boolean;
  getUserMedia?: (constraints: { audio: boolean }) => Promise<MediaStreamLike>;
  queryPermission?: () => Promise<'granted' | 'denied' | 'prompt' | 'unknown'>;
}

export interface MicrophoneAccessResult {
  granted: boolean;
  availability: MicrophoneAvailability;
  message: string | null;
  permissionDenied: boolean;
}

export interface MappedSpeechError {
  code: string;
  availability: MicrophoneAvailability;
  message: string;
  permissionDenied: boolean;
}

export function getSpeechRecognitionConstructor(
  win: Partial<Window> | undefined = typeof window !== 'undefined'
    ? window
    : undefined,
): SpeechRecognitionConstructor | null {
  if (!win) {
    return null;
  }
  const candidate = win as Partial<Window> & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}

export function isEmbeddedInIframe(
  win: Partial<Window> | undefined = typeof window !== 'undefined'
    ? window
    : undefined,
): boolean {
  if (!win) {
    return false;
  }
  try {
    return win.self !== win.top;
  } catch {
    // Accessing window.top across origins throws SecurityError when embedded in an iframe.
    return true;
  }
}

export function detectMicrophoneEnvironment(
  win: Partial<Window> | undefined = typeof window !== 'undefined'
    ? window
    : undefined,
  nav: Partial<Navigator> | undefined = typeof navigator !== 'undefined'
    ? navigator
    : undefined,
): MicrophoneEnvironment {
  const secure = win
    ? typeof win.isSecureContext === 'boolean'
      ? win.isSecureContext
      : true
    : true;
  const embedded = isEmbeddedInIframe(win);
  const mediaDevices = nav?.mediaDevices;
  const hasGetUserMedia = Boolean(
    mediaDevices && typeof mediaDevices.getUserMedia === 'function',
  );

  const queryPermission =
    nav?.permissions && typeof nav.permissions.query === 'function'
      ? async (): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> => {
          try {
            const status = await nav.permissions!.query({
              name: 'microphone' as PermissionName,
            });
            if (
              status.state === 'granted' ||
              status.state === 'denied' ||
              status.state === 'prompt'
            ) {
              return status.state;
            }
            return 'unknown';
          } catch {
            return 'unknown';
          }
        }
      : undefined;

  return {
    isSecureContext: secure,
    isEmbeddedInIframe: embedded,
    hasGetUserMedia,
    getUserMedia: hasGetUserMedia
      ? (constraints) =>
          mediaDevices!.getUserMedia(constraints) as Promise<MediaStreamLike>
      : undefined,
    queryPermission,
  };
}

export function stopMediaStream(stream: MediaStreamLike | null): void {
  if (!stream) {
    return;
  }
  try {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  } catch {
    // Ignore errors when stopping tracks already ended by the browser.
  }
}

function getErrorName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error) {
    return String((error as { name?: unknown }).name ?? '');
  }
  return '';
}

function getErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '');
  }
  return '';
}

/**
 * Checks capability and requests microphone access cleanly via getUserMedia
 * only when needed, stopping temporary audio tracks right away.
 * Never claims permission was denied when the true cause is an unsupported
 * browser, insecure context, missing device, or restricted iframe policy.
 */
export async function requestMicrophoneAccess(
  env: MicrophoneEnvironment,
  options: {
    alreadyGranted?: boolean;
    onStreamAcquired?: (stream: MediaStreamLike) => void;
    onStreamReleased?: () => void;
  } = {},
): Promise<MicrophoneAccessResult> {
  if (!env.isSecureContext) {
    return {
      granted: false,
      availability: 'insecure_context',
      permissionDenied: false,
      message:
        'Voice input requires a secure (HTTPS or localhost) page. Please continue typing your response below.',
    };
  }

  if (options.alreadyGranted) {
    return {
      granted: true,
      availability: 'granted',
      permissionDenied: false,
      message: null,
    };
  }

  if (env.queryPermission) {
    const permissionState = await env.queryPermission();
    if (permissionState === 'granted') {
      return {
        granted: true,
        availability: 'granted',
        permissionDenied: false,
        message: null,
      };
    }
    if (permissionState === 'denied') {
      if (env.isEmbeddedInIframe) {
        return {
          granted: false,
          availability: 'iframe_blocked',
          permissionDenied: false,
          message:
            'Microphone access is blocked by this embedded Preview frame or browser policy. Try opening the app in its own browser tab, or continue using text input below.',
        };
      }
      return {
        granted: false,
        availability: 'permission_denied',
        permissionDenied: true,
        message:
          'Microphone permission is currently blocked in your browser site settings. Allow microphone access there to use voice input, or continue typing below.',
      };
    }
  }

  if (!env.hasGetUserMedia || !env.getUserMedia) {
    return {
      granted: false,
      availability: 'unsupported',
      permissionDenied: false,
      message:
        'This browser does not provide microphone access via getUserMedia. You can continue using text input below.',
    };
  }

  let stream: MediaStreamLike | null = null;
  try {
    stream = await env.getUserMedia({ audio: true });
    options.onStreamAcquired?.(stream);
    // Stop temporary permission-check tracks immediately before starting SpeechRecognition.
    stopMediaStream(stream);
    options.onStreamReleased?.();
    return {
      granted: true,
      availability: 'granted',
      permissionDenied: false,
      message: null,
    };
  } catch (err) {
    stopMediaStream(stream);
    options.onStreamReleased?.();

    const name = getErrorName(err);
    const msg = getErrorMessage(err).toLowerCase();
    const mentionsPolicy =
      msg.includes('permissions policy') ||
      msg.includes('feature policy') ||
      msg.includes('disallowed by') ||
      msg.includes('allow=');

    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      if (mentionsPolicy || env.isEmbeddedInIframe) {
        return {
          granted: false,
          availability: 'iframe_blocked',
          permissionDenied: false,
          message:
            'Microphone access was blocked by the embedded Preview frame or browser policy before a permission prompt could appear. Try opening the app in its own tab, or continue using text input below.',
        };
      }
      return {
        granted: false,
        availability: 'permission_denied',
        permissionDenied: true,
        message:
          'Microphone permission was denied. You can allow it in your browser site settings or continue typing your response below.',
      };
    }

    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return {
        granted: false,
        availability: 'no_device',
        permissionDenied: false,
        message:
          'No microphone was detected on this device. Please continue using text input below.',
      };
    }

    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return {
        granted: false,
        availability: 'device_busy',
        permissionDenied: false,
        message:
          'Your microphone appears to be in use by another app or unavailable right now. Please continue using text input below.',
      };
    }

    if (name === 'SecurityError') {
      return {
        granted: false,
        availability: env.isEmbeddedInIframe
          ? 'iframe_blocked'
          : 'insecure_context',
        permissionDenied: false,
        message: env.isEmbeddedInIframe
          ? 'Browser security policy blocked microphone access inside this embedded Preview frame. Open the app in its own tab or use text input below.'
          : 'Voice input requires a secure HTTPS context. Please continue using text input below.',
      };
    }

    return {
      granted: false,
      availability: 'error',
      permissionDenied: false,
      message:
        'Could not access the microphone in this browser. You can continue using text input below.',
    };
  }
}

export function mapSpeechRecognitionError(
  errorCode: string,
  options: { isEmbeddedInIframe?: boolean; isSecureContext?: boolean } = {},
): MappedSpeechError {
  switch (errorCode) {
    case 'not-allowed':
      if (options.isSecureContext === false) {
        return {
          code: errorCode,
          availability: 'insecure_context',
          permissionDenied: false,
          message:
            'Voice input requires a secure (HTTPS or localhost) page. Please continue using text input below.',
        };
      }
      if (options.isEmbeddedInIframe) {
        return {
          code: errorCode,
          availability: 'iframe_blocked',
          permissionDenied: false,
          message:
            'Speech recognition was blocked inside this embedded Preview frame or browser policy. Try opening the app in a separate tab, or continue typing below.',
        };
      }
      return {
        code: errorCode,
        availability: 'permission_denied',
        permissionDenied: true,
        message:
          'Microphone permission was denied. You can continue typing your response below.',
      };
    case 'service-not-allowed':
      return {
        code: errorCode,
        availability: options.isEmbeddedInIframe ? 'iframe_blocked' : 'error',
        permissionDenied: false,
        message:
          'Your browser or hosting environment disallowed the speech recognition service. Text input remains fully available.',
      };
    case 'audio-capture':
      return {
        code: errorCode,
        availability: 'no_device',
        permissionDenied: false,
        message:
          'No microphone could be accessed on this device. Please use text input instead.',
      };
    case 'no-speech':
      return {
        code: errorCode,
        availability: 'ready',
        permissionDenied: false,
        message:
          'No speech was detected. Try speaking again or type your message below.',
      };
    case 'network':
      return {
        code: errorCode,
        availability: 'error',
        permissionDenied: false,
        message:
          'Browser speech recognition could not connect to its speech service. Text input remains available.',
      };
    case 'aborted':
      return {
        code: errorCode,
        availability: 'ready',
        permissionDenied: false,
        message: '',
      };
    default:
      return {
        code: errorCode || 'unknown',
        availability: 'error',
        permissionDenied: false,
        message:
          'Voice input encountered an error. You can continue using text input below.',
      };
  }
}

export function normalizeSpeechTranscript(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export interface SpeechRecognitionControllerState {
  isSupported: boolean;
  status: SpeechRecognitionStatus;
  availability: MicrophoneAvailability;
  isCheckingPermission: boolean;
  isListening: boolean;
  interimTranscript: string;
  error: string | null;
  permissionDenied: boolean;
  isEmbedded: boolean;
  privacyNotice: string;
}

export interface SpeechRecognitionControllerOptions {
  createInstance: (() => SpeechRecognitionLike) | null;
  environment?: MicrophoneEnvironment;
  lang?: string;
  onFinalTranscript: (transcript: string) => void;
  onStateChange?: (state: SpeechRecognitionControllerState) => void;
}

export interface SpeechRecognitionController {
  getState: () => SpeechRecognitionControllerState;
  start: () => Promise<boolean>;
  stop: () => void;
  clearError: () => void;
  dispose: () => void;
}

/**
 * Pure controller wrapping microphone permission checks and browser
 * SpeechRecognition so unsupported browsers, insecure contexts, restricted
 * iframes, permission denial, errors, empty transcripts, duplicate starts,
 * and immediate stop/dispose behaviour are fully unit-testable.
 */
export function createSpeechRecognitionController(
  options: SpeechRecognitionControllerOptions,
): SpeechRecognitionController {
  const isSupported = options.createInstance !== null;
  const env: MicrophoneEnvironment = options.environment ?? {
    isSecureContext: true,
    isEmbeddedInIframe: false,
    hasGetUserMedia: false,
  };

  let state: SpeechRecognitionControllerState = {
    isSupported,
    status: isSupported ? 'idle' : 'unsupported',
    availability: !isSupported
      ? 'unsupported'
      : !env.isSecureContext
        ? 'insecure_context'
        : 'ready',
    isCheckingPermission: false,
    isListening: false,
    interimTranscript: '',
    error: null,
    permissionDenied: false,
    isEmbedded: env.isEmbeddedInIframe,
    privacyNotice: MARGARET_PROFILE.speechPrivacyNotice,
  };

  let activeInstance: SpeechRecognitionLike | null = null;
  let activeStream: MediaStreamLike | null = null;
  let disposed = false;
  let manuallyStopped = false;
  let finalTranscriptEmitted = false;
  let micPermissionGranted = false;
  let checkingInFlight = false;
  let sessionSeq = 0;

  const updateState = (patch: Partial<SpeechRecognitionControllerState>) => {
    state = { ...state, ...patch };
    options.onStateChange?.(state);
  };

  const cleanupInstance = (instance: SpeechRecognitionLike) => {
    instance.onstart = null;
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
  };

  const releaseStream = () => {
    if (activeStream) {
      stopMediaStream(activeStream);
      activeStream = null;
    }
  };

  const stop = () => {
    manuallyStopped = true;
    checkingInFlight = false;
    sessionSeq += 1;

    releaseStream();

    const current = activeInstance;
    activeInstance = null;

    if (current) {
      cleanupInstance(current);
      try {
        if (typeof current.abort === 'function') {
          current.abort();
        } else {
          current.stop();
        }
      } catch {
        // Ignore browser errors when stopping an already-ended session.
      }
    }

    if (!disposed) {
      updateState({
        status: isSupported ? 'idle' : 'unsupported',
        isCheckingPermission: false,
        isListening: false,
        interimTranscript: '',
      });
    }
  };

  const start = async (): Promise<boolean> => {
    if (disposed || !options.createInstance) {
      updateState({
        status: 'unsupported',
        availability: 'unsupported',
        isCheckingPermission: false,
        isListening: false,
        error:
          'Voice input is not supported in this browser. Please use text input below.',
      });
      return false;
    }

    // Prevent overlapping permission checks or duplicate recognition sessions.
    if (activeInstance || state.isListening || checkingInFlight) {
      return false;
    }

    manuallyStopped = false;
    finalTranscriptEmitted = false;
    const currentSeq = ++sessionSeq;

    if (!env.isSecureContext) {
      updateState({
        status: 'error',
        availability: 'insecure_context',
        isCheckingPermission: false,
        isListening: false,
        error:
          'Voice input requires a secure (HTTPS or localhost) page. Please continue typing your response below.',
      });
      return false;
    }

    // Request/verify microphone access only when needed (no repeated prompts once granted).
    if (!micPermissionGranted && (env.hasGetUserMedia || env.queryPermission)) {
      checkingInFlight = true;
      updateState({
        status: 'checking',
        availability: 'checking',
        isCheckingPermission: true,
        error: null,
      });

      const access = await requestMicrophoneAccess(env, {
        alreadyGranted: micPermissionGranted,
        onStreamAcquired: (stream) => {
          activeStream = stream;
        },
        onStreamReleased: () => {
          activeStream = null;
        },
      });

      checkingInFlight = false;

      // Discard if stopped, reset, paused for distress, or unmounted while awaiting permission.
      if (disposed || currentSeq !== sessionSeq) {
        releaseStream();
        return false;
      }

      if (!access.granted) {
        updateState({
          status: 'error',
          availability: access.availability,
          isCheckingPermission: false,
          isListening: false,
          permissionDenied: access.permissionDenied,
          error: access.message,
        });
        return false;
      }

      micPermissionGranted = true;
      updateState({
        availability: 'granted',
        isCheckingPermission: false,
        permissionDenied: false,
        error: null,
      });
    }

    if (disposed || currentSeq !== sessionSeq) {
      return false;
    }

    let instance: SpeechRecognitionLike;
    try {
      instance = options.createInstance();
    } catch {
      updateState({
        status: 'error',
        availability: 'error',
        isCheckingPermission: false,
        isListening: false,
        error:
          'Voice input could not be started in this browser. Text input remains available.',
      });
      return false;
    }

    instance.lang = options.lang ?? 'en-GB';
    instance.continuous = false;
    instance.interimResults = true;
    instance.maxAlternatives = 1;

    activeInstance = instance;

    instance.onstart = () => {
      if (disposed || currentSeq !== sessionSeq) return;
      updateState({
        status: 'listening',
        isCheckingPermission: false,
        isListening: true,
        interimTranscript: '',
        error: null,
      });
    };

    instance.onresult = (event: SpeechRecognitionEventLike) => {
      if (disposed || currentSeq !== sessionSeq) return;
      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const piece = result?.[0]?.transcript ?? '';
        if (result?.isFinal) {
          finalChunk += `${piece} `;
        } else {
          interim += `${piece} `;
        }
      }

      const normalizedInterim = normalizeSpeechTranscript(interim);
      const normalizedFinal = normalizeSpeechTranscript(finalChunk);

      if (normalizedFinal && !finalTranscriptEmitted) {
        finalTranscriptEmitted = true;
        updateState({ interimTranscript: '' });
        options.onFinalTranscript(normalizedFinal);
      } else if (
        normalizedFinal === '' &&
        event.results.length > 0 &&
        !normalizedInterim
      ) {
        updateState({
          interimTranscript: '',
          error:
            'No speech was captured. Please try again or type your message below.',
        });
      } else {
        updateState({ interimTranscript: normalizedInterim });
      }
    };

    instance.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (disposed || currentSeq !== sessionSeq) return;
      if (manuallyStopped && event.error === 'aborted') {
        return;
      }
      const mapped = mapSpeechRecognitionError(event.error, {
        isEmbeddedInIframe: env.isEmbeddedInIframe,
        isSecureContext: env.isSecureContext,
      });
      activeInstance = null;
      cleanupInstance(instance);
      releaseStream();

      if (mapped.code === 'not-allowed' && mapped.permissionDenied) {
        micPermissionGranted = false;
      }

      if (mapped.code === 'aborted' && !mapped.message) {
        updateState({
          status: 'idle',
          isCheckingPermission: false,
          isListening: false,
          interimTranscript: '',
        });
        return;
      }

      updateState({
        status: 'error',
        availability: mapped.availability,
        isCheckingPermission: false,
        isListening: false,
        interimTranscript: '',
        permissionDenied: mapped.permissionDenied,
        error: mapped.message,
      });
    };

    instance.onend = () => {
      if (disposed || currentSeq !== sessionSeq) return;
      activeInstance = null;
      cleanupInstance(instance);
      releaseStream();
      updateState(
        prevIsError(state)
          ? {
              isCheckingPermission: false,
              isListening: false,
              interimTranscript: '',
            }
          : {
              status: 'idle',
              isCheckingPermission: false,
              isListening: false,
              interimTranscript: '',
            },
      );
    };

    try {
      instance.start();
      return true;
    } catch {
      activeInstance = null;
      cleanupInstance(instance);
      releaseStream();
      updateState({
        status: 'error',
        availability: env.isEmbeddedInIframe ? 'iframe_blocked' : 'error',
        isCheckingPermission: false,
        isListening: false,
        interimTranscript: '',
        error: env.isEmbeddedInIframe
          ? 'Speech recognition could not start inside this embedded Preview frame. Try opening the app in its own tab, or use text input below.'
          : 'Microphone could not start right now. Please continue using text input below.',
      });
      return false;
    }
  };

  const clearError = () => {
    if (disposed) return;
    updateState({
      error: null,
      status: isSupported
        ? state.isListening
          ? 'listening'
          : 'idle'
        : 'unsupported',
    });
  };

  const dispose = () => {
    disposed = true;
    stop();
  };

  return {
    getState: () => state,
    start,
    stop,
    clearError,
    dispose,
  };
}

function prevIsError(state: SpeechRecognitionControllerState): boolean {
  return state.status === 'error';
}

export interface UseSpeechRecognitionOptions {
  onFinalTranscript: (transcript: string) => void;
  lang?: string;
}

export interface UseSpeechRecognitionResult
  extends SpeechRecognitionControllerState {
  startListening: () => Promise<boolean>;
  stopListening: () => void;
  clearError: () => void;
}

/**
 * React hook for optional browser SpeechRecognition with getUserMedia
 * permission checks and clear differentiation between iframe restrictions,
 * insecure contexts, unsupported browsers, and user permission denial.
 */
export function useSpeechRecognition(
  options: UseSpeechRecognitionOptions,
): UseSpeechRecognitionResult {
  const callbackRef = useRef(options.onFinalTranscript);
  callbackRef.current = options.onFinalTranscript;

  const constructorRef = useRef<SpeechRecognitionConstructor | null | undefined>(
    undefined,
  );
  if (constructorRef.current === undefined) {
    constructorRef.current = getSpeechRecognitionConstructor();
  }

  const envRef = useRef<MicrophoneEnvironment | undefined>(undefined);
  if (envRef.current === undefined) {
    envRef.current = detectMicrophoneEnvironment();
  }

  const [state, setState] = useState<SpeechRecognitionControllerState>(() => ({
    isSupported: Boolean(constructorRef.current),
    status: constructorRef.current ? 'idle' : 'unsupported',
    availability: !constructorRef.current
      ? 'unsupported'
      : !envRef.current!.isSecureContext
        ? 'insecure_context'
        : 'ready',
    isCheckingPermission: false,
    isListening: false,
    interimTranscript: '',
    error: null,
    permissionDenied: false,
    isEmbedded: envRef.current!.isEmbeddedInIframe,
    privacyNotice: MARGARET_PROFILE.speechPrivacyNotice,
  }));

  const controllerRef = useRef<SpeechRecognitionController | null>(null);

  useEffect(() => {
    const Ctor = constructorRef.current;
    const controller = createSpeechRecognitionController({
      createInstance: Ctor ? () => new Ctor() : null,
      environment: envRef.current,
      lang: options.lang,
      onFinalTranscript: (transcript) => callbackRef.current(transcript),
      onStateChange: (next) => setState(next),
    });
    controllerRef.current = controller;
    setState(controller.getState());

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [options.lang]);

  const startListening = useCallback(async () => {
    return (await controllerRef.current?.start()) ?? false;
  }, []);

  const stopListening = useCallback(() => {
    controllerRef.current?.stop();
  }, []);

  const clearError = useCallback(() => {
    controllerRef.current?.clearError();
  }, []);

  return {
    ...state,
    startListening,
    stopListening,
    clearError,
  };
}

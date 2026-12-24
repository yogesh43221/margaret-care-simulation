import { GoogleGenAI } from '@google/genai';
import {
  MARGARET_RESPONSE_SCHEMA,
  buildConversationInput,
  buildMargaretSystemInstruction,
  validateAndSanitizeMargaretReply,
  type MargaretPromptContext,
  type ParsedMargaretReply,
} from './margaretPrompt.ts';

/**
 * Default model configured for server-side Margaret replies.
 * Uses GEMINI_API_KEY from the server environment with no paid fallback.
 */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_TOTAL_BUDGET_MS = 17_000;

export type GeminiErrorCode =
  | 'MISSING_API_KEY'
  | 'PERMISSION_DENIED'
  | 'QUOTA_EXCEEDED'
  | 'TIMEOUT'
  | 'INVALID_REPLY'
  | 'UPSTREAM_ERROR';

export type GeminiGenerationResult =
  | {
      ok: true;
      model: string;
      reply: ParsedMargaretReply;
      latencyMs?: number;
    }
  | {
      ok: false;
      code: GeminiErrorCode;
      message: string;
      status: number;
      latencyMs?: number;
    };

export interface GeminiClientLike {
  interactions: {
    create: (
      params: Record<string, unknown>,
      options?: Record<string, unknown>,
    ) => Promise<{
      output_text?: string;
    }>;
  };
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function getServerGeminiClient(): GeminiClientLike | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedKey = apiKey;
  }
  return cachedClient as unknown as GeminiClientLike;
}

function classifyGeminiError(error: unknown): {
  code: GeminiErrorCode;
  status: number;
  message: string;
  retryable: boolean;
} {
  const obj = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  const statusNum =
    typeof obj.status === 'number'
      ? obj.status
      : typeof obj.code === 'number'
        ? obj.code
        : 0;
  const text = String(obj.message ?? error ?? '').toLowerCase();

  const errName = String(obj.name ?? '').toLowerCase();
  if (
    errName === 'aborterror' ||
    errName === 'timeouterror' ||
    text.includes('timeout') ||
    text.includes('timed out') ||
    text.includes('aborted')
  ) {
    return {
      code: 'TIMEOUT',
      status: 504,
      message: 'The conversation service took too long to reply.',
      retryable: false,
    };
  }
  if (
    statusNum === 401 ||
    statusNum === 403 ||
    text.includes('permission_denied') ||
    text.includes('api_key_invalid')
  ) {
    return {
      code: 'PERMISSION_DENIED',
      status: 403,
      message:
        'The configured Gemini API key was rejected. Check Settings > Secrets.',
      retryable: false,
    };
  }
  if (statusNum === 429 || text.includes('resource_exhausted') || text.includes('quota')) {
    return {
      code: 'QUOTA_EXCEEDED',
      status: 429,
      message:
        'Gemini API quota or rate limit was reached. Using safe fallback response.',
      retryable: false,
    };
  }
  if (statusNum >= 500 || text.includes('network') || text.includes('econnreset') || text.includes('fetch failed')) {
    return {
      code: 'UPSTREAM_ERROR',
      status: 502,
      message: 'Temporary error reaching the Gemini API.',
      retryable: true,
    };
  }
  return {
    code: 'UPSTREAM_ERROR',
    status: 502,
    message: 'Unable to generate a Gemini reply right now.',
    retryable: false,
  };
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  onTimeout?: () => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout?.();
      reject(new Error(`Gemini request timeout after ${timeoutMs}ms`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GenerateMargaretOptions {
  client?: GeminiClientLike | null;
  model?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

/**
 * Generates Margaret's reply server-side using the Gemini Interactions API
 * (`store: false`, `gemini-3.5-flash-lite`), then validates the result
 * deterministically against safety and consent invariants.
 */
export async function generateMargaretWithGemini(
  context: MargaretPromptContext,
  options: GenerateMargaretOptions = {},
): Promise<GeminiGenerationResult> {
  const client =
    options.client !== undefined ? options.client : getServerGeminiClient();
  const model = options.model ?? DEFAULT_GEMINI_MODEL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? 1;

  if (!client) {
    return {
      ok: false,
      code: 'MISSING_API_KEY',
      status: 503,
      message: 'GEMINI_API_KEY is not configured on the server.',
    };
  }

  const systemInstruction = buildMargaretSystemInstruction(context);
  const input = buildConversationInput(context.userInput, context.transcript);

  const startMs = Date.now();
  let lastClassified: ReturnType<typeof classifyGeminiError> | null = null;

  const deadlineMs = startMs + Math.max(timeoutMs, DEFAULT_TOTAL_BUDGET_MS);

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const remainingBudgetMs = deadlineMs - Date.now();
    if (attempt > 0 && remainingBudgetMs < 1_000) {
      break;
    }
    const attemptTimeoutMs = Math.max(1, Math.min(timeoutMs, remainingBudgetMs));
    const controller = new AbortController();

    try {
      const interaction = await withTimeout(
        client.interactions.create(
          {
            model,
            input,
            system_instruction: systemInstruction,
            generation_config: {
              thinking_level: 'minimal',
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: MARGARET_RESPONSE_SCHEMA,
            },
            store: false,
          },
          {
            timeout: attemptTimeoutMs,
            // Disable the SDK's hidden 4-retry backoff loop (500ms-8000ms) so
            // 429/5xx errors surface immediately instead of stalling into 504 TIMEOUT.
            maxRetries: 0,
            fetchOptions: { signal: controller.signal },
          },
        ),
        attemptTimeoutMs,
        () => controller.abort(),
      );

      const validation = validateAndSanitizeMargaretReply(
        interaction.output_text,
        context,
      );
      if (!validation.valid) {
        return {
          ok: false,
          code: 'INVALID_REPLY',
          status: 502,
          message: `Generated reply did not pass safety/quality validation (${validation.reason}).`,
          latencyMs: Date.now() - startMs,
        };
      }

      return {
        ok: true,
        model,
        reply: validation.reply,
        latencyMs: Date.now() - startMs,
      };
    } catch (err) {
      lastClassified = classifyGeminiError(err);
      if (!lastClassified.retryable || attempt >= maxRetries) {
        break;
      }
      const backoffMs = 350 * (attempt + 1);
      if (deadlineMs - Date.now() <= backoffMs + 1_000) {
        break;
      }
      await delay(backoffMs);
    }
  }

  return {
    ok: false,
    code: lastClassified?.code ?? 'UPSTREAM_ERROR',
    status: lastClassified?.status ?? 502,
    message: lastClassified?.message ?? 'Unable to generate a Gemini reply.',
    latencyMs: Date.now() - startMs,
  };
}

import type {
  ConversationProvider,
  ProviderReply,
  TurnContext,
} from '../types/provider.ts';
import { createRuleBasedProvider } from './ruleBasedProvider.ts';

export interface GeminiProviderOptions {
  endpoint?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  fallbackProvider?: ConversationProvider;
}

/**
 * Client-side ConversationProvider that sends validated conversation state to
 * the server-side `/api/margaret/reply` endpoint.
 *
 * Security & safety invariants:
 * - Never imports `@google/genai` or reads any API key in browser code.
 * - Distress checks run in `useMargaretSession` / `executeTurnPipeline` BEFORE
 *   this provider is ever called (and are repeated on the server as defense-in-depth).
 * - Falls back cleanly to the deterministic rule-based provider on API failure,
 *   timeout, quota error, missing key, or invalid reply, marking metadata transparently.
 */
export class GeminiConversationProvider implements ConversationProvider {
  readonly id = 'gemini-margaret-v1';
  readonly displayName = 'Margaret (Gemini + Deterministic Safety)';
  readonly isRuleBased = false;

  private readonly endpoint: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly fallbackProvider: ConversationProvider;

  constructor(options: GeminiProviderOptions = {}) {
    this.endpoint = options.endpoint ?? '/api/margaret/reply';
    this.timeoutMs = options.timeoutMs ?? 20_000;
    this.fetchFn = options.fetchFn ?? fetch.bind(globalThis);
    this.fallbackProvider =
      options.fallbackProvider ?? createRuleBasedProvider();
  }

  private async runSafeFallback(
    context: TurnContext,
    reason: string,
    errorCode?: string,
  ): Promise<ProviderReply> {
    console.warn(
      JSON.stringify({
        event: 'margaret_client_fallback',
        turnIndex: context.turnIndex,
        source: 'fallback',
        errorCode: errorCode ?? 'FALLBACK',
      }),
    );
    const fallbackReply = await this.fallbackProvider.generateReply(context);
    return {
      ...fallbackReply,
      metadata: {
        ruleReason: fallbackReply.metadata?.ruleReason ?? 'Safe fallback reply.',
        topic: fallbackReply.metadata?.topic,
        fallbackUsed: true,
        source: 'fallback',
        fallbackReason: reason,
      },
    };
  }

  async generateReply(context: TurnContext): Promise<ProviderReply> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          userInput: context.userInput,
          turnIndex: context.turnIndex,
          memory: context.memory,
          transcript: context.transcript.slice(-20),
        }),
      });

      let payload: Record<string, unknown> | null = null;
      try {
        payload = (await response.json()) as Record<string, unknown>;
      } catch {
        payload = null;
      }

      if (!response.ok || !payload || typeof payload.text !== 'string' || !payload.text.trim()) {
        const errorCode =
          payload && typeof payload.error === 'string'
            ? payload.error
            : `HTTP_${response.status}`;
        const serverMessage =
          payload && typeof payload.message === 'string'
            ? payload.message
            : payload && typeof payload.error === 'string'
              ? payload.error
              : `HTTP ${response.status}`;
        return this.runSafeFallback(context, serverMessage, errorCode);
      }

      const rawMeta =
        payload.metadata && typeof payload.metadata === 'object'
          ? (payload.metadata as Record<string, unknown>)
          : {};

      return {
        text: payload.text.trim(),
        dialogueId:
          typeof payload.dialogueId === 'string'
            ? payload.dialogueId
            : `gemini_t${context.turnIndex}`,
        proposedConsentState: payload.proposedConsentState as ProviderReply['proposedConsentState'],
        newConcerns: Array.isArray(payload.newConcerns)
          ? (payload.newConcerns as ProviderReply['newConcerns'])
          : undefined,
        newRefusal:
          payload.newRefusal && typeof payload.newRefusal === 'object'
            ? (payload.newRefusal as ProviderReply['newRefusal'])
            : undefined,
        acceptedAlternative:
          payload.acceptedAlternative as ProviderReply['acceptedAlternative'],
        newPreference:
          typeof payload.newPreference === 'string'
            ? payload.newPreference
            : undefined,
        metadata: {
          ruleReason:
            typeof rawMeta.ruleReason === 'string'
              ? rawMeta.ruleReason
              : 'Gemini conversational reply.',
          fallbackUsed: Boolean(rawMeta.fallbackUsed),
          source:
            rawMeta.source === 'memory_recall' ||
            rawMeta.source === 'rule_based' ||
            rawMeta.source === 'fallback'
              ? rawMeta.source
              : 'gemini',
          model: typeof rawMeta.model === 'string' ? rawMeta.model : undefined,
          topic: typeof rawMeta.topic === 'string' ? rawMeta.topic : undefined,
          emotionalState:
            typeof rawMeta.emotionalState === 'string'
              ? rawMeta.emotionalState
              : undefined,
          unresolvedQuestion:
            typeof rawMeta.unresolvedQuestion === 'string'
              ? rawMeta.unresolvedQuestion
              : undefined,
        },
      };
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
      return this.runSafeFallback(
        context,
        isTimeout
          ? 'Conversation request timed out.'
          : 'Could not reach the conversation server.',
        isTimeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createGeminiConversationProvider(
  options?: GeminiProviderOptions,
): ConversationProvider {
  return new GeminiConversationProvider(options);
}

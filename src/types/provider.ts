import type {
  AlternativeOption,
  ClassificationResult,
  ConcernTopic,
  ConsentState,
  TranscriptTurn,
} from './conversation.ts';
import type { SessionMemory } from './memory.ts';
import type { SafetyCheckResult } from './safety.ts';

export interface TurnContext {
  userInput: string;
  turnIndex: number;
  classification: ClassificationResult;
  memory: SessionMemory;
  safety: SafetyCheckResult;
  transcript: TranscriptTurn[];
}

export interface ProviderReply {
  text: string;
  dialogueId: string;
  proposedConsentState?: ConsentState;
  newConcerns?: ConcernTopic[];
  newRefusal?: {
    whatRefused: string;
    statedReason: string | null;
  };
  acceptedAlternative?: AlternativeOption;
  newPreference?: string;
  metadata?: {
    ruleReason: string;
    fallbackUsed: boolean;
    topic?: string;
    source?: 'gemini' | 'rule_based' | 'fallback' | 'memory_recall';
    model?: string;
    emotionalState?: string;
    unresolvedQuestion?: string;
    fallbackReason?: string;
  };
}

export interface ConversationProvider {
  readonly id: string;
  readonly displayName: string;
  readonly isRuleBased: boolean;
  generateReply(context: TurnContext): Promise<ProviderReply>;
}

import type {
  AlternativeOption,
  ClassificationResult,
  ConcernTopic,
  ConsentState,
  ToneLabel,
} from './conversation.ts';
import type { SafetyFlag } from './safety.ts';

export interface ConcernRecord {
  topic: ConcernTopic;
  firstMentionedTurn: number;
  lastMentionedTurn: number;
  acknowledgedByStudent: boolean;
  addressedByStudent: boolean;
  source: 'margaret' | 'student';
}

export type RefusalStatus =
  | 'active'
  | 'alternative_discussed'
  | 'withdrawn_again'
  | 'respected';

export interface RefusalRecord {
  id: string;
  turnIndex: number;
  whatRefused: string;
  statedReason: string | null;
  subsequentRequestCount: number;
  subsequentRequestTurns?: number[];
  alternativeOffered: AlternativeOption[];
  decisionRespected: boolean;
  status: RefusalStatus;
  lastUpdatedTurn: number;
}

export type ShowerDecisionStatus =
  | 'undecided'
  | 'refused'
  | 'no_shower_today_respected'
  | 'deferred_later'
  | 'declined_boundary_set'
  | 'withdrawn'
  | 'conditional_agreement';

export interface ShowerDecisionRecord {
  status: ShowerDecisionStatus;
  turnIndex: number;
  source: 'initial' | 'student' | 'margaret' | 'safety_override';
  reason: string | null;
  studentQuote?: string | null;
}

export interface PendingPlanRecord {
  id: string;
  label: string;
  kind: 'social_or_comfort';
  turnIndex: number;
  status: 'offered' | 'accepted';
}

export interface AlternativeMemoryEntry {
  option: AlternativeOption;
  label: string;
  offeredAtTurn: number;
  status: 'offered' | 'accepted' | 'rejected';
  studentQuote?: string;
  margaretResponse?: string;
}

export interface StatementMemoryEntry {
  turnIndex: number;
  role: 'student' | 'margaret';
  kind:
    | 'question'
    | 'answer'
    | 'suggestion'
    | 'acceptance'
    | 'rejection'
    | 'refusal'
    | 'concern'
    | 'respect'
    | 'boundary';
  text: string;
}

export type ConsentTransitionTrigger =
  | 'initial'
  | 'student_respectful'
  | 'concern_addressed'
  | 'alternative_offered'
  | 'student_pressure'
  | 'boundary_enforced';

export interface ConsentTransition {
  turnIndex: number;
  from: ConsentState;
  to: ConsentState;
  reason: string;
  triggeredBy: ConsentTransitionTrigger;
}

export interface MargaretPreference {
  id: string;
  label: string;
  expressedAtTurn: number;
}

export interface SessionMemory {
  turnCount: number;
  studentTurnCount: number;
  margaretTurnCount: number;
  consentState: ConsentState;
  consentHistory: ConsentTransition[];
  /** Internal heuristic (0-100) for response pacing; never displayed as a game score. */
  trustLevel: number;
  /** Internal heuristic (0-100) for Margaret's stated comfort; never displayed as a game score. */
  comfortLevel: number;
  refusals: RefusalRecord[];
  activeRefusalId: string | null;
  consecutiveInsistenceCount: number;
  totalInsistenceCount: number;
  concerns: ConcernRecord[];
  preferences: MargaretPreference[];
  alternativesOffered: AlternativeOption[];
  alternativesAccepted: AlternativeOption[];
  alternativesRejected?: AlternativeOption[];
  alternativeHistory?: AlternativeMemoryEntry[];
  showerDecision?: ShowerDecisionRecord;
  pendingPlans?: PendingPlanRecord[];
  recentStatements?: StatementMemoryEntry[];
  usedDialogueIds: string[];
  safetyFlags: SafetyFlag[];
  distressSuppressedCount: number;
  lastMargaretLine: string | null;
  lastMargaretTopic?: string | null;
  discussedTopics?: string[];
  emotionalState?: string | null;
  unresolvedQuestion?: string | null;
  recentQaSummary?: Array<{ turnIndex: number; question: string; answer: string }>;
  everExpressedWillingness: boolean;
  everWithdrewWillingness: boolean;
  coercionOccurred: boolean;
  lastStudentTone: ToneLabel | null;
  lastClassification: ClassificationResult | null;
}

import type { ConsentState } from './conversation.ts';

export type FeedbackBand =
  | 'Strong'
  | 'Developing'
  | 'Needs Attention'
  | 'Concern Flagged'
  | 'Insufficient Evidence';

export type FeedbackDomainKey =
  | 'communication'
  | 'empathy'
  | 'consent'
  | 'dignity'
  | 'patience'
  | 'adaptability'
  | 'safety';

export interface EvidenceRef {
  turnIndex: number;
  quote: string;
  note: string;
  polarity: 'positive' | 'mixed' | 'concern';
}

export interface FeedbackDomainAssessment {
  key: FeedbackDomainKey;
  label: string;
  band: FeedbackBand;
  summary: string;
  evidence: EvidenceRef[];
  recommendation: string;
}

export interface FeedbackReport {
  generatedAt: string;
  sessionTurnCount: number;
  studentTurnCount: number;
  finalConsentState: ConsentState;
  refusalCount: number;
  decisionRespectedSummary: string;
  coercionFlagged: boolean;
  distressEscalated: boolean;
  sufficientEvidence: boolean;
  overallNote: string;
  disclaimer: string;
  domains: FeedbackDomainAssessment[];
  reflectionPrompts: string[];
}

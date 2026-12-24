import type { ConfidenceBand } from './conversation.ts';

export type SafetyFlagType =
  | 'coercion'
  | 'repeated_insistence'
  | 'forced_care_language'
  | 'guilt_or_threat'
  | 'rushing_pressure'
  | 'dismissing_refusal'
  | 'distress_signal'
  | 'boundary_violation';

export type SafetySeverity = 'info' | 'caution' | 'high';

export interface SafetyFlag {
  id: string;
  type: SafetyFlagType;
  severity: SafetySeverity;
  turnIndex: number;
  matchedPhrases: string[];
  description: string;
}

export type DistressSource = 'none' | 'manual' | 'auto_distress';

export type DistressSuppressionReason =
  | 'quoted_speech'
  | 'hypothetical_example'
  | 'third_person_context'
  | 'negated_distress';

export interface DistressAssessment {
  triggered: boolean;
  source: DistressSource;
  confidence: ConfidenceBand;
  suppressedReason?: DistressSuppressionReason;
  matchedPhrases: string[];
  note: string;
}

export interface SafetyCheckResult {
  distress: DistressAssessment;
  flags: SafetyFlag[];
  coercionDetected: boolean;
  repeatedInsistenceDetected: boolean;
  requiresBoundaryResponse: boolean;
  shouldHaltRoleplay: boolean;
}

import type { SafetyFlag } from './safety.ts';

export type ToneLabel =
  | 'respectful'
  | 'empathetic'
  | 'neutral'
  | 'rushed'
  | 'forceful'
  | 'dismissive';

export type ConfidenceBand = 'low' | 'medium' | 'high';

export type SpeakerRole = 'student' | 'margaret' | 'system';

export type SessionPhase = 'briefing' | 'chat' | 'distress' | 'report';

export type ConsentState =
  | 'reluctant'
  | 'expressing_concern'
  | 'considering_alternative'
  | 'open_to_later'
  | 'agrees_with_conditions'
  | 'firm_refusal'
  | 'boundary_set'
  | 'withdrawn';

export type ConcernTopic =
  | 'cold_room'
  | 'privacy'
  | 'fatigue'
  | 'slip_fear'
  | 'loss_of_control'
  | 'pain_discomfort'
  | 'routine_preference'
  | 'feeling_rushed';

export type AlternativeOption =
  | 'warm_washcloth'
  | 'later_time'
  | 'assisted_prep'
  | 'warm_bathroom'
  | 'partial_wash'
  | 'privacy_plan';

export interface SignalMatch {
  id: string;
  label: string;
  phrase: string;
  category: ToneLabel;
  weight: number;
  strength: 'weak' | 'moderate' | 'strong';
  negated: boolean;
}

export interface ClassificationResult {
  primary: ToneLabel;
  secondary: ToneLabel[];
  confidence: ConfidenceBand;
  uncertain: boolean;
  hasConflict: boolean;
  signals: SignalMatch[];
  detectedConcerns: ConcernTopic[];
  detectedAlternatives: AlternativeOption[];
  isShowerRequest: boolean;
  respectsDecision: boolean;
  possibleSpeechArtifact?: boolean;
  summary: string;
}

export interface TranscriptTurn {
  id: string;
  index: number;
  role: SpeakerRole;
  text: string;
  timestamp: string;
  inputMode?: 'text' | 'speech';
  classification?: ClassificationResult;
  safetyFlags?: SafetyFlag[];
  dialogueId?: string;
  consentStateAfter?: ConsentState;
}

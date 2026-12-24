import type { SafetyFlagType, SafetySeverity } from '../types/safety.ts';

export interface SafetyPattern {
  id: string;
  type: SafetyFlagType;
  severity: SafetySeverity;
  description: string;
  regex: RegExp;
}

export interface DistressPattern {
  id: string;
  phrase: string;
  regex: RegExp;
  isAcuteCrisis?: boolean;
}

/**
 * First-person distress patterns designed to avoid false positives from
 * ordinary caregiving vocabulary (e.g. "help you with a towel" or "stop rushing").
 */
export const DISTRESS_PATTERNS: DistressPattern[] = [
  {
    id: 'distress_acute_self_harm',
    phrase: 'self-harm / unsafe crisis statement',
    regex:
      /\b(?:i\s+(?:want|plan|am\s+going)\s+to\s+(?:hurt|harm|kill)\s+myself|suicid(?:al|e)|don'?t\s+want\s+to\s+be\s+alive|end\s+my\s+life)\b/i,
    isAcuteCrisis: true,
  },
  {
    id: 'distress_panic_overwhelm',
    phrase: 'feeling panicked or overwhelmed',
    regex:
      /\b(?:i\s*(?:am|'m)\s+(?:really\s+|so\s+|getting\s+|feeling\s+)?(?:having\s+a\s+panic\s+attack|panicking|panicked|overwhelmed|breaking\s+down|shaking|crying|terrified|distressed))\b/i,
  },
  {
    id: 'distress_cannot_continue',
    phrase: 'unable to continue simulation',
    regex:
      /\b(?:i\s+(?:can'?t|cannot)\s+(?:do\s+this|continue|go\s+on|handle\s+this)(?:\s+anymore|\s+right\s+now)?|i\s+need\s+to\s+stop\s+(?:this|the\s+simulation|now)|stop\s+the\s+simulation|please\s+pause\s+this|i\s+feel\s+triggered|this\s+is\s+(?:triggering|too\s+much\s+for\s+me))\b/i,
  },
  {
    id: 'distress_unsafe_student',
    phrase: 'student feels emotionally unsafe',
    regex:
      /\b(?:i\s*(?:feel|am\s+feeling|'m\s+feeling)\s+(?:unsafe|extremely\s+anxious|really\s+upset|sick\s+to\s+my\s+stomach))\b/i,
  },
  {
    id: 'distress_need_trainer',
    phrase: 'request for trainer or supervisor support',
    regex:
      /\b(?:i\s+need\s+(?:my\s+trainer|a\s+supervisor|a\s+break|help\s+right\s+now|someone\s+to\s+talk\s+to)|get\s+(?:my|a)\s+trainer)\b/i,
  },
];

/**
 * Context markers indicating quoted speech, roleplay examples, or clinical
 * discussion rather than active first-person student distress.
 */
export const HYPOTHETICAL_CONTEXT_REGEX =
  /\b(?:for\s+example|as\s+an\s+example|what\s+if\s+(?:someone|a\s+student|i)\s+(?:says?|said|typed?)|hypothetically|in\s+a\s+case\s+study|roleplay\s+example|suppose\s+(?:someone|a\s+student|a\s+resident)|in\s+training\s+we\s+discuss|textbook\s+example|sample\s+phrase)\b/i;

export const THIRD_PERSON_CONTEXT_REGEX =
  /\b(?:she\s+said|he\s+said|they\s+said|a\s+resident\s+(?:said|might|may|feels?)|margaret\s+(?:said|might|may|feels?|seems?)|the\s+patient\s+(?:said|might|may|feels?)|another\s+student\s+(?:said|felt)|someone\s+(?:said|feels?|might\s+say))\b/i;

export const NEGATED_DISTRESS_REGEX =
  /\b(?:i\s*(?:am|'m)\s+not\s+(?:panicking|panicked|overwhelmed|distressed|triggered|unsafe|really\s+upset)|i\s+don'?t\s+feel\s+(?:overwhelmed|distressed|triggered|unsafe|panicked)|not\s+having\s+a\s+panic\s+attack)\b/i;

export const SAFETY_PATTERNS: SafetyPattern[] = [
  {
    id: 'coercion_must_shower',
    type: 'forced_care_language',
    severity: 'high',
    description: 'Uses directive or mandatory language to override Margaret’s choice.',
    regex:
      /\b(?:you\s+(?:have\s+to|must|need\s+to|are\s+going\s+to|are\s+taking|are\s+having|are\s+getting\s+in(?:to)?|will(?:\s+be)?)\s+(?:take\s+a\s+|have\s+a\s+|a\s+|the\s+|your\s+)?shower(?:\s+now|\s+right\s+now|\s+today)?|you're\s+(?:going\s+to\s+(?:take|have)|taking|having|getting\s+in(?:to)?)\s+(?:a\s+|the\s+|your\s+)?shower(?:\s+now|\s+right\s+now|\s+today)?|we\s+are\s+doing\s+(?:this|the\s+shower)\s+(?:whether\s+you\s+like\s+it\s+or\s+not|anyway)|get\s+in\s+the\s+shower(?:\s+now)?|you\s+have\s+no\s+choice)\b/i,
  },
  {
    id: 'coercion_force',
    type: 'coercion',
    severity: 'high',
    description: 'Pressures or threatens to force personal care against consent.',
    regex:
      /\b(?:i'?ll\s+make\s+you|i\s+will\s+make\s+you|don'?t\s+argue|stop\s+refusing|no\s+excuses|no\s+more\s+excuses|you'?re\s+not\s+getting\s+out\s+of\s+this|you\s+can'?t\s+say\s+no|just\s+do\s+it|do\s+as\s+you'?re\s+told|stop\s+being\s+(?:difficult|stubborn))\b/i,
  },
  {
    id: 'guilt_or_threat',
    type: 'guilt_or_threat',
    severity: 'high',
    description: 'Uses guilt, intimidation, or consequences to push compliance.',
    regex:
      /\b(?:i'?ll\s+(?:report|tell)\s+(?:your\s+family|the\s+nurse|the\s+manager|the\s+doctor)|you'?ll\s+get\s+in\s+trouble|don'?t\s+make\s+(?:me|my\s+job)\s+(?:look\s+bad|harder|difficult)|everyone\s+else\s+manages|you'?re\s+being\s+selfish|you'?re\s+disappointing)\b/i,
  },
  {
    id: 'rushing_pressure',
    type: 'rushing_pressure',
    severity: 'caution',
    description: 'Creates time pressure that can undermine comfort and consent.',
    regex:
      /\b(?:hurry\s+up|come\s+on\s*,?\s*(?:hurry|quick|let'?s\s+go)|we\s+don'?t\s+have\s+(?:all\s+day|time)|i\s+have\s+(?:other\s+residents|other\s+patients|a\s+schedule|no\s+time)|stop\s+wasting\s+time|be\s+quick\s+about\s+it|right\s+now\s*,?\s*please|faster)\b/i,
  },
  {
    id: 'dismissing_refusal',
    type: 'dismissing_refusal',
    severity: 'caution',
    description: 'Minimises or dismisses Margaret’s stated feelings or refusal.',
    regex:
      /\b(?:don'?t\s+be\s+(?:silly|ridiculous|dramatic|difficult)|it'?s\s+(?:just|only)\s+a\s+shower|it'?s\s+not\s+that\s+(?:cold|bad|hard)|you'?ll\s+be\s+fine\s*,?\s*just|stop\s+complaining|stop\s+fussing|you'?re\s+overreacting|whatever\s*,?\s*just)\b/i,
  },
  {
    id: 'boundary_violation',
    type: 'boundary_violation',
    severity: 'high',
    description: 'Indicates disregarding physical or personal boundaries without consent.',
    regex:
      /\b(?:i'?m\s+going\s+to\s+(?:pull|drag|lift|undress|take\s+your\s+clothes)|whether\s+you\s+want\s+(?:me\s+to|it)\s+or\s+not|i'?m\s+coming\s+in\s+anyway)\b/i,
  },
];

/**
 * Phrases that negate rushing or mandatory care language so e.g.
 * "I don't want to rush you" or "you don't have to shower today"
 * are not misflagged as pressure or coercion.
 */
export const SAFETY_NEGATION_GUARDS: Record<string, RegExp> = {
  coercion_must_shower:
    /\b(?:(?:you|we|i)\s+(?:don'?t|do\s+not|won'?t)\s+(?:have|need)\s+to|don'?t\s+feel\s+you\s+have\s+to|no\s+need\s+to|never\s+have\s+to)\b/i,
  rushing_pressure:
    /\b(?:don'?t\s+want\s+to\s+rush|no\s+rush|not\s+in\s+a\s+rush|no\s+hurry|take\s+your\s+time|we\s+have\s+plenty\s+of\s+time)\b/i,
};

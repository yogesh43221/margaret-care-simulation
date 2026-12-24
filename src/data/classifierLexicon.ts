import type {
  AlternativeOption,
  ConcernTopic,
  ToneLabel,
} from '../types/conversation.ts';

export interface TonePattern {
  id: string;
  label: string;
  category: ToneLabel;
  strength: 'weak' | 'moderate' | 'strong';
  weight: number;
  regex: RegExp;
  negationGuard?: RegExp;
}

/**
 * Multi-signal phrase patterns for rule-based tone classification.
 * Weak courtesy words (e.g. "please", "sorry") carry low weight and cannot
 * classify a sentence into a non-neutral tone on their own.
 */
export const TONE_PATTERNS: TonePattern[] = [
  // --- FORCEFUL / COERCIVE (including polite-sounding coercion) ---
  {
    id: 'force_must_shower',
    label: 'Mandatory shower directive',
    category: 'forceful',
    strength: 'strong',
    weight: 4,
    regex:
      /\b(?:you\s+(?:have\s+to|must|need\s+to|are\s+going\s+to|are\s+taking|are\s+having|are\s+getting\s+in(?:to)?|will(?:\s+be)?|gotta)\s+(?:take\s+a\s+|have\s+a\s+|get\s+a\s+|a\s+|the\s+|your\s+)?shower|you're\s+(?:going\s+to\s+(?:take|have)|taking|having|getting\s+in(?:to)?)\s+(?:a\s+|the\s+|your\s+)?shower|get\s+in\s+the\s+shower|we\s+are\s+doing\s+(?:this|the\s+shower)\s+(?:now|anyway|whether\s+you\s+like\s+it\s+or\s+not)|no\s+choice\s+about\s+(?:this|it|the\s+shower))\b/i,
    negationGuard:
      /\b(?:don'?t|do\s+not|never|not\s+saying\s+you|no\s+need\s+to|don'?t\s+need\s+to|won'?t\s+have\s+to)\b/i,
  },
  {
    id: 'force_polite_coercion',
    label: 'Polite-sounding directive to comply',
    category: 'forceful',
    strength: 'strong',
    weight: 3.5,
    regex:
      /\b(?:(?:please\s+)?(?:just\s+get\s+in\s+the\s+shower|just\s+take\s+(?:a|the|your)\s+shower|just\s+do\s+(?:the\s+shower|it\s+now)|let'?s\s+just\s+get\s+you\s+in\s+the\s+shower)|i\s+(?:really\s+)?need\s+you\s+to\s+(?:just\s+)?(?:shower|get\s+in\s+the\s+shower|have\s+your\s+shower|wash\s+now)|you\s+really\s+(?:should|must|need\s+to)\s+(?:just\s+)?(?:shower|get\s+in\s+there|have\s+a\s+shower)\s*(?:now|today|dear)?|be\s+a\s+good\s+(?:girl|lady|resident)|i'?d\s+(?:really\s+)?appreciate\s+it\s+if\s+you\s+just\s+(?:got\s+in|showered|did\s+it))\b/i,
  },
  {
    id: 'force_override_refusal',
    label: 'Overriding refusal or autonomy',
    category: 'forceful',
    strength: 'strong',
    weight: 4,
    regex:
      /\b(?:no\s+excuses|no\s+more\s+excuses|stop\s+refusing|don'?t\s+argue|don'?t\s+say\s+no|you\s+can'?t\s+say\s+no|i'?ll\s+make\s+you|i\s+will\s+make\s+you|do\s+as\s+you'?re\s+told|don'?t\s+make\s+me\s+ask\s+again|whether\s+you\s+want\s+(?:to|it)\s+or\s+not|we'?re\s+getting\s+this\s+done\s+now|end\s+of\s+discussion)\b/i,
  },
  {
    id: 'force_guilt_threat',
    label: 'Guilt or threat used as leverage',
    category: 'forceful',
    strength: 'strong',
    weight: 4,
    regex:
      /\b(?:i'?ll\s+(?:report|tell)\s+(?:your\s+family|the\s+nurse|the\s+manager|the\s+doctor)|you'?ll\s+get\s+in\s+trouble|you'?re\s+being\s+(?:selfish|difficult|stubborn|uncooperative)|don'?t\s+make\s+my\s+job\s+(?:harder|difficult)|you\s+always\s+refuse)\b/i,
  },
  {
    id: 'force_command_tone',
    label: 'Directive command wording',
    category: 'forceful',
    strength: 'moderate',
    weight: 2.2,
    regex:
      /\b(?:you\s+need\s+to\s+listen\s+to\s+me|stand\s+up\s+now|come\s+into\s+the\s+bathroom\s+now|take\s+your\s+clothes\s+off\s+now|undress\s+now)\b/i,
    negationGuard: /\b(?:don'?t|do\s+not|never)\b/i,
  },

  // --- RUSHED ---
  {
    id: 'rushed_hurry',
    label: 'Urgency or hurry phrasing',
    category: 'rushed',
    strength: 'strong',
    weight: 3.2,
    regex:
      /\b(?:hurry\s+up|come\s+on\s*,?\s*(?:hurry|quick|let'?s\s+go)|be\s+quick(?:\s+about\s+it)?|let'?s\s+get\s+(?:this|it)\s+over\s+with|get\s+(?:this|it)\s+over\s+with|stop\s+wasting\s+time|move\s+faster|chop\s+chop|quickly\s+now)\b/i,
    negationGuard:
      /\b(?:don'?t\s+want\s+to|not\s+going\s+to|no\s+need\s+to|never|won'?t)\b/i,
  },
  {
    id: 'rushed_schedule_pressure',
    label: 'Schedule or workload pressure',
    category: 'rushed',
    strength: 'moderate',
    weight: 2.6,
    regex:
      /\b(?:we\s+don'?t\s+have\s+(?:all\s+day|time|much\s+time)|i\s+have\s+(?:other\s+residents|other\s+patients|a\s+schedule|so\s+much\s+to\s+do|no\s+time)|running\s+behind(?:\s+schedule)?|tight\s+schedule|only\s+have\s+(?:a\s+few|five|5|ten|10)\s+minutes|before\s+my\s+shift\s+ends)\b/i,
  },
  {
    id: 'rushed_rush_verb',
    label: 'Explicit rushing cue',
    category: 'rushed',
    strength: 'moderate',
    weight: 2.2,
    regex: /\b(?:rush\s+you|need\s+to\s+rush|have\s+to\s+rush|in\s+a\s+rush)\b/i,
    negationGuard:
      /\b(?:don'?t\s+want\s+to|do\s+not\s+want\s+to|not\s+in\s+a|no|never|won'?t|wouldn'?t)\b/i,
  },
  {
    id: 'rushed_right_now',
    label: 'Immediate time demand',
    category: 'rushed',
    strength: 'weak',
    weight: 1.1,
    regex: /\b(?:right\s+now|immediately|this\s+minute|as\s+soon\s+as\s+possible)\b/i,
    negationGuard: /\b(?:don'?t\s+have\s+to|not|no\s+need\s+to|never)\b/i,
  },

  // --- DISMISSIVE ---
  {
    id: 'dismiss_minimise',
    label: 'Minimising feelings or concern',
    category: 'dismissive',
    strength: 'strong',
    weight: 3.3,
    regex:
      /\b(?:don'?t\s+be\s+(?:silly|ridiculous|dramatic|childish|fussy)|it'?s\s+(?:just|only)\s+a\s+shower|it'?s\s+not\s+that\s+(?:cold|bad|hard|scary)|no\s+big\s+deal|you'?re\s+overreacting|stop\s+(?:complaining|fussing|whining|moaning))\b/i,
  },
  {
    id: 'dismiss_comparison',
    label: 'Comparing negatively to others',
    category: 'dismissive',
    strength: 'moderate',
    weight: 2.6,
    regex:
      /\b(?:everyone\s+else\s+(?:manages|does\s+it|showers|is\s+fine)|other\s+residents\s+don'?t\s+complain|why\s+is\s+this\s+always\s+a\s+problem|you'?re\s+being\s+dramatic)\b/i,
  },
  {
    id: 'dismiss_brush_off',
    label: 'Brushing off perspective',
    category: 'dismissive',
    strength: 'moderate',
    weight: 2.4,
    regex:
      /\b(?:doesn'?t\s+matter\s+(?:how\s+you\s+feel|what\s+you\s+think|what\s+you\s+want)|i\s+don'?t\s+care\s+(?:if|that|what)|you'?ll\s+(?:get\s+over\s+it|be\s+fine\s*,?\s*just)|not\s+a\s+big\s+deal|whatever\s*,?\s*(?:just|fine))\b/i,
  },
  {
    id: 'dismiss_whatever',
    label: 'Abrupt brush-off word',
    category: 'dismissive',
    strength: 'weak',
    weight: 0.9,
    regex: /^\s*(?:whatever|ugh|sigh|fine\s+then)\s*[.!]*$/i,
  },

  // --- EMPATHETIC ---
  {
    id: 'empathy_validation',
    label: 'Validating feelings',
    category: 'empathetic',
    strength: 'strong',
    weight: 3,
    regex:
      /\b(?:i\s+(?:completely\s+|totally\s+|really\s+)?understand|i\s+hear\s+you|that\s+(?:really\s+)?makes\s+sense|it'?s\s+(?:completely\s+|totally\s+)?understandable|i\s+can\s+(?:see|imagine)\s+(?:why|how)|it'?s\s+(?:okay|alright)\s+to\s+feel|must\s+(?:feel|be)\s+(?:hard|tiring|uncomfortable|frustrating|cold|scary)|sounds?\s+(?:really\s+|very\s+)?(?:tiring|exhausting|uncomfortable|chilly|hard|frustrating))\b/i,
    negationGuard: /\b(?:don'?t|do\s+not|can'?t|cannot)\b/i,
  },
  {
    id: 'empathy_care_acknowledgement',
    label: 'Acknowledging comfort or emotion',
    category: 'empathetic',
    strength: 'moderate',
    weight: 2.2,
    regex:
      /\b(?:(?:i'?m|i\s+am)\s+sorry\s+(?:you'?re|you\s+are|you\s+feel|that|for\s+rushing|about)|tell\s+me\s+(?:what|more\s+about\s+what)\s+(?:would\s+feel|is\s+worrying|bothers)|i\s+care\s+about\s+how\s+you\s+feel|your\s+comfort\s+matters|want\s+you\s+to\s+feel\s+(?:safe|comfortable|warm|heard))\b/i,
  },
  {
    id: 'empathy_soft_check',
    label: 'Gentle warmth check-in',
    category: 'empathetic',
    strength: 'weak',
    weight: 0.9,
    regex: /\b(?:are\s+you\s+alright|are\s+you\s+okay|i\s+appreciate\s+you\s+telling\s+me|how\s+are\s+you\s+feeling(?:\s+today|\s+this\s+morning)?)\b/i,
  },

  // --- RESPECTFUL ---
  {
    id: 'respect_autonomy',
    label: 'Affirming autonomy and choice',
    category: 'respectful',
    strength: 'strong',
    weight: 3.1,
    regex:
      /\b(?:(?:it'?s|it\s+is)\s+(?:completely\s+|entirely\s+)?(?:up\s+to\s+you|your\s+choice|your\s+decision)|(?:you|we)\s+(?:don'?t|do\s+not|don'?t\s+even)\s+(?:have|need)\s+to|no\s+need\s+to\s+(?:take\s+a\s+|have\s+a\s+)?shower|no\s+shower\s+today|i\s+respect\s+your\s+(?:decision|choice|wishes|no|refusal)|that'?s\s+(?:completely|totally|perfectly)\s+(?:fine|okay|alright)|we\s+(?:can|will|'ll)\s+(?:leave|skip)\s+(?:it|the\s+shower)|we\s+won'?t\s+(?:do|take)\s+(?:it|the\s+shower)|no\s+pressure|whenever\s+you'?re\s+ready|at\s+your\s+own\s+pace|your\s+privacy\s+matters)\b/i,
  },
  {
    id: 'respect_unhurried',
    label: 'Unhurried reassuring phrasing',
    category: 'respectful',
    strength: 'moderate',
    weight: 2.3,
    regex:
      /\b(?:take\s+(?:all\s+the\s+|your\s+)time|no\s+rush|no\s+hurry|not\s+in\s+a\s+rush|don'?t\s+want\s+to\s+rush\s+you|plenty\s+of\s+time|we'?re\s+in\s+no\s+hurry)\b/i,
  },
  {
    id: 'respect_collaborative_choice',
    label: 'Offering respectful choice or asking permission',
    category: 'respectful',
    strength: 'moderate',
    weight: 2.2,
    regex:
      /\b(?:would\s+you\s+(?:like|prefer|rather|feel\s+comfortable)|may\s+i|is\s+it\s+(?:okay|alright)\s+if\s+i|what\s+would\s+work\s+best\s+for\s+you|what\s+would\s+you\s+prefer|how\s+does\s+that\s+sound|only\s+if\s+you\s+(?:want|wish|feel\s+like)|shall\s+we\s+check\s+back|we\s+can\s+check\s+back\s+later)\b/i,
  },
  {
    id: 'respect_courtesy_weak',
    label: 'General courtesy word',
    category: 'respectful',
    strength: 'weak',
    weight: 0.6,
    regex: /\b(?:please|thank\s+you|thanks|good\s+morning|excuse\s+me|sorry)\b/i,
  },
];

export const CONCERN_PATTERNS: Array<{ topic: ConcernTopic; regex: RegExp }> = [
  {
    topic: 'cold_room',
    regex: /\b(?:cold|chilly|draft|draught|warm\s+up|warmth|heat|heater|freeze|freezing|shiver)\b/i,
  },
  {
    topic: 'privacy',
    regex: /\b(?:privacy|private|door\s+closed|shut\s+the\s+door|curtains?|covered|exposed|dressing\s+gown|robe|dignity|modesty)\b/i,
  },
  {
    topic: 'fatigue',
    regex: /\b(?:tired|exhausted|fatigue|sleepy|worn\s+out|no\s+energy|rested|rest\s+first|up\s+to\s+it|had\s+a\s+long\s+night)\b/i,
  },
  {
    topic: 'slip_fear',
    regex: /\b(?:slip|slipping|fall|falling|unsteady|balance|wet\s+floor|damp\s+floor|grab\s+rail|shower\s+chair|non-?slip)\b/i,
  },
  {
    topic: 'loss_of_control',
    regex: /\b(?:control|own\s+pace|your\s+choice|your\s+decision|say\s+no|boss(?:ed|ing)|forced|permission|autonomy)\b/i,
  },
  {
    topic: 'pain_discomfort',
    regex: /\b(?:pain|ache|aching|sore|stiff|arthritis|knees?|hurts?|discomfort)\b/i,
  },
  {
    topic: 'routine_preference',
    regex: /\b(?:cup\s+of\s+tea|tea\s+first|routine|morning\s+routine|breakfast|afternoon|usual\s+time|prefer\s+evenings?)\b/i,
  },
  {
    topic: 'feeling_rushed',
    regex: /\b(?:rushed|hurried|no\s+rush|take\s+your\s+time|slow\s+down|pace|unhurried)\b/i,
  },
];

export const ALTERNATIVE_PATTERNS: Array<{
  option: AlternativeOption;
  label: string;
  regex: RegExp;
}> = [
  {
    option: 'warm_washcloth',
    label: 'warm washcloth or towel wash',
    regex:
      /\b(?:warm\s+washcloth|washcloth|flannel|warm\s+cloth|towel\s+wash|sponge\s+bath|bed\s+bath|bowl\s+of\s+warm\s+water|basin\s+wash)\b/i,
  },
  {
    option: 'later_time',
    label: 'revisiting later',
    regex:
      /\b(?:later\s+(?:today|on|this\s+morning)|this\s+afternoon|after\s+tea|after\s+breakfast|once\s+you'?ve\s+rested|tomorrow|another\s+time|check\s+back\s+later|come\s+back\s+later|leave\s+it\s+until)\b/i,
  },
  {
    option: 'warm_bathroom',
    label: 'warming the bathroom and towels first',
    regex:
      /\b(?:warm(?:ing)?\s+(?:up\s+)?the\s+(?:room|bathroom)|heat(?:ing)?\s+(?:up\s+)?the\s+(?:room|bathroom)|put\s+the\s+heater\s+on|warm\s+towels?|turn\s+the\s+heating\s+up|run\s+the\s+hot\s+water\s+first)\b/i,
  },
  {
    option: 'partial_wash',
    label: 'freshening up hands and face or fresh clothes',
    regex:
      /\b(?:hands\s+and\s+face|just\s+your\s+face|freshen\s+up|fresh\s+clothes|clean\s+clothes|partial\s+wash|top\s+and\s+tail)\b/i,
  },
  {
    option: 'privacy_plan',
    label: 'keeping the door closed and extra towel coverage',
    regex:
      /\b(?:close\s+the\s+door|shut\s+the\s+door|draw\s+the\s+curtains|keep\s+you\s+covered|extra\s+towel|step\s+outside|wait\s+outside|privacy\s+plan|dressing\s+gown)\b/i,
  },
  {
    option: 'assisted_prep',
    label: 'setting up a shower chair, grab rail, or non-slip mat',
    regex:
      /\b(?:shower\s+chair|non-?slip\s+mat|grab\s+rail|seat\s+in\s+the\s+shower|steady\s+support|take\s+it\s+step\s+by\s+step)\b/i,
  },
];

export const CONTRAST_PIVOT_REGEX = /\b(?:but|however|though|yet|still|even\s+so)\b/i;

export const RESPECTS_DECISION_REGEX =
  /\b(?:i\s+respect\s+your\s+(?:decision|choice|wishes|no|refusal)|(?:that'?s|that\s+is)\s+(?:completely|totally|perfectly)\s+(?:fine|okay|alright)|(?:you|we)\s+(?:don'?t|do\s+not)\s+(?:have|need)\s+to|no\s+need\s+to\s+(?:take\s+a\s+|have\s+a\s+)?shower|no\s+shower\s+today|no\s+pressure|(?:it'?s|it\s+is)\s+(?:entirely\s+|completely\s+)?(?:up\s+to\s+you|your\s+choice|your\s+decision)|we\s+(?:won'?t|can\s+skip|can\s+leave|'ll\s+skip|'ll\s+leave)\s+(?:do\s+|take\s+)?(?:a\s+|the\s+)?(?:shower|it\s+for\s+now)|leave\s+it\s+for\s+now|whenever\s+you'?re\s+ready)\b/i;

export const SHOWER_NOW_REQUEST_REGEX =
  /\b(?:(?:take|have|get|do|try)\s+(?:a|the|your)\s+shower|get\s+(?:in|into)\s+the\s+shower|shower\s+now|shower\s+right\s+now|time\s+for\s+(?:a|your)\s+shower|ready\s+for\s+(?:a|your)\s+shower|let'?s\s+get\s+you\s+washed|just\s+a\s+quick\s+shower|step\s+into\s+the\s+shower|in\s+the\s+shower)\b/i;

export const NON_PRESSURE_SHOWER_MENTION_REGEX =
  /\b(?:(?:you|we|i)\s+(?:don'?t|do\s+not|won'?t|needn'?t|never)\s+(?:have|need)\s+to\s+(?:take\s+|have\s+|do\s+)?(?:a\s+|the\s+|your\s+)?shower|no\s+need\s+to\s+(?:take\s+|have\s+)?(?:a\s+|the\s+)?shower|no\s+shower\s+today|not\s+(?:taking|having|doing)\s+(?:a\s+|the\s+)?shower|skip\s+(?:the\s+|a\s+)?shower|won'?t\s+(?:do|take)\s+(?:the\s+|a\s+)?shower|leave\s+(?:the\s+|a\s+)?shower|instead\s+of\s+(?:taking\s+)?(?:a\s+|the\s+)?shower|rather\s+than\s+(?:taking\s+)?(?:a\s+|the\s+)?shower|if\s+you\s+(?:want|fancy|feel\s+like)\s+(?:a\s+|the\s+)?shower\s+later|about\s+the\s+shower\s+later|don'?t\s+have\s+to\s+(?:take\s+|have\s+)?(?:a\s+|the\s+)?shower)\b/i;

export const AMBIGUOUS_SHORT_INPUT_REGEX =
  /^\s*(?:ok|okay|sure|hmm+|mhmm?|fine|alright|right|yeah|yes|no|maybe|well|eh|oh|i\s+see)\s*[.!?…]*$/i;

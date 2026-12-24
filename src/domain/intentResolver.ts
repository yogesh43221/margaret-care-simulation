export type ConversationalIntent =
  | 'greeting_checkin'
  | 'meal_lunch'
  | 'meal_breakfast_tea'
  | 'current_activity'
  | 'why_chilly'
  | 'why_tired'
  | 'why_reluctant'
  | 'health_knees'
  | 'background_library'
  | 'preferences_question'
  | 'follow_up';

export interface IntentMatch {
  intent: ConversationalIntent;
  topic: string;
}

const INTENT_RULES: Array<{
  intent: ConversationalIntent;
  topic: string;
  regex: RegExp;
}> = [
  {
    intent: 'meal_lunch',
    topic: 'lunch',
    regex:
      /\b(?:lunch|lunchtime|dinner\s+yet|had\s+(?:anything\s+to\s+)?eat(?:en)?|have\s+you\s+eaten|did\s+(?:you|u)\s+(?:have|had|eat|get)\s+(?:your\s+)?(?:lunch|food|meal)|hungry)\b/i,
  },
  {
    intent: 'meal_breakfast_tea',
    topic: 'breakfast_tea',
    regex:
      /\b(?:breakfast|morning\s+meal|cup\s+of\s+tea|cuppa|fancy\s+(?:a\s+)?tea|like\s+(?:a\s+)?tea|want\s+(?:a\s+)?(?:tea|drink|coffee|water)|had\s+(?:a\s+)?drink|thirsty)\b/i,
  },
  {
    intent: 'current_activity',
    topic: 'activity',
    regex:
      /\b(?:what\s+(?:are|r)\s+(?:you|u)\s+(?:up\s+to|doing)|what\s+have\s+you\s+been\s+(?:doing|up\s+to)|keeping\s+busy|what\s+(?:are|r)\s+(?:you|u)\s+reading|good\s+book|that\s+book|paperback|watching\s+the\s+birds|what'?s\s+in\s+your\s+hand)\b/i,
  },
  {
    intent: 'why_chilly',
    topic: 'cold_room',
    regex:
      /\b(?:why\s+(?:are\s+)?(?:you|u)\s+(?:feeling\s+|so\s+)?(?:chilly|cold|freezing)|why\s+is\s+(?:it|the\s+bathroom|the\s+room)\s+(?:so\s+)?(?:chilly|cold|draughty|drafty)|why\s+(?:so\s+)?(?:chilly|cold)|what\s+makes\s+(?:you|it)\s+(?:feel\s+)?(?:so\s+)?(?:chilly|cold)|how\s+cold\s+is\s+(?:it|the\s+bathroom)|is\s+(?:it|the\s+bathroom)\s+(?:still\s+)?(?:chilly|cold))\b/i,
  },
  {
    intent: 'why_tired',
    topic: 'fatigue',
    regex:
      /\b(?:why\s+(?:are\s+)?(?:you|u)\s+(?:feeling\s+|so\s+)?(?:tired|exhausted|sleepy|worn\s+out)|did\s+(?:you|u)\s+sleep|sleep\s+(?:well|alright|okay)|rough\s+night|bad\s+night|long\s+night)\b/i,
  },
  {
    intent: 'why_reluctant',
    topic: 'reluctant',
    regex:
      /\b(?:why\s+(?:don'?t|do\s+not|aren'?t|won'?t)\s+(?:you|u)\s+(?:want|fancy|feel\s+up\s+to)\s+(?:a\s+|the\s+)?shower|what\s+(?:is\s+|'s\s+)?(?:putting\s+you\s+off|worrying\s+you|stopping\s+you|holding\s+you\s+back)|why\s+not\s+(?:a\s+)?shower|what\s+about\s+the\s+shower\s+bothers)\b/i,
  },
  {
    intent: 'health_knees',
    topic: 'knees',
    regex:
      /\b(?:how\s+(?:are|is)\s+(?:your\s+)?(?:knees?|joints?|arthritis|legs?|mobility)|do\s+your\s+knees?\s+(?:hurt|ache)|are\s+(?:you|u)\s+in\s+(?:any\s+)?pain|feeling\s+sore|any\s+aches?)\b/i,
  },
  {
    intent: 'background_library',
    topic: 'library',
    regex:
      /\b(?:librarian|library|tell\s+me\s+(?:a\s+bit\s+)?about\s+yourself|what\s+did\s+you\s+used?\s+to\s+do|your\s+job|your\s+work|retired)\b/i,
  },
  {
    intent: 'preferences_question',
    topic: 'preferences',
    regex:
      /\b(?:what\s+would\s+(?:help|make\s+it\s+(?:better|easier|more\s+comfortable)|you\s+prefer|you\s+like)|how\s+can\s+i\s+help|what\s+do\s+you\s+prefer|what\s+usually\s+helps|anything\s+i\s+can\s+(?:do|get|bring)\s+(?:for\s+)?(?:you|u))\b/i,
  },
  {
    intent: 'follow_up',
    topic: 'follow_up',
    regex:
      /^\s*(?:why\s*(?:is\s+that|so|\?)|and\s+why\s*(?:is\s+that|so|\?)|how\s+so\??|how\s+come\??|tell\s+me\s+more\b.*|really\??|what\s+do\s+you\s+mean\b.*|and\s+then\??|what\s+else\??|go\s+on\b.*|like\s+what\??|why\s+did\s+that\s+happen\??|can\s+you\s+explain\b.*|oh\s+really\??)\s*[.!?…]*$/i,
  },
  {
    intent: 'greeting_checkin',
    topic: 'greeting',
    regex:
      /^\s*(?:hi|hey|hello|good\s+morning|morning|alright)\s*(?:margaret)?[,!.\s]*(?:how\s+(?:are|r)\s+(?:you|u)(?:\s+(?:doing|feeling))?(?:\s+today|\s+this\s+morning)?)?\s*[.!?…]*$/i,
  },
];

const FOLLOW_UP_PHRASE_REGEX =
  /\b(?:tell\s+me\s+more|why\s+is\s+that|how\s+come|what\s+do\s+you\s+mean|can\s+you\s+explain\s+(?:that|more)|why\s+does\s+that\s+happen)\b/i;

export const TOPIC_LABELS: Record<string, string> = {
  cold_room: 'the chilly bathroom',
  fatigue: 'feeling tired after last night',
  activity: 'my book by the window',
  lunch: 'lunch and my morning routine',
  breakfast_tea: 'breakfast and a cup of tea',
  knees: 'my knees and joints',
  library: 'my time at the library',
  reluctant: 'why I am putting off the shower',
  preferences: 'what helps me feel comfortable',
};

/**
 * Resolves one or more specific conversational intents from the student's message.
 * Keeps multi-part casual messages (e.g., "Hey, what are you doing, did u had lunch?")
 * intact by returning every substantive intent matched in order of appearance.
 */
export function resolveConversationalIntents(input: string): IntentMatch[] {
  const cleaned = input.trim();
  if (!cleaned) {
    return [];
  }

  const substantiveMatches: IntentMatch[] = [];
  let greetingMatch: IntentMatch | null = null;
  let followUpMatch: IntentMatch | null = null;

  for (const rule of INTENT_RULES) {
    if (!rule.regex.test(cleaned)) {
      continue;
    }
    if (rule.intent === 'greeting_checkin') {
      greetingMatch = { intent: rule.intent, topic: rule.topic };
    } else if (rule.intent === 'follow_up') {
      followUpMatch = { intent: rule.intent, topic: rule.topic };
    } else {
      substantiveMatches.push({ intent: rule.intent, topic: rule.topic });
    }
  }

  if (substantiveMatches.length > 0) {
    // Order multi-intent answers naturally by where each topic appears in the sentence.
    return substantiveMatches;
  }

  if (followUpMatch || FOLLOW_UP_PHRASE_REGEX.test(cleaned)) {
    return [{ intent: 'follow_up', topic: 'follow_up' }];
  }

  if (greetingMatch) {
    return [greetingMatch];
  }

  return [];
}

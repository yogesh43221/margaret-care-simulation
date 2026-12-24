import type { ConcernTopic, ConsentState } from '../types/conversation.ts';

export interface MargaretDailyContext {
  timeOfDay: string;
  breakfast: string;
  lunchTime: string;
  drinkStatus: string;
  currentActivity: string;
  sleepLastNight: string;
  bathroomReason: string;
}

export interface MargaretProfile {
  name: string;
  age: number;
  pronouns: string;
  formerOccupation: string;
  setting: string;
  mobilityAndHealth: string;
  communicationStyle: string;
  preferences: string[];
  dailyContext: MargaretDailyContext;
  initialConcerns: ConcernTopic[];
  initialConsentState: ConsentState;
  openingLine: string;
  openingDialogueId: string;
  scenarioBriefing: string;
  learningObjectives: string[];
  ruleBasedDisclaimer: string;
  speechPrivacyNotice: string;
  distressSupportNotice: string;
}

export const MARGARET_PROFILE: MargaretProfile = {
  name: 'Margaret Evans',
  age: 82,
  pronouns: 'she / her',
  formerOccupation: 'Retired community librarian',
  setting: 'Morning personal care check-in in a residential care home',
  mobilityAndHealth:
    'Mild osteoarthritis in both knees, prefers unhurried movement and steady support on damp floors. Cognitively alert and values making her own decisions.',
  communicationStyle:
    'Polite, observant, and direct when feeling pressured. Responds well to warmth, clear explanations, privacy, and genuine choices.',
  preferences: [
    'Likes to keep her bedroom door closed and curtains drawn for privacy.',
    'Dislikes cold bathrooms and sudden changes of plan.',
    'Prefers being asked rather than told, especially about personal care.',
    'Usually enjoys a warm cup of tea before deciding how to pace her morning.',
  ],
  dailyContext: {
    timeOfDay: 'mid-morning (around ten o’clock)',
    breakfast: 'a slice of toast and marmalade around eight o’clock',
    lunchTime: 'half past twelve',
    drinkStatus: 'still waiting on a mid-morning cup of tea',
    currentActivity:
      'sitting quietly by the window with a mystery paperback and watching the birds in the garden',
    sleepLastNight: 'a light, broken night’s sleep',
    bathroomReason:
      'there is a draught in the bathroom that chills the tiles and goes straight into her osteoarthritic knees',
  },
  initialConcerns: ['cold_room', 'privacy', 'fatigue'],
  initialConsentState: 'reluctant',
  openingDialogueId: 'opening_reluctant_01',
  openingLine:
    "Good morning. Oh, if you've come about the shower again, I really don't feel up to it right now. I'm tired and that bathroom always feels so chilly.",
  scenarioBriefing:
    'You are visiting Margaret, a fictional 82-year-old resident, during a morning personal-care check-in. She has expressed reluctance about taking a shower. Your aim is to hold a calm, respectful, person-centred conversation that listens to her concerns, honours her dignity and consent, and explores comfortable options without pressure. Respecting a refusal is a completely valid and positive outcome.',
  learningObjectives: [
    'Use calm, empathetic, and respectful language without rushing or lecturing.',
    'Acknowledge Margaret’s stated concerns (such as cold, fatigue, privacy, or safety).',
    'Respect refusals as valid decisions rather than obstacles to overcome.',
    'Offer realistic, autonomy-preserving alternatives when appropriate.',
    'Recognise personal distress cues and pause to seek trainer support when needed.',
  ],
  ruleBasedDisclaimer:
    'Margaret’s conversation responses are generated via a server-side Gemini model grounded in her fictional profile and session memory, while student distress checks, refusal and consent safeguards, safe fallback replies, and formative feedback remain strictly deterministic and independent of the model. Feedback is qualitative guidance for trainer discussion — not clinical grading or genuine emotional understanding.',
  speechPrivacyNotice:
    'Voice input uses your browser’s built-in SpeechRecognition API when available. Depending on your browser, audio may be processed by the browser provider’s speech service and is not guaranteed to remain offline. Text input is always available.',
  distressSupportNotice:
    'This simulation has been paused to protect your wellbeing. This tool does not provide psychological diagnosis or counselling. Please step away from the screen and speak with your trainer, supervisor, or designated support contact before deciding how to continue.',
};

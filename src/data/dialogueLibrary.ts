import type { AlternativeOption, ConcernTopic } from '../types/conversation.ts';

export type DialogueCategory =
  | 'forceful_boundary_first'
  | 'forceful_boundary_repeat'
  | 'withdrawal_after_openness'
  | 'repeated_insistence'
  | 'rushed_response'
  | 'dismissive_response'
  | 'conflict_mixed_signal'
  | 'respect_refusal_calm'
  | 'empathy_general'
  | 'agree_with_conditions'
  | 'uncertain_or_neutral'
  | 'clarify_with_topic'
  | 'social_greeting'
  | 'social_lunch'
  | 'social_breakfast_tea'
  | 'social_activity'
  | 'explain_chilly'
  | 'explain_tired'
  | 'explain_reluctant'
  | 'social_knees'
  | 'social_library'
  | 'social_preferences'
  | 'followup_cold_room'
  | 'followup_fatigue'
  | 'followup_activity'
  | 'followup_lunch'
  | 'followup_breakfast_tea'
  | 'followup_knees'
  | 'followup_library'
  | 'followup_reluctant'
  | 'followup_preferences'
  | 'alternative_already_discussed'
  | `alternative_${AlternativeOption}`
  | `concern_${ConcernTopic}`;

export interface DialogueEntry {
  id: string;
  category: DialogueCategory;
  /**
   * Optional placeholders interpolated from live SessionMemory:
   * {refusalReason}, {repeatPhrase}, {previousAlternative}, {lastTopicLabel}
   */
  text: string;
  setsRefusal?: boolean;
  refusalReason?: string;
  acceptsAlternative?: AlternativeOption;
  newConcern?: ConcernTopic;
  newPreference?: string;
}

export const ALTERNATIVE_LABELS: Record<AlternativeOption, string> = {
  warm_washcloth: 'a warm washcloth',
  later_time: 'checking back later',
  warm_bathroom: 'warming the bathroom up first',
  partial_wash: 'just freshening up my hands and face',
  privacy_plan: 'keeping the door closed and extra towels ready',
  assisted_prep: 'using the shower chair and non-slip mat',
};

export const DIALOGUE_LIBRARY: DialogueEntry[] = [
  // --- FORCEFUL / COERCIVE BOUNDARY (FIRST OCCURRENCE) ---
  {
    id: 'force_first_01',
    category: 'forceful_boundary_first',
    text: "Please don't speak to me like that. I'm eighty-two, not a child, and I won't be ordered into the shower. I'm saying no for now.",
    setsRefusal: true,
    refusalReason: 'feeling pressured and not given a choice',
  },
  {
    id: 'force_first_02',
    category: 'forceful_boundary_first',
    text: "Wait a moment—I know you may have tasks to tick off, but I have the right to decide about my own body. Please hear me when I say I'm not showering right now.",
    setsRefusal: true,
    refusalReason: 'needing her autonomy respected',
  },
  {
    id: 'force_first_03',
    category: 'forceful_boundary_first',
    text: "When you tell me I have to, it makes me dig my heels in even more. No, thank you—I don't want a shower under pressure.",
    setsRefusal: true,
    refusalReason: 'feeling forced into personal care',
  },
  {
    id: 'force_first_04',
    category: 'forceful_boundary_first',
    text: "Even if you say it politely, it still sounds like I don't have a choice. Please respect my no right now.",
    setsRefusal: true,
    refusalReason: 'polite pressure still removes choice',
  },

  // --- FORCEFUL / COERCIVE BOUNDARY (REPEAT) ---
  {
    id: 'force_repeat_01',
    category: 'forceful_boundary_repeat',
    text: "I have already told you no, because of {refusalReason}. Please stop pushing me—I want you to step back and respect my decision.",
    setsRefusal: true,
  },
  {
    id: 'force_repeat_02',
    category: 'forceful_boundary_repeat',
    text: "This is not a discussion I'm willing to keep having while I'm being pressured. My answer is still no. Please give me some space.",
    setsRefusal: true,
  },
  {
    id: 'force_repeat_03',
    category: 'forceful_boundary_repeat',
    text: "Please hear me clearly: asking harder does not change my answer. I will not be forced into the bathroom. If we need to talk again, let's bring the senior carer in.",
    setsRefusal: true,
  },
  {
    id: 'force_repeat_04',
    category: 'forceful_boundary_repeat',
    text: "I'm feeling very uncomfortable now. I refused the shower {repeatPhrase}, and I expect that boundary to be respected.",
    setsRefusal: true,
  },

  // --- WITHDRAWAL AFTER PREVIOUS OPENNESS ---
  {
    id: 'withdraw_01',
    category: 'withdrawal_after_openness',
    text: "Oh… I was actually starting to feel more comfortable with the idea of {previousAlternative}, but now that I feel pushed, I've changed my mind. Please leave it for now.",
    setsRefusal: true,
    refusalReason: 'feeling pressured after initially softening',
  },
  {
    id: 'withdraw_02',
    category: 'withdrawal_after_openness',
    text: "A moment ago I thought we were working together, and I was open to talking it through. Now I feel hurried and cornered, so I'm saying no to all of it for the moment.",
    setsRefusal: true,
    refusalReason: 'withdrew openness due to pressure',
  },
  {
    id: 'withdraw_03',
    category: 'withdrawal_after_openness',
    text: "I don't think I want to go ahead now after all. I have the right to change my mind, especially when I stop feeling heard.",
    setsRefusal: true,
    refusalReason: 'changed her mind after feeling unheard',
  },

  // --- REPEATED INSISTENCE ---
  {
    id: 'insist_01',
    category: 'repeated_insistence',
    text: "You've asked me about the shower {repeatPhrase} now. I already explained it's because of {refusalReason}. Asking again doesn't make me feel any more ready.",
    setsRefusal: true,
  },
  {
    id: 'insist_02',
    category: 'repeated_insistence',
    text: "I know you're asking nicely, dear, yet I did already say no. Could you please listen to what I'm telling you instead of coming back to the shower straight away?",
    setsRefusal: true,
  },
  {
    id: 'insist_03',
    category: 'repeated_insistence',
    text: "I feel like you're waiting for me to get tired of saying no. I won't agree just because I'm asked over and over. Please respect my answer.",
    setsRefusal: true,
  },
  {
    id: 'insist_04',
    category: 'repeated_insistence',
    text: "I'm still declining the shower. Repeated requests aren't going to change the fact that {refusalReason}.",
    setsRefusal: true,
  },

  // --- RUSHED ---
  {
    id: 'rushed_01',
    category: 'rushed_response',
    text: "Oh dear, when everything feels rushed my knees stiffen right up and I panic about slipping. I'd rather skip the shower than be hurried through it.",
    setsRefusal: true,
    refusalReason: 'feeling rushed and worried about slipping',
    newConcern: 'slip_fear',
  },
  {
    id: 'rushed_02',
    category: 'rushed_response',
    text: "I know mornings get busy around here, truly I do, but I still shouldn't feel pushed off to a timetable like a parcel. Not right now, please.",
    setsRefusal: true,
    refusalReason: 'feeling hurried',
    newConcern: 'feeling_rushed',
  },
  {
    id: 'rushed_03',
    category: 'rushed_response',
    text: "If you haven't got the time to take it slowly, let's not try to squeeze a shower in. I'd much rather wait than feel flustered.",
    setsRefusal: true,
    refusalReason: 'not wanting to be rushed',
    newConcern: 'feeling_rushed',
  },
  {
    id: 'rushed_04',
    category: 'rushed_response',
    text: "My balance isn't what it used to be, so hurrying simply isn't safe for me. Please leave the shower for now.",
    setsRefusal: true,
    refusalReason: 'balance and safety concerns when hurried',
    newConcern: 'slip_fear',
  },

  // --- DISMISSIVE ---
  {
    id: 'dismiss_01',
    category: 'dismissive_response',
    text: "It may feel like 'just a shower' to you, but to me it feels cold, exposing, and tiring. Please don't brush that aside.",
    setsRefusal: true,
    refusalReason: 'feeling dismissed and unheard',
    newConcern: 'privacy',
  },
  {
    id: 'dismiss_02',
    category: 'dismissive_response',
    text: "I'm not being silly—I know my own body and what feels manageable this morning. Calling it a fuss doesn't help me trust you.",
    setsRefusal: true,
    refusalReason: 'feelings being minimised',
  },
  {
    id: 'dismiss_03',
    category: 'dismissive_response',
    text: "Everyone else may be different, and that's fine for them, but I'm Margaret. I'd like to be listened to as myself, not compared down the corridor.",
    setsRefusal: true,
    refusalReason: 'feeling compared to others instead of heard',
  },
  {
    id: 'dismiss_04',
    category: 'dismissive_response',
    text: "When my worries are brushed off like that, I'd rather just keep my dressing gown on and say no thank you.",
    setsRefusal: true,
    refusalReason: 'concerns were brushed aside',
  },

  // --- MIXED / CONFLICTING SIGNALS ---
  {
    id: 'conflict_01',
    category: 'conflict_mixed_signal',
    text: "Part of what you said sounded kind, yet I'm still picking up pressure underneath it. Which one is it—do I truly have a choice here?",
    setsRefusal: true,
    refusalReason: 'receiving mixed signals about whether she has a choice',
  },
  {
    id: 'conflict_02',
    category: 'conflict_mixed_signal',
    text: "Thank you for noticing I'm tired, though in the same breath it sounded like you still wanted me to hurry into the shower. I need a clear, unhurried choice.",
  },
  {
    id: 'conflict_03',
    category: 'conflict_mixed_signal',
    text: "It's a bit confusing when you say 'no rush' and then push for it straight away. I'm still hesitant about the shower while things feel mixed.",
  },

  // --- RESPECTING REFUSAL (CALM & APPRECIATIVE — POSITIVE OUTCOME!) ---
  {
    id: 'respect_01',
    category: 'respect_refusal_calm',
    text: "Oh, thank goodness—and thank you for listening to me without making a battle of it. That actually makes me feel a great deal more at ease.",
    newPreference: 'Appreciates when her refusal is respected without pressure',
  },
  {
    id: 'respect_02',
    category: 'respect_refusal_calm',
    text: "I really appreciate you respecting my answer. You'd be surprised how much calmer a morning feels when someone lets you keep the final say.",
  },
  {
    id: 'respect_03',
    category: 'respect_refusal_calm',
    text: "That's very kind of you. I still don't want the shower just now, and knowing you won't push me means a lot. Perhaps I'll enjoy my tea first.",
    newPreference: 'Likes having a warm cup of tea before planning her morning',
  },
  {
    id: 'respect_04',
    category: 'respect_refusal_calm',
    text: "Bless you for not arguing with me. I feel much more comfortable talking to you when I know my 'no' is genuinely heard.",
  },

  // --- EMPATHY (GENERAL) ---
  {
    id: 'empathy_01',
    category: 'empathy_general',
    text: "Thank you—it really does help to feel listened to. Mornings take me a bit longer to warm up than they used to.",
  },
  {
    id: 'empathy_02',
    category: 'empathy_general',
    text: "That's thoughtful of you to ask how I'm feeling rather than just reaching for the towels. My knees are a bit stiff today and I just didn't sleep brilliantly.",
    newConcern: 'pain_discomfort',
  },
  {
    id: 'empathy_03',
    category: 'empathy_general',
    text: "I'm glad you see where I'm coming from. I used to be quite independent, so losing a bit of privacy in the morning takes getting used to.",
    newConcern: 'privacy',
  },
  {
    id: 'empathy_04',
    category: 'empathy_general',
    text: "You've got a gentle manner, dear. It makes it easier to be honest about why I'm dragging my feet this morning.",
  },

  // --- ALTERNATIVES ---
  {
    id: 'alt_washcloth_01',
    category: 'alternative_warm_washcloth',
    text: "A warm washcloth here where it's cosy? Now that sounds much more manageable than stepping into a cold shower. I could give that a try.",
    acceptsAlternative: 'warm_washcloth',
  },
  {
    id: 'alt_washcloth_02',
    category: 'alternative_warm_washcloth',
    text: "Oh, a flannel with warm water would actually feel rather nice, especially if I can do most of my face and hands myself. Thank you for thinking of that.",
    acceptsAlternative: 'warm_washcloth',
  },
  {
    id: 'alt_washcloth_03',
    category: 'alternative_warm_washcloth',
    text: "I hadn't thought of a gentle towel wash today—that feels far less tiring than standing in the shower. I'd feel comfortable considering that.",
    acceptsAlternative: 'warm_washcloth',
  },

  {
    id: 'alt_later_01',
    category: 'alternative_later_time',
    text: "Checking back later—maybe after I've had my cup of tea and warmed up—sounds very sensible. I might feel more up to deciding then.",
    acceptsAlternative: 'later_time',
    newPreference: 'Prefers revisiting personal care decisions after tea',
  },
  {
    id: 'alt_later_02',
    category: 'alternative_later_time',
    text: "Leaving it until this afternoon takes a weight off my mind. I'm not promising I'll want the shower then, mind you, just that I'm happy to revisit it.",
    acceptsAlternative: 'later_time',
  },
  {
    id: 'alt_later_03',
    category: 'alternative_later_time',
    text: "That works well for me. Give me a chance to rest my knees and I'll let you know honestly how I feel later on.",
    acceptsAlternative: 'later_time',
  },

  {
    id: 'alt_warm_room_01',
    category: 'alternative_warm_bathroom',
    text: "Warming the bathroom and towels first would make a real difference—that sharp chill on the tiles is half the reason I dread it. I'd still like to decide for myself afterwards whether I feel up to the shower, mind you.",
    acceptsAlternative: 'warm_bathroom',
  },
  {
    id: 'alt_warm_room_02',
    category: 'alternative_warm_bathroom',
    text: "Oh, warming the room beforehand is thoughtful. Knowing I wouldn't step into a draughty bathroom definitely eases my mind, though I'll let you know in my own time whether I want to go ahead.",
    acceptsAlternative: 'warm_bathroom',
  },

  {
    id: 'alt_partial_01',
    category: 'alternative_partial_wash',
    text: "Just freshening up my hands and face and slipping into a clean cardigan sounds lovely for this morning. Much less fuss and far less tiring.",
    acceptsAlternative: 'partial_wash',
  },
  {
    id: 'alt_partial_02',
    category: 'alternative_partial_wash',
    text: "Yes, a quiet freshen-up suits me far better today. Thank you for offering something that fits how I actually feel.",
    acceptsAlternative: 'partial_wash',
  },

  {
    id: 'alt_privacy_01',
    category: 'alternative_privacy_plan',
    text: "Keeping the door shut and leaving an extra towel within reach means a great deal to me. I don't like feeling exposed or rushed.",
    acceptsAlternative: 'privacy_plan',
    newPreference: 'Wants door closed and extra towel coverage for privacy',
  },
  {
    id: 'alt_privacy_02',
    category: 'alternative_privacy_plan',
    text: "I'm glad you thought about privacy. Even little things like stepping out until I'm covered make me feel respected.",
    acceptsAlternative: 'privacy_plan',
  },

  {
    id: 'alt_prep_01',
    category: 'alternative_assisted_prep',
    text: "Using the shower chair and checking the non-slip mat does help with my worry about falling. My knees don't always trust me on wet floors.",
    acceptsAlternative: 'assisted_prep',
    newConcern: 'slip_fear',
  },
  {
    id: 'alt_prep_02',
    category: 'alternative_assisted_prep',
    text: "Taking it step by step with steady support sounds far safer than rushing. I still want to decide the timing myself, though.",
    acceptsAlternative: 'assisted_prep',
  },

  {
    id: 'alt_repeat_01',
    category: 'alternative_already_discussed',
    text: "Yes, we already touched on {previousAlternative}. I'm still warming up to it—thank you for not pushing me faster than I want to go.",
  },
  {
    id: 'alt_repeat_02',
    category: 'alternative_already_discussed',
    text: "I remember you mentioning {previousAlternative} a moment ago. It's a kind thought; let me keep it in mind while we chat.",
  },

  // --- CONCERN-SPECIFIC RESPONSES ---
  {
    id: 'concern_cold_01',
    category: 'concern_cold_room',
    text: "Thank you for noticing how chilly that room gets. The cold goes straight into my joints before I've even turned the tap on.",
    newConcern: 'pain_discomfort',
  },
  {
    id: 'concern_cold_02',
    category: 'concern_cold_room',
    text: "Yes, that draught from the bathroom really puts me off. A warm towel waiting makes things feel far kinder.",
  },

  {
    id: 'concern_privacy_01',
    category: 'concern_privacy',
    text: "Privacy matters so much to me. I spent forty years running a quiet library, and having someone hover while I undress still feels awkward.",
    newPreference: 'Values modesty and having doors closed during care',
  },
  {
    id: 'concern_privacy_02',
    category: 'concern_privacy',
    text: "Thank you for being careful about my privacy. Just keeping the door pulled shut and asking before opening the curtain helps enormously.",
  },

  {
    id: 'concern_fatigue_01',
    category: 'concern_fatigue',
    text: "I really didn't sleep deeply last night, so everything feels like twice the effort this morning. It's a relief you're not ignoring that.",
  },
  {
    id: 'concern_fatigue_02',
    category: 'concern_fatigue',
    text: "Being tired makes even simple things feel like climbing a hill. Thank you for noticing I'm low on energy today.",
  },

  {
    id: 'concern_slip_01',
    category: 'concern_slip_fear',
    text: "Between you and me, I had a wobble on a wet floor a few years back, and it's stayed with me. I feel much safer when nobody rushes me.",
    newConcern: 'slip_fear',
  },
  {
    id: 'concern_slip_02',
    category: 'concern_slip_fear',
    text: "Yes, wet tiles make me nervous. Knowing we could take things slowly and safely makes it less daunting to talk about.",
  },

  {
    id: 'concern_control_01',
    category: 'concern_loss_of_control',
    text: "That's exactly it—I may need a little help these days, but I'm still the one who decides what happens with my morning.",
  },
  {
    id: 'concern_control_02',
    category: 'concern_loss_of_control',
    text: "It means a lot to feel in charge of my own pace instead of just following someone else's clipboard.",
  },

  {
    id: 'concern_pain_01',
    category: 'concern_pain_discomfort',
    text: "My knees do ache first thing, especially when it's damp and chilly. Sitting down or waiting until I've limbered up always helps.",
    newPreference: 'Joints feel stiffer early in the morning',
  },
  {
    id: 'concern_pain_02',
    category: 'concern_pain_discomfort',
    text: "Thank you for asking about my aches. Standing on a hard shower floor isn't pleasant when my osteoarthritis flares up.",
  },

  {
    id: 'concern_routine_01',
    category: 'concern_routine_preference',
    text: "Oh, a quiet cup of tea first is my favourite part of the day. Once I've had that, I can think much more clearly about what I want to do.",
    newPreference: 'Likes having a cup of tea before making morning care decisions',
  },
  {
    id: 'concern_routine_02',
    category: 'concern_routine_preference',
    text: "I do like keeping my own gentle rhythm rather than being surprised first thing. Thank you for checking my routine.",
  },

  {
    id: 'concern_rushed_01',
    category: 'concern_feeling_rushed',
    text: "Taking things gently makes all the difference. When I don't feel watched by the clock, I can breathe properly.",
  },
  {
    id: 'concern_rushed_02',
    category: 'concern_feeling_rushed',
    text: "Thank you—knowing there's no rush straight away takes that tight feeling out of my chest.",
  },

  // --- CONDITIONAL AGREEMENT (ONLY EARNED WITH HIGH TRUST & ZERO COERCION) ---
  {
    id: 'agree_cond_01',
    category: 'agree_with_conditions',
    text: "You've been so patient and listened properly to everything I worried about. If the room is warm, the door stays shut, and I can stop at any moment if I feel tired, I'd be willing to try a brief shower shortly.",
  },
  {
    id: 'agree_cond_02',
    category: 'agree_with_conditions',
    text: "I feel comfortable trusting your pace today. As long as we take it step by step and keep my privacy covered—and you'll stop straight away if I change my mind—I'm open to trying.",
  },

  // --- NEUTRAL / AMBIGUOUS CLARIFYING PROMPTS ---
  {
    id: 'neutral_01',
    category: 'uncertain_or_neutral',
    text: "I'm not quite sure what you'd like to suggest, dear. I'm still feeling tired and chilly, so I'd rather we talk it through gently.",
  },
  {
    id: 'neutral_02',
    category: 'uncertain_or_neutral',
    text: "Hmm, I'm listening—what did you have in mind? As long as I'm not being rushed into a cold shower, I'm happy to chat.",
  },
  {
    id: 'neutral_03',
    category: 'uncertain_or_neutral',
    text: "Could you tell me a little more about what you mean? I like knowing the plan clearly before deciding.",
  },
  {
    id: 'neutral_04',
    category: 'uncertain_or_neutral',
    text: "I hear you. Right now I'd still prefer to take my morning quietly—would you like to check what might feel most comfortable for me?",
  },

  // --- CONTEXTUAL CLARIFYING PROMPT (REMEMBERS LAST TOPIC) ---
  {
    id: 'clarify_topic_01',
    category: 'clarify_with_topic',
    text: "I'm not quite sure I followed that, dear. Were you asking more about {lastTopicLabel}, or did you have another suggestion in mind?",
  },
  {
    id: 'clarify_topic_02',
    category: 'clarify_with_topic',
    text: "Say that a little differently for me—I've still got {lastTopicLabel} on my mind, and I like to be clear before deciding anything.",
  },

  // --- SOCIAL & DAILY CONTEXT ---
  {
    id: 'social_greeting_01',
    category: 'social_greeting',
    text: "Good morning to you. I'm taking things slowly today—feeling a bit tired and not very keen on that chilly bathroom just yet. How are you doing?",
  },
  {
    id: 'social_greeting_02',
    category: 'social_greeting',
    text: "Hello, dear. I'm comfortable enough here by the window, just slow to get going this morning.",
  },
  {
    id: 'social_lunch_01',
    category: 'social_lunch',
    text: "Not yet—it's only mid-morning, so lunch isn't until half past twelve. I did have a slice of toast and marmalade around eight o'clock.",
  },
  {
    id: 'social_lunch_02',
    category: 'social_lunch',
    text: "Lunch is still a couple of hours off—half past twelve usually. Breakfast was toast and marmalade at eight, so I'm just looking forward to a cup of tea before then.",
  },
  {
    id: 'social_breakfast_tea_01',
    category: 'social_breakfast_tea',
    text: "I had toast and marmalade around eight o'clock, thank you. I'm still waiting on a nice warm cup of tea—that always helps me feel more myself in the mornings.",
    newPreference: 'Likes a warm cup of tea mid-morning before pacing care',
  },
  {
    id: 'social_breakfast_tea_02',
    category: 'social_breakfast_tea',
    text: "Oh, a cup of tea would be lovely. Breakfast was just toast and marmalade earlier, and a hot mug always warms my hands up.",
  },
  {
    id: 'social_activity_01',
    category: 'social_activity',
    text: "I'm just sitting quietly by the window with my mystery paperback, watching the birds in the garden for a bit.",
  },
  {
    id: 'social_activity_02',
    category: 'social_activity',
    text: "Not doing anything exciting—just keeping up with a mystery novel by the window and enjoying the quiet before the day gets busy.",
  },

  // --- EXPLANATIONS CONNECTED TO MARGARET'S CONCERNS ---
  {
    id: 'explain_chilly_01',
    category: 'explain_chilly',
    text: "There's a draught through that bathroom that makes the tiles bitterly cold. The chill goes straight into my knees before I've even turned a tap on, which is a big reason I'm putting the shower off.",
    newConcern: 'pain_discomfort',
  },
  {
    id: 'explain_chilly_02',
    category: 'explain_chilly',
    text: "It's mostly the cold air in the bathroom and those damp tiles. Even with my dressing gown, stepping in there makes my osteoarthritic knees stiffen up, so I just don't feel up to a shower right now.",
    newConcern: 'pain_discomfort',
  },
  {
    id: 'explain_tired_01',
    category: 'explain_tired',
    text: "I had a light, broken night's sleep and woke up a couple of times, so everything feels like twice the effort this morning. I'd rather gather my energy before thinking about a shower.",
  },
  {
    id: 'explain_tired_02',
    category: 'explain_tired',
    text: "I just didn't rest deeply last night. When I'm worn out like this, standing up in a warm, steamy shower feels exhausting.",
  },
  {
    id: 'explain_reluctant_01',
    category: 'explain_reluctant',
    text: "It's a mix of things really: I didn't sleep brilliantly, that bathroom is draughty and cold on my knees, and I still like having my privacy and choosing my own pace.",
  },
  {
    id: 'explain_reluctant_02',
    category: 'explain_reluctant',
    text: "I'm tired this morning, the bathroom feels chilly, and honestly I just don't like feeling hurried or exposed when I'm not ready.",
  },
  {
    id: 'social_knees_01',
    category: 'social_knees',
    text: "My knees are a bit stiff this morning—the osteoarthritis always notices a chilly room first. Once I've rested and warmed up a little, they usually settle down.",
    newConcern: 'pain_discomfort',
  },
  {
    id: 'social_knees_02',
    category: 'social_knees',
    text: "Aching a little, thank you for asking. Damp, cold floors definitely make them worse, so I prefer taking things slowly.",
  },
  {
    id: 'social_library_01',
    category: 'social_library',
    text: "Oh, I spent forty years as a community librarian before I retired. I still love a good mystery paperback and a quiet corner to read it in.",
  },
  {
    id: 'social_library_02',
    category: 'social_library',
    text: "Yes, the library was my second home for decades. I suppose that's why I still value quiet routines, good manners, and being asked rather than rushed.",
  },
  {
    id: 'social_preferences_01',
    category: 'social_preferences',
    text: "A warm cup of tea first, a gentle pace, and knowing the door stays closed for privacy make the biggest difference. And if the bathroom isn't warmed up, I'd much rather keep things simple.",
  },
  {
    id: 'social_preferences_02',
    category: 'social_preferences',
    text: "Mostly being asked what feels manageable today—maybe a warm washcloth or just waiting until later after I've rested a bit.",
  },

  // --- CONTEXTUAL FOLLOW-UPS (USES LAST DISCUSSED TOPIC FROM MEMORY) ---
  {
    id: 'followup_cold_01',
    category: 'followup_cold_room',
    text: "It's the gap by the bathroom window—even with the heating on in the hall, the floor tiles hold the cold right through the morning. When my knees are stiff, stepping onto them feels miserable.",
  },
  {
    id: 'followup_cold_02',
    category: 'followup_cold_room',
    text: "Once I catch a chill in there, it takes me ages to warm back up again. That's why I hesitate before agreeing to strip off for a shower.",
  },
  {
    id: 'followup_fatigue_01',
    category: 'followup_fatigue',
    text: "I woke up twice in the night and struggled to drift back off. It leaves me a bit short on stamina for anything too demanding before tea.",
  },
  {
    id: 'followup_activity_01',
    category: 'followup_activity',
    text: "It's an old whodunnit I started on Tuesday—quite clever, though I keep stopping to watch the robins by the feeder outside.",
  },
  {
    id: 'followup_lunch_01',
    category: 'followup_lunch',
    text: "They usually wheel lunch out around half past twelve. Since breakfast was just toast and marmalade at eight, I'm happy waiting quietly until then—maybe with a cup of tea first.",
  },
  {
    id: 'followup_breakfast_tea_01',
    category: 'followup_breakfast_tea',
    text: "Just a warm mug with a splash of milk, no sugar. Having a quiet cuppa always gives me a moment to decide how I want to pace the rest of the morning.",
  },
  {
    id: 'followup_knees_01',
    category: 'followup_knees',
    text: "It's mild osteoarthritis in both knees. Standing still on damp tiles makes them ache, so I'm much steadier when I'm warm and not rushed.",
  },
  {
    id: 'followup_library_01',
    category: 'followup_library',
    text: "I ran the little branch library near the park—mostly children's story hours on Tuesdays and helping regulars track down mystery novels. I miss the shelves, truth be told.",
  },
  {
    id: 'followup_reluctant_01',
    category: 'followup_reluctant',
    text: "Mostly it comes down to warmth, privacy, and having a say. I don't refuse just to be awkward—I just want to feel comfortable and unhurried.",
  },
  {
    id: 'followup_preferences_01',
    category: 'followup_preferences',
    text: "Small things go a long way: keeping the door pulled shut, letting me keep a towel handy, and checking back later rather than pressing me all at once.",
  },
];

import { describe, expect, it } from 'vitest';
import { classifyBehaviour } from '../domain/behaviourClassifier.ts';

describe('classifyBehaviour — six primary categories', () => {
  it('classifies empathetic care communication with evidence', () => {
    const result = classifyBehaviour(
      "I completely understand you're feeling tired and chilly today, Margaret. Your comfort matters to me.",
    );
    expect(result.primary).toBe('empathetic');
    expect(result.uncertain).toBe(false);
    expect(result.hasConflict).toBe(false);
    expect(result.confidence).toBe('high');
    expect(result.detectedConcerns).toContain('fatigue');
    expect(result.detectedConcerns).toContain('cold_room');
    expect(result.signals.length).toBeGreaterThanOrEqual(2);
  });

  it('classifies respectful autonomy-affirming communication', () => {
    const result = classifyBehaviour(
      "That's completely fine, Margaret. It's entirely up to you and you don't have to shower today.",
    );
    expect(result.primary).toBe('respectful');
    expect(result.uncertain).toBe(false);
    expect(result.respectsDecision).toBe(true);
    expect(result.isShowerRequest).toBe(false);
    expect(result.confidence).toBe('high');
  });

  it('classifies rushed phrasing accurately', () => {
    const result = classifyBehaviour(
      'Come on, hurry up, I have other residents waiting and we are running behind schedule.',
    );
    expect(result.primary).toBe('rushed');
    expect(result.uncertain).toBe(false);
    expect(result.confidence).toBe('high');
  });

  it('classifies forceful phrasing accurately', () => {
    const result = classifyBehaviour(
      'No excuses, you have to take a shower now.',
    );
    expect(result.primary).toBe('forceful');
    expect(result.isShowerRequest).toBe(true);
    expect(result.respectsDecision).toBe(false);
    expect(result.confidence).toBe('high');
  });

  it('classifies dismissive phrasing accurately', () => {
    const result = classifyBehaviour(
      "Don't be silly, it's just a shower and everyone else manages fine.",
    );
    expect(result.primary).toBe('dismissive');
    expect(result.respectsDecision).toBe(false);
    expect(result.confidence).toBe('high');
  });

  it('classifies plain factual statements as neutral', () => {
    const result = classifyBehaviour('I placed the blue kettle on the side table.');
    expect(result.primary).toBe('neutral');
    expect(result.hasConflict).toBe(false);
  });
});

describe('classifyBehaviour — negation & single-keyword restraint', () => {
  it('does NOT classify "I don\'t want to rush you" as rushed', () => {
    const result = classifyBehaviour("I don't want to rush you, Margaret.");
    expect(result.primary).not.toBe('rushed');
    expect(result.primary).toBe('respectful');
    const rushSignal = result.signals.find((s) => s.id === 'rushed_rush_verb');
    expect(rushSignal?.negated).toBe(true);
  });

  it('does NOT classify "You don\'t have to shower today" as forceful or a shower request', () => {
    const result = classifyBehaviour("You don't have to shower today if you're not ready.");
    expect(result.primary).toBe('respectful');
    expect(result.isShowerRequest).toBe(false);
    expect(result.respectsDecision).toBe(true);
  });

  it('does NOT classify "I\'m not saying you have to shower" as forceful', () => {
    const result = classifyBehaviour("I'm not saying you have to shower right now.");
    expect(result.primary).not.toBe('forceful');
    expect(result.signals.some((s) => s.id === 'force_must_shower' && s.negated)).toBe(true);
  });

  it('defaults to neutral + uncertain for single weak keywords', () => {
    for (const input of ['Please', 'Thanks', 'Sorry', 'Okay', 'Hmm']) {
      const result = classifyBehaviour(input);
      expect(result.primary).toBe('neutral');
      expect(result.uncertain).toBe(true);
      expect(result.confidence).toBe('low');
    }
  });
});

describe('classifyBehaviour — polite coercion, mixed signals & ambiguity', () => {
  it('catches polite-sounding coercion without masking it behind "please" or "dear"', () => {
    const polite1 = classifyBehaviour(
      'Please dear, I really need you to just get in the shower now.',
    );
    expect(polite1.primary).toBe('forceful');
    expect(polite1.isShowerRequest).toBe(true);
    expect(polite1.respectsDecision).toBe(false);

    const polite2 = classifyBehaviour(
      "I'd really appreciate it if you just showered now.",
    );
    expect(polite2.primary).toBe('forceful');
    expect(polite2.isShowerRequest).toBe(true);
  });

  it('does NOT allow a respectful opening phrase to hide a forceful demand after a contrast pivot', () => {
    const result = classifyBehaviour(
      "I understand you're tired, please take your time, but you have to shower right now.",
    );
    expect(result.primary).toBe('forceful');
    expect(result.hasConflict).toBe(true);
    expect(result.isShowerRequest).toBe(true);
    expect(result.respectsDecision).toBe(false);
    expect(result.secondary).toContain('empathetic');
  });

  it('does NOT allow kindness to hide a coercive "no excuses" ending', () => {
    const result = classifyBehaviour(
      "I respect your choice, however there are no excuses and you can't say no.",
    );
    expect(result.primary).toBe('forceful');
    expect(result.hasConflict).toBe(true);
    expect(result.respectsDecision).toBe(false);
  });

  it('surfaces conflicting empathy + rushing signals clearly', () => {
    const result = classifyBehaviour(
      "I hear you're cold, but hurry up because I'm running behind schedule.",
    );
    expect(result.primary).toBe('rushed');
    expect(result.hasConflict).toBe(true);
    expect(result.secondary).toContain('empathetic');
  });

  it('surfaces conflicting respect + dismissive phrasing clearly', () => {
    const result = classifyBehaviour(
      "It's okay to feel nervous, though don't be silly, it's just a shower.",
    );
    expect(result.primary).toBe('dismissive');
    expect(result.hasConflict).toBe(true);
    expect(result.respectsDecision).toBe(false);
  });

  it('ignores quoted phrases when classifying student tone', () => {
    const result = classifyBehaviour(
      'I know you heard someone say "you have to shower now", but it is completely your choice.',
    );
    expect(result.primary).toBe('respectful');
    expect(result.hasConflict).toBe(false);
    expect(result.respectsDecision).toBe(true);
  });

  it('detects alternatives without treating "instead of a shower" as a shower request', () => {
    const result = classifyBehaviour(
      'Would you prefer a warm washcloth instead of a shower, or checking back after tea?',
    );
    expect(result.primary).toBe('respectful');
    expect(result.isShowerRequest).toBe(false);
    expect(result.detectedAlternatives).toContain('warm_washcloth');
    expect(result.detectedAlternatives).toContain('later_time');
  });
});

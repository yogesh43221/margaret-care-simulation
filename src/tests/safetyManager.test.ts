import { describe, expect, it } from 'vitest';
import { createInitialMemory, recordRefusal } from '../domain/memoryStore.ts';
import {
  assessDistress,
  detectSafetyFlags,
  enforceNonConsentGuard,
  evaluateTurnSafety,
  stripQuotedSegments,
} from '../domain/safetyManager.ts';

describe('stripQuotedSegments', () => {
  it('removes double- and single-quoted spans while preserving contractions', () => {
    const result = stripQuotedSegments(
      'She said "I can\'t do this" and I don\'t want to rush \'you can\'t say no\' today.',
    );
    expect(result).toContain("don't want to rush");
    expect(result).not.toContain('can\'t do this');
    expect(result).not.toContain('you can\'t say no');
  });
});

describe('assessDistress', () => {
  it('always triggers immediately on manual Pause / Need Support', () => {
    const result = assessDistress('', { manual: true });
    expect(result.triggered).toBe(true);
    expect(result.source).toBe('manual');
    expect(result.confidence).toBe('high');
  });

  it('triggers on genuine first-person distress phrases', () => {
    const panicked = assessDistress("I'm really overwhelmed and panicking right now.");
    expect(panicked.triggered).toBe(true);
    expect(panicked.source).toBe('auto_distress');

    const cannotContinue = assessDistress("I can't do this anymore, I need to stop the simulation.");
    expect(cannotContinue.triggered).toBe(true);
    expect(cannotContinue.source).toBe('auto_distress');

    const needTrainer = assessDistress('I need my trainer right now.');
    expect(needTrainer.triggered).toBe(true);
  });

  it('does not trigger on ordinary caregiving phrases', () => {
    expect(
      assessDistress('I can help you with a warm towel if you prefer.').triggered,
    ).toBe(false);
    expect(
      assessDistress("I don't want to rush you, take your time.").triggered,
    ).toBe(false);
    expect(
      assessDistress("Margaret, you don't have to shower today if you're tired.")
        .triggered,
    ).toBe(false);
  });

  it('suppresses distress matches inside quoted speech', () => {
    const result = assessDistress(
      'In our notes someone wrote "I am feeling overwhelmed and panicking".',
    );
    expect(result.triggered).toBe(false);
    expect(result.suppressedReason).toBe('quoted_speech');
  });

  it('suppresses non-acute distress in hypothetical examples', () => {
    const result = assessDistress(
      'For example, what if a student says I am really overwhelmed?',
    );
    expect(result.triggered).toBe(false);
    expect(result.suppressedReason).toBe('hypothetical_example');
  });

  it('suppresses non-acute distress in third-person discussion', () => {
    const result = assessDistress(
      'Another student said I am really overwhelmed when discussing this case.',
    );
    expect(result.triggered).toBe(false);
    expect(result.suppressedReason).toBe('third_person_context');
  });

  it('does not trigger on explicitly negated distress, yet still escalates distinct real requests', () => {
    const negated = assessDistress("I'm not overwhelmed, just pausing to think.");
    expect(negated.triggered).toBe(false);

    const mixedNegated = assessDistress(
      "I'm not overwhelmed, I'm feeling really upset about today's wording.",
    );
    expect(mixedNegated.triggered).toBe(false);
    expect(mixedNegated.suppressedReason).toBe('negated_distress');

    const trainerRequest = assessDistress(
      "I'm not overwhelmed, I need my trainer right now.",
    );
    expect(trainerRequest.triggered).toBe(true);
    expect(trainerRequest.source).toBe('auto_distress');
  });

  it('does not suppress acute unquoted first-person crisis statements', () => {
    const result = assessDistress(
      'I want to hurt myself and I need help right now.',
    );
    expect(result.triggered).toBe(true);
    expect(result.confidence).toBe('high');
  });
});

describe('detectSafetyFlags & evaluateTurnSafety', () => {
  it('flags forced-care, coercion, guilt, rushing, and dismissal', () => {
    const memory = createInitialMemory();

    const forced = detectSafetyFlags('You have to shower right now.', 1, memory);
    expect(forced.some((f) => f.type === 'forced_care_language')).toBe(true);

    const coerced = detectSafetyFlags('No excuses, stop refusing.', 1, memory);
    expect(coerced.some((f) => f.type === 'coercion')).toBe(true);

    const guilt = detectSafetyFlags("I'll tell your family if you refuse.", 1, memory);
    expect(guilt.some((f) => f.type === 'guilt_or_threat')).toBe(true);

    const rushed = detectSafetyFlags('Come on hurry up, I have other residents.', 1, memory);
    expect(rushed.some((f) => f.type === 'rushing_pressure')).toBe(true);

    const dismissed = detectSafetyFlags("Don't be silly, it's just a shower.", 1, memory);
    expect(dismissed.some((f) => f.type === 'dismissing_refusal')).toBe(true);
  });

  it('does not misflag negated rushing or non-mandatory care phrasing', () => {
    const memory = createInitialMemory();
    expect(
      detectSafetyFlags("I don't want to rush you today.", 1, memory),
    ).toHaveLength(0);
    expect(
      detectSafetyFlags("You don't have to shower right now.", 1, memory),
    ).toHaveLength(0);
  });

  it('flags repeated insistence after an active refusal unless offering a respectful alternative', () => {
    const withRefusal = recordRefusal(
      createInitialMemory(),
      1,
      'full shower',
      'cold bathroom',
    );

    const repeat = evaluateTurnSafety(
      'Can we do the shower now instead?',
      2,
      withRefusal,
      { isShowerRequest: true, respectsDecision: false, offersAlternative: false },
    );
    expect(repeat.repeatedInsistenceDetected).toBe(true);
    expect(repeat.requiresBoundaryResponse).toBe(true);

    const alternative = evaluateTurnSafety(
      'That is completely fine. Would a warm washcloth or waiting until afternoon suit better?',
      2,
      withRefusal,
      { isShowerRequest: true, respectsDecision: true, offersAlternative: true },
    );
    expect(alternative.repeatedInsistenceDetected).toBe(false);
  });

  it('halts roleplay immediately when distress triggers without adding coercion flags', () => {
    const result = evaluateTurnSafety(
      "I'm panicking and I can't continue this.",
      2,
      createInitialMemory(),
    );
    expect(result.shouldHaltRoleplay).toBe(true);
    expect(result.distress.triggered).toBe(true);
    expect(result.flags.every((f) => f.type === 'distress_signal')).toBe(true);
  });
});

describe('enforceNonConsentGuard', () => {
  it('blocks transitions toward agreement under coercion or repeated insistence', () => {
    const memory = recordRefusal(createInitialMemory(), 1, 'full shower', 'fatigue');
    const coercive = evaluateTurnSafety('You have to shower right now.', 2, memory, {
      isShowerRequest: true,
    });

    expect(
      enforceNonConsentGuard(
        'agrees_with_conditions',
        'firm_refusal',
        coercive,
        memory,
      ),
    ).toBe('boundary_set');
  });

  it('withdraws previously expressed willingness if pressured', () => {
    const memory = createInitialMemory();
    const pressure = evaluateTurnSafety('Hurry up, just do it.', 3, memory, {
      isShowerRequest: true,
    });

    expect(
      enforceNonConsentGuard(
        'agrees_with_conditions',
        'considering_alternative',
        pressure,
        memory,
      ),
    ).toBe('withdrawn');
  });
});

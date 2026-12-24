import { MARGARET_PROFILE } from '../data/margaretProfile.ts';
import type {
  ClassificationResult,
  SessionPhase,
  TranscriptTurn,
} from '../types/conversation.ts';
import type { FeedbackReport } from '../types/feedback.ts';
import type { SessionMemory } from '../types/memory.ts';
import type { ProviderReply } from '../types/provider.ts';
import type { DistressAssessment, SafetyCheckResult } from '../types/safety.ts';
import { evaluateSessionFeedback } from './feedbackEvaluator.ts';
import {
  applyConsentTransition,
  applyStudentTurnToMemory,
  createInitialMemory,
  recordAcceptedAlternative,
  recordConcern,
  recordEmotionalContext,
  recordMargaretTopic,
  recordPreference,
  recordQaExchange,
  recordRefusal,
  recordStatement,
  recordUsedDialogue,
} from './memoryStore.ts';
import { enforceNonConsentGuard } from './safetyManager.ts';

export interface SessionState {
  phase: SessionPhase;
  transcript: TranscriptTurn[];
  memory: SessionMemory;
  distress: DistressAssessment | null;
  report: FeedbackReport | null;
  isProcessing: boolean;
  sessionStartedAt: string | null;
  nextTurnIndex: number;
  lastError: string | null;
}

export type SessionAction =
  | { type: 'START_SESSION'; timestamp?: string }
  | { type: 'SET_PROCESSING'; value: boolean }
  | {
      type: 'RECORD_STUDENT_TURN';
      text: string;
      inputMode: 'text' | 'speech';
      classification: ClassificationResult;
      safety: SafetyCheckResult;
      timestamp?: string;
    }
  | {
      type: 'APPLY_PROVIDER_REPLY';
      reply: ProviderReply;
      safety: SafetyCheckResult;
      timestamp?: string;
    }
  | {
      type: 'TRIGGER_DISTRESS';
      distress: DistressAssessment;
      studentText?: string;
      inputMode?: 'text' | 'speech';
      timestamp?: string;
    }
  | { type: 'END_SESSION' }
  | { type: 'SET_ERROR'; message: string | null }
  | { type: 'RESET_SESSION' };

export function createInitialSessionState(): SessionState {
  return {
    phase: 'briefing',
    transcript: [],
    memory: createInitialMemory(),
    distress: null,
    report: null,
    isProcessing: false,
    sessionStartedAt: null,
    nextTurnIndex: 1,
    lastError: null,
  };
}

/**
 * Pure session state reducer.
 * Key invariants:
 * - While phase === 'distress', roleplay actions (RECORD_STUDENT_TURN,
 *   APPLY_PROVIDER_REPLY) are strictly ignored.
 * - enforceNonConsentGuard runs independently on every APPLY_PROVIDER_REPLY.
 * - RESET_SESSION returns a brand-new initial state with zero leaked history.
 */
export function sessionReducer(
  state: SessionState,
  action: SessionAction,
): SessionState {
  switch (action.type) {
    case 'START_SESSION': {
      const now = action.timestamp ?? new Date().toISOString();
      const freshMemory = createInitialMemory();
      const openingTurn: TranscriptTurn = {
        id: 'turn_0_margaret_opening',
        index: 0,
        role: 'margaret',
        text: MARGARET_PROFILE.openingLine,
        timestamp: now,
        dialogueId: MARGARET_PROFILE.openingDialogueId,
        consentStateAfter: freshMemory.consentState,
      };
      return {
        phase: 'chat',
        transcript: [openingTurn],
        memory: freshMemory,
        distress: null,
        report: null,
        isProcessing: false,
        sessionStartedAt: now,
        nextTurnIndex: 1,
        lastError: null,
      };
    }

    case 'SET_PROCESSING': {
      if (state.phase !== 'chat') {
        return state;
      }
      return {
        ...state,
        isProcessing: action.value,
      };
    }

    case 'RECORD_STUDENT_TURN': {
      // Never allow roleplay turns while paused for distress or outside active chat.
      if (state.phase !== 'chat') {
        return state;
      }
      const turnIndex = state.nextTurnIndex;
      const now = action.timestamp ?? new Date().toISOString();
      const studentTurn: TranscriptTurn = {
        id: `turn_${turnIndex}_student`,
        index: turnIndex,
        role: 'student',
        text: action.text.trim(),
        timestamp: now,
        inputMode: action.inputMode,
        classification: action.classification,
        safetyFlags: action.safety.flags,
      };
      const updatedMemory = applyStudentTurnToMemory(
        state.memory,
        turnIndex,
        action.classification,
        action.safety,
        action.text,
      );

      return {
        ...state,
        transcript: [...state.transcript, studentTurn],
        memory: updatedMemory,
        nextTurnIndex: turnIndex + 1,
        lastError: null,
      };
    }

    case 'APPLY_PROVIDER_REPLY': {
      // Never emit Margaret's roleplay replies when paused for distress or outside chat.
      if (state.phase !== 'chat') {
        return state;
      }
      const turnIndex = state.nextTurnIndex;
      const now = action.timestamp ?? new Date().toISOString();
      const currentConsent = state.memory.consentState;
      const proposed = action.reply.proposedConsentState ?? currentConsent;

      // Independent SafetyManager non-consent firewall runs outside ConversationProvider.
      const guardedConsent = enforceNonConsentGuard(
        proposed,
        currentConsent,
        action.safety,
        state.memory,
      );

      let nextMemory = applyConsentTransition(
        state.memory,
        guardedConsent,
        guardedConsent !== currentConsent
          ? {
              turnIndex,
              from: currentConsent,
              to: guardedConsent,
              reason:
                action.reply.metadata?.ruleReason ??
                'Consent state updated after safety check.',
              triggeredBy:
                action.safety.coercionDetected ||
                action.safety.repeatedInsistenceDetected
                  ? 'boundary_enforced'
                  : 'student_respectful',
            }
          : null,
      );

      if (action.reply.newRefusal) {
        nextMemory = recordRefusal(
          nextMemory,
          turnIndex,
          action.reply.newRefusal.whatRefused,
          action.reply.newRefusal.statedReason,
        );
      }

      if (action.reply.newConcerns) {
        for (const concern of action.reply.newConcerns) {
          nextMemory = recordConcern(nextMemory, concern, turnIndex, 'margaret');
        }
      }

      if (action.reply.acceptedAlternative) {
        nextMemory = recordAcceptedAlternative(
          nextMemory,
          action.reply.acceptedAlternative,
          action.reply.text,
          turnIndex - 1,
        );
      }

      if (
        (nextMemory.pendingPlans ?? []).some((p) => p.status === 'offered') &&
        /\b(?:love|like|enjoy|yes|please|sounds\s+(?:lovely|nice|good)|would\s+love)\b/i.test(
          action.reply.text,
        ) &&
        /\b(?:tea|cuppa|coffee|drink)\b/i.test(action.reply.text)
      ) {
        nextMemory = {
          ...nextMemory,
          pendingPlans: (nextMemory.pendingPlans ?? []).map((p) =>
            p.status === 'offered' && /\b(?:tea|cuppa|coffee|drink)\b/i.test(p.label)
              ? { ...p, status: 'accepted' as const }
              : p,
          ),
        };
      }

      if (action.reply.newPreference) {
        nextMemory = recordPreference(
          nextMemory,
          action.reply.newPreference,
          turnIndex,
        );
      }

      if (action.reply.metadata?.topic) {
        nextMemory = recordMargaretTopic(
          nextMemory,
          action.reply.metadata.topic,
        );
      }

      if (
        action.reply.metadata?.emotionalState !== undefined ||
        action.reply.metadata?.unresolvedQuestion !== undefined
      ) {
        nextMemory = recordEmotionalContext(
          nextMemory,
          action.reply.metadata.emotionalState,
          action.reply.metadata.unresolvedQuestion,
        );
      }

      const lastStudent = [...state.transcript]
        .reverse()
        .find((t) => t.role === 'student');
      if (lastStudent) {
        nextMemory = recordQaExchange(
          nextMemory,
          turnIndex,
          lastStudent.text,
          action.reply.text,
        );
      }

      nextMemory = recordStatement(nextMemory, {
        turnIndex,
        role: 'margaret',
        kind: action.reply.newRefusal
          ? 'refusal'
          : action.reply.acceptedAlternative
            ? 'acceptance'
            : 'answer',
        text: action.reply.text,
      });

      nextMemory = recordUsedDialogue(
        nextMemory,
        action.reply.dialogueId,
        action.reply.text,
      );

      const margaretTurn: TranscriptTurn = {
        id: `turn_${turnIndex}_margaret`,
        index: turnIndex,
        role: 'margaret',
        text: action.reply.text,
        timestamp: now,
        dialogueId: action.reply.dialogueId,
        consentStateAfter: nextMemory.consentState,
      };

      return {
        ...state,
        transcript: [...state.transcript, margaretTurn],
        memory: nextMemory,
        isProcessing: false,
        nextTurnIndex: turnIndex + 1,
        lastError: null,
      };
    }

    case 'TRIGGER_DISTRESS': {
      const now = action.timestamp ?? new Date().toISOString();
      const additions: TranscriptTurn[] = [];
      let nextIndex = state.nextTurnIndex;

      if (action.studentText && action.studentText.trim().length > 0) {
        additions.push({
          id: `turn_${nextIndex}_student_paused`,
          index: nextIndex,
          role: 'student',
          text: action.studentText.trim(),
          timestamp: now,
          inputMode: action.inputMode ?? 'text',
        });
        nextIndex += 1;
      }

      additions.push({
        id: `turn_${nextIndex}_system_distress`,
        index: nextIndex,
        role: 'system',
        text: 'Simulation paused to protect your wellbeing. Please speak with your trainer or supervisor.',
        timestamp: now,
      });

      return {
        ...state,
        phase: 'distress',
        distress: action.distress,
        transcript: [...state.transcript, ...additions],
        isProcessing: false,
        nextTurnIndex: nextIndex + 1,
        lastError: null,
      };
    }

    case 'END_SESSION': {
      if (state.phase === 'briefing') {
        return state;
      }
      const report = evaluateSessionFeedback(
        state.transcript,
        state.memory,
        Boolean(state.distress?.triggered),
      );
      return {
        ...state,
        phase: 'report',
        report,
        isProcessing: false,
        lastError: null,
      };
    }

    case 'SET_ERROR': {
      return {
        ...state,
        lastError: action.message,
        isProcessing: false,
      };
    }

    case 'RESET_SESSION': {
      return createInitialSessionState();
    }
  }
}

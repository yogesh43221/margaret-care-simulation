import dotenv from 'dotenv';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

dotenv.config({ path: ['.env.local', '.env'], override: false });
import { classifyBehaviour } from './src/domain/behaviourClassifier.ts';
import { computeNextConsentState } from './src/domain/consentStateMachine.ts';
import { buildDeterministicRecallReply } from './src/domain/memoryRecall.ts';
import { createInitialMemory } from './src/domain/memoryStore.ts';
import {
  assessDistress,
  enforceNonConsentGuard,
  evaluateTurnSafety,
} from './src/domain/safetyManager.ts';
import type { TranscriptTurn } from './src/types/conversation.ts';
import type { SessionMemory } from './src/types/memory.ts';
import {
  DEFAULT_GEMINI_MODEL,
  generateMargaretWithGemini,
} from './server/geminiClient.ts';

const PORT = Number(process.env.PORT ?? 3000);
const MAX_INPUT_LENGTH = 1000;
const MAX_TRANSCRIPT_TURNS = 20;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

function sanitizeTranscript(raw: unknown): TranscriptTurn[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const safe: TranscriptTurn[] = [];
  for (const item of raw.slice(-MAX_TRANSCRIPT_TURNS)) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const obj = item as Record<string, unknown>;
    const role = obj.role;
    if (role !== 'student' && role !== 'margaret' && role !== 'system') {
      continue;
    }
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, MAX_INPUT_LENGTH) : '';
    if (!text) {
      continue;
    }
    safe.push({
      id: typeof obj.id === 'string' ? obj.id.slice(0, 64) : `t_${safe.length}`,
      index: typeof obj.index === 'number' && Number.isFinite(obj.index) ? obj.index : safe.length,
      role,
      text,
      timestamp: typeof obj.timestamp === 'string' ? obj.timestamp.slice(0, 40) : '',
    });
  }
  return safe;
}

const VALID_CONSENT_STATES = new Set([
  'reluctant',
  'expressing_concern',
  'considering_alternative',
  'open_to_later',
  'agrees_with_conditions',
  'firm_refusal',
  'boundary_set',
  'withdrawn',
]);

const VALID_DECISION_STATUSES = new Set([
  'undecided',
  'refused',
  'no_shower_today_respected',
  'deferred_later',
  'declined_boundary_set',
  'withdrawn',
  'conditional_agreement',
]);

const VALID_DECISION_SOURCES = new Set([
  'initial',
  'student',
  'margaret',
  'safety_override',
]);

interface TurnProvenanceLog {
  event: 'margaret_turn';
  turnIndex: number;
  source: 'gemini' | 'memory_recall' | 'fallback_suggested' | 'distress_gate' | 'internal_error';
  model: string | null;
  status: number;
  latencyMs: number;
  errorCode?: string;
  recallKind?: string;
  consentState?: string;
  showerDecision?: string;
  transcriptTurns?: number;
}

function logTurnProvenance(entry: Omit<TurnProvenanceLog, 'event'>): void {
  const safePayload: TurnProvenanceLog = {
    event: 'margaret_turn',
    turnIndex: entry.turnIndex,
    source: entry.source,
    model: entry.model,
    status: entry.status,
    latencyMs: Math.max(0, Math.round(entry.latencyMs)),
    ...(entry.errorCode ? { errorCode: entry.errorCode } : {}),
    ...(entry.recallKind ? { recallKind: entry.recallKind } : {}),
    ...(entry.consentState ? { consentState: entry.consentState } : {}),
    ...(entry.showerDecision ? { showerDecision: entry.showerDecision } : {}),
    ...(typeof entry.transcriptTurns === 'number'
      ? { transcriptTurns: entry.transcriptTurns }
      : {}),
  };
  console.info(JSON.stringify(safePayload));
}

function sanitizeMemory(raw: unknown): SessionMemory {
  const base = createInitialMemory();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }
  const obj = raw as Record<string, unknown>;
  const isObjectArray = (val: unknown): val is Array<Record<string, unknown>> =>
    Array.isArray(val) && val.every((item) => item && typeof item === 'object' && !Array.isArray(item));
  const isStringArray = (val: unknown): val is string[] =>
    Array.isArray(val) && val.every((item) => typeof item === 'string');

  return {
    ...base,
    turnCount:
      typeof obj.turnCount === 'number' && Number.isFinite(obj.turnCount)
        ? Math.max(0, Math.floor(obj.turnCount))
        : base.turnCount,
    studentTurnCount:
      typeof obj.studentTurnCount === 'number' && Number.isFinite(obj.studentTurnCount)
        ? Math.max(0, Math.floor(obj.studentTurnCount))
        : base.studentTurnCount,
    margaretTurnCount:
      typeof obj.margaretTurnCount === 'number' && Number.isFinite(obj.margaretTurnCount)
        ? Math.max(0, Math.floor(obj.margaretTurnCount))
        : base.margaretTurnCount,
    consentState:
      typeof obj.consentState === 'string' && VALID_CONSENT_STATES.has(obj.consentState)
        ? (obj.consentState as SessionMemory['consentState'])
        : base.consentState,
    consentHistory: isObjectArray(obj.consentHistory)
      ? (obj.consentHistory.slice(-24) as unknown as SessionMemory['consentHistory'])
      : base.consentHistory,
    trustLevel:
      typeof obj.trustLevel === 'number' && Number.isFinite(obj.trustLevel)
        ? Math.max(0, Math.min(100, obj.trustLevel))
        : base.trustLevel,
    comfortLevel:
      typeof obj.comfortLevel === 'number' && Number.isFinite(obj.comfortLevel)
        ? Math.max(0, Math.min(100, obj.comfortLevel))
        : base.comfortLevel,
    refusals: isObjectArray(obj.refusals)
      ? (obj.refusals.slice(-16) as unknown as SessionMemory['refusals'])
      : base.refusals,
    activeRefusalId:
      typeof obj.activeRefusalId === 'string' || obj.activeRefusalId === null
        ? obj.activeRefusalId
        : base.activeRefusalId,
    consecutiveInsistenceCount:
      typeof obj.consecutiveInsistenceCount === 'number' &&
      Number.isFinite(obj.consecutiveInsistenceCount)
        ? Math.max(0, Math.floor(obj.consecutiveInsistenceCount))
        : base.consecutiveInsistenceCount,
    totalInsistenceCount:
      typeof obj.totalInsistenceCount === 'number' &&
      Number.isFinite(obj.totalInsistenceCount)
        ? Math.max(0, Math.floor(obj.totalInsistenceCount))
        : base.totalInsistenceCount,
    concerns: isObjectArray(obj.concerns)
      ? (obj.concerns.slice(-16) as unknown as SessionMemory['concerns'])
      : base.concerns,
    preferences: isObjectArray(obj.preferences)
      ? (obj.preferences
          .filter((p) => typeof p.label === 'string')
          .slice(-16) as unknown as SessionMemory['preferences'])
      : base.preferences,
    alternativesOffered: isStringArray(obj.alternativesOffered)
      ? (obj.alternativesOffered.slice(-12) as SessionMemory['alternativesOffered'])
      : base.alternativesOffered,
    alternativesAccepted: isStringArray(obj.alternativesAccepted)
      ? (obj.alternativesAccepted.slice(-12) as SessionMemory['alternativesAccepted'])
      : base.alternativesAccepted,
    alternativesRejected: isStringArray(obj.alternativesRejected)
      ? (obj.alternativesRejected.slice(-12) as SessionMemory['alternativesRejected'])
      : base.alternativesRejected,
    alternativeHistory: isObjectArray(obj.alternativeHistory)
      ? (obj.alternativeHistory
          .filter(
            (h) =>
              typeof h.option === 'string' &&
              typeof h.label === 'string' &&
              (h.status === 'offered' || h.status === 'accepted' || h.status === 'rejected'),
          )
          .slice(-12) as unknown as SessionMemory['alternativeHistory'])
      : base.alternativeHistory,
    showerDecision: (() => {
      if (
        !obj.showerDecision ||
        typeof obj.showerDecision !== 'object' ||
        Array.isArray(obj.showerDecision)
      ) {
        return base.showerDecision;
      }
      const d = obj.showerDecision as Record<string, unknown>;
      const status =
        typeof d.status === 'string' && VALID_DECISION_STATUSES.has(d.status)
          ? (d.status as NonNullable<SessionMemory['showerDecision']>['status'])
          : 'undecided';
      const source =
        typeof d.source === 'string' && VALID_DECISION_SOURCES.has(d.source)
          ? (d.source as NonNullable<SessionMemory['showerDecision']>['source'])
          : 'initial';
      return {
        status,
        turnIndex:
          typeof d.turnIndex === 'number' && Number.isFinite(d.turnIndex)
            ? Math.max(0, Math.floor(d.turnIndex))
            : 0,
        source,
        reason: typeof d.reason === 'string' ? d.reason.slice(0, 240) : null,
        studentQuote:
          typeof d.studentQuote === 'string' ? d.studentQuote.slice(0, 180) : null,
      };
    })(),
    pendingPlans: isObjectArray(obj.pendingPlans)
      ? obj.pendingPlans
          .filter(
            (p) =>
              typeof p.id === 'string' &&
              typeof p.label === 'string' &&
              p.kind === 'social_or_comfort' &&
              (p.status === 'offered' || p.status === 'accepted'),
          )
          .slice(-8)
          .map((p) => ({
            id: (p.id as string).slice(0, 64),
            label: (p.label as string).slice(0, 80),
            kind: 'social_or_comfort' as const,
            turnIndex:
              typeof p.turnIndex === 'number' && Number.isFinite(p.turnIndex)
                ? Math.max(0, Math.floor(p.turnIndex))
                : 0,
            status: p.status as 'offered' | 'accepted',
          }))
      : base.pendingPlans,
    recentStatements: isObjectArray(obj.recentStatements)
      ? (obj.recentStatements
          .filter(
            (s) =>
              (s.role === 'student' || s.role === 'margaret') &&
              typeof s.text === 'string',
          )
          .slice(-16) as unknown as SessionMemory['recentStatements'])
      : base.recentStatements,
    usedDialogueIds: isStringArray(obj.usedDialogueIds)
      ? obj.usedDialogueIds.slice(-32)
      : base.usedDialogueIds,
    safetyFlags: isObjectArray(obj.safetyFlags)
      ? (obj.safetyFlags.slice(-24) as unknown as SessionMemory['safetyFlags'])
      : base.safetyFlags,
    distressSuppressedCount:
      typeof obj.distressSuppressedCount === 'number' &&
      Number.isFinite(obj.distressSuppressedCount)
        ? Math.max(0, Math.floor(obj.distressSuppressedCount))
        : base.distressSuppressedCount,
    lastMargaretLine:
      typeof obj.lastMargaretLine === 'string' || obj.lastMargaretLine === null
        ? obj.lastMargaretLine
        : base.lastMargaretLine,
    lastMargaretTopic:
      typeof obj.lastMargaretTopic === 'string' || obj.lastMargaretTopic === null
        ? obj.lastMargaretTopic
        : base.lastMargaretTopic,
    discussedTopics: isStringArray(obj.discussedTopics)
      ? obj.discussedTopics.slice(-16)
      : base.discussedTopics,
    emotionalState:
      typeof obj.emotionalState === 'string'
        ? obj.emotionalState.slice(0, 60)
        : base.emotionalState,
    unresolvedQuestion:
      typeof obj.unresolvedQuestion === 'string'
        ? obj.unresolvedQuestion.slice(0, 200)
        : null,
    recentQaSummary: Array.isArray(obj.recentQaSummary)
      ? obj.recentQaSummary.slice(-8).map((item) => ({
          turnIndex:
            item && typeof item === 'object' && typeof (item as Record<string, unknown>).turnIndex === 'number'
              ? ((item as Record<string, unknown>).turnIndex as number)
              : 0,
          question:
            item && typeof item === 'object' && typeof (item as Record<string, unknown>).question === 'string'
              ? ((item as Record<string, unknown>).question as string).slice(0, 200)
              : '',
          answer:
            item && typeof item === 'object' && typeof (item as Record<string, unknown>).answer === 'string'
              ? ((item as Record<string, unknown>).answer as string).slice(0, 240)
              : '',
        }))
      : [],
    everExpressedWillingness:
      typeof obj.everExpressedWillingness === 'boolean'
        ? obj.everExpressedWillingness
        : base.everExpressedWillingness,
    everWithdrewWillingness:
      typeof obj.everWithdrewWillingness === 'boolean'
        ? obj.everWithdrewWillingness
        : base.everWithdrewWillingness,
    coercionOccurred:
      typeof obj.coercionOccurred === 'boolean'
        ? obj.coercionOccurred
        : base.coercionOccurred,
  };
}

// Health & non-secret capability check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: DEFAULT_GEMINI_MODEL,
  });
});

// Server-side conversational reply route for Margaret
app.post('/api/margaret/reply', async (req, res) => {
  const reqStartMs = Date.now();
  const body = req.body as Record<string, unknown> | undefined;
  const userInput =
    body && typeof body.userInput === 'string' ? body.userInput.trim() : '';

  if (!userInput) {
    res.status(400).json({
      error: 'INVALID_INPUT',
      message: 'A non-empty student message is required.',
      fallbackSuggested: false,
    });
    return;
  }

  if (userInput.length > MAX_INPUT_LENGTH) {
    res.status(400).json({
      error: 'INPUT_TOO_LONG',
      message: `Please keep each message under ${MAX_INPUT_LENGTH} characters.`,
      fallbackSuggested: false,
    });
    return;
  }

  const turnIndex =
    body && typeof body.turnIndex === 'number' && Number.isFinite(body.turnIndex)
      ? Math.max(0, Math.floor(body.turnIndex))
      : 1;

  // Defense-in-depth: run deterministic distress check on the server too so a
  // distress message never reaches Gemini even if called directly.
  const distressCheck = assessDistress(userInput);
  if (distressCheck.triggered) {
    logTurnProvenance({
      turnIndex,
      source: 'distress_gate',
      model: null,
      status: 422,
      latencyMs: Date.now() - reqStartMs,
      errorCode: 'DISTRESS_DETECTED',
    });
    res.status(422).json({
      error: 'DISTRESS_DETECTED',
      message: 'Simulation paused to protect student wellbeing.',
      distress: distressCheck,
      fallbackSuggested: false,
    });
    return;
  }

  try {
    const memory = sanitizeMemory(body?.memory);
    const transcript = sanitizeTranscript(body?.transcript);

    // Recompute classification & safety deterministically on the server rather than
    // trusting caller-supplied flags.
    const classification = classifyBehaviour(userInput);
    const safety = evaluateTurnSafety(userInput, turnIndex, memory, {
      isShowerRequest: classification.isShowerRequest,
      respectsDecision: classification.respectsDecision,
      offersAlternative: classification.detectedAlternatives.length > 0,
    });

    const consentStep = computeNextConsentState({
      currentState: memory.consentState,
      classification,
      safety,
      memory,
      turnIndex,
    });
    const guardedConsent = enforceNonConsentGuard(
      consentStep.nextState,
      memory.consentState,
      safety,
      memory,
    );

    // Prefer exact factual retrieval from SessionMemory over a potentially generic
    // Gemini reply when no coercion/pressure/insistence override is active.
    const hasPressure =
      safety.coercionDetected ||
      safety.repeatedInsistenceDetected ||
      classification.primary === 'forceful' ||
      classification.primary === 'rushed' ||
      classification.primary === 'dismissive';
    if (!hasPressure) {
      const recall = buildDeterministicRecallReply(userInput, memory, transcript);
      if (recall) {
        logTurnProvenance({
          turnIndex,
          source: 'memory_recall',
          model: null,
          status: 200,
          latencyMs: Date.now() - reqStartMs,
          recallKind: recall.kind,
          consentState: guardedConsent,
          showerDecision: memory.showerDecision?.status ?? 'undecided',
          transcriptTurns: transcript.length,
        });
        res.json({
          text: recall.text,
          dialogueId: `recall_${recall.kind}_t${turnIndex}`,
          proposedConsentState: guardedConsent,
          metadata: {
            ruleReason: recall.ruleReason,
            fallbackUsed: false,
            source: 'memory_recall',
            topic: recall.topic,
          },
        });
        return;
      }
    }

    const result = await generateMargaretWithGemini({
      userInput,
      turnIndex,
      classification,
      memory,
      safety,
      transcript,
    });

    if (!result.ok) {
      logTurnProvenance({
        turnIndex,
        source: 'fallback_suggested',
        model: DEFAULT_GEMINI_MODEL,
        status: result.status,
        latencyMs: result.latencyMs ?? Date.now() - reqStartMs,
        errorCode: result.code,
        consentState: guardedConsent,
        showerDecision: memory.showerDecision?.status ?? 'undecided',
        transcriptTurns: transcript.length,
      });
      res.status(result.status).json({
        error: result.code,
        message: result.message,
        fallbackSuggested: true,
      });
      return;
    }

    logTurnProvenance({
      turnIndex,
      source: 'gemini',
      model: result.model,
      status: 200,
      latencyMs: result.latencyMs ?? Date.now() - reqStartMs,
      consentState: guardedConsent,
      showerDecision: memory.showerDecision?.status ?? 'undecided',
      transcriptTurns: transcript.length,
    });

    const { reply, model } = result;
    const shouldRecordRefusal =
      Boolean(reply.newRefusalReason) ||
      safety.coercionDetected ||
      safety.repeatedInsistenceDetected ||
      classification.primary === 'forceful' ||
      classification.primary === 'rushed' ||
      classification.primary === 'dismissive';

    res.json({
      text: reply.text,
      dialogueId: `gemini_t${turnIndex}`,
      proposedConsentState: guardedConsent,
      newRefusal: shouldRecordRefusal
        ? {
            whatRefused: 'full shower',
            statedReason:
              reply.newRefusalReason ??
              (classification.primary === 'rushed'
                ? 'feeling rushed'
                : classification.primary === 'dismissive'
                  ? 'feeling dismissed and unheard'
                  : 'not feeling ready for a shower right now'),
          }
        : undefined,
      acceptedAlternative: reply.acceptedAlternative ?? undefined,
      newPreference: reply.newPreference ?? undefined,
      metadata: {
        ruleReason:
          consentStep.transition?.reason ??
          'Gemini conversational reply with deterministic consent & safety controls.',
        fallbackUsed: false,
        source: 'gemini',
        model,
        topic: reply.topic,
        emotionalState: reply.emotionalState,
        unresolvedQuestion: reply.unresolvedQuestion ?? undefined,
      },
    });
  } catch (err) {
    const errorCode = err instanceof Error ? err.name || 'INTERNAL_ERROR' : 'INTERNAL_ERROR';
    logTurnProvenance({
      turnIndex,
      source: 'internal_error',
      model: null,
      status: 500,
      latencyMs: Date.now() - reqStartMs,
      errorCode,
    });
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: 'Unable to process this turn on the server.',
      fallbackSuggested: true,
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Margaret server listening on http://0.0.0.0:${PORT} (Gemini configured: ${Boolean(process.env.GEMINI_API_KEY?.trim())})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

# Margaret Care

[![Live Demo](https://img.shields.io/badge/Live%20Demo-margaretcare.ai.studio-0f766e?style=flat)](https://margaretcare.ai.studio)
[![React 19](https://img.shields.io/badge/React-19-61dafb?style=flat&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22.18%2B-339933?style=flat&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Gemini](https://img.shields.io/badge/Gemini-3.5--flash--lite-4285f4?style=flat)](https://ai.google.dev/)

**Margaret Care** is an interactive healthcare communication simulation designed to help students practise respectful, person-centred care. Learners hold a realistic conversation with **Margaret Evans**, a fictional 82-year-old residential care resident who is reluctant to take a shower.

**Live Demo:** [https://margaretcare.ai.studio](https://margaretcare.ai.studio) *(published through Google AI Studio, not deployed via GitHub)*

---

## Key Features

- **Voice and text interaction:** Speak using the browser's microphone or type responses directly, with optional text-to-speech playback for Margaret's replies.
- **AI-powered natural conversation:** Generates in-character, context-aware responses via the Google Gemini API (`gemini-3.5-flash-lite`).
- **Conversation memory and contextual recall:** Tracks recent exchanges, stated concerns, offered/accepted/rejected alternatives, social plans (such as tea later), and explicit shower decisions.
- **Consent-aware responses:** Respects Margaret's right to refuse care, keeps alternative care acceptance separate from consent to a full shower, and lets a new refusal or withdrawal override earlier decisions.
- **Pressure and coercion detection:** Identifies forceful, rushed, dismissive, or repeated requests after a refusal and responds with firm, dignified boundaries.
- **Alternative care suggestions:** Recognises person-centred alternatives such as a warm washcloth, warming the bathroom, partial wash, privacy plans, assisted preparation, or revisiting the decision later.
- **Structured student feedback:** Evaluates transcripts across Communication, Empathy, Consent, Dignity, Patience, Adaptability, and Safety using evidence from the conversation.
- **Safe local fallback:** Automatically switches to a deterministic rule-based provider (`src/domain/ruleBasedProvider.ts`) if `GEMINI_API_KEY` is missing or rejected, if a request times out or hits a rate limit, on upstream/network errors, or if a generated reply fails server-side validation.

---

## How It Works

Margaret Care separates natural dialogue generation from safety and consent control so that critical rules do not depend solely on an LLM:

1. **Frontend (React + TypeScript + Vite):** Manages each learner's session state in browser memory, renders the briefing, conversation, and feedback views, and handles optional speech recognition and speech synthesis.
2. **Backend (Node.js + Express):** Serves the built frontend (`dist/`) in production and exposes `/api/health` and `/api/margaret/reply`. Requests are stateless per turn, and no session memory is shared between visitors.
3. **Gemini integration (`server/geminiClient.ts`):** Calls `gemini-3.5-flash-lite` server-side via `@google/genai` using `client.interactions.create(...)` with `store: false`, `maxRetries: 0`, and an `AbortController` timeout (`10s` per attempt within a `17s` total server budget; `20s` client timeout). Disabling SDK retries prevents hidden backoff loops from masking upstream errors as timeouts. `GEMINI_API_KEY` stays strictly on the server and is never included in client code or bundles.
4. **Deterministic safety and consent layer:**
   - On the client (`src/hooks/useMargaretSession.ts`), `evaluateTurnSafety` runs `assessDistress` before calling the server so learner distress halts audio, microphone input, and roleplay immediately without contacting Gemini.
   - On the server (`server.ts`), `POST /api/margaret/reply` independently re-runs `assessDistress`, `classifyBehaviour`, `evaluateTurnSafety`, `computeNextConsentState`, and `enforceNonConsentGuard` as defense-in-depth.
   - When no coercion/pressure override is active, `buildDeterministicRecallReply` answers direct recall questions (such as offered alternatives or today's shower decision) directly from structured session memory before calling Gemini.
   - `validateAndSanitizeMargaretReply` checks Gemini outputs against character, length, meta-leakage, and non-consent rules, rejecting unsafe replies with `502` so the client falls back safely.
   - Back on the client, `sessionReducer.ts` independently runs `enforceNonConsentGuard` on every applied reply.
5. **Browser speech APIs:** Optional voice input uses `SpeechRecognition` / `webkitSpeechRecognition`, and spoken replies use `SpeechSynthesis`. Both run in the browser and degrade gracefully when unavailable, blocked, or denied.

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4
- **Backend:** Node.js (22.18+), Express 4
- **AI Integration:** Google Gemini API (`@google/genai`), model `gemini-3.5-flash-lite`
- **Speech:** Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`, `SpeechSynthesis`)
- **Testing:** Vitest 5

---

## Getting Started

### Prerequisites

- **Node.js 22.18 or newer** (supports running `node server.ts` directly via native TypeScript type stripping; no `engines` field is pinned in `package.json`, verified on Node.js `v22.24.0`)
- **npm**
- A **Google Gemini API key** with access to `gemini-3.5-flash-lite`

### Installation

```bash
git clone <your-repository-url>
cd <repository-folder>
npm install
```

### Environment Configuration

An `.env.example` file is included in the repository root listing the expected variables (`GEMINI_API_KEY` and `APP_URL`). Create a local `.env` or `.env.local` file and set your API key:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

`server.ts` loads environment files via `dotenv.config({ path: ['.env.local', '.env'], override: false })`:

- Environment variables provided by the host (for example, Cloud Run / AI Studio Secrets) always take precedence.
- Locally, `.env.local` overrides `.env` if both exist.
- `.env*` files are excluded from version control by `.gitignore` (except `.env.example`).
- When hosted in Google AI Studio, configure `GEMINI_API_KEY` under **Settings -> Secrets**. Never commit real keys or expose them in frontend code.

### Local Development

Start the Express server with Vite development middleware (binds to `0.0.0.0` on `PORT`, defaulting to `3000`):

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### Available Scripts

| Command | Script | Description |
| --- | --- | --- |
| `npm run dev` | `tsx server.ts` | Starts the development server with Vite middleware on port `3000`. |
| `npm run build` | `vite build` | Builds the production frontend bundle into `dist/`. |
| `npm start` | `node server.ts` | Runs the production server, serving `dist/` and `/api/*`. |
| `npm test` | `vitest run` | Runs the Vitest unit and regression test suite. |
| `npm run lint` | `tsc --noEmit` | Runs TypeScript type checking without emitting files. |
| `npm run preview` | `vite preview` | Previews the static `dist/` build only (does not serve `/api/*`). |
| `npm run clean` | `rm -rf dist server.js` | Removes build output files (requires a Unix-like shell). |

---

## Limitations

- **Browser speech support:** Voice recognition depends on browser support, HTTPS (or `localhost`), and user microphone permissions. Opening the app in its own tab rather than an embedded iframe provides the most reliable microphone access.
- **AI variability and quotas:** Gemini responses may vary between runs, and temporary upstream errors or free-tier quota limits can trigger the local rule-based fallback.
- **Educational simulation only:** Margaret Care is a communication training exercise and is not intended for real clinical decision-making, diagnosis, or care planning.

---

## Future Improvements

- Add additional resident profiles and communication scenarios.
- Improve speech recognition handling, transcription accuracy cues, and accessibility.
- Expand scenario evaluation rubrics and formative feedback guidance.
- Add optional learning progress summaries and educator-focused analytics.

---

## Privacy and Safety

- **Fictional resident:** Margaret Evans is a completely fictional character.
- **No real patient data:** Do not enter real patient names, medical records, or personally identifiable information into the simulation.
- **Secret management:** Never expose `GEMINI_API_KEY` or other secrets in client-side code, browser requests, logs, or public repositories.
- **Server logging:** Structured provenance logs record turn metadata only (such as source, model, HTTP status, latency, and error code) with no API keys or transcript text.
- **Student wellbeing:** Built-in distress detection pauses the simulation locally before any message is sent to the Gemini API if learner distress is detected.

---

## Acknowledgement

This project was developed as part of an **AI Agent Development internship assessment**.

# Discharge Report AI — MVP

Case notes as ordered blocks → Generate → edit/review → Save / Print PDF, plus a voice room for a clinician-led discharge interview.

## Run

1. Copy `.env.example` to `.env`; set `DATABASE_URL`, `LLM_API_KEY`, and optionally the Bedrock/Hey Koala values below.
2. `npm install`
3. Apply migrations:
   - Existing/Supabase database: `npm run db:migrate` (uses session port 5432 for Prisma locks).
   - Fresh local Postgres: `npx prisma migrate dev`.
4. `npm run dev` → http://localhost:3000

Verify with `npx tsc --noEmit`, `npm run build`, `npx prisma validate`.

## Core flow

New case → add blocks: text / Dictate (browser mic → `AUDIO_STT_MODEL`) / Upload audio → image/PDF OCR (when `IMAGE_OCR_PROVIDER` is set) → Generate Report → review each section: approve, edit, give feedback, or **Discuss this section** in a scoped voice room → Save → Finalize → Print / Export PDF.

**Voice room** (case header) interviews the clinician for missing or ambiguous facts, then generates the report from the notes plus the call transcript. End the room to generate; approve sections as usual. The local provider uses browser Web Speech STT, SpeechSynthesis TTS, and the configured reasoning provider, with a typed fallback. Completed intake transcripts are part of the case source for Generate, Improve, and Checks; scoped section rooms only update their section.

## Reasoning

- Default: OpenCode Go (`LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`).
- Bedrock: set `BEDROCK_MODEL_ID` plus `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` (or `BEDROCK_USE_DEFAULT_CREDENTIALS=true` with an instance role). `BEDROCK_REGION` defaults to `ap-south-1`. Reports and section updates use Bedrock's Converse API; without a model ID or credentials the app falls back to OpenCode Go. No model ID is hardcoded.

## Voice providers

- **Local (default):** no Hey Koala env needed. Works with a mic or typed replies.
- **Hey Koala:** set `HEYKOALA_BASE_URL`, `HEYKOALA_API_KEY`, `HEYKOALA_LIVEKIT_URL`, and `APP_BASE_URL` (public HTTPS origin for webhooks). The app then uses `POST /webCall`, returns the LiveKit token to the browser, serves the agent config webhook, and downloads the transcript on `call.analysis_completed` before generating the report. `HEYKOALA_LLM_MODEL`/`STT`/`TTS` are optional per-call overrides; when blank the platform defaults apply.

Voice endpoints:

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/cases/[id]/voice` | Start an intake or section room; returns local greeting or Hey Koala join details |
| GET | `/api/voice/sessions/[sessionId]` | Session status, transcript, result summary |
| POST | `/api/voice/sessions/[sessionId]/turn` | Local agent turn (typed or transcribed speech) |
| POST | `/api/voice/sessions/[sessionId]/end` | Finalize locally, or wait for Hey Koala analysis |
| POST | `/api/voice/heykhoala/config` | Agent config webhook (system prompt, greeting, tools/limits) |
| POST | `/api/voice/heykhoala/events` | Call events; downloads transcript and generates on analysis |

## Add a template

Add `lib/templates/<id>.schema.json` + `<id>.prompt.ts` and register it in `lib/templates/registry.ts`. Validation, form, voice interview, LLM prompt, and PDF all read the schema; no pipeline changes.

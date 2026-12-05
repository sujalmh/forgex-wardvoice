# Discharge Report AI — MVP

Case notes as ordered blocks → Generate → edit/review → Save / Print PDF, plus a Hey Koala voice room for a clinician-led discharge interview.

## Run

1. Copy `.env.example` to `.env`; set `DATABASE_URL` and the three LLM values:
   - `LLM_BASE_URL` — OpenAI-compatible base URL (for example `https://openrouter.ai/api/v1`)
   - `LLM_MODEL`
   - `LLM_API_KEY`
   Optionally set the Hey Koala voice and image OCR values below.
2. `npm install`
3. Apply migrations:
   - Existing/Supabase database: `npm run db:migrate` (uses session port 5432 for Prisma locks).
   - Fresh local Postgres: `npx prisma migrate dev`.
4. `npm run dev` → http://localhost:3000

Verify with `npx tsc --noEmit`, `npm run build`, `npx prisma validate`.

## Core flow

New case → add blocks: text / mic or upload audio (`AUDIO_STT_MODEL`, defaults to `LLM_MODEL`) / image or PDF OCR (when `IMAGE_OCR_PROVIDER` is set) → Generate Report → review each section: approve, edit, give feedback, or **Discuss this section** in a scoped voice room → Save → Finalize → Print / Export PDF.

**Voice room** (case header) interviews the clinician for missing or ambiguous facts, then generates the report from the notes plus the call transcript. The room uses Hey Koala Web Call; `@heykoalaai/client` joins with the server token and handles audio. Intake and section rooms start with open narration, then call the per-session `analyze_case` tool for missing or questionable fields and ask only its `next_question`. Note rooms are free dictation with no template follow-ups. Each `analyze_case` question is persisted as an agent turn and shown in the room; the client polls the session and auto-ends after `end_call`, while stop phrases end immediately without another confirmation. The mic is automatically muted while the agent speaks (450 ms release guard); repeated user segments matching the agent are suppressed as echo. Final SDK transcription segments are persisted, and ending the room completes the report. Completed intake transcripts are part of the case source for Generate, Improve, and Checks; scoped section rooms only update their section.

## LLM provider

One OpenAI-compatible Chat Completions client, configured only by:

- `LLM_BASE_URL`
- `LLM_MODEL`
- `LLM_API_KEY`

OpenRouter example:

```
LLM_BASE_URL="https://openrouter.ai/api/v1"
LLM_MODEL="<model-id>"
LLM_API_KEY="<key>"
```

No provider is built in and no URL or model is hardcoded. `x-opencode-session` is sent only when the configured base URL host is `opencode.ai`; other providers get only the bearer token.

## Voice (Hey Koala)

Set `HEYKOALA_BASE_URL`, `HEYKOALA_API_KEY`, and `APP_BASE_URL` (public HTTPS origin for webhooks). The app uses `POST /webCall` with `X-API-Key`, returns the call token to the browser, and `@heykoalaai/client` joins the room and handles audio. The app serves the agent config webhook and persists final SDK transcription segments. Without credentials the app still runs; voice endpoints return 503 and the voice entries show `Voice unavailable - Hey Koala is not configured`.

The config webhook returns the guide defaults: STT Sarvam `saaras:v3` (`en-IN`), LLM `openai/gpt-5.4-mini` at `0.4`, TTS Cartesia `cartesia/sonic-3` with the guide voice, VAD defaults tuned to 0.65 activation and 0.8 minimum interruption, and call events for room/participant lifecycle. Intake and section rooms receive an `analyze_case` tool at a per-session, token-protected URL; every room receives `end_call` at another token-protected URL. Note rooms receive no analyze tool. Override models or voice with the documented `HEYKOALA_*` env values.

Voice endpoints:

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/cases/[id]/voice` | Start a note, intake, or section room; returns the call token |
| GET | `/api/voice/sessions/[sessionId]` | Session status, transcript, result summary |
| POST | `/api/voice/sessions/[sessionId]/transcript` | Persist final SDK transcript segments |
| POST | `/api/voice/sessions/[sessionId]/end` | Complete from the stored transcript |
| POST | `/api/voice/heykhoala/config` | Agent config webhook |
| POST | `/api/voice/heykhoala/events` | Call events (observability only) |

## Add a template

Add `lib/templates/<id>.schema.json` + `<id>.prompt.ts` and register it in `lib/templates/registry.ts`. Validation, form, voice interview, LLM prompt, and PDF all read the schema; no pipeline changes.

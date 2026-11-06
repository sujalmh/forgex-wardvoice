# Discharge Report AI — MVP

Case notes as ordered blocks → Generate → edit → Save / Print PDF.

## Run (local Postgres)
1. Create DB: `CREATE DATABASE discharge_mvp;` (default `postgres` superuser, set password in `DATABASE_URL`)
2. Copy `.env.example` to `.env`, fill `DATABASE_URL`, `LLM_API_KEY`
3. Voice (`AUDIO_STT_MODEL`, default `mimo-v2.6-flash` on the same Go endpoint/key): mic takes are converted to wav in the browser when needed, then transcribed with speaker segments.
4. `npm install`
5. `npx prisma migrate dev --name init`
6. `npm run dev` → http://localhost:3000

## Flow
New case → add blocks: text notes / Dictate (mic records, AI transcribes with speaker segments) / Upload Audio (wav, mp3, ogg, m4a, flac, max 10 MB) / Import .txt — reorder blocks as needed → Generate Report → review each section: Approve, or give feedback (typed/dictated) and let AI Improve it → Save (new version) → Finalize → Print.

## Add a template
Add `lib/templates/<id>.schema.json` + `<id>.prompt.ts` and register in `lib/templates/registry.ts`. Validation, form, LLM prompt, and PDF all read the schema; no pipeline changes.

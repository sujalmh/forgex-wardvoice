# Discharge Report AI — MVP

Case notes as ordered blocks → Generate → edit → Save / Print PDF.

## Run (local Postgres)
1. Create DB: `CREATE DATABASE discharge_mvp;` (default `postgres` superuser, set password in `DATABASE_URL`)
2. Copy `.env.example` to `.env`, fill `DATABASE_URL`, `LLM_API_KEY`
3. Voice (Google medical dictation): create a GCP service account with Speech-to-Text rights, paste its JSON key as `GOOGLE_CREDENTIALS_JSON`. 60 min/month free, then $0.078/min. Or `STT_PROVIDER=openai` + `STT_MODEL=whisper-1` to use Whisper instead.
4. `npm install`
5. `npx prisma migrate dev --name init`
6. `npm run dev` → http://localhost:3000

## Flow
New case → add blocks: text notes / Dictate (mic records, Google `medical_dictation` transcribes) / Upload Audio (mp3, wav, ogg, webm, max 8 MB) / Import .txt — reorder blocks as needed → Generate Report → review each section: Approve, or give feedback (typed/dictated) and let AI Improve it → Save (new version) → Finalize → Print.

## Add a template
Add `lib/templates/<id>.schema.json` + `<id>.prompt.ts` + `lib/pdf/layouts/<id>.tsx`, register in `lib/templates/registry.ts`. No pipeline changes.

# Local setup

This is the supported way to run WardVoice. Everything runs on your machine; Vercel is optional.

## Prerequisites

- Node.js 22+ and npm
- PostgreSQL 14+ locally, or a Supabase/Postgres connection string
- Optional: `cloudflared` for a public HTTPS origin for Hey Koala webhooks
- Optional: Cloudflare R2 credentials for audio/image uploads (local disk is the default)

## 1. Clone and install

```bash
git clone https://github.com/sujalmh/forgex-wardvoice.git
cd forgex-wardvoice
npm install
```

`npm install` runs Prisma generate and copies the PDF worker into `public/`.

## 2. Configure `.env`

```bash
cp .env.example .env
```

Edit `.env`. Required values:

```dotenv
DATABASE_URL="postgresql://..."

# One OpenAI-compatible Chat Completions endpoint. No provider or model is built in.
# Current OpenCode Go example:
LLM_BASE_URL="https://opencode.ai/inference/go/openai/v1"
LLM_MODEL="deepseek-v4.1-flash"
LLM_API_KEY="<your OpenCode Go key>"

# OpenRouter instead:
# LLM_BASE_URL="https://openrouter.ai/api/v1"
# LLM_MODEL="<model-id>"
# LLM_API_KEY="<your OpenRouter key>"

VOICE_PROVIDER="heykhoala"
HEYKOALA_BASE_URL="https://worker.heykoala.ai"
HEYKOALA_API_KEY="<your Hey Koala key>"
# Public HTTPS origin of this app. See the tunnel section below.
APP_BASE_URL="https://your-public-host.example"
```

`LLM_BASE_URL`, `LLM_MODEL`, and `LLM_API_KEY` are required. `x-opencode-session` is sent automatically only when the configured base URL host is `opencode.ai`; OpenRouter and other compatible providers get only the bearer token.

Optional values:

```dotenv
# Audio transcription on the same endpoint. Blank = use LLM_MODEL.
AUDIO_STT_MODEL=""

# Hey Koala agent model/voice overrides. Blank = built-in defaults.
HEYKOALA_LLM_PROVIDER="inference"
HEYKOALA_LLM_MODEL="google/gemini-3.8-flash"
HEYKOALA_LLM_TEMPERATURE="0.4"
HEYKOALA_STT_PROVIDER="sarvam"
HEYKOALA_STT_MODEL="saaras:v3"
HEYKOALA_STT_LANGUAGE="en-IN"
HEYKOALA_TTS_PROVIDER="inference"
HEYKOALA_TTS_MODEL="cartesia/sonic-3"
HEYKOALA_TTS_VOICE="95d51f79-c397-46f9-b49a-23763d3eaa2d"
HEYKOALA_TTS_LANGUAGE="en"
HEYKOALA_NOISE_CANCELLATION="true"
HEYKOALA_NOISE_CANCELLATION_PROVIDER="krisp_viva"
HEYKOALA_NOISE_CANCELLATION_LEVEL="75"

# Image OCR is optional. Leave the provider blank to disable it.
IMAGE_OCR_PROVIDER=""
IMAGE_OCR_MODEL=""
IMAGE_OCR_API_KEY=""
IMAGE_OCR_BASE_URL=""

# Storage: local disk is the default.
STORAGE_PROVIDER="local"
UPLOAD_DIR="./uploads"
HOSPITAL_NAME="General Hospital"
```

For R2 uploads, set `STORAGE_PROVIDER="r2"` and fill `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY`. Never commit `.env` or R2 credentials.

## 3. Public origin for the voice room

Hey Koala calls back to this app for two things:

- `POST /api/voice/heykhoala/config` — the per-call agent prompt/tools/model configuration
- `POST /api/voice/heykhoala/events` — call lifecycle events

Therefore `APP_BASE_URL` must be a public HTTPS origin that Hey Koala can reach. A local-only URL is enough for text, reports, and PDFs, but not for a voice room.

For a quick demo:

```bash
cloudflared tunnel --url http://localhost:3000
```

Copy the generated `https://*.trycloudflare.com` URL into `APP_BASE_URL`, then restart the app. Quick tunnels rotate and can drop; use a named Cloudflare tunnel for a longer demo.

The app checks `APP_BASE_URL/api/voice/health` before starting a voice room. If the public origin is unreachable, room start fails fast with a clear 503 instead of creating a dead session.

## 4. Database

```bash
npm run db:migrate
npx prisma validate
```

`npm run db:migrate` runs Prisma migrations through the session pooler on port 5432, because Supabase's transaction pooler (6543) blocks the advisory locks migrations need. For a fresh local Postgres you can also use `npx prisma migrate dev`.

No seed data is required. Create a case in the UI.

## 5. Run

```bash
npm run dev
# http://localhost:3000
```

Or a production-style local run:

```bash
npm run build
npm start
```

## 6. First case

1. Open the app and create a case; choose General Discharge v1 or v2.
2. Add a note: typed text, mic/upload audio, or an image/PDF (image OCR is disabled unless configured).
3. Click **Generate report**, review/edit sections, then finalize and print or export the PDF.

Voice room:

1. Open **Voice intake** (draft case) or **Discuss this section** (report case).
2. Allow microphone access. `localhost` or the HTTPS tunnel is required for the mic.
3. Narrate the case freely. The agent listens first and does not lead with template questions.
4. After the narration it asks once whether there is anything else, then calls `analyze_case` and asks only the missing or questionable items.
5. Say “that’s all”, “done”, “stop”, or “finish” to get a brief goodbye and an automatic end. Finish remains a manual fallback.
6. **Voice note** is free dictation and does not use template follow-ups.

## 7. Verify

```bash
curl -s http://localhost:3000/api/voice/health
# {"ok":true}

curl -s -X POST http://localhost:3000/api/voice/heykhoala/config \
  -H 'content-type: application/json' -d '{}'
# {"allow":false}

curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/
# 200
```

Then create a case in the UI and add a note. No live Hey Koala call is required for these checks.

## Troubleshooting

- **Voice entries disabled / 503**: check `HEYKOALA_API_KEY`, `HEYKOALA_BASE_URL`, `VOICE_PROVIDER=heykhoala`, and a reachable public `APP_BASE_URL`. Restart after changing env. `curl <APP_BASE_URL>/api/voice/health` must return 200.
- **Config webhook returns `{allow:false}` for a real call**: the session was not found or is not active. Check `APP_BASE_URL` and the app logs.
- **Microphone blocked**: use `http://localhost:3000` or the HTTPS tunnel, allow mic for the site, then retry. Plain HTTP on a LAN address is not a secure context.
- **Echo/feedback**: use headphones; the room already mutes the mic while the agent speaks and suppresses repeated agent text. If a speakerphone is unavoidable, lower speaker volume.
- **Auto-end**: “no”, “that’s all”, “done”, “stop”, and “finish” end the room after a short goodbye. **Finish** is still available as fallback.
- **OpenRouter**: change only `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_API_KEY` for report generation. Audio/OCR models are separate optional settings.
- **Uploads**: `STORAGE_PROVIDER=local` writes under `UPLOAD_DIR`; `STORAGE_PROVIDER=r2` requires all four R2 values. On an ephemeral host, use R2 or uploads disappear.
- **Database migrations**: `npm run db:migrate` switches 6543 to 5432; if the pooler is unreachable, use a direct Postgres/Supabase session URL. `npx prisma validate` should pass before deploying.

## Security

- Never commit `.env`, API keys, R2 credentials, or `uploads/`.
- Use synthetic data only for development and demos.
- Keep the Hey Koala, LLM, and R2 keys server-side; do not put them in client code.
- Vercel is optional; local is the supported path. If you deploy, use persistent Postgres/R2 and set `APP_BASE_URL` to the deployment URL.

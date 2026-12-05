# AGENTS.md - Discharge Report AI (MVP)

## Project
Web app (Next.js + TypeScript + Prisma + local Postgres) for English discharge reports.
Cloud LLM/STT/OCR. Image OCR is config-gated and disabled until an OCR provider is set. No bookmarking. No redact util (was only for images/OCR).

Core flow: Case notes as ordered blocks (typed text blocks + mic/upload audio blocks transcribed by the audio model + image blocks OCR'd to text) -> optional voice room interview -> Generate (LLM structured output over combined blocks + transcript) -> Edit -> Save / Print PDF.

Templates: `discharge_general_v1` (17 sections, default) and `discharge_general_v2` (15 sections); the case stores its chosen `templateId`. Code must allow adding templates without pipeline rewrite.

## Stack
- Next.js App Router, TypeScript strict
- Prisma + local Postgres (`DATABASE_URL` in `.env`, never hardcoded)
- Local disk `uploads/` for audio (path in DB only)
- LLM: one OpenAI-compatible Chat Completions client driven by `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`; no provider branch. `x-opencode-session` is sent only when the base URL host is `opencode.ai`. Audio transcription uses `AUDIO_STT_MODEL` (defaults to `LLM_MODEL`, same endpoint/key, JSON transcript + speaker segments); image OCR via `IMAGE_OCR_*` (unset = feature disabled, APIs 503, UI hidden).
- PDF: one template-driven renderer (`lib/pdf/document.ts` for export, `lib/pdf/pdf-engine.tsx` for print preview)
- Voice room: `lib/voice/` Hey Koala Web Call only (`POST /webCall`, `X-API-Key`); requires `HEYKOALA_BASE_URL`, `HEYKOALA_API_KEY`, `APP_BASE_URL`. The browser joins with `@heykoalaai/client` using the `/webCall` token; intake/section rooms use open narration then the `analyze_case` tool for targeted follow-ups, while note rooms are free dictation. Each `analyze_case` question persists as an agent turn and appears in the room; the client polls the session and auto-ends on `end_call`, and stop phrases end without a second confirmation. The client gates the mic while the agent speaks (450 ms guard), suppresses repeated agent text as echo, and `/webCall` defaults to `krisp_viva` noise cancellation at level 75; one active session per case/mode is enforced. Final SDK transcript segments persist; the app ends the session and completes from the stored transcript. Voice sessions/transcripts persist in `VoiceSession`; never store the room token.

## Working Principles (must follow)
1. No overengineering. MVP only. No queues, no auth roles, no S3.
2. No redundant code, wrappers, comments, conditions. One function does one thing. Delete dead code. Comment only why, not what.
3. No redundant tests. No tests in MVP unless explicitly asked.
4. Verify all changes. `npx tsc --noEmit` + `npm run build` + manual happy-path must pass before done.
5. Think before changing. Choose close-to-optimal minimal edit. Read existing code first, reuse it.
6. Do not hardcode anything. No ports, URLs, model names, template IDs, field labels in code. Use `.env`, `lib/config.ts`, `lib/templates/registry.ts`, schema JSON.
7. Make modular code. `lib/ai/`, `lib/templates/`, `components/`, `lib/pdf/` separated. Template logic never leaks into pages/API routes.

## Rules
- Read file before editing. Keep edits minimal and scoped.
- Config: all env via `lib/config.ts` with validation. Fail fast if missing.
- Templates: schema JSON drives validation (Zod), DynamicForm UI, LLM `json_schema`, and PDF. To add template: add `schema.json` + `prompt.ts` + registry entry. No if/else on templateId in business logic.
- API routes thin: validate -> call lib function -> return. No AI/PDF logic in route files.
- Frontend: server components by default, client only for scratchpad editor / form. No extra state libs.
- DB: Prisma migrations only. No raw SQL unless required.
- Notes are `Block` rows (`caseId, kind: text|audio|image, title, text, audioPath?, imagePath?, position`). Generate combines blocks in order; empty blocks are skipped. Never store note text anywhere else.
- Voice: the interview prompt is built from the template schema and review flags; one question per turn; no invented facts. Sessions store provider/mode/section/status/transcript only — never the room token. Section rooms update only their section and reset its approval.
- Image OCR: `lib/ai/ocr.ts` gated by `imageOcrEnabled()`; no UI and 503 until `IMAGE_OCR_PROVIDER` + `IMAGE_OCR_MODEL` are set. Never mock OCR output.
- LLM: must request JSON schema, allow `null` for missing fields, never invent labs/meds. Prompt lives in `lib/templates/<id>.prompt.ts`.
- PDF: schema-driven `lib/pdf/document.ts` (export) + `lib/pdf/pdf-engine.tsx` (print). Hospital name/logo via template config/props, not hardcoded.

## Agent workflow

- **Interface session:** user-facing only. Understands the user, writes briefs, prompts the orchestrator, relays progress and blockers. Does not edit code, run builds, start servers, take screenshots, or test.
- **Orchestrator:** one top-level T3 thread. Owns the plan, milestones, file ownership, subagent assignment, integration review, verification and commits. Use the thread's configured model at `max` reasoning for itself and every worker.
- **Workers:** scoped implementation with non-overlapping file ownership. One workstream each. Run targeted checks and report evidence.
- **Critic:** a separate top-level thread on the configured critic model at `max` reasoning. Reviews screenshots and UX only. No code edits. The same critic thread re-reviews after fixes.
- **Flow:** user → interface → orchestrator → workers. Results go worker → orchestrator → interface → user. The UI gate runs after functional work: the orchestrator captures screenshots, the interface passes them to the critic, the critic returns P0/P1/P2, the orchestrator implements, the interface sends new screenshots to the same critic, and the loop repeats until pass.
- **Rules:** the interface never does execution work. The orchestrator never asks the user directly; it reports to the interface. No agent edits outside its ownership. Verification is evidence-based.

## Verify (run every time)
```
npx tsc --noEmit
npm run build
npx prisma validate
```
Manual: new case -> type + mic/upload -> Generate -> edit -> Save -> Print PDF works.

## Do Not
- Add redaction, bookmarking, auth RBAC, docker, S3, queues, i18n, test suites.
- Add wrapper types, util-of-utils, feature flags, or placeholder conditions.
- Commit `.env`, `uploads/*`, `node_modules`.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

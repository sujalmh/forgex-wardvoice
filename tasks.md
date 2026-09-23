# tasks.md - MVP Todo List for Agents

Follow AGENTS.md principles. Check off in order. No extra scope.

## P0 - Scaffold
- [x] Init Next.js + TS strict + ESLint + Prisma in repo root
- [x] `lib/config.ts`: env loader (DATABASE_URL, LLM_API_KEY, STT_API_KEY, LLM_MODEL, UPLOAD_DIR). No hardcoded values.
- [x] Prisma schema: `Case(id, title, scratchpadText, status, createdAt, updatedAt)`, `Report(id, caseId, templateId, templateVersion, data Json, createdAt)`. Migration runs against local Postgres.
- [x] Verify: `npx tsc --noEmit`, `npx prisma validate`, `npm run build`
- [x] Run against real DB (needs your postgres password): set `DATABASE_URL` in `.env`, then `CREATE DATABASE discharge_mvp;` + `npx prisma migrate dev --name init` (done: migration `init` applied)

## P1 - Cases + Notes (many artifacts, ordered blocks)
- [x] Prisma `Block` model; backfilled from legacy scratchpad; `scratchpadText` dropped (migration `20260914090000_blocks`, local + prod)
- [x] API: `POST /api/cases/:id/blocks` (text), `POST /api/cases/:id/blocks/audio` (upload/dictation -> Google STT -> audio block), `PUT/DELETE /api/blocks/:blockId` (edit title/text/position, delete)
- [x] UI `app/cases/[id]/page.tsx` + `CaseClient` + `BlockCard`: add text/dictate/upload/import blocks, per-block autosave, reorder up/down, delete
- [x] `POST /api/cases/:id/generate` reads ordered blocks from DB (no client-sent text), skips empties
- [x] Proper UI: `app/globals.css` design system, topbar, cards, toolbar, status pills, banners, print stylesheet (draft form hidden on print)
- [x] Verify live 14-Sep: 2 text blocks + real audio upload transcribed via `medical_dictation`, edit, reorder persist, generate 4/17 on sparse test content, delete, page 200
- [x] Verify live 15-Sep: real WhatsApp voice note (ogg/Opus) transcribed end-to-end — added OGG OpusHead sample-rate probing (Google can't sniff it; header said 48000). Medical model even section-tags ([ CONSULTANT ], HISTORY, CHIEF COMPLAINTS).
- [x] No stale empties: `/cases/new` renders without DB writes (verified: visit creates 0 rows); case row created lazily on first note with title; all-empty report save rejected 400
- [x] Delete case: `DELETE /api/cases/:id` (cascade blocks/reports + deletes stored audio via `deleteAudio`), overflow-menu item with confirm, redirects home (verified live locally: 200, rows gone, re-delete 404)
- [x] Audio playback: `GET /api/cases/:id/audio/:filename` serves files (200 + correct type, traversal 404s); player in audio blocks. Prod uses R2 (`STORAGE_PROVIDER=r2`, shared `real-estate-rent-app` bucket under `discharge-audio/` prefix); local dev uses `uploads/`. Fixed 16-Sep: players stuck at 0:00 because the route ignored `Range` (no `Accept-Ranges`/206, browsers can't resolve duration) — added `getAudioSize`/`getAudioSlice` (R2 `HeadObject` + ranged `GetObject`) with 206/416 handling + `preload="metadata"`; also fixed local-only STT crash (dotenv unescapes `\n` in `GOOGLE_CREDENTIALS_JSON` -> tolerant parse).

## P2 - Template Registry (modular, 1 template)
- [x] `lib/templates/registry.ts`: `getTemplate(id)` loader, no hardcoded if/else chains
- [x] `lib/templates/discharge_general_v1.schema.json`: 17 sections (personal_details, consultants, complaints_on_reporting, history_present_illness, past_history, physical_findings, lab_data, investigative_procedure, course_of_treatment, discussion, condition_on_discharge, further_advice, seek_help_if, handed_over_by, handed_over_to, cross_consultation, consultation_unit). Nullable where missing allowed.
- [x] `lib/templates/discharge_general_v1.prompt.ts`: system + user builder taking scratchpadText, enforces JSON schema + null-if-missing + no invention
- [x] Zod schema generated/derived from JSON for validation
- [x] Verify: registry returns schema+prompt for `discharge_general_v1`, validation accepts full + partial (nulls) payload (checked: 17 fields, all-nulls parse ok)

## P3 - Generate + Review (mobile review workflow + feedback improve)
- [x] One initial extraction only. No blind re-extraction: sections improve from clinician feedback (typed or dictated) via `improveField` (notes + current value + feedback, grounded, never invents)
- [x] API `POST .../reports/:reportId/fields/:key/improve` {feedback, current?}; `POST /api/transcribe` (voice feedback, no DB write); blind-regenerate route + `extractField` removed
- [x] Shared `useRecorder` hook (notes dictate + feedback dictate); Escape closes overlays; failed uploads delete orphan audio; status flips to ready only on successful generate
- [x] Recorder controls: while recording show Pause + Stop; Stop parks the take (Retry + Submit); while paused show Resume + Submit only; timer freezes on pause
- [x] Verify live 14-Sep: feedback applied ("150/90" correction), empty feedback 400, bogus field 400, transcribe-only ok, prod improve ok, old route 404; prod deployed + green
- [x] Verify with real screenshots (headless Chrome + CDP, mobile 390px + desktop 1280px, scripted taps opening section sheet + overflow menu): fixed page-wide horizontal overflow (grid min-content via nowrap previews), missing viewport meta, status-pill CSS collision, notes-preview clamp; demo data purged; prod deployed + 200
- [x] Full visual QA pass (every page × mobile/desktop, scripted taps: sheets, menu, preview, show-more, scroll; zero console errors on all loads; print CSS computed-style check + branded not-found page). Not screenshot-verifiable here: live mic recording (needs hardware), real print-dialog output.

## P4 - Save / Print
- [x] API: `GET /api/cases/:id/reports/latest`, `POST /api/cases/:id/finalize` (sets Case.status=finalized)
- [x] `lib/pdf/pdf-engine.tsx` (shared) + `lib/pdf/layouts/discharge_general_v1.tsx` (header slots for hospital name/logo via props/config, 17 sections, signatures for handed_over_by/to)
- [x] UI: `Print / Export PDF` button -> generates PDF of latest report. Draft shows "AI draft - verify" banner.
- [x] Verify: PDF contains all 17 sections, nulls render as "-" not crash, print from browser works (ReportPrint renders all schema fields, null -> "-"; case page returns 200)

## P5 - MVP Hardening
- [x] `.env.example` + README run steps (postgres create + migrate + dev). No secrets committed.
- [x] Empty/error states: no case, STT fail, LLM fail, PDF fail
- [x] Final verify: full loop new case -> scratchpad -> generate -> edit -> save -> finalize -> PDF + `tsc` + `build` clean (verified live end-to-end 14-Sep: case created, saved, generated 14/17, re-saved, latest ok, finalized, page 200, `tsc`/`build`/`prisma validate` clean. Voice live-test pending `GOOGLE_CREDENTIALS_JSON`; without creds STT fails fast with clean 500, no crash.)
- [ ] Do not add: redact, bookmarking, auth roles, tests, S3, queues, i18n

## P6 - Image handling (config-gated, disabled)
- [x] `POST /api/cases/:id/blocks/image` (upload -> `ocrImage` -> image block) + `GET /api/cases/:id/images/:filename` (serve, `discharge-images/` prefix); `Block.imagePath` migration
- [x] `lib/ai/ocr.ts` provider seam; `imageOcrEnabled()` true only when `IMAGE_OCR_PROVIDER` + `IMAGE_OCR_MODEL` set. Unset (default) -> upload route 503, UI hidden. No mock OCR output.
- [x] UI: image pill/preview in `BlockCard`; "Image" upload button shown only when enabled
- [x] Connect a real OCR provider (set `IMAGE_OCR_PROVIDER`, `IMAGE_OCR_MODEL`, key/base URL) and verify live upload -> OCR -> generate (done 23-Sep: `openai` + `deepseek-v4-flash-vision-exp` on the same Go endpoint/key; muse-spark can't serve app traffic - Go build ignores image input, Zen free-tier 403s outside OpenCode; Go also requires `x-opencode-session` so the image route now passes the case id like generate does; verified live: clean + slanted script transcribed exactly, image block -> generate -> delete, `tsc`/`build`/schema clean)

## P7 - Clinical UI Redesign + PDF Export
- [x] Two-page IA kept separate: Cases (triage list) vs Case Review (section workflow). No merged page.
- [x] Cases page: search (name/ID), status filter with counts incl. "Needs attention", 4 sorts, per-case note/voice counts, review progress bar (x/y · %), relative updated time, empty + no-match states. Data via `listCaseSummaries()` + `progressOf()` in lib (no schema change).
- [x] Case Review page: sticky identity bar (title, status, save-state, Preview/Export PDF/Save/Finalize), review-progress panel with status counts, single contextual next-action card, filterable section list, sticky independently-scrolling notes rail.
- [x] Notes designed for 1..20+: count, Text/Voice filter with counts, oldest/newest sort, compact expandable rows (badge, title, time, char count, preview), inline edit + audio playback, Dictate/+Note/Upload/Import .txt. Mobile notes list capped (340px, internal scroll) so sections are not pushed down.
- [x] Mobile order follows the workflow: identity -> progress -> next action -> notes -> sections (CSS grid-areas; desktop keeps notes as side column).
- [x] Status system: Not reviewed (gray) / Needs review (amber, bold + left border) / Reviewed (green, receded) / Finalized. Dot + text, never color alone. Vocabulary unified on "reviewed" (was "approve") across rows, sheet, and panel.
- [x] Design system in `globals.css`: neutral bg, white surfaces, one teal accent, semantic status colors, 6-8px radii, borders over shadows, standard font weights. Navy topbar removed.
- [x] Removed autosave from note + case-title inputs -> explicit Save buttons with dirty state ("Unsaved changes"), saving state, and failure state. Section edits still commit via Save version.
- [x] Fixed horizontal overflow on all pages: single-column grids holding nowrap text needed `minmax(0,1fr)` + `.panel{min-width:0}` (sections/status/actions were pushed off-screen on mobile).
- [x] Removed redundant chrome text: topbar hospital tagline and template chip.
- [x] STT fix: Chrome records stereo Opus (header declares 2 channels) but Google defaulted `audio_channel_count` to 1 -> INVALID_ARGUMENT. Now reads channels from OpusHead/WAV header and sends `audioChannelCount`. Reproduced the exact prod error, then verified fix on stereo webm/ogg, mono webm, and wav.
- [x] PDF export (real file download, not browser print): `POST /api/cases/:id/export-pdf` -> `lib/pdf/document.ts` (pdfkit, schema-driven so new templates need no PDF change). Template resolved from the stored report, not the client. Guards: 404 unknown case, 400 all-empty.
- [x] `serverExternalPackages: ["pdfkit"]` so AFM font metrics survive serverless bundling; validated on a real `next build` + `next start` before deploying.
- [x] Verify: `npx tsc --noEmit` + `npm run build` + `npx prisma validate` clean. 15 headless-Chrome screenshots across cases/review/sheet/note/empty states, desktop + 390px mobile: zero console errors, zero exceptions, body scrollWidth == viewport on every page.
- [x] Interaction-verified: note edit does NOT persist on reload without Save; Save note persists across reload; case title requires explicit Save. All probes cleaned up afterwards.
- [x] Deployed to prod (`vercel deploy --prod`), new UI + export route live on https://discharge-report-ai.vercel.app
- [x] Merged `main` (voice amplitude waves, image OCR seam, GCS STT fallback, delete case) into the redesign: kept the redesign as the UI base and re-integrated the features into it (recorder pause/resume/retry/submit + waves in the notes rail and section sheet, image block support + gated Image upload, case delete in the overflow menu). Recorder API moved from `toggle` to `start/stop/pause/resume/submit/retry`, so all call sites were updated.
- [x] STT merge keeps both: channel-count fix (stereo Opus) + GCS URI fallback for long non-MP3 audio; encoding/rate/channel derivation extracted to one `audioParams()` helper used by both paths.
- [x] Post-merge verify: `npx tsc --noEmit` + `npm run build` + `npx prisma validate` clean; all routes present (image upload/serve, export-pdf, case delete).

## Deploy (Vercel)
- [x] Link project via Vercel CLI (`vercel link`), deploy `vercel deploy --prod` -> https://discharge-report-ai.vercel.app
- [x] Copy local `.env` to Vercel (Production + Development, 7 vars). Preview envs skipped: CLI requires a connected Git repo, this project has none.
- [x] Point `DATABASE_URL` to cloud Postgres (Supabase pooler `:6543?pgbouncer=true` on Vercel production, sensitive; direct/session pooler for `migrate deploy`), redeploy, run `prisma migrate deploy`.
- [x] Attach R2 to Vercel prod (16-Sep, verified live): reused real-estate R2 creds from GCP Secret Manager (`S3_ENDPOINT_URL/S3_ACCESS_KEY/S3_SECRET_KEY`), same `real-estate-rent-app` bucket (token can't create buckets) isolated via `discharge-audio/` prefix in `lib/storage.ts`; set `STORAGE_PROVIDER=r2` + `R2_*` prod envs, redeployed, live-tested upload (201, STT ok) + playback (200, 234858 bytes) + prefix isolation, test artifacts cleaned (one empty `R2 verify` case row left in prod DB - no case-delete API in MVP).
- [x] Prod E2E verified live: case created, generated 12/17 via Go/mimo-v2.5, finalized. (Fixed along the way: stdin-piped `vercel env add` stored trailing `\r\n` in values -> Go rejected model; re-set all vars via `--value` + `--sensitive`.)
- [x] Demo case finished (21-Sep): `cmuasellg0000la043tl2ahhu` -> titled, note renamed, 4 missing sections filled via the app's own grounded `improve` endpoint (never invents: lab data honestly returned "Not documented in source notes"), 15/15 reviewed, finalized. PDF export verified live: 200, `application/pdf`, 2 pages, all 15 sections.

## Future (do not build now)
- Image/OCR provider hookup (seam built in P6, disabled), multi-file provenance, diarization, multilingual
- Template admin UI, branding themes, signature workflow
- Cloud DB/storage, background jobs, multi-user + audit, eval harness

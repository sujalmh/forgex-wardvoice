# DPDP readiness — Discharge Reports

This deployment is a demonstration. It has no accounts and no consent flow, and it must not hold real patient data. Authentication and the controls below are planned for the MVP, before any real use under India's Digital Personal Data Protection Act, 2023 and the DPDP Rules, 2025.

> **Do not enter real patient data.** This build is a proof of concept. It is open to anyone with the link, stores data indefinitely and has no audit trail.

| Core obligations | Maximum penalty | Data path |
| --- | --- | --- |
| 13 May 2027 | ₹250 crore | 4 processors |
| Rules 3 and 5–16, and Act sections 3–17, apply from this date. | For failing reasonable security safeguards under section 8(5). | Vercel, Supabase, Cloudflare and OpenCode Go, all outside India. |

## What the real product must cover

The left column is the current PoC. The right column is the minimum for a real deployment used by a hospital or clinic, where the hospital is the Data Fiduciary and this app is a Data Processor.

| Area | PoC today | MVP must have |
| --- | --- | --- |
| Authentication & access control | None. Anyone with the link can open, edit, export or delete a case. | Sign-in, roles (clinician / reviewer / admin), per-case authorization, session expiry, MFA for admins. |
| Audit trail | No record of who viewed, edited, exported or deleted anything. | Log every access and change with user, case, timestamp; keep logs and data at least one year (Rule 6). |
| Encryption & keys | TLS in transit; at-rest encryption from Supabase, R2 and Vercel defaults. | Field-level encryption or tokenisation for identifiers, key rotation, least-privilege database roles. |
| Notice & consent | No notice, no consent record. | Itemised notice (data, purpose, rights, withdrawal, complaint link) from the hospital as fiduciary; store consent version, time and purpose. |
| Data principal rights | No access, correction, erasure or nomination flow. | Published request channels, identity checks, grievance page with a 90-day response ceiling (Rule 14), DPO contact (Rule 9). |
| Retention & erasure | Cases are kept indefinitely. | Defined retention, automated purge, legal hold, at least a one-year floor before erasure (Rule 8(3)), aligned with medical-record rules. |
| Breach response | No detection or notification process. | Incident runbook, notice to affected people without delay, Board intimation plus a detailed report within 72 hours (Rule 7), and separate CERT-In reporting. |
| Cross-border processing | Data sits in Supabase (Seoul), Cloudflare R2 and Vercel (US); prompts go to OpenCode Go. | Disclose transfers, sign processor contracts, review regions, and track any government restriction under section 16. |
| Children's data | No age handling; paediatric cases are possible. | Use the healthcare exemption (Rule 12, Fourth Schedule) only for health services; the section 9(2) no-detriment duty always applies. |
| AI processing | Full notes, images and audio are sent to the model to generate text. | Processor terms with no-training and short retention, evidence in writing, de-identification before inference, human review before sign-off. |
| Processor contract | No data processing agreement with the hospital. | DPA covering purpose, security, sub-processors, breach notice, deletion and audit, with flow-down to every vendor. |
| DPIA & SDF | No impact assessment. | DPIA for health data and AI now; Significant Data Fiduciary duties (DPO in India, annual audit, localisation) if designated. |

## Where patient data goes

| Hop | What is processed | Role |
| --- | --- | --- |
| Browser → Vercel | App and API functions, region iad1 (United States). TLS. | Hosting |
| Vercel → Supabase | Postgres with notes, reports and metadata, region ap-northeast-2 (Seoul). | Database |
| Vercel → Cloudflare R2 | Audio and image objects, bucket jurisdiction per Cloudflare settings. | Object storage |
| Vercel → OpenCode Go | Text, image and audio prompts to DeepSeek V4.1 Flash and MiMo V2.6 Flash; providers document no training and zero-day retention. | AI inference |
| Vercel logs | Function logs on failure; must be scrubbed of patient content and access restricted. | Observability |

Cross-border transfer is permitted unless the Government restricts a country. It still has to be disclosed, and every vendor needs a contract that covers security and breach notice.

## Before real patients

1. Authentication, roles and per-case authorization.
2. Audit log of views, edits, exports and deletions, kept at least one year.
3. DPAs with the hospital and every sub-processor; published sub-processor list.
4. Breach runbook with Board and patient notice templates, plus the 72-hour report.
5. Retention policy, automated purge and legal hold.
6. Itemised privacy notice, consent records and a rights and grievance channel within 90 days.
7. De-identify notes and images before AI inference, rehydrate in the report.
8. DPIA covering health data, children and AI; written no-training and retention evidence.
9. Backups with a tested restore, and least-privilege access to production.
10. Remove or gate the public test pages (vision-test, audio-test) and add rate limits.

## Scope notes

- **Not legal advice.** This is an engineering summary of the Act and Rules, not a legal opinion. A healthcare privacy review is needed before a hospital pilot.
- **Children.** The healthcare exemption covers parental consent and tracking for health services only. Paediatric data still cannot be processed in a way likely to harm the child.
- **Retention.** Medical-record rules can require longer retention than the DPDP one-year floor. The MVP needs a policy that satisfies both, with documented legal holds.
- **AI.** Model providers currently document no training and zero-day retention. That must be evidenced in writing and revisited whenever the model or provider changes.

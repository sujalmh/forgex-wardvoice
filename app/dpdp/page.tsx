import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "DPDP readiness — Discharge Reports",
  description: "What this proof of concept must add before handling real patient data under India's DPDP Act 2023.",
};

const coverage = [
  {
    area: "Authentication & access control",
    poc: "None. Anyone with the link can open, edit, export or delete a case.",
    mvp: "Sign-in, roles (clinician / reviewer / admin), per-case authorization, session expiry, MFA for admins.",
  },
  {
    area: "Audit trail",
    poc: "No record of who viewed, edited, exported or deleted anything.",
    mvp: "Log every access and change with user, case, timestamp; keep logs and data at least one year (Rule 6).",
  },
  {
    area: "Encryption & keys",
    poc: "TLS in transit; at-rest encryption from Supabase, R2 and Vercel defaults.",
    mvp: "Field-level encryption or tokenisation for identifiers, key rotation, least-privilege database roles.",
  },
  {
    area: "Notice & consent",
    poc: "No notice, no consent record.",
    mvp: "Itemised notice (data, purpose, rights, withdrawal, complaint link) from the hospital as fiduciary; store consent version, time and purpose.",
  },
  {
    area: "Data principal rights",
    poc: "No access, correction, erasure or nomination flow.",
    mvp: "Published request channels, identity checks, grievance page with a 90-day response ceiling (Rule 14), DPO contact (Rule 9).",
  },
  {
    area: "Retention & erasure",
    poc: "Cases are kept indefinitely.",
    mvp: "Defined retention, automated purge, legal hold, at least a one-year floor before erasure (Rule 8(3)), aligned with medical-record rules.",
  },
  {
    area: "Breach response",
    poc: "No detection or notification process.",
    mvp: "Incident runbook, notice to affected people without delay, Board intimation plus a detailed report within 72 hours (Rule 7), and separate CERT-In reporting.",
  },
  {
    area: "Cross-border processing",
    poc: "Data sits in Supabase (Seoul), Cloudflare R2 and Vercel (US); prompts go to OpenCode Go.",
    mvp: "Disclose transfers, sign processor contracts, review regions, and track any government restriction under section 16.",
  },
  {
    area: "Children's data",
    poc: "No age handling; paediatric cases are possible.",
    mvp: "Use the healthcare exemption (Rule 12, Fourth Schedule) only for health services; the section 9(2) no-detriment duty always applies.",
  },
  {
    area: "AI processing",
    poc: "Full notes, images and audio are sent to the model to generate text.",
    mvp: "Processor terms with no-training and short retention, evidence in writing, de-identification before inference, human review before sign-off.",
  },
  {
    area: "Processor contract",
    poc: "No data processing agreement with the hospital.",
    mvp: "DPA covering purpose, security, sub-processors, breach notice, deletion and audit, with flow-down to every vendor.",
  },
  {
    area: "DPIA & SDF",
    poc: "No impact assessment.",
    mvp: "DPIA for health data and AI now; Significant Data Fiduciary duties (DPO in India, annual audit, localisation) if designated.",
  },
];

const dataPath = [
  { hop: "Browser → Vercel", detail: "App and API functions, region iad1 (United States). TLS.", role: "Hosting" },
  { hop: "Vercel → Supabase", detail: "Postgres with notes, reports and metadata, region ap-northeast-2 (Seoul).", role: "Database" },
  { hop: "Vercel → Cloudflare R2", detail: "Audio and image objects, bucket jurisdiction per Cloudflare settings.", role: "Object storage" },
  { hop: "Vercel → OpenCode Go", detail: "Text, image and audio prompts to DeepSeek V4.1 Flash and MiMo V2.6 Flash; providers document no training and zero-day retention.", role: "AI inference" },
  { hop: "Vercel logs", detail: "Function logs on failure; must be scrubbed of patient content and access restricted.", role: "Observability" },
];

const mvpChecklist = [
  "Authentication, roles and per-case authorization.",
  "Audit log of views, edits, exports and deletions, kept at least one year.",
  "DPAs with the hospital and every sub-processor; published sub-processor list.",
  "Breach runbook with Board and patient notice templates, plus the 72-hour report.",
  "Retention policy, automated purge and legal hold.",
  "Itemised privacy notice, consent records and a rights and grievance channel within 90 days.",
  "De-identify notes and images before AI inference, rehydrate in the report.",
  "DPIA covering health data, children and AI; written no-training and retention evidence.",
  "Backups with a tested restore, and least-privilege access to production.",
  "Remove or gate the public test pages (vision-test, audio-test) and add rate limits.",
];

export default function DpdpPage() {
  return (
    <div className="container">
      <div className="dpdp-hero">
        <span className="eyebrow">Proof of concept</span>
        <h1>DPDP readiness</h1>
        <p className="dpdp-lead">
          This deployment is a demonstration. It has no accounts and no consent flow, and it must not hold real patient data.
          Authentication and the controls below are planned for the MVP, before any real use under India&rsquo;s Digital
          Personal Data Protection Act, 2023 and the DPDP Rules, 2025.
        </p>
      </div>

      <div className="banner banner-info" role="note">
        <strong>Do not enter real patient data.</strong> This build is a proof of concept. It is open to anyone with the
        link, stores data indefinitely and has no audit trail.
      </div>

      <div className="dpdp-stats">
        <div className="dpdp-stat">
          <span className="eyebrow">Core obligations</span>
          <strong>13 May 2027</strong>
          <span className="muted">Rules 3 and 5–16, and Act sections 3–17, apply from this date.</span>
        </div>
        <div className="dpdp-stat">
          <span className="eyebrow">Maximum penalty</span>
          <strong>₹250 crore</strong>
          <span className="muted">For failing reasonable security safeguards under section 8(5).</span>
        </div>
        <div className="dpdp-stat">
          <span className="eyebrow">Data path</span>
          <strong>4 processors</strong>
          <span className="muted">Vercel, Supabase, Cloudflare and OpenCode Go, all outside India.</span>
        </div>
      </div>

      <section className="dpdp-section" aria-labelledby="coverage">
        <h2 id="coverage">What the real product must cover</h2>
        <p className="muted">
          The left column is the current PoC. The right column is the minimum for a real deployment used by a hospital or
          clinic, where the hospital is the Data Fiduciary and this app is a Data Processor.
        </p>
        <div className="dpdp-scroll">
          <table className="dpdp-table">
            <thead>
              <tr>
                <th scope="col">Area</th>
                <th scope="col">PoC today</th>
                <th scope="col">MVP must have</th>
              </tr>
            </thead>
            <tbody>
              {coverage.map((row) => (
                <tr key={row.area}>
                  <td>{row.area}</td>
                  <td>{row.poc}</td>
                  <td>{row.mvp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="dpdp-section" aria-labelledby="data-path">
        <h2 id="data-path">Where patient data goes</h2>
        <div className="dpdp-scroll">
          <table className="dpdp-table">
            <thead>
              <tr>
                <th scope="col">Hop</th>
                <th scope="col">What is processed</th>
                <th scope="col">Role</th>
              </tr>
            </thead>
            <tbody>
              {dataPath.map((row) => (
                <tr key={row.hop}>
                  <td>{row.hop}</td>
                  <td>{row.detail}</td>
                  <td>{row.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="dpdp-note">
          Cross-border transfer is permitted unless the Government restricts a country. It still has to be disclosed, and
          every vendor needs a contract that covers security and breach notice.
        </p>
      </section>

      <section className="dpdp-section" aria-labelledby="mvp-list">
        <h2 id="mvp-list">Before real patients</h2>
        <ol className="dpdp-list">
          {mvpChecklist.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </section>

      <section className="dpdp-section" aria-labelledby="notes">
        <h2 id="notes">Scope notes</h2>
        <ul className="dpdp-list">
          <li>
            <strong>Not legal advice.</strong> This is an engineering summary of the Act and Rules, not a legal opinion.
            A healthcare privacy review is needed before a hospital pilot.
          </li>
          <li>
            <strong>Children.</strong> The healthcare exemption covers parental consent and tracking for health services
            only. Paediatric data still cannot be processed in a way likely to harm the child.
          </li>
          <li>
            <strong>Retention.</strong> Medical-record rules can require longer retention than the DPDP one-year floor.
            The MVP needs a policy that satisfies both, with documented legal holds.
          </li>
          <li>
            <strong>AI.</strong> Model providers currently document no training and zero-day retention. That must be
            evidenced in writing and revisited whenever the model or provider changes.
          </li>
        </ul>
      </section>
    </div>
  );
}

import type { TemplateDefinition } from "@/lib/templates/registry";

export function ReportPrint({ template, data, hospitalName }: { template: TemplateDefinition; data: Record<string, string | null>; hospitalName: string }) {
  return (
    <div id="print-area" className="print-sheet">
      <h1>DISCHARGE SUMMARY</h1>
      <h2>{hospitalName}</h2>
      <p className="muted">{template.name} · AI draft — verify before sign-off.</p>
      {template.fields.map((f) => (
        <section key={f.key} className="print-section">
          <h4>{f.label}</h4>
          <p style={{ whiteSpace: "pre-wrap" }}>{data[f.key] ?? "-"}</p>
        </section>
      ))}
    </div>
  );
}

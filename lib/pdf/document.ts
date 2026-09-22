import PDFDocument from "pdfkit";
import type { TemplateDefinition } from "@/lib/templates/registry";

// Server-side PDF export. Driven entirely by the template schema, so adding a
// template needs no PDF change: labels and section order come from schema JSON.
export function renderDischargePdf(
  template: TemplateDefinition,
  data: Record<string, string | null>,
  opts: { hospitalName: string; caseRef: string; generatedAt: Date }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 48, bottom: 48, left: 52, right: 52 },
      info: { Title: `Discharge Summary — ${opts.caseRef}` },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.font("Helvetica-Bold").fontSize(16).text("DISCHARGE SUMMARY");
    doc.moveDown(0.25);
    doc.font("Helvetica").fontSize(12).text(opts.hospitalName);
    doc.moveDown(0.25);
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#5c6f80")
      .text(
        `${template.name} · AI draft — verify before sign-off · Case ${opts.caseRef} · Generated ${opts.generatedAt.toLocaleString()}`
      );
    doc.moveDown(0.5);
    doc.fillColor("#17242f");

    doc
      .moveTo(doc.page.margins.left, doc.y)
      .lineTo(doc.page.width - doc.page.margins.right, doc.y)
      .strokeColor("#dbe2e9")
      .stroke();
    doc.moveDown(0.75);

    for (const f of template.fields) {
      const value = (data[f.key] ?? "").trim();
      doc.font("Helvetica-Bold").fontSize(11).text(f.label);
      doc.moveDown(0.25);
      doc.font("Helvetica").fontSize(10.5).text(value || "—");
      doc.moveDown(0.75);
    }

    doc.end();
  });
}

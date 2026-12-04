"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { TemplateDefinition } from "@/lib/templates/registry";

export function NewCaseClient({
  templates,
  initialTemplateId,
}: {
  templates: TemplateDefinition[];
  initialTemplateId: string;
}) {
  const router = useRouter();
  const [templateId, setTemplateId] = useState(initialTemplateId);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const name = title.trim();
    if (!name) {
      setError("Enter a case name.");
      titleRef.current?.focus();
      return;
    }
    if (creating) return;
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: name, templateId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.id) throw new Error(json?.error || "Could not create case");
      router.push(`/cases/${json.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create case");
      setCreating(false);
    }
  }

  return (
    <div className="container">
      <div className="new-case-intro">
      <form className="new-case-form" onSubmit={create} noValidate>
        <div className="new-case-field">
          <span className="eyebrow">Template</span>
          <div className="template-options" role="radiogroup" aria-label="Discharge template">
            {templates.map((t) => (
              <label key={t.id} className={`template-option${templateId === t.id ? " selected" : ""}`}>
                <input
                  type="radio"
                  name="template"
                  value={t.id}
                  checked={templateId === t.id}
                  onChange={() => setTemplateId(t.id)}
                />
                <span className="template-option-main">
                  <span className="template-option-name">{t.name} v{t.version}</span>
                  <span className="template-option-meta">{t.fields.length} sections</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <label className="new-case-name">
          <span className="eyebrow">Case name</span>
          <input
            ref={titleRef}
            className="input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError("");
            }}
            placeholder="e.g. Community-acquired pneumonia"
            aria-required="true"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "new-case-error" : undefined}
          />
        </label>
        {error && <p className="field-error" id="new-case-error" role="alert">{error}</p>}

        <button type="submit" className="btn btn-primary new-case-submit" disabled={creating}>
          {creating ? <><span className="spin" aria-hidden="true" /> Creating…</> : "Create case"}
        </button>
      </form>
      </div>
    </div>
  );
}

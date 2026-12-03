// Deterministic post-checks for generated reports. No extra model calls:
// compare values/units against the source notes, look for dropped negatives,
// and flag clinical categories the notes never mention.

export type ReviewFlag = {
  kind: "value" | "missing" | "negative";
  section?: string;
  detail: string;
};

const UNIT_ALIASES: Record<string, string> = {
  "mg/dl": "mg/dl",
  "g/dl": "g/dl",
  "mmol/l": "mmol/l",
  "mg": "mg",
  "mcg": "mcg",
  "µg": "mcg",
  ug: "mcg",
  "g": "g",
  gm: "g",
  kg: "kg",
  ml: "ml",
  cc: "ml",
  l: "l",
  liter: "l",
  liters: "l",
  "%": "%",
  mmhg: "mmhg",
  bpm: "bpm",
  unit: "unit",
  units: "unit",
  iu: "unit",
  meq: "meq",
  mmol: "mmol",
  "/min": "/min",
  "/mm3": "/mm3",
  "/µl": "/µl",
  "/ul": "/µl",
  cm: "cm",
  mm: "mm",
};

const VALUE_RE =
  /(\d+(?:[.,]\d+)?(?:\s*(?:\/|to|[–-])\s*\d+(?:[.,]\d+)?)?)\s*(mg\/dl|g\/dl|mmol\/l|mg|mcg|µg|ug|gm|kg|ml|cc|liters?|l|%|mmhg|bpm|units?|iu|meq|mmol|\/min|\/mm3|\/µl|\/ul|cm|mm)\b/gi;

function canonicalValue(number: string, unit: string): string {
  const n = number.replace(/,/g, "").replace(/\s*(?:\/|to|[–-])\s*/g, "-");
  const u = UNIT_ALIASES[unit.toLowerCase().replace(/\./g, "")] ?? unit.toLowerCase();
  return `${n}${u}`;
}

function valuesIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(VALUE_RE)) out.push(canonicalValue(m[1], m[2]));
  return out;
}

function numbersIn(value: string): number[] {
  return (value.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

function unitOf(value: string): string {
  return value.replace(/^[\d.-]+/, "");
}

function shifted(value: string): string[] {
  const unit = unitOf(value);
  const n = numbersIn(value);
  if (!n.length) return [];
  return [n[0] / 10, n[0] * 10, n[0] / 100, n[0] * 100].map((x) =>
    `${Number(x.toFixed(6))}${unit}`.replace("-", "")
  );
}

const NEGATION_RE = /\b(?:no|denies|denied|without|negative for|nil)\s+([a-z][a-z-]*(?:\s+[a-z][a-z-]*){0,3})/gi;

const NEGATION_STOP = new Set([
  "significant", "other", "further", "change", "complaints", "complaint", "history", "issues", "issue",
  "evidence", "signs", "sign", "any", "the", "this", "that", "known", "active", "new", "acute",
]);

const MISSING_CHECKS: { id: string; label: string; re: RegExp }[] = [
  { id: "age", label: "patient age or sex", re: /\b\d{1,3}\s*\/\s*[mf]\b|\b\d{1,3}\s*[- ]?\s*(?:y|yr|yrs|year|years|y\/o)\b|\b\d{1,3}-year-old\b|\b(male|female|boy|girl|infant|newborn)\b/i },
  { id: "dates", label: "admission or discharge dates", re: /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{4}-\d{1,2}-\d{1,2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b/i },
  { id: "diagnosis", label: "a diagnosis or impression", re: /\b(diagnos\w*|impression|assessment|provisional)\b/i },
  { id: "meds", label: "medications", re: /\b(tab|tabs|cap|caps|syp|susp|inj|injection|tablet|capsule|rx|prescri\w*|medication\w*|medicine\w*|drug\w*|dose|dosage)\b/i },
  { id: "labs", label: "lab results", re: /\b(hb|hgb|wbc|rbc|platelets?|creatinine|bun|sodium|potassium|glucose|hba1c|crp|esr|tsh|bilirubin|ast|alt|inr)\b|\d+(?:[.,]\d+)?\s*(?:g\/dl|mg\/dl|mmol\/l|\/mm3|iu\/l|%)/i },
  { id: "vitals", label: "vital signs", re: /\b(bp|blood pressure|hr|heart rate|pulse|temp|temperature|spo2|o2 sat|rr|respiratory rate)\b/i },
  { id: "allergies", label: "allergies", re: /\b(allerg\w*|nkda)\b/i },
  { id: "followup", label: "follow-up or discharge advice", re: /\b(follow[\s-]?up|review|advice|advised|return|next visit)\b/i },
  { id: "condition", label: "the condition at discharge", re: /\b(discharg\w*|stable|improved|afebrile)\b/i },
  { id: "course", label: "the hospital course or treatment given", re: /\b(course|treated|started|given|administered|therapy|procedure|surgery)\b/i },
];

const DIAGNOSIS_KEYS = ["final_diagnosis", "diagnosis", "discussion", "assessment", "impression"];

function reportCoversTopic(id: string, data?: Record<string, string | null>): boolean {
  if (id !== "diagnosis" || !data) return false;
  return DIAGNOSIS_KEYS.some((key) => Boolean(data[key]?.trim()));
}

export function missingTopics(
  source: string,
  data?: Record<string, string | null>
): { id: string; label: string }[] {
  return MISSING_CHECKS.filter((check) => !check.re.test(source) && !reportCoversTopic(check.id, data)).map(
    ({ id, label }) => ({ id, label })
  );
}

function negationTargets(source: string): string[] {
  const out = new Set<string>();
  for (const m of source.matchAll(NEGATION_RE)) {
    const phrase = m[1].toLowerCase().trim();
    if (!phrase || NEGATION_STOP.has(phrase.split(/\s+/)[0])) continue;
    out.add(phrase);
  }
  return [...out];
}

export function reviewFlags(source: string, data: Record<string, string | null>): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  const reportText = Object.values(data).filter(Boolean).join("\n");
  const sourceValues = new Set(valuesIn(source));
  const byNumber = new Map<number, Set<string>>();
  for (const v of sourceValues) {
    for (const n of numbersIn(v)) {
      byNumber.set(n, (byNumber.get(n) ?? new Set()).add(unitOf(v)));
    }
  }

  for (const [key, value] of Object.entries(data)) {
    if (!value) continue;
    for (const v of valuesIn(value)) {
      if (sourceValues.has(v)) continue;
      const near = shifted(v).filter((s) => sourceValues.has(s));
      if (near.length) {
        flags.push({ kind: "value", section: key, detail: `Possible decimal shift: ${v} — notes have ${near[0]}` });
        continue;
      }
      const unit = unitOf(v);
      const sameNumber = numbersIn(v).find((n) => byNumber.has(n));
      if (sameNumber !== undefined) {
        const units = [...(byNumber.get(sameNumber) ?? [])];
        if (units.length && !units.includes(unit)) {
          flags.push({ kind: "value", section: key, detail: `Unit differs: ${v} — notes have ${sameNumber}${units[0]}` });
          continue;
        }
      }
      flags.push({ kind: "value", section: key, detail: `Value not found in notes: ${v}` });
    }
  }

  for (const topic of missingTopics(source, data)) {
    flags.push({ kind: "missing", detail: `Notes do not mention ${topic.label}` });
  }

  for (const phrase of negationTargets(source)) {
    const words = phrase.split(/\s+/).filter((w) => w.length > 2 && !NEGATION_STOP.has(w));
    if (!words.length) continue;
    const word = words[0].replace(/[^a-z-]/g, "");
    // The report must keep the negation near the term, not just the noun.
    const kept = new RegExp(`\\b(?:no|denies|denied|without|negative for|nil)\\b[^.]{0,80}\\b${word}\\b`, "i").test(reportText);
    if (!kept) flags.push({ kind: "negative", detail: `Dropped negative: notes say "no ${phrase}"` });
  }

  return flags.slice(0, 40);
}

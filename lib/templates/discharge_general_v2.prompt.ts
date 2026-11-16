import type { TemplateDefinition } from "./registry";

export const SYSTEM_PROMPT =
  "You extract an English hospital DISCHARGE SUMMARY from case notes. Output only JSON matching the schema. Use null for missing info. Never invent labs, medicines, doses, dates, or names. Keep every clinically significant negative exactly as written (no fever, denies chest pain, no infection, NKDA); a negative is a clinical fact and must not be dropped or flipped. Keep values concise and clinical. Image notes carry 'Document: <what the page is> [confidence]' + 'Summary: <what it belongs to and covers>' context plus structured OCR sections marked ## Heading [confidence: 0.00-1.00] with labeled item lines 'Label: value [confidence: 0.00-1.00]': use the Document/Summary lines only as context to place facts, weigh high-confidence items normally, treat items below 0.50 as uncertain and use null when only such items support a field. Never copy the Document/Summary lines, headers, labels, tags, or // notes into the output.";

const HINTS: Record<string, string> = {
  department: "e.g. DEPARTMENT OF CARDIOLOGY. Null if unknown.",
  patient_details:
    "Include if present: Patient Name, UHID, Address, Doctor Name, Secondary Doctor, Admission Date (DD/MM/YYYY), Age/Sex, Visit Type (IPD/Emergency/Other), Admission No., Discharge Date (DD/MM/YYYY), ABHA No. Omit missing items, never invent.",
  consultants: "List as 'Dr. Name' lines. Null if none mentioned.",
  final_diagnosis: "Numbered list: primary, secondary, complications. Null if none.",
  complaints_on_reporting: "C/O main complaint since duration.",
  history_present_illness:
    "Narrative: usual state of health until duration ago, main symptom, associated symptoms, relevant negatives.",
  past_history: "Known conditions with duration, prior hospitalization/procedure/surgery, medication history, comorbidities.",
  physical_findings:
    "General condition, PR bpm, BP mmHg, SpO2% + support, RR/min, Temp C, plus systemic: CVS, CNS, P/A, RS.",
  lab_data: "Relevant investigations and results. Append 'As enclosed.' only if notes say so.",
  investigative_procedures: "Each investigation with date + findings/impression.",
  therapeutic_procedures: "Each procedure with date.",
  course_of_treatment:
    "Chronological narrative: presenting condition, procedure/intervention + date, ward/ICU/HDU stay, treatment, oxygen/ventilatory support, medications, investigations, consults, progression, complications, shifts, condition at discharge.",
  condition_on_discharge:
    "Stable/improved/etc., drains/catheters in situ, oxygen requirement + device, target SpO2%, ongoing requirements.",
  further_advice:
    "Numbered: devices to continue, oxygen/supportive therapy dose, TAB/SYP with strength-frequency-duration, incentive spirometry, follow-up hospital/department + interval + OPD day/date + required investigations + device review/removal.",
  seek_help_if:
    "Warning symptoms, emergency contact/department, appointment phone + timings. Null if none mentioned.",
};

export function buildUserPrompt(t: TemplateDefinition, scratchpadText: string): string {
  const keys = t.fields
    .map((f) => `"${f.key}": string | null  // ${f.label}${HINTS[f.key] ? ` — ${HINTS[f.key]}` : ""}`)
    .join("\n");
  return `Template ${t.id} v${t.version}. Return ONLY a JSON object with exactly these keys:\n${keys}\n\nRules: use null for missing info. Never invent labs, medicines, doses, dates, or names. Keep every clinically significant negative exactly as written (no fever, denies chest pain, no infection, NKDA); a negative is a clinical fact and must not be dropped or flipped. Keep values concise and clinical. Image notes carry 'Document:'/'Summary:' context lines plus OCR items 'Label: value [confidence: x.xx]' (below 0.50 is uncertain); use the context only to place facts, never copy Document/Summary lines, labels, headers, or tags into values.\n\nScratchpad:\n${scratchpadText}`;
}

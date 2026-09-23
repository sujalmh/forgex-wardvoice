import schemaV2 from "./discharge_general_v2.schema.json";
import * as promptV2 from "./discharge_general_v2.prompt";

export type TemplateField = { key: string; label: string; type: string; hint?: string };
export type TemplateDefinition = {
  id: string;
  name: string;
  version: number;
  fields: TemplateField[];
};

const templates: Record<string, TemplateDefinition> = {
  [schemaV2.id]: schemaV2 as TemplateDefinition,
};

type PromptModule = { SYSTEM_PROMPT: string; buildUserPrompt: (t: TemplateDefinition, s: string) => string };

const prompts: Record<string, PromptModule> = {
  [schemaV2.id]: promptV2,
};

export const DEFAULT_TEMPLATE_ID = schemaV2.id;

export function getTemplate(id: string): TemplateDefinition {
  const t = templates[id];
  if (!t) throw new Error(`Unknown template ${id}`);
  return t;
}

// Legacy stored reports may reference removed templates; resolve those to
// the current default instead of throwing.
export function getTemplateOrDefault(id: string): TemplateDefinition {
  try {
    return getTemplate(id);
  } catch {
    return getTemplate(DEFAULT_TEMPLATE_ID);
  }
}

export function listTemplates(): TemplateDefinition[] {
  return Object.values(templates);
}

export function getPrompt(id: string): PromptModule {
  const p = prompts[id];
  if (!p) throw new Error(`Unknown template ${id}`);
  return p;
}

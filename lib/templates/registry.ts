import schemaV1 from "./discharge_general_v1.schema.json";
import schemaV2 from "./discharge_general_v2.schema.json";
import * as promptV1 from "./discharge_general_v1.prompt";
import * as promptV2 from "./discharge_general_v2.prompt";

export type TemplateField = { key: string; label: string; type: string; hint?: string };
export type TemplateDefinition = {
  id: string;
  name: string;
  version: number;
  fields: TemplateField[];
};

const templates: Record<string, TemplateDefinition> = {
  [schemaV1.id]: schemaV1 as TemplateDefinition,
  [schemaV2.id]: schemaV2 as TemplateDefinition,
};

type PromptModule = { SYSTEM_PROMPT: string; buildUserPrompt: (t: TemplateDefinition, s: string) => string };

const prompts: Record<string, PromptModule> = {
  [schemaV1.id]: promptV1,
  [schemaV2.id]: promptV2,
};

export const DEFAULT_TEMPLATE_ID = schemaV1.id;

export function getTemplate(id: string): TemplateDefinition {
  const t = templates[id];
  if (!t) throw new Error(`Unknown template ${id}`);
  return t;
}

export function hasTemplate(id: string): boolean {
  return id in templates;
}

export function listTemplates(): TemplateDefinition[] {
  return Object.values(templates);
}

export function getPrompt(id: string): PromptModule {
  const p = prompts[id];
  if (!p) throw new Error(`Unknown template ${id}`);
  return p;
}

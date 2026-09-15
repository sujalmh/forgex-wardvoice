import schema from "./discharge_general_v1.schema.json";

export type TemplateField = { key: string; label: string; type: string };
export type TemplateDefinition = {
  id: string;
  name: string;
  version: number;
  fields: TemplateField[];
};

const templates: Record<string, TemplateDefinition> = {
  [schema.id]: schema as TemplateDefinition,
};

export const DEFAULT_TEMPLATE_ID = schema.id;

export function getTemplate(id: string): TemplateDefinition {
  const t = templates[id];
  if (!t) throw new Error(`Unknown template ${id}`);
  return t;
}

export function listTemplates(): TemplateDefinition[] {
  return Object.values(templates);
}

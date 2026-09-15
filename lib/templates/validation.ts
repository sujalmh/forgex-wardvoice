import { z } from "zod";
import type { TemplateDefinition } from "./registry";

export function zodForTemplate(t: TemplateDefinition) {
  return z.object(
    Object.fromEntries(t.fields.map((f) => [f.key, z.string().nullable()]))
  );
}

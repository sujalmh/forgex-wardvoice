import { listTemplates, DEFAULT_TEMPLATE_ID } from "@/lib/templates/registry";
import { NewCaseClient } from "./NewCaseClient";

export const dynamic = "force-dynamic";

export default function NewCasePage() {
  return <NewCaseClient templates={listTemplates()} initialTemplateId={DEFAULT_TEMPLATE_ID} />;
}

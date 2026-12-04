import { config } from "@/lib/config";
import { imageOcrEnabled } from "@/lib/ai/ocr";
import { listTemplates, DEFAULT_TEMPLATE_ID } from "@/lib/templates/registry";
import { CaseClient } from "../[id]/CaseClient";

export const dynamic = "force-dynamic";

// Unsaved draft: no DB row exists until the first note is added.
export default async function NewCasePage() {
  return (
    <CaseClient
      key="new"
      id={null}
      hospitalName={config.hospitalName}
      imageEnabled={imageOcrEnabled()}
      initialTitle=""
      initialBlocks={[]}
      initialStatus="draft"
      initialReport={null}
      initialFlags={[]}
      templates={listTemplates()}
      initialTemplateId={DEFAULT_TEMPLATE_ID}
    />
  );
}

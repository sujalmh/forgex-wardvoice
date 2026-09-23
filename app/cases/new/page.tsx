import { config } from "@/lib/config";
import { imageOcrEnabled } from "@/lib/ai/ocr";
import { getTemplate, DEFAULT_TEMPLATE_ID } from "@/lib/templates/registry";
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
      initialTitle="Untitled case"
      initialBlocks={[]}
      initialStatus="draft"
      initialReport={null}
      template={getTemplate(DEFAULT_TEMPLATE_ID)}
    />
  );
}

import { listVisionTestModels } from "@/lib/ai/ocr";
import { VisionTestClient } from "./VisionTestClient";

export const dynamic = "force-dynamic";

export default async function VisionTestPage() {
  return <VisionTestClient models={listVisionTestModels()} />;
}

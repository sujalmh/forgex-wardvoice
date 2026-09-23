import { listModels } from "@/lib/ai/ocr";
import { VisionTestClient } from "./VisionTestClient";

export const dynamic = "force-dynamic";

export default async function VisionTestPage() {
  const models = await listModels().catch(() => [] as string[]);
  return <VisionTestClient models={models} />;
}

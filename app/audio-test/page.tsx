import { listSttTestModels } from "@/lib/ai/stt";
import { AudioTestClient } from "./AudioTestClient";

export const dynamic = "force-dynamic";

export default async function AudioTestPage() {
  const models = await listSttTestModels().catch(() => [] as string[]);
  return <AudioTestClient models={models} />;
}

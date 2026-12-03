import { listSttTestModels } from "@/lib/ai/stt";
import { AudioTestClient } from "./AudioTestClient";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AudioTestPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const models = await listSttTestModels().catch(() => [] as string[]);
  return <AudioTestClient models={models} />;
}

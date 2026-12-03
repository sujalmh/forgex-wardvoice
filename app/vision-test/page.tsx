import { listVisionTestModels } from "@/lib/ai/ocr";
import { VisionTestClient } from "./VisionTestClient";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function VisionTestPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <VisionTestClient models={listVisionTestModels()} />;
}

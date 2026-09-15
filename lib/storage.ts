import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { config } from "./config";

// Shared R2 bucket with the real-estate app; isolate discharge audio via prefix.
const R2_PREFIX = "discharge-audio/";

function r2(): S3Client {
  if (!config.r2Endpoint || !config.r2Bucket || !config.r2AccessKeyId || !config.r2SecretAccessKey) {
    throw new Error("R2 storage is not configured (R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY)");
  }
  return new S3Client({
    region: "auto",
    endpoint: config.r2Endpoint,
    credentials: { accessKeyId: config.r2AccessKeyId, secretAccessKey: config.r2SecretAccessKey },
  });
}

export async function putAudio(key: string, body: Buffer, contentType: string): Promise<void> {
  if (config.storageProvider === "r2") {
    await r2().send(new PutObjectCommand({ Bucket: config.r2Bucket, Key: `${R2_PREFIX}${key}`, Body: body, ContentType: contentType }));
    return;
  }
  await mkdir(config.uploadDir, { recursive: true });
  await writeFile(join(config.uploadDir, key), body);
}

export async function getAudio(key: string): Promise<Buffer | null> {
  if (config.storageProvider === "r2") {
    try {
      const res = await r2().send(new GetObjectCommand({ Bucket: config.r2Bucket, Key: `${R2_PREFIX}${key}` }));
      if (!res.Body) return null;
      return Buffer.from(await res.Body.transformToByteArray());
    } catch {
      return null;
    }
  }
  try {
    return await readFile(join(config.uploadDir, key));
  } catch {
    return null;
  }
}

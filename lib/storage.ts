import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { config } from "./config";

// Shared R2 bucket with the real-estate app; isolate objects per kind via prefix.
const PREFIX = { audio: "discharge-audio/", image: "discharge-images/" } as const;
export type ObjectKind = keyof typeof PREFIX;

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

export async function putObject(kind: ObjectKind, key: string, body: Buffer, contentType: string): Promise<void> {
  if (config.storageProvider === "r2") {
    await r2().send(new PutObjectCommand({ Bucket: config.r2Bucket, Key: `${PREFIX[kind]}${key}`, Body: body, ContentType: contentType }));
    return;
  }
  await mkdir(config.uploadDir, { recursive: true });
  await writeFile(join(config.uploadDir, key), body);
}

export async function getObject(kind: ObjectKind, key: string): Promise<Buffer | null> {
  if (config.storageProvider === "r2") {
    try {
      const res = await r2().send(new GetObjectCommand({ Bucket: config.r2Bucket, Key: `${PREFIX[kind]}${key}` }));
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

// Byte ranges let browsers seek and resolve audio duration; without them players stick at 0:00.
export async function getObjectSize(kind: ObjectKind, key: string): Promise<number | null> {
  if (config.storageProvider === "r2") {
    try {
      const res = await r2().send(new HeadObjectCommand({ Bucket: config.r2Bucket, Key: `${PREFIX[kind]}${key}` }));
      return res.ContentLength ?? null;
    } catch {
      return null;
    }
  }
  try {
    return (await stat(join(config.uploadDir, key))).size;
  } catch {
    return null;
  }
}

export async function getObjectSlice(kind: ObjectKind, key: string, start: number, end: number): Promise<Uint8Array | null> {
  if (config.storageProvider === "r2") {
    try {
      const res = await r2().send(
        new GetObjectCommand({ Bucket: config.r2Bucket, Key: `${PREFIX[kind]}${key}`, Range: `bytes=${start}-${end}` }),
      );
      if (!res.Body) return null;
      return await res.Body.transformToByteArray();
    } catch {
      return null;
    }
  }
  try {
    return (await readFile(join(config.uploadDir, key))).subarray(start, end + 1);
  } catch {
    return null;
  }
}

export async function deleteObject(kind: ObjectKind, key: string): Promise<void> {
  if (config.storageProvider === "r2") {
    await r2().send(new DeleteObjectCommand({ Bucket: config.r2Bucket, Key: `${PREFIX[kind]}${key}` }));
    return;
  }
  await unlink(join(config.uploadDir, key)).catch(() => {});
}

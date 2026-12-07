/** Media storage: S3/MinIO when S3_ENDPOINT/S3_BUCKET are set, otherwise a local folder. */
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadBucketCommand, CreateBucketCommand } from "@aws-sdk/client-s3";
import { promises as fs } from "fs";
import path from "path";

const bucket = process.env.S3_BUCKET ?? "";
const useS3 = !!(process.env.S3_ENDPOINT && bucket) && process.env.STORAGE_DRIVER !== "local";
const localRoot = process.env.MEDIA_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "media-data");

let s3: S3Client | null = null;
function client() {
  if (!s3) {
    s3 = new S3Client({
      region: process.env.S3_REGION ?? "us-east-1",
      endpoint: process.env.S3_ENDPOINT,
      forcePathStyle: true,
      credentials: { accessKeyId: process.env.S3_ACCESS_KEY ?? "", secretAccessKey: process.env.S3_SECRET_KEY ?? "" },
    });
  }
  return s3;
}

let bucketChecked = false;
async function ensureBucket() {
  if (bucketChecked) return;
  try { await client().send(new HeadBucketCommand({ Bucket: bucket })); }
  catch { await client().send(new CreateBucketCommand({ Bucket: bucket })).catch(() => {}); }
  bucketChecked = true;
}

function safeKey(key: string) {
  if (key.includes("..") || key.startsWith("/")) throw new Error("bad key");
  return key;
}

export const storageDriver = useS3 ? "s3" : "local";

export async function putObject(key: string, body: Buffer, contentType: string) {
  key = safeKey(key);
  if (useS3) {
    await ensureBucket();
    await client().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
    return;
  }
  const p = path.join(/*turbopackIgnore: true*/ localRoot, key);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, body);
  await fs.writeFile(p + ".type", contentType);
}

export async function getObject(key: string): Promise<{ body: Buffer; contentType: string } | null> {
  key = safeKey(key);
  try {
    if (useS3) {
      const r = await client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      const bytes = await r.Body!.transformToByteArray();
      return { body: Buffer.from(bytes), contentType: r.ContentType ?? "application/octet-stream" };
    }
    const p = path.join(/*turbopackIgnore: true*/ localRoot, key);
    const body = await fs.readFile(p);
    const contentType = await fs.readFile(p + ".type", "utf8").catch(() => "application/octet-stream");
    return { body, contentType };
  } catch {
    return null;
  }
}

export async function deleteObject(key: string) {
  key = safeKey(key);
  if (useS3) { await client().send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => {}); return; }
  const p = path.join(/*turbopackIgnore: true*/ localRoot, key);
  await fs.rm(p, { force: true }); await fs.rm(p + ".type", { force: true });
}

export const mediaUrl = (key: string) => `/api/media/${key}`;

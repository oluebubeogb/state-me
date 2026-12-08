/** Store an uploaded image as a media row with public (metadata-free) copies, or byte-for-byte when asIs is set. */
import { randomUUID } from "crypto";
import { db, schema } from "@/db";
import { putObject } from "./storage";
import { publicCopy, thumbnail } from "./images";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const isImageType = (t: string) => t in EXT;

export async function storeImage(ownerType: string, ownerId: string, file: { data: Buffer; type: string; name: string }, opts: { caption?: string | null; asIs?: boolean; uploadedBy?: string | null } = {}) {
  if (!isImageType(file.type)) throw new Error("Upload a JPEG, PNG or WebP image.");
  if (file.data.length > 15 * 1024 * 1024) throw new Error("Image is too large (15 MB max).");
  const base = `${ownerType}/${ownerId}/${randomUUID()}`;
  const key = `${base}.${EXT[file.type]}`;
  await putObject(key, file.data, file.type);
  let thumbKey = key, publicKey = key;
  if (!opts.asIs) {
    thumbKey = `${base}-thumb.webp`; publicKey = `${base}-public.webp`;
    await putObject(thumbKey, await thumbnail(file.data), "image/webp");
    await putObject(publicKey, await publicCopy(file.data), "image/webp");
  }
  const [m] = await db.insert(schema.media).values({ ownerType, ownerId, key, thumbKey, publicKey, contentType: file.type, filename: file.name.slice(0, 120), size: file.data.length, caption: opts.caption ?? null, approved: true, uploadedBy: opts.uploadedBy ?? null }).returning();
  return m;
}

/** First non-empty file field from a form, as a buffer. */
export async function formFile(fd: FormData, name: string) {
  const f = fd.get(name);
  if (!(f instanceof File) || !f.size) return null;
  return { data: Buffer.from(await f.arrayBuffer()), type: f.type, name: f.name };
}

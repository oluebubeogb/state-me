/** Photo processing: thumbnail, perceptual hash (dHash) for reuse detection, EXIF GPS/time. */
import sharp from "sharp";
import exifr from "exifr";

export async function dHash(buf: Buffer): Promise<string> {
  const px = await sharp(buf).rotate().grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += px[y * 9 + x] > px[y * 9 + x + 1] ? "1" : "0";
  return BigInt("0b" + bits).toString(16).padStart(16, "0");
}

export function hamming(a: string, b: string) {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b), n = 0;
  const one = BigInt(1), zero = BigInt(0);
  while (x > zero) { n += Number(x & one); x >>= one; }
  return n;
}

export async function thumbnail(buf: Buffer) {
  return sharp(buf).rotate().resize(640, 640, { fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
}

/** Public copy: auto-rotated, max 1600px, re-encoded as WebP. sharp drops EXIF/GPS/XMP unless asked to keep it. */
export async function publicCopy(buf: Buffer) {
  return sharp(buf).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
}

export async function readExif(buf: Buffer): Promise<{ lat?: number; lng?: number; takenAt?: Date }> {
  try {
    const e = await exifr.parse(buf, { gps: true, pick: ["DateTimeOriginal", "latitude", "longitude", "GPSLatitude", "GPSLongitude"] });
    if (!e) return {};
    return { lat: typeof e.latitude === "number" ? e.latitude : undefined, lng: typeof e.longitude === "number" ? e.longitude : undefined, takenAt: e.DateTimeOriginal instanceof Date ? e.DateTimeOriginal : undefined };
  } catch { return {}; }
}

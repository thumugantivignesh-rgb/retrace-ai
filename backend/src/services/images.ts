import sharp from "sharp";
import type { Storage } from "firebase-admin/storage";
import { Problem, requireThat } from "../middleware/errors.js";
export async function decodeImage(data: string) {
  if (!data) return undefined;
  const m = /^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/]+=*)$/.exec(
    data,
  );
  requireThat(m, 400, "Use a JPEG, PNG, or WebP photo.");
  const buffer = Buffer.from(m[2], "base64");
  requireThat(
    buffer.length <= 2_000_000,
    413,
    "Compressed photo exceeds 2 MB.",
  );
  try {
    const image = sharp(buffer, { limitInputPixels: 16_000_000 });
    const meta = await image.metadata();
    if (meta.format !== m[1]) throw Error();
    return await image
      .rotate()
      .resize({
        width: 1200,
        height: 1200,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 78 })
      .toBuffer();
  } catch {
    throw new Problem(400, "Invalid or unsupported image.");
  }
}
export interface Images {
  put(id: string, bytes: Buffer): Promise<void>;
  get(id: string): Promise<Buffer>;
}
export class MemoryImages implements Images {
  private data = new Map<string, Buffer>();
  async put(id: string, b: Buffer) {
    this.data.set(id, b);
  }
  async get(id: string) {
    const bytes = this.data.get(id);
    requireThat(bytes, 404, "Image unavailable.");
    return bytes;
  }
}
export class CloudImages implements Images {
  constructor(
    private storage: Storage,
    private bucket: string,
  ) {}
  private file(id: string) {
    return this.storage
      .bucket(this.bucket)
      .file("report-images/" + id + ".jpg");
  }
  async put(id: string, b: Buffer) {
    await this.file(id).save(b, {
      resumable: false,
      metadata: {
        contentType: "image/jpeg",
        cacheControl: "private, no-store",
      },
    });
  }
  async get(id: string) {
    const [bytes] = await this.file(id).download();
    return bytes;
  }
}

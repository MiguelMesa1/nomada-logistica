import sharp from "sharp";
import { evidenceMaxBytes } from "./evidence-limits.ts";

export const evidenceExtensions: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export async function prepareEvidence(file: File) {
  if (!file.size || file.size > evidenceMaxBytes) return null;
  const type = file.type;
  if (type !== "application/pdf" && type !== "image/jpeg" && type !== "image/png") return null;

  const content = Buffer.from(await file.arrayBuffer());
  const original = { content_type: type, content };
  if (type === "application/pdf") {
    return content.subarray(0, 5).toString() === "%PDF-" ? original : null;
  }

  const png = type === "image/png";
  const signature = png ? "89504e470d0a1a0a" : "ffd8ff";
  if (content.subarray(0, signature.length / 2).toString("hex") !== signature) return null;

  try {
    const image = sharp(content, { limitInputPixels: 50_000_000, autoOrient: true });
    const metadata = await image.metadata();
    if (png && (metadata.depth === "ushort" || content.includes(Buffer.from("acTL")))) return original;
    const optimized = png
      ? await image.webp({ lossless: true }).toBuffer()
      : await image.resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 88, smartSubsample: true }).toBuffer();
    return optimized.length < content.length ? { content_type: "image/webp", content: optimized } : original;
  } catch {
    return null;
  }
}

export interface CompressedImageResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  wasCompressed: boolean;
}

const SKIP_THRESHOLD_BYTES = 350 * 1024;
const MAX_DIMENSION = 1600;
const EXPORT_QUALITY = 0.82;

function replaceExtension(filename: string, ext: string): string {
  const base = filename.replace(/\.[^.]+$/, "");
  return `${base || "laporan"}.${ext}`;
}

/**
 * Downscales and compresses large mobile camera photos client-side before
 * upload or IndexedDB draft storage. Falls back cleanly to the original file.
 */
export async function compressReportImage(file: File): Promise<CompressedImageResult> {
  if (file.size <= SKIP_THRESHOLD_BYTES || typeof document === "undefined") {
    return {
      file,
      originalBytes: file.size,
      compressedBytes: file.size,
      wasCompressed: false,
    };
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal memuat gambar untuk kompresi."));
      el.src = objectUrl as string;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { file, originalBytes: file.size, compressedBytes: file.size, wasCompressed: false };
    }
    const targetMime = file.type === "image/webp" ? "image/webp" : "image/jpeg";
    if (targetMime === "image/jpeg" && file.type === "image/png") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, targetMime, EXPORT_QUALITY));
    if (!blob || blob.size === 0 || blob.size >= file.size) {
      return { file, originalBytes: file.size, compressedBytes: file.size, wasCompressed: false };
    }
    const ext = targetMime === "image/webp" ? "webp" : "jpg";
    const compressedFile = new File([blob], replaceExtension(file.name, ext), {
      type: targetMime,
      lastModified: Date.now(),
    });
    return {
      file: compressedFile,
      originalBytes: file.size,
      compressedBytes: compressedFile.size,
      wasCompressed: true,
    };
  } catch {
    return { file, originalBytes: file.size, compressedBytes: file.size, wasCompressed: false };
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

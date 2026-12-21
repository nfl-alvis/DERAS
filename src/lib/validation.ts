export const MAX_REPORT_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_REPORT_DESCRIPTION_LENGTH = 1000;
export const MAX_REPORTER_NAME_LENGTH = 80;

export type SupportedImageMime = "image/jpeg" | "image/png" | "image/webp";

export class InputValidationError extends Error {
  constructor(message: string, public readonly field?: string) {
    super(message);
    this.name = "InputValidationError";
  }
}

export function detectImageMime(bytes: Uint8Array): SupportedImageMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && pngSignature.every((value, index) => bytes[index] === value)) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function validateImage(bytes: Uint8Array, declaredMime: string): SupportedImageMime {
  if (bytes.length === 0) throw new InputValidationError("Foto laporan wajib diisi.", "image");
  if (bytes.length > MAX_REPORT_IMAGE_BYTES) {
    throw new InputValidationError("Ukuran foto maksimum 4 MB.", "image");
  }
  const detected = detectImageMime(bytes);
  if (!detected) {
    throw new InputValidationError("Isi file harus berupa gambar JPEG, PNG, atau WebP yang valid.", "image");
  }
  const normalizedDeclared = declaredMime.toLowerCase().split(";")[0].trim();
  if (normalizedDeclared !== detected) {
    throw new InputValidationError("Jenis file tidak sesuai dengan isi gambar.", "image");
  }
  return detected;
}

export function extensionForMime(mime: SupportedImageMime): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  return "webp";
}

function parseCoordinate(value: FormDataEntryValue | null, field: "lat" | "lng"): number {
  if (typeof value !== "string" || value.trim() === "") {
    throw new InputValidationError(`Koordinat ${field} wajib diisi.`, field);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new InputValidationError(`Koordinat ${field} harus berupa angka.`, field);
  }
  return parsed;
}

export interface ValidatedReportForm {
  bytes: Uint8Array;
  mime: SupportedImageMime;
  lat: number;
  lng: number;
  description: string;
  reporterName: string;
}

export async function validateReportForm(form: FormData): Promise<ValidatedReportForm> {
  const image = form.get("image");
  if (!image || typeof image === "string" || typeof image.arrayBuffer !== "function") {
    throw new InputValidationError("Foto laporan wajib diisi.", "image");
  }
  if (image.size > MAX_REPORT_IMAGE_BYTES) {
    throw new InputValidationError("Ukuran foto maksimum 4 MB.", "image");
  }
  const bytes = new Uint8Array(await image.arrayBuffer());
  const mime = validateImage(bytes, image.type);

  const lat = parseCoordinate(form.get("lat"), "lat");
  const lng = parseCoordinate(form.get("lng"), "lng");
  if (lat < -11 || lat > 6 || lng < 95 || lng > 141) {
    throw new InputValidationError("Koordinat harus berada di wilayah Indonesia.", "lat");
  }

  const rawDescription = form.get("description");
  if (typeof rawDescription !== "string" || rawDescription.trim().length < 10) {
    throw new InputValidationError("Deskripsi wajib diisi minimal 10 karakter.", "description");
  }
  const description = rawDescription.trim();
  if (description.length > MAX_REPORT_DESCRIPTION_LENGTH) {
    throw new InputValidationError("Deskripsi maksimum 1.000 karakter.", "description");
  }

  const rawReporter = form.get("reporter_name");
  const reporterName = typeof rawReporter === "string" && rawReporter.trim()
    ? rawReporter.trim()
    : "Warga DERAS";
  if (reporterName.length > MAX_REPORTER_NAME_LENGTH) {
    throw new InputValidationError("Nama pelapor maksimum 80 karakter.", "reporter_name");
  }

  return { bytes, mime, lat, lng, description, reporterName };
}

export function parseAdm4(value: unknown, required = true): string | null {
  if ((value === undefined || value === null || value === "") && !required) return null;
  if (typeof value !== "string" || !/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(value)) {
    throw new InputValidationError("Kode adm4 harus berformat 35.73.05.1004.", "adm4");
  }
  return value;
}

import { randomUUID } from "crypto";
import fs from "fs/promises";
import path from "path";

export const MAX_PDF_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getUploadsRoot(): string {
  return process.env.UPLOADS_DIR
    ? path.resolve(process.env.UPLOADS_DIR)
    : path.join(process.cwd(), "uploads");
}

function getStagingDir(): string {
  return path.join(getUploadsRoot(), "staging");
}

function getDocumentsDir(): string {
  return path.join(getUploadsRoot(), "documents");
}

export function isValidPdfBuffer(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  // Buscar cabecera %PDF- en los primeros 1024 bytes (algunos PDFs tienen BOM o espacios)
  const head = buffer.subarray(0, Math.min(buffer.length, 1024)).toString("latin1");
  return head.includes("%PDF-");
}

export function sanitizeOriginalName(rawName: string): string {
  const base = path.basename(rawName || "documento.pdf").trim();
  const cleaned = base.replace(/[\r\n\t<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 180);
  if (!cleaned) return "documento.pdf";
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

async function ensureDirs(): Promise<void> {
  await fs.mkdir(getStagingDir(), { recursive: true });
  await fs.mkdir(getDocumentsDir(), { recursive: true });
}

async function cleanupExpiredStagingFiles(): Promise<void> {
  try {
    const dir = getStagingDir();
    const entries = await fs.readdir(dir);
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    await Promise.all(
      entries.map(async (entry) => {
        try {
          const fullPath = path.join(dir, entry);
          const stat = await fs.stat(fullPath);
          if (stat.mtimeMs < cutoff) {
            await fs.unlink(fullPath);
          }
        } catch {
          // Ignorar errores de limpieza puntual
        }
      })
    );
  } catch {
    // Ignorar si no existe el directorio aún
  }
}

export interface StagedPdfMeta {
  stagingId: string;
  originalName: string;
  sizeBytes: number;
  createdAt: string;
}

export async function saveStagedPdf(
  buffer: Buffer,
  rawOriginalName: string
): Promise<StagedPdfMeta> {
  await ensureDirs();
  void cleanupExpiredStagingFiles();

  const stagingId = randomUUID();
  const originalName = sanitizeOriginalName(rawOriginalName);
  const pdfPath = path.join(getStagingDir(), `${stagingId}.pdf`);
  const metaPath = path.join(getStagingDir(), `${stagingId}.meta.json`);

  const meta: StagedPdfMeta = {
    stagingId,
    originalName,
    sizeBytes: buffer.length,
    createdAt: new Date().toISOString(),
  };

  await fs.writeFile(pdfPath, buffer);
  await fs.writeFile(metaPath, JSON.stringify(meta), "utf8");

  return meta;
}

export async function promoteStagedPdf(stagingId: string): Promise<{
  storedName: string;
  originalName: string;
  sizeBytes: number;
}> {
  if (!UUID_REGEX.test(stagingId)) {
    throw new Error("Identificador de documento temporal no válido.");
  }

  await ensureDirs();

  const srcPdf = path.join(getStagingDir(), `${stagingId}.pdf`);
  const srcMeta = path.join(getStagingDir(), `${stagingId}.meta.json`);

  let meta: StagedPdfMeta;
  try {
    const rawMeta = await fs.readFile(srcMeta, "utf8");
    meta = JSON.parse(rawMeta) as StagedPdfMeta;
  } catch {
    throw new Error(
      "El documento PDF temporal ha caducado o ya fue guardado. Vuelva a subir el archivo."
    );
  }

  const storedName = `${randomUUID()}.pdf`;
  const destPdf = path.join(getDocumentsDir(), storedName);

  try {
    await fs.rename(srcPdf, destPdf);
  } catch {
    // Fallback si staging y documents estuvieran en distintos montajes
    await fs.copyFile(srcPdf, destPdf);
    await fs.unlink(srcPdf).catch(() => {});
  }
  await fs.unlink(srcMeta).catch(() => {});

  return {
    storedName,
    originalName: sanitizeOriginalName(meta.originalName),
    sizeBytes: meta.sizeBytes,
  };
}

export async function saveDirectPdf(
  buffer: Buffer,
  rawOriginalName: string
): Promise<{
  storedName: string;
  originalName: string;
  sizeBytes: number;
}> {
  await ensureDirs();

  const originalName = sanitizeOriginalName(rawOriginalName);
  const storedName = `${randomUUID()}.pdf`;
  const destPdf = path.join(getDocumentsDir(), storedName);
  await fs.writeFile(destPdf, buffer);

  return {
    storedName,
    originalName,
    sizeBytes: buffer.length,
  };
}

export function resolveDocumentFilePath(storedName: string): string {
  const safeBase = path.basename(storedName);
  if (!safeBase || safeBase !== storedName || !safeBase.endsWith(".pdf")) {
    throw new Error("Nombre de archivo almacenado no válido.");
  }
  return path.join(getDocumentsDir(), safeBase);
}

export async function deleteDocumentFile(storedName: string): Promise<void> {
  try {
    const filePath = resolveDocumentFilePath(storedName);
    await fs.unlink(filePath);
  } catch {
    // Si ya no existe en disco, no bloquear la operación
  }
}

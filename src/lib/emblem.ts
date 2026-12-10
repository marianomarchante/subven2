import fs from "fs";
import path from "path";

export interface MunicipalEmblemAsset {
  bytes: Uint8Array;
  format: "png" | "jpeg";
  contentType: "image/png" | "image/jpeg";
  fileName: string;
}

const EMBLEM_FILENAMES = [
  "escudomunicipal.jpg",
  "escudoMunicipal.jpg",
  "escudomunicipal.jpeg",
  "escudoMunicipal.jpeg",
  "escudoMunicipal.png",
  "escudomunicipal.png",
];

function detectImageFormat(bytes: Uint8Array): "png" | "jpeg" | null {
  if (bytes.length < 4) return null;
  // PNG: 89 50 4E 47
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }
  return null;
}

let cachedEmblem: MunicipalEmblemAsset | null | undefined;

export function loadMunicipalEmblem(): MunicipalEmblemAsset | null {
  if (cachedEmblem !== undefined) return cachedEmblem;

  const baseDirs = [
    process.cwd(),
    path.resolve(process.cwd(), ".."),
    path.resolve(process.cwd(), "..", ".."),
    "/app",
  ];

  for (const dir of baseDirs) {
    for (const fileName of EMBLEM_FILENAMES) {
      const candidate = path.join(dir, fileName);
      try {
        if (!fs.existsSync(candidate)) continue;
        const buf = fs.readFileSync(candidate);
        const bytes = new Uint8Array(buf);
        const format = detectImageFormat(bytes);
        if (!format) continue;

        cachedEmblem = {
          bytes,
          format,
          contentType: format === "png" ? "image/png" : "image/jpeg",
          fileName,
        };
        return cachedEmblem;
      } catch {
        // Probar siguiente candidato
      }
    }
  }

  cachedEmblem = null;
  return null;
}

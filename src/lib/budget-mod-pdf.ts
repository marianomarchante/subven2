import fs from "fs";
import path from "path";
import {
  PDFDocument,
  PDFEmbeddedPage,
  PDFFont,
  PDFPage,
  StandardFonts,
  rgb,
} from "pdf-lib";

export interface BudgetModExpenseRow {
  projectId?: string | null;
  description: string;
  applicationCode: string;
  amount: number;
}

export interface BudgetModInput {
  entityName: string;
  entityAddressLine?: string;
  municipality: string;
  sedeUrl?: string;
  expedienteNumber: string;
  decreeNumber?: string;
  mayorTitle: "el Alcalde" | "la Alcaldesa";
  providenciaDate: string; // YYYY-MM-DD
  secretariaDate: string; // YYYY-MM-DD
  intervencionDate: string; // YYYY-MM-DD
  resolucionDate: string; // YYYY-MM-DD
  grantTitle: string;
  grantingBody: string;
  grantResolutionDate?: string; // YYYY-MM-DD
  revenueConceptCode: string; // max 12 chars
  revenueAmount: number;
  financingType: string;
  financingOrigin: string;
  justification: string;
  interventionConclusion: string;
  expenses: BudgetModExpenseRow[];
}

export interface GeneratedProcedurePdf {
  key: "providencia" | "secretaria" | "intervencion" | "resolucion";
  stepNumber: number;
  title: string;
  fileName: string;
  buffer: Buffer;
}

// Métricas exactas de modeloDocumento.pdf (A4: 595.30 x 841.89 pt, márgenes 2,5 cm = 70.9 pt)
// Línea superior cabecera en y = 737.29 (x = 70.9 .. 524.45)
// Línea inferior pie en y = 59.14 (x = 70.9 .. 524.45)
const PAGE_WIDTH = 595.3;
const PAGE_HEIGHT = 841.89;
const MARGIN_LEFT = 70.9;
const MARGIN_RIGHT_X = 524.45;
const CONTENT_WIDTH = MARGIN_RIGHT_X - MARGIN_LEFT; // 453.55 pt
const BODY_TOP_FIRST_PAGE = 714;
const BODY_TOP_CONT_PAGE = 704;
const BODY_BOTTOM_LIMIT = 84;

// Paleta sobria oficial acorde con modeloDocumento.pdf
const INK_BLACK = rgb(0.08, 0.08, 0.09);
const INK_HEADING = rgb(0.11, 0.14, 0.19);
const INK_MUTED = rgb(0.36, 0.39, 0.44);
const TABLE_HEADER_BG = rgb(0.15, 0.19, 0.25);
const SUBHEADER_BG = rgb(0.93, 0.94, 0.96);
const TOTAL_BG = rgb(0.95, 0.96, 0.98);
const BORDER_COLOR = rgb(0.68, 0.71, 0.76);
const WHITE = rgb(1, 1, 1);

const SPANISH_MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

let cachedTemplateBytes: Uint8Array | null = null;

function loadTemplatePdfBytes(): Uint8Array {
  if (cachedTemplateBytes) return cachedTemplateBytes;

  const candidates = [
    path.join(process.cwd(), "modeloDocumento.pdf"),
    path.resolve(process.cwd(), "..", "modeloDocumento.pdf"),
    path.resolve(process.cwd(), "..", "..", "modeloDocumento.pdf"),
    "/app/modeloDocumento.pdf",
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      cachedTemplateBytes = new Uint8Array(fs.readFileSync(candidate));
      return cachedTemplateBytes;
    }
  }

  throw new Error(
    "No se ha encontrado la plantilla oficial 'modeloDocumento.pdf' en la carpeta raíz de la aplicación."
  );
}

function sanitizeWinAnsi(raw: string): string {
  return (raw || "")
    .replace(/\u00A0/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, "-")
    .replace(/\u2014/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\r/g, "")
    // Mantener rango Latin-1 + símbolos WinAnsi (€ \u20AC, • \u2022)
    .replace(/[^\x0A\x20-\x7E\xA0-\xFF\u20AC\u2022]/g, " ");
}

export function formatLongSpanishDate(isoDate: string): string {
  const m = (isoDate || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate || "";
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthName = SPANISH_MONTHS[monthIdx] || m[2];
  return `${day} de ${monthName} de ${year}`;
}

export function formatEur(amount: number): string {
  const rounded = Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
  const fixed = rounded.toFixed(2);
  const [intPart, decPart] = fixed.split(".");
  const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${withThousands},${decPart} €`;
}

function safeSlug(raw: string): string {
  return (
    (raw || "EXP")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "EXP"
  );
}

function tokenizeParagraph(trimmed: string): string[] {
  // Mantener unidos importes con su símbolo € para no dejar "€" huérfano al inicio de línea
  const protectedPara = trimmed.replace(/(\d)\s+(€[.,;:)]?)/g, "$1\u00A0$2");
  return protectedPara
    .split(/[ \t]+/)
    .filter(Boolean)
    .map((w) => w.replace(/\u00A0/g, " "));
}

function wrapTokensToLines(
  tokens: string[],
  font: PDFFont,
  fontSize: number,
  firstLineMaxWidth: number,
  otherLinesMaxWidth: number
): string[][] {
  const lines: string[][] = [];
  let current: string[] = [];
  let currentWidth = 0;
  const spaceWidth = font.widthOfTextAtSize(" ", fontSize);

  const getLimit = () =>
    lines.length === 0 ? firstLineMaxWidth : otherLinesMaxWidth;

  for (const rawWord of tokens) {
    const wordW = font.widthOfTextAtSize(rawWord, fontSize);
    const limit = getLimit();

    if (current.length === 0) {
      if (wordW <= limit) {
        current.push(rawWord);
        currentWidth = wordW;
      } else {
        // Palabra más larga que la línea: trocear por carácter
        let chunk = "";
        for (const ch of rawWord) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= limit) {
            chunk += ch;
          } else {
            if (chunk) lines.push([chunk]);
            chunk = ch;
          }
        }
        if (chunk) {
          current = [chunk];
          currentWidth = font.widthOfTextAtSize(chunk, fontSize);
        }
      }
    } else if (currentWidth + spaceWidth + wordW <= limit) {
      current.push(rawWord);
      currentWidth += spaceWidth + wordW;
    } else {
      lines.push(current);
      const nextLimit = getLimit();
      if (wordW <= nextLimit) {
        current = [rawWord];
        currentWidth = wordW;
      } else {
        let chunk = "";
        for (const ch of rawWord) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= nextLimit) {
            chunk += ch;
          } else {
            if (chunk) lines.push([chunk]);
            chunk = ch;
          }
        }
        current = chunk ? [chunk] : [];
        currentWidth = chunk ? font.widthOfTextAtSize(chunk, fontSize) : 0;
      }
    }
  }

  if (current.length > 0) {
    lines.push(current);
  }
  return lines;
}

function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const clean = sanitizeWinAnsi(text);
  const paragraphs = clean.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const tokens = tokenizeParagraph(trimmed);
    const tokenLines = wrapTokensToLines(tokens, font, fontSize, maxWidth, maxWidth);
    for (const tl of tokenLines) {
      lines.push(tl.join(" "));
    }
  }
  return lines;
}

class OfficialTemplatePdfBuilder {
  private doc!: PDFDocument;
  private templatePage!: PDFEmbeddedPage;
  private fontRegular!: PDFFont;
  private fontBold!: PDFFont;
  private fontItalic!: PDFFont;
  private pages: PDFPage[] = [];
  private currentPage!: PDFPage;
  private y = 0;
  private runningHeader: string;

  constructor(runningHeader: string) {
    this.runningHeader = sanitizeWinAnsi(runningHeader);
  }

  async init(): Promise<void> {
    this.doc = await PDFDocument.create();
    const templateBytes = loadTemplatePdfBytes();
    const [embedded] = await this.doc.embedPdf(templateBytes, [0]);
    this.templatePage = embedded;
    this.fontRegular = await this.doc.embedFont(StandardFonts.Helvetica);
    this.fontBold = await this.doc.embedFont(StandardFonts.HelveticaBold);
    this.fontItalic = await this.doc.embedFont(StandardFonts.HelveticaOblique);
    this.addPage(true);
  }

  private addPage(isFirst: boolean): void {
    const page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    // Estampar la plantilla oficial (escudo, cabecera, líneas y pie de modeloDocumento.pdf)
    page.drawPage(this.templatePage, {
      x: 0,
      y: 0,
      width: PAGE_WIDTH,
      height: PAGE_HEIGHT,
    });

    this.pages.push(page);
    this.currentPage = page;

    if (!isFirst) {
      // Referencia discreta del expediente debajo de la línea de cabecera de la plantilla
      page.drawText(this.runningHeader, {
        x: MARGIN_LEFT,
        y: 722,
        size: 7.5,
        font: this.fontItalic,
        color: INK_MUTED,
      });
      this.y = BODY_TOP_CONT_PAGE;
    } else {
      this.y = BODY_TOP_FIRST_PAGE;
    }
  }

  private ensureSpace(neededHeight: number): void {
    if (this.y - neededHeight < BODY_BOTTOM_LIMIT) {
      this.addPage(false);
    }
  }

  drawMainTitle(title: string): void {
    const size = 12.5;
    const lines = wrapText(title, this.fontBold, size, CONTENT_WIDTH);
    this.ensureSpace(lines.length * 16 + 10);
    for (const line of lines) {
      const w = this.fontBold.widthOfTextAtSize(line, size);
      this.currentPage.drawText(line, {
        x: MARGIN_LEFT + (CONTENT_WIDTH - w) / 2,
        y: this.y,
        size,
        font: this.fontBold,
        color: INK_HEADING,
      });
      this.y -= 16;
    }
    this.y -= 6;
  }

  drawCenteredHeading(title: string): void {
    const size = 11;
    const clean = sanitizeWinAnsi(title);
    this.ensureSpace(20);
    const w = this.fontBold.widthOfTextAtSize(clean, size);
    this.currentPage.drawText(clean, {
      x: MARGIN_LEFT + (CONTENT_WIDTH - w) / 2,
      y: this.y,
      size,
      font: this.fontBold,
      color: INK_HEADING,
    });
    this.y -= 16;
  }

  drawSubHeading(title: string): void {
    const size = 10;
    const clean = sanitizeWinAnsi(title);
    this.ensureSpace(17);
    this.currentPage.drawText(clean, {
      x: MARGIN_LEFT,
      y: this.y,
      size,
      font: this.fontBold,
      color: INK_HEADING,
    });
    this.y -= 14;
  }

  private drawTokenLine(
    tokens: string[],
    startX: number,
    maxWidth: number,
    font: PDFFont,
    fontSize: number,
    justify: boolean,
    boldPrefix?: string
  ): void {
    const normalSpace = font.widthOfTextAtSize(" ", fontSize);

    if (boldPrefix) {
      const prefixW = this.fontBold.widthOfTextAtSize(boldPrefix, fontSize);
      const minPrefixGap = Math.max(normalSpace + 1.5, 4);

      if (justify && tokens.length > 0) {
        const bodyWidths = tokens.map((t) => font.widthOfTextAtSize(t, fontSize));
        const totalGlyphs =
          prefixW + bodyWidths.reduce((acc, w) => acc + w, 0);
        const gaps = tokens.length; // espacio tras el prefijo + espacios entre palabras
        const rawGap = (maxWidth - totalGlyphs) / gaps;
        // Evitar huecos exagerados si solo cupo 1 palabra muy corta
        const gap =
          rawGap >= normalSpace * 0.7 && rawGap <= normalSpace * 6
            ? rawGap
            : minPrefixGap;

        this.currentPage.drawText(boldPrefix, {
          x: startX,
          y: this.y,
          size: fontSize,
          font: this.fontBold,
          color: INK_BLACK,
        });
        let cx = startX + prefixW + Math.max(gap, minPrefixGap);
        // Recalcular separación de las palabras restantes si el gap tras el prefijo fue clamped
        const remainingGaps = tokens.length - 1;
        const bodySum = bodyWidths.reduce((acc, w) => acc + w, 0);
        const wordGap =
          remainingGaps > 0
            ? (startX + maxWidth - cx - bodySum) / remainingGaps
            : 0;
        const effectiveWordGap =
          remainingGaps > 0 && wordGap >= normalSpace * 0.65 && wordGap <= normalSpace * 6
            ? wordGap
            : normalSpace;

        for (let i = 0; i < tokens.length; i++) {
          this.currentPage.drawText(tokens[i], {
            x: cx,
            y: this.y,
            size: fontSize,
            font,
            color: INK_BLACK,
          });
          cx += bodyWidths[i] + effectiveWordGap;
        }
      } else {
        this.currentPage.drawText(boldPrefix, {
          x: startX,
          y: this.y,
          size: fontSize,
          font: this.fontBold,
          color: INK_BLACK,
        });
        if (tokens.length > 0) {
          this.currentPage.drawText(tokens.join(" "), {
            x: startX + prefixW + minPrefixGap,
            y: this.y,
            size: fontSize,
            font,
            color: INK_BLACK,
          });
        }
      }
      return;
    }

    if (tokens.length === 0) return;

    if (justify && tokens.length > 1) {
      const widths = tokens.map((t) => font.widthOfTextAtSize(t, fontSize));
      const totalWordsW = widths.reduce((acc, w) => acc + w, 0);
      const rawGap = (maxWidth - totalWordsW) / (tokens.length - 1);
      if (rawGap >= normalSpace * 0.65 && rawGap <= normalSpace * 6) {
        let cx = startX;
        for (let i = 0; i < tokens.length; i++) {
          this.currentPage.drawText(tokens[i], {
            x: cx,
            y: this.y,
            size: fontSize,
            font,
            color: INK_BLACK,
          });
          cx += widths[i] + rawGap;
        }
        return;
      }
    }

    this.currentPage.drawText(tokens.join(" "), {
      x: startX,
      y: this.y,
      size: fontSize,
      font,
      color: INK_BLACK,
    });
  }

  drawParagraph(
    text: string,
    options?: {
      italic?: boolean;
      boldPrefix?: string;
      fontSize?: number;
      spaceAfter?: number;
      indent?: number;
      justify?: boolean;
    }
  ): void {
    const fontSize = options?.fontSize ?? 9.5;
    const lineHeight = fontSize * 1.42;
    const spaceAfter = options?.spaceAfter ?? 6.5;
    const indent = options?.indent ?? 0;
    const justify = options?.justify !== false;
    const startX = MARGIN_LEFT + indent;
    const maxWidth = CONTENT_WIDTH - indent;
    const bodyFont = options?.italic ? this.fontItalic : this.fontRegular;

    const clean = sanitizeWinAnsi(text);
    const paragraphs = clean.split("\n");
    const prefix = options?.boldPrefix
      ? sanitizeWinAnsi(options.boldPrefix).trim()
      : undefined;

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const trimmed = paragraphs[pIdx].trim();
      const applyPrefix = pIdx === 0 && Boolean(prefix);

      if (!trimmed && !applyPrefix) {
        this.ensureSpace(lineHeight);
        this.y -= lineHeight;
        continue;
      }

      const tokens = trimmed ? tokenizeParagraph(trimmed) : [];
      const prefixReserve = applyPrefix
        ? this.fontBold.widthOfTextAtSize(prefix!, fontSize) + 4.5
        : 0;
      const firstLineMax = Math.max(40, maxWidth - prefixReserve);
      const tokenLines =
        tokens.length > 0
          ? wrapTokensToLines(tokens, bodyFont, fontSize, firstLineMax, maxWidth)
          : [[]];

      for (let i = 0; i < tokenLines.length; i++) {
        this.ensureSpace(lineHeight);
        const isLastLine = i === tokenLines.length - 1;
        this.drawTokenLine(
          tokenLines[i],
          startX,
          maxWidth,
          bodyFont,
          fontSize,
          justify && !isLastLine,
          applyPrefix && i === 0 ? prefix : undefined
        );
        this.y -= lineHeight;
      }
    }

    this.y -= spaceAfter;
  }

  drawBullet(text: string, fontSize = 9.2): void {
    const lineHeight = fontSize * 1.4;
    const bulletIndent = 13;
    const startX = MARGIN_LEFT + bulletIndent;
    const maxWidth = CONTENT_WIDTH - bulletIndent;
    const clean = sanitizeWinAnsi(text).trim();
    const tokens = tokenizeParagraph(clean);
    const tokenLines = wrapTokensToLines(
      tokens,
      this.fontRegular,
      fontSize,
      maxWidth,
      maxWidth
    );

    for (let i = 0; i < tokenLines.length; i++) {
      this.ensureSpace(lineHeight);
      if (i === 0) {
        this.currentPage.drawText("•", {
          x: MARGIN_LEFT + 3,
          y: this.y,
          size: fontSize,
          font: this.fontBold,
          color: INK_HEADING,
        });
      }
      const isLastLine = i === tokenLines.length - 1;
      this.drawTokenLine(
        tokenLines[i],
        startX,
        maxWidth,
        this.fontRegular,
        fontSize,
        !isLastLine
      );
      this.y -= lineHeight;
    }
    this.y -= 3;
  }

  drawGenerationTable(params: {
    expenses: BudgetModExpenseRow[];
    totalExpenses: number;
    totalRevenue: number;
    revenueConceptCode: string;
    revenueDescription: string;
  }): void {
    // 6 columnas ajustadas exactamente al ancho útil de modeloDocumento.pdf (453.55 pt):
    // Gastos (240 pt): Descripción (122), Aplicación (54), Importe (64)
    // Ingresos (213.55 pt): Importe (64), Concepto (52), Descripción (97.55)
    const colWidths = [122, 54, 64, 64, 52, CONTENT_WIDTH - 356];
    const colX: number[] = [MARGIN_LEFT];
    for (let i = 0; i < colWidths.length - 1; i++) {
      colX.push(colX[i] + colWidths[i]);
    }
    const gastosWidth = colWidths[0] + colWidths[1] + colWidths[2];
    const ingresosWidth = colWidths[3] + colWidths[4] + colWidths[5];

    const cellFontSize = 7.7;
    const cellLineHeight = 9.8;
    const padX = 3.5;
    const padY = 4.5;

    const totalExpFormatted = formatEur(params.totalExpenses);
    const totalRevFormatted = formatEur(params.totalRevenue);

    const revConceptLines = wrapText(
      params.revenueConceptCode || "-",
      this.fontBold,
      cellFontSize,
      colWidths[4] - padX * 2
    );
    const revDescLines = wrapText(
      params.revenueDescription,
      this.fontBold,
      cellFontSize,
      colWidths[5] - padX * 2
    );
    const revAmtLines = wrapText(
      totalRevFormatted,
      this.fontBold,
      cellFontSize,
      colWidths[3] - padX * 2
    );
    const minRightHeight =
      Math.max(revConceptLines.length, revDescLines.length, revAmtLines.length) *
        cellLineHeight +
      padY * 2;

    const expRowMetas = params.expenses.map((row) => {
      const descLines = wrapText(
        row.description,
        this.fontRegular,
        cellFontSize,
        colWidths[0] - padX * 2
      );
      const appLines = wrapText(
        row.applicationCode || "-",
        this.fontRegular,
        cellFontSize,
        colWidths[1] - padX * 2
      );
      const amtLines = wrapText(
        formatEur(row.amount),
        this.fontRegular,
        cellFontSize,
        colWidths[2] - padX * 2
      );
      const height =
        Math.max(descLines.length, appLines.length, amtLines.length, 1) *
          cellLineHeight +
        padY * 2;
      return { descLines, appLines, amtLines, height };
    });

    let sumExpHeights = expRowMetas.reduce((acc, r) => acc + r.height, 0);
    if (sumExpHeights < minRightHeight && expRowMetas.length > 0) {
      const extra = (minRightHeight - sumExpHeights) / expRowMetas.length;
      for (const r of expRowMetas) r.height += extra;
      sumExpHeights = minRightHeight;
    }

    const headerBannerH = 19;
    const groupHeaderH = 17;
    const colHeaderH = 17;
    const totalRowH = 20;
    const fullTableHeight =
      headerBannerH + groupHeaderH + colHeaderH + sumExpHeights + totalRowH;

    this.ensureSpace(fullTableHeight + 10);

    let topY = this.y;

    // 1. Banner superior "Generación de crédito"
    this.currentPage.drawRectangle({
      x: MARGIN_LEFT,
      y: topY - headerBannerH,
      width: CONTENT_WIDTH,
      height: headerBannerH,
      color: TABLE_HEADER_BG,
    });
    const bannerTitle = "Generación de crédito";
    const btW = this.fontBold.widthOfTextAtSize(bannerTitle, 9);
    this.currentPage.drawText(bannerTitle, {
      x: MARGIN_LEFT + (CONTENT_WIDTH - btW) / 2,
      y: topY - 13,
      size: 9,
      font: this.fontBold,
      color: WHITE,
    });
    topY -= headerBannerH;

    // 2. Cabecera de grupos
    this.currentPage.drawRectangle({
      x: MARGIN_LEFT,
      y: topY - groupHeaderH,
      width: CONTENT_WIDTH,
      height: groupHeaderH,
      color: SUBHEADER_BG,
      borderColor: BORDER_COLOR,
      borderWidth: 0.6,
    });
    this.currentPage.drawText("Altas en aplicaciones de Gastos", {
      x: MARGIN_LEFT + padX,
      y: topY - 11.5,
      size: 8,
      font: this.fontBold,
      color: INK_HEADING,
    });
    this.currentPage.drawText("Altas en concepto de Ingresos", {
      x: MARGIN_LEFT + gastosWidth + padX,
      y: topY - 11.5,
      size: 8,
      font: this.fontBold,
      color: INK_HEADING,
    });
    this.currentPage.drawLine({
      start: { x: MARGIN_LEFT + gastosWidth, y: topY },
      end: { x: MARGIN_LEFT + gastosWidth, y: topY - groupHeaderH },
      thickness: 0.75,
      color: BORDER_COLOR,
    });
    topY -= groupHeaderH;

    // 3. Cabecera de columnas
    const colLabels = [
      "Descripción",
      "Aplicación",
      "Importe",
      "Importe",
      "Concepto",
      "Descripción",
    ];
    this.currentPage.drawRectangle({
      x: MARGIN_LEFT,
      y: topY - colHeaderH,
      width: CONTENT_WIDTH,
      height: colHeaderH,
      color: WHITE,
      borderColor: BORDER_COLOR,
      borderWidth: 0.6,
    });
    for (let i = 0; i < colLabels.length; i++) {
      const label = colLabels[i];
      const isRight = i === 2 || i === 3;
      const isCenter = i === 1 || i === 4;
      const w = this.fontBold.widthOfTextAtSize(label, 7.8);
      const tx = isRight
        ? colX[i] + colWidths[i] - w - padX
        : isCenter
        ? colX[i] + (colWidths[i] - w) / 2
        : colX[i] + padX;
      this.currentPage.drawText(label, {
        x: tx,
        y: topY - 11.5,
        size: 7.8,
        font: this.fontBold,
        color: INK_BLACK,
      });
      if (i > 0) {
        this.currentPage.drawLine({
          start: { x: colX[i], y: topY },
          end: { x: colX[i], y: topY - colHeaderH },
          thickness: 0.6,
          color: BORDER_COLOR,
        });
      }
    }
    topY -= colHeaderH;

    // 4. Filas de Gastos (izquierda) + Celda combinada de Ingresos (derecha)
    const bodyTopY = topY;
    const bodyBottomY = bodyTopY - sumExpHeights;

    this.currentPage.drawRectangle({
      x: MARGIN_LEFT + gastosWidth,
      y: bodyBottomY,
      width: ingresosWidth,
      height: sumExpHeights,
      color: WHITE,
      borderColor: BORDER_COLOR,
      borderWidth: 0.6,
    });
    this.currentPage.drawLine({
      start: { x: colX[4], y: bodyTopY },
      end: { x: colX[4], y: bodyBottomY },
      thickness: 0.6,
      color: BORDER_COLOR,
    });
    this.currentPage.drawLine({
      start: { x: colX[5], y: bodyTopY },
      end: { x: colX[5], y: bodyBottomY },
      thickness: 0.6,
      color: BORDER_COLOR,
    });

    const drawCenteredBlock = (
      lines: string[],
      colIdx: number,
      align: "left" | "center" | "right",
      font: PDFFont
    ) => {
      const blockH = lines.length * cellLineHeight;
      let ly = bodyTopY - (sumExpHeights - blockH) / 2 - cellFontSize;
      for (const l of lines) {
        const w = font.widthOfTextAtSize(l, cellFontSize);
        const x =
          align === "right"
            ? colX[colIdx] + colWidths[colIdx] - w - padX
            : align === "center"
            ? colX[colIdx] + (colWidths[colIdx] - w) / 2
            : colX[colIdx] + padX;
        this.currentPage.drawText(l, {
          x,
          y: ly,
          size: cellFontSize,
          font,
          color: INK_BLACK,
        });
        ly -= cellLineHeight;
      }
    };

    drawCenteredBlock(revAmtLines, 3, "right", this.fontBold);
    drawCenteredBlock(revConceptLines, 4, "center", this.fontBold);
    drawCenteredBlock(revDescLines, 5, "left", this.fontBold);

    let rowY = bodyTopY;
    for (const meta of expRowMetas) {
      this.currentPage.drawRectangle({
        x: MARGIN_LEFT,
        y: rowY - meta.height,
        width: gastosWidth,
        height: meta.height,
        color: WHITE,
        borderColor: BORDER_COLOR,
        borderWidth: 0.6,
      });
      this.currentPage.drawLine({
        start: { x: colX[1], y: rowY },
        end: { x: colX[1], y: rowY - meta.height },
        thickness: 0.6,
        color: BORDER_COLOR,
      });
      this.currentPage.drawLine({
        start: { x: colX[2], y: rowY },
        end: { x: colX[2], y: rowY - meta.height },
        thickness: 0.6,
        color: BORDER_COLOR,
      });

      let ty = rowY - padY - cellFontSize;
      for (const l of meta.descLines) {
        this.currentPage.drawText(l, {
          x: colX[0] + padX,
          y: ty,
          size: cellFontSize,
          font: this.fontRegular,
          color: INK_BLACK,
        });
        ty -= cellLineHeight;
      }

      let ay = rowY - padY - cellFontSize;
      for (const l of meta.appLines) {
        const w = this.fontRegular.widthOfTextAtSize(l, cellFontSize);
        this.currentPage.drawText(l, {
          x: colX[1] + (colWidths[1] - w) / 2,
          y: ay,
          size: cellFontSize,
          font: this.fontRegular,
          color: INK_BLACK,
        });
        ay -= cellLineHeight;
      }

      let my = rowY - padY - cellFontSize;
      for (const l of meta.amtLines) {
        const w = this.fontRegular.widthOfTextAtSize(l, cellFontSize);
        this.currentPage.drawText(l, {
          x: colX[2] + colWidths[2] - w - padX,
          y: my,
          size: cellFontSize,
          font: this.fontRegular,
          color: INK_BLACK,
        });
        my -= cellLineHeight;
      }

      rowY -= meta.height;
    }

    // 5. Fila TOTAL GASTOS / TOTAL INGRESOS
    const totalTopY = bodyBottomY;
    this.currentPage.drawRectangle({
      x: MARGIN_LEFT,
      y: totalTopY - totalRowH,
      width: CONTENT_WIDTH,
      height: totalRowH,
      color: TOTAL_BG,
      borderColor: BORDER_COLOR,
      borderWidth: 0.6,
    });
    for (let i = 1; i < colX.length; i++) {
      this.currentPage.drawLine({
        start: { x: colX[i], y: totalTopY },
        end: { x: colX[i], y: totalTopY - totalRowH },
        thickness: 0.6,
        color: BORDER_COLOR,
      });
    }

    const totalTextY = totalTopY - 13;
    const totalSize = 7.9;
    this.currentPage.drawText("TOTAL GASTOS", {
      x: colX[0] + padX,
      y: totalTextY,
      size: totalSize,
      font: this.fontBold,
      color: INK_HEADING,
    });
    const totExpW = this.fontBold.widthOfTextAtSize(totalExpFormatted, totalSize);
    this.currentPage.drawText(totalExpFormatted, {
      x: colX[2] + colWidths[2] - totExpW - padX,
      y: totalTextY,
      size: totalSize,
      font: this.fontBold,
      color: INK_HEADING,
    });
    const totRevW = this.fontBold.widthOfTextAtSize(totalRevFormatted, totalSize);
    this.currentPage.drawText(totalRevFormatted, {
      x: colX[3] + colWidths[3] - totRevW - padX,
      y: totalTextY,
      size: totalSize,
      font: this.fontBold,
      color: INK_HEADING,
    });
    this.currentPage.drawText("TOTAL INGRESOS", {
      x: colX[5] + padX,
      y: totalTextY,
      size: totalSize,
      font: this.fontBold,
      color: INK_HEADING,
    });

    this.y = totalTopY - totalRowH - 12;
  }

  drawSignatureBlock(
    municipality: string,
    isoDate: string,
    sedeUrl?: string
  ): void {
    this.ensureSpace(32);
    this.y -= 5;

    const line1 = "DOCUMENTO FIRMADO ELECTRÓNICAMENTE";
    const w1 = this.fontBold.widthOfTextAtSize(line1, 8.5);
    this.currentPage.drawText(line1, {
      x: MARGIN_LEFT + (CONTENT_WIDTH - w1) / 2,
      y: this.y,
      size: 8.5,
      font: this.fontBold,
      color: INK_HEADING,
    });
    this.y -= 12;

    const formattedDate = formatLongSpanishDate(isoDate);
    const parts = [`En ${municipality}, a ${formattedDate}`];
    if (sedeUrl && sedeUrl.trim()) {
      parts.push(`Sede electrónica: ${sedeUrl.trim()}`);
    }
    const line2 = sanitizeWinAnsi(parts.join(" · "));
    const w2 = this.fontRegular.widthOfTextAtSize(line2, 8);
    this.currentPage.drawText(line2, {
      x: MARGIN_LEFT + (CONTENT_WIDTH - w2) / 2,
      y: this.y,
      size: 8,
      font: this.fontRegular,
      color: INK_MUTED,
    });
    this.y -= 12;
  }

  async finalize(): Promise<Buffer> {
    const totalPages = this.pages.length;
    for (let i = 0; i < totalPages; i++) {
      const page = this.pages[i];
      // Numeración discreta justo encima de la línea inferior de modeloDocumento.pdf (y = 59.14)
      const label = `Página ${i + 1} de ${totalPages}`;
      const w = this.fontRegular.widthOfTextAtSize(label, 7.5);
      page.drawText(label, {
        x: MARGIN_RIGHT_X - w,
        y: 65,
        size: 7.5,
        font: this.fontRegular,
        color: INK_MUTED,
      });
    }

    const bytes = await this.doc.save();
    return Buffer.from(bytes);
  }
}

export async function generateBudgetModificationPdfs(
  input: BudgetModInput
): Promise<GeneratedProcedurePdf[]> {
  const totalExpenses =
    Math.round(
      input.expenses.reduce((acc, r) => acc + Number(r.amount || 0), 0) * 100
    ) / 100;
  const totalRevenue =
    Math.round((Number(input.revenueAmount) + Number.EPSILON) * 100) / 100;

  if (
    totalExpenses <= 0 ||
    totalRevenue <= 0 ||
    Math.abs(totalRevenue - totalExpenses) >= 0.005
  ) {
    throw new Error(
      `El importe total de Ingresos (${formatEur(totalRevenue)}) debe coincidir exactamente con el importe total de Gastos (${formatEur(totalExpenses)}).`
    );
  }

  const expSlug = safeSlug(input.expedienteNumber);
  const runningHeader = `Expediente ${input.expedienteNumber} — Modificación presupuestaria: Generación de crédito`;
  const provDateLong = formatLongSpanishDate(input.providenciaDate);

  // ===========================================================================
  // DOCUMENTO 1: PROVIDENCIA DE ALCALDÍA Y MEMORIA DE ALCALDÍA
  // ===========================================================================
  const pdf1 = new OfficialTemplatePdfBuilder(runningHeader);
  await pdf1.init();
  pdf1.drawMainTitle("1. PROVIDENCIA DE ALCALDÍA");
  const grantDateClause = input.grantResolutionDate?.trim()
    ? ` mediante resolución de fecha ${formatLongSpanishDate(input.grantResolutionDate)}`
    : "";
  const grantingBodyClause = input.grantingBody?.trim()
    ? ` por ${input.grantingBody.trim()}`
    : "";
  pdf1.drawParagraph(
    `Vistas las resoluciones de otorgamiento de subvención y documentos justificativos del compromiso firme de aportación correspondientes a la subvención "${input.grantTitle}", concedida${grantingBodyClause}${grantDateClause}, por importe de ${formatEur(totalRevenue)}.`,
    { italic: true, spaceAfter: 8 }
  );
  pdf1.drawCenteredHeading("DISPONGO");
  pdf1.drawParagraph(
    "Incoar el expediente de modificación de créditos bajo la modalidad de Generación de créditos en los términos que se indican en la Memoria de Alcaldía.",
    { boldPrefix: "PRIMERO.", spaceAfter: 5 }
  );
  pdf1.drawParagraph(
    "Que, por Secretaría, se emita informe sobre la Legislación aplicable y el procedimiento a seguir para efectuar la referida modificación en el Presupuesto.",
    { boldPrefix: "SEGUNDO.", spaceAfter: 5 }
  );
  pdf1.drawParagraph(
    "Que por la Intervención de este Ayuntamiento se emita el informe correspondiente y se elabore el Informe de Evaluación del Cumplimiento del Objetivo de Estabilidad Presupuestaria, en su caso.",
    { boldPrefix: "TERCERO.", spaceAfter: 5 }
  );
  pdf1.drawParagraph(
    "Que tras el informe se remita el expediente a Alcaldía para que resuelva al respecto del mismo.",
    { boldPrefix: "CUARTO.", spaceAfter: 9 }
  );

  pdf1.drawCenteredHeading("MEMORIA DE ALCALDÍA");
  pdf1.drawSubHeading("1.º MODALIDAD");
  pdf1.drawParagraph(
    `El expediente de modificación de créditos n.º ${input.expedienteNumber} del Presupuesto en vigor, en la modalidad de Generación de crédito, de acuerdo con el siguiente detalle:`,
    { spaceAfter: 6 }
  );
  pdf1.drawGenerationTable({
    expenses: input.expenses,
    totalExpenses,
    totalRevenue,
    revenueConceptCode: input.revenueConceptCode,
    revenueDescription: input.grantTitle,
  });

  pdf1.drawSubHeading("2.º FINANCIACIÓN");
  pdf1.drawParagraph(input.financingType, { spaceAfter: 2 });
  pdf1.drawParagraph(input.financingOrigin, { spaceAfter: 6 });

  pdf1.drawSubHeading("3.º JUSTIFICACIÓN");
  pdf1.drawParagraph(input.justification, { spaceAfter: 7 });
  pdf1.drawSignatureBlock(input.municipality, input.providenciaDate, input.sedeUrl);
  const buf1 = await pdf1.finalize();

  // ===========================================================================
  // DOCUMENTO 2: INFORME DE SECRETARÍA
  // ===========================================================================
  const pdf2 = new OfficialTemplatePdfBuilder(runningHeader);
  await pdf2.init();
  pdf2.drawMainTitle("2. INFORME DE SECRETARÍA");
  pdf2.drawParagraph(
    `De acuerdo con lo ordenado por la Alcaldía mediante Providencia de fecha ${provDateLong} y en cumplimiento de lo establecido en el artículo 3.3.a) del Real Decreto 128/2018, de 16 de marzo, por el que se regula el Régimen Jurídico de los funcionarios de Administración Local con habilitación de carácter nacional, emito el siguiente,`,
    { spaceAfter: 10 }
  );
  pdf2.drawCenteredHeading("INFORME");
  pdf2.drawParagraph(
    "El artículo 181 del Texto Refundido de la Ley de Haciendas Locales, aprobado por el Real Decreto Legislativo 2/2004, de 5 de marzo, establece que podrán generar crédito en los estados de gastos de los Presupuestos, en la forma que reglamentariamente se establezca, los ingresos de naturaleza no tributaria derivados de las siguientes operaciones:",
    { boldPrefix: "PRIMERO." }
  );
  pdf2.drawBullet(
    "1. Aportaciones o compromisos firmes de aportación de personas físicas o jurídicas para financiar, juntamente con la Entidad Local o con alguno de sus Organismos Autónomos, gastos que por su naturaleza están comprendidos en sus fines u objetivos."
  );
  pdf2.drawBullet(
    "2. Enajenaciones de bienes de la Entidad Local o de sus Organismos Autónomos."
  );
  pdf2.drawBullet("3. Prestación de servicios.");
  pdf2.drawBullet("4. Reembolso de préstamos.");
  pdf2.drawBullet(
    "5. Reintegros de pagos indebidos con cargo al Presupuesto corriente, en cuanto a reposición del crédito en la correspondiente cuantía."
  );
  pdf2.drawParagraph(
    `El artículo 43 del Real Decreto 500/1990, de 20 de abril, determina que en las bases de ejecución se regulará la tramitación de los expedientes de modificación de créditos ${input.expedienteNumber}. Generación de crédito.`,
    { spaceAfter: 8 }
  );

  pdf2.drawParagraph("La legislación aplicable viene establecida por:", {
    boldPrefix: "SEGUNDO.",
    spaceAfter: 4,
  });
  const secLegislation = [
    "El artículo 181 del Texto Refundido de la Ley Reguladora de las Haciendas Locales, aprobado por el Real Decreto Legislativo 2/2004, de 5 de marzo.",
    "Los artículos 21.1.f), 22.2.a), e) y 113 de la Ley 7/1985, de 2 de abril, Reguladora de las Bases del Régimen Local.",
    "El artículo 16 del Reglamento de Desarrollo de la Ley 18/2001, de 12 de diciembre, de Estabilidad Presupuestaria, en su Aplicación a las Entidades Locales, aprobado por el Real Decreto 1463/2007, de 2 de noviembre.",
    "Los artículos 42, 173 y 175 del Reglamento de Organización, Funcionamiento y Régimen Jurídico de las Entidades Locales, aprobado por el Real Decreto 2568/1986, de 28 de noviembre.",
    "Los artículos 43 a 46 del Real Decreto 500/1990, de 20 de abril, por el que se desarrolla el Capítulo I del Título VI de la Ley 39/1988, de 28 de diciembre, Reguladora de las Haciendas Locales, en materia de Presupuestos.",
    "El Reglamento (UE) n.º 549/2013 del Parlamento Europeo y del Consejo, de 21 de mayo de 2013, relativo al Sistema Europeo de Cuentas Nacionales y Regionales de la Unión Europea (SEC-10).",
    "Los artículos 3, 4, 11, 12, 13, 21 y 23 de la Ley Orgánica 2/2012, de 27 de abril, de Estabilidad Presupuestaria y Sostenibilidad Financiera.",
    "La Orden EHA/3565/2008, de 3 de diciembre, por la que se aprueba la estructura de presupuestos de las entidades locales.",
    "La Orden HAP/2105/2012, de 1 de octubre, por la que se desarrollan las obligaciones de suministro de información previstas en la Ley Orgánica 2/2012, de 27 de abril, de Estabilidad Presupuestaria y Sostenibilidad Financiera.",
    "El artículo 28.j) de la Ley 19/2013, de 9 de diciembre, de transparencia, acceso a la información pública y buen gobierno.",
    "El artículo 4.1.b).2.º del Real Decreto 128/2018, de 16 de marzo, por el que se regula el régimen jurídico de los funcionarios de Administración Local con habilitación de carácter nacional.",
  ];
  for (const item of secLegislation) {
    pdf2.drawBullet(item);
  }

  pdf2.drawParagraph(
    "De acuerdo con el artículo 43.2 del Real Decreto 500/1990, el Pleno, a través de las bases de ejecución del Presupuesto, determinará la tramitación de estos expedientes y el órgano competente para su aprobación. Generalmente se atribuye la competencia a Alcaldía, como órgano que tiene atribuido el desarrollo de la gestión económica de acuerdo con el Presupuesto aprobado (véase el artículo 21.1.f) de la Ley 7/1985, de 2 de abril, Reguladora de las Bases del Régimen Local).",
    { boldPrefix: "TERCERO.", spaceAfter: 8 }
  );

  pdf2.drawParagraph("El procedimiento es el siguiente:", {
    boldPrefix: "CUARTO.",
    spaceAfter: 4,
  });
  pdf2.drawBullet(
    "1. Ante la existencia de gastos que no pueden demorarse hasta el ejercicio siguiente para los que no existe consignación en el vigente Presupuesto de la Corporación, se instó mediante providencia de Alcaldía la iniciación de un expediente de modificación de créditos bajo la modalidad de Generación de créditos."
  );
  pdf2.drawBullet(
    "2. Al expediente deberá incorporarse Memoria de Alcaldía, en la que se presentará la propuesta de modificación de créditos en la modalidad de Generación de créditos."
  );
  pdf2.drawBullet(
    "3. Asimismo, de conformidad con los artículos 177.2 del Texto Refundido de la Ley Reguladora de las Haciendas Locales y el artículo 4.1.b).2.º del Real Decreto 128/2018, de 16 de marzo, por el que se regula el régimen jurídico de los funcionarios de Administración Local con habilitación de carácter nacional, se emitirá informe por el órgano Interventor."
  );
  pdf2.drawParagraph(
    "Posteriormente, se elaborará informe del cumplimiento del objetivo de estabilidad presupuestaria de conformidad con el artículo 16 del Reglamento de Desarrollo de la Ley 18/2001, de 12 de diciembre, de Estabilidad Presupuestaria, en su Aplicación a las Entidades Locales, aprobado por el Real Decreto 1463/2007, de 2 de noviembre. En cuanto a la evaluación presupuestaria deberá tenerse en cuenta que las entidades locales deberán someter la elaboración, aprobación y ejecución de los Presupuestos y demás actuaciones que afecten a los gastos o ingresos al principio de estabilidad presupuestaria, coherente con la normativa europea, entendido este como la situación de equilibrio o superávit estructural (artículos 3 y 11 de la Ley Orgánica 2/2012, de 27 de abril, de Estabilidad Presupuestaria y Sostenibilidad Financiera). Este informe se emitirá con carácter independiente y se incorporará a los previstos en el artículo 177.2 del Texto Refundido de la Ley Reguladora de las Haciendas Locales, aprobado por el Real Decreto Legislativo 2/2004, de 5 de marzo. A este respecto la Intervención Local elevará al Pleno un informe sobre el cumplimiento del objetivo de estabilidad de la propia Entidad Local y de sus organismos y entidades dependientes. El incumplimiento del objetivo de equilibrio o superávit conllevará Plan Económico Financiero, según establece el artículo 21 de la Ley Orgánica 2/2012, de 27 de abril, de Estabilidad Presupuestaria y Sostenibilidad Financiera.",
    { indent: 13, fontSize: 9.1, spaceAfter: 6 }
  );
  const obligado = input.mayorTitle === "la Alcaldesa" ? "obligada" : "obligado";
  pdf2.drawBullet(
    `4. De conformidad con lo establecido en el artículo 42 del Real Decreto 2568/1986, de 28 de noviembre, ${input.mayorTitle} está ${obligado} a dar cuenta sucinta al Pleno en la siguiente sesión ordinaria de la Resolución por la que se apruebe el expediente de modificación de créditos, a los efectos del ejercicio por este de sus funciones de control y fiscalización.`
  );
  pdf2.drawBullet(
    "5. Contra su aprobación, en virtud de lo dispuesto en el artículo 113 de la Ley 7/1985, de 2 de abril, Reguladora de las Bases del Régimen Local, los interesados podrán interponer directamente recurso contencioso-administrativo en la forma y plazos establecidos en los artículos 25 a 43 de la Ley 29/1998, de 13 de julio, Reguladora de dicha Jurisdicción. Sin perjuicio de ello, a tenor de lo establecido en el punto tercero del citado artículo 113 de la Ley 7/1985, la interposición de dicho recurso no suspenderá por sí sola la efectividad del acto o Acuerdo impugnado."
  );

  pdf2.drawSignatureBlock(input.municipality, input.secretariaDate, input.sedeUrl);
  const buf2 = await pdf2.finalize();

  // ===========================================================================
  // DOCUMENTO 3: INFORME DE INTERVENCIÓN
  // ===========================================================================
  const pdf3 = new OfficialTemplatePdfBuilder(runningHeader);
  await pdf3.init();
  pdf3.drawMainTitle("3. INFORME DE INTERVENCIÓN");
  pdf3.drawParagraph(
    `De acuerdo con lo ordenado por la Alcaldía, mediante Providencia de fecha ${provDateLong} se solicitó informe de esta Intervención en relación con el expediente de modificación de créditos del Presupuesto en vigor, en la modalidad de generación de crédito por ingresos regulada en el artículo 181 del Texto Refundido de la Ley Reguladora de las Haciendas Locales, aprobado por el Real Decreto Legislativo 2/2004, de 5 de marzo, y los artículos 43 y siguientes del Real Decreto 500/1990, de 20 de abril.`
  );
  pdf3.drawParagraph(
    "Esta Intervención, en virtud de las atribuciones de control citadas y establecidas en el artículo 213 del Texto Refundido de la Ley Reguladora de las Haciendas Locales, aprobado por Real Decreto Legislativo 2/2004, de 5 de marzo, y desarrolladas en el Real Decreto 424/2017, de 28 de abril, por el que se regula el régimen jurídico del control interno en las entidades del Sector Público Local; en atención a las facultades recogidas en el artículo 4.1.b).2.º del Real Decreto 128/2018, de 16 de marzo, por el que se regula el régimen jurídico de los funcionarios de Administración Local con habilitación de carácter nacional, emite el siguiente",
    { spaceAfter: 10 }
  );
  pdf3.drawCenteredHeading("INFORME");
  pdf3.drawParagraph(
    `El expediente que se propone para su aprobación versa sobre una modificación del Presupuesto vigente mediante generación de crédito por nuevos ingresos por un importe total de ${formatEur(totalRevenue)}.`,
    { boldPrefix: "PRIMERO." }
  );
  pdf3.drawParagraph(
    "Según lo establecido en el artículo 181 del Texto Refundido de la Ley Reguladora de las Haciendas Locales, aprobado por Real Decreto Legislativo 2/2004, de 5 de marzo, en relación con los artículos 43.1 y 78.1 del Real Decreto 500/1990, de 20 de abril, podrán generar crédito en los estados de gastos de los Presupuestos los ingresos de naturaleza no tributaria derivados de las siguientes operaciones:",
    { spaceAfter: 4 }
  );
  pdf3.drawBullet(
    "a) Aportaciones o compromisos firmes de aportación de personas físicas o jurídicas para financiar, juntamente con la Entidad Local o con alguno de sus Organismos Autónomos, gastos que por su naturaleza están comprendidos en los fines u objetivos de los mismos."
  );
  pdf3.drawBullet(
    "b) Enajenaciones de bienes de la Entidad Local o de sus Organismos Autónomos."
  );
  pdf3.drawBullet("c) Prestación de servicios.");
  pdf3.drawBullet("d) Reembolsos de préstamos.");
  pdf3.drawBullet(
    "e) Importes procedentes de reintegros de pagos indebidos con cargo al presupuesto corriente, en cuanto a la reposición de crédito en la correlativa aplicación presupuestaria."
  );
  pdf3.drawParagraph(
    `Según lo establecido en el artículo 44 del Real Decreto 500/1990, para proceder al expediente de modificación de créditos ${input.expedienteNumber} (Generación de crédito) será requisito indispensable:`,
    { spaceAfter: 4 }
  );
  pdf3.drawBullet(
    "En los supuestos establecidos en los apartados a) y b) anteriores, el reconocimiento del derecho o la existencia formal del compromiso firme de aportación."
  );
  pdf3.drawBullet(
    "En los supuestos establecidos en los apartados c) y d), el reconocimiento del derecho; si bien la disponibilidad de dichos créditos estará condicionada a la efectiva recaudación de los derechos."
  );
  pdf3.drawBullet(
    "En el supuesto de reintegros de Presupuesto corriente, la efectividad del cobro del reintegro."
  );
  pdf3.drawParagraph(
    "Los ingresos de naturaleza no tributaria (procedentes de alguna de las anteriores operaciones) que generan crédito en el presente expediente, según Memoria suscrita por la Alcaldía, son los siguientes:",
    { spaceAfter: 8 }
  );

  pdf3.drawGenerationTable({
    expenses: input.expenses,
    totalExpenses,
    totalRevenue,
    revenueConceptCode: input.revenueConceptCode,
    revenueDescription: input.grantTitle,
  });

  pdf3.drawParagraph(
    "De conformidad con lo dispuesto en el artículo 45.1 del Real Decreto 500/1990, se entiende por compromiso firme de ingresos el acto por el que cualesquiera Entes o personas, públicas o privadas, se obligan, mediante un Acuerdo o Concierto con la Entidad Local, a financiar total o parcialmente un gasto determinado de forma pura o condicionada. Cumplidas por la Entidad Local o el Organismo Autónomo correspondiente las obligaciones que, en su caso, hubiese asumido en el Acuerdo, el compromiso de ingreso dará lugar a un derecho de cobro exigible por la Entidad Local o el Organismo correspondiente.",
    { boldPrefix: "SEGUNDO." }
  );
  pdf3.drawParagraph(
    "Asimismo, en el apartado dos del artículo 45, se establece que las Entidades Locales y sus Organismos Autónomos podrán generar crédito en sus Presupuestos de gastos hasta la cuantía del compromiso firme de ingreso o aportación, en la forma prevista en el artículo 44 del Real Decreto 500/1990."
  );
  pdf3.drawParagraph(
    "Según lo dispuesto en el artículo 46 del Real Decreto 500/1990, podrán formalizarse compromisos firmes de aportación que hayan de extenderse a ejercicios posteriores a aquel en que se concierten. Estos compromisos de ingreso serán objeto de adecuada e independiente contabilización, imputando secuencialmente los recursos al Presupuesto de ingresos del año en que deban hacerse efectivos."
  );
  pdf3.drawParagraph(
    "En cuanto al informe relativo al cumplimiento del objetivo de estabilidad presupuestaria, regla de gasto y límite de deuda, se expone lo indicado por la IGAE ante una consulta formulada por COSITAL: La Orden HAP/2105/2012, de 1 de octubre, determina el procedimiento, contenido y frecuencia de la remisión de información económico-financiera a suministrar por las entidades locales, fijando un plazo trimestral (art. 16). Posteriormente, la IGAE ha expuesto que no es necesario informe de la Intervención municipal en los expedientes de modificación del presupuesto sobre el cumplimiento de estabilidad presupuestaria y de la regla de gasto, sin perjuicio de la actualización trimestral a que se refiere la citada Orden.",
    { boldPrefix: "TERCERO." }
  );
  pdf3.drawParagraph(
    "Los ingresos de naturaleza no tributaria incluidos en la Memoria de Alcaldía reúnen las condiciones señaladas en la Ley para poder generar crédito. Por otra parte, tal como se cita en la solicitud de informe, el artículo 79.1 de la Ley 39/2015, de 1 de octubre, del Procedimiento Administrativo Común de las Administraciones Públicas, establece que a efectos de la resolución del procedimiento se solicitarán aquellos informes que sean preceptivos por las disposiciones legales. De forma que cuando el informe no sea preceptivo, la solicitud tiene carácter excepcional y debe justificarse.",
    { boldPrefix: "CUARTO." }
  );
  pdf3.drawParagraph(
    "Siguiendo el criterio de la Intervención General de la Administración del Estado, consideramos que los expedientes de modificaciones de crédito no requieren informe de la Intervención municipal sobre el cumplimiento del objetivo de estabilidad, de la regla del gasto y del límite de deuda, ya que la Orden HAP/2105/2012, de 1 de octubre, impone la obligación de remitir la actualización trimestral por la intervención municipal sobre estos extremos.",
    { boldPrefix: "CONCLUSIONES:" }
  );
  pdf3.drawParagraph(
    `Es por ello que, en atención a lo expuesto anteriormente y comprobado el cumplimiento de los artículos 43 y 44 del Real Decreto 500/1990, el expediente se informa ${input.interventionConclusion.trim() || "favorablemente"}.`,
    { spaceAfter: 10 }
  );
  pdf3.drawSignatureBlock(input.municipality, input.intervencionDate, input.sedeUrl);
  const buf3 = await pdf3.finalize();

  // ===========================================================================
  // DOCUMENTO 4: RESOLUCIÓN DE ALCALDÍA (DECRETO)
  // ===========================================================================
  const pdf4 = new OfficialTemplatePdfBuilder(runningHeader);
  await pdf4.init();
  const decreeSuffix = input.decreeNumber?.trim()
    ? ` (DECRETO N.º ${input.decreeNumber.trim()})`
    : " (DECRETO DE ALCALDÍA)";
  pdf4.drawMainTitle(`4. RESOLUCIÓN DE ALCALDÍA${decreeSuffix}`);
  pdf4.drawParagraph(
    `Visto el expediente tramitado para la aprobación de la modificación de créditos n.º ${input.expedienteNumber} del Presupuesto en vigor, en la modalidad de generación de créditos, en el que consta el informe favorable de Intervención.`
  );
  pdf4.drawParagraph(
    "En el ejercicio de las atribuciones que me confieren las Bases de Ejecución del vigente Presupuesto en relación con los artículos 181 del Texto Refundido de la Ley Reguladora de las Haciendas Locales, aprobado por Real Decreto Legislativo 2/2004, de 5 de marzo, y 9.2.d), 43 y 44 del Real Decreto 500/1990, de 20 de abril, que desarrolla el Capítulo Primero del Título Sexto de la Ley 39/1988, de 28 de diciembre, Reguladora de las Haciendas Locales, en materia de Presupuestos,",
    { spaceAfter: 10 }
  );
  pdf4.drawCenteredHeading("RESUELVO");
  pdf4.drawParagraph(
    `Aprobar el expediente de modificación de créditos n.º ${input.expedienteNumber} del Presupuesto en vigor, en la modalidad de Generación de crédito de acuerdo con el siguiente detalle:`,
    { boldPrefix: "PRIMERO.", spaceAfter: 8 }
  );
  pdf4.drawGenerationTable({
    expenses: input.expenses,
    totalExpenses,
    totalRevenue,
    revenueConceptCode: input.revenueConceptCode,
    revenueDescription: input.grantTitle,
  });

  pdf4.drawSubHeading("SEGUNDO.- FINANCIACIÓN");
  pdf4.drawParagraph(input.financingType, { spaceAfter: 2 });
  pdf4.drawParagraph(input.financingOrigin, { spaceAfter: 8 });

  pdf4.drawSubHeading("TERCERO.- JUSTIFICACIÓN");
  pdf4.drawParagraph(input.justification, { spaceAfter: 8 });

  pdf4.drawParagraph(
    "Dar cuenta al Pleno de la Corporación de la presente resolución en la primera sesión ordinaria que este celebre, de conformidad con lo establecido en el artículo 42 del Real Decreto 2568/1986, de 28 de noviembre.",
    { boldPrefix: "CUARTO.", spaceAfter: 10 }
  );
  pdf4.drawSignatureBlock(input.municipality, input.resolucionDate, input.sedeUrl);
  const buf4 = await pdf4.finalize();

  return [
    {
      key: "providencia",
      stepNumber: 1,
      title: "1. Providencia y Memoria de Alcaldía",
      fileName: `01_Providencia_Memoria_Alcaldia_${expSlug}.pdf`,
      buffer: buf1,
    },
    {
      key: "secretaria",
      stepNumber: 2,
      title: "2. Informe de Secretaría",
      fileName: `02_Informe_Secretaria_${expSlug}.pdf`,
      buffer: buf2,
    },
    {
      key: "intervencion",
      stepNumber: 3,
      title: "3. Informe de Intervención",
      fileName: `03_Informe_Intervencion_${expSlug}.pdf`,
      buffer: buf3,
    },
    {
      key: "resolucion",
      stepNumber: 4,
      title: "4. Resolución de Alcaldía (Decreto)",
      fileName: `04_Resolucion_Alcaldia_Decreto_${expSlug}.pdf`,
      buffer: buf4,
    },
  ];
}

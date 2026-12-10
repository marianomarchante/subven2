import {
  PDFDocument,
  PDFFont,
  PDFImage,
  PDFPage,
  RGB,
  StandardFonts,
  rgb,
} from "pdf-lib";
import {
  AlertDTO,
  AlertSeverityType,
  DocumentDTO,
  GrantStatusType,
  ProjectStatusType,
} from "@/types/domain";
import { DEFAULT_ORGANIZATION_CIF, DEFAULT_ORGANIZATION_NAME } from "@/lib/org-config";
import { loadMunicipalEmblem } from "@/lib/emblem";
import { getDaysUntilDeadline } from "@/lib/utils";

// Métricas exactas de modeloDocumento.pdf (A4: 595.30 x 841.89 pt, márgenes 2,5 cm = 70.9 pt)
const PAGE_WIDTH = 595.3;
const PAGE_HEIGHT = 841.89;
const MARGIN_LEFT = 70.9;
const MARGIN_RIGHT_X = 524.45;
const CONTENT_WIDTH = MARGIN_RIGHT_X - MARGIN_LEFT; // 453.55 pt
const BODY_TOP_FIRST_PAGE = 716;
const BODY_TOP_CONT_PAGE = 704;
const BODY_BOTTOM_LIMIT = 82;

// Paleta sobria institucional
const INK_BLACK = rgb(0.09, 0.1, 0.13);
const INK_HEADING = rgb(0.11, 0.16, 0.24);
const INK_MUTED = rgb(0.38, 0.42, 0.49);
const PRIMARY_BG = rgb(0.14, 0.22, 0.34);
const SUBTLE_BG = rgb(0.95, 0.96, 0.98);
const ROW_ALT_BG = rgb(0.98, 0.985, 0.995);
const BORDER_COLOR = rgb(0.76, 0.79, 0.84);
const BORDER_SOFT = rgb(0.86, 0.88, 0.92);
const WHITE = rgb(1, 1, 1);

const ACCENT_BLUE = rgb(0.18, 0.38, 0.64);
const ACCENT_GREEN_TEXT = rgb(0.06, 0.43, 0.25);
const ACCENT_GREEN_BG = rgb(0.92, 0.98, 0.95);
const ACCENT_GREEN_BORDER = rgb(0.62, 0.85, 0.73);

const ACCENT_AMBER_TEXT = rgb(0.57, 0.31, 0.04);
const ACCENT_AMBER_BG = rgb(0.995, 0.97, 0.9);
const ACCENT_AMBER_BORDER = rgb(0.92, 0.77, 0.47);

const ACCENT_ROSE_TEXT = rgb(0.66, 0.1, 0.22);
const ACCENT_ROSE_BG = rgb(0.995, 0.93, 0.94);
const ACCENT_ROSE_BORDER = rgb(0.92, 0.66, 0.71);

const ACCENT_SKY_TEXT = rgb(0.07, 0.36, 0.56);
const ACCENT_SKY_BG = rgb(0.93, 0.97, 0.995);
const ACCENT_SKY_BORDER = rgb(0.67, 0.84, 0.94);

const GRANT_STATUS_LABELS: Record<GrantStatusType, string> = {
  CONCEDIDA: "Concedida",
  EN_EJECUCION: "En Ejecución",
  JUSTIFICADA: "Justificada",
  CERRADA: "Cerrada",
};

const PROJECT_STATUS_LABELS: Record<ProjectStatusType, string> = {
  PLANIFICADO: "Planificado",
  EN_CURSO: "En Curso",
  FINALIZADO: "Finalizado",
};

const ALERT_SEVERITY_LABELS: Record<AlertSeverityType, string> = {
  CRITICAL: "URGENTE",
  WARNING: "AVISO",
  INFO: "INFO",
};

export interface GrantReportProjectItem {
  id: string;
  name: string;
  description: string | null;
  adminFileNumber: string;
  budgetModFileNumber: string;
  expenseBudgetApp: string | null;
  status: ProjectStatusType;
  totalBudget: number;
  ownFundsAmount: number;
  allocatedFromThisGrant: number;
  totalGrantsAllocated: number;
  isBudgetBalanced: boolean;
  contractAwarded: boolean;
  contractorName: string | null;
  contractorCif: string | null;
  awardAmount: number | null;
  awardDate: string | null;
  awardResolutionNumber: string | null;
  activeAlerts: AlertDTO[];
}

export interface GrantReportData {
  id: string;
  title: string;
  grantingBody: string;
  totalAmount: number;
  allocatedTotal: number;
  availableAmount: number;
  allocatedPercentage: number;
  resolutionDate: string;
  justificationDeadline: string;
  status: GrantStatusType;
  revenueBudgetApp: string | null;
  projects: GrantReportProjectItem[];
  activeAlerts: AlertDTO[];
  noteContent: string | null;
  documents: DocumentDTO[];
}

export interface ProjectReportGrantItem {
  grantId: string;
  grantTitle: string;
  grantingBody: string;
  grantStatus: GrantStatusType;
  revenueBudgetApp: string | null;
  justificationDeadline: string;
  allocatedAmount: number;
}

export interface ProjectReportData {
  id: string;
  name: string;
  description: string | null;
  adminFileNumber: string;
  budgetModFileNumber: string;
  expenseBudgetApp: string | null;
  status: ProjectStatusType;
  totalBudget: number;
  ownFundsAmount: number;
  grantsAllocatedTotal: number;
  coveredBudgetTotal: number;
  isBudgetBalanced: boolean;
  contractAwarded: boolean;
  contractorName: string | null;
  contractorCif: string | null;
  awardAmount: number | null;
  awardDate: string | null;
  awardResolutionNumber: string | null;
  grants: ProjectReportGrantItem[];
  activeAlerts: AlertDTO[];
  noteContent: string | null;
  documents: DocumentDTO[];
}

function sanitizeWinAnsi(raw: string): string {
  return (raw || "")
    .replace(/\u00A0/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013|\u2014/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\r/g, "")
    .replace(/[^\x0A\x20-\x7E\xA0-\xFF\u20AC\u2022]/g, " ");
}

function formatEur(amount: number): string {
  const rounded = Math.round((Number(amount || 0) + Number.EPSILON) * 100) / 100;
  const isNeg = rounded < 0;
  const fixed = Math.abs(rounded).toFixed(2);
  const [intPart, decPart] = fixed.split(".");
  const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${isNeg ? "-" : ""}${withThousands},${decPart} €`;
}

function formatDateEs(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatDateTimeEs(date: Date): string {
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildReportFileSlug(raw: string, fallback: string): string {
  return (
    (raw || fallback)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || fallback
  );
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
  const spaceW = font.widthOfTextAtSize(" ", fontSize);

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }

    const protectedPara = trimmed.replace(/(\d)\s+(€[.,;:)]?)/g, "$1\u00A0$2");
    const tokens = protectedPara
      .split(/[ \t]+/)
      .filter(Boolean)
      .map((t) => t.replace(/\u00A0/g, " "));

    let current = "";
    let currentW = 0;

    for (const token of tokens) {
      const tokenW = font.widthOfTextAtSize(token, fontSize);
      if (!current) {
        if (tokenW <= maxWidth) {
          current = token;
          currentW = tokenW;
        } else {
          let chunk = "";
          for (const ch of token) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
          currentW = font.widthOfTextAtSize(current, fontSize);
        }
      } else if (currentW + spaceW + tokenW <= maxWidth) {
        current = `${current} ${token}`;
        currentW += spaceW + tokenW;
      } else {
        lines.push(current);
        if (tokenW <= maxWidth) {
          current = token;
          currentW = tokenW;
        } else {
          let chunk = "";
          for (const ch of token) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
          currentW = font.widthOfTextAtSize(current, fontSize);
        }
      }
    }

    if (current) lines.push(current);
  }

  return lines;
}

class SummaryReportPdfBuilder {
  private doc!: PDFDocument;
  private emblemImage: PDFImage | null = null;
  private fontRegular!: PDFFont;
  private fontBold!: PDFFont;
  private fontItalic!: PDFFont;
  private pages: PDFPage[] = [];
  private currentPage!: PDFPage;
  private y = 0;
  private runningHeader: string;
  private emissionStamp: string;

  constructor(runningHeader: string) {
    this.runningHeader = sanitizeWinAnsi(runningHeader);
    this.emissionStamp = formatDateTimeEs(new Date());
  }

  async init(): Promise<void> {
    this.doc = await PDFDocument.create();
    const emblem = loadMunicipalEmblem();
    if (emblem) {
      this.emblemImage =
        emblem.format === "png"
          ? await this.doc.embedPng(emblem.bytes)
          : await this.doc.embedJpg(emblem.bytes);
    }
    this.fontRegular = await this.doc.embedFont(StandardFonts.Helvetica);
    this.fontBold = await this.doc.embedFont(StandardFonts.HelveticaBold);
    this.fontItalic = await this.doc.embedFont(StandardFonts.HelveticaOblique);
    this.addPage(true);
  }

  private addPage(isFirst: boolean): void {
    const page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

    // Cabecera institucional con escudo municipal
    const headerLineY = 736;
    if (this.emblemImage) {
      const dims = this.emblemImage.scaleToFit(56, 56);
      page.drawImage(this.emblemImage, {
        x: MARGIN_LEFT,
        y: headerLineY + 7,
        width: dims.width,
        height: dims.height,
      });
    }

    const orgTitle = sanitizeWinAnsi(DEFAULT_ORGANIZATION_NAME);
    const orgTitleSize = 13;
    const orgTitleW = this.fontBold.widthOfTextAtSize(orgTitle, orgTitleSize);
    const titleX = this.emblemImage
      ? Math.max(MARGIN_LEFT + 66, MARGIN_LEFT + (CONTENT_WIDTH - orgTitleW) / 2)
      : MARGIN_LEFT + (CONTENT_WIDTH - orgTitleW) / 2;

    page.drawText(orgTitle, {
      x: titleX,
      y: 762,
      size: orgTitleSize,
      font: this.fontBold,
      color: INK_HEADING,
    });

    const orgSub = sanitizeWinAnsi(
      `SIGESUB · Gestión y Trazabilidad de Subvenciones${
        DEFAULT_ORGANIZATION_CIF ? ` · CIF ${DEFAULT_ORGANIZATION_CIF}` : ""
      }`
    );
    const orgSubSize = 7.8;
    const orgSubW = this.fontRegular.widthOfTextAtSize(orgSub, orgSubSize);
    const subX = this.emblemImage
      ? Math.max(MARGIN_LEFT + 66, MARGIN_LEFT + (CONTENT_WIDTH - orgSubW) / 2)
      : MARGIN_LEFT + (CONTENT_WIDTH - orgSubW) / 2;

    page.drawText(orgSub, {
      x: subX,
      y: 748,
      size: orgSubSize,
      font: this.fontRegular,
      color: INK_MUTED,
    });

    page.drawLine({
      start: { x: MARGIN_LEFT, y: headerLineY },
      end: { x: MARGIN_RIGHT_X, y: headerLineY },
      thickness: 0.9,
      color: INK_HEADING,
    });

    // Pie institucional fijo
    page.drawLine({
      start: { x: MARGIN_LEFT, y: 59 },
      end: { x: MARGIN_RIGHT_X, y: 59 },
      thickness: 0.6,
      color: BORDER_COLOR,
    });

    const footerOrg = sanitizeWinAnsi(DEFAULT_ORGANIZATION_NAME);
    const footerOrgW = this.fontBold.widthOfTextAtSize(footerOrg, 7.6);
    page.drawText(footerOrg, {
      x: MARGIN_LEFT + (CONTENT_WIDTH - footerOrgW) / 2,
      y: 47,
      size: 7.6,
      font: this.fontBold,
      color: INK_HEADING,
    });

    const footerAddr = sanitizeWinAnsi(
      "Plza. de la Paz, 1, Villarta de San Juan. 13210 (Ciudad Real). Tfno. 926640001. Fax: 926641081"
    );
    const footerAddrW = this.fontRegular.widthOfTextAtSize(footerAddr, 6.8);
    page.drawText(footerAddr, {
      x: MARGIN_LEFT + (CONTENT_WIDTH - footerAddrW) / 2,
      y: 37,
      size: 6.8,
      font: this.fontRegular,
      color: INK_MUTED,
    });

    this.pages.push(page);
    this.currentPage = page;

    if (!isFirst) {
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

  ensureSpace(neededHeight: number): void {
    if (this.y - neededHeight < BODY_BOTTOM_LIMIT) {
      this.addPage(false);
    }
  }

  drawReportBanner(title: string, subtitle: string): void {
    const titleLines = wrapText(title, this.fontBold, 11.5, CONTENT_WIDTH - 20);
    const subText = sanitizeWinAnsi(
      `${subtitle} · Emitido el ${this.emissionStamp}`
    );
    const subLines = wrapText(subText, this.fontRegular, 8, CONTENT_WIDTH - 20);
    const boxHeight = titleLines.length * 14 + subLines.length * 11 + 18;

    this.ensureSpace(boxHeight + 10);

    const boxBottom = this.y - boxHeight;
    this.currentPage.drawRectangle({
      x: MARGIN_LEFT,
      y: boxBottom,
      width: CONTENT_WIDTH,
      height: boxHeight,
      color: PRIMARY_BG,
    });

    let cursorY = this.y - 16;
    for (const line of titleLines) {
      this.currentPage.drawText(line, {
        x: MARGIN_LEFT + 10,
        y: cursorY,
        size: 11.5,
        font: this.fontBold,
        color: WHITE,
      });
      cursorY -= 14;
    }

    cursorY -= 1;
    for (const line of subLines) {
      this.currentPage.drawText(line, {
        x: MARGIN_LEFT + 10,
        y: cursorY,
        size: 8,
        font: this.fontRegular,
        color: rgb(0.84, 0.89, 0.96),
      });
      cursorY -= 11;
    }

    this.y = boxBottom - 12;
  }

  drawSectionHeading(title: string): void {
    this.ensureSpace(24);
    const clean = sanitizeWinAnsi(title.toUpperCase());
    this.currentPage.drawRectangle({
      x: MARGIN_LEFT,
      y: this.y - 15,
      width: 3,
      height: 12,
      color: ACCENT_BLUE,
    });
    this.currentPage.drawText(clean, {
      x: MARGIN_LEFT + 8,
      y: this.y - 12,
      size: 9.2,
      font: this.fontBold,
      color: INK_HEADING,
    });
    this.currentPage.drawLine({
      start: { x: MARGIN_LEFT, y: this.y - 18 },
      end: { x: MARGIN_RIGHT_X, y: this.y - 18 },
      thickness: 0.6,
      color: BORDER_SOFT,
    });
    this.y -= 26;
  }

  drawKeyValueGrid(
    rows: { label: string; value: string; fullWidth?: boolean }[]
  ): void {
    const colGap = 12;
    const halfWidth = (CONTENT_WIDTH - colGap) / 2;

    let i = 0;
    while (i < rows.length) {
      const current = rows[i];
      if (current.fullWidth || i + 1 >= rows.length || rows[i + 1].fullWidth) {
        const valLines = wrapText(
          current.value || "-",
          this.fontRegular,
          8.8,
          CONTENT_WIDTH - 16
        );
        const h = Math.max(26, 14 + valLines.length * 11 + 8);
        this.ensureSpace(h + 5);

        const bottom = this.y - h;
        this.currentPage.drawRectangle({
          x: MARGIN_LEFT,
          y: bottom,
          width: CONTENT_WIDTH,
          height: h,
          color: SUBTLE_BG,
          borderColor: BORDER_SOFT,
          borderWidth: 0.6,
        });
        this.currentPage.drawText(sanitizeWinAnsi(current.label.toUpperCase()), {
          x: MARGIN_LEFT + 8,
          y: this.y - 11,
          size: 6.8,
          font: this.fontBold,
          color: INK_MUTED,
        });
        let ly = this.y - 22;
        for (const line of valLines) {
          this.currentPage.drawText(line, {
            x: MARGIN_LEFT + 8,
            y: ly,
            size: 8.8,
            font: this.fontRegular,
            color: INK_BLACK,
          });
          ly -= 11;
        }
        this.y = bottom - 5;
        i += 1;
      } else {
        const left = current;
        const right = rows[i + 1];
        const leftLines = wrapText(
          left.value || "-",
          this.fontRegular,
          8.8,
          halfWidth - 16
        );
        const rightLines = wrapText(
          right.value || "-",
          this.fontRegular,
          8.8,
          halfWidth - 16
        );
        const maxLines = Math.max(leftLines.length, rightLines.length);
        const h = Math.max(26, 14 + maxLines * 11 + 8);
        this.ensureSpace(h + 5);

        const bottom = this.y - h;
        const pair = [
          { x: MARGIN_LEFT, item: left, lines: leftLines },
          { x: MARGIN_LEFT + halfWidth + colGap, item: right, lines: rightLines },
        ];
        for (const cell of pair) {
          this.currentPage.drawRectangle({
            x: cell.x,
            y: bottom,
            width: halfWidth,
            height: h,
            color: SUBTLE_BG,
            borderColor: BORDER_SOFT,
            borderWidth: 0.6,
          });
          this.currentPage.drawText(
            sanitizeWinAnsi(cell.item.label.toUpperCase()),
            {
              x: cell.x + 8,
              y: this.y - 11,
              size: 6.8,
              font: this.fontBold,
              color: INK_MUTED,
            }
          );
          let ly = this.y - 22;
          for (const line of cell.lines) {
            this.currentPage.drawText(line, {
              x: cell.x + 8,
              y: ly,
              size: 8.8,
              font: this.fontRegular,
              color: INK_BLACK,
            });
            ly -= 11;
          }
        }
        this.y = bottom - 5;
        i += 2;
      }
    }
    this.y -= 5;
  }

  drawKpiCards(
    cards: {
      label: string;
      value: string;
      sublabel?: string;
      accent?: "neutral" | "green" | "amber" | "blue";
    }[]
  ): void {
    const gap = 8;
    const cardW = (CONTENT_WIDTH - gap * (cards.length - 1)) / cards.length;
    const cardH = 44;
    this.ensureSpace(cardH + 10);

    const bottom = this.y - cardH;
    cards.forEach((card, idx) => {
      const x = MARGIN_LEFT + idx * (cardW + gap);
      let bg = SUBTLE_BG;
      let border = BORDER_SOFT;
      let valColor = INK_HEADING;

      if (card.accent === "green") {
        bg = ACCENT_GREEN_BG;
        border = ACCENT_GREEN_BORDER;
        valColor = ACCENT_GREEN_TEXT;
      } else if (card.accent === "amber") {
        bg = ACCENT_AMBER_BG;
        border = ACCENT_AMBER_BORDER;
        valColor = ACCENT_AMBER_TEXT;
      } else if (card.accent === "blue") {
        bg = ACCENT_SKY_BG;
        border = ACCENT_SKY_BORDER;
        valColor = ACCENT_SKY_TEXT;
      }

      this.currentPage.drawRectangle({
        x,
        y: bottom,
        width: cardW,
        height: cardH,
        color: bg,
        borderColor: border,
        borderWidth: 0.75,
      });

      this.currentPage.drawText(sanitizeWinAnsi(card.label.toUpperCase()), {
        x: x + 8,
        y: this.y - 12,
        size: 6.7,
        font: this.fontBold,
        color: INK_MUTED,
      });

      this.currentPage.drawText(sanitizeWinAnsi(card.value), {
        x: x + 8,
        y: this.y - 26,
        size: 11,
        font: this.fontBold,
        color: valColor,
      });

      if (card.sublabel) {
        this.currentPage.drawText(sanitizeWinAnsi(card.sublabel), {
          x: x + 8,
          y: this.y - 37,
          size: 7.2,
          font: this.fontRegular,
          color: INK_MUTED,
        });
      }
    });

    this.y = bottom - 10;
  }

  drawProgressBar(percentage: number, caption: string): void {
    this.ensureSpace(22);
    const pct = Math.max(0, Math.min(100, Number(percentage) || 0));
    const barH = 7;
    const barY = this.y - 8;

    this.currentPage.drawRectangle({
      x: MARGIN_LEFT,
      y: barY,
      width: CONTENT_WIDTH,
      height: barH,
      color: rgb(0.89, 0.91, 0.95),
    });

    if (pct > 0) {
      this.currentPage.drawRectangle({
        x: MARGIN_LEFT,
        y: barY,
        width: (CONTENT_WIDTH * pct) / 100,
        height: barH,
        color: pct >= 99.9 ? ACCENT_GREEN_TEXT : ACCENT_BLUE,
      });
    }

    this.currentPage.drawText(sanitizeWinAnsi(caption), {
      x: MARGIN_LEFT,
      y: barY - 10,
      size: 7.5,
      font: this.fontItalic,
      color: INK_MUTED,
    });

    this.y = barY - 20;
  }

  drawStatusBanner(
    text: string,
    tone: "green" | "amber" | "rose" | "sky"
  ): void {
    const palette: Record<
      "green" | "amber" | "rose" | "sky",
      { bg: RGB; border: RGB; text: RGB }
    > = {
      green: {
        bg: ACCENT_GREEN_BG,
        border: ACCENT_GREEN_BORDER,
        text: ACCENT_GREEN_TEXT,
      },
      amber: {
        bg: ACCENT_AMBER_BG,
        border: ACCENT_AMBER_BORDER,
        text: ACCENT_AMBER_TEXT,
      },
      rose: {
        bg: ACCENT_ROSE_BG,
        border: ACCENT_ROSE_BORDER,
        text: ACCENT_ROSE_TEXT,
      },
      sky: {
        bg: ACCENT_SKY_BG,
        border: ACCENT_SKY_BORDER,
        text: ACCENT_SKY_TEXT,
      },
    };
    const p = palette[tone];
    const lines = wrapText(text, this.fontBold, 8.3, CONTENT_WIDTH - 16);
    const h = lines.length * 11 + 10;
    this.ensureSpace(h + 8);

    const bottom = this.y - h;
    this.currentPage.drawRectangle({
      x: MARGIN_LEFT,
      y: bottom,
      width: CONTENT_WIDTH,
      height: h,
      color: p.bg,
      borderColor: p.border,
      borderWidth: 0.75,
    });

    let ly = this.y - 13;
    for (const line of lines) {
      this.currentPage.drawText(line, {
        x: MARGIN_LEFT + 8,
        y: ly,
        size: 8.3,
        font: this.fontBold,
        color: p.text,
      });
      ly -= 11;
    }

    this.y = bottom - 10;
  }

  drawTable(
    columns: {
      header: string;
      width: number;
      align?: "left" | "right";
    }[],
    rows: {
      cells: string[];
      isTotal?: boolean;
    }[]
  ): void {
    const headerH = 19;
    const drawHeader = () => {
      this.ensureSpace(headerH + 18);
      const bottom = this.y - headerH;
      this.currentPage.drawRectangle({
        x: MARGIN_LEFT,
        y: bottom,
        width: CONTENT_WIDTH,
        height: headerH,
        color: PRIMARY_BG,
      });

      let x = MARGIN_LEFT;
      for (const col of columns) {
        const label = sanitizeWinAnsi(col.header);
        const w = this.fontBold.widthOfTextAtSize(label, 7.6);
        const textX =
          col.align === "right" ? x + col.width - 5 - w : x + 5;
        this.currentPage.drawText(label, {
          x: textX,
          y: bottom + 6,
          size: 7.6,
          font: this.fontBold,
          color: WHITE,
        });
        x += col.width;
      }
      this.y = bottom;
    };

    drawHeader();

    rows.forEach((row, rowIdx) => {
      const font = row.isTotal ? this.fontBold : this.fontRegular;
      const fontSize = row.isTotal ? 8.1 : 7.9;
      const lineH = 10.5;

      const wrappedCells = columns.map((col, ci) =>
        wrapText(row.cells[ci] ?? "", font, fontSize, Math.max(20, col.width - 10))
      );
      const maxLines = Math.max(1, ...wrappedCells.map((c) => c.length));
      const rowH = maxLines * lineH + 9;

      if (this.y - rowH < BODY_BOTTOM_LIMIT) {
        this.addPage(false);
        drawHeader();
      }

      const bottom = this.y - rowH;
      const bg = row.isTotal
        ? SUBTLE_BG
        : rowIdx % 2 === 1
        ? ROW_ALT_BG
        : WHITE;

      this.currentPage.drawRectangle({
        x: MARGIN_LEFT,
        y: bottom,
        width: CONTENT_WIDTH,
        height: rowH,
        color: bg,
        borderColor: row.isTotal ? BORDER_COLOR : BORDER_SOFT,
        borderWidth: row.isTotal ? 0.8 : 0.45,
      });

      let x = MARGIN_LEFT;
      columns.forEach((col, ci) => {
        const lines = wrappedCells[ci];
        let ly = this.y - 12;
        for (const line of lines) {
          const w = font.widthOfTextAtSize(line, fontSize);
          const textX =
            col.align === "right" ? x + col.width - 5 - w : x + 5;
          this.currentPage.drawText(line, {
            x: textX,
            y: ly,
            size: fontSize,
            font,
            color: row.isTotal ? INK_HEADING : INK_BLACK,
          });
          ly -= lineH;
        }
        x += col.width;
      });

      this.y = bottom;
    });

    this.y -= 10;
  }

  drawAlertBox(
    alert: AlertDTO,
    prefixLabel?: string
  ): void {
    const tone =
      alert.severity === "CRITICAL"
        ? {
            bg: ACCENT_ROSE_BG,
            border: ACCENT_ROSE_BORDER,
            accent: ACCENT_ROSE_TEXT,
          }
        : alert.severity === "WARNING"
        ? {
            bg: ACCENT_AMBER_BG,
            border: ACCENT_AMBER_BORDER,
            accent: ACCENT_AMBER_TEXT,
          }
        : {
            bg: ACCENT_SKY_BG,
            border: ACCENT_SKY_BORDER,
            accent: ACCENT_SKY_TEXT,
          };

    const headerText = sanitizeWinAnsi(
      `[${ALERT_SEVERITY_LABELS[alert.severity]}]${
        prefixLabel ? ` ${prefixLabel}` : ""
      } · ${formatDateEs(alert.createdAt)}`
    );
    const msgLines = wrapText(alert.message, this.fontRegular, 8.3, CONTENT_WIDTH - 18);
    const h = 14 + msgLines.length * 10.5 + 8;

    this.ensureSpace(h + 5);

    const bottom = this.y - h;
    this.currentPage.drawRectangle({
      x: MARGIN_LEFT,
      y: bottom,
      width: CONTENT_WIDTH,
      height: h,
      color: tone.bg,
      borderColor: tone.border,
      borderWidth: 0.65,
    });
    this.currentPage.drawRectangle({
      x: MARGIN_LEFT,
      y: bottom,
      width: 3,
      height: h,
      color: tone.accent,
    });

    this.currentPage.drawText(headerText, {
      x: MARGIN_LEFT + 9,
      y: this.y - 11,
      size: 7.3,
      font: this.fontBold,
      color: tone.accent,
    });

    let ly = this.y - 22;
    for (const line of msgLines) {
      this.currentPage.drawText(line, {
        x: MARGIN_LEFT + 9,
        y: ly,
        size: 8.3,
        font: this.fontRegular,
        color: INK_BLACK,
      });
      ly -= 10.5;
    }

    this.y = bottom - 5;
  }

  drawParagraphBox(text: string, emptyFallback?: string): void {
    const content = (text || "").trim();
    if (!content) {
      if (emptyFallback) {
        this.drawMutedLine(emptyFallback);
      }
      return;
    }

    const lines = wrapText(content, this.fontRegular, 8.4, CONTENT_WIDTH - 16);
    const lineH = 11;

    // Partir en bloques paginados si la nota es larga
    let idx = 0;
    while (idx < lines.length) {
      const availableH = this.y - BODY_BOTTOM_LIMIT - 16;
      const maxLinesHere = Math.max(2, Math.floor(availableH / lineH));
      if (availableH < 30) {
        this.addPage(false);
        continue;
      }

      const slice = lines.slice(idx, idx + maxLinesHere);
      const h = slice.length * lineH + 12;
      const bottom = this.y - h;

      this.currentPage.drawRectangle({
        x: MARGIN_LEFT,
        y: bottom,
        width: CONTENT_WIDTH,
        height: h,
        color: SUBTLE_BG,
        borderColor: BORDER_SOFT,
        borderWidth: 0.6,
      });

      let ly = this.y - 13;
      for (const line of slice) {
        if (line) {
          this.currentPage.drawText(line, {
            x: MARGIN_LEFT + 8,
            y: ly,
            size: 8.4,
            font: this.fontRegular,
            color: INK_BLACK,
          });
        }
        ly -= lineH;
      }

      this.y = bottom - 8;
      idx += slice.length;
      if (idx < lines.length) {
        this.addPage(false);
      }
    }
  }

  drawMutedLine(text: string): void {
    const lines = wrapText(text, this.fontItalic, 8.3, CONTENT_WIDTH);
    this.ensureSpace(lines.length * 11 + 8);
    for (const line of lines) {
      this.currentPage.drawText(line, {
        x: MARGIN_LEFT,
        y: this.y - 10,
        size: 8.3,
        font: this.fontItalic,
        color: INK_MUTED,
      });
      this.y -= 11;
    }
    this.y -= 6;
  }

  drawBulletList(items: string[]): void {
    for (const item of items) {
      const lines = wrapText(item, this.fontRegular, 8.2, CONTENT_WIDTH - 14);
      const needed = lines.length * 10.8 + 4;
      this.ensureSpace(needed);

      lines.forEach((line, idx) => {
        if (idx === 0) {
          this.currentPage.drawText("•", {
            x: MARGIN_LEFT + 3,
            y: this.y - 10,
            size: 8.5,
            font: this.fontBold,
            color: ACCENT_BLUE,
          });
        }
        this.currentPage.drawText(line, {
          x: MARGIN_LEFT + 12,
          y: this.y - 10,
          size: 8.2,
          font: this.fontRegular,
          color: INK_BLACK,
        });
        this.y -= 10.8;
      });
      this.y -= 2;
    }
    this.y -= 6;
  }

  async finish(): Promise<Buffer> {
    const totalPages = this.pages.length;
    this.pages.forEach((page, idx) => {
      const footerLeft = sanitizeWinAnsi(
        `SIGESUB · ${DEFAULT_ORGANIZATION_NAME}`
      );
      const pageLabel = `Página ${idx + 1} de ${totalPages}`;
      const labelW = this.fontRegular.widthOfTextAtSize(pageLabel, 7.5);

      page.drawText(footerLeft, {
        x: MARGIN_LEFT,
        y: 66,
        size: 7.2,
        font: this.fontItalic,
        color: INK_MUTED,
      });
      page.drawText(pageLabel, {
        x: MARGIN_RIGHT_X - labelW,
        y: 66,
        size: 7.5,
        font: this.fontRegular,
        color: INK_MUTED,
      });
    });

    const bytes = await this.doc.save();
    return Buffer.from(bytes);
  }
}

export async function generateGrantSummaryReportPdf(
  data: GrantReportData
): Promise<Buffer> {
  const builder = new SummaryReportPdfBuilder(
    `Informe de Subvención · ${data.title.slice(0, 75)}`
  );
  await builder.init();

  builder.drawReportBanner(
    "INFORME RESUMIDO DE SUBVENCIÓN Y PROYECTOS VINCULADOS",
    `${DEFAULT_ORGANIZATION_NAME} · Control y Trazabilidad de Subvenciones`
  );

  // 1. Datos Generales
  builder.drawSectionHeading("1. Datos Generales de la Subvención");
  const deadlineInfo = getDaysUntilDeadline(data.justificationDeadline);
  builder.drawKeyValueGrid([
    { label: "Denominación / Convocatoria", value: data.title, fullWidth: true },
    {
      label: "Administración / Organismo Otorgante",
      value: data.grantingBody,
      fullWidth: true,
    },
    {
      label: "Estado de Tramitación",
      value: GRANT_STATUS_LABELS[data.status] ?? data.status,
    },
    {
      label: "Aplicación Presupuestaria de Ingresos",
      value: data.revenueBudgetApp || "No especificada",
    },
    {
      label: "Fecha de Concesión / Resolución",
      value: formatDateEs(data.resolutionDate),
    },
    {
      label: "Fecha Límite de Justificación",
      value: `${formatDateEs(data.justificationDeadline)} (${deadlineInfo.label})`,
    },
  ]);

  // 2. Resumen Financiero
  builder.drawSectionHeading("2. Situación Financiera y Crédito Disponible");
  builder.drawKpiCards([
    {
      label: "Importe Concedido",
      value: formatEur(data.totalAmount),
      sublabel: "Crédito total otorgado",
      accent: "blue",
    },
    {
      label: "Asignado a Proyectos",
      value: formatEur(data.allocatedTotal),
      sublabel: `${data.allocatedPercentage.toFixed(2)}% comprometido (${data.projects.length} ${
        data.projects.length === 1 ? "proyecto" : "proyectos"
      })`,
      accent: "green",
    },
    {
      label: "Saldo Disponible",
      value: formatEur(data.availableAmount),
      sublabel:
        data.availableAmount <= 0.005
          ? "Subvención asignada al 100%"
          : "Remanente pendiente de asignar",
      accent: data.availableAmount > 0.005 ? "amber" : "neutral",
    },
  ]);

  builder.drawProgressBar(
    data.allocatedPercentage,
    `Grado de asignación presupuestaria: ${data.allocatedPercentage.toFixed(
      2
    )}% (${formatEur(data.allocatedTotal)} de ${formatEur(data.totalAmount)})`
  );

  // 3. Proyectos vinculados
  builder.drawSectionHeading(
    `3. Proyectos y Expedientes Vinculados (${data.projects.length})`
  );

  if (data.projects.length === 0) {
    builder.drawMutedLine(
      "Actualmente no existen proyectos vinculados a esta subvención."
    );
  } else {
    const sumTotalBudget = data.projects.reduce((a, p) => a + p.totalBudget, 0);
    const sumFromGrant = data.projects.reduce(
      (a, p) => a + p.allocatedFromThisGrant,
      0
    );
    const sumOwnFunds = data.projects.reduce((a, p) => a + p.ownFundsAmount, 0);

    builder.drawTable(
      [
        { header: "Proyecto y Expedientes", width: 193.55, align: "left" },
        { header: "Estado", width: 58, align: "left" },
        { header: "Presup. Total", width: 68, align: "right" },
        { header: "Esta Subv.", width: 68, align: "right" },
        { header: "F. Propios", width: 66, align: "right" },
      ],
      [
        ...data.projects.map((p) => {
          const metaParts = [
            `Adm: ${p.adminFileNumber}`,
            `Mod: ${p.budgetModFileNumber}`,
          ];
          if (p.expenseBudgetApp) {
            metaParts.push(`Gto: ${p.expenseBudgetApp}`);
          }
          const detailLines = [p.name, metaParts.join(" · ")];
          if (p.contractAwarded) {
            const awardSummary = [
              "ADJUDICADO",
              p.contractorName || null,
              p.awardAmount !== null ? formatEur(p.awardAmount) : null,
              p.awardResolutionNumber || null,
            ]
              .filter(Boolean)
              .join(" · ");
            detailLines.push(awardSummary);
          }

          return {
            cells: [
              detailLines.join("\n"),
              PROJECT_STATUS_LABELS[p.status] ?? p.status,
              formatEur(p.totalBudget),
              formatEur(p.allocatedFromThisGrant),
              formatEur(p.ownFundsAmount),
            ],
          };
        }),
        {
          isTotal: true,
          cells: [
            `TOTAL (${data.projects.length} ${
              data.projects.length === 1 ? "proyecto" : "proyectos"
            })`,
            "",
            formatEur(sumTotalBudget),
            formatEur(sumFromGrant),
            formatEur(sumOwnFunds),
          ],
        },
      ]
    );
  }

  // 4. Alertas Activas (de la subvención y de proyectos vinculados)
  const linkedProjectAlerts = data.projects.flatMap((p) =>
    p.activeAlerts.map((alert) => ({ projectName: p.name, alert }))
  );
  const totalAlertsCount = data.activeAlerts.length + linkedProjectAlerts.length;

  if (totalAlertsCount > 0) {
    builder.drawSectionHeading(
      `4. Mensajes de Alerta Activos (${totalAlertsCount})`
    );
    for (const alert of data.activeAlerts) {
      builder.drawAlertBox(alert, "Subvención");
    }
    for (const item of linkedProjectAlerts) {
      builder.drawAlertBox(item.alert, `Proyecto: ${item.projectName}`);
    }
  }

  // 5. Notas de Seguimiento y Documentación Adjunta
  const nextSectionNum = totalAlertsCount > 0 ? 5 : 4;
  if ((data.noteContent ?? "").trim().length > 0 || data.documents.length > 0) {
    builder.drawSectionHeading(
      `${nextSectionNum}. Notas de Seguimiento y Documentación Adjunta`
    );

    if ((data.noteContent ?? "").trim().length > 0) {
      builder.drawParagraphBox(data.noteContent ?? "");
    }

    if (data.documents.length > 0) {
      builder.drawBulletList(
        data.documents.map(
          (doc) =>
            `${doc.originalName} (${formatFileSize(doc.sizeBytes)} · adjunto el ${formatDateEs(
              doc.createdAt
            )})`
        )
      );
    }
  }

  return builder.finish();
}

export async function generateProjectReportPdf(
  data: ProjectReportData
): Promise<Buffer> {
  const builder = new SummaryReportPdfBuilder(
    `Informe de Proyecto · ${data.adminFileNumber} · ${data.name.slice(0, 60)}`
  );
  await builder.init();

  builder.drawReportBanner(
    "INFORME DE PROYECTO Y EXPEDIENTE DE INVERSIÓN / GASTO",
    `${DEFAULT_ORGANIZATION_NAME} · Expediente ${data.adminFileNumber}`
  );

  // 1. Identificación y Trazabilidad Administrativa
  builder.drawSectionHeading("1. Identificación y Trazabilidad del Expediente");
  builder.drawKeyValueGrid([
    { label: "Denominación del Proyecto", value: data.name, fullWidth: true },
    {
      label: "Nº Expediente Administrativo",
      value: data.adminFileNumber,
    },
    {
      label: "Nº Exp. Modificación Presupuestaria",
      value: data.budgetModFileNumber,
    },
    {
      label: "Estado del Proyecto",
      value: PROJECT_STATUS_LABELS[data.status] ?? data.status,
    },
    {
      label: "Aplicación Presupuestaria de Gastos",
      value: data.expenseBudgetApp || "No especificada",
    },
    ...(data.description?.trim()
      ? [
          {
            label: "Objeto / Descripción Técnica",
            value: data.description.trim(),
            fullWidth: true,
          },
        ]
      : []),
  ]);

  // 2. Cuadro de Financiación y Control Presupuestario
  builder.drawSectionHeading("2. Cuadro de Financiación y Control Presupuestario");
  const grantsPct =
    data.totalBudget > 0
      ? Math.round((data.grantsAllocatedTotal / data.totalBudget) * 10000) / 100
      : 0;
  const ownPct =
    data.totalBudget > 0
      ? Math.round((data.ownFundsAmount / data.totalBudget) * 10000) / 100
      : 0;

  builder.drawKpiCards([
    {
      label: "Presupuesto Total",
      value: formatEur(data.totalBudget),
      sublabel: "Importe total del proyecto",
      accent: "blue",
    },
    {
      label: "Financiación Subvenciones",
      value: formatEur(data.grantsAllocatedTotal),
      sublabel: `${grantsPct.toFixed(2)}% (${data.grants.length} ${
        data.grants.length === 1 ? "subvención" : "subvenciones"
      })`,
      accent: "green",
    },
    {
      label: "Fondos Propios",
      value: formatEur(data.ownFundsAmount),
      sublabel: `${ownPct.toFixed(2)}% aportación municipal`,
      accent: data.ownFundsAmount > 0 ? "amber" : "neutral",
    },
  ]);

  if (data.isBudgetBalanced) {
    builder.drawStatusBanner(
      `Control presupuestario verificado: Financiación cubierta al 100% (${formatEur(
        data.coveredBudgetTotal
      )} de ${formatEur(data.totalBudget)}).`,
      "green"
    );
  } else {
    const diff = data.totalBudget - data.coveredBudgetTotal;
    builder.drawStatusBanner(
      `Atención — Descuadre presupuestario: Financiación cubierta ${formatEur(
        data.coveredBudgetTotal
      )} frente a presupuesto de ${formatEur(
        data.totalBudget
      )} (diferencia: ${formatEur(diff)}).`,
      "amber"
    );
  }

  const financingRows: { cells: string[]; isTotal?: boolean }[] = data.grants.map(
    (g) => {
      const pct =
        data.totalBudget > 0
          ? `${((g.allocatedAmount / data.totalBudget) * 100).toFixed(1)}%`
          : "-";
      const subtitleParts = [
        g.grantingBody,
        g.revenueBudgetApp ? `Aplic. Ing: ${g.revenueBudgetApp}` : null,
      ].filter(Boolean);
      return {
        cells: [
          `${g.grantTitle}\n${subtitleParts.join(" · ")}`,
          `${GRANT_STATUS_LABELS[g.grantStatus] ?? g.grantStatus}\nJustif: ${formatDateEs(
            g.justificationDeadline
          )}`,
          formatEur(g.allocatedAmount),
          pct,
        ],
      };
    }
  );

  if (data.ownFundsAmount > 0) {
    financingRows.push({
      cells: [
        `Aportación Municipal (Fondos Propios)\n${DEFAULT_ORGANIZATION_NAME}`,
        "Recursos propios",
        formatEur(data.ownFundsAmount),
        `${ownPct.toFixed(1)}%`,
      ],
    });
  }

  financingRows.push({
    isTotal: true,
    cells: [
      "TOTAL FINANCIACIÓN DEL PROYECTO",
      "",
      formatEur(data.coveredBudgetTotal),
      data.totalBudget > 0
        ? `${((data.coveredBudgetTotal / data.totalBudget) * 100).toFixed(1)}%`
        : "100%",
    ],
  });

  builder.drawTable(
    [
      { header: "Fuente de Financiación / Subvención", width: 237.55, align: "left" },
      { header: "Estado / Plazo", width: 88, align: "left" },
      { header: "Importe", width: 78, align: "right" },
      { header: "%", width: 50, align: "right" },
    ],
    financingRows
  );

  // 3. Adjudicación de Contrato
  builder.drawSectionHeading("3. Seguimiento de Adjudicación de Contrato");
  if (data.contractAwarded) {
    const baja =
      data.awardAmount !== null && data.totalBudget > data.awardAmount
        ? data.totalBudget - data.awardAmount
        : null;

    builder.drawStatusBanner(
      `Contrato adjudicado${
        data.contractorName ? ` a ${data.contractorName}` : ""
      }${data.awardResolutionNumber ? ` (${data.awardResolutionNumber})` : ""}.`,
      "green"
    );

    builder.drawKeyValueGrid([
      {
        label: "Empresa / Contratista Adjudicatario",
        value: data.contractorName || "No especificado",
      },
      {
        label: "CIF / NIF Adjudicatario",
        value: data.contractorCif || "No especificado",
      },
      {
        label: "Importe de Adjudicación (IVA incl.)",
        value:
          data.awardAmount !== null
            ? `${formatEur(data.awardAmount)}${
                baja && baja >= 0.01 ? ` (Baja: ${formatEur(baja)})` : ""
              }`
            : "No especificado",
      },
      {
        label: "Fecha de Adjudicación",
        value: formatDateEs(data.awardDate),
      },
      {
        label: "Resolución / Decreto de Adjudicación",
        value: data.awardResolutionNumber || "No especificada",
        fullWidth: true,
      },
    ]);
  } else {
    builder.drawMutedLine(
      "Contrato pendiente de adjudicación en el momento de emitir este informe."
    );
  }

  // 4. Alertas Activas
  if (data.activeAlerts.length > 0) {
    builder.drawSectionHeading(
      `4. Mensajes de Alerta Activos (${data.activeAlerts.length})`
    );
    for (const alert of data.activeAlerts) {
      builder.drawAlertBox(alert, "Proyecto");
    }
  }

  // 5. Notas y Documentos PDF
  const nextSectionNum = data.activeAlerts.length > 0 ? 5 : 4;
  if ((data.noteContent ?? "").trim().length > 0 || data.documents.length > 0) {
    builder.drawSectionHeading(
      `${nextSectionNum}. Notas de Seguimiento y Documentación Adjunta`
    );

    if ((data.noteContent ?? "").trim().length > 0) {
      builder.drawParagraphBox(data.noteContent ?? "");
    }

    if (data.documents.length > 0) {
      builder.drawBulletList(
        data.documents.map(
          (doc) =>
            `${doc.originalName} (${formatFileSize(doc.sizeBytes)} · adjunto el ${formatDateEs(
              doc.createdAt
            )})`
        )
      );
    }
  }

  return builder.finish();
}

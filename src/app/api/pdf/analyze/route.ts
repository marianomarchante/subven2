import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiEditor } from "@/lib/auth";
import { analyzePdfWithGemini } from "@/lib/gemini-pdf";
import { getDefaultTargetEntityLabel } from "@/lib/org-config";
import {
  isValidPdfBuffer,
  MAX_PDF_SIZE_BYTES,
  saveStagedPdf,
} from "@/lib/uploads";
import {
  GrantStatusType,
  PdfAnalysisResultDTO,
  PdfImportMode,
  ProjectStatusType,
} from "@/types/domain";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const VALID_MODES: PdfImportMode[] = ["AUTO", "GRANT", "PROJECT", "BOTH"];

export async function POST(request: NextRequest) {
  const auth = await requireApiEditor();
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const rawMode = String(formData.get("mode") || "AUTO").toUpperCase() as PdfImportMode;
    const mode: PdfImportMode = VALID_MODES.includes(rawMode) ? rawMode : "AUTO";
    const rawTargetEntity = String(formData.get("targetEntity") || "").trim();
    const targetEntity = rawTargetEntity || getDefaultTargetEntityLabel();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Debe adjuntar un archivo PDF válido." },
        { status: 400 }
      );
    }

    if (file.size <= 0) {
      return NextResponse.json(
        { error: "El archivo PDF está vacío." },
        { status: 400 }
      );
    }

    if (file.size > MAX_PDF_SIZE_BYTES) {
      return NextResponse.json(
        { error: "El PDF supera el tamaño máximo permitido de 20 MB." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!isValidPdfBuffer(buffer)) {
      return NextResponse.json(
        { error: "El archivo subido no tiene una cabecera PDF válida (%PDF-)." },
        { status: 400 }
      );
    }

    // Cargar subvenciones y proyectos ya abiertos para que Gemini detecte coincidencias
    const [dbGrants, dbProjects] = await Promise.all([
      prisma.grant.findMany({
        orderBy: [{ displayOrder: "asc" }, { createdAt: "desc" }],
        include: {
          projectGrants: {
            select: { allocatedAmount: true },
          },
        },
      }),
      prisma.project.findMany({
        orderBy: [{ createdAt: "desc" }],
        include: {
          projectGrants: {
            select: { grantId: true, allocatedAmount: true },
          },
          documents: {
            include: {
              document: {
                select: { originalName: true },
              },
            },
          },
        },
      }),
    ]);

    const existingGrants = dbGrants.map((g) => {
      const totalAmount = Number(g.totalAmount);
      const allocated = g.projectGrants.reduce(
        (acc, pg) => acc + Number(pg.allocatedAmount),
        0
      );
      return {
        id: g.id,
        title: g.title,
        grantingBody: g.grantingBody,
        totalAmount,
        availableAmount: Math.max(0, Math.round((totalAmount - allocated) * 100) / 100),
        resolutionDate: g.resolutionDate.toISOString(),
        justificationDeadline: g.justificationDeadline.toISOString(),
        status: g.status as GrantStatusType,
        revenueBudgetApp: g.revenueBudgetApp,
      };
    });

    const existingProjects = dbProjects.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      totalBudget: Number(p.totalBudget),
      ownFundsAmount: Number(p.ownFundsAmount),
      adminFileNumber: p.adminFileNumber,
      budgetModFileNumber: p.budgetModFileNumber,
      expenseBudgetApp: p.expenseBudgetApp,
      status: p.status as ProjectStatusType,
      contractAwarded: p.contractAwarded,
      contractorName: p.contractorName,
      contractorCif: p.contractorCif,
      awardAmount: p.awardAmount !== null ? Number(p.awardAmount) : null,
      awardDate: p.awardDate ? p.awardDate.toISOString() : null,
      awardResolutionNumber: p.awardResolutionNumber,
      linkedGrantIds: p.projectGrants.map((pg) => pg.grantId),
      documentNames: p.documents.map((pd) => pd.document.originalName),
    }));

    // Ejecutar extracción y detección de expedientes abiertos con Google Gemini
    const extraction = await analyzePdfWithGemini({
      pdfBuffer: buffer,
      originalName: file.name || "documento.pdf",
      mode,
      targetEntity,
      existingGrants,
      existingProjects,
    });

    // Guardar el PDF en zona temporal (staging) para no tener que resubirlo al confirmar
    const staged = await saveStagedPdf(buffer, file.name || "documento.pdf");

    const payload: PdfAnalysisResultDTO = {
      stagingId: staged.stagingId,
      originalName: staged.originalName,
      sizeBytes: staged.sizeBytes,
      model: extraction.model,
      detectedType: extraction.detectedType,
      targetEntityDetected: extraction.targetEntityDetected,
      documentSummary: extraction.documentSummary,
      grants: extraction.grants,
      projects: extraction.projects,
    };

    return NextResponse.json(payload, { status: 200 });
  } catch (error) {
    console.error("[api/pdf/analyze] Error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Error inesperado al analizar el documento PDF con Gemini.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

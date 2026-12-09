import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireApiEditor } from "@/lib/auth";
import { getDashboardData } from "@/actions/subvenciones";
import {
  BudgetModExpenseRow,
  BudgetModInput,
  formatEur,
  generateBudgetModificationPdfs,
} from "@/lib/budget-mod-pdf";
import { DEFAULT_ORGANIZATION_NAME } from "@/lib/org-config";
import { deleteDocumentFile, saveDirectPdf } from "@/lib/uploads";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const GENERATED_DOC_PREFIXES = [
  "01_Providencia_Memoria_Alcaldia_",
  "02_Informe_Secretaria_",
  "03_Informe_Intervencion_",
  "04_Resolucion_Alcaldia_Decreto_",
];

function isGeneratedBudgetModDoc(doc: {
  originalName: string;
  aiSummary: string | null;
}): boolean {
  const hasGeneratedPrefix = GENERATED_DOC_PREFIXES.some((prefix) =>
    doc.originalName.startsWith(prefix)
  );
  const summary = doc.aiSummary || "";
  const hasGeneratedSummary =
    summary.includes("Expediente de modificación presupuestaria") &&
    summary.includes("(Generación de crédito)");
  return hasGeneratedPrefix && hasGeneratedSummary;
}

interface GenerateRequestBody {
  grantId: string;
  entityName?: string;
  entityAddressLine?: string;
  municipality?: string;
  sedeUrl?: string;
  expedienteNumber: string;
  decreeNumber?: string;
  mayorTitle?: "el Alcalde" | "la Alcaldesa";
  providenciaDate: string;
  secretariaDate: string;
  intervencionDate: string;
  resolucionDate: string;
  grantTitle?: string;
  grantingBody?: string;
  grantResolutionDate?: string;
  revenueConceptCode: string;
  revenueAmount?: number;
  financingType?: string;
  financingOrigin?: string;
  justification?: string;
  interventionConclusion?: string;
  expenses: BudgetModExpenseRow[];
  syncBackToRecords?: boolean;
  attachToExpediente?: boolean;
}

export async function POST(request: NextRequest) {
  const auth = await requireApiEditor();
  if (!auth.ok) return auth.response;

  const savedFiles: string[] = [];

  try {
    const body = (await request.json()) as GenerateRequestBody;
    const grantId = String(body.grantId || "").trim();
    const expedienteNumber = String(body.expedienteNumber || "").trim();
    const revenueConceptCode = String(body.revenueConceptCode || "").trim();

    if (!grantId) {
      return NextResponse.json(
        { error: "Debe seleccionar una subvención para generar el expediente." },
        { status: 400 }
      );
    }

    if (!expedienteNumber) {
      return NextResponse.json(
        { error: "El N.º de expediente de modificación presupuestaria es obligatorio." },
        { status: 400 }
      );
    }

    if (!revenueConceptCode || revenueConceptCode.length > 12) {
      return NextResponse.json(
        {
          error:
            "La Aplicación Presupuestaria de Ingresos es obligatoria y debe tener como máximo 12 caracteres.",
        },
        { status: 400 }
      );
    }

    const expenses = Array.isArray(body.expenses)
      ? body.expenses
          .map((row) => ({
            projectId: row.projectId || null,
            description: String(row.description || "").trim(),
            applicationCode: String(row.applicationCode || "").trim(),
            amount: Math.round((Number(row.amount) + Number.EPSILON) * 100) / 100,
          }))
          .filter((row) => row.amount > 0)
      : [];

    if (expenses.length === 0) {
      return NextResponse.json(
        {
          error:
            "Debe incluir al menos un proyecto o aplicación de gasto con importe mayor que 0 €.",
        },
        { status: 400 }
      );
    }

    for (const row of expenses) {
      if (!row.description) {
        return NextResponse.json(
          { error: "Todas las líneas de gasto deben tener descripción." },
          { status: 400 }
        );
      }
      if (!row.applicationCode || row.applicationCode.length > 12) {
        return NextResponse.json(
          {
            error: `Falta la Aplicación Presupuestaria de Gastos (máx. 12 caract.) en "${row.description}".`,
          },
          { status: 400 }
        );
      }
    }

    const grant = await prisma.grant.findUnique({
      where: { id: grantId },
      select: {
        id: true,
        title: true,
        grantingBody: true,
        totalAmount: true,
        resolutionDate: true,
      },
    });

    if (!grant) {
      return NextResponse.json(
        { error: "La subvención seleccionada no existe en la base de datos." },
        { status: 404 }
      );
    }

    const totalExpenses =
      Math.round(
        expenses.reduce((acc, row) => acc + row.amount, 0) * 100
      ) / 100;
    const rawRevenue =
      body.revenueAmount !== undefined && body.revenueAmount !== null
        ? Number(body.revenueAmount)
        : Number(grant.totalAmount);
    const totalRevenue =
      Math.round((rawRevenue + Number.EPSILON) * 100) / 100;

    if (!Number.isFinite(totalRevenue) || totalRevenue <= 0) {
      return NextResponse.json(
        {
          error:
            "El importe total de Ingresos debe ser mayor que 0 €. Revise y ajuste los datos de ingresos y gastos.",
        },
        { status: 400 }
      );
    }

    const difference = Math.round((totalRevenue - totalExpenses) * 100) / 100;
    if (Math.abs(difference) >= 0.005) {
      return NextResponse.json(
        {
          code: "UNBALANCED_TOTALS",
          error: `El importe total de Ingresos (${formatEur(totalRevenue)}) no coincide con el total de Gastos (${formatEur(totalExpenses)}). Diferencia: ${formatEur(Math.abs(difference))}. Modifique los importes de ingresos y/o gastos antes de generar el expediente.`,
          totalRevenue,
          totalExpenses,
          difference,
        },
        { status: 400 }
      );
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const pdfInput: BudgetModInput = {
      entityName:
        String(body.entityName || "").trim() || DEFAULT_ORGANIZATION_NAME,
      entityAddressLine: String(body.entityAddressLine || "").trim() || undefined,
      municipality:
        String(body.municipality || "").trim() || "Villarta de San Juan",
      sedeUrl: String(body.sedeUrl || "").trim() || undefined,
      expedienteNumber,
      decreeNumber: String(body.decreeNumber || "").trim() || undefined,
      mayorTitle:
        body.mayorTitle === "la Alcaldesa" ? "la Alcaldesa" : "el Alcalde",
      providenciaDate: String(body.providenciaDate || "").trim() || todayIso,
      secretariaDate: String(body.secretariaDate || "").trim() || todayIso,
      intervencionDate: String(body.intervencionDate || "").trim() || todayIso,
      resolucionDate: String(body.resolucionDate || "").trim() || todayIso,
      grantTitle: String(body.grantTitle || "").trim() || grant.title,
      grantingBody: String(body.grantingBody || "").trim() || grant.grantingBody,
      grantResolutionDate:
        String(body.grantResolutionDate || "").trim() ||
        (grant.resolutionDate
          ? grant.resolutionDate.toISOString().slice(0, 10)
          : undefined),
      revenueConceptCode,
      revenueAmount: totalRevenue,
      financingType:
        String(body.financingType || "").trim() ||
        "Subvenciones de entidades públicas:",
      financingOrigin:
        String(body.financingOrigin || "").trim() ||
        `${grant.grantingBody} — ${grant.title}`,
      justification:
        String(body.justification || "").trim() ||
        "Ejecución de proyectos de competencia municipal financiados mediante la subvención concedida.",
      interventionConclusion:
        String(body.interventionConclusion || "").trim() || "favorablemente",
      expenses,
    };

    // 1. Generar los 4 PDFs individuales (1 por procedimiento)
    const generatedPdfs = await generateBudgetModificationPdfs(pdfInput);

    const syncBackToRecords = body.syncBackToRecords !== false;
    const attachToExpediente = body.attachToExpediente !== false;
    const linkedProjectIds = Array.from(
      new Set(
        expenses
          .map((e) => e.projectId)
          .filter((id): id is string => typeof id === "string" && id.length > 0)
      )
    );

    const responseDocuments: Array<{
      key: string;
      stepNumber: number;
      title: string;
      fileName: string;
      sizeBytes: number;
      documentId: string | null;
      viewUrl: string | null;
      downloadUrl: string | null;
      base64?: string;
    }> = [];

    let replacedCount = 0;
    let previousStoredNamesToDelete: string[] = [];

    if (attachToExpediente) {
      // Guardar los 4 PDFs nuevos en almacenamiento persistente antes de la transacción BD
      const persistedFiles: Array<{
        meta: (typeof generatedPdfs)[number];
        storedName: string;
        originalName: string;
        sizeBytes: number;
      }> = [];

      for (const pdf of generatedPdfs) {
        const saved = await saveDirectPdf(pdf.buffer, pdf.fileName);
        savedFiles.push(saved.storedName);
        persistedFiles.push({ meta: pdf, ...saved });
      }

      await prisma.$transaction(async (tx) => {
        // 1. Eliminar previamente todos los documentos anteriores generados por la
        // aplicación para este expediente de generación de crédito (manteniendo intactos
        // los documentos subidos manualmente o importados por el usuario).
        const candidateDocs = await tx.document.findMany({
          where: {
            OR: [
              { grants: { some: { grantId } } },
              ...(linkedProjectIds.length > 0
                ? [{ projects: { some: { projectId: { in: linkedProjectIds } } } }]
                : []),
            ],
          },
          select: {
            id: true,
            originalName: true,
            storedName: true,
            aiSummary: true,
          },
        });

        const previousGeneratedDocs = candidateDocs.filter(isGeneratedBudgetModDoc);
        if (previousGeneratedDocs.length > 0) {
          replacedCount = previousGeneratedDocs.length;
          previousStoredNamesToDelete = previousGeneratedDocs.map(
            (d) => d.storedName
          );
          await tx.document.deleteMany({
            where: {
              id: { in: previousGeneratedDocs.map((d) => d.id) },
            },
          });
        }

        if (syncBackToRecords) {
          await tx.grant.update({
            where: { id: grantId },
            data: { revenueBudgetApp: revenueConceptCode },
          });

          for (const row of expenses) {
            if (!row.projectId) continue;
            const currentProj = await tx.project.findUnique({
              where: { id: row.projectId },
              select: { id: true, budgetModFileNumber: true },
            });
            if (!currentProj) continue;
            const shouldSetModExp =
              !currentProj.budgetModFileNumber ||
              currentProj.budgetModFileNumber.trim().toUpperCase() === "PENDIENTE";
            await tx.project.update({
              where: { id: row.projectId },
              data: {
                expenseBudgetApp: row.applicationCode,
                ...(shouldSetModExp
                  ? { budgetModFileNumber: expedienteNumber }
                  : {}),
              },
            });
          }
        }

        // Asignar createdAt decreciente (01 más reciente -> 04) para que al ordenar por
        // fecha descendente en el panel aparezcan siempre en orden 01, 02, 03, 04.
        const baseTs = Date.now();
        for (const item of persistedFiles) {
          const orderedCreatedAt = new Date(
            baseTs + (persistedFiles.length - item.meta.stepNumber) * 1000
          );
          const doc = await tx.document.create({
            data: {
              originalName: item.originalName,
              storedName: item.storedName,
              mimeType: "application/pdf",
              sizeBytes: item.sizeBytes,
              aiSummary: `${item.meta.title} — Expediente de modificación presupuestaria ${expedienteNumber} (Generación de crédito).`,
              createdAt: orderedCreatedAt,
            },
          });

          await tx.grantDocument.create({
            data: { grantId, documentId: doc.id, createdAt: orderedCreatedAt },
          });

          for (const projectId of linkedProjectIds) {
            await tx.projectDocument
              .create({
                data: {
                  projectId,
                  documentId: doc.id,
                  createdAt: orderedCreatedAt,
                },
              })
              .catch(() => {});
          }

          responseDocuments.push({
            key: item.meta.key,
            stepNumber: item.meta.stepNumber,
            title: item.meta.title,
            fileName: item.originalName,
            sizeBytes: item.sizeBytes,
            documentId: doc.id,
            viewUrl: `/api/documents/${doc.id}`,
            downloadUrl: `/api/documents/${doc.id}?download=1`,
          });
        }
      });

      // Una vez confirmada la transacción en BD, borrar de disco los PDFs antiguos sustituidos
      if (previousStoredNamesToDelete.length > 0) {
        await Promise.all(
          previousStoredNamesToDelete.map((storedName) =>
            deleteDocumentFile(storedName)
          )
        );
      }
    } else {
      if (syncBackToRecords) {
        await prisma.$transaction(async (tx) => {
          await tx.grant.update({
            where: { id: grantId },
            data: { revenueBudgetApp: revenueConceptCode },
          });

          for (const row of expenses) {
            if (!row.projectId) continue;
            const currentProj = await tx.project.findUnique({
              where: { id: row.projectId },
              select: { id: true, budgetModFileNumber: true },
            });
            if (!currentProj) continue;
            const shouldSetModExp =
              !currentProj.budgetModFileNumber ||
              currentProj.budgetModFileNumber.trim().toUpperCase() === "PENDIENTE";
            await tx.project.update({
              where: { id: row.projectId },
              data: {
                expenseBudgetApp: row.applicationCode,
                ...(shouldSetModExp
                  ? { budgetModFileNumber: expedienteNumber }
                  : {}),
              },
            });
          }
        });
      }

      for (const pdf of generatedPdfs) {
        responseDocuments.push({
          key: pdf.key,
          stepNumber: pdf.stepNumber,
          title: pdf.title,
          fileName: pdf.fileName,
          sizeBytes: pdf.buffer.length,
          documentId: null,
          viewUrl: null,
          downloadUrl: null,
          base64: pdf.buffer.toString("base64"),
        });
      }
    }

    revalidatePath("/");
    const dashboardData = await getDashboardData();

    return NextResponse.json(
      {
        success: true,
        expedienteNumber,
        replacedCount,
        documents: responseDocuments,
        dashboardData,
      },
      { status: 201 }
    );
  } catch (error) {
    // Limpiar ficheros si falló la transacción en BD
    await Promise.all(savedFiles.map((s) => deleteDocumentFile(s)));
    console.error("[api/budget-modification/generate] Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Error inesperado al generar los PDFs del expediente de modificación presupuestaria.",
      },
      { status: 500 }
    );
  }
}

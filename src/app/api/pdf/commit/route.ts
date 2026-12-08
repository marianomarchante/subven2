import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getDashboardData } from "@/actions/subvenciones";
import { deleteDocumentFile, promoteStagedPdf } from "@/lib/uploads";
import {
  ExtractedGrantDraft,
  ExtractedProjectDraft,
  GrantStatusType,
  ProjectStatusType,
} from "@/types/domain";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const VALID_GRANT_STATUSES: GrantStatusType[] = [
  "CONCEDIDA",
  "EN_EJECUCION",
  "JUSTIFICADA",
  "CERRADA",
];

const VALID_PROJECT_STATUSES: ProjectStatusType[] = [
  "PLANIFICADO",
  "EN_CURSO",
  "FINALIZADO",
];

function roundCurrency(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function parseIsoDate(raw: string, fallback: Date): Date {
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

interface CommitRequestBody {
  stagingId: string;
  documentSummary?: string;
  grants?: ExtractedGrantDraft[];
  projects?: ExtractedProjectDraft[];
  attachToGrantIds?: string[];
  attachToProjectIds?: string[];
}

export async function POST(request: NextRequest) {
  let promotedStoredName: string | null = null;

  try {
    const body = (await request.json()) as CommitRequestBody;
    const stagingId = String(body.stagingId || "").trim();
    if (!stagingId) {
      return NextResponse.json(
        { error: "Falta el identificador del documento temporal (stagingId)." },
        { status: 400 }
      );
    }

    const allGrants = Array.isArray(body.grants) ? body.grants : [];
    const allProjects = Array.isArray(body.projects) ? body.projects : [];
    const attachToGrantIds = Array.isArray(body.attachToGrantIds)
      ? body.attachToGrantIds.filter((id) => typeof id === "string" && id.trim().length > 0)
      : [];
    const attachToProjectIds = Array.isArray(body.attachToProjectIds)
      ? body.attachToProjectIds.filter((id) => typeof id === "string" && id.trim().length > 0)
      : [];

    const selectedGrants = allGrants
      .map((g, originalIndex) => ({ ...g, originalIndex }))
      .filter((g) => g.include !== false);
    const selectedProjects = allProjects.filter((p) => p.include !== false);

    if (
      selectedGrants.length === 0 &&
      selectedProjects.length === 0 &&
      attachToGrantIds.length === 0 &&
      attachToProjectIds.length === 0
    ) {
      return NextResponse.json(
        {
          error:
            "Seleccione al menos una subvención, un proyecto o un expediente existente para incorporar el documento PDF.",
        },
        { status: 400 }
      );
    }

    // Validaciones básicas antes de mover el archivo
    for (const g of selectedGrants) {
      if (!g.title?.trim() || !g.grantingBody?.trim()) {
        return NextResponse.json(
          { error: "Todas las subvenciones seleccionadas deben tener título y organismo otorgante." },
          { status: 400 }
        );
      }
      if (roundCurrency(g.totalAmount) <= 0) {
        return NextResponse.json(
          {
            error: `La subvención "${g.title}" debe tener un importe concedido mayor que 0 €.`,
          },
          { status: 400 }
        );
      }
    }

    for (const p of selectedProjects) {
      if (!p.name?.trim()) {
        return NextResponse.json(
          { error: "Todos los proyectos seleccionados deben tener nombre." },
          { status: 400 }
        );
      }
      if (roundCurrency(p.totalBudget) <= 0) {
        return NextResponse.json(
          { error: `El proyecto "${p.name}" debe tener un presupuesto total mayor que 0 €.` },
          { status: 400 }
        );
      }
    }

    // Promover el PDF de staging a almacenamiento permanente
    const promoted = await promoteStagedPdf(stagingId);
    promotedStoredName = promoted.storedName;

    const aiSummary = String(body.documentSummary || "").trim() || null;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Registrar el documento PDF en PostgreSQL
      const doc = await tx.document.create({
        data: {
          originalName: promoted.originalName,
          storedName: promoted.storedName,
          mimeType: "application/pdf",
          sizeBytes: promoted.sizeBytes,
          aiSummary,
        },
      });

      const maxOrderRecord = await tx.grant.aggregate({
        _max: { displayOrder: true },
      });
      let nextOrder = (maxOrderRecord._max.displayOrder ?? -1) + 1;

      const createdGrantIdByOriginalIndex = new Map<number, string>();
      const createdGrantIds: string[] = [];
      const createdProjectIds: string[] = [];

      const today = new Date();
      const oneYearLater = new Date(today);
      oneYearLater.setUTCFullYear(oneYearLater.getUTCFullYear() + 1);

      // 2. Crear subvenciones seleccionadas y vincularles el PDF + notas extraídas
      for (const g of selectedGrants) {
        const resDate = parseIsoDate(g.resolutionDate, today);
        const justDate = parseIsoDate(g.justificationDeadline, oneYearLater);
        const status: GrantStatusType = VALID_GRANT_STATUSES.includes(g.status)
          ? g.status
          : "CONCEDIDA";

        const createdGrant = await tx.grant.create({
          data: {
            title: g.title.trim(),
            grantingBody: g.grantingBody.trim(),
            totalAmount: roundCurrency(g.totalAmount),
            resolutionDate: resDate,
            justificationDeadline: justDate,
            status,
            displayOrder: nextOrder++,
          },
        });

        createdGrantIdByOriginalIndex.set(g.originalIndex, createdGrant.id);
        createdGrantIds.push(createdGrant.id);

        await tx.grantDocument.create({
          data: {
            grantId: createdGrant.id,
            documentId: doc.id,
          },
        });

        const noteContent = String(g.notes || "").trim();
        if (noteContent) {
          await tx.note.create({
            data: {
              grantId: createdGrant.id,
              content: `[Extraído de ${promoted.originalName}]\n${noteContent}`,
            },
          });
        }
      }

      // 3. Crear proyectos seleccionados, asignaciones de subvención y vincular PDF + notas
      for (const p of selectedProjects) {
        const status: ProjectStatusType = VALID_PROJECT_STATUSES.includes(p.status)
          ? p.status
          : "PLANIFICADO";

        const adminFileNumber = (p.adminFileNumber || "").trim() || "PENDIENTE";
        const budgetModFileNumber = (p.budgetModFileNumber || "").trim() || "PENDIENTE";
        const totalBudget = roundCurrency(p.totalBudget);
        const ownFundsAmount = roundCurrency(p.ownFundsAmount);

        // Resolver subvención vinculada (prioridad: nueva subvención del PDF -> subvención existente)
        let targetGrantId: string | null = null;
        if (
          typeof p.linkedNewGrantIndex === "number" &&
          createdGrantIdByOriginalIndex.has(p.linkedNewGrantIndex)
        ) {
          targetGrantId = createdGrantIdByOriginalIndex.get(p.linkedNewGrantIndex)!;
        } else if (p.linkedExistingGrantId) {
          const exists = await tx.grant.findUnique({
            where: { id: p.linkedExistingGrantId },
            select: { id: true },
          });
          if (exists) targetGrantId = exists.id;
        }

        const allocatedAmount = targetGrantId ? roundCurrency(p.allocatedAmount) : 0;

        const createdProject = await tx.project.create({
          data: {
            name: p.name.trim(),
            description: p.description?.trim() || null,
            totalBudget,
            ownFundsAmount,
            adminFileNumber,
            budgetModFileNumber,
            status,
            ...(targetGrantId && allocatedAmount > 0
              ? {
                  projectGrants: {
                    create: [
                      {
                        grantId: targetGrantId,
                        allocatedAmount,
                      },
                    ],
                  },
                }
              : {}),
          },
        });

        createdProjectIds.push(createdProject.id);

        await tx.projectDocument.create({
          data: {
            projectId: createdProject.id,
            documentId: doc.id,
          },
        });

        const noteContent = String(p.notes || "").trim();
        if (noteContent) {
          await tx.note.create({
            data: {
              projectId: createdProject.id,
              content: `[Extraído de ${promoted.originalName}]\n${noteContent}`,
            },
          });
        }
      }

      // 4. Vincular a subvenciones/proyectos existentes si se solicitaron explícitamente
      for (const existingGrantId of attachToGrantIds) {
        await tx.grantDocument
          .upsert({
            where: {
              grantId_documentId: { grantId: existingGrantId, documentId: doc.id },
            },
            create: { grantId: existingGrantId, documentId: doc.id },
            update: {},
          })
          .catch(() => {});
      }

      for (const existingProjectId of attachToProjectIds) {
        await tx.projectDocument
          .upsert({
            where: {
              projectId_documentId: { projectId: existingProjectId, documentId: doc.id },
            },
            create: { projectId: existingProjectId, documentId: doc.id },
            update: {},
          })
          .catch(() => {});
      }

      return {
        documentId: doc.id,
        createdGrantIds,
        createdProjectIds,
      };
    });

    revalidatePath("/");
    const dashboardData = await getDashboardData();

    return NextResponse.json(
      {
        success: true,
        ...result,
        dashboardData,
      },
      { status: 201 }
    );
  } catch (error) {
    // Si falló la transacción en BD tras promover el archivo, limpiarlo de disco
    if (promotedStoredName) {
      await deleteDocumentFile(promotedStoredName);
    }
    console.error("[api/pdf/commit] Error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Error inesperado al guardar los registros y adjuntar el PDF.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireApiEditor } from "@/lib/auth";
import { getDashboardData } from "@/actions/subvenciones";
import { deleteDocumentFile, promoteStagedPdf } from "@/lib/uploads";
import {
  ExtractedGrantDraft,
  ExtractedProjectDraft,
  GrantStatusType,
  PdfRecordOperation,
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

const VALID_OPERATIONS: PdfRecordOperation[] = ["CREATE", "UPDATE", "ATTACH_ONLY"];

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
  const auth = await requireApiEditor();
  if (!auth.ok) return auth.response;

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
      .map((g, originalIndex) => {
        const op: PdfRecordOperation = VALID_OPERATIONS.includes(g.operation)
          ? g.operation
          : "CREATE";
        return { ...g, operation: op, originalIndex };
      })
      .filter((g) => g.include !== false);

    const selectedProjects = allProjects
      .map((p) => {
        const op: PdfRecordOperation = VALID_OPERATIONS.includes(p.operation)
          ? p.operation
          : "CREATE";
        return { ...p, operation: op };
      })
      .filter((p) => p.include !== false);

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

    // Validaciones previas y comprobación estricta de autorización para modificaciones
    for (const g of selectedGrants) {
      if (g.operation === "UPDATE") {
        if (!g.existingGrantId) {
          return NextResponse.json(
            { error: `Falta el identificador de la subvención existente a modificar ("${g.title}").` },
            { status: 400 }
          );
        }
        if (g.authorized !== true) {
          return NextResponse.json(
            {
              error: `Se requiere autorización explícita para modificar la subvención ya abierta "${g.title}". Marca la casilla de autorización o cambia a "Solo adjuntar PDF".`,
            },
            { status: 400 }
          );
        }
      }

      if (g.operation === "ATTACH_ONLY") {
        if (!g.existingGrantId) {
          return NextResponse.json(
            { error: `Seleccione la subvención existente a la que desea adjuntar el PDF.` },
            { status: 400 }
          );
        }
        continue;
      }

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
      if (p.operation === "UPDATE") {
        if (!p.existingProjectId) {
          return NextResponse.json(
            { error: `Falta el identificador del proyecto existente a modificar ("${p.name}").` },
            { status: 400 }
          );
        }
        if (p.authorized !== true) {
          return NextResponse.json(
            {
              error: `Se requiere autorización explícita para modificar el expediente ya abierto "${p.name}". Marca la casilla de autorización o cambia a "Solo adjuntar PDF".`,
            },
            { status: 400 }
          );
        }
      }

      if (p.operation === "ATTACH_ONLY") {
        if (!p.existingProjectId) {
          return NextResponse.json(
            { error: `Seleccione el proyecto existente al que desea adjuntar el PDF.` },
            { status: 400 }
          );
        }
        continue;
      }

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
    const dateTag = new Date().toLocaleDateString("es-ES");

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

      const appendNote = async (target: { grantId?: string; projectId?: string }, text: string) => {
        const clean = text.trim();
        if (!clean) return;
        const block = `[${dateTag} · ${promoted.originalName}]\n${clean}`;
        const existing = await tx.note.findFirst({
          where: {
            grantId: target.grantId ?? null,
            projectId: target.projectId ?? null,
          },
          orderBy: { updatedAt: "desc" },
        });
        if (existing) {
          const merged = existing.content.trim()
            ? `${existing.content.trim()}\n\n${block}`
            : block;
          await tx.note.update({
            where: { id: existing.id },
            data: { content: merged },
          });
        } else {
          await tx.note.create({
            data: {
              grantId: target.grantId ?? null,
              projectId: target.projectId ?? null,
              content: block,
            },
          });
        }
      };

      const maxOrderRecord = await tx.grant.aggregate({
        _max: { displayOrder: true },
      });
      let nextOrder = (maxOrderRecord._max.displayOrder ?? -1) + 1;

      // Mapea el índice original en grants[] al UUID real (creado, actualizado o adjuntado)
      const grantIdByOriginalIndex = new Map<number, string>();
      const createdGrantIds: string[] = [];
      const updatedGrantIds: string[] = [];
      const createdProjectIds: string[] = [];
      const updatedProjectIds: string[] = [];

      const today = new Date();
      const oneYearLater = new Date(today);
      oneYearLater.setUTCFullYear(oneYearLater.getUTCFullYear() + 1);

      // 2. Procesar Subvenciones (CREATE / UPDATE / ATTACH_ONLY)
      for (const g of selectedGrants) {
        if (g.operation === "ATTACH_ONLY" && g.existingGrantId) {
          const exists = await tx.grant.findUnique({
            where: { id: g.existingGrantId },
            select: { id: true },
          });
          if (!exists) {
            throw new Error(`La subvención existente seleccionada ya no existe en la base de datos.`);
          }
          grantIdByOriginalIndex.set(g.originalIndex, exists.id);
          await tx.grantDocument.upsert({
            where: {
              grantId_documentId: { grantId: exists.id, documentId: doc.id },
            },
            create: { grantId: exists.id, documentId: doc.id },
            update: {},
          });
          await appendNote({ grantId: exists.id }, String(g.notes || ""));
          continue;
        }

        const resDate = parseIsoDate(g.resolutionDate, today);
        const justDate = parseIsoDate(g.justificationDeadline, oneYearLater);
        const status: GrantStatusType = VALID_GRANT_STATUSES.includes(g.status)
          ? g.status
          : "CONCEDIDA";
        const revenueBudgetApp =
          String(g.revenueBudgetApp || "").trim().slice(0, 12) || null;

        if (g.operation === "UPDATE" && g.existingGrantId) {
          const updated = await tx.grant.update({
            where: { id: g.existingGrantId },
            data: {
              title: g.title.trim(),
              grantingBody: g.grantingBody.trim(),
              totalAmount: roundCurrency(g.totalAmount),
              resolutionDate: resDate,
              justificationDeadline: justDate,
              status,
              revenueBudgetApp,
            },
          });

          grantIdByOriginalIndex.set(g.originalIndex, updated.id);
          updatedGrantIds.push(updated.id);

          await tx.grantDocument.upsert({
            where: {
              grantId_documentId: { grantId: updated.id, documentId: doc.id },
            },
            create: { grantId: updated.id, documentId: doc.id },
            update: {},
          });
          await appendNote({ grantId: updated.id }, String(g.notes || ""));
        } else {
          const createdGrant = await tx.grant.create({
            data: {
              title: g.title.trim(),
              grantingBody: g.grantingBody.trim(),
              totalAmount: roundCurrency(g.totalAmount),
              resolutionDate: resDate,
              justificationDeadline: justDate,
              status,
              revenueBudgetApp,
              displayOrder: nextOrder++,
            },
          });

          grantIdByOriginalIndex.set(g.originalIndex, createdGrant.id);
          createdGrantIds.push(createdGrant.id);

          await tx.grantDocument.create({
            data: {
              grantId: createdGrant.id,
              documentId: doc.id,
            },
          });
          await appendNote({ grantId: createdGrant.id }, String(g.notes || ""));
        }
      }

      // 3. Procesar Proyectos (CREATE / UPDATE / ATTACH_ONLY)
      for (const p of selectedProjects) {
        if (p.operation === "ATTACH_ONLY" && p.existingProjectId) {
          const exists = await tx.project.findUnique({
            where: { id: p.existingProjectId },
            select: { id: true },
          });
          if (!exists) {
            throw new Error(`El proyecto existente seleccionado ya no existe en la base de datos.`);
          }
          await tx.projectDocument.upsert({
            where: {
              projectId_documentId: { projectId: exists.id, documentId: doc.id },
            },
            create: { projectId: exists.id, documentId: doc.id },
            update: {},
          });
          await appendNote({ projectId: exists.id }, String(p.notes || ""));
          continue;
        }

        const status: ProjectStatusType = VALID_PROJECT_STATUSES.includes(p.status)
          ? p.status
          : "PLANIFICADO";
        const adminFileNumber = (p.adminFileNumber || "").trim() || "PENDIENTE";
        const budgetModFileNumber = (p.budgetModFileNumber || "").trim() || "PENDIENTE";
        const expenseBudgetApp =
          String(p.expenseBudgetApp || "").trim().slice(0, 12) || null;
        const totalBudget = roundCurrency(p.totalBudget);
        const ownFundsAmount = roundCurrency(p.ownFundsAmount);

        const contractAwarded = Boolean(p.contractAwarded);
        const contractorName = contractAwarded
          ? String(p.contractorName || "").trim() || null
          : null;
        const contractorCif = contractAwarded
          ? String(p.contractorCif || "").trim() || null
          : null;
        const awardAmount =
          contractAwarded && p.awardAmount !== null && p.awardAmount !== undefined && Number(p.awardAmount) > 0
            ? roundCurrency(p.awardAmount)
            : contractAwarded && totalBudget > 0
            ? totalBudget
            : null;
        const awardDate =
          contractAwarded && p.awardDate
            ? (() => {
                const d = new Date(p.awardDate);
                return Number.isNaN(d.getTime()) ? null : d;
              })()
            : null;
        const awardResolutionNumber = contractAwarded
          ? String(p.awardResolutionNumber || "").trim() || null
          : null;

        const buildAwardNoteText = (rawNotes: string): string => {
          const clean = rawNotes.trim();
          if (!contractAwarded) return clean;
          const parts: string[] = [];
          if (contractorName) {
            parts.push(
              `Adjudicatario: ${contractorName}${contractorCif ? ` (${contractorCif})` : ""}`
            );
          }
          if (awardAmount !== null) {
            parts.push(
              `Importe: ${awardAmount.toLocaleString("es-ES", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })} €`
            );
          }
          if (awardResolutionNumber) parts.push(`Resolución: ${awardResolutionNumber}`);
          if (awardDate) {
            parts.push(`Fecha: ${awardDate.toLocaleDateString("es-ES")}`);
          }
          const header = `✅ CONTRATO ADJUDICADO${parts.length > 0 ? ` — ${parts.join(" · ")}` : ""}`;
          if (!clean) return header;
          if (clean.includes("CONTRATO ADJUDICADO")) return clean;
          return `${header}\n${clean}`;
        };

        // Resolver subvención vinculada
        let targetGrantId: string | null = null;
        if (
          typeof p.linkedNewGrantIndex === "number" &&
          grantIdByOriginalIndex.has(p.linkedNewGrantIndex)
        ) {
          targetGrantId = grantIdByOriginalIndex.get(p.linkedNewGrantIndex)!;
        } else if (p.linkedExistingGrantId) {
          const exists = await tx.grant.findUnique({
            where: { id: p.linkedExistingGrantId },
            select: { id: true },
          });
          if (exists) targetGrantId = exists.id;
        }

        const allocatedAmount = targetGrantId ? roundCurrency(p.allocatedAmount) : 0;

        if (p.operation === "UPDATE" && p.existingProjectId) {
          const updatedProject = await tx.project.update({
            where: { id: p.existingProjectId },
            data: {
              name: p.name.trim(),
              description: p.description?.trim() || null,
              totalBudget,
              ownFundsAmount,
              adminFileNumber,
              budgetModFileNumber,
              expenseBudgetApp,
              status,
              contractAwarded,
              contractorName,
              contractorCif,
              awardAmount,
              awardDate,
              awardResolutionNumber,
            },
          });

          if (targetGrantId && allocatedAmount > 0) {
            await tx.projectGrant.upsert({
              where: {
                projectId_grantId: {
                  projectId: updatedProject.id,
                  grantId: targetGrantId,
                },
              },
              create: {
                projectId: updatedProject.id,
                grantId: targetGrantId,
                allocatedAmount,
              },
              update: {
                allocatedAmount,
              },
            });
          }

          updatedProjectIds.push(updatedProject.id);

          await tx.projectDocument.upsert({
            where: {
              projectId_documentId: { projectId: updatedProject.id, documentId: doc.id },
            },
            create: { projectId: updatedProject.id, documentId: doc.id },
            update: {},
          });
          await appendNote(
            { projectId: updatedProject.id },
            buildAwardNoteText(String(p.notes || ""))
          );
        } else {
          const createdProject = await tx.project.create({
            data: {
              name: p.name.trim(),
              description: p.description?.trim() || null,
              totalBudget,
              ownFundsAmount,
              adminFileNumber,
              budgetModFileNumber,
              expenseBudgetApp,
              status,
              contractAwarded,
              contractorName,
              contractorCif,
              awardAmount,
              awardDate,
              awardResolutionNumber,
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
          await appendNote(
            { projectId: createdProject.id },
            buildAwardNoteText(String(p.notes || ""))
          );
        }
      }

      // 4. Vincular adicionalmente a subvenciones/proyectos existentes si se eligieron abajo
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
        updatedGrantIds,
        createdProjectIds,
        updatedProjectIds,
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

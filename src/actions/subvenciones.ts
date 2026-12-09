"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { FALLBACK_INITIAL_DATA } from "@/lib/fallback-data";
import { deleteDocumentFile } from "@/lib/uploads";
import { requireActionEditor } from "@/lib/auth";
import {
  ActionResponse,
  AlertDTO,
  AlertFormItem,
  AlertSeverityType,
  DashboardInitialData,
  DocumentDTO,
  GrantDTO,
  GrantStatusType,
  NoteDTO,
  ProjectDTO,
  ProjectStatusType,
  UpsertAlertInput,
  UpsertGrantInput,
  UpsertProjectInput,
} from "@/types/domain";
import { sortAlerts } from "@/lib/alerts";

const VALID_ALERT_SEVERITIES: AlertSeverityType[] = ["INFO", "WARNING", "CRITICAL"];

function normalizeAlertSeverity(severity?: string): AlertSeverityType {
  return VALID_ALERT_SEVERITIES.includes(severity as AlertSeverityType)
    ? (severity as AlertSeverityType)
    : "WARNING";
}

function normalizeAlertFormItems(items?: AlertFormItem[]): {
  id?: string;
  message: string;
  severity: AlertSeverityType;
  isResolved: boolean;
}[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => ({
      id: item.id?.trim() || undefined,
      message: (item.message ?? "").trim(),
      severity: normalizeAlertSeverity(item.severity),
      isResolved: Boolean(item.isResolved),
    }))
    .filter((item) => item.message.length > 0);
}

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

async function cleanupOrphanedDocuments(): Promise<void> {
  try {
    const orphans = await prisma.document.findMany({
      where: {
        grants: { none: {} },
        projects: { none: {} },
      },
    });
    if (orphans.length === 0) return;

    await prisma.document.deleteMany({
      where: { id: { in: orphans.map((d) => d.id) } },
    });
    await Promise.all(orphans.map((d) => deleteDocumentFile(d.storedName)));
  } catch (err) {
    console.warn("Aviso al limpiar documentos huérfanos:", err);
  }
}

export async function getDashboardData(): Promise<DashboardInitialData> {
  try {
    const [rawGrants, rawProjects, rawNotes] = await Promise.all([
      prisma.grant.findMany({
        orderBy: [{ displayOrder: "asc" }, { createdAt: "desc" }],
        include: {
          projectGrants: {
            include: {
              project: {
                select: {
                  id: true,
                  name: true,
                  adminFileNumber: true,
                },
              },
            },
          },
          documents: {
            orderBy: { createdAt: "desc" },
            include: { document: true },
          },
          alerts: {
            orderBy: [{ isResolved: "asc" }, { createdAt: "desc" }],
          },
        },
      }),
      prisma.project.findMany({
        orderBy: [{ createdAt: "desc" }],
        include: {
          projectGrants: {
            include: {
              grant: {
                select: {
                  id: true,
                  title: true,
                  grantingBody: true,
                  status: true,
                },
              },
            },
          },
          documents: {
            orderBy: { createdAt: "desc" },
            include: { document: true },
          },
          alerts: {
            orderBy: [{ isResolved: "asc" }, { createdAt: "desc" }],
          },
        },
      }),
      prisma.note.findMany({
        orderBy: [{ updatedAt: "desc" }],
      }),
    ]);

    const grants: GrantDTO[] = rawGrants.map((g) => {
      const totalAmount = Number(g.totalAmount);
      const allocations = g.projectGrants.map((pg) => ({
        id: pg.id,
        projectId: pg.projectId,
        projectName: pg.project.name,
        adminFileNumber: pg.project.adminFileNumber,
        allocatedAmount: Number(pg.allocatedAmount),
      }));
      const documents: DocumentDTO[] = g.documents.map((gd) => ({
        id: gd.document.id,
        originalName: gd.document.originalName,
        mimeType: gd.document.mimeType,
        sizeBytes: gd.document.sizeBytes,
        aiSummary: gd.document.aiSummary,
        createdAt: gd.document.createdAt.toISOString(),
      }));
      const alerts: AlertDTO[] = sortAlerts(
        g.alerts.map((a) => ({
          id: a.id,
          message: a.message,
          severity: a.severity as AlertSeverityType,
          isResolved: a.isResolved,
          grantId: a.grantId,
          projectId: a.projectId,
          createdAt: a.createdAt.toISOString(),
          updatedAt: a.updatedAt.toISOString(),
        }))
      );
      const allocatedTotal = roundCurrency(
        allocations.reduce((acc, item) => acc + item.allocatedAmount, 0)
      );
      const availableAmount = roundCurrency(Math.max(0, totalAmount - allocatedTotal));
      const allocatedPercentage =
        totalAmount > 0 ? roundCurrency(Math.min(100, (allocatedTotal / totalAmount) * 100)) : 0;

      return {
        id: g.id,
        title: g.title,
        grantingBody: g.grantingBody,
        totalAmount,
        allocatedTotal,
        availableAmount,
        allocatedPercentage,
        resolutionDate: g.resolutionDate.toISOString(),
        justificationDeadline: g.justificationDeadline.toISOString(),
        status: g.status as GrantStatusType,
        revenueBudgetApp: g.revenueBudgetApp,
        displayOrder: g.displayOrder,
        createdAt: g.createdAt.toISOString(),
        updatedAt: g.updatedAt.toISOString(),
        allocations,
        documents,
        alerts,
      };
    });

    const projects: ProjectDTO[] = rawProjects.map((p) => {
      const totalBudget = Number(p.totalBudget);
      const ownFundsAmount = Number(p.ownFundsAmount);
      const allocations = p.projectGrants.map((pg) => ({
        id: pg.id,
        grantId: pg.grantId,
        grantTitle: pg.grant.title,
        grantingBody: pg.grant.grantingBody,
        grantStatus: pg.grant.status as GrantStatusType,
        allocatedAmount: Number(pg.allocatedAmount),
      }));
      const documents: DocumentDTO[] = p.documents.map((pd) => ({
        id: pd.document.id,
        originalName: pd.document.originalName,
        mimeType: pd.document.mimeType,
        sizeBytes: pd.document.sizeBytes,
        aiSummary: pd.document.aiSummary,
        createdAt: pd.document.createdAt.toISOString(),
      }));
      const alerts: AlertDTO[] = sortAlerts(
        p.alerts.map((a) => ({
          id: a.id,
          message: a.message,
          severity: a.severity as AlertSeverityType,
          isResolved: a.isResolved,
          grantId: a.grantId,
          projectId: a.projectId,
          createdAt: a.createdAt.toISOString(),
          updatedAt: a.updatedAt.toISOString(),
        }))
      );
      const grantsAllocatedTotal = roundCurrency(
        allocations.reduce((acc, item) => acc + item.allocatedAmount, 0)
      );
      const coveredBudgetTotal = roundCurrency(grantsAllocatedTotal + ownFundsAmount);
      const isBudgetBalanced = Math.abs(totalBudget - coveredBudgetTotal) < 0.01;

      return {
        id: p.id,
        name: p.name,
        description: p.description,
        totalBudget,
        ownFundsAmount,
        grantsAllocatedTotal,
        coveredBudgetTotal,
        isBudgetBalanced,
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
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
        allocations,
        documents,
        alerts,
      };
    });

    const notes: NoteDTO[] = rawNotes.map((n) => ({
      id: n.id,
      content: n.content,
      grantId: n.grantId,
      projectId: n.projectId,
      updatedAt: n.updatedAt.toISOString(),
    }));

    return {
      grants,
      projects,
      notes,
      isFallbackMode: false,
    };
  } catch (error) {
    console.warn(
      "No se pudo conectar a PostgreSQL mediante DATABASE_URL. Cargando datos de demostración locales:",
      error instanceof Error ? error.message : error
    );
    return FALLBACK_INITIAL_DATA;
  }
}

export async function upsertGrantAction(
  input: UpsertGrantInput
): Promise<ActionResponse<{ id: string; alerts?: AlertDTO[] }>> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    const title = input.title?.trim();
    const grantingBody = input.grantingBody?.trim();
    const totalAmount = roundCurrency(Number(input.totalAmount));

    if (!title || !grantingBody) {
      return {
        success: false,
        error: "El título y la administración otorgante son obligatorios.",
      };
    }

    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      return {
        success: false,
        error: "El importe concedido debe ser un valor numérico mayor que 0 €.",
      };
    }

    const resolutionDate = new Date(input.resolutionDate);
    const justificationDeadline = new Date(input.justificationDeadline);

    if (
      Number.isNaN(resolutionDate.getTime()) ||
      Number.isNaN(justificationDeadline.getTime())
    ) {
      return {
        success: false,
        error: "Las fechas de resolución y límite de justificación deben ser válidas.",
      };
    }

    if (justificationDeadline < resolutionDate) {
      return {
        success: false,
        error:
          "La fecha límite de justificación no puede ser anterior a la fecha de resolución.",
      };
    }

    const rawRevenueApp = (input.revenueBudgetApp ?? "").trim();
    if (rawRevenueApp.length > 12) {
      return {
        success: false,
        error:
          "La Aplicación Presupuestaria de Ingresos no puede superar los 12 caracteres.",
      };
    }
    const revenueBudgetApp = rawRevenueApp || null;

    if (input.id) {
      // Validar que el nuevo importe total no sea inferior a lo ya comprometido en proyectos
      const existingAllocations = await prisma.projectGrant.aggregate({
        where: { grantId: input.id },
        _sum: { allocatedAmount: true },
      });

      const currentAllocated = roundCurrency(
        Number(existingAllocations._sum.allocatedAmount ?? 0)
      );

      if (totalAmount + 0.005 < currentAllocated) {
        return {
          success: false,
          error: `No se puede reducir el importe de la subvención a ${totalAmount.toLocaleString(
            "es-ES"
          )} € porque ya tiene ${currentAllocated.toLocaleString(
            "es-ES"
          )} € asignados a proyectos activos.`,
        };
      }

      const hasAlertsPayload = Array.isArray(input.alerts);
      const normalizedAlerts = normalizeAlertFormItems(input.alerts);

      const savedResult = await prisma.$transaction(async (tx) => {
        const updated = await tx.grant.update({
          where: { id: input.id! },
          data: {
            title,
            grantingBody,
            totalAmount,
            resolutionDate,
            justificationDeadline,
            status: input.status,
            revenueBudgetApp,
          },
        });

        let syncedAlerts: AlertDTO[] | undefined;
        if (hasAlertsPayload) {
          const keepIds = normalizedAlerts
            .map((a) => a.id)
            .filter((id): id is string => Boolean(id));

          await tx.alert.deleteMany({
            where: {
              grantId: updated.id,
              ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}),
            },
          });

          for (const item of normalizedAlerts) {
            if (item.id) {
              const existingAlert = await tx.alert.findFirst({
                where: { id: item.id, grantId: updated.id },
              });
              if (existingAlert) {
                await tx.alert.update({
                  where: { id: existingAlert.id },
                  data: {
                    message: item.message,
                    severity: item.severity,
                    isResolved: item.isResolved,
                  },
                });
                continue;
              }
            }
            await tx.alert.create({
              data: {
                message: item.message,
                severity: item.severity,
                isResolved: item.isResolved,
                grantId: updated.id,
                projectId: null,
              },
            });
          }

          const dbAlerts = await tx.alert.findMany({
            where: { grantId: updated.id },
            orderBy: [{ isResolved: "asc" }, { createdAt: "desc" }],
          });
          syncedAlerts = sortAlerts(
            dbAlerts.map((a) => ({
              id: a.id,
              message: a.message,
              severity: a.severity as AlertSeverityType,
              isResolved: a.isResolved,
              grantId: a.grantId,
              projectId: a.projectId,
              createdAt: a.createdAt.toISOString(),
              updatedAt: a.updatedAt.toISOString(),
            }))
          );
        }

        return { id: updated.id, alerts: syncedAlerts };
      });

      revalidatePath("/");
      return { success: true, data: savedResult };
    } else {
      const maxOrderRecord = await prisma.grant.aggregate({
        _max: { displayOrder: true },
      });
      const nextOrder = (maxOrderRecord._max.displayOrder ?? -1) + 1;
      const normalizedAlerts = normalizeAlertFormItems(input.alerts);

      const created = await prisma.grant.create({
        data: {
          title,
          grantingBody,
          totalAmount,
          resolutionDate,
          justificationDeadline,
          status: input.status,
          revenueBudgetApp,
          displayOrder: nextOrder,
          ...(normalizedAlerts.length > 0
            ? {
                alerts: {
                  create: normalizedAlerts.map((a) => ({
                    message: a.message,
                    severity: a.severity,
                    isResolved: a.isResolved,
                  })),
                },
              }
            : {}),
        },
        include: {
          alerts: {
            orderBy: [{ isResolved: "asc" }, { createdAt: "desc" }],
          },
        },
      });

      const createdAlerts: AlertDTO[] = sortAlerts(
        created.alerts.map((a) => ({
          id: a.id,
          message: a.message,
          severity: a.severity as AlertSeverityType,
          isResolved: a.isResolved,
          grantId: a.grantId,
          projectId: a.projectId,
          createdAt: a.createdAt.toISOString(),
          updatedAt: a.updatedAt.toISOString(),
        }))
      );

      revalidatePath("/");
      return { success: true, data: { id: created.id, alerts: createdAlerts } };
    }
  } catch (error) {
    console.error("Error en upsertGrantAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `Error al guardar la subvención en PostgreSQL: ${error.message}`
          : "Error inesperado al guardar la subvención.",
    };
  }
}

export async function deleteGrantAction(
  grantId: string,
  forceUnlink: boolean = false
): Promise<ActionResponse<{ linkedProjectsCount?: number }>> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    const linkedAllocations = await prisma.projectGrant.findMany({
      where: { grantId },
      include: {
        project: {
          select: { name: true, adminFileNumber: true },
        },
      },
    });

    if (linkedAllocations.length > 0 && !forceUnlink) {
      const projectNames = linkedAllocations
        .map((a) => `${a.project.name} (${a.project.adminFileNumber})`)
        .join(", ");
      return {
        success: false,
        error: `La subvención tiene ${linkedAllocations.length} proyecto(s) vinculado(s): ${projectNames}. Confirme explícitamente si desea desvincularla y eliminarla.`,
        data: { linkedProjectsCount: linkedAllocations.length },
      };
    }

    await prisma.grant.delete({
      where: { id: grantId },
    });
    await cleanupOrphanedDocuments();

    revalidatePath("/");
    return { success: true };
  } catch (error) {
    console.error("Error en deleteGrantAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `Error al eliminar la subvención: ${error.message}`
          : "No se pudo eliminar la subvención.",
    };
  }
}

export async function reorderGrantsAction(
  orderedGrantIds: string[]
): Promise<ActionResponse> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    await prisma.$transaction(
      orderedGrantIds.map((id, index) =>
        prisma.grant.update({
          where: { id },
          data: { displayOrder: index },
        })
      )
    );

    revalidatePath("/");
    return { success: true };
  } catch (error) {
    console.error("Error en reorderGrantsAction:", error);
    return {
      success: false,
      error: "No se pudo persistir el nuevo orden de las subvenciones en la base de datos.",
    };
  }
}

export async function upsertProjectAction(
  input: UpsertProjectInput
): Promise<ActionResponse<{ id: string; alerts?: AlertDTO[] }>> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    const name = input.name?.trim();
    const description = input.description?.trim() || null;
    const adminFileNumber = input.adminFileNumber?.trim();
    const budgetModFileNumber = input.budgetModFileNumber?.trim();
    const totalBudget = roundCurrency(Number(input.totalBudget));
    const ownFundsAmount = roundCurrency(Number(input.ownFundsAmount ?? 0));

    if (!name) {
      return { success: false, error: "El nombre del proyecto es obligatorio." };
    }

    if (!adminFileNumber) {
      return {
        success: false,
        error: "El Nº de Expediente Administrativo es obligatorio.",
      };
    }

    if (!budgetModFileNumber) {
      return {
        success: false,
        error: "El Nº de Expediente de Modificación Presupuestaria es obligatorio.",
      };
    }

    if (!Number.isFinite(totalBudget) || totalBudget <= 0) {
      return {
        success: false,
        error: "El presupuesto total del proyecto debe ser mayor que 0 €.",
      };
    }

    if (!Number.isFinite(ownFundsAmount) || ownFundsAmount < 0) {
      return {
        success: false,
        error: "El importe de fondos propios no puede ser negativo.",
      };
    }

    // Consolidar asignaciones por grantId y filtrar importes <= 0
    const normalizedAllocationsMap = new Map<string, number>();
    for (const item of input.allocations ?? []) {
      const amount = roundCurrency(Number(item.allocatedAmount));
      if (!item.grantId || amount <= 0) continue;
      normalizedAllocationsMap.set(
        item.grantId,
        roundCurrency((normalizedAllocationsMap.get(item.grantId) ?? 0) + amount)
      );
    }

    const allocations = Array.from(normalizedAllocationsMap.entries()).map(
      ([grantId, allocatedAmount]) => ({
        grantId,
        allocatedAmount,
      })
    );

    const grantsAllocatedSum = roundCurrency(
      allocations.reduce((acc, a) => acc + a.allocatedAmount, 0)
    );
    const totalFinancing = roundCurrency(grantsAllocatedSum + ownFundsAmount);

    // Regla de Negocio 1: Cuadre presupuestario del proyecto (Subvenciones + Fondos Propios === Presupuesto Total)
    if (Math.abs(totalBudget - totalFinancing) >= 0.01) {
      const diff = roundCurrency(totalBudget - totalFinancing);
      return {
        success: false,
        error: `Descuadre presupuestario: La suma de subvenciones (${grantsAllocatedSum.toLocaleString(
          "es-ES"
        )} €) + Fondos Propios (${ownFundsAmount.toLocaleString(
          "es-ES"
        )} €) es ${totalFinancing.toLocaleString(
          "es-ES"
        )} €, pero el Presupuesto Total es ${totalBudget.toLocaleString(
          "es-ES"
        )} € (diferencia de ${diff.toLocaleString("es-ES")} €).`,
      };
    }

    // Regla de Negocio 2: Control de saldo disponible en cada Subvención asignada
    if (allocations.length > 0) {
      const grantIds = allocations.map((a) => a.grantId);
      const grantsInDb = await prisma.grant.findMany({
        where: { id: { in: grantIds } },
        include: {
          projectGrants: {
            where: input.id ? { projectId: { not: input.id } } : undefined,
          },
        },
      });

      const grantsMap = new Map(grantsInDb.map((g) => [g.id, g]));

      for (const allocation of allocations) {
        const grantRecord = grantsMap.get(allocation.grantId);
        if (!grantRecord) {
          return {
            success: false,
            error: "Una de las subvenciones seleccionadas no existe en la base de datos.",
          };
        }

        const grantTotal = roundCurrency(Number(grantRecord.totalAmount));
        const usedByOtherProjects = roundCurrency(
          grantRecord.projectGrants.reduce(
            (acc, pg) => acc + Number(pg.allocatedAmount),
            0
          )
        );
        const availableForThisProject = roundCurrency(grantTotal - usedByOtherProjects);

        if (allocation.allocatedAmount - availableForThisProject >= 0.01) {
          return {
            success: false,
            error: `Saldo insuficiente en la subvención "${grantRecord.title}": intenta asignar ${allocation.allocatedAmount.toLocaleString(
              "es-ES"
            )} €, pero el saldo disponible es de ${availableForThisProject.toLocaleString(
              "es-ES"
            )} € (de un total de ${grantTotal.toLocaleString("es-ES")} €).`,
          };
        }
      }
    }

    const rawExpenseApp = (input.expenseBudgetApp ?? "").trim();
    if (rawExpenseApp.length > 12) {
      return {
        success: false,
        error:
          "La Aplicación Presupuestaria de Gastos no puede superar los 12 caracteres.",
      };
    }
    const expenseBudgetApp = rawExpenseApp || null;

    const contractAwarded = Boolean(input.contractAwarded);
    const contractorName = contractAwarded
      ? input.contractorName?.trim() || null
      : null;
    const contractorCif = contractAwarded
      ? input.contractorCif?.trim() || null
      : null;
    const awardAmount =
      contractAwarded && input.awardAmount !== null && input.awardAmount !== undefined && Number(input.awardAmount) > 0
        ? roundCurrency(Number(input.awardAmount))
        : null;
    const awardDate =
      contractAwarded && input.awardDate
        ? (() => {
            const d = new Date(input.awardDate);
            return Number.isNaN(d.getTime()) ? null : d;
          })()
        : null;
    const awardResolutionNumber = contractAwarded
      ? input.awardResolutionNumber?.trim() || null
      : null;

    const hasAlertsPayload = Array.isArray(input.alerts);
    const normalizedAlerts = normalizeAlertFormItems(input.alerts);

    const savedProject = await prisma.$transaction(async (tx) => {
      if (input.id) {
        await tx.projectGrant.deleteMany({
          where: { projectId: input.id },
        });

        const updated = await tx.project.update({
          where: { id: input.id },
          data: {
            name,
            description,
            totalBudget,
            ownFundsAmount,
            adminFileNumber,
            budgetModFileNumber,
            expenseBudgetApp,
            status: input.status,
            contractAwarded,
            contractorName,
            contractorCif,
            awardAmount,
            awardDate,
            awardResolutionNumber,
            projectGrants: {
              create: allocations.map((a) => ({
                grantId: a.grantId,
                allocatedAmount: a.allocatedAmount,
              })),
            },
          },
        });

        let syncedAlerts: AlertDTO[] | undefined;
        if (hasAlertsPayload) {
          const keepIds = normalizedAlerts
            .map((a) => a.id)
            .filter((id): id is string => Boolean(id));

          await tx.alert.deleteMany({
            where: {
              projectId: updated.id,
              ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}),
            },
          });

          for (const item of normalizedAlerts) {
            if (item.id) {
              const existingAlert = await tx.alert.findFirst({
                where: { id: item.id, projectId: updated.id },
              });
              if (existingAlert) {
                await tx.alert.update({
                  where: { id: existingAlert.id },
                  data: {
                    message: item.message,
                    severity: item.severity,
                    isResolved: item.isResolved,
                  },
                });
                continue;
              }
            }
            await tx.alert.create({
              data: {
                message: item.message,
                severity: item.severity,
                isResolved: item.isResolved,
                grantId: null,
                projectId: updated.id,
              },
            });
          }

          const dbAlerts = await tx.alert.findMany({
            where: { projectId: updated.id },
            orderBy: [{ isResolved: "asc" }, { createdAt: "desc" }],
          });
          syncedAlerts = sortAlerts(
            dbAlerts.map((a) => ({
              id: a.id,
              message: a.message,
              severity: a.severity as AlertSeverityType,
              isResolved: a.isResolved,
              grantId: a.grantId,
              projectId: a.projectId,
              createdAt: a.createdAt.toISOString(),
              updatedAt: a.updatedAt.toISOString(),
            }))
          );
        }

        return { id: updated.id, alerts: syncedAlerts };
      } else {
        const created = await tx.project.create({
          data: {
            name,
            description,
            totalBudget,
            ownFundsAmount,
            adminFileNumber,
            budgetModFileNumber,
            expenseBudgetApp,
            status: input.status,
            contractAwarded,
            contractorName,
            contractorCif,
            awardAmount,
            awardDate,
            awardResolutionNumber,
            projectGrants: {
              create: allocations.map((a) => ({
                grantId: a.grantId,
                allocatedAmount: a.allocatedAmount,
              })),
            },
            ...(normalizedAlerts.length > 0
              ? {
                  alerts: {
                    create: normalizedAlerts.map((a) => ({
                      message: a.message,
                      severity: a.severity,
                      isResolved: a.isResolved,
                    })),
                  },
                }
              : {}),
          },
          include: {
            alerts: {
              orderBy: [{ isResolved: "asc" }, { createdAt: "desc" }],
            },
          },
        });

        const createdAlerts: AlertDTO[] = sortAlerts(
          created.alerts.map((a) => ({
            id: a.id,
            message: a.message,
            severity: a.severity as AlertSeverityType,
            isResolved: a.isResolved,
            grantId: a.grantId,
            projectId: a.projectId,
            createdAt: a.createdAt.toISOString(),
            updatedAt: a.updatedAt.toISOString(),
          }))
        );

        return { id: created.id, alerts: createdAlerts };
      }
    });

    revalidatePath("/");
    return { success: true, data: savedProject };
  } catch (error) {
    console.error("Error en upsertProjectAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `Error al guardar el proyecto: ${error.message}`
          : "Error inesperado al guardar el proyecto.",
    };
  }
}

export async function deleteProjectAction(projectId: string): Promise<ActionResponse> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    await prisma.project.delete({
      where: { id: projectId },
    });
    await cleanupOrphanedDocuments();

    revalidatePath("/");
    return { success: true };
  } catch (error) {
    console.error("Error en deleteProjectAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `Error al eliminar el proyecto: ${error.message}`
          : "No se pudo eliminar el proyecto.",
    };
  }
}

export async function saveNoteAction(input: {
  content: string;
  grantId: string | null;
  projectId: string | null;
}): Promise<ActionResponse<NoteDTO>> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    const grantId = input.grantId || null;
    const projectId = input.projectId || null;

    const existing = await prisma.note.findFirst({
      where: {
        grantId: grantId === null ? null : grantId,
        projectId: projectId === null ? null : projectId,
      },
      orderBy: { updatedAt: "desc" },
    });

    const saved = existing
      ? await prisma.note.update({
          where: { id: existing.id },
          data: { content: input.content },
        })
      : await prisma.note.create({
          data: {
            content: input.content,
            grantId,
            projectId,
          },
        });

    revalidatePath("/");
    return {
      success: true,
      data: {
        id: saved.id,
        content: saved.content,
        grantId: saved.grantId,
        projectId: saved.projectId,
        updatedAt: saved.updatedAt.toISOString(),
      },
    };
  } catch (error) {
    console.error("Error en saveNoteAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `No se pudo sincronizar la nota en PostgreSQL: ${error.message}`
          : "Error al guardar la nota.",
    };
  }
}

export async function upsertAlertAction(
  input: UpsertAlertInput
): Promise<ActionResponse<AlertDTO>> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    const message = (input.message ?? "").trim();
    const severity = normalizeAlertSeverity(input.severity);
    const grantId = input.grantId || null;
    const projectId = input.projectId || null;

    if (!message) {
      return {
        success: false,
        error: "El mensaje de alerta no puede estar vacío.",
      };
    }

    if ((!grantId && !projectId) || (grantId && projectId)) {
      return {
        success: false,
        error: "La alerta debe asociarse exactamente a una subvención o a un proyecto.",
      };
    }

    const saved = input.id
      ? await prisma.alert.update({
          where: { id: input.id },
          data: {
            message,
            severity,
          },
        })
      : await prisma.alert.create({
          data: {
            message,
            severity,
            grantId,
            projectId,
          },
        });

    revalidatePath("/");
    return {
      success: true,
      data: {
        id: saved.id,
        message: saved.message,
        severity: saved.severity as AlertSeverityType,
        isResolved: saved.isResolved,
        grantId: saved.grantId,
        projectId: saved.projectId,
        createdAt: saved.createdAt.toISOString(),
        updatedAt: saved.updatedAt.toISOString(),
      },
    };
  } catch (error) {
    console.error("Error en upsertAlertAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `No se pudo guardar la alerta en PostgreSQL: ${error.message}`
          : "Error al guardar la alerta.",
    };
  }
}

export async function toggleAlertResolvedAction(
  alertId: string,
  isResolved: boolean
): Promise<ActionResponse<AlertDTO>> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    const saved = await prisma.alert.update({
      where: { id: alertId },
      data: { isResolved },
    });

    revalidatePath("/");
    return {
      success: true,
      data: {
        id: saved.id,
        message: saved.message,
        severity: saved.severity as AlertSeverityType,
        isResolved: saved.isResolved,
        grantId: saved.grantId,
        projectId: saved.projectId,
        createdAt: saved.createdAt.toISOString(),
        updatedAt: saved.updatedAt.toISOString(),
      },
    };
  } catch (error) {
    console.error("Error en toggleAlertResolvedAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `No se pudo actualizar el estado de la alerta: ${error.message}`
          : "Error al actualizar la alerta.",
    };
  }
}

export async function deleteAlertAction(
  alertId: string
): Promise<ActionResponse> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    await prisma.alert.delete({
      where: { id: alertId },
    });

    revalidatePath("/");
    return { success: true };
  } catch (error) {
    console.error("Error en deleteAlertAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `No se pudo eliminar la alerta: ${error.message}`
          : "Error al eliminar la alerta.",
    };
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth";
import { sortAlerts } from "@/lib/alerts";
import {
  buildReportFileSlug,
  generateGrantSummaryReportPdf,
  GrantReportData,
} from "@/lib/reports-pdf";
import {
  AlertDTO,
  AlertSeverityType,
  DocumentDTO,
  GrantStatusType,
  ProjectStatusType,
} from "@/types/domain";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;

    const grant = await prisma.grant.findUnique({
      where: { id },
      include: {
        projectGrants: {
          include: {
            project: {
              include: {
                projectGrants: {
                  select: { allocatedAmount: true },
                },
                alerts: {
                  where: { isResolved: false },
                  orderBy: { createdAt: "desc" },
                },
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
        alerts: {
          where: { isResolved: false },
          orderBy: { createdAt: "desc" },
        },
        notes: {
          where: { projectId: null },
          orderBy: { updatedAt: "desc" },
          take: 1,
        },
        documents: {
          orderBy: { createdAt: "desc" },
          include: { document: true },
        },
      },
    });

    if (!grant) {
      return NextResponse.json(
        { error: "Subvención no encontrada." },
        { status: 404 }
      );
    }

    const totalAmount = Number(grant.totalAmount);

    const projects = grant.projectGrants.map((pg) => {
      const p = pg.project;
      const totalBudget = Number(p.totalBudget);
      const ownFundsAmount = Number(p.ownFundsAmount);
      const totalGrantsAllocated = roundCurrency(
        p.projectGrants.reduce(
          (acc, item) => acc + Number(item.allocatedAmount),
          0
        )
      );
      const covered = roundCurrency(totalGrantsAllocated + ownFundsAmount);
      const activeAlerts: AlertDTO[] = sortAlerts(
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

      return {
        id: p.id,
        name: p.name,
        description: p.description,
        adminFileNumber: p.adminFileNumber,
        budgetModFileNumber: p.budgetModFileNumber,
        expenseBudgetApp: p.expenseBudgetApp,
        status: p.status as ProjectStatusType,
        totalBudget,
        ownFundsAmount,
        allocatedFromThisGrant: Number(pg.allocatedAmount),
        totalGrantsAllocated,
        isBudgetBalanced: Math.abs(totalBudget - covered) < 0.01,
        contractAwarded: p.contractAwarded,
        contractorName: p.contractorName,
        contractorCif: p.contractorCif,
        awardAmount: p.awardAmount !== null ? Number(p.awardAmount) : null,
        awardDate: p.awardDate ? p.awardDate.toISOString() : null,
        awardResolutionNumber: p.awardResolutionNumber,
        activeAlerts,
      };
    });

    const allocatedTotal = roundCurrency(
      projects.reduce((acc, p) => acc + p.allocatedFromThisGrant, 0)
    );
    const availableAmount = roundCurrency(Math.max(0, totalAmount - allocatedTotal));
    const allocatedPercentage =
      totalAmount > 0
        ? roundCurrency(Math.min(100, (allocatedTotal / totalAmount) * 100))
        : 0;

    const activeAlerts: AlertDTO[] = sortAlerts(
      grant.alerts.map((a) => ({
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

    const documents: DocumentDTO[] = grant.documents.map((gd) => ({
      id: gd.document.id,
      originalName: gd.document.originalName,
      mimeType: gd.document.mimeType,
      sizeBytes: gd.document.sizeBytes,
      aiSummary: gd.document.aiSummary,
      createdAt: gd.document.createdAt.toISOString(),
    }));

    const reportData: GrantReportData = {
      id: grant.id,
      title: grant.title,
      grantingBody: grant.grantingBody,
      totalAmount,
      allocatedTotal,
      availableAmount,
      allocatedPercentage,
      resolutionDate: grant.resolutionDate.toISOString(),
      justificationDeadline: grant.justificationDeadline.toISOString(),
      status: grant.status as GrantStatusType,
      revenueBudgetApp: grant.revenueBudgetApp,
      projects,
      activeAlerts,
      noteContent: grant.notes[0]?.content ?? null,
      documents,
    };

    const pdfBuffer = await generateGrantSummaryReportPdf(reportData);
    const slug = buildReportFileSlug(grant.title, "Subvencion");
    const fileName = `Informe_Subvencion_${slug}.pdf`;
    const isDownload = request.nextUrl.searchParams.get("download") === "1";
    const disposition = isDownload ? "attachment" : "inline";

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdfBuffer.length),
        "Content-Disposition": `${disposition}; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(
          fileName
        )}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[api/reports/grant/[id] GET] Error:", error);
    return NextResponse.json(
      { error: "No se pudo generar el informe PDF de la subvención." },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth";
import { sortAlerts } from "@/lib/alerts";
import {
  buildReportFileSlug,
  generateProjectReportPdf,
  ProjectReportData,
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

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        projectGrants: {
          include: {
            grant: {
              select: {
                id: true,
                title: true,
                grantingBody: true,
                status: true,
                revenueBudgetApp: true,
                justificationDeadline: true,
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
          where: { grantId: null },
          orderBy: { updatedAt: "desc" },
          take: 1,
        },
        documents: {
          orderBy: { createdAt: "desc" },
          include: { document: true },
        },
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: "Proyecto no encontrado." },
        { status: 404 }
      );
    }

    const totalBudget = Number(project.totalBudget);
    const ownFundsAmount = Number(project.ownFundsAmount);

    const grants = project.projectGrants.map((pg) => ({
      grantId: pg.grant.id,
      grantTitle: pg.grant.title,
      grantingBody: pg.grant.grantingBody,
      grantStatus: pg.grant.status as GrantStatusType,
      revenueBudgetApp: pg.grant.revenueBudgetApp,
      justificationDeadline: pg.grant.justificationDeadline.toISOString(),
      allocatedAmount: Number(pg.allocatedAmount),
    }));

    const grantsAllocatedTotal = roundCurrency(
      grants.reduce((acc, g) => acc + g.allocatedAmount, 0)
    );
    const coveredBudgetTotal = roundCurrency(
      grantsAllocatedTotal + ownFundsAmount
    );
    const isBudgetBalanced = Math.abs(totalBudget - coveredBudgetTotal) < 0.01;

    const activeAlerts: AlertDTO[] = sortAlerts(
      project.alerts.map((a) => ({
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

    const documents: DocumentDTO[] = project.documents.map((pd) => ({
      id: pd.document.id,
      originalName: pd.document.originalName,
      mimeType: pd.document.mimeType,
      sizeBytes: pd.document.sizeBytes,
      aiSummary: pd.document.aiSummary,
      createdAt: pd.document.createdAt.toISOString(),
    }));

    const reportData: ProjectReportData = {
      id: project.id,
      name: project.name,
      description: project.description,
      adminFileNumber: project.adminFileNumber,
      budgetModFileNumber: project.budgetModFileNumber,
      expenseBudgetApp: project.expenseBudgetApp,
      status: project.status as ProjectStatusType,
      totalBudget,
      ownFundsAmount,
      grantsAllocatedTotal,
      coveredBudgetTotal,
      isBudgetBalanced,
      contractAwarded: project.contractAwarded,
      contractorName: project.contractorName,
      contractorCif: project.contractorCif,
      awardAmount:
        project.awardAmount !== null ? Number(project.awardAmount) : null,
      awardDate: project.awardDate ? project.awardDate.toISOString() : null,
      awardResolutionNumber: project.awardResolutionNumber,
      grants,
      activeAlerts,
      noteContent: project.notes[0]?.content ?? null,
      documents,
    };

    const pdfBuffer = await generateProjectReportPdf(reportData);
    const slug = buildReportFileSlug(
      `${project.adminFileNumber}_${project.name}`,
      "Proyecto"
    );
    const fileName = `Informe_Proyecto_${slug}.pdf`;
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
    console.error("[api/reports/project/[id] GET] Error:", error);
    return NextResponse.json(
      { error: "No se pudo generar el informe PDF del proyecto." },
      { status: 500 }
    );
  }
}

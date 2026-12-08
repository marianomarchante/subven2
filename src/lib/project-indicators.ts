import { ProjectDTO } from "@/types/domain";
import { formatCurrency } from "@/lib/utils";

const GENERATED_BUDGET_MOD_PREFIXES = [
  "01_Providencia_Memoria_Alcaldia_",
  "02_Informe_Secretaria_",
  "03_Informe_Intervencion_",
  "04_Resolucion_Alcaldia_Decreto_",
];

export function hasGeneratedBudgetModExpediente(project: ProjectDTO): boolean {
  const hasGeneratedDoc = (project.documents ?? []).some(
    (doc) =>
      GENERATED_BUDGET_MOD_PREFIXES.some((prefix) =>
        doc.originalName.startsWith(prefix)
      ) ||
      (doc.aiSummary ?? "").toLowerCase().includes("generación de crédito")
  );

  const fileNum = (project.budgetModFileNumber ?? "").trim().toUpperCase();
  const hasRealFileNumber =
    fileNum.length > 0 &&
    fileNum !== "PENDIENTE" &&
    fileNum !== "SIN ASIGNAR" &&
    fileNum !== "-";

  return hasGeneratedDoc || hasRealFileNumber;
}

export function getAwardIndicatorTooltip(project: ProjectDTO): string {
  const parts: string[] = ["Contrato adjudicado"];
  if (project.contractorName) {
    parts.push(
      project.contractorCif
        ? `${project.contractorName} (${project.contractorCif})`
        : project.contractorName
    );
  }
  if (project.awardAmount !== null) {
    parts.push(formatCurrency(project.awardAmount));
  }
  if (project.awardResolutionNumber) {
    parts.push(project.awardResolutionNumber);
  }
  return parts.join(" · ");
}

export function getBudgetModIndicatorTooltip(project: ProjectDTO): string {
  const fileNum = (project.budgetModFileNumber ?? "").trim();
  const isReal =
    fileNum.length > 0 &&
    fileNum.toUpperCase() !== "PENDIENTE" &&
    fileNum.toUpperCase() !== "SIN ASIGNAR" &&
    fileNum !== "-";

  return isReal
    ? `Expediente de generación de crédito generado (Exp. ${fileNum})`
    : "Expediente de generación de crédito generado";
}

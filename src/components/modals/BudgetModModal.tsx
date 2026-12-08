"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Landmark,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { DashboardInitialData, GrantDTO, ProjectDTO } from "@/types/domain";
import { formatCurrency } from "@/lib/utils";
import { DEFAULT_ORGANIZATION_NAME } from "@/lib/org-config";

interface BudgetModModalProps {
  open: boolean;
  onClose: () => void;
  grants: GrantDTO[];
  projects: ProjectDTO[];
  initialGrantId?: string | null;
  onGenerated: (freshData: DashboardInitialData, grantId: string) => void;
}

interface EditableExpenseRow {
  projectId: string | null;
  description: string;
  applicationCode: string;
  amount: number;
}

interface GeneratedDocItem {
  key: string;
  stepNumber: number;
  title: string;
  fileName: string;
  sizeBytes: number;
  documentId: string | null;
  viewUrl: string | null;
  downloadUrl: string | null;
  base64?: string;
}

const ENTITY_SETTINGS_KEY = "sigesub-budget-mod-entity-settings";

function getTodayIso(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function triggerBase64Download(base64: string, fileName: string): void {
  const bin = atob(base64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const blob = new Blob([arr], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function openBase64InNewTab(base64: string): void {
  const bin = atob(base64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const blob = new Blob([arr], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
}

export function BudgetModModal({
  open,
  onClose,
  grants,
  projects,
  initialGrantId,
  onGenerated,
}: BudgetModModalProps) {
  const [selectedGrantId, setSelectedGrantId] = React.useState<string>("");

  // Datos institucionales (persistidos en localStorage)
  const [entityName, setEntityName] = React.useState(DEFAULT_ORGANIZATION_NAME);
  const [entityAddressLine, setEntityAddressLine] = React.useState(
    "Calle de la Paz, 1 · 13210 Villarta de San Juan (Ciudad Real) · CIF: P1309700A"
  );
  const [municipality, setMunicipality] = React.useState("Villarta de San Juan");
  const [sedeUrl, setSedeUrl] = React.useState("");
  const [mayorTitle, setMayorTitle] = React.useState<"el Alcalde" | "la Alcaldesa">(
    "el Alcalde"
  );

  // Datos del expediente de modificación
  const [expedienteNumber, setExpedienteNumber] = React.useState("");
  const [decreeNumber, setDecreeNumber] = React.useState("");
  const [providenciaDate, setProvidenciaDate] = React.useState(getTodayIso);
  const [secretariaDate, setSecretariaDate] = React.useState(getTodayIso);
  const [intervencionDate, setIntervencionDate] = React.useState(getTodayIso);
  const [resolucionDate, setResolucionDate] = React.useState(getTodayIso);

  // Datos de Ingreso (subvención) y Gastos (proyectos)
  const [revenueConceptCode, setRevenueConceptCode] = React.useState("");
  const [revenueAmount, setRevenueAmount] = React.useState<number>(0);
  const [grantTitle, setGrantTitle] = React.useState("");
  const [grantingBody, setGrantingBody] = React.useState("");
  const [grantResolutionDate, setGrantResolutionDate] = React.useState("");
  const [financingType, setFinancingType] = React.useState(
    "Subvenciones de entidades públicas:"
  );
  const [financingOrigin, setFinancingOrigin] = React.useState("");
  const [justification, setJustification] = React.useState(
    "Ejecución de proyectos de competencia municipal financiados mediante la subvención concedida."
  );
  const [interventionConclusion, setInterventionConclusion] =
    React.useState("favorablemente");
  const [expenses, setExpenses] = React.useState<EditableExpenseRow[]>([]);

  // Opciones de persistencia
  const [syncBackToRecords, setSyncBackToRecords] = React.useState(true);
  const [attachToExpediente, setAttachToExpediente] = React.useState(true);

  const [isGenerating, setIsGenerating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [generatedDocs, setGeneratedDocs] = React.useState<GeneratedDocItem[] | null>(
    null
  );
  const [replacedCount, setReplacedCount] = React.useState(0);

  // Cargar ajustes institucionales guardados en localStorage
  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(ENTITY_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          entityName: string;
          entityAddressLine: string;
          municipality: string;
          sedeUrl: string;
          mayorTitle: "el Alcalde" | "la Alcaldesa";
        }>;
        if (parsed.entityName) setEntityName(parsed.entityName);
        if (parsed.entityAddressLine) setEntityAddressLine(parsed.entityAddressLine);
        if (parsed.municipality) setMunicipality(parsed.municipality);
        if (typeof parsed.sedeUrl === "string") setSedeUrl(parsed.sedeUrl);
        if (parsed.mayorTitle === "la Alcaldesa" || parsed.mayorTitle === "el Alcalde") {
          setMayorTitle(parsed.mayorTitle);
        }
      }
    } catch {
      // Ignorar
    }
  }, []);

  const populateFromGrant = React.useCallback(
    (grantId: string) => {
      const grant = grants.find((g) => g.id === grantId);
      const today = getTodayIso();
      setProvidenciaDate(today);
      setSecretariaDate(today);
      setIntervencionDate(today);
      setResolucionDate(today);
      setDecreeNumber("");
      setError(null);
      setGeneratedDocs(null);

      if (!grant) {
        setRevenueConceptCode("");
        setRevenueAmount(0);
        setGrantTitle("");
        setGrantingBody("");
        setGrantResolutionDate("");
        setFinancingOrigin("");
        setExpedienteNumber("");
        setExpenses([]);
        return;
      }

      setRevenueConceptCode(grant.revenueBudgetApp ?? "");
      setRevenueAmount(Math.round((Number(grant.totalAmount) + Number.EPSILON) * 100) / 100);
      setGrantTitle(grant.title);
      setGrantingBody(grant.grantingBody ?? "");
      setGrantResolutionDate(
        grant.resolutionDate ? grant.resolutionDate.slice(0, 10) : ""
      );
      setFinancingType("Subvenciones de entidades públicas:");
      setFinancingOrigin(`${grant.grantingBody} — ${grant.title}`);
      setJustification(
        "Ejecución de proyectos de competencia municipal financiados mediante la subvención concedida."
      );
      setInterventionConclusion("favorablemente");

      const linkedProjects = projects.filter((p) =>
        p.allocations.some((a) => a.grantId === grant.id)
      );

      // Si algún proyecto vinculado ya tiene un Nº de Exp. Mod. Presupuestaria real, precargarlo
      const existingModExp = linkedProjects
        .map((p) => p.budgetModFileNumber?.trim())
        .find((val) => val && val.toUpperCase() !== "PENDIENTE");
      setExpedienteNumber(existingModExp || "");

      if (linkedProjects.length > 0) {
        const rows: EditableExpenseRow[] = linkedProjects.map((p) => {
          const alloc = p.allocations.find((a) => a.grantId === grant.id);
          return {
            projectId: p.id,
            description: p.name,
            applicationCode: p.expenseBudgetApp ?? "",
            amount: alloc ? alloc.allocatedAmount : p.totalBudget,
          };
        });
        setExpenses(rows);
      } else {
        setExpenses([
          {
            projectId: null,
            description: grant.title,
            applicationCode: "",
            amount: grant.totalAmount,
          },
        ]);
      }
    },
    [grants, projects]
  );

  const wasOpenRef = React.useRef(false);

  React.useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      setError(null);
      setGeneratedDocs(null);
      setReplacedCount(0);
      return;
    }
    // Solo inicializar al abrir el modal (evita borrar la pantalla de resultados cuando
    // onGenerated refresca `grants` y `projects` en el padre tras generar los 4 PDFs).
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const targetId =
      (initialGrantId && grants.some((g) => g.id === initialGrantId)
        ? initialGrantId
        : grants[0]?.id) || "";
    setSelectedGrantId(targetId);
    if (targetId) {
      populateFromGrant(targetId);
    }
  }, [open, initialGrantId, grants, populateFromGrant]);

  const totalRevenue = React.useMemo(
    () => Math.round(((Number(revenueAmount) || 0) + Number.EPSILON) * 100) / 100,
    [revenueAmount]
  );

  const totalExpenses = React.useMemo(
    () =>
      Math.round(
        expenses.reduce((acc, r) => acc + (Number(r.amount) || 0), 0) * 100
      ) / 100,
    [expenses]
  );

  const balanceDiff = React.useMemo(
    () => Math.round((totalRevenue - totalExpenses) * 100) / 100,
    [totalRevenue, totalExpenses]
  );

  const isBalanced =
    totalRevenue > 0 && totalExpenses > 0 && Math.abs(balanceDiff) < 0.005;

  // Detección de datos faltantes obligatorios y cuadre Ingresos = Gastos antes de generar
  const missingFields = React.useMemo(() => {
    const list: string[] = [];
    if (!selectedGrantId) list.push("Subvención de origen");
    if (!expedienteNumber.trim()) {
      list.push("N.º de Expediente de Modificación Presupuestaria");
    }
    if (!revenueConceptCode.trim()) {
      list.push("Aplicación Presupuestaria de Ingresos (subvención)");
    }
    if (totalRevenue <= 0) {
      list.push("Importe total de Ingresos mayor que 0 €");
    }
    if (expenses.length === 0 || totalExpenses <= 0) {
      list.push("Al menos una aplicación de Gasto con importe mayor que 0 €");
    }
    if (totalRevenue > 0 && totalExpenses > 0 && Math.abs(balanceDiff) >= 0.005) {
      list.push(
        `El total de Ingresos (${formatCurrency(totalRevenue)}) no coincide con el total de Gastos (${formatCurrency(totalExpenses)}). Diferencia: ${formatCurrency(Math.abs(balanceDiff))}`
      );
    }
    expenses.forEach((row, idx) => {
      if (!row.description.trim()) {
        list.push(`Descripción del gasto #${idx + 1}`);
      }
      if (!row.applicationCode.trim()) {
        list.push(
          `Aplicación Presupuestaria de Gastos en "${row.description || `Gasto #${idx + 1}`}"`
        );
      }
      if ((Number(row.amount) || 0) <= 0) {
        list.push(`Importe en "${row.description || `Gasto #${idx + 1}`}"`);
      }
    });
    if (!providenciaDate || !secretariaDate || !intervencionDate || !resolucionDate) {
      list.push("Fechas de los documentos");
    }
    return list;
  }, [
    selectedGrantId,
    expedienteNumber,
    revenueConceptCode,
    totalRevenue,
    expenses,
    totalExpenses,
    balanceDiff,
    providenciaDate,
    secretariaDate,
    intervencionDate,
    resolucionDate,
  ]);

  const updateExpenseRow = (
    idx: number,
    patch: Partial<EditableExpenseRow>
  ) => {
    setExpenses((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, ...patch } : r))
    );
  };

  const handleGenerate = async () => {
    setError(null);
    if (missingFields.length > 0) {
      setError(
        `Complete los datos pendientes antes de generar el expediente: ${missingFields[0]}.`
      );
      return;
    }

    // Guardar ajustes institucionales en localStorage para próximas generaciones
    try {
      window.localStorage.setItem(
        ENTITY_SETTINGS_KEY,
        JSON.stringify({
          entityName: entityName.trim(),
          entityAddressLine: entityAddressLine.trim(),
          municipality: municipality.trim(),
          sedeUrl: sedeUrl.trim(),
          mayorTitle,
        })
      );
    } catch {
      // Ignorar
    }

    setIsGenerating(true);
    try {
      const res = await fetch("/api/budget-modification/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grantId: selectedGrantId,
          entityName: entityName.trim(),
          entityAddressLine: entityAddressLine.trim(),
          municipality: municipality.trim(),
          sedeUrl: sedeUrl.trim(),
          expedienteNumber: expedienteNumber.trim(),
          decreeNumber: decreeNumber.trim(),
          mayorTitle,
          providenciaDate,
          secretariaDate,
          intervencionDate,
          resolucionDate,
          grantTitle: grantTitle.trim(),
          grantingBody: grantingBody.trim(),
          grantResolutionDate: grantResolutionDate.trim(),
          revenueConceptCode: revenueConceptCode.trim().slice(0, 12),
          revenueAmount: totalRevenue,
          financingType: financingType.trim(),
          financingOrigin: financingOrigin.trim(),
          justification: justification.trim(),
          interventionConclusion: interventionConclusion.trim(),
          expenses: expenses.map((e) => ({
            ...e,
            applicationCode: e.applicationCode.trim().slice(0, 12),
          })),
          syncBackToRecords,
          attachToExpediente,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || "No se pudo generar el expediente de modificación presupuestaria."
        );
      }

      setGeneratedDocs(data.documents as GeneratedDocItem[]);
      setReplacedCount(Number(data.replacedCount) || 0);
      if (data.dashboardData) {
        onGenerated(data.dashboardData as DashboardInitialData, selectedGrantId);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Error inesperado al generar los PDFs del expediente."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadAll = () => {
    if (!generatedDocs) return;
    generatedDocs.forEach((doc, idx) => {
      setTimeout(() => {
        if (doc.downloadUrl) {
          const a = document.createElement("a");
          a.href = doc.downloadUrl;
          a.download = doc.fileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
        } else if (doc.base64) {
          triggerBase64Download(doc.base64, doc.fileName);
        }
      }, idx * 350);
    });
  };

  const selectedGrantObj = grants.find((g) => g.id === selectedGrantId);

  return (
    <Modal
      open={open}
      onClose={isGenerating ? () => {} : onClose}
      title="Generar Expediente de Modificación Presupuestaria (Generación de Crédito)"
      description={`Entidad: ${DEFAULT_ORGANIZATION_NAME}. Genera 1 documento PDF por cada procedimiento (Providencia y Memoria, Secretaría, Intervención y Resolución de Alcaldía).`}
      maxWidthClass="max-w-4xl"
    >
      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
          <p>{error}</p>
        </div>
      )}

      {grants.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-600">
          <Landmark className="mx-auto mb-2 h-6 w-6 text-slate-400" />
          <p className="font-semibold">
            No hay subvenciones registradas todavía.
          </p>
          <p className="mt-1 text-slate-500">
            Registra primero una subvención y sus proyectos vinculados para poder generar su expediente de modificación presupuestaria.
          </p>
        </div>
      ) : generatedDocs ? (
        /* Pantalla de Resultado: los 4 PDFs generados individualmente */
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs text-emerald-950">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-emerald-900">
                Expediente {expedienteNumber} generado correctamente (4 documentos PDF)
              </p>
              <p className="text-emerald-800 leading-relaxed">
                Se ha creado un PDF independiente por cada trámite del procedimiento de Generación de Crédito por importe total de{" "}
                <strong className="font-mono">{formatCurrency(totalExpenses)}</strong>.
                {attachToExpediente &&
                  " Todos los documentos han quedado archivados automáticamente en la subvención y sus proyectos vinculados."}
                {replacedCount > 0 &&
                  ` Se han sustituido ${replacedCount} documento(s) de versiones anteriores para conservar únicamente esta última versión.`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {generatedDocs.map((doc) => (
              <div
                key={doc.key}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
              >
                <div className="flex items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 border border-rose-200/80">
                    <FileText className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900">{doc.title}</p>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                      {doc.fileName}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      PDF · {formatBytes(doc.sizeBytes)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                  {doc.viewUrl ? (
                    <a
                      href={doc.viewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Ver PDF
                    </a>
                  ) : (
                    doc.base64 && (
                      <button
                        type="button"
                        onClick={() => openBase64InNewTab(doc.base64!)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Ver PDF
                      </button>
                    )
                  )}

                  {doc.downloadUrl ? (
                    <a
                      href={doc.downloadUrl}
                      download={doc.fileName}
                      className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11px] font-medium text-white hover:bg-slate-800"
                    >
                      <Download className="h-3 w-3" />
                      Descargar
                    </a>
                  ) : (
                    doc.base64 && (
                      <button
                        type="button"
                        onClick={() =>
                          triggerBase64Download(doc.base64!, doc.fileName)
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11px] font-medium text-white hover:bg-slate-800"
                      >
                        <Download className="h-3 w-3" />
                        Descargar
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setGeneratedDocs(null)}
            >
              Volver al formulario
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={handleDownloadAll}>
                <Download className="h-3.5 w-3.5" />
                Descargar los 4 PDFs
              </Button>
              <Button type="button" onClick={onClose}>
                Finalizar
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* Formulario previo con detección automática de datos faltantes */
        <div className="space-y-4">
          {/* Cuadre obligatorio Ingresos = Gastos */}
          {!isBalanced ? (
            <div className="rounded-xl border-2 border-rose-300 bg-rose-50/90 p-3.5 text-xs text-rose-950 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4.5 w-4.5 shrink-0 text-rose-600 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <p className="font-bold text-rose-900">
                    Descuadre entre Ingresos y Gastos — Modifique los importes antes de generar el expediente
                  </p>
                  <p className="text-[11px] text-rose-800 leading-relaxed">
                    En una modificación presupuestaria por generación de crédito, el{" "}
                    <strong>importe total de Ingresos</strong> debe coincidir exactamente con el{" "}
                    <strong>importe total de Gastos</strong>. Revise y modifique los datos de ingresos (apartado 1) y/o gastos (apartado 2) hasta cuadrarlos.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg border border-rose-200 bg-white/90 p-2.5">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Total Ingresos
                  </p>
                  <p className="font-mono text-sm font-bold text-slate-900">
                    {formatCurrency(totalRevenue)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Total Gastos
                  </p>
                  <p className="font-mono text-sm font-bold text-slate-900">
                    {formatCurrency(totalExpenses)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-600">
                    Diferencia (Ing. − Gas.)
                  </p>
                  <p className="font-mono text-sm font-bold text-rose-700">
                    {balanceDiff > 0 ? "+" : ""}
                    {formatCurrency(balanceDiff)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {totalExpenses > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setRevenueAmount(totalExpenses)}
                    className="h-7 border-rose-300 bg-white text-[11px] text-rose-900 hover:bg-rose-100"
                  >
                    Igualar Ingresos a Gastos ({formatCurrency(totalExpenses)})
                  </Button>
                )}
                {expenses.length === 1 && totalRevenue > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => updateExpenseRow(0, { amount: totalRevenue })}
                    className="h-7 border-rose-300 bg-white text-[11px] text-rose-900 hover:bg-rose-100"
                  >
                    Igualar Gasto a Ingresos ({formatCurrency(totalRevenue)})
                  </Button>
                )}
                {expenses.length > 1 &&
                  totalRevenue > 0 &&
                  Math.round(
                    ((expenses[expenses.length - 1]?.amount || 0) + balanceDiff) *
                      100
                  ) /
                    100 >
                    0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const lastIdx = expenses.length - 1;
                        const adjusted =
                          Math.round(
                            ((Number(expenses[lastIdx].amount) || 0) +
                              balanceDiff) *
                              100
                          ) / 100;
                        updateExpenseRow(lastIdx, { amount: adjusted });
                      }}
                      className="h-7 border-rose-300 bg-white text-[11px] text-rose-900 hover:bg-rose-100"
                    >
                      Ajustar última partida de gasto para cuadrar
                    </Button>
                  )}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
              <span className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                Cuadre exacto: Ingresos = Gastos
              </span>
              <span className="font-mono font-bold text-emerald-900">
                {formatCurrency(totalRevenue)}
              </span>
            </div>
          )}

          {/* Aviso de otros datos faltantes vs completo */}
          {missingFields.length > 0 ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <AlertTriangle className="h-4.5 w-4.5 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <p className="font-bold">
                  Revise los {missingFields.length} requisito(s) pendiente(s) antes de generar el expediente:
                </p>
                <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[11px] text-amber-900">
                  {missingFields.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span className="font-medium">
                Todos los datos obligatorios están completos y cuadrados. Listo para generar los 4 PDFs con el formato oficial de modeloDocumento.pdf.
              </span>
            </div>
          )}

          {/* 1. Selección de Subvención y Datos del Expediente */}
          <div
            className={`rounded-xl border p-3.5 space-y-3 ${
              !isBalanced
                ? "border-rose-300 bg-rose-50/30"
                : "border-slate-200 bg-slate-50/60"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
                <Landmark className="h-3.5 w-3.5 text-slate-600" />
                1. Subvención (Ingresos) y Numeración del Expediente
              </h3>
              {selectedGrantObj && (
                <Badge variant="info" className="font-mono text-[10px]">
                  Concedido en subvención: {formatCurrency(selectedGrantObj.totalAmount)}
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Subvención vinculada *
                </label>
                <select
                  value={selectedGrantId}
                  onChange={(e) => {
                    setSelectedGrantId(e.target.value);
                    populateFromGrant(e.target.value);
                  }}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                >
                  {grants.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title} ({formatCurrency(g.totalAmount)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  N.º de Expediente Modificación Presupuestaria *
                </label>
                <Input
                  value={expedienteNumber}
                  onChange={(e) => setExpedienteNumber(e.target.value)}
                  placeholder="Ej: MC-2026/001 o 12/2026"
                  className={`font-mono text-xs ${
                    !expedienteNumber.trim()
                      ? "border-amber-400 bg-amber-50/40"
                      : "bg-white"
                  }`}
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  N.º de Decreto / Año (opcional para Resolución)
                </label>
                <Input
                  value={decreeNumber}
                  onChange={(e) => setDecreeNumber(e.target.value)}
                  placeholder="Ej: 2026-0985 (dejar vacío si aún sin asignar)"
                  className="bg-white font-mono text-xs"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Aplicación Presupuestaria de Ingresos (Concepto) *
                  </label>
                  <span className="font-mono text-[10px] text-slate-400">
                    {revenueConceptCode.length}/12
                  </span>
                </div>
                <Input
                  value={revenueConceptCode}
                  maxLength={12}
                  onChange={(e) =>
                    setRevenueConceptCode(e.target.value.slice(0, 12))
                  }
                  placeholder="Ej: 761.00"
                  className={`font-mono text-xs ${
                    !revenueConceptCode.trim()
                      ? "border-amber-400 bg-amber-50/40"
                      : "bg-white"
                  }`}
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Importe Total de Ingresos (€) *
                  </label>
                  {!isBalanced && (
                    <span className="text-[10px] font-semibold text-rose-600">
                      Debe igualar Gastos ({formatCurrency(totalExpenses)})
                    </span>
                  )}
                </div>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={revenueAmount}
                  onChange={(e) =>
                    setRevenueAmount(
                      Math.round(((Number(e.target.value) || 0) + Number.EPSILON) * 100) /
                        100
                    )
                  }
                  className={`font-mono text-xs font-bold ${
                    !isBalanced || totalRevenue <= 0
                      ? "border-rose-400 bg-rose-50/50 text-rose-900"
                      : "bg-white text-slate-900"
                  }`}
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Descripción del concepto de Ingreso *
                </label>
                <Input
                  value={grantTitle}
                  onChange={(e) => setGrantTitle(e.target.value)}
                  className="bg-white text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Órgano de otorgamiento (Providencia)
                </label>
                <Input
                  value={grantingBody}
                  onChange={(e) => setGrantingBody(e.target.value)}
                  placeholder="Ej: Junta de Comunidades de Castilla-La Mancha"
                  className="bg-white text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Fecha de otorgamiento de la subvención (Providencia)
                </label>
                <Input
                  type="date"
                  value={grantResolutionDate}
                  onChange={(e) => setGrantResolutionDate(e.target.value)}
                  className="bg-white text-xs"
                />
              </div>
            </div>
          </div>

          {/* 2. Altas en Aplicaciones de Gastos (Proyectos vinculados) */}
          <div
            className={`rounded-xl border p-3.5 space-y-2.5 ${
              !isBalanced
                ? "border-rose-300 bg-rose-50/20"
                : "border-slate-200 bg-white"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
                <FileSpreadsheet className="h-3.5 w-3.5 text-slate-600" />
                2. Altas en Aplicaciones de Gastos (Proyectos vinculados)
              </h3>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${
                    !isBalanced
                      ? "bg-rose-100 text-rose-900 border border-rose-300"
                      : "bg-emerald-100 text-emerald-900 border border-emerald-200"
                  }`}
                >
                  Total Gastos: {formatCurrency(totalExpenses)}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setExpenses((prev) => [
                      ...prev,
                      {
                        projectId: null,
                        description: "",
                        applicationCode: "",
                        amount: 0,
                      },
                    ])
                  }
                  className="h-7 px-2 text-xs"
                >
                  <Plus className="h-3 w-3" />
                  Añadir línea
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              {expenses.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5"
                >
                  <div className="sm:col-span-6">
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-600">
                      Descripción del proyecto / gasto *
                    </label>
                    <Input
                      value={row.description}
                      onChange={(e) =>
                        updateExpenseRow(idx, { description: e.target.value })
                      }
                      className={`h-8 text-xs ${
                        !row.description.trim()
                          ? "border-amber-400 bg-amber-50/40"
                          : "bg-white"
                      }`}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <div className="mb-0.5 flex items-center justify-between">
                      <label className="block text-[10px] font-semibold text-slate-600">
                        Aplic. Gastos *
                      </label>
                      <span className="font-mono text-[9px] text-slate-400">
                        {row.applicationCode.length}/12
                      </span>
                    </div>
                    <Input
                      value={row.applicationCode}
                      maxLength={12}
                      onChange={(e) =>
                        updateExpenseRow(idx, {
                          applicationCode: e.target.value.slice(0, 12),
                        })
                      }
                      placeholder="Ej: 342.62200"
                      className={`h-8 font-mono text-xs ${
                        !row.applicationCode.trim()
                          ? "border-amber-400 bg-amber-50/40"
                          : "bg-white"
                      }`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-600">
                      Importe (€) *
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={row.amount}
                      onChange={(e) =>
                        updateExpenseRow(idx, {
                          amount: Number(e.target.value) || 0,
                        })
                      }
                      className={`h-8 font-mono text-xs ${
                        !isBalanced || (Number(row.amount) || 0) <= 0
                          ? "border-rose-300 bg-rose-50/40"
                          : "bg-white"
                      }`}
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={expenses.length <= 1}
                      onClick={() =>
                        setExpenses((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                      title="Eliminar línea"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Fechas de los 4 Informes (por defecto fecha del sistema) */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
              <Calendar className="h-3.5 w-3.5 text-slate-600" />
              3. Fechas de los Procedimientos (por defecto hoy)
            </h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-slate-600">
                  1. Providencia y Memoria
                </label>
                <Input
                  type="date"
                  value={providenciaDate}
                  onChange={(e) => setProvidenciaDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-slate-600">
                  2. Informe Secretaría
                </label>
                <Input
                  type="date"
                  value={secretariaDate}
                  onChange={(e) => setSecretariaDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-slate-600">
                  3. Informe Intervención
                </label>
                <Input
                  type="date"
                  value={intervencionDate}
                  onChange={(e) => setIntervencionDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-slate-600">
                  4. Resolución / Decreto
                </label>
                <Input
                  type="date"
                  value={resolucionDate}
                  onChange={(e) => setResolucionDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          {/* 4. Financiación, Justificación y Cabecera Institucional */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
              <Building2 className="h-3.5 w-3.5 text-slate-600" />
              4. Entidad Local, Financiación y Textos del Expediente
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Entidad Local
                </label>
                <Input
                  value={entityName}
                  onChange={(e) => setEntityName(e.target.value)}
                  className="h-8 bg-white text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Tratamiento de Alcaldía / Sentido Intervención
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={mayorTitle}
                    onChange={(e) =>
                      setMayorTitle(
                        e.target.value as "el Alcalde" | "la Alcaldesa"
                      )
                    }
                    className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800"
                  >
                    <option value="el Alcalde">el Alcalde</option>
                    <option value="la Alcaldesa">la Alcaldesa</option>
                  </select>
                  <Input
                    value={interventionConclusion}
                    onChange={(e) => setInterventionConclusion(e.target.value)}
                    placeholder="favorablemente"
                    className="h-8 bg-white text-xs"
                  />
                </div>
              </div>

              <div className="md:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
                <span className="font-semibold text-slate-800">
                  Formato oficial aplicado automáticamente:
                </span>{" "}
                Todos los PDFs utilizan la plantilla corporativa{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                  modeloDocumento.pdf
                </code>{" "}
                (escudo, cabecera y pie de página del Ayuntamiento de Villarta de San Juan).
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Sede electrónica (opcional en pie de firma)
                </label>
                <Input
                  value={sedeUrl}
                  onChange={(e) => setSedeUrl(e.target.value)}
                  placeholder="Ej: https://villartadesanjuan.sedelectronica.es"
                  className="h-8 bg-white text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Tipo de financiación
                </label>
                <Input
                  value={financingType}
                  onChange={(e) => setFinancingType(e.target.value)}
                  className="h-8 bg-white text-xs"
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Entidad financiadora / Procedencia del ingreso
                </label>
                <Input
                  value={financingOrigin}
                  onChange={(e) => setFinancingOrigin(e.target.value)}
                  className="h-8 bg-white text-xs"
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Justificación de la modificación de créditos
                </label>
                <Textarea
                  rows={2}
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  className="bg-white text-xs"
                />
              </div>
            </div>
          </div>

          {/* Opciones de guardado automático */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-700">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={syncBackToRecords}
                onChange={(e) => setSyncBackToRecords(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>
                Guardar aplicaciones presupuestarias y nº de expediente en la base de datos
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={attachToExpediente}
                onChange={(e) => setAttachToExpediente(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>
                Archivar los 4 PDFs en el expediente (sustituye automáticamente versiones anteriores generadas)
              </span>
            </label>
          </div>

          {/* Botonera final */}
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isGenerating}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating || missingFields.length > 0}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Generando 4 documentos PDF...
                </>
              ) : (
                <>
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Generar 4 PDFs del Expediente
                </>
              )}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

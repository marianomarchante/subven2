"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  FileText,
  FileUp,
  FolderKanban,
  Landmark,
  Loader2,
  Paperclip,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  DashboardInitialData,
  ExtractedGrantDraft,
  ExtractedProjectDraft,
  GrantDTO,
  GrantStatusType,
  PdfAnalysisResultDTO,
  PdfImportMode,
  PdfRecordOperation,
  ProjectDTO,
  ProjectStatusType,
} from "@/types/domain";
import { formatCurrency } from "@/lib/utils";
import {
  DEFAULT_ORGANIZATION_NAME,
  getDefaultTargetEntityLabel,
} from "@/lib/org-config";

interface PdfImportModalProps {
  open: boolean;
  onClose: () => void;
  existingGrants: GrantDTO[];
  existingProjects: ProjectDTO[];
  onCommitted: (
    dashboardData: DashboardInitialData,
    summary: {
      createdGrantsCount: number;
      updatedGrantsCount: number;
      createdProjectsCount: number;
      updatedProjectsCount: number;
      focusGrantId?: string;
      focusProjectId?: string;
    }
  ) => void;
}

const MODE_OPTIONS: Array<{
  id: PdfImportMode;
  label: string;
  desc: string;
}> = [
  {
    id: "AUTO",
    label: "Automático (IA decide)",
    desc: "Detecta nuevos registros o expedientes abiertos",
  },
  {
    id: "GRANT",
    label: "Solo Subvenciones",
    desc: "Resoluciones, ampliaciones o justificaciones",
  },
  {
    id: "PROJECT",
    label: "Solo Proyectos",
    desc: "Decretos, contratos o modificaciones presupuestarias",
  },
  {
    id: "BOTH",
    label: "Subvenciones y Proyectos",
    desc: "Extrae o actualiza ambos y los vincula",
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getNextYearIso(): string {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

interface DiffItem {
  label: string;
  before: string;
  after: string;
}

function getGrantDiffs(
  existing: GrantDTO | undefined,
  draft: ExtractedGrantDraft
): DiffItem[] {
  if (!existing) return [];
  const diffs: DiffItem[] = [];
  if (existing.title.trim() !== draft.title.trim()) {
    diffs.push({ label: "Título", before: existing.title, after: draft.title });
  }
  if (existing.grantingBody.trim() !== draft.grantingBody.trim()) {
    diffs.push({
      label: "Organismo",
      before: existing.grantingBody,
      after: draft.grantingBody,
    });
  }
  if (Math.abs(existing.totalAmount - draft.totalAmount) >= 0.01) {
    diffs.push({
      label: "Importe concedido",
      before: formatCurrency(existing.totalAmount),
      after: formatCurrency(draft.totalAmount),
    });
  }
  if (existing.resolutionDate.slice(0, 10) !== draft.resolutionDate) {
    diffs.push({
      label: "Fecha resolución",
      before: existing.resolutionDate.slice(0, 10),
      after: draft.resolutionDate,
    });
  }
  if (existing.justificationDeadline.slice(0, 10) !== draft.justificationDeadline) {
    diffs.push({
      label: "Límite justificación",
      before: existing.justificationDeadline.slice(0, 10),
      after: draft.justificationDeadline,
    });
  }
  if (existing.status !== draft.status) {
    diffs.push({ label: "Estado", before: existing.status, after: draft.status });
  }
  if ((existing.revenueBudgetApp || "").trim() !== draft.revenueBudgetApp.trim()) {
    diffs.push({
      label: "Aplic. Presup. Ingresos",
      before: existing.revenueBudgetApp || "—",
      after: draft.revenueBudgetApp || "—",
    });
  }
  return diffs;
}

function getProjectDiffs(
  existing: ProjectDTO | undefined,
  draft: ExtractedProjectDraft
): DiffItem[] {
  if (!existing) return [];
  const diffs: DiffItem[] = [];
  if (existing.name.trim() !== draft.name.trim()) {
    diffs.push({ label: "Nombre", before: existing.name, after: draft.name });
  }
  if (Math.abs(existing.totalBudget - draft.totalBudget) >= 0.01) {
    diffs.push({
      label: "Presupuesto total",
      before: formatCurrency(existing.totalBudget),
      after: formatCurrency(draft.totalBudget),
    });
  }
  if (Math.abs(existing.ownFundsAmount - draft.ownFundsAmount) >= 0.01) {
    diffs.push({
      label: "Fondos propios",
      before: formatCurrency(existing.ownFundsAmount),
      after: formatCurrency(draft.ownFundsAmount),
    });
  }
  if (existing.adminFileNumber.trim() !== draft.adminFileNumber.trim()) {
    diffs.push({
      label: "Exp. Administrativo",
      before: existing.adminFileNumber,
      after: draft.adminFileNumber,
    });
  }
  if (existing.budgetModFileNumber.trim() !== draft.budgetModFileNumber.trim()) {
    diffs.push({
      label: "Exp. Mod. Presupuestaria",
      before: existing.budgetModFileNumber,
      after: draft.budgetModFileNumber,
    });
  }
  if ((existing.expenseBudgetApp || "").trim() !== draft.expenseBudgetApp.trim()) {
    diffs.push({
      label: "Aplic. Presup. Gastos",
      before: existing.expenseBudgetApp || "—",
      after: draft.expenseBudgetApp || "—",
    });
  }
  if (existing.status !== draft.status) {
    diffs.push({ label: "Estado", before: existing.status, after: draft.status });
  }
  if (Boolean(existing.contractAwarded) !== Boolean(draft.contractAwarded)) {
    diffs.push({
      label: "Adjudicación de contrato",
      before: existing.contractAwarded ? "Adjudicado" : "Sin adjudicar",
      after: draft.contractAwarded
        ? `ADJUDICADO${draft.contractorName ? ` (${draft.contractorName})` : ""}`
        : "Sin adjudicar",
    });
  } else if (
    draft.contractAwarded &&
    (existing.contractorName || "").trim() !== draft.contractorName.trim()
  ) {
    diffs.push({
      label: "Adjudicatario",
      before: existing.contractorName || "—",
      after: draft.contractorName || "—",
    });
  }
  return diffs;
}

const DEFAULT_ENTITY_LABEL = getDefaultTargetEntityLabel();

export function PdfImportModal({
  open,
  onClose,
  existingGrants,
  existingProjects,
  onCommitted,
}: PdfImportModalProps) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [step, setStep] = React.useState<"UPLOAD" | "REVIEW">("UPLOAD");
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [mode, setMode] = React.useState<PdfImportMode>("AUTO");
  const [targetEntity, setTargetEntity] = React.useState(DEFAULT_ENTITY_LABEL);
  const [isDraggingOver, setIsDraggingOver] = React.useState(false);

  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [isCommitting, setIsCommitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [analysisMeta, setAnalysisMeta] = React.useState<Omit<
    PdfAnalysisResultDTO,
    "grants" | "projects"
  > | null>(null);
  const [documentSummary, setDocumentSummary] = React.useState("");
  const [grants, setGrants] = React.useState<ExtractedGrantDraft[]>([]);
  const [projects, setProjects] = React.useState<ExtractedProjectDraft[]>([]);
  const [attachGrantId, setAttachGrantId] = React.useState("");
  const [attachProjectId, setAttachProjectId] = React.useState("");

  const resetAll = React.useCallback(() => {
    setStep("UPLOAD");
    setSelectedFile(null);
    setMode("AUTO");
    setTargetEntity(DEFAULT_ENTITY_LABEL);
    setIsAnalyzing(false);
    setIsCommitting(false);
    setError(null);
    setAnalysisMeta(null);
    setDocumentSummary("");
    setGrants([]);
    setProjects([]);
    setAttachGrantId("");
    setAttachProjectId("");
  }, []);

  React.useEffect(() => {
    if (!open) {
      resetAll();
    }
  }, [open, resetAll]);

  const existingGrantById = React.useMemo(
    () => new Map(existingGrants.map((g) => [g.id, g])),
    [existingGrants]
  );

  const existingProjectById = React.useMemo(
    () => new Map(existingProjects.map((p) => [p.id, p])),
    [existingProjects]
  );

  const handleFilePicked = (file: File | null) => {
    setError(null);
    if (!file) return;
    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Solo se admiten documentos en formato PDF (.pdf).");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError("El archivo supera el límite máximo de 20 MB.");
      return;
    }
    setSelectedFile(file);
  };

  const handleAnalyze = async () => {
    if (!selectedFile) {
      setError("Seleccione primero un archivo PDF para analizar.");
      return;
    }
    setError(null);
    setIsAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("mode", mode);
      formData.append("targetEntity", targetEntity.trim() || DEFAULT_ENTITY_LABEL);

      const res = await fetch("/api/pdf/analyze", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Error al analizar el PDF con Gemini.");
      }

      const result = data as PdfAnalysisResultDTO;
      setAnalysisMeta({
        stagingId: result.stagingId,
        originalName: result.originalName,
        sizeBytes: result.sizeBytes,
        model: result.model,
        detectedType: result.detectedType,
        targetEntityDetected: result.targetEntityDetected,
        documentSummary: result.documentSummary,
      });
      setDocumentSummary(result.documentSummary);
      setGrants(result.grants);
      setProjects(result.projects);
      setStep("REVIEW");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo completar el análisis del PDF."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const updateGrant = (index: number, patch: Partial<ExtractedGrantDraft>) => {
    setGrants((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const removeGrant = (index: number) => {
    setGrants((prev) => prev.filter((_, idx) => idx !== index));
    setProjects((prev) =>
      prev.map((p) => {
        if (p.linkedNewGrantIndex === null) return p;
        if (p.linkedNewGrantIndex === index) {
          return { ...p, linkedNewGrantIndex: null, allocatedAmount: 0 };
        }
        if (p.linkedNewGrantIndex > index) {
          return { ...p, linkedNewGrantIndex: p.linkedNewGrantIndex - 1 };
        }
        return p;
      })
    );
  };

  const addEmptyGrant = () => {
    setGrants((prev) => [
      ...prev,
      {
        include: true,
        operation: "CREATE",
        existingGrantId: null,
        matchReason: "",
        authorized: true,
        title: "",
        grantingBody: "",
        totalAmount: 0,
        resolutionDate: getTodayIso(),
        justificationDeadline: getNextYearIso(),
        status: "CONCEDIDA",
        revenueBudgetApp: "",
        notes: "",
      },
    ]);
  };

  const updateProject = (index: number, patch: Partial<ExtractedProjectDraft>) => {
    setProjects((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const removeProject = (index: number) => {
    setProjects((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addEmptyProject = () => {
    setProjects((prev) => [
      ...prev,
      {
        include: true,
        operation: "CREATE",
        existingProjectId: null,
        matchReason: "",
        authorized: true,
        name: "",
        description: "",
        totalBudget: 0,
        ownFundsAmount: 0,
        adminFileNumber: "PENDIENTE",
        budgetModFileNumber: "PENDIENTE",
        expenseBudgetApp: "",
        status: "PLANIFICADO",
        linkedNewGrantIndex: grants.length > 0 ? 0 : null,
        linkedExistingGrantId: null,
        allocatedAmount: 0,
        contractAwarded: false,
        contractorName: "",
        contractorCif: "",
        awardAmount: null,
        awardDate: "",
        awardResolutionNumber: "",
        notes: "",
      },
    ]);
  };

  const pendingAuthorizationsCount =
    grants.filter((g) => g.include && g.operation === "UPDATE" && !g.authorized).length +
    projects.filter((p) => p.include && p.operation === "UPDATE" && !p.authorized).length;

  const detectedExistingMatchesCount =
    grants.filter((g) => g.existingGrantId !== null).length +
    projects.filter((p) => p.existingProjectId !== null).length;

  const hasAnyUpdate =
    grants.some((g) => g.include && g.operation === "UPDATE") ||
    projects.some((p) => p.include && p.operation === "UPDATE");

  const handleCommit = async () => {
    if (!analysisMeta) return;
    setError(null);

    const includedGrants = grants.filter((g) => g.include);
    const includedProjects = projects.filter((p) => p.include);
    const attachToGrantIds = attachGrantId ? [attachGrantId] : [];
    const attachToProjectIds = attachProjectId ? [attachProjectId] : [];

    if (
      includedGrants.length === 0 &&
      includedProjects.length === 0 &&
      attachToGrantIds.length === 0 &&
      attachToProjectIds.length === 0
    ) {
      setError(
        "Debe dejar seleccionada al menos una subvención, un proyecto o un expediente existente."
      );
      return;
    }

    if (pendingAuthorizationsCount > 0) {
      setError(
        `Hay ${pendingAuthorizationsCount} modificación(es) sobre expedientes ya abiertos pendiente(s) de autorización. Marca la casilla de autorización en cada expediente o elige "Solo adjuntar PDF".`
      );
      return;
    }

    setIsCommitting(true);
    try {
      const res = await fetch("/api/pdf/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stagingId: analysisMeta.stagingId,
          documentSummary,
          grants,
          projects,
          attachToGrantIds,
          attachToProjectIds,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Error al guardar los cambios en la base de datos.");
      }

      const createdGrantIds: string[] = Array.isArray(data.createdGrantIds)
        ? data.createdGrantIds
        : [];
      const updatedGrantIds: string[] = Array.isArray(data.updatedGrantIds)
        ? data.updatedGrantIds
        : [];
      const createdProjectIds: string[] = Array.isArray(data.createdProjectIds)
        ? data.createdProjectIds
        : [];
      const updatedProjectIds: string[] = Array.isArray(data.updatedProjectIds)
        ? data.updatedProjectIds
        : [];

      onCommitted(data.dashboardData as DashboardInitialData, {
        createdGrantsCount: createdGrantIds.length,
        updatedGrantsCount: updatedGrantIds.length,
        createdProjectsCount: createdProjectIds.length,
        updatedProjectsCount: updatedProjectIds.length,
        focusGrantId: updatedGrantIds[0] ?? createdGrantIds[0],
        focusProjectId: updatedProjectIds[0] ?? createdProjectIds[0],
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron aplicar los cambios del PDF."
      );
    } finally {
      setIsCommitting(false);
    }
  };

  const activeGrantsCount = grants.filter((g) => g.include).length;
  const activeProjectsCount = projects.filter((p) => p.include).length;

  return (
    <Modal
      open={open}
      onClose={isAnalyzing || isCommitting ? () => {} : onClose}
      title="Importar Documento PDF con IA (Google Gemini)"
      description={`Organismo titular: ${DEFAULT_ORGANIZATION_NAME}. Detecta expedientes ya abiertos para proponer modificaciones (previa autorización) o crea nuevos registros adjuntando el PDF.`}
      maxWidthClass="max-w-4xl"
    >
      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
          <p className="leading-relaxed">{error}</p>
        </div>
      )}

      {step === "UPLOAD" ? (
        <div className="space-y-4">
          {/* Organismo titular preconfigurado */}
          <div className="rounded-lg border border-emerald-200/90 bg-emerald-50/50 p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="pdf-target-entity"
                className="flex items-center gap-1.5 text-xs font-semibold text-emerald-950"
              >
                <Building2 className="h-3.5 w-3.5 text-emerald-700" />
                Organismo titular (filtrado automático de resoluciones colectivas)
              </label>
              <span className="text-[10px] font-medium text-emerald-800 bg-white border border-emerald-200 rounded px-1.5 py-0.5">
                Detección de expedientes abiertos activa ({existingGrants.length} subv. · {existingProjects.length} proy.)
              </span>
            </div>
            <Input
              id="pdf-target-entity"
              value={targetEntity}
              onChange={(e) => setTargetEntity(e.target.value)}
              disabled={isAnalyzing}
              className="bg-white text-xs font-medium"
            />
            <p className="text-[10px] text-emerald-900/80 leading-snug">
              La IA extraerá únicamente las resoluciones, filas e importes de <strong>{DEFAULT_ORGANIZATION_NAME}</strong> y comprobará automáticamente si el documento corresponde a algún expediente ya abierto para proponerte su actualización previa autorización.
            </p>
          </div>

          {/* Selector de modo */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Alcance del análisis
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {MODE_OPTIONS.map((opt) => {
                const selected = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => setMode(opt.id)}
                    className={`rounded-lg border p-2.5 text-left transition-all ${
                      selected
                        ? "border-slate-800 bg-slate-900 text-white shadow-xs"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <p className="text-xs font-semibold">{opt.label}</p>
                    <p
                      className={`mt-0.5 text-[10px] leading-snug ${
                        selected ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Zona Drag & Drop del PDF */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingOver(false);
              const f = e.dataTransfer.files?.[0] ?? null;
              handleFilePicked(f);
            }}
            onClick={() => !isAnalyzing && fileInputRef.current?.click()}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer ${
              isDraggingOver
                ? "border-indigo-500 bg-indigo-50/70"
                : selectedFile
                ? "border-emerald-300 bg-emerald-50/40"
                : "border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => handleFilePicked(e.target.files?.[0] ?? null)}
              disabled={isAnalyzing}
            />

            {selectedFile ? (
              <>
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 mb-2">
                  <FileText className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-800 break-all">
                  {selectedFile.name}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatBytes(selectedFile.size)} · Haz clic para cambiar de archivo
                </p>
              </>
            ) : (
              <>
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-200/80 text-slate-600 mb-2">
                  <FileUp className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-800">
                  Arrastra aquí tu documento PDF o haz clic para seleccionarlo
                </p>
                <p className="mt-1 text-xs text-slate-500 max-w-md">
                  Admite notificaciones de Diputación, BOP/BOE, decretos de Alcaldía, modificaciones presupuestarias, contratos o justificaciones (también escaneados). Máximo 20 MB.
                </p>
              </>
            )}
          </div>

          {isAnalyzing && (
            <div className="flex items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50/80 p-3.5 text-xs text-indigo-900">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" />
              <div>
                <p className="font-semibold">
                  Analizando el documento con Google Gemini y cruzando con expedientes abiertos...
                </p>
                <p className="text-[11px] text-indigo-700 mt-0.5">
                  Filtrando datos de {targetEntity || DEFAULT_ORGANIZATION_NAME} y comprobando coincidencias con subvenciones y proyectos registrados.
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isAnalyzing}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleAnalyze}
              disabled={!selectedFile || isAnalyzing}
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Analizando con Gemini...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Analizar PDF con Gemini
                </>
              )}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Aviso destacado si la IA detectó expedientes ya abiertos */}
          {detectedExistingMatchesCount > 0 && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <ShieldAlert className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">
                  Se han detectado {detectedExistingMatchesCount} expediente(s) ya abierto(s) relacionados con este PDF
                </p>
                <p className="text-[11px] text-amber-900 leading-relaxed">
                  Por seguridad, ningún registro existente se modificará sin tu permiso. Revisa la comparativa de cambios en cada tarjeta y marca <strong>«Autorizo modificar este expediente»</strong>, o selecciona <strong>«Solo adjuntar PDF»</strong> si deseas archivar el documento sin tocar los datos actuales.
                </p>
              </div>
            </div>
          )}

          {/* Cabecera del documento analizado */}
          {analysisMeta && (
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Paperclip className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {analysisMeta.originalName}
                  </span>
                  <span className="text-[11px] text-slate-500 shrink-0">
                    ({formatBytes(analysisMeta.sizeBytes)})
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {analysisMeta.targetEntityDetected && (
                    <Badge variant="success" className="text-[10px]">
                      <Building2 className="h-2.5 w-2.5 mr-1" />
                      {analysisMeta.targetEntityDetected}
                    </Badge>
                  )}
                  <Badge variant="info" className="text-[10px]">
                    <Sparkles className="h-2.5 w-2.5 mr-1" />
                    {analysisMeta.model}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => {
                      setStep("UPLOAD");
                      setError(null);
                    }}
                    disabled={isCommitting}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Cambiar PDF
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[10px] font-semibold uppercase tracking-wider text-indigo-800">
                  Resumen ejecutivo (se archivará junto al PDF)
                </label>
                <Textarea
                  value={documentSummary}
                  onChange={(e) => setDocumentSummary(e.target.value)}
                  rows={2}
                  className="mt-1 bg-white text-xs"
                />
              </div>
            </div>
          )}

          {/* Bloque 1: Subvenciones (nuevas o modificaciones sobre existentes) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-slate-700" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Subvenciones ({activeGrantsCount})
                </h3>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addEmptyGrant}
                className="h-7 px-2 text-xs"
              >
                <Plus className="h-3 w-3" />
                Añadir subvención
              </Button>
            </div>

            {grants.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs text-slate-500">
                No se han detectado subvenciones para crear o modificar en este PDF.
              </p>
            ) : (
              <div className="space-y-3">
                {grants.map((g, idx) => {
                  const matchedGrant = g.existingGrantId
                    ? existingGrantById.get(g.existingGrantId)
                    : undefined;
                  const diffs =
                    g.operation === "UPDATE" ? getGrantDiffs(matchedGrant, g) : [];
                  const needsAuth =
                    g.include && g.operation === "UPDATE" && !g.authorized;

                  return (
                    <div
                      key={idx}
                      className={`rounded-xl border p-3.5 space-y-3 transition-all ${
                        !g.include
                          ? "border-slate-200 bg-slate-50/70 opacity-60"
                          : needsAuth
                          ? "border-amber-400 bg-amber-50/30 shadow-xs"
                          : g.operation === "UPDATE"
                          ? "border-emerald-300 bg-emerald-50/20 shadow-2xs"
                          : "border-slate-200 bg-white shadow-2xs"
                      }`}
                    >
                      {/* Cabecera de tarjeta + selector de operación */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800">
                            <input
                              type="checkbox"
                              checked={g.include}
                              onChange={(e) =>
                                updateGrant(idx, { include: e.target.checked })
                              }
                              className="h-4 w-4 rounded border-slate-300"
                            />
                            <span>Subvención #{idx + 1}</span>
                          </label>

                          {g.operation === "CREATE" && (
                            <Badge variant="info" className="text-[10px]">
                              Nuevo registro
                            </Badge>
                          )}
                          {g.operation === "UPDATE" && (
                            <Badge
                              variant={g.authorized ? "success" : "warning"}
                              className="text-[10px]"
                            >
                              {g.authorized
                                ? "Modificación autorizada"
                                : "Expediente abierto · Requiere autorización"}
                            </Badge>
                          )}
                          {g.operation === "ATTACH_ONLY" && (
                            <Badge variant="secondary" className="text-[10px]">
                              Solo adjuntar PDF (sin modificar)
                            </Badge>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {existingGrants.length > 0 && (
                            <select
                              value={g.operation}
                              onChange={(e) => {
                                const nextOp = e.target.value as PdfRecordOperation;
                                updateGrant(idx, {
                                  operation: nextOp,
                                  existingGrantId:
                                    nextOp === "CREATE"
                                      ? null
                                      : g.existingGrantId ?? existingGrants[0]?.id ?? null,
                                  authorized: nextOp === "UPDATE" ? false : true,
                                });
                              }}
                              className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700"
                            >
                              <option value="CREATE">Crear subvención nueva</option>
                              <option value="UPDATE">Modificar subvención abierta</option>
                              <option value="ATTACH_ONLY">Solo adjuntar PDF a existente</option>
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => removeGrant(idx)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Descartar esta subvención"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Bloque de coincidencia + comparativa + autorización si aplica a existente */}
                      {g.operation !== "CREATE" && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-2.5 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                            <div>
                              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                                Subvención abierta afectada
                              </span>
                              <select
                                value={g.existingGrantId || ""}
                                onChange={(e) =>
                                  updateGrant(idx, {
                                    existingGrantId: e.target.value || null,
                                    authorized: false,
                                  })
                                }
                                className="mt-1 flex h-8 w-full rounded-md border border-amber-300 bg-white px-2 text-xs text-slate-900"
                              >
                                <option value="">Seleccione subvención existente...</option>
                                {existingGrants.map((eg) => (
                                  <option key={eg.id} value={eg.id}>
                                    {eg.title} ({formatCurrency(eg.totalAmount)} · {eg.status})
                                  </option>
                                ))}
                              </select>
                            </div>
                            {g.matchReason && (
                              <p className="text-[11px] text-amber-950 leading-snug bg-white/80 rounded border border-amber-200/80 p-2">
                                <strong>Motivo detectado por IA:</strong> {g.matchReason}
                              </p>
                            )}
                          </div>

                          {g.operation === "UPDATE" && matchedGrant && (
                            <>
                              {diffs.length > 0 ? (
                                <div className="rounded-md border border-amber-200 bg-white p-2 space-y-1">
                                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    Cambios propuestos respecto al registro actual:
                                  </p>
                                  {diffs.map((d, di) => (
                                    <div
                                      key={di}
                                      className="flex flex-wrap items-center gap-1.5 text-[11px]"
                                    >
                                      <span className="font-semibold text-slate-700">
                                        {d.label}:
                                      </span>
                                      <span className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-800 line-through">
                                        {d.before}
                                      </span>
                                      <ArrowRight className="h-3 w-3 text-slate-400" />
                                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800">
                                        {d.after}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-[11px] text-slate-600 italic">
                                  No hay diferencias en los campos principales (puedes editar abajo o cambiar a «Solo adjuntar PDF»).
                                </p>
                              )}

                              <label
                                className={`flex items-center gap-2 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                                  g.authorized
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                                    : "border-amber-400 bg-white text-amber-950 hover:bg-amber-50"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={g.authorized}
                                  onChange={(e) =>
                                    updateGrant(idx, { authorized: e.target.checked })
                                  }
                                  className="h-4 w-4 rounded border-amber-400 accent-emerald-600"
                                />
                                {g.authorized ? (
                                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                                ) : (
                                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                                )}
                                <span className="text-xs font-semibold">
                                  Autorizo modificar esta subvención ya abierta y adjuntar el nuevo PDF
                                </span>
                              </label>
                            </>
                          )}
                        </div>
                      )}

                      {/* Campos editables (ocultos si es ATTACH_ONLY salvo notas) */}
                      {g.operation !== "ATTACH_ONLY" ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="md:col-span-2">
                            <label className="mb-1 block text-[11px] font-medium text-slate-600">
                              Título de la subvención *
                            </label>
                            <Input
                              value={g.title}
                              onChange={(e) =>
                                updateGrant(idx, { title: e.target.value })
                              }
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-medium text-slate-600">
                              Administración / Organismo otorgante *
                            </label>
                            <Input
                              value={g.grantingBody}
                              onChange={(e) =>
                                updateGrant(idx, { grantingBody: e.target.value })
                              }
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                                Importe concedido (€) *
                              </label>
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                value={g.totalAmount}
                                onChange={(e) =>
                                  updateGrant(idx, {
                                    totalAmount: Number(e.target.value) || 0,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                                Estado
                              </label>
                              <select
                                value={g.status}
                                onChange={(e) =>
                                  updateGrant(idx, {
                                    status: e.target.value as GrantStatusType,
                                  })
                                }
                                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                              >
                                <option value="CONCEDIDA">Concedida</option>
                                <option value="EN_EJECUCION">En Ejecución</option>
                                <option value="JUSTIFICADA">Justificada</option>
                                <option value="CERRADA">Cerrada</option>
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-medium text-slate-600">
                              Fecha de resolución
                            </label>
                            <Input
                              type="date"
                              value={g.resolutionDate}
                              onChange={(e) =>
                                updateGrant(idx, { resolutionDate: e.target.value })
                              }
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-medium text-slate-600">
                              Límite de justificación
                            </label>
                            <Input
                              type="date"
                              value={g.justificationDeadline}
                              onChange={(e) =>
                                updateGrant(idx, {
                                  justificationDeadline: e.target.value,
                                })
                              }
                            />
                          </div>

                          <div className="md:col-span-2">
                            <div className="mb-1 flex items-center justify-between">
                              <label className="block text-[11px] font-medium text-slate-600">
                                Aplicación Presupuestaria de Ingresos (máx. 12 caract.)
                              </label>
                              <span className="font-mono text-[10px] text-slate-400">
                                {g.revenueBudgetApp.length}/12
                              </span>
                            </div>
                            <Input
                              value={g.revenueBudgetApp}
                              maxLength={12}
                              onChange={(e) =>
                                updateGrant(idx, {
                                  revenueBudgetApp: e.target.value.slice(0, 12),
                                })
                              }
                              placeholder="Ej: 761.00"
                              className="font-mono text-xs"
                            />
                          </div>

                          <div className="md:col-span-2">
                            <label className="mb-1 block text-[11px] font-medium text-slate-600">
                              Notas a añadir al expediente (se anexan sin borrar las anteriores)
                            </label>
                            <Textarea
                              rows={2}
                              value={g.notes}
                              onChange={(e) =>
                                updateGrant(idx, { notes: e.target.value })
                              }
                              className="text-xs"
                            />
                          </div>
                        </div>
                      ) : (
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-600">
                            Nota opcional a añadir al expediente al adjuntar el PDF
                          </label>
                          <Textarea
                            rows={2}
                            value={g.notes}
                            onChange={(e) =>
                              updateGrant(idx, { notes: e.target.value })
                            }
                            className="text-xs"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloque 2: Proyectos / Expedientes (nuevos o modificaciones sobre existentes) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderKanban className="h-4 w-4 text-slate-700" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Proyectos y Expedientes ({activeProjectsCount})
                </h3>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addEmptyProject}
                className="h-7 px-2 text-xs"
              >
                <Plus className="h-3 w-3" />
                Añadir proyecto
              </Button>
            </div>

            {projects.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs text-slate-500">
                No se han detectado proyectos para crear o modificar en este PDF.
              </p>
            ) : (
              <div className="space-y-3">
                {projects.map((p, idx) => {
                  const matchedProject = p.existingProjectId
                    ? existingProjectById.get(p.existingProjectId)
                    : undefined;
                  const diffs =
                    p.operation === "UPDATE"
                      ? getProjectDiffs(matchedProject, p)
                      : [];
                  const needsAuth =
                    p.include && p.operation === "UPDATE" && !p.authorized;

                  const linkValue =
                    p.linkedNewGrantIndex !== null
                      ? `new:${p.linkedNewGrantIndex}`
                      : p.linkedExistingGrantId
                      ? `existing:${p.linkedExistingGrantId}`
                      : "";
                  const covered =
                    Math.round(
                      ((p.allocatedAmount || 0) + (p.ownFundsAmount || 0)) * 100
                    ) / 100;
                  const diff = Math.round((p.totalBudget - covered) * 100) / 100;
                  const balanced = p.totalBudget > 0 && Math.abs(diff) < 0.01;

                  return (
                    <div
                      key={idx}
                      className={`rounded-xl border p-3.5 space-y-3 transition-all ${
                        !p.include
                          ? "border-slate-200 bg-slate-50/70 opacity-60"
                          : needsAuth
                          ? "border-amber-400 bg-amber-50/30 shadow-xs"
                          : p.operation === "UPDATE"
                          ? "border-emerald-300 bg-emerald-50/20 shadow-2xs"
                          : "border-slate-200 bg-white shadow-2xs"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800">
                            <input
                              type="checkbox"
                              checked={p.include}
                              onChange={(e) =>
                                updateProject(idx, { include: e.target.checked })
                              }
                              className="h-4 w-4 rounded border-slate-300"
                            />
                            <span>Proyecto #{idx + 1}</span>
                          </label>

                          {p.operation === "CREATE" && (
                            <Badge variant="info" className="text-[10px]">
                              Nuevo expediente
                            </Badge>
                          )}
                          {p.operation === "UPDATE" && (
                            <Badge
                              variant={p.authorized ? "success" : "warning"}
                              className="text-[10px]"
                            >
                              {p.authorized
                                ? "Modificación autorizada"
                                : "Expediente abierto · Requiere autorización"}
                            </Badge>
                          )}
                          {p.operation === "ATTACH_ONLY" && (
                            <Badge variant="secondary" className="text-[10px]">
                              Solo adjuntar PDF (sin modificar)
                            </Badge>
                          )}

                          {p.include && p.operation !== "ATTACH_ONLY" && (
                            <span
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                balanced
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border border-amber-200"
                              }`}
                            >
                              {balanced ? (
                                <>
                                  <CheckCircle2 className="h-3 w-3" />
                                  Cuadre 100%
                                </>
                              ) : (
                                <>Descuadre: {formatCurrency(diff)}</>
                              )}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {existingProjects.length > 0 && (
                            <select
                              value={p.operation}
                              onChange={(e) => {
                                const nextOp = e.target.value as PdfRecordOperation;
                                updateProject(idx, {
                                  operation: nextOp,
                                  existingProjectId:
                                    nextOp === "CREATE"
                                      ? null
                                      : p.existingProjectId ??
                                        existingProjects[0]?.id ??
                                        null,
                                  authorized: nextOp === "UPDATE" ? false : true,
                                });
                              }}
                              className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700"
                            >
                              <option value="CREATE">Crear expediente nuevo</option>
                              <option value="UPDATE">Modificar expediente abierto</option>
                              <option value="ATTACH_ONLY">Solo adjuntar PDF a existente</option>
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => removeProject(idx)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Descartar este proyecto"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Bloque de coincidencia + comparativa + autorización si aplica a existente */}
                      {p.operation !== "CREATE" && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-2.5 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                            <div>
                              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                                Expediente / Proyecto abierto afectado
                              </span>
                              <select
                                value={p.existingProjectId || ""}
                                onChange={(e) =>
                                  updateProject(idx, {
                                    existingProjectId: e.target.value || null,
                                    authorized: false,
                                  })
                                }
                                className="mt-1 flex h-8 w-full rounded-md border border-amber-300 bg-white px-2 text-xs text-slate-900"
                              >
                                <option value="">Seleccione expediente existente...</option>
                                {existingProjects.map((ep) => (
                                  <option key={ep.id} value={ep.id}>
                                    {ep.name} ({ep.adminFileNumber} · {formatCurrency(ep.totalBudget)})
                                  </option>
                                ))}
                              </select>
                            </div>
                            {p.matchReason && (
                              <p className="text-[11px] text-amber-950 leading-snug bg-white/80 rounded border border-amber-200/80 p-2">
                                <strong>Motivo detectado por IA:</strong> {p.matchReason}
                              </p>
                            )}
                          </div>

                          {p.operation === "UPDATE" && matchedProject && (
                            <>
                              {diffs.length > 0 ? (
                                <div className="rounded-md border border-amber-200 bg-white p-2 space-y-1">
                                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    Cambios propuestos respecto al expediente actual:
                                  </p>
                                  {diffs.map((d, di) => (
                                    <div
                                      key={di}
                                      className="flex flex-wrap items-center gap-1.5 text-[11px]"
                                    >
                                      <span className="font-semibold text-slate-700">
                                        {d.label}:
                                      </span>
                                      <span className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-800 line-through">
                                        {d.before}
                                      </span>
                                      <ArrowRight className="h-3 w-3 text-slate-400" />
                                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800">
                                        {d.after}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-[11px] text-slate-600 italic">
                                  No hay diferencias en los campos principales (puedes editar abajo o cambiar a «Solo adjuntar PDF»).
                                </p>
                              )}

                              <label
                                className={`flex items-center gap-2 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                                  p.authorized
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                                    : "border-amber-400 bg-white text-amber-950 hover:bg-amber-50"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={p.authorized}
                                  onChange={(e) =>
                                    updateProject(idx, {
                                      authorized: e.target.checked,
                                    })
                                  }
                                  className="h-4 w-4 rounded border-amber-400 accent-emerald-600"
                                />
                                {p.authorized ? (
                                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                                ) : (
                                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                                )}
                                <span className="text-xs font-semibold">
                                  Autorizo modificar este expediente ya abierto y adjuntar el nuevo PDF
                                </span>
                              </label>
                            </>
                          )}
                        </div>
                      )}

                      {p.operation !== "ATTACH_ONLY" ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="md:col-span-2">
                            <label className="mb-1 block text-[11px] font-medium text-slate-600">
                              Nombre del proyecto *
                            </label>
                            <Input
                              value={p.name}
                              onChange={(e) =>
                                updateProject(idx, { name: e.target.value })
                              }
                            />
                          </div>

                          <div className="md:col-span-2">
                            <label className="mb-1 block text-[11px] font-medium text-slate-600">
                              Descripción
                            </label>
                            <Textarea
                              rows={2}
                              value={p.description}
                              onChange={(e) =>
                                updateProject(idx, {
                                  description: e.target.value,
                                })
                              }
                              className="text-xs"
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-medium text-slate-600">
                              Nº Expediente Administrativo
                            </label>
                            <Input
                              value={p.adminFileNumber}
                              onChange={(e) =>
                                updateProject(idx, {
                                  adminFileNumber: e.target.value,
                                })
                              }
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-medium text-slate-600">
                              Nº Exp. Modificación Presupuestaria
                            </label>
                            <Input
                              value={p.budgetModFileNumber}
                              onChange={(e) =>
                                updateProject(idx, {
                                  budgetModFileNumber: e.target.value,
                                })
                              }
                            />
                          </div>

                          <div className="md:col-span-2">
                            <div className="mb-1 flex items-center justify-between">
                              <label className="block text-[11px] font-medium text-slate-600">
                                Aplicación Presupuestaria de Gastos (máx. 12 caract.)
                              </label>
                              <span className="font-mono text-[10px] text-slate-400">
                                {p.expenseBudgetApp.length}/12
                              </span>
                            </div>
                            <Input
                              value={p.expenseBudgetApp}
                              maxLength={12}
                              onChange={(e) =>
                                updateProject(idx, {
                                  expenseBudgetApp: e.target.value.slice(0, 12),
                                })
                              }
                              placeholder="Ej: 342.62200"
                              className="font-mono text-xs"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-2 md:col-span-2">
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                                Presupuesto total (€) *
                              </label>
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                value={p.totalBudget}
                                onChange={(e) =>
                                  updateProject(idx, {
                                    totalBudget: Number(e.target.value) || 0,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                                Fondos propios (€)
                              </label>
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                value={p.ownFundsAmount}
                                onChange={(e) =>
                                  updateProject(idx, {
                                    ownFundsAmount: Number(e.target.value) || 0,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                                Estado
                              </label>
                              <select
                                value={p.status}
                                onChange={(e) =>
                                  updateProject(idx, {
                                    status: e.target.value as ProjectStatusType,
                                  })
                                }
                                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                              >
                                <option value="PLANIFICADO">Planificado</option>
                                <option value="EN_CURSO">En Curso</option>
                                <option value="FINALIZADO">Finalizado</option>
                              </select>
                            </div>
                          </div>

                          {/* Vinculación con Subvención */}
                          <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
                            <div className="sm:col-span-2">
                              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                                Vincular financiación a subvención
                              </label>
                              <select
                                value={linkValue}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (!val) {
                                    updateProject(idx, {
                                      linkedNewGrantIndex: null,
                                      linkedExistingGrantId: null,
                                      allocatedAmount: 0,
                                    });
                                  } else if (val.startsWith("new:")) {
                                    const newIdx = Number(val.slice(4));
                                    updateProject(idx, {
                                      linkedNewGrantIndex: newIdx,
                                      linkedExistingGrantId: null,
                                      allocatedAmount:
                                        p.allocatedAmount > 0
                                          ? p.allocatedAmount
                                          : Math.max(
                                              0,
                                              p.totalBudget - p.ownFundsAmount
                                            ),
                                    });
                                  } else if (val.startsWith("existing:")) {
                                    updateProject(idx, {
                                      linkedNewGrantIndex: null,
                                      linkedExistingGrantId: val.slice(9),
                                      allocatedAmount:
                                        p.allocatedAmount > 0
                                          ? p.allocatedAmount
                                          : Math.max(
                                              0,
                                              p.totalBudget - p.ownFundsAmount
                                            ),
                                    });
                                  }
                                }}
                                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                              >
                                <option value="">Sin cambio / sin vinculación</option>
                                {grants.map((gItem, gIdx) =>
                                  gItem.include ? (
                                    <option key={`new-${gIdx}`} value={`new:${gIdx}`}>
                                      [De este PDF] #{gIdx + 1}: {gItem.title || "Sin título"} (
                                      {formatCurrency(gItem.totalAmount)})
                                    </option>
                                  ) : null
                                )}
                                {existingGrants.map((eg) => (
                                  <option key={`ex-${eg.id}`} value={`existing:${eg.id}`}>
                                    [Existente] {eg.title} (Disp:{" "}
                                    {formatCurrency(eg.availableAmount)})
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                                Importe subvención (€)
                              </label>
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                disabled={!linkValue}
                                value={p.allocatedAmount}
                                onChange={(e) =>
                                  updateProject(idx, {
                                    allocatedAmount: Number(e.target.value) || 0,
                                  })
                                }
                              />
                            </div>
                          </div>

                          <div className="md:col-span-2 rounded-lg border border-teal-200/90 bg-teal-50/50 p-2.5 space-y-2">
                            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-teal-950">
                              <input
                                type="checkbox"
                                checked={Boolean(p.contractAwarded)}
                                onChange={(e) =>
                                  updateProject(idx, {
                                    contractAwarded: e.target.checked,
                                    awardAmount:
                                      e.target.checked && !p.awardAmount
                                        ? p.totalBudget
                                        : p.awardAmount,
                                  })
                                }
                                className="h-4 w-4 rounded border-teal-400 accent-teal-600"
                              />
                              <Award className="h-3.5 w-3.5 text-teal-700" />
                              <span>Contrato adjudicado (se reflejará en el Bloc de Notas y Seguimiento)</span>
                            </label>

                            {p.contractAwarded && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-1">
                                <div className="lg:col-span-2">
                                  <label className="mb-0.5 block text-[10px] font-medium text-teal-900">
                                    Adjudicatario / Contratista
                                  </label>
                                  <Input
                                    value={p.contractorName}
                                    onChange={(e) =>
                                      updateProject(idx, {
                                        contractorName: e.target.value,
                                      })
                                    }
                                    placeholder="Empresa adjudicataria"
                                    className="h-8 bg-white text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="mb-0.5 block text-[10px] font-medium text-teal-900">
                                    CIF / NIF
                                  </label>
                                  <Input
                                    value={p.contractorCif}
                                    onChange={(e) =>
                                      updateProject(idx, {
                                        contractorCif: e.target.value,
                                      })
                                    }
                                    placeholder="B13..."
                                    className="h-8 bg-white font-mono text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="mb-0.5 block text-[10px] font-medium text-teal-900">
                                    Importe adj. (€)
                                  </label>
                                  <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={p.awardAmount ?? ""}
                                    onChange={(e) =>
                                      updateProject(idx, {
                                        awardAmount: Number(e.target.value) || 0,
                                      })
                                    }
                                    className="h-8 bg-white font-mono text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="mb-0.5 block text-[10px] font-medium text-teal-900">
                                    Fecha adj.
                                  </label>
                                  <Input
                                    type="date"
                                    value={p.awardDate}
                                    onChange={(e) =>
                                      updateProject(idx, {
                                        awardDate: e.target.value,
                                      })
                                    }
                                    className="h-8 bg-white text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-2 lg:col-span-5">
                                  <label className="mb-0.5 block text-[10px] font-medium text-teal-900">
                                    Decreto / Resolución de adjudicación
                                  </label>
                                  <Input
                                    value={p.awardResolutionNumber}
                                    onChange={(e) =>
                                      updateProject(idx, {
                                        awardResolutionNumber: e.target.value,
                                      })
                                    }
                                    placeholder="Ej. Decreto 2026-0946"
                                    className="h-8 bg-white text-xs"
                                  />
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="md:col-span-2">
                            <label className="mb-1 block text-[11px] font-medium text-slate-600">
                              Notas a añadir al expediente (se anexan sin borrar las anteriores)
                            </label>
                            <Textarea
                              rows={2}
                              value={p.notes}
                              onChange={(e) =>
                                updateProject(idx, { notes: e.target.value })
                              }
                              className="text-xs"
                            />
                          </div>
                        </div>
                      ) : (
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-600">
                            Nota opcional a añadir al expediente al adjuntar el PDF
                          </label>
                          <Textarea
                            rows={2}
                            value={p.notes}
                            onChange={(e) =>
                              updateProject(idx, { notes: e.target.value })
                            }
                            className="text-xs"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloque 3 (opcional): Adjuntar adicionalmente a otro expediente ya existente */}
          {(existingGrants.length > 0 || existingProjects.length > 0) && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2">
              <p className="text-[11px] font-semibold text-slate-700">
                Adjuntar también este PDF a otro expediente ya existente (opcional)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {existingGrants.length > 0 && (
                  <select
                    value={attachGrantId}
                    onChange={(e) => setAttachGrantId(e.target.value)}
                    className="flex h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                  >
                    <option value="">Ninguna subvención adicional</option>
                    {existingGrants.map((eg) => (
                      <option key={eg.id} value={eg.id}>
                        Subvención: {eg.title}
                      </option>
                    ))}
                  </select>
                )}
                {existingProjects.length > 0 && (
                  <select
                    value={attachProjectId}
                    onChange={(e) => setAttachProjectId(e.target.value)}
                    className="flex h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                  >
                    <option value="">Ningún proyecto adicional</option>
                    {existingProjects.map((ep) => (
                      <option key={ep.id} value={ep.id}>
                        Proyecto: {ep.name} ({ep.adminFileNumber})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {/* Barra inferior de confirmación */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-2 text-[11px]">
              {pendingAuthorizationsCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  Falta autorizar {pendingAuthorizationsCount} modificación(es)
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-slate-500">
                  <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                  El PDF quedará archivado en todos los expedientes creados o actualizados.
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isCommitting}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleCommit}
                disabled={isCommitting || pendingAuthorizationsCount > 0}
              >
                {isCommitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Guardando cambios...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {hasAnyUpdate
                      ? "Aplicar Cambios Autorizados y Adjuntar PDF"
                      : "Guardar Registros y Adjuntar PDF"}
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

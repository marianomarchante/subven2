"use client";

import * as React from "react";
import {
  AlertCircle,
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
  ProjectDTO,
  ProjectStatusType,
} from "@/types/domain";
import { formatCurrency } from "@/lib/utils";

interface PdfImportModalProps {
  open: boolean;
  onClose: () => void;
  existingGrants: GrantDTO[];
  existingProjects: ProjectDTO[];
  onCommitted: (
    dashboardData: DashboardInitialData,
    createdSummary: {
      grantsCount: number;
      projectsCount: number;
      firstGrantId?: string;
      firstProjectId?: string;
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
    desc: "Detecta subvenciones, proyectos o ambos",
  },
  {
    id: "GRANT",
    label: "Solo Subvenciones",
    desc: "Resoluciones o convocatorias de ayudas",
  },
  {
    id: "PROJECT",
    label: "Solo Proyectos",
    desc: "Memorias, contratos o expedientes de gasto",
  },
  {
    id: "BOTH",
    label: "Subvenciones y Proyectos",
    desc: "Extrae ambos y los vincula entre sí",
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

const TARGET_ENTITY_STORAGE_KEY = "sigesub-pdf-target-entity";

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
  const [targetEntity, setTargetEntity] = React.useState("");
  const [isDraggingOver, setIsDraggingOver] = React.useState(false);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(TARGET_ENTITY_STORAGE_KEY);
      if (saved) setTargetEntity(saved);
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }, []);

  const handleTargetEntityChange = (val: string) => {
    setTargetEntity(val);
    try {
      if (val.trim()) {
        window.localStorage.setItem(TARGET_ENTITY_STORAGE_KEY, val);
      } else {
        window.localStorage.removeItem(TARGET_ENTITY_STORAGE_KEY);
      }
    } catch {
      // Ignorar
    }
  };

  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [isCommitting, setIsCommitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Datos revisables tras análisis con Gemini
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
      if (targetEntity.trim()) {
        formData.append("targetEntity", targetEntity.trim());
      }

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
    // Reajustar referencias de proyectos a subvenciones recién creadas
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
        title: "",
        grantingBody: "",
        totalAmount: 0,
        resolutionDate: getTodayIso(),
        justificationDeadline: getNextYearIso(),
        status: "CONCEDIDA",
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
        name: "",
        description: "",
        totalBudget: 0,
        ownFundsAmount: 0,
        adminFileNumber: "PENDIENTE",
        budgetModFileNumber: "PENDIENTE",
        status: "PLANIFICADO",
        linkedNewGrantIndex: grants.length > 0 ? 0 : null,
        linkedExistingGrantId: null,
        allocatedAmount: 0,
        notes: "",
      },
    ]);
  };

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
        throw new Error(data.error || "Error al guardar los registros en la base de datos.");
      }

      onCommitted(data.dashboardData as DashboardInitialData, {
        grantsCount: Array.isArray(data.createdGrantIds) ? data.createdGrantIds.length : 0,
        projectsCount: Array.isArray(data.createdProjectIds) ? data.createdProjectIds.length : 0,
        firstGrantId: data.createdGrantIds?.[0],
        firstProjectId: data.createdProjectIds?.[0],
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron guardar los registros extraídos."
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
      description="Sube una resolución, decreto o memoria en PDF: Gemini extraerá los datos para generar subvenciones y/o proyectos y archivará el PDF en el expediente."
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
          {/* Selector de modo */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              ¿Qué registros deseas extraer del PDF?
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

          {/* Filtro de entidad / ayuntamiento destinatario */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="pdf-target-entity"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <Building2 className="h-3.5 w-3.5 text-slate-500" />
                Entidad / Ayuntamiento beneficiario (opcional)
              </label>
              <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                Detección automática del destinatario activa
              </span>
            </div>
            <Input
              id="pdf-target-entity"
              value={targetEntity}
              onChange={(e) => handleTargetEntityChange(e.target.value)}
              disabled={isAnalyzing}
              placeholder="Dejar vacío para detectar del destinatario del PDF (ej. Ayuntamiento de Villarta de San Juan, P1309700A)"
              className="bg-white text-xs"
            />
            <p className="text-[10px] text-slate-500 leading-snug">
              En resoluciones colectivas o boletines (Diputación, BOP, BOE) con múltiples municipios, la IA filtrará exclusivamente los registros e importes de esta entidad. Si la indicas aquí, se recordará para futuras importaciones (útil para publicaciones del BOP/BOE sin destinatario en cabecera).
            </p>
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
                  Admite resoluciones de concesión, bases reguladoras, decretos, memorias valoradas o pliegos (también escaneados). Máximo 20 MB.
                </p>
              </>
            )}
          </div>

          {isAnalyzing && (
            <div className="flex items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50/80 p-3.5 text-xs text-indigo-900">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" />
              <div>
                <p className="font-semibold">
                  Analizando el documento con Google Gemini...
                </p>
                <p className="text-[11px] text-indigo-700 mt-0.5">
                  Extrayendo organismos otorgantes, importes, plazos, números de expediente y proyectos. Puede tardar unos segundos según el número de páginas.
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
                  Resumen ejecutivo detectado (se archivará junto al PDF)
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

          {/* Bloque 1: Subvenciones extraídas */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-slate-700" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Subvenciones a crear ({activeGrantsCount})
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
                No se han detectado nuevas subvenciones en este PDF. Puedes añadir una manualmente si lo necesitas.
              </p>
            ) : (
              <div className="space-y-3">
                {grants.map((g, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl border p-3.5 space-y-3 transition-opacity ${
                      g.include
                        ? "border-slate-200 bg-white shadow-2xs"
                        : "border-slate-200 bg-slate-50/70 opacity-60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={g.include}
                          onChange={(e) => updateGrant(idx, { include: e.target.checked })}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <span>Subvención #{idx + 1}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeGrant(idx)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Descartar esta subvención"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="md:col-span-2">
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">
                          Título de la subvención *
                        </label>
                        <Input
                          value={g.title}
                          onChange={(e) => updateGrant(idx, { title: e.target.value })}
                          placeholder="Denominación oficial de la subvención"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">
                          Administración / Organismo otorgante *
                        </label>
                        <Input
                          value={g.grantingBody}
                          onChange={(e) => updateGrant(idx, { grantingBody: e.target.value })}
                          placeholder="Ministerio, Consejería, Diputación..."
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
                              updateGrant(idx, { totalAmount: Number(e.target.value) || 0 })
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
                              updateGrant(idx, { status: e.target.value as GrantStatusType })
                            }
                            className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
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
                            updateGrant(idx, { justificationDeadline: e.target.value })
                          }
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">
                          Notas de seguimiento (se guardarán en el bloc de la subvención)
                        </label>
                        <Textarea
                          rows={2}
                          value={g.notes}
                          onChange={(e) => updateGrant(idx, { notes: e.target.value })}
                          placeholder="Código BDNS, condiciones, plazos intermedios..."
                          className="text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bloque 2: Proyectos / Expedientes extraídos */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderKanban className="h-4 w-4 text-slate-700" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Proyectos y Expedientes a crear ({activeProjectsCount})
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
                No se han detectado nuevos proyectos en este PDF. Puedes añadir uno manualmente si lo deseas.
              </p>
            ) : (
              <div className="space-y-3">
                {projects.map((p, idx) => {
                  const linkValue =
                    p.linkedNewGrantIndex !== null
                      ? `new:${p.linkedNewGrantIndex}`
                      : p.linkedExistingGrantId
                      ? `existing:${p.linkedExistingGrantId}`
                      : "";
                  const covered =
                    Math.round(((p.allocatedAmount || 0) + (p.ownFundsAmount || 0)) * 100) / 100;
                  const diff = Math.round((p.totalBudget - covered) * 100) / 100;
                  const balanced = p.totalBudget > 0 && Math.abs(diff) < 0.01;

                  return (
                    <div
                      key={idx}
                      className={`rounded-xl border p-3.5 space-y-3 transition-opacity ${
                        p.include
                          ? "border-slate-200 bg-white shadow-2xs"
                          : "border-slate-200 bg-slate-50/70 opacity-60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div className="flex items-center gap-2">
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
                          {p.include && (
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
                        <button
                          type="button"
                          onClick={() => removeProject(idx)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Descartar este proyecto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="md:col-span-2">
                          <label className="mb-1 block text-[11px] font-medium text-slate-600">
                            Nombre del proyecto *
                          </label>
                          <Input
                            value={p.name}
                            onChange={(e) => updateProject(idx, { name: e.target.value })}
                            placeholder="Nombre de la obra, suministro o servicio"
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
                              updateProject(idx, { description: e.target.value })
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
                              updateProject(idx, { adminFileNumber: e.target.value })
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
                              updateProject(idx, { budgetModFileNumber: e.target.value })
                            }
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
                              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                            >
                              <option value="PLANIFICADO">Planificado</option>
                              <option value="EN_CURSO">En Curso</option>
                              <option value="FINALIZADO">Finalizado</option>
                            </select>
                          </div>
                        </div>

                        {/* Vinculación con Subvención (nueva del PDF o existente) */}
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
                                        : Math.max(0, p.totalBudget - p.ownFundsAmount),
                                  });
                                } else if (val.startsWith("existing:")) {
                                  updateProject(idx, {
                                    linkedNewGrantIndex: null,
                                    linkedExistingGrantId: val.slice(9),
                                    allocatedAmount:
                                      p.allocatedAmount > 0
                                        ? p.allocatedAmount
                                        : Math.max(0, p.totalBudget - p.ownFundsAmount),
                                  });
                                }
                              }}
                              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-400 focus:outline-none"
                            >
                              <option value="">Sin subvención vinculada</option>
                              {grants.map((gItem, gIdx) =>
                                gItem.include ? (
                                  <option key={`new-${gIdx}`} value={`new:${gIdx}`}>
                                    [Nueva del PDF] #{gIdx + 1}: {gItem.title || "Sin título"} (
                                    {formatCurrency(gItem.totalAmount)})
                                  </option>
                                ) : null
                              )}
                              {existingGrants.map((eg) => (
                                <option key={`ex-${eg.id}`} value={`existing:${eg.id}`}>
                                  [Existente] {eg.title} (Disp: {formatCurrency(eg.availableAmount)})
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

                        <div className="md:col-span-2">
                          <label className="mb-1 block text-[11px] font-medium text-slate-600">
                            Notas del expediente (opcional)
                          </label>
                          <Textarea
                            rows={2}
                            value={p.notes}
                            onChange={(e) => updateProject(idx, { notes: e.target.value })}
                            placeholder="Contratista, hitos, partida presupuestaria..."
                            className="text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloque 3 (opcional): Adjuntar también a un expediente existente */}
          {(existingGrants.length > 0 || existingProjects.length > 0) && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2">
              <p className="text-[11px] font-semibold text-slate-700">
                Adjuntar también este PDF a un expediente ya existente (opcional)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {existingGrants.length > 0 && (
                  <select
                    value={attachGrantId}
                    onChange={(e) => setAttachGrantId(e.target.value)}
                    className="flex h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                  >
                    <option value="">Ninguna subvención existente</option>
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
                    <option value="">Ningún proyecto existente</option>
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
            <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Paperclip className="h-3.5 w-3.5 text-slate-400" />
              El PDF quedará incorporado a todos los registros creados/seleccionados.
            </p>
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
                disabled={isCommitting}
              >
                {isCommitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Guardando y adjuntando...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Crear Registros y Adjuntar PDF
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

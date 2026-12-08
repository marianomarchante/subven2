"use client";

import * as React from "react";
import {
  Award,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  Globe,
  Landmark,
  Loader2,
  NotebookPen,
  Paperclip,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { DocumentDTO, GrantDTO, NoteDTO, ProjectDTO } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  getAwardIndicatorTooltip,
  getBudgetModIndicatorTooltip,
  hasGeneratedBudgetModExpediente,
} from "@/lib/project-indicators";

interface NotesColumnProps {
  notes: NoteDTO[];
  projects?: ProjectDTO[];
  activeContext: {
    type: "GENERAL" | "GRANT" | "PROJECT";
    grant?: GrantDTO | null;
    project?: ProjectDTO | null;
  };
  onSwitchToGeneral: () => void;
  onSaveNote: (payload: {
    content: string;
    grantId: string | null;
    projectId: string | null;
  }) => Promise<{ success: boolean; updatedAt?: string; error?: string }>;
  onAttachDocument?: (payload: {
    file: File;
    grantId: string | null;
    projectId: string | null;
  }) => Promise<{ success: boolean; error?: string }>;
  onDeleteDocument?: (payload: {
    documentId: string;
    grantId: string | null;
    projectId: string | null;
  }) => Promise<{ success: boolean; error?: string }>;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function NotesColumn({
  notes,
  projects = [],
  activeContext,
  onSwitchToGeneral,
  onSaveNote,
  onAttachDocument,
  onDeleteDocument,
}: NotesColumnProps) {
  const attachInputRef = React.useRef<HTMLInputElement>(null);
  const [isDocsExpanded, setIsDocsExpanded] = React.useState(false);
  const [isUploadingDoc, setIsUploadingDoc] = React.useState(false);
  const [deletingDocId, setDeletingDocId] = React.useState<string | null>(null);
  const [docError, setDocError] = React.useState<string | null>(null);

  const activeDocuments: DocumentDTO[] =
    activeContext.type === "GRANT" && activeContext.grant
      ? activeContext.grant.documents ?? []
      : activeContext.type === "PROJECT" && activeContext.project
      ? activeContext.project.documents ?? []
      : [];

  const awardedGrantProjects = React.useMemo(() => {
    if (activeContext.type !== "GRANT" || !activeContext.grant) return [];
    const grantId = activeContext.grant.id;
    return projects.filter(
      (p) =>
        p.contractAwarded && p.allocations.some((a) => a.grantId === grantId)
    );
  }, [activeContext, projects]);
  const currentGrantId =
    activeContext.type === "GRANT" && activeContext.grant
      ? activeContext.grant.id
      : null;
  const currentProjectId =
    activeContext.type === "PROJECT" && activeContext.project
      ? activeContext.project.id
      : null;

  const matchingNote = React.useMemo(() => {
    return notes.find(
      (n) =>
        (n.grantId ?? null) === currentGrantId &&
        (n.projectId ?? null) === currentProjectId
    );
  }, [notes, currentGrantId, currentProjectId]);

  const [content, setContent] = React.useState(matchingNote?.content ?? "");
  const [saveState, setSaveState] = React.useState<
    "IDLE" | "TYPING" | "SAVING" | "SAVED" | "ERROR"
  >("IDLE");
  const [lastSavedTime, setLastSavedTime] = React.useState<string | null>(
    matchingNote?.updatedAt ?? null
  );

  const contextKey = `${activeContext.type}:${currentGrantId ?? "none"}:${
    currentProjectId ?? "none"
  }`;
  const lastContextKeyRef = React.useRef(contextKey);

  React.useEffect(() => {
    if (lastContextKeyRef.current !== contextKey) {
      lastContextKeyRef.current = contextKey;
      setContent(matchingNote?.content ?? "");
      setLastSavedTime(matchingNote?.updatedAt ?? null);
      setSaveState("IDLE");
      setIsDocsExpanded(false);
    }
  }, [contextKey, matchingNote]);

  // Autoguardado con debounce de 1 segundo (1000ms)
  React.useEffect(() => {
    if (saveState !== "TYPING") return;

    const timer = setTimeout(async () => {
      setSaveState("SAVING");
      const res = await onSaveNote({
        content,
        grantId: currentGrantId,
        projectId: currentProjectId,
      });
      if (res.success) {
        setSaveState("SAVED");
        setLastSavedTime(res.updatedAt ?? new Date().toISOString());
      } else {
        setSaveState("ERROR");
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [content, saveState, currentGrantId, currentProjectId, onSaveNote]);

  const handleManualSave = async () => {
    setSaveState("SAVING");
    const res = await onSaveNote({
      content,
      grantId: currentGrantId,
      projectId: currentProjectId,
    });
    if (res.success) {
      setSaveState("SAVED");
      setLastSavedTime(res.updatedAt ?? new Date().toISOString());
    } else {
      setSaveState("ERROR");
    }
  };

  const formattedTime = React.useMemo(() => {
    if (!lastSavedTime) return null;
    const d = new Date(lastSavedTime);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleTimeString("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }, [lastSavedTime]);

  return (
    <aside
      aria-label="Columna Derecha de Bloc de Notas Contextual"
      className="pastel-col-notes flex h-full w-full lg:w-[25%] flex-col overflow-hidden transition-colors duration-200"
    >
      {/* Cabecera Contextual del Panel de Notas */}
      <div className="pastel-col-header shrink-0 border-b px-4 py-3 space-y-2 transition-colors duration-200">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <NotebookPen className="h-4 w-4 text-slate-700" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Bloc de Notas y Seguimiento
            </h2>
          </div>

          {activeContext.type !== "GENERAL" && (
            <button
              type="button"
              onClick={onSwitchToGeneral}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              title="Cambiar al bloc de notas general del organismo"
            >
              <Globe className="h-3 w-3" />
              Notas Generales
            </button>
          )}
        </div>

        {/* Indicador Contextual de Vinculación */}
        <div
          className={`rounded-lg border p-2.5 text-xs transition-colors ${
            activeContext.type === "GENERAL"
              ? "pastel-subtle-box text-slate-800"
              : activeContext.type === "GRANT"
              ? "pastel-accent-pill"
              : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[11px] uppercase tracking-wide">
              {activeContext.type === "GENERAL" && (
                <>
                  <Globe className="h-3.5 w-3.5 text-slate-600" />
                  Notas Generales del Organismo
                </>
              )}
              {activeContext.type === "GRANT" && (
                <>
                  <Landmark className="h-3.5 w-3.5" />
                  Nota de Subvención Seleccionada
                </>
              )}
              {activeContext.type === "PROJECT" && (
                <>
                  <FolderKanban className="h-3.5 w-3.5 text-emerald-700" />
                  Nota de Proyecto Seleccionado
                </>
              )}
            </span>

            <Badge
              variant={
                activeContext.type === "GENERAL"
                  ? "secondary"
                  : activeContext.type === "GRANT"
                  ? "info"
                  : "success"
              }
              className="text-[10px]"
            >
              {activeContext.type === "GENERAL"
                ? "Global"
                : activeContext.type === "GRANT"
                ? "Subvención"
                : "Expediente"}
            </Badge>
          </div>

          {activeContext.type === "GRANT" && activeContext.grant && (
            <p className="mt-1 font-medium line-clamp-2 text-[11px]">
              {activeContext.grant.title}
            </p>
          )}

          {activeContext.type === "PROJECT" && activeContext.project && (
            <div className="mt-1 space-y-0.5">
              <div className="flex items-center justify-between gap-1.5">
                <p className="min-w-0 flex-1 font-medium text-slate-900 line-clamp-1 text-[11px]">
                  {activeContext.project.name}
                </p>
                <div className="flex shrink-0 items-center gap-1">
                  {activeContext.project.contractAwarded && (
                    <span
                      className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full border-[1.5px] border-emerald-600 bg-emerald-100 text-[9px] font-extrabold leading-none text-emerald-800"
                      title={getAwardIndicatorTooltip(activeContext.project)}
                      aria-label="Contrato adjudicado"
                    >
                      A
                    </span>
                  )}
                  {hasGeneratedBudgetModExpediente(activeContext.project) && (
                    <span
                      className="inline-flex h-4.5 w-4.5 items-center justify-center rounded-full border-[1.5px] border-indigo-600 bg-indigo-100 text-[9px] font-extrabold leading-none text-indigo-800"
                      title={getBudgetModIndicatorTooltip(activeContext.project)}
                      aria-label="Expediente de generación de crédito generado"
                    >
                      G
                    </span>
                  )}
                </div>
              </div>
              <p className="font-mono text-[10px] text-emerald-800">
                {activeContext.project.adminFileNumber} ·{" "}
                {activeContext.project.budgetModFileNumber}
              </p>
            </div>
          )}

          {activeContext.type === "GENERAL" && (
            <p className="mt-0.5 text-[11px] text-slate-500">
              Seleccione cualquier subvención o proyecto para ver sus anotaciones específicas.
            </p>
          )}
        </div>
      </div>

      {/* Seguimiento de Adjudicación de Contrato */}
      {activeContext.type === "PROJECT" &&
        activeContext.project?.contractAwarded && (
          <div className="shrink-0 border-b border-emerald-200/90 bg-emerald-50/90 px-3 py-2.5 text-[11px] text-emerald-950">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-800">
                <Award className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                Contrato Adjudicado
              </span>
              {activeContext.project.awardResolutionNumber && (
                <span className="rounded bg-white/90 border border-emerald-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-900">
                  {activeContext.project.awardResolutionNumber}
                </span>
              )}
            </div>
            {activeContext.project.contractorName && (
              <p className="mt-1 font-semibold text-emerald-950 leading-snug">
                {activeContext.project.contractorName}
                {activeContext.project.contractorCif && (
                  <span className="ml-1.5 font-mono text-[10px] font-normal text-emerald-800">
                    ({activeContext.project.contractorCif})
                  </span>
                )}
              </p>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-emerald-800">
              {activeContext.project.awardAmount !== null && (
                <span>
                  Importe:{" "}
                  <strong className="font-mono text-emerald-950">
                    {formatCurrency(activeContext.project.awardAmount)}
                  </strong>
                </span>
              )}
              {activeContext.project.awardDate && (
                <span>
                  Fecha:{" "}
                  <strong className="text-emerald-950">
                    {formatDate(activeContext.project.awardDate)}
                  </strong>
                </span>
              )}
            </div>
          </div>
        )}

      {activeContext.type === "GRANT" && awardedGrantProjects.length > 0 && (
        <div className="shrink-0 border-b border-emerald-200/90 bg-emerald-50/80 px-3 py-2 text-[11px] text-emerald-950 space-y-1">
          <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[10px] text-emerald-800">
            <Award className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            Contratos Adjudicados ({awardedGrantProjects.length})
          </div>
          <div className="space-y-1">
            {awardedGrantProjects.map((ap) => (
              <div
                key={ap.id}
                className="rounded border border-emerald-200/80 bg-white/85 px-2 py-1 text-[10px] leading-snug"
              >
                <p className="font-semibold text-slate-800 truncate">{ap.name}</p>
                <p className="text-emerald-800 truncate">
                  {ap.contractorName || "Contratista adjudicatario"}
                  {ap.awardAmount !== null
                    ? ` · ${formatCurrency(ap.awardAmount)}`
                    : ""}
                  {ap.awardResolutionNumber
                    ? ` · ${ap.awardResolutionNumber}`
                    : ""}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Documentación PDF Adjunta al Expediente/Subvención (minimizada por defecto y desplegable) */}
      {activeContext.type !== "GENERAL" && (
        <div className="shrink-0 border-b border-slate-200/70 bg-white/60 px-3 py-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsDocsExpanded((prev) => !prev)}
              aria-expanded={isDocsExpanded}
              className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md py-0.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-700 hover:text-slate-900 transition-colors"
              title={
                isDocsExpanded
                  ? "Minimizar lista de documentos PDF"
                  : "Desplegar lista de documentos PDF"
              }
            >
              {isDocsExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              )}
              <Paperclip className="h-3.5 w-3.5 shrink-0 text-rose-600" />
              <span className="truncate">
                Documentos PDF ({activeDocuments.length})
              </span>
              <span className="ml-auto text-[10px] font-medium normal-case tracking-normal text-slate-400">
                {isDocsExpanded ? "Ocultar" : "Desplegar"}
              </span>
            </button>

            {onAttachDocument && (
              <>
                <input
                  ref={attachInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setDocError(null);
                    setIsUploadingDoc(true);
                    try {
                      const res = await onAttachDocument({
                        file,
                        grantId: currentGrantId,
                        projectId: currentProjectId,
                      });
                      if (!res.success && res.error) {
                        setDocError(res.error);
                      } else if (res.success) {
                        setIsDocsExpanded(true);
                      }
                    } finally {
                      setIsUploadingDoc(false);
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={isUploadingDoc}
                  onClick={(e) => {
                    e.stopPropagation();
                    attachInputRef.current?.click();
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  title="Adjuntar otro PDF a este expediente"
                >
                  {isUploadingDoc ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Plus className="h-3 w-3" />
                  )}
                  Adjuntar PDF
                </button>
              </>
            )}
          </div>

          {docError && (
            <p className="rounded bg-rose-50 px-2 py-1 text-[10px] text-rose-700 border border-rose-200">
              {docError}
            </p>
          )}

          {isDocsExpanded && (
            activeDocuments.length === 0 ? (
              <p className="text-[11px] text-slate-400 italic">
                Sin documentos PDF adjuntos en este expediente.
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                {activeDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="min-w-0 flex-1">
                      <a
                        href={`/api/documents/${doc.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 font-medium text-slate-800 hover:text-rose-700"
                        title={doc.aiSummary || doc.originalName}
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                        <span className="truncate">{doc.originalName}</span>
                      </a>
                      <p className="mt-0.5 text-[10px] text-slate-400 truncate">
                        {formatFileSize(doc.sizeBytes)}
                        {doc.aiSummary ? ` · ${doc.aiSummary}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <a
                        href={`/api/documents/${doc.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="Abrir PDF en nueva pestaña"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href={`/api/documents/${doc.id}?download=1`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="Descargar PDF"
                      >
                        <Download className="h-3 w-3" />
                      </a>
                      {onDeleteDocument && (
                        <button
                          type="button"
                          disabled={deletingDocId === doc.id}
                          onClick={async () => {
                            const ok = window.confirm(
                              `¿Desea quitar "${doc.originalName}" de este expediente?`
                            );
                            if (!ok) return;
                            setDeletingDocId(doc.id);
                            try {
                              await onDeleteDocument({
                                documentId: doc.id,
                                grantId: currentGrantId,
                                projectId: currentProjectId,
                              });
                            } finally {
                              setDeletingDocId(null);
                            }
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                          title="Quitar PDF de este expediente"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      )}

      {/* Área de Edición en Tiempo Real */}
      <div className="flex-1 flex flex-col p-3 overflow-hidden">
        <textarea
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            setSaveState("TYPING");
          }}
          placeholder={
            activeContext.type === "GENERAL"
              ? "Escriba recordatorios de fiscalización, hitos COFFEE-MRR, acuerdos de Junta de Gobierno o notas generales..."
              : activeContext.type === "GRANT"
              ? "Anote requerimientos de justificación, subsanaciones, hitos o condiciones particulares de esta subvención..."
              : "Anote incidencias del expediente de contratación, certificaciones de obra, facturas o reparos de Intervención..."
          }
          className="pastel-notepad flex-1 w-full resize-none rounded-xl border p-3.5 text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none font-sans shadow-2xs transition-colors"
        />

        {/* Barra Inferior de Estado de Autoguardado + Botón Explícito */}
        <div className="mt-2.5 flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            {saveState === "TYPING" && (
              <>
                <Clock className="h-3.5 w-3.5 text-amber-500" />
                <span>Pendiente de autoguardado (1s)...</span>
              </>
            )}
            {saveState === "SAVING" && (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
                <span className="text-sky-700 font-medium">Sincronizando nota...</span>
              </>
            )}
            {saveState === "SAVED" && (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-emerald-700 font-medium">
                  Guardado {formattedTime ? `a las ${formattedTime}` : ""}
                </span>
              </>
            )}
            {saveState === "IDLE" && (
              <>
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                <span>
                  {formattedTime
                    ? `Última actualización: ${formattedTime}`
                    : "Autoguardado activo (1s)"}
                </span>
              </>
            )}
            {saveState === "ERROR" && (
              <span className="text-rose-600 font-medium">
                Modo local activo (sin conexión BD)
              </span>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleManualSave}
            disabled={saveState === "SAVING"}
            className="h-7 px-2.5 text-xs"
          >
            <Save className="h-3 w-3" />
            Guardar nota
          </Button>
        </div>
      </div>
    </aside>
  );
}

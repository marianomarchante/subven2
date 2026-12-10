"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  FolderKanban,
  Globe,
  Info,
  Landmark,
  Loader2,
  NotebookPen,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import {
  AlertDTO,
  AlertSeverityType,
  DocumentDTO,
  GrantDTO,
  NoteDTO,
  ProjectDTO,
  UpsertAlertInput,
} from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  getAwardIndicatorTooltip,
  getBudgetModIndicatorTooltip,
  hasGeneratedBudgetModExpediente,
} from "@/lib/project-indicators";
import {
  ALERT_SEVERITY_META,
  ALERT_SEVERITY_ORDER,
  getActiveAlerts,
  getHighestAlertSeverity,
  sortAlerts,
} from "@/lib/alerts";

interface NotesColumnProps {
  notes: NoteDTO[];
  grants?: GrantDTO[];
  projects?: ProjectDTO[];
  canEdit: boolean;
  activeContext: {
    type: "GENERAL" | "GRANT" | "PROJECT";
    grant?: GrantDTO | null;
    project?: ProjectDTO | null;
  };
  onSwitchToGeneral: () => void;
  onSelectGrant?: (grantId: string) => void;
  onSelectProject?: (projectId: string) => void;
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
  onUpsertAlert?: (
    payload: UpsertAlertInput
  ) => Promise<{ success: boolean; error?: string }>;
  onToggleAlertResolved?: (payload: {
    alertId: string;
    isResolved: boolean;
    grantId: string | null;
    projectId: string | null;
  }) => Promise<{ success: boolean; error?: string }>;
  onDeleteAlert?: (payload: {
    alertId: string;
    grantId: string | null;
    projectId: string | null;
  }) => Promise<{ success: boolean; error?: string }>;
}

const ALERT_SEVERITY_OPTIONS: { value: AlertSeverityType; label: string }[] = [
  { value: "CRITICAL", label: "Urgente" },
  { value: "WARNING", label: "Aviso" },
  { value: "INFO", label: "Info" },
];

function SeverityIcon({
  severity,
  className = "h-3.5 w-3.5 shrink-0",
}: {
  severity: AlertSeverityType;
  className?: string;
}) {
  if (severity === "CRITICAL") {
    return <AlertCircle className={`${className} text-rose-600`} />;
  }
  if (severity === "WARNING") {
    return <AlertTriangle className={`${className} text-amber-600`} />;
  }
  return <Info className={`${className} text-sky-600`} />;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function NotesColumn({
  notes,
  grants = [],
  projects = [],
  canEdit,
  activeContext,
  onSwitchToGeneral,
  onSelectGrant,
  onSelectProject,
  onSaveNote,
  onAttachDocument,
  onDeleteDocument,
  onUpsertAlert,
  onToggleAlertResolved,
  onDeleteAlert,
}: NotesColumnProps) {
  const attachInputRef = React.useRef<HTMLInputElement>(null);
  const [isDocsExpanded, setIsDocsExpanded] = React.useState(false);
  const [isUploadingDoc, setIsUploadingDoc] = React.useState(false);
  const [deletingDocId, setDeletingDocId] = React.useState<string | null>(null);
  const [docError, setDocError] = React.useState<string | null>(null);

  // Estado del panel de alertas
  const [isAlertsExpanded, setIsAlertsExpanded] = React.useState(true);
  const [showResolvedAlerts, setShowResolvedAlerts] = React.useState(false);
  const [isAlertFormOpen, setIsAlertFormOpen] = React.useState(false);
  const [editingAlertId, setEditingAlertId] = React.useState<string | null>(null);
  const [alertDraftMessage, setAlertDraftMessage] = React.useState("");
  const [alertDraftSeverity, setAlertDraftSeverity] =
    React.useState<AlertSeverityType>("WARNING");
  const [alertError, setAlertError] = React.useState<string | null>(null);
  const [isSavingAlert, setIsSavingAlert] = React.useState(false);
  const [busyAlertId, setBusyAlertId] = React.useState<string | null>(null);

  const activeDocuments: DocumentDTO[] =
    activeContext.type === "GRANT" && activeContext.grant
      ? activeContext.grant.documents ?? []
      : activeContext.type === "PROJECT" && activeContext.project
      ? activeContext.project.documents ?? []
      : [];

  const contextAlerts: AlertDTO[] = React.useMemo(() => {
    if (activeContext.type === "GRANT" && activeContext.grant) {
      return sortAlerts(activeContext.grant.alerts ?? []);
    }
    if (activeContext.type === "PROJECT" && activeContext.project) {
      return sortAlerts(activeContext.project.alerts ?? []);
    }
    return [];
  }, [activeContext]);

  const activeContextAlerts = React.useMemo(
    () => contextAlerts.filter((a) => !a.isResolved),
    [contextAlerts]
  );

  const resolvedContextAlerts = React.useMemo(
    () => contextAlerts.filter((a) => a.isResolved),
    [contextAlerts]
  );

  const highestContextSeverity = React.useMemo(
    () => getHighestAlertSeverity(contextAlerts),
    [contextAlerts]
  );

  // Alertas activas en proyectos vinculados a la subvención seleccionada
  const linkedProjectAlerts = React.useMemo(() => {
    if (activeContext.type !== "GRANT" || !activeContext.grant) return [];
    const grantId = activeContext.grant.id;
    const list: { project: ProjectDTO; alert: AlertDTO }[] = [];
    for (const p of projects) {
      if (!p.allocations.some((a) => a.grantId === grantId)) continue;
      for (const alert of getActiveAlerts(p.alerts)) {
        list.push({ project: p, alert });
      }
    }
    return list.sort((a, b) => {
      const sevDiff =
        ALERT_SEVERITY_ORDER[a.alert.severity] -
        ALERT_SEVERITY_ORDER[b.alert.severity];
      if (sevDiff !== 0) return sevDiff;
      return (
        new Date(b.alert.createdAt).getTime() -
        new Date(a.alert.createdAt).getTime()
      );
    });
  }, [activeContext, projects]);

  // Resumen global de alertas activas (para la vista GENERAL)
  const allActiveAlerts = React.useMemo(() => {
    const list: {
      alert: AlertDTO;
      entityType: "GRANT" | "PROJECT";
      entityId: string;
      entityName: string;
      entitySubtitle: string;
    }[] = [];

    for (const g of grants) {
      for (const alert of getActiveAlerts(g.alerts)) {
        list.push({
          alert,
          entityType: "GRANT",
          entityId: g.id,
          entityName: g.title,
          entitySubtitle: g.grantingBody,
        });
      }
    }

    for (const p of projects) {
      for (const alert of getActiveAlerts(p.alerts)) {
        list.push({
          alert,
          entityType: "PROJECT",
          entityId: p.id,
          entityName: p.name,
          entitySubtitle: p.adminFileNumber,
        });
      }
    }

    return list.sort((a, b) => {
      const sevDiff =
        ALERT_SEVERITY_ORDER[a.alert.severity] -
        ALERT_SEVERITY_ORDER[b.alert.severity];
      if (sevDiff !== 0) return sevDiff;
      return (
        new Date(b.alert.createdAt).getTime() -
        new Date(a.alert.createdAt).getTime()
      );
    });
  }, [grants, projects]);

  const criticalGlobalCount = React.useMemo(
    () => allActiveAlerts.filter((item) => item.alert.severity === "CRITICAL").length,
    [allActiveAlerts]
  );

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
      setIsAlertFormOpen(false);
      setEditingAlertId(null);
      setAlertDraftMessage("");
      setAlertDraftSeverity("WARNING");
      setAlertError(null);
      setShowResolvedAlerts(false);
      setIsAlertsExpanded(true);
    }
  }, [contextKey, matchingNote]);

  const openNewAlertForm = () => {
    setEditingAlertId(null);
    setAlertDraftMessage("");
    setAlertDraftSeverity("WARNING");
    setAlertError(null);
    setIsAlertsExpanded(true);
    setIsAlertFormOpen(true);
  };

  const openEditAlertForm = (alert: AlertDTO) => {
    setEditingAlertId(alert.id);
    setAlertDraftMessage(alert.message);
    setAlertDraftSeverity(alert.severity);
    setAlertError(null);
    setIsAlertsExpanded(true);
    setIsAlertFormOpen(true);
  };

  const cancelAlertForm = () => {
    setIsAlertFormOpen(false);
    setEditingAlertId(null);
    setAlertDraftMessage("");
    setAlertDraftSeverity("WARNING");
    setAlertError(null);
  };

  const handleSubmitAlertForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpsertAlert) return;
    const trimmed = alertDraftMessage.trim();
    if (!trimmed) {
      setAlertError("Escriba el texto del mensaje de alerta.");
      return;
    }
    setAlertError(null);
    setIsSavingAlert(true);
    try {
      const res = await onUpsertAlert({
        id: editingAlertId ?? undefined,
        message: trimmed,
        severity: alertDraftSeverity,
        grantId: currentGrantId,
        projectId: currentProjectId,
      });
      if (!res.success) {
        setAlertError(res.error || "No se pudo guardar la alerta.");
      } else {
        cancelAlertForm();
      }
    } finally {
      setIsSavingAlert(false);
    }
  };

  const handleToggleAlert = async (alert: AlertDTO) => {
    if (!onToggleAlertResolved) return;
    setBusyAlertId(alert.id);
    try {
      const res = await onToggleAlertResolved({
        alertId: alert.id,
        isResolved: !alert.isResolved,
        grantId: alert.grantId,
        projectId: alert.projectId,
      });
      if (!res.success && res.error) {
        setAlertError(res.error);
      }
    } finally {
      setBusyAlertId(null);
    }
  };

  const handleRemoveAlert = async (alert: AlertDTO) => {
    if (!onDeleteAlert) return;
    setBusyAlertId(alert.id);
    try {
      const res = await onDeleteAlert({
        alertId: alert.id,
        grantId: alert.grantId,
        projectId: alert.projectId,
      });
      if (!res.success && res.error) {
        setAlertError(res.error);
      } else if (editingAlertId === alert.id) {
        cancelAlertForm();
      }
    } finally {
      setBusyAlertId(null);
    }
  };

  // Autoguardado con debounce de 1 segundo (1000ms)
  React.useEffect(() => {
    if (!canEdit || saveState !== "TYPING") return;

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
  }, [canEdit, content, saveState, currentGrantId, currentProjectId, onSaveNote]);

  const handleManualSave = async () => {
    if (!canEdit) return;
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
            <div className="mt-1 space-y-2">
              <p className="font-medium line-clamp-2 text-[11px]">
                {activeContext.grant.title}
              </p>
              <div className="flex items-center gap-1.5">
                <a
                  href={`/api/reports/grant/${activeContext.grant.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300/90 bg-white/95 px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-white hover:border-slate-400 transition-colors shadow-2xs"
                  title="Abrir informe PDF resumido de la subvención y sus proyectos para imprimir"
                >
                  <Printer className="h-3.5 w-3.5 text-slate-600 shrink-0" />
                  <span>Imprimir informe</span>
                </a>
                <a
                  href={`/api/reports/grant/${activeContext.grant.id}?download=1`}
                  className="inline-flex items-center justify-center rounded-md border border-slate-300/90 bg-white/95 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-white hover:border-slate-400 transition-colors shadow-2xs"
                  title="Descargar informe PDF de la subvención"
                  aria-label="Descargar informe PDF de la subvención"
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}

          {activeContext.type === "PROJECT" && activeContext.project && (
            <div className="mt-1 space-y-1.5">
              <div className="space-y-0.5">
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
              <div className="flex items-center gap-1.5">
                <a
                  href={`/api/reports/project/${activeContext.project.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-emerald-300/90 bg-white/95 px-2 py-1 text-[11px] font-semibold text-emerald-950 hover:bg-white hover:border-emerald-400 transition-colors shadow-2xs"
                  title="Abrir informe PDF del proyecto para imprimir"
                >
                  <Printer className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                  <span>Imprimir informe</span>
                </a>
                <a
                  href={`/api/reports/project/${activeContext.project.id}?download=1`}
                  className="inline-flex items-center justify-center rounded-md border border-emerald-300/90 bg-white/95 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-white hover:border-emerald-400 transition-colors shadow-2xs"
                  title="Descargar informe PDF del proyecto"
                  aria-label="Descargar informe PDF del proyecto"
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}

          {activeContext.type === "GENERAL" && (
            <p className="mt-0.5 text-[11px] text-slate-500">
              Seleccione cualquier subvención o proyecto para ver sus anotaciones específicas.
            </p>
          )}
        </div>
      </div>

      {/* Mensajes de Alerta: Vista Global (todas las alertas activas) */}
      {activeContext.type === "GENERAL" && (
        <div
          className={`shrink-0 border-b px-3 py-2 space-y-2 transition-colors ${
            allActiveAlerts.length > 0
              ? criticalGlobalCount > 0
                ? "border-rose-200/90 bg-rose-50/55"
                : "border-amber-200/90 bg-amber-50/55"
              : "border-slate-200/70 bg-white/60"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsAlertsExpanded((prev) => !prev)}
              aria-expanded={isAlertsExpanded}
              className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md py-0.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-700 hover:text-slate-900 transition-colors"
              title={
                isAlertsExpanded
                  ? "Minimizar resumen de alertas activas"
                  : "Desplegar resumen de alertas activas"
              }
            >
              {allActiveAlerts.length > 0 ? (
                isAlertsExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                )
              ) : null}
              {allActiveAlerts.length > 0 ? (
                <BellRing
                  className={`h-3.5 w-3.5 shrink-0 ${
                    criticalGlobalCount > 0 ? "text-rose-600" : "text-amber-600"
                  }`}
                />
              ) : (
                <Bell className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              )}
              <span className="truncate">
                Alertas Activas ({allActiveAlerts.length})
              </span>
              {criticalGlobalCount > 0 && (
                <span className="rounded-full border border-rose-300 bg-rose-100 px-1.5 py-0.2 text-[9px] font-bold normal-case tracking-normal text-rose-800">
                  {criticalGlobalCount}{" "}
                  {criticalGlobalCount === 1 ? "urgente" : "urgentes"}
                </span>
              )}
            </button>
          </div>

          {allActiveAlerts.length === 0 ? (
            <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              <span>Sin alertas activas en subvenciones ni proyectos.</span>
            </p>
          ) : (
            isAlertsExpanded && (
              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                {allActiveAlerts.map(
                  ({ alert, entityType, entityId, entityName }) => {
                    const meta = ALERT_SEVERITY_META[alert.severity];
                    return (
                      <div
                        key={alert.id}
                        className={`rounded-lg border border-l-[3px] px-2.5 py-2 text-[11px] shadow-2xs transition-colors ${meta.containerClass}`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (entityType === "GRANT") {
                                onSelectGrant?.(entityId);
                              } else {
                                onSelectProject?.(entityId);
                              }
                            }}
                            className="min-w-0 flex-1 text-left group"
                            title={`Ir a ${
                              entityType === "GRANT" ? "la subvención" : "el proyecto"
                            }: ${entityName}`}
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <SeverityIcon
                                severity={alert.severity}
                                className="h-3 w-3 shrink-0"
                              />
                              <span
                                className={`rounded border px-1 py-0 text-[9px] font-bold uppercase ${meta.badgeClass}`}
                              >
                                {meta.shortLabel}
                              </span>
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold opacity-80">
                                {entityType === "GRANT" ? (
                                  <Landmark className="h-2.5 w-2.5 shrink-0" />
                                ) : (
                                  <FolderKanban className="h-2.5 w-2.5 shrink-0" />
                                )}
                                {entityType === "GRANT" ? "Subvención" : "Proyecto"}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10px] font-semibold truncate group-hover:underline">
                              {entityName}
                            </p>
                            <p className="mt-1 text-[11px] leading-snug whitespace-pre-wrap break-words">
                              {alert.message}
                            </p>
                          </button>

                          {canEdit && onToggleAlertResolved && (
                            <button
                              type="button"
                              disabled={busyAlertId === alert.id}
                              onClick={() => handleToggleAlert(alert)}
                              className="shrink-0 rounded p-1 opacity-70 hover:bg-white/70 hover:opacity-100 disabled:opacity-40"
                              title="Marcar alerta como resuelta"
                              aria-label="Marcar alerta como resuelta"
                            >
                              <Check className="h-3.5 w-3.5 text-emerald-700" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            )
          )}
        </div>
      )}

      {/* Mensajes de Alerta Contextuales (Subvención o Proyecto seleccionado) */}
      {activeContext.type !== "GENERAL" && (
        <div
          className={`shrink-0 border-b px-3 py-2 space-y-2 transition-colors ${
            activeContextAlerts.length > 0
              ? highestContextSeverity === "CRITICAL"
                ? "border-rose-200/90 bg-rose-50/55"
                : highestContextSeverity === "WARNING"
                ? "border-amber-200/90 bg-amber-50/55"
                : "border-sky-200/90 bg-sky-50/55"
              : "border-slate-200/70 bg-white/60"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsAlertsExpanded((prev) => !prev)}
              aria-expanded={isAlertsExpanded}
              className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md py-0.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-700 hover:text-slate-900 transition-colors"
              title={
                isAlertsExpanded
                  ? "Minimizar alertas"
                  : "Desplegar alertas"
              }
            >
              {isAlertsExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              )}
              {activeContextAlerts.length > 0 ? (
                <BellRing
                  className={`h-3.5 w-3.5 shrink-0 ${
                    highestContextSeverity
                      ? ALERT_SEVERITY_META[highestContextSeverity].iconClass
                      : "text-amber-600"
                  }`}
                />
              ) : (
                <Bell className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              )}
              <span className="truncate">
                Alertas ({activeContextAlerts.length})
              </span>
              {resolvedContextAlerts.length > 0 && (
                <span className="text-[10px] font-medium normal-case tracking-normal text-slate-400">
                  · {resolvedContextAlerts.length} res.
                </span>
              )}
            </button>

            {canEdit && onUpsertAlert && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isAlertFormOpen && !editingAlertId) {
                    cancelAlertForm();
                  } else {
                    openNewAlertForm();
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                title={`Añadir mensaje de alerta a ${
                  activeContext.type === "GRANT" ? "esta subvención" : "este proyecto"
                }`}
              >
                {isAlertFormOpen && !editingAlertId ? (
                  <>
                    <X className="h-3 w-3" />
                    Cerrar
                  </>
                ) : (
                  <>
                    <Plus className="h-3 w-3" />
                    Añadir alerta
                  </>
                )}
              </button>
            )}
          </div>

          {alertError && (
            <p className="rounded bg-rose-50 px-2 py-1 text-[10px] text-rose-700 border border-rose-200">
              {alertError}
            </p>
          )}

          {/* Formulario rápido inline para crear o editar alerta */}
          {canEdit && isAlertFormOpen && onUpsertAlert && (
            <form
              onSubmit={handleSubmitAlertForm}
              className="rounded-lg border border-slate-200/90 bg-white p-2.5 space-y-2 shadow-2xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  {editingAlertId ? "Editar alerta" : "Nuevo mensaje de alerta"}
                </span>
                <div className="flex items-center gap-1">
                  {ALERT_SEVERITY_OPTIONS.map((opt) => {
                    const isSelected = alertDraftSeverity === opt.value;
                    const meta = ALERT_SEVERITY_META[opt.value];
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setAlertDraftSeverity(opt.value)}
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] transition-colors ${
                          isSelected
                            ? meta.pillActiveClass
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <textarea
                value={alertDraftMessage}
                onChange={(e) => setAlertDraftMessage(e.target.value)}
                rows={2}
                placeholder={
                  activeContext.type === "GRANT"
                    ? "Ej: Plazo de justificación próximo, subsanación pendiente, remanente sin asignar..."
                    : "Ej: Falta informe de Intervención, prórroga de ejecución, adjudicación pendiente..."
                }
                className="w-full resize-none rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                autoFocus
              />

              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={cancelAlertForm}
                  disabled={isSavingAlert}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingAlert || !alertDraftMessage.trim()}
                  className="pastel-accent-bg inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-50"
                >
                  {isSavingAlert ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Save className="h-3 w-3" />
                  )}
                  {editingAlertId ? "Actualizar" : "Guardar alerta"}
                </button>
              </div>
            </form>
          )}

          {isAlertsExpanded && (
            <div className="space-y-2">
              {activeContextAlerts.length === 0 && !isAlertFormOpen ? (
                <p className="text-[11px] text-slate-400 italic">
                  Sin alertas activas en{" "}
                  {activeContext.type === "GRANT"
                    ? "esta subvención."
                    : "este proyecto."}
                </p>
              ) : (
                activeContextAlerts.length > 0 && (
                  <div className="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
                    {activeContextAlerts.map((alert) => {
                      const meta = ALERT_SEVERITY_META[alert.severity];
                      const isBusy = busyAlertId === alert.id;
                      return (
                        <div
                          key={alert.id}
                          className={`rounded-lg border border-l-[3px] px-2.5 py-2 text-[11px] shadow-2xs ${meta.containerClass}`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <SeverityIcon
                                severity={alert.severity}
                                className="h-3.5 w-3.5 shrink-0"
                              />
                              <span
                                className={`rounded border px-1.5 py-0 text-[9px] font-bold uppercase ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                              <span className="text-[10px] opacity-65 truncate">
                                {formatDate(alert.createdAt)}
                              </span>
                            </div>

                            {canEdit && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                {onToggleAlertResolved && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleToggleAlert(alert)}
                                    className="rounded p-1 opacity-75 hover:bg-white/80 hover:opacity-100 disabled:opacity-40"
                                    title="Marcar como resuelta"
                                    aria-label="Marcar como resuelta"
                                  >
                                    <Check className="h-3 w-3 text-emerald-700" />
                                  </button>
                                )}
                                {onUpsertAlert && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => openEditAlertForm(alert)}
                                    className="rounded p-1 opacity-75 hover:bg-white/80 hover:opacity-100 disabled:opacity-40"
                                    title="Editar mensaje de alerta"
                                    aria-label="Editar mensaje de alerta"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                  </button>
                                )}
                                {onDeleteAlert && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleRemoveAlert(alert)}
                                    className="rounded p-1 opacity-75 hover:bg-rose-100 hover:text-rose-700 hover:opacity-100 disabled:opacity-40"
                                    title="Eliminar alerta"
                                    aria-label="Eliminar alerta"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          <p className="mt-1 leading-snug whitespace-pre-wrap break-words">
                            {alert.message}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {/* Alertas activas en proyectos vinculados (solo cuando se visualiza una Subvención) */}
              {activeContext.type === "GRANT" && linkedProjectAlerts.length > 0 && (
                <div className="rounded-lg border border-slate-200/80 bg-white/80 px-2.5 py-1.5 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1">
                    <FolderKanban className="h-3 w-3 text-slate-500" />
                    Alertas en proyectos vinculados ({linkedProjectAlerts.length})
                  </p>
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {linkedProjectAlerts.map(({ project, alert }) => {
                      const meta = ALERT_SEVERITY_META[alert.severity];
                      return (
                        <button
                          key={alert.id}
                          type="button"
                          onClick={() => onSelectProject?.(project.id)}
                          className="flex w-full items-start gap-1.5 rounded border border-slate-200/70 bg-white px-2 py-1 text-left text-[10px] hover:bg-slate-50 transition-colors"
                          title={`Abrir proyecto: ${project.name}`}
                        >
                          <span
                            className={`mt-1 h-2 w-2 shrink-0 rounded-full ${meta.dotClass}`}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold text-slate-800 truncate">
                              {project.name}
                            </span>
                            <span className="block text-slate-600 line-clamp-2">
                              {alert.message}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Alertas resueltas (colapsables) */}
              {resolvedContextAlerts.length > 0 && (
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowResolvedAlerts((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-slate-800"
                  >
                    {showResolvedAlerts ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                    {showResolvedAlerts
                      ? "Ocultar alertas resueltas"
                      : `Ver ${resolvedContextAlerts.length} ${
                          resolvedContextAlerts.length === 1
                            ? "alerta resuelta"
                            : "alertas resueltas"
                        }`}
                  </button>

                  {showResolvedAlerts && (
                    <div className="mt-1.5 space-y-1 max-h-32 overflow-y-auto pr-0.5">
                      {resolvedContextAlerts.map((alert) => {
                        const isBusy = busyAlertId === alert.id;
                        return (
                          <div
                            key={alert.id}
                            className="flex items-start justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50/90 px-2 py-1.5 text-[10px] text-slate-500"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="line-through break-words">
                                {alert.message}
                              </span>
                            </div>
                            {canEdit && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                {onToggleAlertResolved && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleToggleAlert(alert)}
                                    className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-40"
                                    title="Reabrir alerta"
                                    aria-label="Reabrir alerta"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                  </button>
                                )}
                                {onDeleteAlert && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleRemoveAlert(alert)}
                                    className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                                    title="Eliminar alerta"
                                    aria-label="Eliminar alerta"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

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

            {canEdit && onAttachDocument && (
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
                      {canEdit && onDeleteDocument && (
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

      {/* Área de Edición / Lectura de Notas */}
      <div className="flex-1 flex flex-col p-3 overflow-hidden">
        <textarea
          value={content}
          readOnly={!canEdit}
          onChange={(e) => {
            if (!canEdit) return;
            setContent(e.target.value);
            setSaveState("TYPING");
          }}
          placeholder={
            !canEdit
              ? "Sin notas registradas en este apartado (perfil de solo consulta)."
              : activeContext.type === "GENERAL"
              ? "Escriba recordatorios de fiscalización, hitos COFFEE-MRR, acuerdos de Junta de Gobierno o notas generales..."
              : activeContext.type === "GRANT"
              ? "Anote requerimientos de justificación, subsanaciones, hitos o condiciones particulares de esta subvención..."
              : "Anote incidencias del expediente de contratación, certificaciones de obra, facturas o reparos de Intervención..."
          }
          className={`pastel-notepad flex-1 w-full resize-none rounded-xl border p-3.5 text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none font-sans shadow-2xs transition-colors ${
            canEdit ? "focus:bg-white" : "cursor-default opacity-95"
          }`}
        />

        {/* Barra Inferior de Estado de Autoguardado + Botón Explícito */}
        <div className="mt-2.5 flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            {!canEdit ? (
              <>
                <Eye className="h-3.5 w-3.5 text-amber-600" />
                <span>
                  Solo consulta
                  {formattedTime ? ` · Act. ${formattedTime}` : ""}
                </span>
              </>
            ) : (
              <>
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
              </>
            )}
          </div>

          {canEdit && (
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
          )}
        </div>
      </div>
    </aside>
  );
}

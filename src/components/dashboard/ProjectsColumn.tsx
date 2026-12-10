"use client";

import * as React from "react";
import {
  AlertTriangle,
  Award,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Coins,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderKanban,
  Hash,
  Landmark,
  NotebookPen,
  Paperclip,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { GrantDTO, ProjectDTO, ProjectStatusType } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import {
  getAwardIndicatorTooltip,
  getBudgetModIndicatorTooltip,
  hasGeneratedBudgetModExpediente,
} from "@/lib/project-indicators";
import {
  ALERT_SEVERITY_META,
  getActiveAlerts,
  getAlertsTooltip,
  getHighestAlertSeverity,
} from "@/lib/alerts";

interface ProjectsColumnProps {
  projects: ProjectDTO[];
  totalProjectsCount: number;
  allGrants: GrantDTO[];
  selectedGrant: GrantDTO | null;
  selectedProjectId: string | null;
  highlightedProjectIds: Set<string>;
  canEdit: boolean;
  onSelectProject: (projectId: string | null) => void;
  onClearGrantFilter: () => void;
  onCreateProject: () => void;
  onEditProject: (project: ProjectDTO) => void;
  onDeleteProject: (project: ProjectDTO) => void;
  onOpenNoteForProject: (projectId: string) => void;
  onSelectGrantFilter: (grantId: string | null) => void;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  statusFilter: ProjectStatusType | "ALL";
  onStatusFilterChange: (value: ProjectStatusType | "ALL") => void;
  awardFilter: "ALL" | "AWARDED" | "NOT_AWARDED";
  onAwardFilterChange: (value: "ALL" | "AWARDED" | "NOT_AWARDED") => void;
  balanceFilter: "ALL" | "BALANCED" | "UNBALANCED";
  onBalanceFilterChange: (value: "ALL" | "BALANCED" | "UNBALANCED") => void;
  onClearAllFilters: () => void;
}

const PROJECT_STATUS_MAP: Record<
  ProjectStatusType,
  { label: string; variant: "secondary" | "info" | "success" }
> = {
  PLANIFICADO: { label: "Planificado", variant: "secondary" },
  EN_CURSO: { label: "En Curso", variant: "info" },
  FINALIZADO: { label: "Finalizado", variant: "success" },
};

export function ProjectsColumn({
  projects,
  totalProjectsCount,
  allGrants,
  selectedGrant,
  selectedProjectId,
  highlightedProjectIds,
  canEdit,
  onSelectProject,
  onClearGrantFilter,
  onCreateProject,
  onEditProject,
  onDeleteProject,
  onOpenNoteForProject,
  onSelectGrantFilter,
  searchQuery,
  onSearchQueryChange,
  statusFilter,
  onStatusFilterChange,
  awardFilter,
  onAwardFilterChange,
  balanceFilter,
  onBalanceFilterChange,
  onClearAllFilters,
}: ProjectsColumnProps) {
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(() => new Set());
  const [expandedDocsIds, setExpandedDocsIds] = React.useState<Set<string>>(
    () => new Set()
  );
  const [showFilters, setShowFilters] = React.useState(false);

  const activeFiltersCount =
    (statusFilter !== "ALL" ? 1 : 0) +
    (awardFilter !== "ALL" ? 1 : 0) +
    (balanceFilter !== "ALL" ? 1 : 0) +
    (selectedGrant ? 1 : 0);
  const hasAnyFilter = Boolean(searchQuery.trim()) || activeFiltersCount > 0;

  const toggleExpand = React.useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleDocsExpand = React.useCallback((id: string) => {
    setExpandedDocsIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const allExpanded =
    projects.length > 0 && projects.every((p) => expandedIds.has(p.id));

  const handleToggleAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(projects.map((p) => p.id)));
    }
  };

  const totalBudgetSum = projects.reduce((acc, p) => acc + p.totalBudget, 0);
  const totalOwnFundsSum = projects.reduce((acc, p) => acc + p.ownFundsAmount, 0);

  return (
    <section
      aria-label="Columna Central de Proyectos y Expedientes"
      className="pastel-col-projects flex h-full w-full lg:w-[45%] flex-col border-r overflow-hidden transition-colors duration-200"
    >
      {/* Cabecera de Columna */}
      <div className="pastel-col-header shrink-0 border-b px-4 py-3 space-y-2 transition-colors duration-200">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-slate-700" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Proyectos y Expedientes (
              {hasAnyFilter
                ? `${projects.length} de ${totalProjectsCount}`
                : projects.length}
              )
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {projects.length > 0 && (
              <button
                type="button"
                onClick={handleToggleAll}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white/90 px-2 text-[11px] font-medium text-slate-600 hover:bg-white hover:text-slate-900 transition-colors"
                title={allExpanded ? "Minimizar todos los proyectos" : "Desplegar todos los proyectos"}
              >
                {allExpanded ? (
                  <>
                    <ChevronsDownUp className="h-3 w-3" />
                    Minimizar
                  </>
                ) : (
                  <>
                    <ChevronsUpDown className="h-3 w-3" />
                    Desplegar
                  </>
                )}
              </button>
            )}
            {selectedGrant && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onClearGrantFilter}
                className="h-7 px-2.5 text-xs"
              >
                Ver todos los proyectos
              </Button>
            )}
            {canEdit && (
              <Button
                variant="outline"
                size="sm"
                onClick={onCreateProject}
                className="h-7 px-2.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Crear Proyecto
              </Button>
            )}
          </div>
        </div>

        {/* Banner de Filtro Activo por Subvención */}
        {selectedGrant ? (
          <div className="pastel-accent-pill flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <Filter className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Filtrando por subvención:{" "}
                <strong className="font-semibold">{selectedGrant.title}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={onClearGrantFilter}
              className="shrink-0 font-semibold hover:underline text-[11px]"
            >
              Quitar filtro
            </button>
          </div>
        ) : (
          <div className="pastel-subtle-box flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] border">
            <span className="text-slate-500">
              Presupuesto Total Proyectos:{" "}
              <strong className="font-mono text-slate-800">
                {formatCurrency(totalBudgetSum)}
              </strong>
            </span>
            <span className="text-slate-500">
              Fondos Propios Comprometidos:{" "}
              <strong className="font-mono text-slate-800">
                {formatCurrency(totalOwnFundsSum)}
              </strong>
            </span>
          </div>
        )}
        {/* Buscador y Filtros Dedicados de Proyectos y Expedientes */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <div className="flex flex-1 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white/95 px-2.5 py-1.5 focus-within:border-slate-400">
              <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Filtrar proyecto, expediente, aplic. gastos, contratista..."
                className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                aria-label="Filtrar proyectos y expedientes"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchQueryChange("")}
                  className="text-slate-400 hover:text-slate-700"
                  title="Limpiar texto"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((prev) => !prev)}
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                showFilters || activeFiltersCount > 0
                  ? "pastel-accent-bg border-transparent text-white"
                  : "border-slate-200 bg-white/95 text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
              title="Mostrar u ocultar filtros de proyectos"
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>Filtros{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ""}</span>
            </button>
          </div>

          {showFilters && (
            <div className="rounded-lg border border-slate-200/90 bg-white/95 p-2 space-y-1.5 text-[11px]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    onStatusFilterChange(e.target.value as ProjectStatusType | "ALL")
                  }
                  className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                  aria-label="Filtrar proyectos por estado"
                >
                  <option value="ALL">Estado: Todos</option>
                  <option value="PLANIFICADO">Planificado</option>
                  <option value="EN_CURSO">En Curso</option>
                  <option value="FINALIZADO">Finalizado</option>
                </select>

                <select
                  value={awardFilter}
                  onChange={(e) =>
                    onAwardFilterChange(
                      e.target.value as "ALL" | "AWARDED" | "NOT_AWARDED"
                    )
                  }
                  className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                  aria-label="Filtrar por adjudicación de contrato"
                >
                  <option value="ALL">Contrato: Todos</option>
                  <option value="AWARDED">Adjudicados</option>
                  <option value="NOT_AWARDED">Pendientes de adjudicar</option>
                </select>

                <select
                  value={balanceFilter}
                  onChange={(e) =>
                    onBalanceFilterChange(
                      e.target.value as "ALL" | "BALANCED" | "UNBALANCED"
                    )
                  }
                  className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                  aria-label="Filtrar por cuadre presupuestario"
                >
                  <option value="ALL">Cuadre: Todos</option>
                  <option value="BALANCED">Cuadre 100%</option>
                  <option value="UNBALANCED">Con descuadre</option>
                </select>
              </div>

              {allGrants.length > 0 && (
                <select
                  value={selectedGrant?.id ?? ""}
                  onChange={(e) =>
                    onSelectGrantFilter(e.target.value || null)
                  }
                  className="h-7 w-full rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                  aria-label="Filtrar proyectos por subvención vinculada"
                >
                  <option value="">Subvención vinculada: Todas</option>
                  {allGrants.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              )}

              {hasAnyFilter && (
                <div className="flex justify-end pt-0.5">
                  <button
                    type="button"
                    onClick={onClearAllFilters}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 hover:underline"
                  >
                    <X className="h-3 w-3" />
                    Limpiar todos los filtros de proyectos
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Listado de Tarjetas de Proyectos con Scroll Interno */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {projects.length === 0 ? (
          <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/80 bg-white/80 p-6 text-center">
            <FolderKanban className="h-7 w-7 text-slate-300 mb-2" />
            <p className="text-xs font-semibold text-slate-700">
              {selectedGrant
                ? "Esta subvención aún no tiene proyectos que coincidan con el filtro"
                : "No se encontraron proyectos con los criterios actuales"}
            </p>
            <p className="text-[11px] text-slate-400 mt-1 max-w-sm">
              {hasAnyFilter
                ? "Prueba a limpiar los filtros o ajusta los criterios de búsqueda."
                : "Cree un nuevo proyecto indicando su expediente administrativo y modificación presupuestaria."}
            </p>
            <div className="mt-3 flex items-center gap-2">
              {hasAnyFilter && (
                <Button variant="outline" size="sm" onClick={onClearAllFilters}>
                  Limpiar filtros
                </Button>
              )}
              {canEdit && (
                <Button variant="default" size="sm" onClick={onCreateProject}>
                  <Plus className="h-3.5 w-3.5" />
                  Nuevo Proyecto
                </Button>
              )}
            </div>
          </div>
        ) : (
          projects.map((project) => {
            const statusInfo = PROJECT_STATUS_MAP[project.status];
            const isSelected = selectedProjectId === project.id;
            const isLinked = highlightedProjectIds.has(project.id);
            const isExpanded = expandedIds.has(project.id);
            const hasBudgetMod = hasGeneratedBudgetModExpediente(project);
            const activeAlerts = getActiveAlerts(project.alerts);
            const highestAlertSeverity = getHighestAlertSeverity(project.alerts);

            return (
              <article
                key={project.id}
                onClick={() =>
                  onSelectProject(isSelected ? null : project.id)
                }
                className={`rounded-xl border transition-all cursor-pointer ${
                  isExpanded ? "p-4" : "px-3.5 py-2.5"
                } ${
                  isSelected
                    ? "pastel-card-selected"
                    : isLinked
                    ? "pastel-card-linked"
                    : "pastel-card hover:shadow-xs"
                }`}
              >
                {/* Fila Principal (siempre visible): Título del Proyecto + Iconos A / G + Desplegar/Minimizar */}
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 flex-1 text-sm font-bold text-slate-800 leading-snug">
                    {project.name}
                  </h3>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {activeAlerts.length > 0 && highestAlertSeverity && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenNoteForProject(project.id);
                        }}
                        className={`inline-flex h-5 items-center gap-0.5 rounded-full border-[1.5px] px-1.5 text-[10px] font-extrabold leading-none shadow-2xs transition-colors ${ALERT_SEVERITY_META[highestAlertSeverity].cardIndicatorClass}`}
                        title={getAlertsTooltip(project.alerts)}
                        aria-label={`${activeAlerts.length} alertas activas`}
                      >
                        <BellRing className="h-2.5 w-2.5 shrink-0" />
                        <span>{activeAlerts.length}</span>
                      </button>
                    )}

                    {project.contractAwarded && (
                      <span
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full border-[1.5px] border-emerald-600 bg-emerald-100 text-[10px] font-extrabold leading-none text-emerald-800 shadow-2xs"
                        title={getAwardIndicatorTooltip(project)}
                        aria-label="Contrato adjudicado"
                      >
                        A
                      </span>
                    )}

                    {hasBudgetMod && (
                      <span
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full border-[1.5px] border-indigo-600 bg-indigo-100 text-[10px] font-extrabold leading-none text-indigo-800 shadow-2xs"
                        title={getBudgetModIndicatorTooltip(project)}
                        aria-label="Expediente de generación de crédito generado"
                      >
                        G
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(project.id);
                      }}
                      aria-expanded={isExpanded}
                      className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                      title={isExpanded ? "Minimizar proyecto" : "Desplegar detalles del proyecto"}
                      aria-label={isExpanded ? "Minimizar proyecto" : "Desplegar proyecto"}
                    >
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Detalle completo del Proyecto (solo visible al desplegar) */}
                {isExpanded && (
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    {/* Fila 1: Estado, Validación Presupuestaria, Adjudicación y Acciones CRUD */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
                        {project.isBudgetBalanced ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-50/90 px-2 py-0.5 text-[11px] font-medium text-emerald-800 border border-emerald-200/80"
                            title="La suma de subvenciones + fondos propios cuadra con el presupuesto total"
                          >
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            Cuadre 100%
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200"
                            title="Atención: Existe una diferencia entre la financiación asignada y el presupuesto total"
                          >
                            <AlertTriangle className="h-3 w-3 text-amber-600" />
                            Revisar Financiación ({formatCurrency(project.coveredBudgetTotal)})
                          </span>
                        )}
                        {project.contractAwarded && (
                          <span
                            className="inline-flex items-center gap-1 rounded-md bg-teal-50/95 px-2 py-0.5 text-[11px] font-semibold text-teal-900 border border-teal-300/90"
                            title={`Contrato adjudicado${
                              project.contractorName ? ` a ${project.contractorName}` : ""
                            }${project.contractorCif ? ` (${project.contractorCif})` : ""}${
                              project.awardResolutionNumber
                                ? ` · ${project.awardResolutionNumber}`
                                : ""
                            }`}
                          >
                            <Award className="h-3 w-3 text-teal-700 shrink-0" />
                            <span className="max-w-[180px] truncate">
                              Adjudicado
                              {project.contractorName ? ` · ${project.contractorName}` : ""}
                            </span>
                          </span>
                        )}
                      </div>

                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <a
                          href={`/api/reports/project/${project.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          title="Imprimir / emitir informe PDF de este proyecto"
                          aria-label="Imprimir informe de este proyecto"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => onOpenNoteForProject(project.id)}
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title="Abrir notas y alertas de este proyecto / expediente"
                        >
                          <NotebookPen className="h-3.5 w-3.5" />
                        </button>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditProject(project)}
                              className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              title="Editar proyecto y asignaciones de subvenciones"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteProject(project)}
                              className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Eliminar proyecto"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Fila 2: Descripción y Presupuesto Total */}
                    <div className="mt-2.5 flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        {project.description ? (
                          <p className="text-xs text-slate-500 leading-relaxed">
                            {project.description}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-400 italic">
                            Sin descripción técnica adicional
                          </p>
                        )}
                      </div>

                      <div className="pastel-accent-pill text-right shrink-0 rounded-xl border px-3 py-1.5">
                        <span className="block text-[10px] uppercase tracking-wider opacity-75">
                          Presupuesto Total
                        </span>
                        <span className="font-mono text-sm font-bold">
                          {formatCurrency(project.totalBudget)}
                        </span>
                      </div>
                    </div>

                {/* Fila 3: Trazabilidad Administrativa (Badges de Expedientes Obligatorios) */}
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                  <div className="pastel-subtle-box inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs">
                    <FileText className="h-3.5 w-3.5 text-slate-600 shrink-0" />
                    <span className="text-[11px] text-slate-500">Exp. Administrativo:</span>
                    <strong className="font-mono text-xs text-slate-800">
                      {project.adminFileNumber}
                    </strong>
                  </div>

                  <div className="inline-flex items-center gap-1.5 rounded-md border border-sky-200/80 bg-sky-50/70 px-2.5 py-1 text-xs">
                    <FileSpreadsheet className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                    <span className="text-[11px] text-sky-700">Exp. Mod. Presupuestaria:</span>
                    <strong className="font-mono text-xs text-sky-950">
                      {project.budgetModFileNumber}
                    </strong>
                  </div>

                  {project.expenseBudgetApp && (
                    <div
                      className="inline-flex items-center gap-1.5 rounded-md border border-violet-200/80 bg-violet-50/75 px-2.5 py-1 text-xs"
                      title="Aplicación Presupuestaria de Gastos"
                    >
                      <Hash className="h-3.5 w-3.5 text-violet-700 shrink-0" />
                      <span className="text-[11px] text-violet-700">Aplic. Gastos:</span>
                      <strong className="font-mono text-xs text-violet-950">
                        {project.expenseBudgetApp}
                      </strong>
                    </div>
                  )}
                </div>

                {/* Fila 4: Desglose de Financiación (Subvenciones Vinculadas + Fondos Propios) */}
                <div className="pastel-subtle-box mt-3 rounded-lg border p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-semibold uppercase tracking-wider text-[10px] text-slate-600 flex items-center gap-1">
                      <Coins className="h-3 w-3" />
                      Desglose de Financiación
                    </span>
                    <span className="font-mono">
                      Subvenciones: {formatCurrency(project.grantsAllocatedTotal)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {project.allocations.map((alloc) => {
                      const isHighlighted = selectedGrant?.id === alloc.grantId;
                      return (
                        <button
                          key={alloc.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectGrantFilter(alloc.grantId);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors ${
                            isHighlighted
                              ? "pastel-accent-bg border-transparent text-white"
                              : "border-teal-200/90 bg-teal-50/80 text-teal-950 hover:bg-teal-100/70"
                          }`}
                          title={`Subvención otorgada por: ${alloc.grantingBody}`}
                        >
                          <Landmark className="h-3 w-3 shrink-0 opacity-80" />
                          <span className="max-w-[210px] truncate font-medium">
                            {alloc.grantTitle}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.2 font-mono text-[11px] font-bold ${
                              isHighlighted
                                ? "bg-white/25 text-white"
                                : "bg-white text-teal-900"
                            }`}
                          >
                            {formatCurrency(alloc.allocatedAmount)}
                          </span>
                        </button>
                      );
                    })}

                    {/* Etiqueta de Fondos Propios (si > 0 €) */}
                    {project.ownFundsAmount > 0 && (
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200/90 bg-amber-50/80 px-2.5 py-1 text-xs font-medium text-amber-950">
                        <Wallet className="h-3 w-3 text-amber-700 shrink-0" />
                        <span>Fondos Propios</span>
                        <strong className="rounded bg-white px-1.5 font-mono text-[11px] text-amber-900">
                          {formatCurrency(project.ownFundsAmount)}
                        </strong>
                      </span>
                    )}

                    {project.allocations.length === 0 && project.ownFundsAmount <= 0 && (
                      <span className="text-xs text-slate-400 italic">
                        Sin desglose de financiación registrado
                      </span>
                    )}
                  </div>
                </div>

                {/* Fila 5: Documentación PDF Incorporada al Expediente (minimizada por defecto y desplegable) */}
                {project.documents && project.documents.length > 0 && (() => {
                  const isProjectDocsOpen = expandedDocsIds.has(project.id);
                  return (
                    <div
                      className="mt-2.5 border-t border-slate-100 pt-2 space-y-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => toggleDocsExpand(project.id)}
                        aria-expanded={isProjectDocsOpen}
                        className="flex w-full items-center justify-between gap-1.5 rounded-md px-1 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 transition-colors"
                        title={
                          isProjectDocsOpen
                            ? "Minimizar documentos PDF"
                            : "Desplegar documentos PDF"
                        }
                      >
                        <span className="inline-flex items-center gap-1">
                          {isProjectDocsOpen ? (
                            <ChevronDown className="h-3 w-3 text-slate-500" />
                          ) : (
                            <ChevronRight className="h-3 w-3 text-slate-500" />
                          )}
                          <Paperclip className="h-3 w-3 text-rose-600" />
                          Documentos PDF ({project.documents.length})
                        </span>
                        <span className="text-[10px] font-medium normal-case tracking-normal text-slate-400">
                          {isProjectDocsOpen ? "Ocultar" : "Desplegar"}
                        </span>
                      </button>

                      {isProjectDocsOpen && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {project.documents.map((doc) => (
                            <div
                              key={doc.id}
                              className="inline-flex items-center overflow-hidden rounded-md border border-rose-200/80 bg-rose-50/70 text-[11px] text-rose-950"
                            >
                              <a
                                href={`/api/documents/${doc.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 font-medium hover:bg-rose-100/80 transition-colors"
                                title={
                                  doc.aiSummary
                                    ? `${doc.originalName} — ${doc.aiSummary}`
                                    : `Ver PDF: ${doc.originalName}`
                                }
                              >
                                <FileText className="h-3 w-3 shrink-0 text-rose-600" />
                                <span className="max-w-[200px] truncate">
                                  {doc.originalName}
                                </span>
                              </a>
                              <a
                                href={`/api/documents/${doc.id}?download=1`}
                                className="border-l border-rose-200/80 px-1.5 py-0.5 text-rose-600 hover:bg-rose-100/90 hover:text-rose-800"
                                title={`Descargar ${doc.originalName}`}
                                aria-label={`Descargar ${doc.originalName}`}
                              >
                                <Download className="h-3 w-3" />
                              </a>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}

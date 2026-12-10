"use client";

import * as React from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  BellRing,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Edit3,
  FileSpreadsheet,
  FileText,
  FilterX,
  GripVertical,
  Hash,
  Landmark,
  NotebookPen,
  Paperclip,
  Printer,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { GrantDTO, GrantStatusType } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { formatCurrency, formatDate, getDaysUntilDeadline } from "@/lib/utils";
import {
  ALERT_SEVERITY_META,
  getActiveAlerts,
  getAlertsTooltip,
  getHighestAlertSeverity,
} from "@/lib/alerts";

interface GrantsColumnProps {
  grants: GrantDTO[];
  totalGrantsCount: number;
  selectedGrantId: string | null;
  highlightedGrantIds: Set<string>;
  canEdit: boolean;
  onSelectGrant: (grantId: string | null) => void;
  onReorderGrants: (newOrderedGrants: GrantDTO[]) => void;
  onEditGrant: (grant: GrantDTO) => void;
  onDeleteGrant: (grant: GrantDTO) => void;
  onOpenNoteForGrant: (grantId: string) => void;
  onOpenBudgetModForGrant: (grantId: string) => void;
  isReordering?: boolean;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  statusFilter: GrantStatusType | "ALL";
  onStatusFilterChange: (value: GrantStatusType | "ALL") => void;
  bodyFilter: string;
  onBodyFilterChange: (value: string) => void;
  grantingBodies: string[];
  balanceFilter: "ALL" | "AVAILABLE" | "FULL";
  onBalanceFilterChange: (value: "ALL" | "AVAILABLE" | "FULL") => void;
  onClearFilters: () => void;
}

const STATUS_BADGE_MAP: Record<
  GrantStatusType,
  { label: string; variant: "info" | "warning" | "success" | "secondary" }
> = {
  CONCEDIDA: { label: "Concedida", variant: "info" },
  EN_EJECUCION: { label: "En Ejecución", variant: "warning" },
  JUSTIFICADA: { label: "Justificada", variant: "success" },
  CERRADA: { label: "Cerrada", variant: "secondary" },
};

interface SortableGrantCardProps {
  grant: GrantDTO;
  isSelected: boolean;
  isLinked: boolean;
  isExpanded: boolean;
  canEdit: boolean;
  onToggleExpand: () => void;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenNote: () => void;
  onOpenBudgetMod: () => void;
}

function SortableGrantCard({
  grant,
  isSelected,
  isLinked,
  isExpanded,
  canEdit,
  onToggleExpand,
  onSelect,
  onEdit,
  onDelete,
  onOpenNote,
  onOpenBudgetMod,
}: SortableGrantCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: grant.id, disabled: !canEdit });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : undefined,
  };

  const statusMeta = STATUS_BADGE_MAP[grant.status];
  const deadlineInfo = getDaysUntilDeadline(grant.justificationDeadline);
  const [docsExpanded, setDocsExpanded] = React.useState(false);
  const activeAlerts = React.useMemo(
    () => getActiveAlerts(grant.alerts),
    [grant.alerts]
  );
  const highestAlertSeverity = getHighestAlertSeverity(grant.alerts);

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={`group relative rounded-xl border transition-all cursor-pointer select-none ${
        isExpanded ? "p-3.5" : "px-3 py-2.5"
      } ${
        isDragging
          ? "pastel-card-selected shadow-xl opacity-95"
          : isSelected
          ? "pastel-card-selected"
          : isLinked
          ? "pastel-card-linked"
          : "pastel-card hover:shadow-xs"
      }`}
    >
      <div className="flex items-start gap-2">
        {/* Manejador Drag & Drop (solo para usuarios con permiso de edición) */}
        {canEdit && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className="mt-0.5 cursor-grab active:cursor-grabbing rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none shrink-0"
            title="Arrastrar para reordenar prioridad de la subvención"
            aria-label="Reordenar subvención"
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}

        <div className="min-w-0 flex-1">
          {/* Fila Principal (siempre visible): Título + Botón Desplegar/Minimizar */}
          <div className="flex items-start justify-between gap-2">
            <h3
              className={`text-xs font-bold leading-snug text-slate-800 ${
                isExpanded ? "" : "line-clamp-2"
              }`}
            >
              {grant.title}
            </h3>

            <div className="flex shrink-0 items-center gap-1">
              {activeAlerts.length > 0 && highestAlertSeverity && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenNote();
                  }}
                  className={`inline-flex h-5 items-center gap-0.5 rounded-full border-[1.5px] px-1.5 text-[10px] font-extrabold leading-none shadow-2xs transition-colors ${ALERT_SEVERITY_META[highestAlertSeverity].cardIndicatorClass}`}
                  title={getAlertsTooltip(grant.alerts)}
                  aria-label={`${activeAlerts.length} alertas activas`}
                >
                  <BellRing className="h-2.5 w-2.5 shrink-0" />
                  <span>{activeAlerts.length}</span>
                </button>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand();
                }}
                aria-expanded={isExpanded}
                className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                title={isExpanded ? "Minimizar subvención" : "Desplegar detalles de la subvención"}
                aria-label={isExpanded ? "Minimizar subvención" : "Desplegar subvención"}
              >
                {isExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* Contenido detallado (solo visible al desplegar) */}
          {isExpanded && (
            <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5">
              {/* Estado + Aplic. Ingresos + Acciones CRUD */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={statusMeta.variant} className="text-[10px]">
                    {statusMeta.label}
                  </Badge>
                  {grant.revenueBudgetApp && (
                    <span
                      className="inline-flex items-center gap-1 rounded-md border border-indigo-200/80 bg-indigo-50/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-900"
                      title="Aplicación Presupuestaria de Ingresos"
                    >
                      <Hash className="h-2.5 w-2.5 text-indigo-600" />
                      Ing: {grant.revenueBudgetApp}
                    </span>
                  )}
                </div>

                <div
                  className="flex items-center gap-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {canEdit && (
                    <button
                      type="button"
                      onClick={onOpenBudgetMod}
                      className="rounded p-1 text-sky-600 hover:bg-sky-50 hover:text-sky-800"
                      title="Generar expediente de modificación presupuestaria (4 PDFs)"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <a
                    href={`/api/reports/grant/${grant.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                    title="Imprimir / emitir informe PDF resumido de esta subvención y sus proyectos"
                    aria-label="Imprimir informe de esta subvención"
                  >
                    <Printer className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={onOpenNote}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    title={
                      canEdit
                        ? "Ver/editar notas y alertas de esta subvención"
                        : "Ver notas y alertas de esta subvención"
                    }
                  >
                    <NotebookPen className="h-3.5 w-3.5" />
                  </button>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={onEdit}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="Editar subvención"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={onDelete}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Eliminar subvención"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Administración Otorgante */}
              <p className="flex items-center gap-1 text-[11px] text-slate-500 line-clamp-1">
                <Building2 className="h-3 w-3 shrink-0 text-slate-400" />
                <span className="truncate">{grant.grantingBody}</span>
              </p>

              {/* Importe Total y % Asignado a Proyectos */}
              <div className="pastel-subtle-box rounded-lg border p-2.5 space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] text-slate-500">Importe Concedido</span>
                  <span className="font-mono text-sm font-bold text-slate-800">
                    {formatCurrency(grant.totalAmount)}
                  </span>
                </div>

                <Progress value={grant.allocatedPercentage} />

                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-700">
                    Asignado:{" "}
                    <strong className="font-mono">{grant.allocatedPercentage}%</strong> (
                    {formatCurrency(grant.allocatedTotal)})
                  </span>
                  <span className="font-mono text-slate-500">
                    Disp: {formatCurrency(grant.availableAmount)}
                  </span>
                </div>
              </div>

              {/* Fecha límite de justificación y nº proyectos */}
              <div className="flex items-center justify-between pt-0.5 text-[11px]">
                <div className="flex items-center gap-1 text-slate-600">
                  <CalendarClock
                    className={`h-3.5 w-3.5 shrink-0 ${
                      deadlineInfo.isExpired
                        ? "text-rose-500"
                        : deadlineInfo.isUrgent
                        ? "text-amber-500"
                        : "text-slate-400"
                    }`}
                  />
                  <span>
                    Justificación:{" "}
                    <strong
                      className={
                        deadlineInfo.isExpired
                          ? "text-rose-700"
                          : deadlineInfo.isUrgent
                          ? "text-amber-700"
                          : "text-slate-700"
                      }
                    >
                      {formatDate(grant.justificationDeadline)}
                    </strong>
                  </span>
                </div>

                <span className="pastel-accent-pill rounded-full border px-2 py-0.5 text-[10px] font-semibold">
                  {grant.allocations.length}{" "}
                  {grant.allocations.length === 1 ? "proyecto" : "proyectos"}
                </span>
              </div>

              {/* Documentos PDF incorporados a la subvención (minimizado por defecto y desplegable) */}
              {grant.documents && grant.documents.length > 0 && (
                <div
                  className="border-t border-slate-100 pt-2 space-y-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setDocsExpanded((prev) => !prev)}
                    aria-expanded={docsExpanded}
                    className="flex w-full items-center justify-between gap-1.5 rounded-md px-1 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 transition-colors"
                    title={
                      docsExpanded
                        ? "Minimizar documentos PDF"
                        : "Desplegar documentos PDF"
                    }
                  >
                    <span className="inline-flex items-center gap-1">
                      {docsExpanded ? (
                        <ChevronDown className="h-3 w-3 text-slate-500" />
                      ) : (
                        <ChevronRight className="h-3 w-3 text-slate-500" />
                      )}
                      <Paperclip className="h-3 w-3 text-rose-600" />
                      Documentos PDF ({grant.documents.length})
                    </span>
                    <span className="text-[10px] font-medium normal-case tracking-normal text-slate-400">
                      {docsExpanded ? "Ocultar" : "Desplegar"}
                    </span>
                  </button>

                  {docsExpanded && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {grant.documents.map((doc) => (
                        <a
                          key={doc.id}
                          href={`/api/documents/${doc.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-full items-center gap-1 rounded-md border border-rose-200/80 bg-rose-50/70 px-2 py-0.5 text-[10px] font-medium text-rose-900 hover:bg-rose-100/80 transition-colors"
                          title={
                            doc.aiSummary
                              ? `${doc.originalName} — ${doc.aiSummary}`
                              : `Abrir PDF: ${doc.originalName}`
                          }
                        >
                          <FileText className="h-3 w-3 shrink-0 text-rose-600" />
                          <span className="truncate max-w-[180px]">
                            {doc.originalName}
                          </span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function GrantsColumn({
  grants,
  totalGrantsCount,
  selectedGrantId,
  highlightedGrantIds,
  canEdit,
  onSelectGrant,
  onReorderGrants,
  onEditGrant,
  onDeleteGrant,
  onOpenNoteForGrant,
  onOpenBudgetModForGrant,
  isReordering,
  searchQuery,
  onSearchQueryChange,
  statusFilter,
  onStatusFilterChange,
  bodyFilter,
  onBodyFilterChange,
  grantingBodies,
  balanceFilter,
  onBalanceFilterChange,
  onClearFilters,
}: GrantsColumnProps) {
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(() => new Set());
  const [showFilters, setShowFilters] = React.useState(false);

  const activeFiltersCount =
    (statusFilter !== "ALL" ? 1 : 0) +
    (bodyFilter !== "ALL" ? 1 : 0) +
    (balanceFilter !== "ALL" ? 1 : 0);
  const hasAnyFilter = Boolean(searchQuery.trim()) || activeFiltersCount > 0;

  const toggleExpand = React.useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const allExpanded =
    grants.length > 0 && grants.every((g) => expandedIds.has(g.id));

  const handleToggleAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(grants.map((g) => g.id)));
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    if (!canEdit) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = grants.findIndex((g) => g.id === active.id);
    const newIndex = grants.findIndex((g) => g.id === over.id);

    if (oldIndex !== -1 && newIndex !== -1) {
      const reordered = arrayMove(grants, oldIndex, newIndex).map((item, idx) => ({
        ...item,
        displayOrder: idx,
      }));
      onReorderGrants(reordered);
    }
  };

  const totalConcedido = grants.reduce((acc, g) => acc + g.totalAmount, 0);
  const totalAsignado = grants.reduce((acc, g) => acc + g.allocatedTotal, 0);

  return (
    <section
      aria-label="Columna de Subvenciones"
      className="pastel-col-grants flex h-full w-full lg:w-[30%] flex-col border-r overflow-hidden transition-colors duration-200"
    >
      {/* Cabecera de Columna */}
      <div className="pastel-col-header shrink-0 border-b px-4 py-3 transition-colors duration-200">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Landmark className="h-4 w-4 text-slate-700" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Subvenciones (
              {hasAnyFilter
                ? `${grants.length} de ${totalGrantsCount}`
                : grants.length}
              )
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            {isReordering && (
              <span className="text-[10px] font-medium text-slate-600 animate-pulse">
                Guardando orden...
              </span>
            )}
            {grants.length > 0 && (
              <button
                type="button"
                onClick={handleToggleAll}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-white hover:text-slate-900 transition-colors"
                title={allExpanded ? "Minimizar todas las subvenciones" : "Desplegar todas las subvenciones"}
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
            {selectedGrantId && (
              <button
                type="button"
                onClick={() => onSelectGrant(null)}
                className="pastel-accent-bg inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-white transition-colors"
                title="Quitar filtro y mostrar todos los proyectos"
              >
                <FilterX className="h-3 w-3" />
                Ver todos
              </button>
            )}
          </div>
        </div>

        {/* Resumen Financiero de Subvenciones Listadas */}
        <div className="pastel-subtle-box mt-2 flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] border">
          <span className="text-slate-500">
            Total Concedido:{" "}
            <strong className="font-mono text-slate-800">
              {formatCurrency(totalConcedido)}
            </strong>
          </span>
          <span className="text-slate-500">
            Asignado:{" "}
            <strong className="font-mono text-emerald-700">
              {formatCurrency(totalAsignado)}
            </strong>
          </span>
        </div>

        {/* Buscador y Filtros Dedicados de Subvenciones */}
        <div className="mt-2 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <div className="flex flex-1 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white/95 px-2.5 py-1.5 focus-within:border-slate-400">
              <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Filtrar subvención, organismo, aplic. ing..."
                className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                aria-label="Filtrar subvenciones"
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
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                showFilters || activeFiltersCount > 0
                  ? "pastel-accent-bg border-transparent text-white"
                  : "border-slate-200 bg-white/95 text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
              title="Mostrar u ocultar filtros de subvenciones"
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>Filtros{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ""}</span>
            </button>
          </div>

          {showFilters && (
            <div className="rounded-lg border border-slate-200/90 bg-white/95 p-2 space-y-1.5 text-[11px]">
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    onStatusFilterChange(e.target.value as GrantStatusType | "ALL")
                  }
                  className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                  aria-label="Filtrar subvenciones por estado"
                >
                  <option value="ALL">Estado: Todos</option>
                  <option value="CONCEDIDA">Concedida</option>
                  <option value="EN_EJECUCION">En Ejecución</option>
                  <option value="JUSTIFICADA">Justificada</option>
                  <option value="CERRADA">Cerrada</option>
                </select>

                <select
                  value={balanceFilter}
                  onChange={(e) =>
                    onBalanceFilterChange(
                      e.target.value as "ALL" | "AVAILABLE" | "FULL"
                    )
                  }
                  className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                  aria-label="Filtrar subvenciones por saldo"
                >
                  <option value="ALL">Saldo: Todas</option>
                  <option value="AVAILABLE">Con saldo disponible</option>
                  <option value="FULL">100% asignadas</option>
                </select>
              </div>

              {grantingBodies.length > 0 && (
                <select
                  value={bodyFilter}
                  onChange={(e) => onBodyFilterChange(e.target.value)}
                  className="h-7 w-full rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                  aria-label="Filtrar por organismo otorgante"
                >
                  <option value="ALL">Organismo: Todos</option>
                  {grantingBodies.map((body) => (
                    <option key={body} value={body}>
                      {body}
                    </option>
                  ))}
                </select>
              )}

              {hasAnyFilter && (
                <div className="flex justify-end pt-0.5">
                  <button
                    type="button"
                    onClick={onClearFilters}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 hover:underline"
                  >
                    <X className="h-3 w-3" />
                    Limpiar filtros de subvenciones
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Lista Ordenable con Scroll Interno Independiente */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {grants.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/80 bg-white/80 p-4 text-center">
            <Landmark className="h-6 w-6 text-slate-300 mb-1.5" />
            <p className="text-xs font-medium text-slate-600">
              No hay subvenciones que coincidan con el filtro actual
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Ajuste la búsqueda o cree una nueva subvención desde la barra superior.
            </p>
            {hasAnyFilter && (
              <button
                type="button"
                onClick={onClearFilters}
                className="mt-2.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <FilterX className="h-3 w-3" />
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={grants.map((g) => g.id)}
              strategy={verticalListSortingStrategy}
            >
              {grants.map((grant) => (
                <SortableGrantCard
                  key={grant.id}
                  grant={grant}
                  isSelected={selectedGrantId === grant.id}
                  isLinked={highlightedGrantIds.has(grant.id)}
                  isExpanded={expandedIds.has(grant.id)}
                  canEdit={canEdit}
                  onToggleExpand={() => toggleExpand(grant.id)}
                  onSelect={() =>
                    onSelectGrant(selectedGrantId === grant.id ? null : grant.id)
                  }
                  onEdit={() => onEditGrant(grant)}
                  onDelete={() => onDeleteGrant(grant)}
                  onOpenNote={() => onOpenNoteForGrant(grant.id)}
                  onOpenBudgetMod={() => onOpenBudgetModForGrant(grant.id)}
                />
              ))}
            </SortableContext>
          </DndContext>
        )}
      </div>
    </section>
  );
}

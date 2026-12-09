"use client";

import * as React from "react";
import { BellRing, Plus, Trash2 } from "lucide-react";
import { AlertFormItem, AlertSeverityType } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { ALERT_SEVERITY_META } from "@/lib/alerts";

interface AlertsFieldSectionProps {
  alerts: AlertFormItem[];
  onChange: (next: AlertFormItem[]) => void;
  entityLabel: "subvención" | "proyecto";
}

const SEVERITY_OPTIONS: { value: AlertSeverityType; label: string }[] = [
  { value: "CRITICAL", label: "Urgente" },
  { value: "WARNING", label: "Aviso" },
  { value: "INFO", label: "Informativa" },
];

export function AlertsFieldSection({
  alerts,
  onChange,
  entityLabel,
}: AlertsFieldSectionProps) {
  const handleAdd = () => {
    onChange([
      ...alerts,
      {
        message: "",
        severity: "WARNING",
        isResolved: false,
      },
    ]);
  };

  const handleUpdate = (
    index: number,
    patch: Partial<AlertFormItem>
  ) => {
    onChange(
      alerts.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const handleRemove = (index: number) => {
    onChange(alerts.filter((_, idx) => idx !== index));
  };

  return (
    <div className="rounded-lg border border-amber-200/90 bg-amber-50/35 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-950 flex items-center gap-1.5">
            <BellRing className="h-3.5 w-3.5 text-amber-600" />
            Mensajes de Alerta (Vista Lateral Derecha)
          </h3>
          <p className="text-[11px] text-slate-500">
            Avisos destacados de seguimiento que aparecerán en el panel derecho al seleccionar{" "}
            {entityLabel === "subvención" ? "esta subvención" : "este proyecto"}.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAdd}
          className="h-7 shrink-0 bg-white px-2.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          Añadir alerta
        </Button>
      </div>

      {alerts.length === 0 ? (
        <p className="rounded-md border border-dashed border-amber-200/80 bg-white/70 py-2.5 text-center text-[11px] text-slate-500">
          Sin mensajes de alerta configurados. Pulse «Añadir alerta» para crear uno.
        </p>
      ) : (
        <div className="space-y-2">
          {alerts.map((item, idx) => {
            const meta = ALERT_SEVERITY_META[item.severity];
            return (
              <div
                key={item.id ?? `new-${idx}`}
                className={`rounded-md border border-l-[3px] p-2 space-y-1.5 ${
                  item.isResolved
                    ? "border-slate-200 border-l-slate-400 bg-slate-50/80 opacity-75"
                    : meta.containerClass
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <select
                      value={item.severity}
                      onChange={(e) =>
                        handleUpdate(idx, {
                          severity: e.target.value as AlertSeverityType,
                        })
                      }
                      className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-800"
                      aria-label="Nivel de alerta"
                    >
                      {SEVERITY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    {item.id && (
                      <label className="inline-flex items-center gap-1 text-[11px] text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(item.isResolved)}
                          onChange={(e) =>
                            handleUpdate(idx, { isResolved: e.target.checked })
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 accent-emerald-600"
                        />
                        Resuelta
                      </label>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemove(idx)}
                    className="rounded p-1 text-slate-500 hover:bg-rose-100 hover:text-rose-700"
                    title="Quitar mensaje de alerta"
                    aria-label="Quitar mensaje de alerta"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <textarea
                  value={item.message}
                  onChange={(e) =>
                    handleUpdate(idx, { message: e.target.value })
                  }
                  rows={2}
                  placeholder={
                    entityLabel === "subvención"
                      ? "Ej: Plazo de justificación próximo, subsanación o remanente pendiente..."
                      : "Ej: Contrato pendiente de adjudicar, requerimiento de Intervención..."
                  }
                  className="w-full resize-none rounded-md border border-slate-200/90 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

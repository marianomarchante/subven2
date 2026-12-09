import { AlertDTO, AlertSeverityType } from "@/types/domain";

export const ALERT_SEVERITY_ORDER: Record<AlertSeverityType, number> = {
  CRITICAL: 0,
  WARNING: 1,
  INFO: 2,
};

export const ALERT_SEVERITY_META: Record<
  AlertSeverityType,
  {
    label: string;
    shortLabel: string;
    containerClass: string;
    badgeClass: string;
    iconClass: string;
    dotClass: string;
    cardIndicatorClass: string;
    pillActiveClass: string;
  }
> = {
  CRITICAL: {
    label: "Urgente",
    shortLabel: "Urgente",
    containerClass:
      "border-rose-300/90 border-l-rose-600 bg-rose-50/90 text-rose-950",
    badgeClass: "border-rose-300 bg-rose-100 text-rose-800",
    iconClass: "text-rose-600",
    dotClass: "bg-rose-500",
    cardIndicatorClass:
      "border-rose-500 bg-rose-100 text-rose-800 hover:bg-rose-200/80",
    pillActiveClass: "border-rose-400 bg-rose-100 text-rose-900 font-semibold",
  },
  WARNING: {
    label: "Aviso",
    shortLabel: "Aviso",
    containerClass:
      "border-amber-300/90 border-l-amber-500 bg-amber-50/90 text-amber-950",
    badgeClass: "border-amber-300 bg-amber-100 text-amber-900",
    iconClass: "text-amber-600",
    dotClass: "bg-amber-500",
    cardIndicatorClass:
      "border-amber-500 bg-amber-100 text-amber-900 hover:bg-amber-200/80",
    pillActiveClass:
      "border-amber-400 bg-amber-100 text-amber-950 font-semibold",
  },
  INFO: {
    label: "Informativa",
    shortLabel: "Info",
    containerClass:
      "border-sky-300/90 border-l-sky-500 bg-sky-50/90 text-sky-950",
    badgeClass: "border-sky-300 bg-sky-100 text-sky-800",
    iconClass: "text-sky-600",
    dotClass: "bg-sky-500",
    cardIndicatorClass:
      "border-sky-500 bg-sky-100 text-sky-800 hover:bg-sky-200/80",
    pillActiveClass: "border-sky-400 bg-sky-100 text-sky-900 font-semibold",
  },
};

export function sortAlerts<
  T extends { isResolved: boolean; severity: AlertSeverityType; createdAt: string }
>(alerts: T[]): T[] {
  return [...alerts].sort((a, b) => {
    if (a.isResolved !== b.isResolved) {
      return a.isResolved ? 1 : -1;
    }
    const sevDiff =
      ALERT_SEVERITY_ORDER[a.severity] - ALERT_SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export function getActiveAlerts(alerts?: AlertDTO[]): AlertDTO[] {
  if (!alerts || alerts.length === 0) return [];
  return sortAlerts(alerts.filter((a) => !a.isResolved));
}

export function getHighestAlertSeverity(
  alerts?: AlertDTO[]
): AlertSeverityType | null {
  const active = getActiveAlerts(alerts);
  if (active.length === 0) return null;
  return active[0].severity;
}

export function getAlertsTooltip(alerts?: AlertDTO[]): string {
  const active = getActiveAlerts(alerts);
  if (active.length === 0) return "";
  const header =
    active.length === 1
      ? "1 alerta activa:"
      : `${active.length} alertas activas:`;
  const lines = active
    .slice(0, 3)
    .map(
      (a) => `• [${ALERT_SEVERITY_META[a.severity].shortLabel}] ${a.message}`
    );
  if (active.length > 3) {
    lines.push(`… y ${active.length - 3} más`);
  }
  return `${header}\n${lines.join("\n")}`;
}

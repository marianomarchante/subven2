import { UserRoleType } from "@/types/domain";

export const USER_ROLE_META: Record<
  UserRoleType,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
  }
> = {
  EDITOR: {
    label: "Edición de Contenidos",
    shortLabel: "Edición",
    description:
      "Acceso completo para crear, editar y eliminar subvenciones, proyectos, alertas, notas, documentos PDF y gestionar usuarios.",
    badgeClass: "border-indigo-200 bg-indigo-50 text-indigo-800",
  },
  VIEWER: {
    label: "Solo Consulta",
    shortLabel: "Solo Consulta",
    description:
      "Acceso de lectura para consultar subvenciones, proyectos, alertas, notas y ver o descargar documentos PDF, sin permiso de edición.",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-900",
  },
};

export function canUserEdit(role?: UserRoleType | null): boolean {
  return role === "EDITOR";
}

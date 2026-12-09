"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Eye,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthUserDTO, UserDTO, UserRoleType } from "@/types/domain";
import {
  createUserAction,
  deleteUserAction,
  listUsersAction,
  updateUserAction,
} from "@/actions/users";
import { USER_ROLE_META } from "@/lib/roles";
import { formatDate } from "@/lib/utils";

interface UsersModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: AuthUserDTO;
  isFallbackMode?: boolean;
  onCurrentUserUpdated?: (updated: AuthUserDTO) => void;
}

export function UsersModal({
  open,
  onClose,
  currentUser,
  isFallbackMode = false,
  onCurrentUserUpdated,
}: UsersModalProps) {
  const [users, setUsers] = React.useState<UserDTO[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  // Estado del formulario crear / editar usuario
  const [formMode, setFormMode] = React.useState<"CLOSED" | "CREATE" | "EDIT">(
    "CLOSED"
  );
  const [editingUserId, setEditingUserId] = React.useState<string | null>(null);
  const [fullName, setFullName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState<UserRoleType>("VIEWER");
  const [isActive, setIsActive] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  const loadUsers = React.useCallback(async () => {
    if (isFallbackMode) {
      setUsers([
        {
          id: currentUser.id,
          username: currentUser.username,
          fullName: currentUser.fullName,
          role: currentUser.role,
          isActive: true,
          lastLoginAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const res = await listUsersAction();
      if (!res.success || !res.data) {
        setError(res.error || "No se pudo cargar la lista de usuarios.");
      } else {
        setUsers(res.data);
      }
    } finally {
      setIsLoading(false);
    }
  }, [isFallbackMode, currentUser]);

  React.useEffect(() => {
    if (open) {
      setFormMode("CLOSED");
      setEditingUserId(null);
      setError(null);
      setFeedback(null);
      void loadUsers();
    }
  }, [open, loadUsers]);

  const openCreateForm = () => {
    setFormMode("CREATE");
    setEditingUserId(null);
    setFullName("");
    setUsername("");
    setPassword("");
    setRole("VIEWER");
    setIsActive(true);
    setError(null);
    setFeedback(null);
  };

  const openEditForm = (u: UserDTO) => {
    setFormMode("EDIT");
    setEditingUserId(u.id);
    setFullName(u.fullName);
    setUsername(u.username);
    setPassword("");
    setRole(u.role);
    setIsActive(u.isActive);
    setError(null);
    setFeedback(null);
  };

  const closeForm = () => {
    setFormMode("CLOSED");
    setEditingUserId(null);
    setPassword("");
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    if (isFallbackMode) {
      setError(
        "La gestión de usuarios requiere conexión activa con la base de datos PostgreSQL."
      );
      return;
    }

    setIsSaving(true);
    try {
      if (formMode === "CREATE") {
        const res = await createUserAction({
          username: username.trim(),
          fullName: fullName.trim(),
          password,
          role,
        });
        if (!res.success || !res.data) {
          setError(res.error || "No se pudo crear el usuario.");
          return;
        }
        setUsers((prev) => [...prev, res.data!]);
        setFeedback(`Usuario "${res.data.username}" creado correctamente.`);
        closeForm();
      } else if (formMode === "EDIT" && editingUserId) {
        const res = await updateUserAction({
          id: editingUserId,
          username: username.trim(),
          fullName: fullName.trim(),
          role,
          isActive,
          newPassword: password.trim() ? password : undefined,
        });
        if (!res.success || !res.data) {
          setError(res.error || "No se pudo actualizar el usuario.");
          return;
        }
        setUsers((prev) =>
          prev.map((u) => (u.id === res.data!.id ? res.data! : u))
        );
        if (res.data.id === currentUser.id) {
          onCurrentUserUpdated?.({
            id: res.data.id,
            username: res.data.username,
            fullName: res.data.fullName,
            role: res.data.role,
            isActive: res.data.isActive,
          });
        }
        setFeedback(`Usuario "${res.data.username}" actualizado correctamente.`);
        closeForm();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteUser = async (target: UserDTO) => {
    if (isFallbackMode) return;
    const confirmed = window.confirm(
      `¿Confirma la eliminación permanente del usuario "${target.fullName}" (@${target.username})?`
    );
    if (!confirmed) return;

    setDeletingId(target.id);
    setError(null);
    setFeedback(null);
    try {
      const res = await deleteUserAction(target.id);
      if (!res.success) {
        setError(res.error || "No se pudo eliminar el usuario.");
        return;
      }
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      if (editingUserId === target.id) {
        closeForm();
      }
      setFeedback(`Usuario "${target.username}" eliminado.`);
    } finally {
      setDeletingId(null);
    }
  };

  const activeEditorsCount = users.filter(
    (u) => u.role === "EDITOR" && u.isActive
  ).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Gestión de Usuarios y Permisos"
      description="Administre las cuentas de acceso con perfil de Solo Consulta o Edición de Contenidos."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Resumen de Perfiles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/60 p-2.5">
            <div className="flex items-center gap-1.5 font-bold text-indigo-900">
              <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
              Edición de Contenidos
            </div>
            <p className="mt-1 text-[11px] text-indigo-900/80 leading-snug">
              {USER_ROLE_META.EDITOR.description}
            </p>
          </div>
          <div className="rounded-lg border border-amber-200/80 bg-amber-50/60 p-2.5">
            <div className="flex items-center gap-1.5 font-bold text-amber-900">
              <Eye className="h-3.5 w-3.5 text-amber-600" />
              Solo Consulta
            </div>
            <p className="mt-1 text-[11px] text-amber-900/80 leading-snug">
              {USER_ROLE_META.VIEWER.description}
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {feedback && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{feedback}</span>
          </div>
        )}

        {/* Formulario de Alta / Edición */}
        {formMode !== "CLOSED" && (
          <form
            onSubmit={handleSubmitForm}
            className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                {formMode === "CREATE"
                  ? "Nuevo Usuario"
                  : "Editar Usuario"}
              </h3>
              <button
                type="button"
                onClick={closeForm}
                className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                  Nombre Completo *
                </label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ej: María López (Intervención)"
                  className="bg-white h-8 text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                  Usuario (Login) *
                </label>
                <Input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej: mlopez"
                  className="bg-white h-8 font-mono text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                  Tipo de Usuario (Permisos) *
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRoleType)}
                  className="flex h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                >
                  <option value="VIEWER">Solo Consulta (lectura)</option>
                  <option value="EDITOR">
                    Edición de Contenidos (lectura y escritura)
                  </option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                  {formMode === "CREATE"
                    ? "Contraseña inicial *"
                    : "Nueva contraseña (opcional)"}
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      formMode === "CREATE"
                        ? "Mínimo 6 caracteres"
                        : "Dejar vacío para mantener"
                    }
                    className="bg-white h-8 pl-8 text-xs"
                    required={formMode === "CREATE"}
                  />
                </div>
              </div>
            </div>

            {formMode === "EDIT" && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={isActive}
                  disabled={editingUserId === currentUser.id}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                />
                <span>Cuenta activa (puede iniciar sesión)</span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={closeForm}
                disabled={isSaving}
              >
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={isSaving}>
                {isSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Guardando...
                  </>
                ) : formMode === "CREATE" ? (
                  "Crear Usuario"
                ) : (
                  "Guardar Cambios"
                )}
              </Button>
            </div>
          </form>
        )}

        {/* Cabecera del Listado */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
            <Users className="h-4 w-4 text-slate-600" />
            <span>Usuarios Registrados ({users.length})</span>
          </div>
          {formMode === "CLOSED" && !isFallbackMode && (
            <Button type="button" size="sm" onClick={openCreateForm}>
              <Plus className="h-3.5 w-3.5" />
              Nuevo Usuario
            </Button>
          )}
        </div>

        {/* Lista de Usuarios */}
        {isLoading ? (
          <div className="flex items-center justify-center py-8 text-xs text-slate-500 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cargando usuarios...
          </div>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
            {users.map((u) => {
              const roleMeta = USER_ROLE_META[u.role];
              const isSelf = u.id === currentUser.id;
              const isOnlyActiveEditor =
                u.role === "EDITOR" && u.isActive && activeEditorsCount <= 1;

              return (
                <div
                  key={u.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-xs transition-colors ${
                    u.isActive
                      ? "border-slate-200 bg-white"
                      : "border-slate-200/80 bg-slate-50 opacity-75"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900 truncate">
                        {u.fullName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        @{u.username}
                      </span>
                      {isSelf && (
                        <span className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0 text-[10px] font-semibold text-slate-700">
                          Tú
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${roleMeta.badgeClass}`}
                      >
                        {u.role === "EDITOR" ? (
                          <ShieldCheck className="h-3 w-3" />
                        ) : (
                          <Eye className="h-3 w-3" />
                        )}
                        {roleMeta.label}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                          u.isActive ? "text-emerald-700" : "text-rose-600"
                        }`}
                      >
                        {u.isActive ? (
                          <>
                            <UserCheck className="h-3 w-3" /> Activo
                          </>
                        ) : (
                          <>
                            <UserX className="h-3 w-3" /> Desactivado
                          </>
                        )}
                      </span>

                      <span className="text-[10px] text-slate-400">
                        {u.lastLoginAt
                          ? `Último acceso: ${formatDate(u.lastLoginAt)}`
                          : "Sin accesos previos"}
                      </span>
                    </div>
                  </div>

                  {!isFallbackMode && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(u)}
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        title="Editar usuario, rol o contraseña"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isSelf || isOnlyActiveEditor || deletingId === u.id}
                        onClick={() => handleDeleteUser(u)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                        title={
                          isSelf
                            ? "No puede eliminar su propia cuenta"
                            : isOnlyActiveEditor
                            ? "No se puede eliminar el único editor activo"
                            : "Eliminar usuario"
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex justify-end border-t border-slate-100 pt-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

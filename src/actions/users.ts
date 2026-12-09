"use server";

import { prisma } from "@/lib/prisma";
import {
  hashPassword,
  normalizeUsername,
  requireActionEditor,
  validatePassword,
  validateUsername,
} from "@/lib/auth";
import {
  ActionResponse,
  CreateUserInput,
  UpdateUserInput,
  UserDTO,
  UserRoleType,
} from "@/types/domain";

const VALID_ROLES: UserRoleType[] = ["VIEWER", "EDITOR"];

function normalizeRole(role?: string): UserRoleType {
  return VALID_ROLES.includes(role as UserRoleType)
    ? (role as UserRoleType)
    : "VIEWER";
}

function toUserDTO(u: {
  id: string;
  username: string;
  fullName: string;
  role: string;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): UserDTO {
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    role: u.role as UserRoleType,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}

export async function listUsersAction(): Promise<ActionResponse<UserDTO[]>> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    const users = await prisma.user.findMany({
      orderBy: [{ role: "desc" }, { isActive: "desc" }, { fullName: "asc" }],
    });
    return { success: true, data: users.map(toUserDTO) };
  } catch (error) {
    console.error("Error en listUsersAction:", error);
    return {
      success: false,
      error: "No se pudo cargar la lista de usuarios.",
    };
  }
}

export async function createUserAction(
  input: CreateUserInput
): Promise<ActionResponse<UserDTO>> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    const username = normalizeUsername(input.username);
    const fullName = (input.fullName ?? "").trim();
    const role = normalizeRole(input.role);

    const usernameError = validateUsername(username);
    if (usernameError) return { success: false, error: usernameError };

    if (!fullName || fullName.length < 2) {
      return {
        success: false,
        error: "El nombre completo debe tener al menos 2 caracteres.",
      };
    }

    const passwordError = validatePassword(input.password);
    if (passwordError) return { success: false, error: passwordError };

    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) {
      return {
        success: false,
        error: `Ya existe un usuario con el identificador "${username}".`,
      };
    }

    const created = await prisma.user.create({
      data: {
        username,
        fullName: fullName.slice(0, 120),
        passwordHash: hashPassword(input.password),
        role,
        isActive: true,
      },
    });

    return { success: true, data: toUserDTO(created) };
  } catch (error) {
    console.error("Error en createUserAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `No se pudo crear el usuario: ${error.message}`
          : "Error inesperado al crear el usuario.",
    };
  }
}

export async function updateUserAction(
  input: UpdateUserInput
): Promise<ActionResponse<UserDTO>> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    const username = normalizeUsername(input.username);
    const fullName = (input.fullName ?? "").trim();
    const role = normalizeRole(input.role);
    const isActive = Boolean(input.isActive);

    const usernameError = validateUsername(username);
    if (usernameError) return { success: false, error: usernameError };

    if (!fullName || fullName.length < 2) {
      return {
        success: false,
        error: "El nombre completo debe tener al menos 2 caracteres.",
      };
    }

    if (input.newPassword && input.newPassword.length > 0) {
      const passwordError = validatePassword(input.newPassword);
      if (passwordError) return { success: false, error: passwordError };
    }

    const target = await prisma.user.findUnique({ where: { id: input.id } });
    if (!target) {
      return { success: false, error: "El usuario seleccionado no existe." };
    }

    if (target.username !== username) {
      const duplicate = await prisma.user.findUnique({ where: { username } });
      if (duplicate) {
        return {
          success: false,
          error: `Ya existe otro usuario con el identificador "${username}".`,
        };
      }
    }

    // Impedir quedarse sin al menos un usuario EDITOR activo
    const wasActiveEditor = target.role === "EDITOR" && target.isActive;
    const willRemainActiveEditor = role === "EDITOR" && isActive;
    if (wasActiveEditor && !willRemainActiveEditor) {
      const activeEditorsCount = await prisma.user.count({
        where: { role: "EDITOR", isActive: true },
      });
      if (activeEditorsCount <= 1) {
        return {
          success: false,
          error:
            "Debe existir al menos un usuario activo con perfil de Edición de Contenidos.",
        };
      }
    }

    // Evitar que el usuario actual se desactive a sí mismo
    if (target.id === auth.user.id && !isActive) {
      return {
        success: false,
        error: "No puede desactivar su propia cuenta mientras tiene sesión iniciada.",
      };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: target.id },
        data: {
          username,
          fullName: fullName.slice(0, 120),
          role,
          isActive,
          ...(input.newPassword && input.newPassword.length > 0
            ? { passwordHash: hashPassword(input.newPassword) }
            : {}),
        },
      });

      if (!isActive) {
        await tx.session.deleteMany({ where: { userId: target.id } });
      }

      return user;
    });

    return { success: true, data: toUserDTO(updated) };
  } catch (error) {
    console.error("Error en updateUserAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `No se pudo actualizar el usuario: ${error.message}`
          : "Error inesperado al actualizar el usuario.",
    };
  }
}

export async function deleteUserAction(
  userId: string
): Promise<ActionResponse> {
  const auth = await requireActionEditor();
  if (!auth.ok) return { success: false, error: auth.error };

  try {
    if (userId === auth.user.id) {
      return {
        success: false,
        error: "No puede eliminar su propia cuenta con la sesión activa.",
      };
    }

    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) {
      return { success: false, error: "El usuario no existe." };
    }

    if (target.role === "EDITOR" && target.isActive) {
      const activeEditorsCount = await prisma.user.count({
        where: { role: "EDITOR", isActive: true },
      });
      if (activeEditorsCount <= 1) {
        return {
          success: false,
          error:
            "No se puede eliminar el único usuario activo con permisos de Edición de Contenidos.",
        };
      }
    }

    await prisma.user.delete({ where: { id: userId } });
    return { success: true };
  } catch (error) {
    console.error("Error en deleteUserAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? `No se pudo eliminar el usuario: ${error.message}`
          : "Error al eliminar el usuario.",
    };
  }
}

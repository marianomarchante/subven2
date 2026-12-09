import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AuthUserDTO, UserRoleType } from "@/types/domain";

export const SESSION_COOKIE_NAME = "sigesub_session";
export const SESSION_TTL_DAYS = 14;
const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

export const FALLBACK_DEMO_USER: AuthUserDTO = {
  id: "00000000-0000-4000-8000-000000000001",
  username: "demo",
  fullName: "Usuario Demostración Local",
  role: "EDITOR",
  isActive: true,
};

export function normalizeUsername(raw: string): string {
  return (raw ?? "").trim().toLowerCase();
}

export function validateUsername(username: string): string | null {
  if (!username) return "El nombre de usuario es obligatorio.";
  if (username.length < 3 || username.length > 60) {
    return "El nombre de usuario debe tener entre 3 y 60 caracteres.";
  }
  if (!/^[a-z0-9._@-]+$/.test(username)) {
    return "El nombre de usuario solo puede contener letras, números y . _ - @";
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password || password.length < 6) {
    return "La contraseña debe tener al menos 6 caracteres.";
  }
  if (password.length > 128) {
    return "La contraseña no puede superar los 128 caracteres.";
  }
  return null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derivedKey}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(keyHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function isRequestHttps(request?: NextRequest): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  if (!request) return false;
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  return request.url.startsWith("https://");
}

export async function createSession(userId: string): Promise<{
  rawToken: string;
  expiresAt: Date;
}> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
    },
  });

  // Limpieza oportunista de sesiones caducadas
  void prisma.session
    .deleteMany({
      where: { expiresAt: { lt: new Date() } },
    })
    .catch(() => {});

  return { rawToken, expiresAt };
}

export function attachSessionCookie(
  response: NextResponse,
  rawToken: string,
  expiresAt: Date,
  request?: NextRequest
): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isRequestHttps(request),
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(
  response: NextResponse,
  request?: NextRequest
): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isRequestHttps(request),
    path: "/",
    maxAge: 0,
  });
}

export async function destroySessionByRawToken(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  await prisma.session
    .deleteMany({
      where: { tokenHash },
    })
    .catch(() => {});
}

export async function getAuthContext(): Promise<{
  user: AuthUserDTO | null;
  dbAvailable: boolean;
  hasUsers: boolean;
}> {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    const userCount = await prisma.user.count();

    if (!rawToken) {
      return { user: null, dbAvailable: true, hasUsers: userCount > 0 };
    }

    const tokenHash = hashSessionToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
            isActive: true,
          },
        },
      },
    });

    if (!session) {
      return { user: null, dbAvailable: true, hasUsers: userCount > 0 };
    }

    if (session.expiresAt < new Date() || !session.user.isActive) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      return { user: null, dbAvailable: true, hasUsers: userCount > 0 };
    }

    return {
      user: {
        id: session.user.id,
        username: session.user.username,
        fullName: session.user.fullName,
        role: session.user.role as UserRoleType,
        isActive: session.user.isActive,
      },
      dbAvailable: true,
      hasUsers: userCount > 0,
    };
  } catch (err) {
    console.warn(
      "[auth] No se pudo consultar PostgreSQL para autenticación:",
      err instanceof Error ? err.message : err
    );
    return { user: null, dbAvailable: false, hasUsers: false };
  }
}

export async function getCurrentUser(): Promise<AuthUserDTO | null> {
  const { user } = await getAuthContext();
  return user;
}

export async function requireApiAuth(): Promise<
  | { ok: true; user: AuthUserDTO }
  | { ok: false; response: NextResponse }
> {
  const { user, dbAvailable } = await getAuthContext();
  if (!dbAvailable) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Base de datos no disponible para verificar la sesión." },
        { status: 503 }
      ),
    };
  }
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Debe iniciar sesión para acceder a este recurso." },
        { status: 401 }
      ),
    };
  }
  return { ok: true, user };
}

export async function requireApiEditor(): Promise<
  | { ok: true; user: AuthUserDTO }
  | { ok: false; response: NextResponse }
> {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth;
  if (auth.user.role !== "EDITOR") {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Permisos insuficientes: su cuenta es de Solo Consulta y no puede modificar contenidos.",
        },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export async function requireActionEditor(): Promise<
  | { ok: true; user: AuthUserDTO }
  | { ok: false; error: string }
> {
  const { user, dbAvailable } = await getAuthContext();
  if (!dbAvailable) {
    return {
      ok: false,
      error: "Base de datos PostgreSQL no disponible para guardar cambios.",
    };
  }
  if (!user) {
    return {
      ok: false,
      error: "Su sesión ha expirado. Recargue la página e inicie sesión de nuevo.",
    };
  }
  if (user.role !== "EDITOR") {
    return {
      ok: false,
      error:
        "Permisos insuficientes: su usuario tiene perfil de Solo Consulta y no puede editar contenidos.",
    };
  }
  return { ok: true, user };
}

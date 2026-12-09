import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  attachSessionCookie,
  createSession,
  hashPassword,
  normalizeUsername,
  validatePassword,
  validateUsername,
} from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      username?: string;
      fullName?: string;
      password?: string;
    };

    const username = normalizeUsername(body.username ?? "");
    const fullName = (body.fullName ?? "").trim();
    const password = body.password ?? "";

    const usernameError = validateUsername(username);
    if (usernameError) {
      return NextResponse.json({ error: usernameError }, { status: 400 });
    }

    if (!fullName || fullName.length < 2) {
      return NextResponse.json(
        { error: "Indique el nombre completo del responsable inicial." },
        { status: 400 }
      );
    }

    const passwordError = validatePassword(password);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 });
    }

    // Crear el primer usuario EDITOR únicamente si no existe ningún usuario en la BD
    const createdUser = await prisma.$transaction(async (tx) => {
      const count = await tx.user.count();
      if (count > 0) {
        return null;
      }

      return tx.user.create({
        data: {
          username,
          fullName: fullName.slice(0, 120),
          passwordHash: hashPassword(password),
          role: "EDITOR",
          isActive: true,
          lastLoginAt: new Date(),
        },
        select: {
          id: true,
          username: true,
          fullName: true,
          role: true,
          isActive: true,
        },
      });
    });

    if (!createdUser) {
      return NextResponse.json(
        {
          error:
            "La configuración inicial ya fue completada. Inicie sesión con un usuario existente.",
        },
        { status: 403 }
      );
    }

    const { rawToken, expiresAt } = await createSession(createdUser.id);
    const response = NextResponse.json({ user: createdUser }, { status: 201 });
    attachSessionCookie(response, rawToken, expiresAt, request);
    return response;
  } catch (error) {
    console.error("[api/auth/setup] Error:", error);
    return NextResponse.json(
      { error: "No se pudo completar la configuración inicial de acceso." },
      { status: 500 }
    );
  }
}

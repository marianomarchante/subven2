import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  destroySessionByRawToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const rawToken = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
    if (rawToken) {
      await destroySessionByRawToken(rawToken);
    }
    const response = NextResponse.json({ success: true }, { status: 200 });
    clearSessionCookie(response, request);
    return response;
  } catch (error) {
    console.error("[api/auth/logout] Error:", error);
    const response = NextResponse.json({ success: true }, { status: 200 });
    clearSessionCookie(response, request);
    return response;
  }
}

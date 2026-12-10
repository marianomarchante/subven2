import { NextResponse } from "next/server";
import { loadMunicipalEmblem } from "@/lib/emblem";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const emblem = loadMunicipalEmblem();
  if (!emblem) {
    return NextResponse.json(
      { error: "Escudo municipal no encontrado." },
      { status: 404 }
    );
  }

  return new NextResponse(new Uint8Array(emblem.bytes), {
    status: 200,
    headers: {
      "Content-Type": emblem.contentType,
      "Content-Length": String(emblem.bytes.length),
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import fs from "fs/promises";
import { prisma } from "@/lib/prisma";
import { requireApiAuth, requireApiEditor } from "@/lib/auth";
import { deleteDocumentFile, resolveDocumentFilePath } from "@/lib/uploads";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;

    const doc = await prisma.document.findUnique({
      where: { id },
    });

    if (!doc) {
      return NextResponse.json(
        { error: "Documento no encontrado." },
        { status: 404 }
      );
    }

    const filePath = resolveDocumentFilePath(doc.storedName);
    let fileBuffer: Buffer;
    try {
      fileBuffer = await fs.readFile(filePath);
    } catch {
      return NextResponse.json(
        { error: "El archivo físico no se encontró en el almacenamiento del servidor." },
        { status: 404 }
      );
    }

    const isDownload = request.nextUrl.searchParams.get("download") === "1";
    const disposition = isDownload ? "attachment" : "inline";
    const asciiFallback = doc.originalName.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
    const encodedUtf8 = encodeURIComponent(doc.originalName);

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": doc.mimeType || "application/pdf",
        "Content-Length": String(fileBuffer.length),
        "Content-Disposition": `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[api/documents/[id] GET] Error:", error);
    return NextResponse.json(
      { error: "No se pudo leer el documento solicitado." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiEditor();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const grantId = request.nextUrl.searchParams.get("grantId");
    const projectId = request.nextUrl.searchParams.get("projectId");

    const doc = await prisma.document.findUnique({
      where: { id },
    });

    if (!doc) {
      return NextResponse.json(
        { error: "Documento no encontrado." },
        { status: 404 }
      );
    }

    if (grantId) {
      await prisma.grantDocument.deleteMany({
        where: { grantId, documentId: id },
      });
    } else if (projectId) {
      await prisma.projectDocument.deleteMany({
        where: { projectId, documentId: id },
      });
    } else {
      await prisma.grantDocument.deleteMany({ where: { documentId: id } });
      await prisma.projectDocument.deleteMany({ where: { documentId: id } });
    }

    const [remainingGrants, remainingProjects] = await Promise.all([
      prisma.grantDocument.count({ where: { documentId: id } }),
      prisma.projectDocument.count({ where: { documentId: id } }),
    ]);

    if (remainingGrants === 0 && remainingProjects === 0) {
      await prisma.document.delete({ where: { id } });
      await deleteDocumentFile(doc.storedName);
    }

    revalidatePath("/");
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error("[api/documents/[id] DELETE] Error:", error);
    return NextResponse.json(
      { error: "No se pudo desvincular/eliminar el documento." },
      { status: 500 }
    );
  }
}

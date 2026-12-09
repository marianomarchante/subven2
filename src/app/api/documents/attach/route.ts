import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireApiEditor } from "@/lib/auth";
import {
  deleteDocumentFile,
  isValidPdfBuffer,
  MAX_PDF_SIZE_BYTES,
  saveDirectPdf,
} from "@/lib/uploads";
import { DocumentDTO } from "@/types/domain";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const auth = await requireApiEditor();
  if (!auth.ok) return auth.response;

  let savedStoredName: string | null = null;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const grantId = String(formData.get("grantId") || "").trim() || null;
    const projectId = String(formData.get("projectId") || "").trim() || null;

    if (!grantId && !projectId) {
      return NextResponse.json(
        { error: "Debe indicar una subvención o un proyecto destino." },
        { status: 400 }
      );
    }

    if (!(file instanceof File) || file.size <= 0) {
      return NextResponse.json(
        { error: "Debe adjuntar un archivo PDF válido." },
        { status: 400 }
      );
    }

    if (file.size > MAX_PDF_SIZE_BYTES) {
      return NextResponse.json(
        { error: "El PDF supera el tamaño máximo permitido de 20 MB." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!isValidPdfBuffer(buffer)) {
      return NextResponse.json(
        { error: "El archivo subido no tiene una cabecera PDF válida (%PDF-)." },
        { status: 400 }
      );
    }

    const saved = await saveDirectPdf(buffer, file.name || "documento.pdf");
    savedStoredName = saved.storedName;

    const doc = await prisma.$transaction(async (tx) => {
      const created = await tx.document.create({
        data: {
          originalName: saved.originalName,
          storedName: saved.storedName,
          mimeType: "application/pdf",
          sizeBytes: saved.sizeBytes,
          aiSummary: null,
        },
      });

      if (grantId) {
        await tx.grantDocument.create({
          data: { grantId, documentId: created.id },
        });
      }

      if (projectId) {
        await tx.projectDocument.create({
          data: { projectId, documentId: created.id },
        });
      }

      return created;
    });

    revalidatePath("/");

    const dto: DocumentDTO = {
      id: doc.id,
      originalName: doc.originalName,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      aiSummary: doc.aiSummary,
      createdAt: doc.createdAt.toISOString(),
    };

    return NextResponse.json({ success: true, document: dto }, { status: 201 });
  } catch (error) {
    if (savedStoredName) {
      await deleteDocumentFile(savedStoredName);
    }
    console.error("[api/documents/attach] Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo adjuntar el documento PDF.",
      },
      { status: 500 }
    );
  }
}

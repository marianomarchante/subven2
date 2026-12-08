import { GoogleGenAI, Type } from "@google/genai";
import {
  ExtractedGrantDraft,
  ExtractedProjectDraft,
  GrantStatusType,
  PdfImportMode,
  ProjectStatusType,
} from "@/types/domain";

export interface ExistingGrantContext {
  id: string;
  title: string;
  grantingBody: string;
  totalAmount: number;
  availableAmount: number;
}

export interface GeminiPdfExtractionOutput {
  model: string;
  detectedType: "GRANT" | "PROJECT" | "BOTH";
  targetEntityDetected: string | null;
  documentSummary: string;
  grants: ExtractedGrantDraft[];
  projects: ExtractedProjectDraft[];
}

const VALID_GRANT_STATUSES: GrantStatusType[] = [
  "CONCEDIDA",
  "EN_EJECUCION",
  "JUSTIFICADA",
  "CERRADA",
];

const VALID_PROJECT_STATUSES: ProjectStatusType[] = [
  "PLANIFICADO",
  "EN_CURSO",
  "FINALIZADO",
];

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    detectedType: {
      type: Type.STRING,
      enum: ["GRANT", "PROJECT", "BOTH"],
      description:
        "GRANT si el documento describe subvenciones/ayudas, PROJECT si describe proyectos/expedientes de gasto, BOTH si incluye ambos.",
    },
    targetEntityDetected: {
      type: Type.STRING,
      description:
        "Nombre completo (y CIF si consta) de la entidad o ayuntamiento destinatario/beneficiario sobre el que se ha filtrado la extracción (ej. 'AYUNTAMIENTO DE VILLARTA DE SAN JUAN (P1309700A)'). Cadena vacía si el documento no identifica destinatario concreto.",
    },
    documentSummary: {
      type: Type.STRING,
      description:
        "Resumen ejecutivo breve (2-3 líneas en español) centrado EXCLUSIVAMENTE en la entidad destinataria/beneficiaria, indicando órgano emisor, convocatoria, finalidad e importe concreto asignado a esa entidad.",
    },
    grants: {
      type: Type.ARRAY,
      description:
        "Subvenciones, ayudas o transferencias detectadas en el PDF. Dejar vacío si el modo solicitado es solo proyectos o si no hay subvenciones.",
      items: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: "Denominación oficial o título descriptivo de la subvención/ayuda.",
          },
          grantingBody: {
            type: Type.STRING,
            description:
              "Administración u organismo otorgante (Ministerio, Consejería, Diputación, UE, etc.).",
          },
          totalAmount: {
            type: Type.NUMBER,
            description:
              "Importe total concedido en euros (número positivo sin símbolos ni separadores de miles).",
          },
          resolutionDate: {
            type: Type.STRING,
            description:
              "Fecha de resolución o concesión en formato estricto YYYY-MM-DD. Si no consta exactamente, usa la fecha del documento o la fecha actual.",
          },
          justificationDeadline: {
            type: Type.STRING,
            description:
              "Fecha límite de justificación o ejecución en formato estricto YYYY-MM-DD. Si solo aparece un plazo en meses, calcúlala desde resolutionDate; si no consta, suma 1 año a resolutionDate.",
          },
          status: {
            type: Type.STRING,
            enum: ["CONCEDIDA", "EN_EJECUCION", "JUSTIFICADA", "CERRADA"],
            description: "Estado más adecuado según el documento (por defecto CONCEDIDA).",
          },
          notes: {
            type: Type.STRING,
            description:
              "Resumen breve de condiciones clave, obligaciones de publicidad, plazos intermedios o número de convocatoria/BDNS extraídos del PDF.",
          },
        },
        required: [
          "title",
          "grantingBody",
          "totalAmount",
          "resolutionDate",
          "justificationDeadline",
          "status",
          "notes",
        ],
      },
    },
    projects: {
      type: Type.ARRAY,
      description:
        "Proyectos, obras, contratos, suministros o actuaciones de gasto detectadas en el PDF. Dejar vacío si el modo solicitado es solo subvenciones o si no hay proyectos.",
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: "Nombre oficial del proyecto o actuación.",
          },
          description: {
            type: Type.STRING,
            description: "Descripción técnica/administrativa concisa del proyecto (2-4 líneas).",
          },
          totalBudget: {
            type: Type.NUMBER,
            description:
              "Presupuesto total del proyecto en euros (IVA incluido si aplica, número positivo).",
          },
          ownFundsAmount: {
            type: Type.NUMBER,
            description:
              "Aportación de fondos propios municipales/entidad en euros (0 si está financiado al 100% con subvención).",
          },
          adminFileNumber: {
            type: Type.STRING,
            description:
              "Número de expediente administrativo o de contratación si figura en el PDF (ej. EXP-2026/0012). Si no aparece, indicar 'PENDIENTE'.",
          },
          budgetModFileNumber: {
            type: Type.STRING,
            description:
              "Número de expediente de modificación presupuestaria o partida/aplicación presupuestaria si figura. Si no aparece, indicar 'PENDIENTE'.",
          },
          status: {
            type: Type.STRING,
            enum: ["PLANIFICADO", "EN_CURSO", "FINALIZADO"],
            description: "Estado del proyecto según el documento (por defecto PLANIFICADO).",
          },
          linkedNewGrantIndex: {
            type: Type.INTEGER,
            description:
              "Índice base 0 dentro de grants[] si este proyecto se financia con una subvención extraída de este mismo PDF. Usar -1 si no aplica.",
          },
          linkedExistingGrantId: {
            type: Type.STRING,
            description:
              "UUID exacto de una subvención ya existente (del catálogo proporcionado) si el documento hace referencia clara a ella y no se crea en grants[]. Cadena vacía si no aplica.",
          },
          allocatedAmount: {
            type: Type.NUMBER,
            description:
              "Importe en euros financiado con la subvención vinculada (0 si no hay subvención vinculada).",
          },
          notes: {
            type: Type.STRING,
            description:
              "Observaciones útiles para seguimiento: plazos de licitación/ejecución, contratista, órgano de contratación, partida presupuestaria o hitos.",
          },
        },
        required: [
          "name",
          "description",
          "totalBudget",
          "ownFundsAmount",
          "adminFileNumber",
          "budgetModFileNumber",
          "status",
          "linkedNewGrantIndex",
          "linkedExistingGrantId",
          "allocatedAmount",
          "notes",
        ],
      },
    },
  },
  required: [
    "detectedType",
    "targetEntityDetected",
    "documentSummary",
    "grants",
    "projects",
  ],
};

function sanitizeDate(raw: unknown, fallbackDate: string): string {
  if (typeof raw === "string") {
    const match = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) {
      const d = new Date(`${match[1]}T00:00:00.000Z`);
      if (!Number.isNaN(d.getTime())) return match[1];
    }
  }
  return fallbackDate;
}

function addOneYear(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

function roundMoney(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export async function analyzePdfWithGemini(params: {
  pdfBuffer: Buffer;
  originalName: string;
  mode: PdfImportMode;
  targetEntity?: string;
  existingGrants: ExistingGrantContext[];
}): Promise<GeminiPdfExtractionOutput> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY no está configurada en el archivo .env del servidor. Añade tu clave de Google Gemini para habilitar el análisis de PDFs."
    );
  }

  const model = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  const ai = new GoogleGenAI({ apiKey });

  const todayIso = new Date().toISOString().slice(0, 10);
  const explicitEntity = (params.targetEntity || "").trim();

  const entityInstruction = explicitEntity
    ? `ENTIDAD BENEFICIARIA OBJETIVO (OBLIGATORIO): "${explicitEntity}".
   Debes extraer ÚNICA Y EXCLUSIVAMENTE la subvención, importe y proyectos pertenecientes a "${explicitEntity}" (buscando su nombre y/o CIF en todas las páginas y tablas del PDF).
   IGNORA POR COMPLETO a todos los demás ayuntamientos, EATIMs o beneficiarios que aparezcan en tablas colectivas y NUNCA uses el importe "TOTAL" global de la resolución provincial/autonómica/estatal.`
    : `DETECCIÓN OBLIGATORIA DE ENTIDAD DESTINATARIA (CRÍTICO PARA NOTIFICACIONES COLECTIVAS):
   Primero inspecciona la cabecera de la página 1 del PDF para identificar a quién va dirigida la notificación o resolución (campos como "Nombre:", "Destinatario:", "Entidad:", "Ayuntamiento de...", "Número de documento:" / "CIF:").
   - Si el documento está dirigido a un Ayuntamiento o entidad concreta (por ejemplo, "AYUNTAMIENTO DE VILLARTA DE SAN JUAN", CIF "P1309700A") y además contiene una tabla o listado colectivo con múltiples ayuntamientos/EATIMs/beneficiarios:
     * Busca en TODAS las páginas la fila o apartado exacto de ESA entidad destinataria (verificando nombre y CIF).
     * Extrae ÚNICA Y EXCLUSIVAMENTE la subvención, el importe y las actuaciones/proyectos correspondientes a ESA entidad destinataria.
     * IGNORA Y DESCARTA por completo las filas del resto de municipios/entidades de la tabla.
     * NUNCA pongas el importe "TOTAL" global de todos los municipios como importe concedido; usa únicamente el importe de la fila de la entidad destinataria.
   - Indica siempre la entidad identificada en el campo targetEntityDetected.`;

  const modeInstruction: Record<PdfImportMode, string> = {
    AUTO: "Analiza el documento y extrae automáticamente subvenciones, proyectos o ambos correspondientes a la entidad destinataria según lo que contenga el PDF.",
    GRANT:
      "El usuario desea generar ÚNICAMENTE registros de SUBVENCIONES de la entidad destinataria a partir de este PDF. Extrae sus subvenciones en grants[] y deja projects[] vacío.",
    PROJECT:
      "El usuario desea generar ÚNICAMENTE registros de PROYECTOS/EXPEDIENTES de la entidad destinataria a partir de este PDF. Extrae sus proyectos en projects[], deja grants[] vacío y vincula cada proyecto con alguna subvención existente del catálogo solo si hay correspondencia clara.",
    BOTH: "El usuario desea extraer TANTO SUBVENCIONES como PROYECTOS de la entidad destinataria, vinculando los proyectos con las subvenciones mediante linkedNewGrantIndex y allocatedAmount para que el presupuesto cuadre.",
  };

  const catalogText =
    params.existingGrants.length > 0
      ? params.existingGrants
          .slice(0, 40)
          .map(
            (g) =>
              `- ID="${g.id}" | Título="${g.title}" | Organismo="${g.grantingBody}" | Concedido=${g.totalAmount}€ | Disponible=${g.availableAmount}€`
          )
          .join("\n")
      : "(No hay subvenciones registradas todavía en la base de datos)";

  const prompt = `Eres un técnico experto de Intervención y Gestión de Subvenciones de la Administración Pública Española (sistema SIGESUB).
Analiza minuciosamente el documento PDF adjunto ("${params.originalName}") y extrae los datos estructurados en JSON para dar de alta registros en SIGESUB.

Fecha de referencia de hoy: ${todayIso}
Instrucción de modo: ${modeInstruction[params.mode]}

${entityInstruction}

Reglas estrictas de extracción:
1. Lee todas las páginas hasta la última (las tablas alfabéticas de municipios suelen terminar en las últimas páginas; no te detengas en la página 1).
2. Todos los importes deben ser números en euros (sin símbolo €, sin puntos de miles; usa punto decimal si hay céntimos). Ejemplo: "63.000,00" -> 63000.
3. Si la fila o resolución de la entidad destinataria describe varias actuaciones dentro de un único importe global sin desglosar cuánto cuesta cada una (por ejemplo: "RENOVACIÓN DE INSTALACIONES EN PISCINA MUNICIPAL. MEJORA RED DE SANEAMIENTO DE AGUA" por 63.000,00 €), NO dupliques los 63.000 € en dos proyectos ni inventes un reparto: crea UN único proyecto que recoja esas actuaciones con el presupuesto exacto de esa fila (63000) vinculado a la subvención (allocatedAmount: 63000, ownFundsAmount: 0). Solo crea múltiples proyectos separados si el PDF indica el importe concreto de cada proyecto por separado.
4. Si un proyecto está financiado con una subvención extraída del mismo PDF, indica su índice en linkedNewGrantIndex (0, 1, 2...) y el importe asignado en allocatedAmount, de forma que allocatedAmount + ownFundsAmount ≈ totalBudget siempre que los datos del documento lo permitan.
5. Si no figura el número de expediente administrativo municipal o de modificación presupuestaria, escribe "PENDIENTE" (nunca inventes números de expediente). Incluye el número de expediente del organismo otorgante (ej. DPCR2026/67480, DPCR2026/77732, código CVE) en el campo notes.
6. Fechas siempre en formato YYYY-MM-DD. Si falta la fecha límite de justificación, calcula un plazo coherente según el texto o suma 1 año a la fecha de resolución.
7. En el campo notes incluye referencias útiles encontradas en el PDF (número de expediente otorgante, fecha de acuerdo de Junta de Gobierno/resolución, código BDNS/CVE, BOE/BOP, órgano firmante, condiciones de justificación, plazos de recurso o ejecución).
8. Nunca inventes importes inexistentes: si un importe no consta en el documento, usa 0 para que el usuario lo complete en la pantalla de revisión.

Catálogo de subvenciones ya existentes en SIGESUB (úsalas en linkedExistingGrantId solo si el PDF se refiere inequívocamente a alguna de ellas):
${catalogText}`;

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: "application/pdf",
              data: params.pdfBuffer.toString("base64"),
            },
          },
          { text: prompt },
        ],
      },
    ],
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  const rawText = (response.text || "").trim();
  if (!rawText) {
    throw new Error("Gemini devolvió una respuesta vacía al analizar el PDF.");
  }

  let parsed: {
    detectedType?: string;
    targetEntityDetected?: string;
    documentSummary?: string;
    grants?: Array<Record<string, unknown>>;
    projects?: Array<Record<string, unknown>>;
  };

  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("No se pudo interpretar la respuesta estructurada de Gemini.");
  }

  const existingGrantIds = new Set(params.existingGrants.map((g) => g.id));

  const rawGrants = params.mode === "PROJECT" ? [] : Array.isArray(parsed.grants) ? parsed.grants : [];
  const grants: ExtractedGrantDraft[] = rawGrants
    .map((g): ExtractedGrantDraft => {
      const resolutionDate = sanitizeDate(g.resolutionDate, todayIso);
      const justificationDeadline = sanitizeDate(
        g.justificationDeadline,
        addOneYear(resolutionDate)
      );
      const rawStatus = String(g.status || "CONCEDIDA").toUpperCase() as GrantStatusType;
      const status = VALID_GRANT_STATUSES.includes(rawStatus) ? rawStatus : "CONCEDIDA";

      return {
        include: true,
        title: String(g.title || "Subvención sin título").trim().slice(0, 260),
        grantingBody: String(g.grantingBody || "Administración Pública").trim().slice(0, 260),
        totalAmount: roundMoney(g.totalAmount),
        resolutionDate,
        justificationDeadline,
        status,
        notes: String(g.notes || "").trim(),
      };
    })
    .filter((g) => g.title.length > 0);

  const rawProjects = params.mode === "GRANT" ? [] : Array.isArray(parsed.projects) ? parsed.projects : [];
  const projects: ExtractedProjectDraft[] = rawProjects
    .map((p): ExtractedProjectDraft => {
      const rawStatus = String(p.status || "PLANIFICADO").toUpperCase() as ProjectStatusType;
      const status = VALID_PROJECT_STATUSES.includes(rawStatus) ? rawStatus : "PLANIFICADO";

      const rawIdx = typeof p.linkedNewGrantIndex === "number" ? Math.trunc(p.linkedNewGrantIndex) : -1;
      const linkedNewGrantIndex =
        rawIdx >= 0 && rawIdx < grants.length ? rawIdx : null;

      const rawExistingId =
        typeof p.linkedExistingGrantId === "string" ? p.linkedExistingGrantId.trim() : "";
      const linkedExistingGrantId =
        linkedNewGrantIndex === null && existingGrantIds.has(rawExistingId)
          ? rawExistingId
          : null;

      const totalBudget = roundMoney(p.totalBudget);
      const ownFundsAmount = roundMoney(p.ownFundsAmount);
      let allocatedAmount = roundMoney(p.allocatedAmount);

      if (linkedNewGrantIndex !== null || linkedExistingGrantId !== null) {
        if (allocatedAmount <= 0 && totalBudget > ownFundsAmount) {
          allocatedAmount = roundMoney(totalBudget - ownFundsAmount);
        }
      } else {
        allocatedAmount = 0;
      }

      return {
        include: true,
        name: String(p.name || "Proyecto sin título").trim().slice(0, 260),
        description: String(p.description || "").trim(),
        totalBudget,
        ownFundsAmount,
        adminFileNumber: String(p.adminFileNumber || "PENDIENTE").trim().slice(0, 120) || "PENDIENTE",
        budgetModFileNumber:
          String(p.budgetModFileNumber || "PENDIENTE").trim().slice(0, 120) || "PENDIENTE",
        status,
        linkedNewGrantIndex,
        linkedExistingGrantId,
        allocatedAmount,
        notes: String(p.notes || "").trim(),
      };
    })
    .filter((p) => p.name.length > 0);

  let detectedType: "GRANT" | "PROJECT" | "BOTH";
  if (grants.length > 0 && projects.length > 0) {
    detectedType = "BOTH";
  } else if (projects.length > 0) {
    detectedType = "PROJECT";
  } else if (grants.length > 0) {
    detectedType = "GRANT";
  } else {
    detectedType =
      parsed.detectedType === "PROJECT" || parsed.detectedType === "BOTH"
        ? parsed.detectedType
        : "GRANT";
  }

  const targetEntityDetected =
    String(parsed.targetEntityDetected || "").trim() || explicitEntity || null;

  return {
    model,
    detectedType,
    targetEntityDetected,
    documentSummary:
      String(parsed.documentSummary || "").trim() ||
      `Documento PDF analizado (${params.originalName}).`,
    grants,
    projects,
  };
}

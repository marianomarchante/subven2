import { GoogleGenAI, Type } from "@google/genai";
import {
  ExtractedGrantDraft,
  ExtractedProjectDraft,
  GrantStatusType,
  PdfImportMode,
  PdfRecordOperation,
  ProjectStatusType,
} from "@/types/domain";
import { getDefaultTargetEntityLabel } from "@/lib/org-config";

export interface ExistingGrantContext {
  id: string;
  title: string;
  grantingBody: string;
  totalAmount: number;
  availableAmount: number;
  resolutionDate: string;
  justificationDeadline: string;
  status: GrantStatusType;
  revenueBudgetApp?: string | null;
}

export interface ExistingProjectContext {
  id: string;
  name: string;
  description: string | null;
  totalBudget: number;
  ownFundsAmount: number;
  adminFileNumber: string;
  budgetModFileNumber: string;
  expenseBudgetApp?: string | null;
  status: ProjectStatusType;
  contractAwarded?: boolean;
  contractorName?: string | null;
  contractorCif?: string | null;
  awardAmount?: number | null;
  awardDate?: string | null;
  awardResolutionNumber?: string | null;
  linkedGrantIds: string[];
  documentNames?: string[];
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
        "Nombre completo y CIF de la entidad/ayuntamiento sobre la que se ha filtrado la extracción (ej. 'AYUNTAMIENTO DE VILLARTA DE SAN JUAN (P1309700A)').",
    },
    documentSummary: {
      type: Type.STRING,
      description:
        "Resumen ejecutivo breve (2-3 líneas en español) centrado EXCLUSIVAMENTE en el organismo titular, indicando órgano emisor, convocatoria, objeto, importes y si actualiza algún expediente ya abierto.",
    },
    grants: {
      type: Type.ARRAY,
      description:
        "Subvenciones detectadas para la entidad titular (ya sean nuevas o actualizaciones de una subvención ya abierta en el catálogo).",
      items: {
        type: Type.OBJECT,
        properties: {
          action: {
            type: Type.STRING,
            enum: ["CREATE", "UPDATE"],
            description:
              "UPDATE si el PDF corresponde a una subvención ya abierta en el catálogo de subvenciones existentes (por convocatoria, organismo, expediente otorgante o finalidad coincidente); CREATE si es una subvención nueva.",
          },
          existingGrantId: {
            type: Type.STRING,
            description:
              "UUID exacto de la subvención existente del catálogo cuando action='UPDATE'. Cadena vacía si action='CREATE'.",
          },
          matchReason: {
            type: Type.STRING,
            description:
              "Si action='UPDATE', explicación concisa en español de por qué coincide con ese expediente abierto y qué cambios propone el nuevo PDF (ej. ampliación de plazo, modificación de importe, cambio de estado o nueva resolución). Cadena vacía si action='CREATE'.",
          },
          title: {
            type: Type.STRING,
            description:
              "Denominación oficial de la subvención. Si action='UPDATE' y el título no cambia, conserva el título existente.",
          },
          grantingBody: {
            type: Type.STRING,
            description: "Administración u organismo otorgante.",
          },
          totalAmount: {
            type: Type.NUMBER,
            description:
              "Importe total concedido en euros para la entidad titular (si action='UPDATE' y el PDF no modifica el importe, conserva el importe existente).",
          },
          resolutionDate: {
            type: Type.STRING,
            description:
              "Fecha de resolución en formato estricto YYYY-MM-DD (si action='UPDATE' y no cambia, conserva la existente).",
          },
          justificationDeadline: {
            type: Type.STRING,
            description:
              "Fecha límite de justificación en formato estricto YYYY-MM-DD (si el PDF amplía o fija un nuevo plazo, pon el nuevo; si action='UPDATE' y no cambia, conserva la existente).",
          },
          status: {
            type: Type.STRING,
            enum: ["CONCEDIDA", "EN_EJECUCION", "JUSTIFICADA", "CERRADA"],
            description: "Estado adecuado tras aplicar este documento.",
          },
          revenueBudgetApp: {
            type: Type.STRING,
            description:
              "Aplicación presupuestaria municipal de INGRESOS (máximo 12 caracteres, ej. '761.00', '750.80', '76100'). Dejar cadena vacía si no figura en el PDF una aplicación presupuestaria municipal de ingresos (no pongas aplicaciones autonómicas/estatales de más de 12 caracteres).",
          },
          notes: {
            type: Type.STRING,
            description:
              "Referencias clave extraídas del PDF (expediente otorgante, CVE, BDNS, acuerdos, plazos, condiciones o motivo de la actualización).",
          },
        },
        required: [
          "action",
          "existingGrantId",
          "matchReason",
          "title",
          "grantingBody",
          "totalAmount",
          "resolutionDate",
          "justificationDeadline",
          "status",
          "revenueBudgetApp",
          "notes",
        ],
      },
    },
    projects: {
      type: Type.ARRAY,
      description:
        "Proyectos/expedientes de gasto detectados para la entidad titular (ya sean nuevos o actualizaciones de un proyecto ya abierto en el catálogo).",
      items: {
        type: Type.OBJECT,
        properties: {
          action: {
            type: Type.STRING,
            enum: ["CREATE", "UPDATE"],
            description:
              "UPDATE si el PDF corresponde a un proyecto/expediente ya abierto en el catálogo (coincide por nº de expediente administrativo, modificación presupuestaria, obra/actuación o denominación equivalente); CREATE si es un proyecto nuevo.",
          },
          existingProjectId: {
            type: Type.STRING,
            description:
              "UUID exacto del proyecto existente del catálogo cuando action='UPDATE'. Cadena vacía si action='CREATE'.",
          },
          matchReason: {
            type: Type.STRING,
            description:
              "Si action='UPDATE', explicación clara en español de por qué coincide con ese expediente abierto y qué campos propone actualizar el PDF (ej. asigna nº de expediente administrativo, añade fondos propios, cambia presupuesto o estado). Cadena vacía si action='CREATE'.",
          },
          name: {
            type: Type.STRING,
            description:
              "Nombre oficial del proyecto. Si action='UPDATE' y no hay cambio de denominación, conserva el nombre existente.",
          },
          description: {
            type: Type.STRING,
            description:
              "Descripción técnica/administrativa concisa (si action='UPDATE' y el PDF aporta detalles adicionales, enriquécela sin perder información relevante).",
          },
          totalBudget: {
            type: Type.NUMBER,
            description:
              "Presupuesto total del proyecto en euros (si action='UPDATE' y el PDF no cambia el presupuesto, conserva el existente).",
          },
          ownFundsAmount: {
            type: Type.NUMBER,
            description:
              "Aportación de fondos propios municipales en euros (si action='UPDATE' y no cambia, conserva el existente).",
          },
          adminFileNumber: {
            type: Type.STRING,
            description:
              "Número de expediente administrativo municipal. Si action='UPDATE' y el PDF no indica uno nuevo, conserva el existente; si no existe, usa 'PENDIENTE'.",
          },
          budgetModFileNumber: {
            type: Type.STRING,
            description:
              "Número de expediente de modificación presupuestaria. Si action='UPDATE' y el PDF no indica uno nuevo, conserva el existente; si no existe, usa 'PENDIENTE'.",
          },
          expenseBudgetApp: {
            type: Type.STRING,
            description:
              "Aplicación presupuestaria municipal de GASTOS (máximo 12 caracteres, ej. '342.62200', '161.61900'). Si action='UPDATE' y el PDF no indica una nueva, conserva la existente; si no figura, dejar cadena vacía.",
          },
          status: {
            type: Type.STRING,
            enum: ["PLANIFICADO", "EN_CURSO", "FINALIZADO"],
            description: "Estado del proyecto tras aplicar este documento.",
          },
          linkedNewGrantIndex: {
            type: Type.INTEGER,
            description:
              "Índice base 0 dentro de grants[] si este proyecto se vincula con una subvención del mismo PDF (creada o actualizada en grants[]). Usar -1 si no aplica.",
          },
          linkedExistingGrantId: {
            type: Type.STRING,
            description:
              "UUID exacto de una subvención ya existente del catálogo si corresponde y no está en grants[]. Cadena vacía si no aplica.",
          },
          allocatedAmount: {
            type: Type.NUMBER,
            description:
              "Importe en euros financiado con la subvención vinculada (0 si no hay subvención vinculada).",
          },
          contractAwarded: {
            type: Type.BOOLEAN,
            description:
              "true ÚNICAMENTE si el PDF acredita la ADJUDICACIÓN de un contrato (Decreto de Alcaldía, Acuerdo de Junta de Gobierno o Notificación al Contratista adjudicando obras/suministros/servicios a un contratista concreto) o si el proyecto ya estaba adjudicado. false si es solo una concesión de subvención o una memoria valorada sin adjudicación.",
          },
          contractorName: {
            type: Type.STRING,
            description:
              "Razón social o nombre completo del contratista adjudicatario (ej. 'ELECTRO SALVALUZ, S.L.'). Cadena vacía si no hay adjudicación de contrato.",
          },
          contractorCif: {
            type: Type.STRING,
            description:
              "CIF/NIF del contratista adjudicatario (ej. 'B13254396'). Cadena vacía si no consta.",
          },
          awardAmount: {
            type: Type.NUMBER,
            description:
              "Importe total de adjudicación del contrato en euros (IVA incluido). Usar 0 si no hay adjudicación.",
          },
          awardDate: {
            type: Type.STRING,
            description:
              "Fecha de la resolución/decreto de adjudicación en formato estricto YYYY-MM-DD. Cadena vacía si no hay adjudicación.",
          },
          awardResolutionNumber: {
            type: Type.STRING,
            description:
              "Número de Decreto de Alcaldía, Resolución o Acuerdo de adjudicación (ej. 'Decreto 2026-0946'). Cadena vacía si no consta.",
          },
          notes: {
            type: Type.STRING,
            description:
              "Observaciones clave extraídas de este PDF (adjudicatario, licitación, certificación, partida presupuestaria, hitos o resumen del cambio).",
          },
        },
        required: [
          "action",
          "existingProjectId",
          "matchReason",
          "name",
          "description",
          "totalBudget",
          "ownFundsAmount",
          "adminFileNumber",
          "budgetModFileNumber",
          "expenseBudgetApp",
          "status",
          "linkedNewGrantIndex",
          "linkedExistingGrantId",
          "allocatedAmount",
          "contractAwarded",
          "contractorName",
          "contractorCif",
          "awardAmount",
          "awardDate",
          "awardResolutionNumber",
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorText(err: unknown): string {
  if (err instanceof Error) return err.message || String(err);
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function isTransientGeminiError(err: unknown): boolean {
  const text = getErrorText(err).toLowerCase();
  return (
    text.includes("503") ||
    text.includes("unavailable") ||
    text.includes("high demand") ||
    text.includes("overloaded") ||
    text.includes("429") ||
    text.includes("resource_exhausted") ||
    text.includes("rate limit") ||
    text.includes("deadline_exceeded") ||
    text.includes("etimedout") ||
    text.includes("econnreset")
  );
}

function isModelUnavailableError(err: unknown): boolean {
  const text = getErrorText(err).toLowerCase();
  return (
    text.includes("404") ||
    text.includes("not_found") ||
    text.includes("is not found") ||
    text.includes("not supported for generatecontent")
  );
}

function formatFriendlyGeminiError(err: unknown): string {
  const text = getErrorText(err).toLowerCase();
  if (
    text.includes("503") ||
    text.includes("unavailable") ||
    text.includes("high demand") ||
    text.includes("overloaded")
  ) {
    return "Los servidores de Google Gemini están saturados temporalmente (error 503) incluso tras reintentar con modelos alternativos. Espera unos segundos y vuelve a pulsar «Analizar PDF con Gemini».";
  }
  if (
    text.includes("429") ||
    text.includes("resource_exhausted") ||
    text.includes("quota")
  ) {
    return "Se ha alcanzado temporalmente el límite de peticiones de tu API de Google Gemini (error 429). Espera unos segundos e inténtalo de nuevo.";
  }
  if (
    text.includes("401") ||
    text.includes("403") ||
    text.includes("api_key_invalid") ||
    text.includes("permission_denied")
  ) {
    return "La clave GEMINI_API_KEY configurada en el servidor no es válida o no tiene permisos suficientes.";
  }
  return `No se pudo analizar el PDF con Google Gemini: ${getErrorText(err).slice(0, 260)}`;
}

function buildModelChain(): string[] {
  const primary = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  const envFallbacks = (process.env.GEMINI_FALLBACK_MODELS || "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  const defaultFallbacks = [
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
    "gemini-3.5-flash",
  ];

  const ordered = [primary, ...envFallbacks, ...defaultFallbacks].filter(Boolean);
  return Array.from(new Set(ordered));
}

export async function analyzePdfWithGemini(params: {
  pdfBuffer: Buffer;
  originalName: string;
  mode: PdfImportMode;
  targetEntity?: string;
  existingGrants: ExistingGrantContext[];
  existingProjects: ExistingProjectContext[];
}): Promise<GeminiPdfExtractionOutput> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY no está configurada en el archivo .env del servidor. Añade tu clave de Google Gemini para habilitar el análisis de PDFs."
    );
  }

  const modelChain = buildModelChain();
  const ai = new GoogleGenAI({ apiKey });

  const todayIso = new Date().toISOString().slice(0, 10);
  const organizationLabel =
    (params.targetEntity || "").trim() || getDefaultTargetEntityLabel();

  const modeInstruction: Record<PdfImportMode, string> = {
    AUTO: "Analiza el documento y detecta automáticamente subvenciones, proyectos o ambos correspondientes al organismo titular, indicando para cada uno si corresponde a un expediente YA ABIERTO (action='UPDATE') o a uno NUEVO (action='CREATE').",
    GRANT:
      "El usuario desea trabajar ÚNICAMENTE con SUBVENCIONES del organismo titular a partir de este PDF (nuevas o actualización de existentes). Deja projects[] vacío.",
    PROJECT:
      "El usuario desea trabajar ÚNICAMENTE con PROYECTOS/EXPEDIENTES del organismo titular a partir de este PDF (nuevos o actualización de existentes). Deja grants[] vacío y vincula cada proyecto con alguna subvención existente si procede.",
    BOTH: "El usuario desea extraer/actualizar TANTO SUBVENCIONES como PROYECTOS del organismo titular, vinculándolos entre sí.",
  };

  const grantsCatalogText =
    params.existingGrants.length > 0
      ? params.existingGrants
          .slice(0, 50)
          .map(
            (g) =>
              `- GRANT_ID="${g.id}" | Título="${g.title}" | Organismo="${g.grantingBody}" | Concedido=${g.totalAmount}€ | Disponible=${g.availableAmount}€ | Resolución=${g.resolutionDate.slice(
                0,
                10
              )} | Justificación=${g.justificationDeadline.slice(0, 10)} | Estado=${g.status} | AplicIngresos="${
                g.revenueBudgetApp || ""
              }"`
          )
          .join("\n")
      : "(No hay subvenciones abiertas todavía en la base de datos)";

  const projectsCatalogText =
    params.existingProjects.length > 0
      ? params.existingProjects
          .slice(0, 60)
          .map(
            (p) =>
              `- PROJECT_ID="${p.id}" | Nombre="${p.name}" | Descripción="${(
                p.description || ""
              ).slice(0, 180)}" | Presupuesto=${p.totalBudget}€ | FondosPropios=${
                p.ownFundsAmount
              }€ | ExpAdmin="${p.adminFileNumber}" | ExpModPres="${
                p.budgetModFileNumber
              }" | AplicGastos="${p.expenseBudgetApp || ""}" | Estado=${p.status} | ContratoAdjudicado=${
                p.contractAwarded
                  ? `SÍ (${p.contractorName || "contratista"} · ${p.awardAmount ?? p.totalBudget}€ · ${p.awardResolutionNumber || ""})`
                  : "NO"
              } | SubvencionesVinculadas=[${p.linkedGrantIds.join(
                ", "
              )}] | DocumentosAdjuntos=[${(p.documentNames || []).join(" ; ")}]`
          )
          .join("\n")
      : "(No hay proyectos/expedientes abiertos todavía en la base de datos)";

  const prompt = `Eres un técnico experto de Intervención y Gestión de Subvenciones del organismo titular: "${organizationLabel}" (sistema SIGESUB).
Analiza minuciosamente el documento PDF adjunto ("${params.originalName}") y extrae los datos estructurados en JSON para crear nuevos registros O proponer modificaciones sobre expedientes YA ABIERTOS.

Fecha de referencia de hoy: ${todayIso}
Organismo titular fijo de la aplicación: ${organizationLabel}
Instrucción de modo: ${modeInstruction[params.mode]}

REGLA CRÍTICA 1 — ORGANISMO TITULAR EXCLUSIVO ("${organizationLabel}"):
- Esta aplicación pertenece exclusivamente a "${organizationLabel}".
- Si el PDF es una resolución colectiva, notificación de Diputación, BOP, BOE o listado con varios ayuntamientos/EATIMs/entidades, recorre TODAS las páginas hasta la última y extrae ÚNICA Y EXCLUSIVAMENTE la fila, subvención, importe y actuaciones correspondientes a "${organizationLabel}" (coincidiendo por nombre y/o CIF).
- IGNORA POR COMPLETO a todos los demás ayuntamientos/entidades y NUNCA uses el importe "TOTAL" provincial/global.
- Devuelve "${organizationLabel}" (o la forma exacta con CIF encontrada en el PDF) en targetEntityDetected.

REGLA CRÍTICA 2 — DETECCIÓN DE EXPEDIENTES YA ABIERTOS (CREATE vs UPDATE):
- Revisa cuidadosamente los catálogos de SUBVENCIONES YA ABIERTAS y PROYECTOS/EXPEDIENTES YA ABIERTOS que aparecen al final de este prompt.
- Si el PDF se refiere a una subvención YA ABIERTA (misma convocatoria/plan, organismo, expediente otorgante o resolución previa que ahora se modifica, amplía plazo, abona, justifica o liquida):
  * Marca action = "UPDATE" y pon su UUID exacto en existingGrantId.
  * Explica claramente en matchReason por qué coincide y qué campos cambian (o si solo aporta nueva documentación al expediente).
  * Conserva los valores actuales en los campos que el PDF NO modifique, y pon los nuevos valores solo en los campos que el PDF actualice (por ejemplo: nuevo plazo de justificación, importe reajustado, nuevo estado EN_EJECUCION / JUSTIFICADA / CERRADA).
- Si el PDF se refiere a un PROYECTO / EXPEDIENTE YA ABIERTO (coincide por número de expediente administrativo, número de modificación presupuestaria o se trata de la MISMA obra física concreta):
  * Marca action = "UPDATE" y pon su UUID exacto en existingProjectId.
  * Explica claramente en matchReason por qué coincide y qué campos propone actualizar.
  * Conserva los datos actuales del expediente en los campos que este PDF no cambie (¡nunca sobrescribas un nº de expediente existente con "PENDIENTE"!).
  * IMPORTANTE: Si el proyecto abierto era un registro provisional genérico creado desde una resolución de subvención que agrupaba varias obras en su título (ej. "Piscina Municipal y Mejora Red de Saneamiento") y este PDF es la Memoria Valorada de UNA de esas obras (ej. solo la Piscina), al actualizarlo AJUSTA también el campo name para reflejar únicamente esa obra concreta (ej. "Renovación de instalaciones en piscina municipal"), dejando libre la otra obra para crearse como proyecto independiente cuando llegue su memoria.

REGLA CRÍTICA 3 — MÚLTIPLES PROYECTOS DISTINTOS BAJO LA MISMA SUBVENCIÓN (NO MEZCLAR OBRAS DISTINTAS):
- Una misma subvención (por ejemplo, un Plan Provincial de Obras) frecuentemente financia 2 o más proyectos/obras físicas independientes, cada una con su propia Memoria Valorada y su propio presupuesto.
- Revisa siempre la "Descripción" y los "DocumentosAdjuntos" de cada proyecto ya abierto en el catálogo:
  * Si el nuevo PDF es una Memoria Valorada / Proyecto Técnico de una obra física DISTINTA a la que ya describe o documenta un proyecto abierto (por ejemplo: ya existe un proyecto con memoria de "Piscina municipal" y ahora llega una memoria de "Mejora red de saneamiento en Calle Cervantes"), NO marques action="UPDATE" sobre ese otro proyecto aunque ambos pertenezcan a la misma subvención o el título antiguo mencionara ambas palabras.
  * En su lugar, marca action = "CREATE" (crear un PROYECTO NUEVO independiente) y vincúlalo a la MISMA subvención existente mediante linkedExistingGrantId.
  * Si el presupuesto total del nuevo proyecto supera el importe "Disponible" (availableAmount) de la subvención existente, asigna en allocatedAmount como máximo el remanente disponible de esa subvención y pon la diferencia en ownFundsAmount (fondos propios) para que el proyecto cuadre al 100% sin exceder la subvención concedida.
- Si NO coincide con ningún registro abierto, marca action = "CREATE" y deja existingGrantId / existingProjectId vacío.

REGLA CRÍTICA 4 — RECONOCIMIENTO DE ADJUDICACIÓN DE CONTRATO:
- Detecta siempre si el PDF acredita la ADJUDICACIÓN DE UN CONTRATO (por ejemplo: Resolución/Decreto de Alcaldía de adjudicación de contrato menor o licitación, Acuerdo de Junta de Gobierno de adjudicación, Notificación al Contratista o contrato formalizado).
- Distingue claramente entre "concesión de subvención" (Diputación/JCCM/Ministerio concede dinero al Ayuntamiento -> contractAwarded=false) y "adjudicación de contrato" (el Ayuntamiento adjudica una obra, suministro o servicio a una empresa o profesional concreto -> contractAwarded=true).
- Cuando el PDF acredite una adjudicación de contrato:
  * Pon contractAwarded = true.
  * Extrae con precisión contractorName (empresa/adjudicatario), contractorCif (CIF/NIF), awardAmount (importe de adjudicación IVA incluido), awardDate (fecha del decreto/resolución YYYY-MM-DD) y awardResolutionNumber (ej. "Decreto 2026-0946").
  * Actualiza adminFileNumber con el expediente municipal de contratación si figura en el PDF (ej. "1382/2026") y propón status = "EN_CURSO" (salvo que ya sea "FINALIZADO").
  * Incluye en notes los detalles relevantes de la adjudicación (base imponible + IVA, plazo de ejecución, partida presupuestaria).
- Si el proyecto ya estaba adjudicado en el catálogo y este PDF NO es una adjudicación nueva, conserva contractAwarded=true y sus datos previos de adjudicación.

REGLAS ADICIONALES DE EXTRACCIÓN:
1. Todos los importes son números en euros (sin € ni puntos de miles; usa punto decimal si hay céntimos). Ejemplo: "63.000,00" -> 63000.
2. Si una única fila de tabla enumera varias actuaciones bajo un único importe global sin desglosar precios individuales, crea (o actualiza) UN único proyecto por ese importe global para mantener el cuadre al 100%, sin duplicar cantidades.
3. Si un proyecto se vincula con una subvención presente en grants[] (sea CREATE o UPDATE), indica su índice base 0 en linkedNewGrantIndex y el importe en allocatedAmount. Si se vincula a una subvención existente que NO aparece en grants[], pon su UUID en linkedExistingGrantId.
4. Para registros NUEVOS, si no aparece nº de expediente administrativo municipal o de modificación presupuestaria, escribe "PENDIENTE". Incluye los códigos de expediente externos (Diputación, CVE, BDNS, decreto, acuerdo) en notes.
5. Fechas siempre en formato YYYY-MM-DD.

=== CATÁLOGO DE SUBVENCIONES YA ABIERTAS EN SIGESUB ===
${grantsCatalogText}

=== CATÁLOGO DE PROYECTOS / EXPEDIENTES YA ABIERTOS EN SIGESUB ===
${projectsCatalogText}`;

  const pdfBase64 = params.pdfBuffer.toString("base64");
  let rawText = "";
  let usedModel = modelChain[0];
  let lastError: unknown = null;

  for (const candidateModel of modelChain) {
    const maxAttempts = 2;
    let succeeded = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: candidateModel,
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: "application/pdf",
                    data: pdfBase64,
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

        rawText = (response.text || "").trim();
        if (!rawText) {
          throw new Error("Gemini devolvió una respuesta vacía al analizar el PDF.");
        }
        usedModel = candidateModel;
        succeeded = true;
        break;
      } catch (err) {
        lastError = err;
        console.warn(
          `[gemini-pdf] Fallo con modelo ${candidateModel} (intento ${attempt}/${maxAttempts}):`,
          getErrorText(err).slice(0, 220)
        );

        // Si el modelo no existe en la cuenta, pasar inmediatamente al siguiente modelo
        if (isModelUnavailableError(err)) {
          break;
        }

        // Si es un error transitorio (503/429), esperar con backoff antes de reintentar
        if (isTransientGeminiError(err)) {
          if (attempt < maxAttempts) {
            await sleep(attempt * 1500);
            continue;
          }
          // Agotados reintentos en este modelo -> probar siguiente modelo de respaldo
          break;
        }

        // Error definitivo (p.ej. API key inválida) -> cortar inmediatamente
        throw new Error(formatFriendlyGeminiError(err));
      }
    }

    if (succeeded) break;
  }

  if (!rawText) {
    throw new Error(formatFriendlyGeminiError(lastError));
  }

  const model = usedModel;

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

  const existingGrantMap = new Map(params.existingGrants.map((g) => [g.id, g]));
  const existingProjectMap = new Map(params.existingProjects.map((p) => [p.id, p]));

  const rawGrants =
    params.mode === "PROJECT"
      ? []
      : Array.isArray(parsed.grants)
      ? parsed.grants
      : [];

  const grants: ExtractedGrantDraft[] = rawGrants
    .map((g): ExtractedGrantDraft => {
      const rawExistingId =
        typeof g.existingGrantId === "string" ? g.existingGrantId.trim() : "";
      const matchedGrant = existingGrantMap.get(rawExistingId) ?? null;
      const isUpdate =
        String(g.action || "").toUpperCase() === "UPDATE" && matchedGrant !== null;
      const operation: PdfRecordOperation = isUpdate ? "UPDATE" : "CREATE";

      const fallbackResDate = matchedGrant
        ? matchedGrant.resolutionDate.slice(0, 10)
        : todayIso;
      const resolutionDate = sanitizeDate(g.resolutionDate, fallbackResDate);
      const fallbackJustDate = matchedGrant
        ? matchedGrant.justificationDeadline.slice(0, 10)
        : addOneYear(resolutionDate);
      const justificationDeadline = sanitizeDate(
        g.justificationDeadline,
        fallbackJustDate
      );

      const rawStatus = String(
        g.status || matchedGrant?.status || "CONCEDIDA"
      ).toUpperCase() as GrantStatusType;
      const status = VALID_GRANT_STATUSES.includes(rawStatus)
        ? rawStatus
        : matchedGrant?.status ?? "CONCEDIDA";

      const parsedAmount = roundMoney(g.totalAmount);

      return {
        include: true,
        operation,
        existingGrantId: matchedGrant ? matchedGrant.id : null,
        matchReason: isUpdate
          ? String(g.matchReason || "").trim() ||
            `Coincide con la subvención ya abierta "${matchedGrant.title}".`
          : "",
        // Seguridad: toda modificación sobre un registro existente empieza SIN autorizar
        authorized: !isUpdate,
        title:
          String(g.title || matchedGrant?.title || "Subvención sin título")
            .trim()
            .slice(0, 260),
        grantingBody:
          String(
            g.grantingBody || matchedGrant?.grantingBody || "Administración Pública"
          )
            .trim()
            .slice(0, 260),
        totalAmount:
          parsedAmount > 0 ? parsedAmount : matchedGrant?.totalAmount ?? 0,
        resolutionDate,
        justificationDeadline,
        status,
        revenueBudgetApp: (
          String(g.revenueBudgetApp || "").trim() ||
          matchedGrant?.revenueBudgetApp ||
          ""
        ).slice(0, 12),
        notes: String(g.notes || "").trim(),
      };
    })
    .filter((g) => g.title.length > 0);

  const rawProjects =
    params.mode === "GRANT"
      ? []
      : Array.isArray(parsed.projects)
      ? parsed.projects
      : [];

  const projects: ExtractedProjectDraft[] = rawProjects
    .map((p): ExtractedProjectDraft => {
      const rawExistingProjId =
        typeof p.existingProjectId === "string" ? p.existingProjectId.trim() : "";
      const matchedProject = existingProjectMap.get(rawExistingProjId) ?? null;
      const isUpdate =
        String(p.action || "").toUpperCase() === "UPDATE" &&
        matchedProject !== null;
      const operation: PdfRecordOperation = isUpdate ? "UPDATE" : "CREATE";

      const rawStatus = String(
        p.status || matchedProject?.status || "PLANIFICADO"
      ).toUpperCase() as ProjectStatusType;
      const status = VALID_PROJECT_STATUSES.includes(rawStatus)
        ? rawStatus
        : matchedProject?.status ?? "PLANIFICADO";

      const rawIdx =
        typeof p.linkedNewGrantIndex === "number"
          ? Math.trunc(p.linkedNewGrantIndex)
          : -1;
      const linkedNewGrantIndex =
        rawIdx >= 0 && rawIdx < grants.length ? rawIdx : null;

      const rawExistingGrantId =
        typeof p.linkedExistingGrantId === "string"
          ? p.linkedExistingGrantId.trim()
          : "";
      const linkedExistingGrantId =
        linkedNewGrantIndex === null && existingGrantMap.has(rawExistingGrantId)
          ? rawExistingGrantId
          : null;

      const parsedBudget = roundMoney(p.totalBudget);
      const totalBudget =
        parsedBudget > 0 ? parsedBudget : matchedProject?.totalBudget ?? 0;
      let ownFundsAmount = roundMoney(p.ownFundsAmount);
      let allocatedAmount = roundMoney(p.allocatedAmount);

      if (linkedNewGrantIndex !== null || linkedExistingGrantId !== null) {
        if (allocatedAmount <= 0 && totalBudget > ownFundsAmount) {
          allocatedAmount = roundMoney(totalBudget - ownFundsAmount);
        }
        // Si es un proyecto NUEVO vinculado a una subvención existente, respetar su saldo disponible
        if (!isUpdate && linkedExistingGrantId) {
          const targetExistingGrant = existingGrantMap.get(linkedExistingGrantId);
          if (
            targetExistingGrant &&
            allocatedAmount > targetExistingGrant.availableAmount
          ) {
            allocatedAmount = roundMoney(targetExistingGrant.availableAmount);
            if (totalBudget > allocatedAmount) {
              ownFundsAmount = roundMoney(totalBudget - allocatedAmount);
            }
          }
        }
      } else {
        allocatedAmount = 0;
      }

      const rawAdminFile = String(p.adminFileNumber || "").trim();
      const adminFileNumber =
        rawAdminFile && rawAdminFile.toUpperCase() !== "PENDIENTE"
          ? rawAdminFile.slice(0, 120)
          : matchedProject?.adminFileNumber || "PENDIENTE";

      const rawBudgetModFile = String(p.budgetModFileNumber || "").trim();
      const budgetModFileNumber =
        rawBudgetModFile && rawBudgetModFile.toUpperCase() !== "PENDIENTE"
          ? rawBudgetModFile.slice(0, 120)
          : matchedProject?.budgetModFileNumber || "PENDIENTE";

      const pdfAwarded = Boolean(p.contractAwarded);
      const contractAwarded = pdfAwarded || Boolean(matchedProject?.contractAwarded);
      const contractorName = contractAwarded
        ? String(p.contractorName || matchedProject?.contractorName || "")
            .trim()
            .slice(0, 220)
        : "";
      const contractorCif = contractAwarded
        ? String(p.contractorCif || matchedProject?.contractorCif || "")
            .trim()
            .slice(0, 40)
        : "";
      const rawAwardAmount = roundMoney(p.awardAmount);
      const awardAmount = contractAwarded
        ? rawAwardAmount > 0
          ? rawAwardAmount
          : matchedProject?.awardAmount ?? (totalBudget > 0 ? totalBudget : null)
        : null;
      const rawAwardDate = String(p.awardDate || "").trim();
      const awardDate = contractAwarded
        ? rawAwardDate.match(/^\d{4}-\d{2}-\d{2}/)
          ? rawAwardDate.slice(0, 10)
          : matchedProject?.awardDate
          ? matchedProject.awardDate.slice(0, 10)
          : ""
        : "";
      const awardResolutionNumber = contractAwarded
        ? String(
            p.awardResolutionNumber || matchedProject?.awardResolutionNumber || ""
          )
            .trim()
            .slice(0, 120)
        : "";

      return {
        include: true,
        operation,
        existingProjectId: matchedProject ? matchedProject.id : null,
        matchReason: isUpdate
          ? String(p.matchReason || "").trim() ||
            `Coincide con el proyecto ya abierto "${matchedProject.name}" (${matchedProject.adminFileNumber}).`
          : "",
        // Seguridad: toda modificación sobre un registro existente empieza SIN autorizar
        authorized: !isUpdate,
        name: String(p.name || matchedProject?.name || "Proyecto sin título")
          .trim()
          .slice(0, 260),
        description:
          String(p.description || "").trim() || matchedProject?.description || "",
        totalBudget,
        ownFundsAmount,
        adminFileNumber,
        budgetModFileNumber,
        expenseBudgetApp: (
          String(p.expenseBudgetApp || "").trim() ||
          matchedProject?.expenseBudgetApp ||
          ""
        ).slice(0, 12),
        status,
        linkedNewGrantIndex,
        linkedExistingGrantId,
        allocatedAmount,
        contractAwarded,
        contractorName,
        contractorCif,
        awardAmount,
        awardDate,
        awardResolutionNumber,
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
    String(parsed.targetEntityDetected || "").trim() || organizationLabel;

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

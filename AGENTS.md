# AGENTS.md — Guía Técnica y de Arquitectura de SIGESUB (`Subven2`)

> Este documento sirve como mapa de referencia completo para asistentes de IA y desarrolladores que clonen este repositorio desde GitHub en otro equipo. Describe la arquitectura real, el modelo de datos, las reglas de negocio, las rutas, las convenciones y el flujo de despliegue.

---

## 1. Propósito de la Aplicación

**SIGESUB (Subven2)** es una aplicación web full-stack orientada a la Administración Pública local (por defecto configurada para el *Ayuntamiento de Villarta de San Juan*) para gestionar de forma integrada:

- **Subvenciones concedidas (`Grant`)** con reordenación manual por prioridad (Drag & Drop), control de saldo disponible y plazo de justificación.
- **Proyectos / Expedientes de inversión o gasto (`Project`)** con financiación N:M desde una o varias subvenciones más fondos propios y trazabilidad de `Expediente Administrativo` y `Expediente de Modificación Presupuestaria`.
- **Seguimiento de adjudicación de contratos** (contratista, CIF, importe, fecha, resolución/decreto).
- **Mensajes de alerta (`Alert`)** asociados a subvenciones y proyectos con severidad (`CRITICAL`, `WARNING`, `INFO`), estado resuelto/activo, panel contextual y resumen global en la columna lateral derecha.
- **Bloc de notas contextual (`Note`)** (global del organismo, por subvención o por proyecto) con autoguardado (debounce 1s).
- **Gestión documental PDF (`Document`)** con almacenamiento en disco (`uploads/documents`), subida directa, descarga/visualización inline y limpieza automática de huérfanos.
- **Importación inteligente de PDFs con Google Gemini** (`/api/pdf/analyze` → revisión humana → `/api/pdf/commit`) con staging temporal y autorización explícita obligatoria para sobrescribir registros existentes.
- **Generador de Expedientes de Modificación Presupuestaria (Generación de Crédito)** (`/api/budget-modification/generate`) que genera 4 PDFs oficiales usando `modeloDocumento.pdf` como plantilla base con `pdf-lib` y los adjunta al expediente.
- **Emisión e impresión de Informes PDF** (`/api/reports/grant/[id]` y `/api/reports/project/[id]`): genera informes institucionales A4 con cabecera de escudo municipal (`escudomunicipal.jpg` / `escudoMunicipal.png`) disponibles para `VIEWER` y `EDITOR`, con resumen financiero, tabla de proyectos vinculados o desglose de financiación, adjudicaciones, alertas activas, notas y listado de documentos adjuntos.
- **Control de acceso y gestión de usuarios (`User`, `Session`)** con autenticación por cookie `HttpOnly` y dos perfiles: **Solo Consulta (`VIEWER`)** y **Edición de Contenidos (`EDITOR`)**, con asistente de configuración inicial cuando la tabla de usuarios está vacía.

---

## 2. Stack Tecnológico

- **Framework**: Next.js 15 (`App Router`, `output: "standalone"` en `next.config.ts`)
- **Lenguaje**: TypeScript 5 (`strict`) + React 19
- **Estilos**: Tailwind CSS 3 + componentes estilo Shadcn/UI (`src/components/ui/`) + 5 paletas pastel basadas en CSS custom properties (`data-theme` en `src/app/globals.css`)
- **Iconos**: `lucide-react`
- **Drag & Drop**: `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`
- **Base de datos y ORM**: PostgreSQL 15/16 + Prisma ORM 6 (`prisma/schema.prisma`)
- **IA**: `@google/genai` (Google Gemini API, por defecto `gemini-3.5-flash-lite`)
- **Generación de PDFs**: `pdf-lib` (usando `modeloDocumento.pdf` en la raíz del proyecto)
- **Contenedores**: Docker + Docker Compose (`Dockerfile`, `docker-compose.yml`, `docker-entrypoint.sh`)

---

## 3. Estructura Completa del Repositorio

```text
Subven2/
├── AGENTS.md                                  # Esta guía técnica de arquitectura para agentes/desarrolladores
├── README.md                                  # Guía de instalación, uso y despliegue rápido
├── modeloDocumento.pdf                        # Plantilla PDF institucional base (copiada en standalone en Dockerfile)
├── escudoMunicipal.png                        # Escudo municipal de referencia
├── prisma/
│   ├── schema.prisma                          # Esquema relacional PostgreSQL (10 modelos, 4 enums)
│   └── seed.ts                                # Seed inicial (acepta --if-empty para arranque Docker)
├── src/
│   ├── app/
│   │   ├── layout.tsx                         # Root layout en español (lang="es")
│   │   ├── globals.css                        # Variables CSS de las 5 paletas pastel y utilidades .pastel-*
│   │   ├── page.tsx                           # Server Component principal (force-dynamic): verifica sesión y llama getDashboardData()
│   │   ├── login/page.tsx                     # Pantalla de inicio de sesión o configuración inicial del primer usuario EDITOR
│   │   └── api/
│   │       ├── health/route.ts                # GET: comprobación SELECT 1 contra PostgreSQL (Docker healthcheck, pública)
│   │       ├── emblem/route.ts                # GET (pública): sirve escudo municipal desde raíz (escudomunicipal.jpg / escudoMunicipal.png)
│   │       ├── auth/
│   │       │   ├── setup/route.ts             # POST: crea primer usuario EDITOR solo si users == 0
│   │       │   ├── login/route.ts             # POST: inicia sesión y emite cookie HttpOnly sigesub_session
│   │       │   ├── logout/route.ts            # POST: revoca sesión en BD y limpia cookie
│   │       │   ├── me/route.ts                # GET: usuario autenticado actual
│   │       │   └── change-password/route.ts   # POST: cambio de contraseña propia (VIEWER y EDITOR)
│   │       ├── documents/
│   │       │   ├── attach/route.ts            # POST multipart (EDITOR): adjunta PDF directo a grantId y/o projectId
│   │       │   └── [id]/route.ts              # GET (VIEWER/EDITOR) inline o ?download=1; DELETE (EDITOR)
│   │       ├── pdf/
│   │       │   ├── analyze/route.ts           # POST multipart (EDITOR): guarda PDF en staging y lo analiza con Gemini
│   │       │   └── commit/route.ts            # POST JSON (EDITOR): promueve PDF desde staging y crea/actualiza en BD
│   │       ├── budget-modification/
│   │       │   └── generate/route.ts          # POST JSON (EDITOR): genera los 4 PDFs de generación de crédito y sincroniza BD
│   │       └── reports/
│   │           ├── grant/[id]/route.ts        # GET (VIEWER/EDITOR): informe PDF resumido de subvención y sus proyectos (?download=1)
│   │           └── project/[id]/route.ts      # GET (VIEWER/EDITOR): informe PDF de proyecto/expediente (?download=1)
│   ├── actions/
│   │   ├── subvenciones.ts                    # Server Actions: carga dashboard, CRUD grants/projects/notes/alerts (mutaciones requieren EDITOR)
│   │   └── users.ts                           # Server Actions (EDITOR): listado, alta, edición, cambio de rol/estado y borrado de usuarios
│   ├── components/
│   │   ├── auth/
│   │   │   └── LoginClient.tsx                # Formulario de acceso y asistente de primera configuración
│   │   ├── dashboard/
│   │   │   ├── DashboardClient.tsx            # Estado cliente, permisos canEdit, filtros, selección cruzada, tema pastel, fallback local
│   │   │   ├── HeaderGlobal.tsx               # Cabecera institucional, buscadores, selector tema pastel, menú de usuario y acciones
│   │   │   ├── GrantsColumn.tsx               # Columna izquierda (30%): lista D&D (solo EDITOR), filtros e indicador de alertas
│   │   │   ├── ProjectsColumn.tsx             # Columna central (45%): tarjetas de proyectos, badges A/G/alertas y desglose N:M
│   │   │   └── NotesColumn.tsx                # Columna derecha (25%): panel de alertas, adjudicaciones, PDFs y bloc de notas (lectura/edición según rol)
│   │   ├── modals/
│   │   │   ├── GrantModal.tsx                 # Crear/editar subvención + sección de mensajes de alerta
│   │   │   ├── ProjectModal.tsx               # Crear/editar proyecto, cuadro N:M, adjudicación + sección de alertas
│   │   │   ├── AlertsFieldSection.tsx         # Componente reutilizable de gestión de alertas dentro de modales
│   │   │   ├── DeleteGrantDialog.tsx          # Confirmación segura de borrado de subvención con proyectos vinculados
│   │   │   ├── CommandSearchModal.tsx         # Buscador unificado Ctrl+K / Cmd+K
│   │   │   ├── PdfImportModal.tsx             # Asistente de importación PDF con Gemini (análisis -> revisión -> commit)
│   │   │   ├── BudgetModModal.tsx             # Asistente para generar los 4 PDFs de modificación presupuestaria
│   │   │   ├── UsersModal.tsx                 # Panel de gestión de usuarios y permisos (solo EDITOR)
│   │   │   └── ChangePasswordModal.tsx        # Cambio de contraseña propia para cualquier usuario autenticado
│   │   └── ui/                                # Primitivas UI: badge, button, dialog (Modal), input, progress, textarea
│   ├── lib/
│   │   ├── prisma.ts                          # Singleton de PrismaClient (evita conexiones duplicadas en HMR)
│   │   ├── auth.ts                            # Hashing scrypt, sesiones en PostgreSQL, cookies HttpOnly y guards requireApi*/requireActionEditor
│   │   ├── roles.ts                           # Metadatos y etiquetas de roles VIEWER / EDITOR y helper canUserEdit()
│   │   ├── alerts.ts                          # Ordenación, estilos, badges y tooltips de alertas por severidad
│   │   ├── project-indicators.ts              # Lógica de indicadores circulares A (Adjudicado) y G (Generación Crédito)
│   │   ├── themes.ts                          # Definición de los 5 temas pastel (PASTEL_THEMES)
│   │   ├── org-config.ts                      # Nombre y CIF del organismo por defecto vía variables de entorno
│   │   ├── uploads.ts                         # Gestión segura de archivos PDF en disco (staging, documents, validación %PDF-)
│   │   ├── gemini-pdf.ts                      # Cliente Google Gemini para extracción estructurada de subvenciones/proyectos
│   │   ├── budget-mod-pdf.ts                  # Motor pdf-lib que maqueta los 4 documentos de generación de crédito
│   │   ├── emblem.ts                          # Cargador del escudo municipal desde raíz (soporta .jpg/.jpeg/.png con detección por magic bytes)
│   │   ├── reports-pdf.ts                     # Motor pdf-lib para informes imprimibles de subvención+proyectos y de proyecto
│   │   ├── fallback-data.ts                   # Datos locales interactivos si PostgreSQL no está disponible
│   │   └── utils.ts                           # cn(), formatCurrency (EUR), formatDate (es-ES), getDaysUntilDeadline()
│   └── types/
│       └── domain.ts                          # Todos los DTOs y contratos de entrada/salida compartidos cliente-servidor
├── scripts/
│   ├── init-server-env.sh                     # Genera /home/mm/Subven2/.env en el servidor con contraseña aleatoria (chmod 600)
│   ├── configure-server-caddy.sh              # Configura proxy inverso Caddy para PUBLIC_URL
│   ├── backup-db.sh                           # Volcado pg_dump en backups/ dentro del servidor
│   ├── import-db.sh                           # Restaura un dump SQL en subven2-postgres con copia previa automática
│   └── backup-github.cjs                      # Auto-commit y push seguro a origin main (llamado desde desplegar-servidor.bat)
├── Dockerfile                                 # Build Node 20 Alpine standalone + copia de .next/static y modeloDocumento.pdf
├── docker-compose.yml                         # Servicios db (postgres:15-alpine) y app (puerto 3003 -> 3000) + volúmenes
├── docker-entrypoint.sh                       # Ejecuta prisma db push --skip-generate, seed opcional y arranca server.js
├── desplegar.bat                              # Script Windows local (docker / local / stop)
├── desplegar-servidor.bat                     # Script Windows de despliegue remoto por SSH/SCP al servidor de producción
├── migrar-datos-bd.bat                        # Utilidad Windows para migrar volcado de BD al servidor
├── .env.example                               # Plantilla de variables para desarrollo local
└── .env.production.example                    # Plantilla de variables para servidor de producción
```

---

## 4. Modelo de Datos (`prisma/schema.prisma`)

El esquema NO usa carpeta `prisma/migrations/`; la sincronización del esquema en despliegue se realiza mediante **`prisma db push`** (ver `docker-entrypoint.sh`).

### Enums
- `GrantStatus`: `CONCEDIDA` | `EN_EJECUCION` | `JUSTIFICADA` | `CERRADA`
- `ProjectStatus`: `PLANIFICADO` | `EN_CURSO` | `FINALIZADO`
- `AlertSeverity`: `INFO` | `WARNING` | `CRITICAL`
- `UserRole`: `VIEWER` (Solo Consulta) | `EDITOR` (Edición de Contenidos)

### Modelos y tablas
1. **`Grant` (`grants`)**
   - Campos: `id` (UUID), `title`, `grantingBody`, `totalAmount` (`Decimal(14,2)`), `resolutionDate`, `justificationDeadline`, `status`, `revenueBudgetApp` (`VarChar(12)`, opcional), `displayOrder` (`Int`), `createdAt`, `updatedAt`.
   - Relaciones: `projectGrants[]`, `notes[]`, `alerts[]`, `documents[]` (`GrantDocument`).
2. **`Project` (`projects`)**
   - Campos: `id` (UUID), `name`, `description`, `totalBudget` (`Decimal(14,2)`), `ownFundsAmount` (`Decimal(14,2)`), `adminFileNumber`, `budgetModFileNumber`, `expenseBudgetApp` (`VarChar(12)`, opcional), `status`.
   - Adjudicación de contrato: `contractAwarded` (`Boolean`), `contractorName`, `contractorCif`, `awardAmount`, `awardDate`, `awardResolutionNumber`.
   - Relaciones: `projectGrants[]`, `notes[]`, `alerts[]`, `documents[]` (`ProjectDocument`).
3. **`ProjectGrant` (`project_grants`)**
   - Tabla intermedia N:M con `@@unique([projectId, grantId])` y `allocatedAmount` (`Decimal(14,2)`). `onDelete: Cascade` en ambos extremos.
4. **`Note` (`notes`)**
   - `content` (`Text`), `grantId?`, `projectId?`.
   - Convención: `grantId = null && projectId = null` es el bloc de **Notas Generales del Organismo**.
5. **`Alert` (`alerts`)**
   - `message` (`Text`), `severity` (`AlertSeverity`, default `WARNING`), `isResolved` (`Boolean`, default `false`), `grantId?`, `projectId?`.
   - Cada alerta pertenece exactamente a una subvención **o** a un proyecto (`onDelete: Cascade`).
6. **`Document` (`documents`)**, **`GrantDocument` (`grant_documents`)**, **`ProjectDocument` (`project_documents`)**
   - `Document` almacena metadatos (`originalName`, `storedName` único en disco, `mimeType`, `sizeBytes`, `aiSummary`) y se enlaza N:M a subvenciones y/o proyectos.
   - Al desvincular/borrar una subvención o proyecto, `cleanupOrphanedDocuments()` elimina de BD y disco los documentos sin vínculos restantes.
7. **`User` (`users`)** y **`Session` (`sessions`)**
   - `User`: `id`, `username` (único, minúsculas), `fullName`, `passwordHash` (`scrypt$salt$hash`), `role` (`VIEWER` | `EDITOR`), `isActive`, `lastLoginAt`.
   - `Session`: `id`, `tokenHash` (SHA-256 único de la cookie `sigesub_session`), `userId` (`onDelete: Cascade`), `expiresAt` (14 días).
   - Regla de seguridad: no se puede eliminar, desactivar ni degradar al último usuario `EDITOR` activo; al desactivar un usuario se eliminan de inmediato todas sus sesiones.
   - En primer arranque con `users == 0`, `/login` muestra automáticamente el asistente de configuración inicial (`/api/auth/setup`) para crear la primera cuenta `EDITOR`. La bandera `Secure` de la cookie se detecta dinámicamente por `x-forwarded-proto` / URL HTTPS (configurable con `COOKIE_SECURE`) para funcionar tanto en `https://subven2.marxante.uk` como en `http://192.168.100.190:3003`.

---

## 5. Flujo de Datos, Estado y Reglas de Negocio

### Carga inicial y Modo Demostración (`isFallbackMode`)
- `src/app/page.tsx` (`export const dynamic = "force-dynamic"`) invoca `getDashboardData()` en `src/actions/subvenciones.ts`.
- Si PostgreSQL no es accesible (p. ej., recién clonado sin BD levantada), `getDashboardData()` captura el error y devuelve `FALLBACK_INITIAL_DATA` (`isFallbackMode: true`) definido en `src/lib/fallback-data.ts`.
- `DashboardClient.tsx` soporta todas las operaciones CRUD (subvenciones, proyectos, notas y alertas) **tanto contra PostgreSQL como en memoria local en modo fallback**.
- **Regla importante al modificar DTOs**: cualquier campo nuevo en `GrantDTO` o `ProjectDTO` debe añadirse también en:
  1. `prisma/schema.prisma`
  2. `src/types/domain.ts`
  3. `src/actions/subvenciones.ts` (`getDashboardData`, `upsert*Action`)
  4. `src/lib/fallback-data.ts`
  5. `src/components/dashboard/DashboardClient.tsx` (actualización optimista/local y `recomputeDerivedState`)

### Reglas de Negocio Presupuestarias (validadas en cliente y servidor)
1. **Cuadre presupuestario exacto de Proyectos**:
   - `sum(project.allocations.allocatedAmount) + project.ownFundsAmount === project.totalBudget` (tolerancia `< 0.01 €`).
   - Se valida en tiempo real en `ProjectModal.tsx` y de forma estricta en `upsertProjectAction`.
2. **Control de saldo disponible de Subvenciones**:
   - Ninguna asignación puede superar el remanente libre de la subvención (`totalAmount - sumaOtrosProyectos`).
   - Al editar una subvención, `totalAmount` no puede reducirse por debajo del importe ya asignado a proyectos.
3. **Borrado protegido de Subvenciones**:
   - `deleteGrantAction(grantId, forceUnlink)` bloquea el borrado si existen proyectos vinculados salvo confirmación explícita (`forceUnlink = true` desde `DeleteGrantDialog.tsx`).
4. **Aplicaciones presupuestarias**:
   - `revenueBudgetApp` (subvenciones) y `expenseBudgetApp` (proyectos) tienen límite máximo de 12 caracteres (`@db.VarChar(12)`).

### Arquitectura Visual (3 Columnas)
- Layout de pantalla completa (`h-screen w-screen overflow-hidden`) con scroll interno independiente en cada columna:
  - **Izquierda (`GrantsColumn`, 30%)**: subvenciones minimizadas por defecto (solo título + badge de alertas + botón desplegar), ordenables por Drag & Drop (`reorderGrantsAction`).
  - **Centro (`ProjectsColumn`, 45%)**: proyectos minimizados por defecto (título + indicadores `Alertas`, `A` adjudicado, `G` generación de crédito + desplegar). Al seleccionar una subvención, filtra los proyectos vinculados y resalta relaciones (`highlightedGrantIds` / `highlightedProjectIds`).
  - **Derecha (`NotesColumn`, 25%)**: panel contextual (`GENERAL` | `GRANT` | `PROJECT`) compuesto verticalmente por:
    1. Cabecera contextual + botón `Notas Generales`.
    2. **Panel de Alertas**:
       - En `GENERAL`: listado consolidado de todas las alertas activas de subvenciones y proyectos (clicar navega a la entidad, check resuelve).
       - En `GRANT` / `PROJECT`: alertas activas de la entidad seleccionada, formulario inline para crear/editar, acciones resolver/reabrir/eliminar, desplegable de alertas resueltas y (en `GRANT`) alertas activas de sus proyectos vinculados.
    3. Resumen de adjudicación de contrato (si aplica).
    4. Documentación PDF adjunta (minimizada por defecto, subida directa, vista/descarga/borrado).
    5. Bloc de notas con autoguardado (debounce 1000ms) + botón manual.
- **Temas Pastel**: gestionados con `data-theme` en el contenedor raíz de `DashboardClient.tsx`, persistidos en `localStorage` (`sigesub-pastel-theme`), definidos en `src/lib/themes.ts` y `src/app/globals.css`.

### Flujos de API Routes (`src/app/api/`)
- `GET /api/health`: ejecuta `SELECT 1` en Prisma; devuelve `200` o `503`.
- `POST /api/documents/attach`: sube PDF (máx. 20 MB, valida cabecera `%PDF-`) directamente a `uploads/documents/` y lo vincula a `grantId` y/o `projectId`.
- `GET /api/documents/[id]` (`?download=1` opcional): sirve el PDF desde disco con `Content-Disposition` `inline` o `attachment`.
- `DELETE /api/documents/[id]?grantId=...&projectId=...`: desvincula el documento y elimina registro/archivo si queda huérfano.
- `POST /api/pdf/analyze`: guarda el PDF en `uploads/staging/` (caducidad 24h), consulta subvenciones/proyectos abiertos y envía el PDF a Gemini (`src/lib/gemini-pdf.ts`) devolviendo borradores `CREATE` / `UPDATE` / `ATTACH_ONLY`.
- `POST /api/pdf/commit`: valida autorización explícita (`authorized === true`) cuando `operation === "UPDATE"`, promueve el PDF de staging a `uploads/documents/`, ejecuta las altas/modificaciones en transacción Prisma y devuelve `getDashboardData()` actualizado.
- `POST /api/budget-modification/generate`: genera 4 PDFs (`01_Providencia_Memoria_Alcaldia_`, `02_Informe_Secretaria_`, `03_Informe_Intervencion_`, `04_Resolucion_Alcaldia_Decreto_`) usando `modeloDocumento.pdf` y `pdf-lib`, reemplaza generaciones previas del mismo expediente si procede, los adjunta a subvención/proyectos y sincroniza campos (`budgetModFileNumber`, aplicaciones presupuestarias) si `syncBackToRecords` está activo.

---

## 6. Variables de Entorno

| Variable | Obligatoria | Valor por defecto / Ejemplo | Descripción |
| :--- | :---: | :--- | :--- |
| `DATABASE_URL` | Sí (para BD) | `postgresql://postgres:password123@localhost:5435/subven2_db?schema=public` | Cadena de conexión PostgreSQL usada por Prisma. Si falta o falla, entra en modo demostración local. |
| `POSTGRES_USER` | Docker | `postgres` | Usuario de PostgreSQL en `docker-compose.yml`. |
| `POSTGRES_PASSWORD` | Docker | *(definir en `.env`)* | Contraseña de PostgreSQL (obligatoria en Docker Compose). |
| `POSTGRES_DB` | Docker | `subven2_db` | Nombre de la base de datos. |
| `POSTGRES_LOCAL_PORT` | Docker | `5435` | Puerto expuesto en `127.0.0.1` en el host para PostgreSQL. |
| `APP_HTTP_PORT` | Docker | `3003` | Puerto HTTP publicado en el host hacia el puerto 3000 del contenedor. |
| `PUBLIC_URL` | Producción | `https://subven2.marxante.uk` | URL pública servida por Caddy. |
| `AUTO_SEED` | Docker | `false` | Si es `true`, `docker-entrypoint.sh` ejecuta `prisma/seed.ts --if-empty`. |
| `UPLOADS_DIR` | Opcional | `<cwd>/uploads` (`/app/uploads` en Docker) | Carpeta persistente para PDFs (`staging/` y `documents/`). |
| `GEMINI_API_KEY` | Para PDF IA | *(vacía)* | Clave de Google Gemini API para `/api/pdf/analyze`. |
| `GEMINI_MODEL` | Opcional | `gemini-3.5-flash-lite` | Modelo de Gemini usado para analizar PDFs. |
| `ORGANIZATION_NAME` | Opcional | `Ayuntamiento de Villarta de San Juan` | Nombre del organismo titular (también soporta `NEXT_PUBLIC_ORGANIZATION_NAME`). |
| `ORGANIZATION_CIF` | Opcional | `P1309700A` | CIF del organismo titular (también soporta `NEXT_PUBLIC_ORGANIZATION_CIF`). |

> **Seguridad**: `.env`, `.env.local`, `.env.deploy`, `backups/`, `uploads/`, `*.sql`, `ServidorLocal/` y `subven2-main/` están excluidos en `.gitignore` y nunca deben subirse a GitHub.

---

## 7. Comandos y Flujo de Trabajo en un Nuevo Equipo

### Desarrollo local
```bash
npm install
cp .env.example .env       # Ajustar DATABASE_URL y GEMINI_API_KEY
npx prisma generate
npx prisma db push         # Aplica prisma/schema.prisma a PostgreSQL
npm run db:seed            # Opcional: carga datos de ejemplo
npm run dev                # http://localhost:3000
```

### Verificación antes de subir cambios o desplegar
```bash
npx prisma generate
npx tsc --noEmit
npm run build
```

### Despliegue
- **Docker local**: `docker compose up -d --build` (o `.\desplegar.bat docker` en Windows).
- **Servidor remoto de producción** (`192.168.100.190` / `/home/mm/Subven2`, configurable en `.env.deploy`): ejecutar `.\desplegar-servidor.bat` en Windows. Este script:
  1. Hace commit y push automático a GitHub vía `scripts/backup-github.cjs`.
  2. Empaqueta el proyecto excluyendo `node_modules`, `.next`, `.env*`, `uploads/`, `backups/`.
  3. Sube por SCP al servidor, reemplaza `src/`, normaliza finales de línea (`\r\n` → `\n`) en `docker-entrypoint.sh` y `scripts/*.sh`, ejecuta `init-server-env.sh` si no existe `.env`, y reconstruye/levanta los contenedores con `docker compose build && docker compose up -d`.
  4. Al arrancar el contenedor `app`, `docker-entrypoint.sh` ejecuta automáticamente `prisma db push --skip-generate` para sincronizar cualquier cambio del esquema Prisma sin borrar datos.

---

## 8. Convenciones y Puntos de Atención (Gotchas)

1. **Sin `prisma/migrations`**: usa siempre `prisma db push` (no `prisma migrate`) para mantener coherencia con `docker-entrypoint.sh`.
2. **Plantilla PDF en Docker**: `Dockerfile` copia explícitamente `modeloDocumento.pdf` a `.next/standalone/modeloDocumento.pdf`. Si añades otro recurso estático leído por `fs` en runtime, recuerda copiarlo también en el `Dockerfile`.
3. **Finales de línea en scripts Linux**: trabajando desde Windows, `docker-entrypoint.sh` y `scripts/*.sh` pueden adquirir CRLF; `Dockerfile` y `desplegar-servidor.bat` aplican `sed -i 's/\r$//'`, pero conviene mantener LF.
4. **Volúmenes persistentes en Docker**:
   - `subven2_postgres_data` → datos PostgreSQL (`/var/lib/postgresql/data`).
   - `subven2_uploads_data` → PDFs adjuntos y generados (`/app/uploads`).
   No ejecutar `docker compose down -v` en producción salvo que se quieran destruir los datos y PDFs.
5. **Idioma de la interfaz**: toda la UI, mensajes de validación, errores y nombres de archivos generados están en **español (es-ES)** con formato monetario europeo (`EUR`).

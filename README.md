# SIGESUB (`Subven2`) · Sistema Institucional de Gestión y Trazabilidad de Subvenciones Públicas

Aplicación web full-stack desarrollada con **Next.js 15 (App Router)**, **TypeScript**, **React 19**, **Tailwind CSS**, **`@dnd-kit`**, **Prisma ORM** sobre **PostgreSQL**, **Google Gemini API** y **`pdf-lib`**, diseñada para la gestión integral, control presupuestario y trazabilidad de subvenciones concedidas, proyectos, adjudicaciones, alertas y expedientes vinculados.

> **¿Vas a retomar el desarrollo desde otro equipo o con un asistente de IA?**  
> Consulta también **[AGENTS.md](./AGENTS.md)**, donde está documentada al detalle toda la arquitectura interna, modelo de datos, reglas de negocio, rutas API y convenciones del proyecto.

---

## 1. Funcionalidades Principales

- **Gestión de Subvenciones (Columna Izquierda — 30%)**:
  - Alta, edición, borrado protegido (avisa si hay proyectos vinculados) y reordenación por prioridad mediante **Drag & Drop**.
  - Cálculo automático de importe asignado, disponible y porcentaje comprometido, alerta visual de plazos de justificación y aplicación presupuestaria de ingresos (`revenueBudgetApp`).
  - Buscador y filtros por estado, saldo y organismo otorgante.
- **Gestión de Proyectos y Expedientes (Columna Central — 45%)**:
  - Relación **N:M** con subvenciones + aportación de fondos propios con **validación de cuadre presupuestario al 100%** en tiempo real y en servidor.
  - Trazabilidad de `Expediente Administrativo`, `Expediente de Modificación Presupuestaria` y aplicación presupuestaria de gastos (`expenseBudgetApp`).
  - **Seguimiento de adjudicación de contratos** (contratista, CIF, importe, fecha y resolución/decreto) e indicadores rápidos en tarjeta (`A` Adjudicado, `G` Generación de Crédito y contador de alertas).
- **Vista Lateral Derecha Contextual (Columna Derecha — 25%)**:
  - **Mensajes de Alerta** en subvenciones y proyectos con severidad (`Urgente`, `Aviso`, `Informativa`), creación/edición inline, resolución/reapertura, borrado, alertas de proyectos vinculados al seleccionar una subvención y **panel global de alertas activas** en la vista general.
  - **Bloc de Notas Contextual** (global del organismo, por subvención o por proyecto) con autoguardado (debounce 1s).
  - **Documentación PDF Adjunta** desplegable con subida directa, vista previa en navegador, descarga y eliminación segura.
- **Importación Inteligente de PDFs con IA (Google Gemini)**:
  - Subida de resoluciones, convenios o decretos en PDF, detección de coincidencias con registros ya existentes, revisión previa y autorización explícita antes de modificar expedientes abiertos.
- **Generador de Expedientes de Modificación Presupuestaria (Generación de Crédito)**:
  - Genera automáticamente los 4 PDFs oficiales (`Providencia/Memoria de Alcaldía`, `Informe de Secretaría`, `Informe de Intervención` y `Resolución/Decreto de Alcaldía`) sobre la plantilla `modeloDocumento.pdf` y los adjunta al expediente.
- **Informes Imprimibles en PDF (Subvención y Proyecto)**:
  - Emisión e impresión directa (y descarga PDF) del **informe resumido de una subvención y sus proyectos vinculados** y del **informe detallado de un proyecto**, maquetados sobre la plantilla oficial `modeloDocumento.pdf` y accesibles tanto para perfiles de **Edición** como de **Solo Consulta**.
- **Gestión de Usuarios y Permisos**:
  - Autenticación con sesiones en PostgreSQL y cookies `HttpOnly`, cambio de contraseña propio y dos perfiles:
    - **Edición de Contenidos (`EDITOR`)**: acceso completo para crear, modificar, reordenar y eliminar subvenciones, proyectos, alertas, notas, documentos PDF, importación IA, generación de modificaciones presupuestarias y administración de usuarios.
    - **Solo Consulta (`VIEWER`)**: acceso de lectura para consultar, filtrar, buscar, ver alertas/notas y abrir o descargar documentos PDF, con todos los controles y endpoints de escritura bloqueados.
  - **Configuración inicial automática**: si aún no existe ningún usuario en la base de datos, `/login` muestra automáticamente un asistente para crear la primera cuenta de **Edición de Contenidos**.
- **Experiencia de Usuario**:
  - Buscador unificado global (`Ctrl+K` / `Cmd+K`), 5 paletas visuales en tonos pastel persistidas en `localStorage`, y **modo demostración interactiva** automático si no hay PostgreSQL conectado.

---

## 2. Estructura del Proyecto

```text
Subven2/
├── AGENTS.md                           # Documentación técnica completa de arquitectura para IA y devs
├── README.md                           # Esta guía de inicio y despliegue
├── modeloDocumento.pdf                 # Plantilla PDF institucional base para modificaciones presupuestarias
├── prisma/
│   ├── schema.prisma                   # Esquema PostgreSQL: Grant, Project, ProjectGrant, Note, Alert, Document...
│   └── seed.ts                         # Datos iniciales realistas (admite --if-empty)
├── src/
│   ├── actions/subvenciones.ts         # Server Actions: carga dashboard, CRUD grants/projects/notes/alerts, D&D
│   ├── app/
│   │   ├── page.tsx                    # Server Component principal (force-dynamic)
│   │   ├── layout.tsx / globals.css    # Layout base y variables de las 5 paletas pastel
│   │   └── api/
│   │       ├── health/                 # Healthcheck de aplicación y PostgreSQL
│   │       ├── documents/              # Subida directa, visualización/descarga y borrado de PDFs
│   │       ├── pdf/                    # Análisis con Gemini (analyze) y confirmación (commit)
│   │       └── budget-modification/    # Generación de los 4 PDFs de generación de crédito
│   ├── components/
│   │   ├── dashboard/                  # DashboardClient, HeaderGlobal, GrantsColumn, ProjectsColumn, NotesColumn
│   │   ├── modals/                     # GrantModal, ProjectModal, AlertsFieldSection, PdfImportModal, BudgetModModal...
│   │   └── ui/                         # Componentes UI reutilizables (Button, Badge, Input, Textarea, Modal, Progress)
│   ├── lib/                            # prisma, alerts, project-indicators, themes, uploads, gemini-pdf, budget-mod-pdf, fallback-data, utils
│   └── types/domain.ts                 # DTOs e interfaces compartidas
├── scripts/                            # Scripts Linux para servidor (init-server-env, caddy, backup-db, import-db, backup-github)
├── Dockerfile                          # Imagen Node 20 Alpine (Next.js standalone)
├── docker-compose.yml                  # PostgreSQL 15 + App (puerto 3003 -> 3000) + volúmenes persistentes
├── docker-entrypoint.sh                # Arranque contenedor: prisma db push + seed opcional + server.js
├── desplegar.bat                       # Despliegue automatizado local en Windows (docker / local / stop)
├── desplegar-servidor.bat              # Despliegue remoto SSH/SCP al servidor de producción + backup GitHub
├── migrar-datos-bd.bat                 # Migración de volcado SQL al servidor
├── .env.example                        # Plantilla de variables para desarrollo local
└── .env.production.example             # Plantilla de variables para producción
```

---

## 3. Puesta en Marcha tras Clonar desde GitHub en Otro Equipo

### Opción A — Desarrollo local (Node.js 20+)

```bash
# 1. Clonar e instalar dependencias
git clone <URL_DEL_REPOSITORIO>
cd Subven2
npm install

# 2. Crear archivo de entorno (ajustar DATABASE_URL y, si se usa IA, GEMINI_API_KEY)
cp .env.example .env

# 3. Generar cliente Prisma y sincronizar esquema con PostgreSQL
npx prisma generate
npx prisma db push

# 4. (Opcional) Cargar datos de demostración iniciales
npm run db:seed

# 5. Iniciar en desarrollo
npm run dev
```

La aplicación estará disponible en `http://localhost:3000`.  
*Nota: Si aún no tienes PostgreSQL corriendo, la aplicación arrancará igualmente en **Modo Demostración Interactiva** usando datos locales en memoria.*

### Opción B — Docker Compose (Local o Producción)

```bash
# 1. Crear .env a partir de la plantilla y definir POSTGRES_PASSWORD
cp .env.example .env

# 2. Construir y levantar PostgreSQL + App en segundo plano
docker compose up -d --build

# 3. Ver logs de arranque (aplica prisma db push automáticamente)
docker compose logs -f app
```

Por defecto se expone la aplicación en `http://localhost:3003` (configurable con `APP_HTTP_PORT`) y PostgreSQL en `127.0.0.1:5435` (`POSTGRES_LOCAL_PORT`).

### Opción C — Scripts Automatizados en Windows

- **Local / Docker en tu PC**:
  ```cmd
  .\desplegar.bat          :: Menú interactivo
  .\desplegar.bat docker   :: Levanta Docker Compose
  .\desplegar.bat local    :: Instala dependencias, sincroniza BD y ejecuta npm run dev
  .\desplegar.bat stop     :: Detiene los contenedores
  ```
- **Despliegue al servidor remoto (Docker + Caddy)**:
  ```cmd
  .\desplegar-servidor.bat
  ```
  *(Opcionalmente crea un archivo `.env.deploy` local —ignorado por Git— para personalizar `SERVER_USER`, `SERVER_IP`, `REMOTE_DIR`, `APP_HTTP_PORT` y `PUBLIC_URL`.)*

---

## 4. Variables de Entorno Principales

| Variable | Uso | Ejemplo / Defecto |
| :--- | :--- | :--- |
| `DATABASE_URL` | Conexión PostgreSQL (local) | `postgresql://postgres:password123@localhost:5435/subven2_db?schema=public` |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Credenciales PostgreSQL (Docker) | `postgres` / *(definir)* / `subven2_db` |
| `APP_HTTP_PORT` / `POSTGRES_LOCAL_PORT` | Puertos publicados en el host | `3003` / `5435` |
| `AUTO_SEED` | Seed automático al arrancar Docker si BD vacía | `false` |
| `UPLOADS_DIR` | Carpeta persistente para PDFs | `./uploads` (`/app/uploads` en Docker) |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Extracción de PDFs con IA | *(tu API key)* / `gemini-3.5-flash-lite` |
| `ORGANIZATION_NAME` / `ORGANIZATION_CIF` | Datos del organismo titular | `Ayuntamiento de Villarta de San Juan` / `P1309700A` |

---

## 5. Scripts de Mantenimiento de Base de Datos (Servidor)

- **Copia de seguridad SQL**: `bash scripts/backup-db.sh` (crea volcado en `backups/`).
- **Restauración de volcado SQL**: `bash scripts/import-db.sh /ruta/al/volcado.sql` (crea copia previa de seguridad automáticamente antes de restaurar).
- **Salud del sistema**: `GET /api/health`.

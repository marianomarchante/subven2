#!/usr/bin/env bash
# ==============================================================================
# Importa un volcado SQL de PostgreSQL en subven2-postgres (192.168.100.190)
# Uso en el servidor:
#   bash /home/mm/Subven2/scripts/import-db.sh /home/mm/Subven2/backups/subven2_migracion.sql
# ==============================================================================
set -euo pipefail

DUMP_FILE="${1:-}"
PROJECT_DIR="/home/mm/Subven2"
BACKUP_DIR="${PROJECT_DIR}/backups"

if [ -z "$DUMP_FILE" ] || [ ! -f "$DUMP_FILE" ]; then
  echo "[ERROR] Debes indicar la ruta a un archivo .sql valido."
  echo "Uso: bash $0 /ruta/al/volcado.sql"
  exit 1
fi

cd "$PROJECT_DIR"
if [ ! -f ".env" ]; then
  echo "[ERROR] Falta ${PROJECT_DIR}/.env"
  exit 1
fi

# Cargar variables de entorno
set -a
# shellcheck disable=SC1091
source .env
set +a

PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-subven2_db}"

mkdir -p "$BACKUP_DIR"
PRE_BACKUP="${BACKUP_DIR}/pre-import-$(date +%F_%H%M%S).sql"

echo "[1/5] Guardando copia de seguridad previa en ${PRE_BACKUP}..."
docker exec subven2-postgres pg_dump -U "$PG_USER" -d "$PG_DB" > "$PRE_BACKUP"

echo "[2/5] Deteniendo temporalmente subven2-app para restaurar sin bloqueos..."
docker compose stop app

echo "[3/5] Limpiando esquema public y restaurando ${DUMP_FILE}..."
docker exec -i subven2-postgres psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" <<'SQL'
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
GRANT ALL ON SCHEMA public TO PUBLIC;
SQL

# Normalizar posibles cambios de propietario si el dump venia de otro usuario
sed -E '/^\\connect /d; /^CREATE DATABASE /d; /^DROP DATABASE /d' "$DUMP_FILE" \
  | docker exec -i subven2-postgres psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB"

echo "[4/5] Arrancando subven2-app (sincronizara esquema Prisma si hace falta)..."
docker compose start app

echo "[5/5] Verificando conteo de registros importados:"
docker exec subven2-postgres psql -U "$PG_USER" -d "$PG_DB" -c "
SELECT 'grants' AS tabla, count(*) AS registros FROM grants
UNION ALL SELECT 'projects', count(*) FROM projects
UNION ALL SELECT 'project_grants', count(*) FROM project_grants
UNION ALL SELECT 'notes', count(*) FROM notes;
"

echo ""
echo "[OK] Migracion de base de datos completada correctamente."

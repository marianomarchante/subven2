#!/usr/bin/env bash
# ==============================================================================
# Crea una copia de seguridad SQL de PostgreSQL en /home/mm/Subven2/backups/
# Uso en el servidor:
#   bash /home/mm/Subven2/scripts/backup-db.sh
# ==============================================================================
set -euo pipefail

PROJECT_DIR="/home/mm/Subven2"
BACKUP_DIR="${PROJECT_DIR}/backups"

cd "$PROJECT_DIR"
set -a
# shellcheck disable=SC1091
source .env
set +a

PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-subven2_db}"

mkdir -p "$BACKUP_DIR"
OUT_FILE="${BACKUP_DIR}/subven2-$(date +%F_%H%M%S).sql"

docker exec subven2-postgres pg_dump -U "$PG_USER" -d "$PG_DB" --no-owner --no-privileges > "$OUT_FILE"
echo "[OK] Copia creada en: ${OUT_FILE} ($(du -h "$OUT_FILE" | cut -f1))"

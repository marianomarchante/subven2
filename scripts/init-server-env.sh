#!/usr/bin/env bash
# ==============================================================================
# Inicializa /home/mm/Subven2/.env en el servidor 192.168.100.190 (permisos 600)
# Uso en el servidor (como usuario mm):
#   bash /home/mm/Subven2/scripts/init-server-env.sh
# ==============================================================================
set -euo pipefail

ENV_FILE="/home/mm/Subven2/.env"

if [ -f "$ENV_FILE" ]; then
  echo "[INFO] Ya existe ${ENV_FILE}. No se sobrescribe."
  echo "       Editalo manualmente con: nano ${ENV_FILE}"
  exit 0
fi

PG_PASS="$(openssl rand -hex 24)"

cat <<EOF > "$ENV_FILE"
APP_HTTP_PORT=3003
PUBLIC_URL=https://subven2.marxante.uk

POSTGRES_USER=postgres
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_DB=subven2_db
POSTGRES_LOCAL_PORT=5435

AUTO_SEED=false
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
ORGANIZATION_NAME="Ayuntamiento de Villarta de San Juan"
ORGANIZATION_CIF="P1309700A"
EOF

chmod 600 "$ENV_FILE"
echo "[OK] ${ENV_FILE} creado con permisos 600 y POSTGRES_PASSWORD aleatorio."

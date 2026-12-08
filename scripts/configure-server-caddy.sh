#!/usr/bin/env bash
# ==============================================================================
# Configura Caddy HTTPS (con Basic Auth) + Cloudflare DDNS en 192.168.100.190
# para subven2.marxante.uk sin modificar ni interrumpir elcrisol ni aterrizamos.
#
# Uso en el servidor como usuario mm:
#   bash /home/mm/Subven2/scripts/configure-server-caddy.sh [DOMINIO] [PUERTO] [USUARIO] [CONTRASENA]
#
# Si no se pasa CONTRASENA, se pedira interactivamente (o se generara aleatoria
# si se pasa --generate-password). Para actualizar la contrasena de un bloque
# existente, pasa --update-auth al final o edita /home/mm/Caddy/Caddyfile.
# ==============================================================================
set -euo pipefail

DOMAIN="${1:-subven2.marxante.uk}"
APP_PORT="${2:-3003}"
AUTH_USER="${3:-mm}"
AUTH_PASS="${4:-}"
UPDATE_AUTH="${5:-}"

CADDY_DIR="/home/mm/Caddy"
CADDYFILE="${CADDY_DIR}/Caddyfile"
COMPOSE_FILE="${CADDY_DIR}/docker-compose.yml"

if [ ! -f "$CADDYFILE" ] || [ ! -f "$COMPOSE_FILE" ]; then
  echo "[ERROR] No se encontro ${CADDYFILE} o ${COMPOSE_FILE}."
  exit 1
fi

BLOCK_EXISTS="false"
if grep -qE "^[[:space:]]*${DOMAIN}[[:space:]]*\{" "$CADDYFILE"; then
  BLOCK_EXISTS="true"
fi

if [ "$BLOCK_EXISTS" = "false" ] || [ "$UPDATE_AUTH" = "--update-auth" ]; then
  GENERATED="false"
  if [ "$AUTH_PASS" = "--generate-password" ]; then
    AUTH_PASS="$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 16)"
    GENERATED="true"
  elif [ -z "$AUTH_PASS" ]; then
    read -r -s -p "Contrasena Basic Auth para '${AUTH_USER}' en ${DOMAIN} (Enter para generar aleatoria): " AUTH_PASS
    echo ""
    if [ -z "$AUTH_PASS" ]; then
      AUTH_PASS="$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 16)"
      GENERATED="true"
    fi
  fi

  echo "[1/3] Generando hash bcrypt con Caddy..."
  AUTH_HASH="$(docker exec caddy-proxy caddy hash-password --plaintext "$AUTH_PASS")"

  cp "$CADDYFILE" "${CADDYFILE}.bak.$(date +%F_%H%M%S)"

  if [ "$BLOCK_EXISTS" = "true" ]; then
    # Reemplazar el bloque existente del dominio de forma segura con awk
    TMP_FILE="$(mktemp)"
    awk -v dom="$DOMAIN" '
      $0 ~ "^[[:space:]]*" dom "[[:space:]]*\\{" { in_block=1; depth=0 }
      in_block {
        for (i=1; i<=length($0); i++) {
          c = substr($0, i, 1)
          if (c == "{") depth++
          else if (c == "}") depth--
        }
        if (depth <= 0) { in_block=0 }
        next
      }
      { print }
    ' "$CADDYFILE" > "$TMP_FILE"
    mv "$TMP_FILE" "$CADDYFILE"
    echo "  -> Bloque anterior de ${DOMAIN} reemplazado en ${CADDYFILE}."
  fi

  cat <<EOF >> "$CADDYFILE"

${DOMAIN} {
    encode zstd gzip
    basic_auth {
        ${AUTH_USER} ${AUTH_HASH}
    }
    reverse_proxy host.docker.internal:${APP_PORT}
}
EOF
  echo "  -> Bloque ${DOMAIN} (con basic_auth para '${AUTH_USER}') guardado en ${CADDYFILE}."
  if [ "$GENERATED" = "true" ]; then
    echo "  -> [GUARDAR] Contrasena generada para '${AUTH_USER}': ${AUTH_PASS}"
  fi
else
  echo "[1/3] El bloque ${DOMAIN} ya existe en ${CADDYFILE}. Sin cambios (usa --update-auth para cambiar la contrasena)."
fi

echo "[2/3] Comprobando ${DOMAIN} en DOMAINS de ${COMPOSE_FILE}..."
if grep -q "${DOMAIN}" "$COMPOSE_FILE"; then
  echo "  -> ${DOMAIN} ya esta incluido en ${COMPOSE_FILE}. Sin cambios."
else
  cp "$COMPOSE_FILE" "${COMPOSE_FILE}.bak.$(date +%F_%H%M%S)"
  sed -i -E "s|(DOMAINS=[^[:space:]\"']+)|\1,${DOMAIN}|" "$COMPOSE_FILE"
  echo "  -> ${DOMAIN} anadido a DOMAINS en ${COMPOSE_FILE}."
fi

echo "[3/3] Aplicando cambios en cloudflare-ddns y recargando caddy-proxy sin cortes..."
cd "$CADDY_DIR"
docker compose up -d ddns
docker compose exec -T caddy caddy validate --config /etc/caddy/Caddyfile
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile

echo ""
echo "[OK] Caddy y Cloudflare DDNS configurados para https://${DOMAIN} -> host.docker.internal:${APP_PORT}"

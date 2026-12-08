@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

title SUBVEN2 (SIGESUB) - Despliegue en Servidor (192.168.100.190)

echo ============================================================================
echo   SUBVEN2 (SIGESUB) - Despliegue Automatico en Servidor (Docker + Caddy)
echo ============================================================================
echo.

:: 1. Configuracion por defecto del servidor (puerto 3003 tras El Crisol 3001 y Aterrizamos 3002)
set "SERVER_USER=mm"
set "SERVER_IP=192.168.100.190"
set "REMOTE_DIR=/home/mm/Subven2"
set "APP_HTTP_PORT=3003"
set "PUBLIC_URL=https://subven2.marxante.uk"

if exist ".env.deploy" (
    for /f "usebackq tokens=1,* delims==" %%a in (".env.deploy") do (
        if /i "%%a"=="SERVER_USER" set "SERVER_USER=%%b"
        if /i "%%a"=="SERVER_IP" set "SERVER_IP=%%b"
        if /i "%%a"=="REMOTE_DIR" set "REMOTE_DIR=%%b"
        if /i "%%a"=="APP_HTTP_PORT" set "APP_HTTP_PORT=%%b"
        if /i "%%a"=="PUBLIC_URL" set "PUBLIC_URL=%%b"
    )
)

echo [INFO] Destino    : %SERVER_USER%@%SERVER_IP%:%REMOTE_DIR%
echo [INFO] Puerto LAN : %APP_HTTP_PORT%
echo [INFO] URL Publica: %PUBLIC_URL%
echo.

:: 2. Verificar herramientas necesarias (tar, ssh, scp)
for %%t in (tar ssh scp) do (
    where %%t >nul 2>&1
    if errorlevel 1 (
        echo [ERROR] No se encontro '%%t' en el PATH de Windows.
        pause
        exit /b 1
    )
)

:: 3. Copia de seguridad y actualizacion en GitHub (origin main)
if exist ".git" (
    echo [1/5] Sincronizando copia de seguridad en GitHub...
    where node >nul 2>&1
    if not errorlevel 1 (
        if exist "scripts\backup-github.cjs" (
            node scripts\backup-github.cjs
            if errorlevel 1 (
                echo [AVISO] No se pudo sincronizar con GitHub ahora. Continuando despliegue...
            )
            goto :AFTER_GITHUB
        )
    )
    where git >nul 2>&1
    if not errorlevel 1 (
        git add -A
        git diff --cached --quiet
        if errorlevel 1 (
            git commit -m "deploy: actualizacion automatica Subven2"
        )
        git push -u origin main
        if errorlevel 1 (
            echo [AVISO] No se pudo subir a GitHub ahora. Continuando despliegue...
        )
    ) else (
        echo [AVISO] No se encontro 'git' en el PATH. Omitiendo sincronizacion con GitHub.
    )
) else (
    echo [1/5] Sin repositorio Git local; omitiendo respaldo en GitHub.
)
:AFTER_GITHUB

:: 4. Empaquetar proyecto en %TEMP%\subven2-deploy.tar.gz
echo.
echo [2/5] Empaquetando codigo en subven2-deploy.tar.gz...
set "ARCHIVE_PATH=%TEMP%\subven2-deploy.tar.gz"
if exist "%ARCHIVE_PATH%" del /f /q "%ARCHIVE_PATH%"

tar -czf "%ARCHIVE_PATH%" ^
    --exclude="node_modules" ^
    --exclude=".next" ^
    --exclude=".git" ^
    --exclude=".env" ^
    --exclude=".env.local" ^
    --exclude=".env.deploy" ^
    --exclude="deploy.tar.gz" ^
    --exclude="ServidorLocal" ^
    --exclude="subven2-main" ^
    --exclude="backups" ^
    --exclude="uploads" ^
    --exclude="*.sql" ^
    --exclude="*.bat" ^
    .

if errorlevel 1 (
    echo [ERROR] Fallo al crear el archivo tar.gz.
    pause
    exit /b 1
)
echo [OK] Paquete generado correctamente en %ARCHIVE_PATH%.

:: 5. Verificar conexion SSH y preparar carpeta remota
echo.
echo [3/5] Conectando con %SERVER_USER%@%SERVER_IP%...
ssh -o BatchMode=yes -o ConnectTimeout=8 %SERVER_USER%@%SERVER_IP% "mkdir -p %REMOTE_DIR%"
if errorlevel 1 (
    echo [AVISO] Acceso sin contrasena no activo; conectando con SSH interactivo...
    ssh %SERVER_USER%@%SERVER_IP% "mkdir -p %REMOTE_DIR%"
    if errorlevel 1 (
        echo [ERROR] No se pudo conectar por SSH a %SERVER_USER%@%SERVER_IP%.
        del /f /q "%ARCHIVE_PATH%" >nul 2>&1
        pause
        exit /b 1
    )
)

:: 6. Subir paquete al servidor
echo.
echo [4/5] Subiendo paquete al servidor...
scp "%ARCHIVE_PATH%" %SERVER_USER%@%SERVER_IP%:%REMOTE_DIR%/deploy.tar.gz
if errorlevel 1 (
    echo [ERROR] Fallo al subir deploy.tar.gz por SCP.
    del /f /q "%ARCHIVE_PATH%" >nul 2>&1
    pause
    exit /b 1
)
del /f /q "%ARCHIVE_PATH%" >nul 2>&1

:: 7. Desempaquetar, normalizar scripts y reconstruir/levantar contenedores Docker
echo.
echo [5/5] Desplegando contenedores Docker en %SERVER_IP%...
ssh %SERVER_USER%@%SERVER_IP% "set -e; cd %REMOTE_DIR%; rm -rf src; tar -xzf deploy.tar.gz; rm -f deploy.tar.gz; sed -i 's/\r$//' docker-entrypoint.sh scripts/*.sh && chmod +x docker-entrypoint.sh scripts/*.sh; if [ ! -f .env ]; then bash scripts/init-server-env.sh; fi; docker compose build && docker compose up -d && docker compose ps"
if errorlevel 1 (
    echo.
    echo [ERROR] El despliegue remoto devolvio un error. Revisa los mensajes anteriores.
    pause
    exit /b 1
)

echo.
echo ============================================================================
echo   DESPLIEGUE COMPLETADO CORRECTAMENTE
echo   URL Publica : %PUBLIC_URL%
echo   Acceso LAN  : http://%SERVER_IP%:%APP_HTTP_PORT%
echo   Salud API   : http://%SERVER_IP%:%APP_HTTP_PORT%/api/health
echo   Logs en vivo: ssh %SERVER_USER%@%SERVER_IP% "cd %REMOTE_DIR% && docker compose logs -f app"
echo ============================================================================
echo.
pause
endlocal

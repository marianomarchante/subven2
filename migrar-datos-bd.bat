@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

title SUBVEN2 - Migracion de Base de Datos PostgreSQL

set "OLD_USER=mm"
set "OLD_IP=192.168.1.201"
set "OLD_CONTAINER=subven2-db-1"
set "OLD_PG_USER=postgres"
set "OLD_PG_DB=subven2_db"

set "NEW_USER=mm"
set "NEW_IP=192.168.100.190"
set "NEW_REMOTE_DIR=/home/mm/Subven2"

if not exist "backups" mkdir "backups"
set "DUMP_LOCAL=backups\subven2_migracion.sql"

echo ============================================================================
echo   SUBVEN2 - Migracion de Datos PostgreSQL
echo   Origen : %OLD_USER%@%OLD_IP% (contenedor %OLD_CONTAINER%)
echo   Destino: %NEW_USER%@%NEW_IP% (%NEW_REMOTE_DIR%)
echo ============================================================================
echo.
echo Seleccione una opcion:
echo.
echo   [1] Exportar BD desde el servidor ANTIGUO (%OLD_IP%) a %DUMP_LOCAL%
echo   [2] Importar %DUMP_LOCAL% en el servidor NUEVO (%NEW_IP%)
echo   [3] Exportar del antiguo e importar en el nuevo (ambos pasos)
echo   [4] Hacer copia de seguridad de la BD actual del servidor NUEVO
echo   [5] Salir
echo.
set /p OPCION="Introduzca opcion (1-5): "

if "%OPCION%"=="1" goto :EXPORT_OLD
if "%OPCION%"=="2" goto :IMPORT_NEW
if "%OPCION%"=="3" goto :BOTH
if "%OPCION%"=="4" goto :BACKUP_NEW
goto :EOF

:BOTH
call :DO_EXPORT_OLD
if errorlevel 1 (
    pause
    goto :EOF
)
call :DO_IMPORT_NEW
pause
goto :EOF

:EXPORT_OLD
call :DO_EXPORT_OLD
pause
goto :EOF

:IMPORT_NEW
call :DO_IMPORT_NEW
pause
goto :EOF

:BACKUP_NEW
echo.
echo [INFO] Creando copia de seguridad en %NEW_IP%...
ssh %NEW_USER%@%NEW_IP% "bash %NEW_REMOTE_DIR%/scripts/backup-db.sh"
pause
goto :EOF

:DO_EXPORT_OLD
echo.
echo [1/1] Exportando PostgreSQL desde %OLD_USER%@%OLD_IP% (%OLD_CONTAINER%)...
ssh %OLD_USER%@%OLD_IP% "docker exec %OLD_CONTAINER% pg_dump -U %OLD_PG_USER% -d %OLD_PG_DB% --no-owner --no-privileges" > "%DUMP_LOCAL%"
if errorlevel 1 (
    echo [ERROR] No se pudo exportar la base de datos desde %OLD_IP%.
    echo         Comprueba que estas conectado a la red del servidor antiguo y que %OLD_CONTAINER% esta en marcha.
    exit /b 1
)
for %%A in ("%DUMP_LOCAL%") do set "DUMP_SIZE=%%~zA"
if "%DUMP_SIZE%"=="0" (
    echo [ERROR] El archivo exportado esta vacio. Revisa la conexion SSH o el nombre del contenedor.
    exit /b 1
)
echo [OK] Volcado guardado en %DUMP_LOCAL% (%DUMP_SIZE% bytes).
exit /b 0

:DO_IMPORT_NEW
if not exist "%DUMP_LOCAL%" (
    echo [ERROR] No existe %DUMP_LOCAL%.
    echo         Ejecuta primero la opcion [1] desde la red del servidor antiguo o copia ahi tu .sql.
    exit /b 1
)
echo.
echo [1/2] Subiendo %DUMP_LOCAL% a %NEW_USER%@%NEW_IP%:%NEW_REMOTE_DIR%/backups/...
ssh %NEW_USER%@%NEW_IP% "mkdir -p %NEW_REMOTE_DIR%/backups"
scp "%DUMP_LOCAL%" %NEW_USER%@%NEW_IP%:%NEW_REMOTE_DIR%/backups/subven2_migracion.sql
if errorlevel 1 (
    echo [ERROR] Fallo al subir el archivo .sql al servidor nuevo.
    exit /b 1
)
echo.
echo [2/2] Importando datos en subven2-postgres...
ssh %NEW_USER%@%NEW_IP% "bash %NEW_REMOTE_DIR%/scripts/import-db.sh %NEW_REMOTE_DIR%/backups/subven2_migracion.sql"
if errorlevel 1 (
    echo [ERROR] Fallo durante la importacion en el servidor nuevo.
    exit /b 1
)
echo [OK] Datos importados correctamente en %NEW_IP%.
exit /b 0

const path = require("path");
const { spawnSync } = require("child_process");

const rootDir = path.resolve(__dirname, "..").replace(/\\/g, "/");

function runGit(args) {
  return spawnSync("git", ["-c", `safe.directory=${rootDir}`, ...args], {
    cwd: rootDir,
    encoding: "utf8",
  });
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function main() {
  const check = runGit(["rev-parse", "--is-inside-work-tree"]);
  if (check.status !== 0) {
    console.log("[GIT] Carpeta no inicializada como repositorio Git. Omitiendo backup.");
    process.exitCode = 1;
    return;
  }

  const remoteCheck = runGit(["remote", "get-url", "origin"]);
  if (remoteCheck.status !== 0) {
    console.log("[GIT] No hay remoto 'origin' configurado. Omitiendo backup.");
    process.exitCode = 1;
    return;
  }

  const status = runGit(["status", "--porcelain"]);
  if (status.status !== 0) {
    console.log("[GIT] No se pudo consultar el estado de Git:", (status.stderr || "").trim());
    process.exitCode = 1;
    return;
  }

  const changedLines = (status.stdout || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (changedLines.length > 0) {
    console.log(`[GIT] Detectados ${changedLines.length} fichero(s) modificado(s). Preparando respaldo...`);
    const addRes = runGit(["add", "-A"]);
    if (addRes.status !== 0) {
      console.log("[GIT] Error al preparar archivos:", (addRes.stderr || "").trim());
      process.exitCode = 1;
      return;
    }

    const now = new Date();
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}`;

    const commitRes = runGit(["commit", "-m", `deploy: actualizacion automatica (${stamp})`]);
    if (commitRes.status !== 0 && !String(commitRes.stdout).includes("nothing to commit")) {
      console.log("[GIT] Error al crear commit:", (commitRes.stderr || commitRes.stdout || "").trim());
      process.exitCode = 1;
      return;
    }
  } else {
    console.log("[GIT] No hay cambios locales nuevos sin confirmar.");
  }

  // Verificar si hay commits pendientes respecto a origin/main
  const ahead = runGit(["rev-list", "--count", "origin/main..HEAD"]);
  const aheadCount = ahead.status === 0 ? Number((ahead.stdout || "0").trim()) || 0 : 1;

  if (aheadCount > 0 || changedLines.length > 0) {
    console.log(`[GIT] Subiendo cambios a GitHub (${(remoteCheck.stdout || "").trim()} -> main)...`);
    const pushRes = runGit(["push", "-u", "origin", "main"]);
    if (pushRes.status === 0) {
      console.log("[GIT] Copia de seguridad en GitHub completada correctamente.");
    } else {
      console.log(
        "[GIT] Aviso: no se pudo subir a GitHub ahora (el despliegue continuara igualmente):",
        (pushRes.stderr || pushRes.stdout || "").trim()
      );
      process.exitCode = 1;
    }
  } else {
    console.log("[GIT] Repositorio ya sincronizado con GitHub (origin/main).");
  }
}

main();

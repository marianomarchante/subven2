"use client";

import * as React from "react";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  Lock,
  LogIn,
  ShieldCheck,
  User,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface LoginClientProps {
  needsSetup: boolean;
  organizationName: string;
}

export function LoginClient({
  needsSetup,
  organizationName,
}: LoginClientProps) {
  const [username, setUsername] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [emblemFailed, setEmblemFailed] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsSetup) {
      if (!fullName.trim() || !username.trim() || !password) {
        setError("Complete todos los campos para crear la cuenta inicial.");
        return;
      }
      if (password.length < 6) {
        setError("La contraseña debe tener al menos 6 caracteres.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Las contraseñas no coinciden.");
        return;
      }
    } else if (!username.trim() || !password) {
      setError("Introduzca su usuario y contraseña.");
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = needsSetup ? "/api/auth/setup" : "/api/auth/login";
      const payload = needsSetup
        ? {
            username: username.trim(),
            fullName: fullName.trim(),
            password,
          }
        : {
            username: username.trim(),
            password,
          };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "No se pudo autenticar. Revise los datos.");
        return;
      }

      // Redirección completa para cargar el Server Component con la nueva cookie
      window.location.href = "/";
    } catch {
      setError("Error de conexión con el servidor. Inténtelo de nuevo.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      data-theme="nordic-breeze"
      className="flex min-h-screen w-full items-center justify-center bg-gradient-to-br from-[#eef5fc] via-[#f6f4fb] to-[#f1f7fe] p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#cfe0f5] bg-white shadow-xl overflow-hidden">
        {/* Cabecera Institucional */}
        <div className="pastel-header border-b px-6 py-5 text-center space-y-2.5">
          {emblemFailed ? (
            <div className="pastel-accent-bg mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-sm">
              <Landmark className="h-7 w-7" />
            </div>
          ) : (
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-white bg-white p-1.5 shadow-sm overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/api/emblem"
                alt={`Escudo ${organizationName}`}
                className="h-full w-full object-contain"
                onError={() => setEmblemFailed(true)}
              />
            </div>
          )}
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-900">
              SIGESUB · {organizationName}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Sistema de Gestión y Trazabilidad de Subvenciones Públicas
            </p>
          </div>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {needsSetup ? (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-indigo-900">
                <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0" />
                <span>Configuración Inicial de Acceso</span>
              </div>
              <p className="text-[11px] leading-relaxed text-indigo-900/90">
                Aún no hay usuarios registrados. Cree la primera cuenta con perfil de{" "}
                <strong>Edición de Contenidos</strong> para acceder y gestionar el resto
                de usuarios de edición o solo consulta.
              </p>
            </div>
          ) : (
            <div className="text-center space-y-0.5">
              <h2 className="text-sm font-bold text-slate-800">Iniciar Sesión</h2>
              <p className="text-xs text-slate-500">
                Identifíquese con sus credenciales asignadas
              </p>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {needsSetup && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                Nombre Completo *
              </label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej: Intervención / Secretaría General"
                autoComplete="name"
                required
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
              Usuario *
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ej: admin o intervencion"
                autoComplete="username"
                className="pl-9"
                autoFocus={!needsSetup}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
              Contraseña *
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsSetup ? "Mínimo 6 caracteres" : "••••••••"}
                autoComplete={needsSetup ? "new-password" : "current-password"}
                className="pl-9 pr-9"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                title={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                tabIndex={-1}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {needsSetup && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                Confirmar Contraseña *
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita la contraseña"
                  autoComplete="new-password"
                  className="pl-9"
                  required
                />
              </div>
            </div>
          )}

          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-10 text-sm font-semibold"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {needsSetup ? "Creando cuenta..." : "Accediendo..."}
              </>
            ) : needsSetup ? (
              <>
                <UserPlus className="h-4 w-4" />
                Crear Usuario Editor y Acceder
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" />
                Entrar en SIGESUB
              </>
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}

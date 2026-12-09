import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth";
import { LoginClient } from "@/components/auth/LoginClient";
import { DEFAULT_ORGANIZATION_NAME } from "@/lib/org-config";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const { user, dbAvailable, hasUsers } = await getAuthContext();

  // Si la BD no está conectada (modo demo local) o ya hay sesión activa, ir al dashboard
  if (!dbAvailable || user) {
    redirect("/");
  }

  return (
    <LoginClient
      needsSetup={!hasUsers}
      organizationName={DEFAULT_ORGANIZATION_NAME}
    />
  );
}

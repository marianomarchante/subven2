import { redirect } from "next/navigation";
import { getDashboardData } from "@/actions/subvenciones";
import { FALLBACK_DEMO_USER, getAuthContext } from "@/lib/auth";
import { DashboardClient } from "@/components/dashboard/DashboardClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { user, dbAvailable } = await getAuthContext();

  if (dbAvailable && !user) {
    redirect("/login");
  }

  const initialData = await getDashboardData();
  const currentUser = user ?? FALLBACK_DEMO_USER;

  return <DashboardClient initialData={initialData} currentUser={currentUser} />;
}

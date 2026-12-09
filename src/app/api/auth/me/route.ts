import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, dbAvailable, hasUsers } = await getAuthContext();
  if (!dbAvailable) {
    return NextResponse.json(
      { user: null, dbAvailable: false, hasUsers: false },
      { status: 503 }
    );
  }
  if (!user) {
    return NextResponse.json(
      { user: null, dbAvailable: true, hasUsers },
      { status: 401 }
    );
  }
  return NextResponse.json({ user, dbAvailable: true, hasUsers }, { status: 200 });
}

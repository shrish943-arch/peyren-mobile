import type { UserRole } from "@/data/types";
import * as db from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { withTimeout } from "@/lib/async";

export type AppHref =
  | "/owner"
  | "/owner/plans"
  | "/owner/onboarding"
  | "/tenant"
  | "/tenant/search"
  | "/tenant/awaiting"
  | "/verify-phone";

async function profilePhoneVerified(userId: string) {
  const { data: profile, error } = await withTimeout(
    supabase.from("user_profiles").select("phone, phone_verified").eq("id", userId).maybeSingle(),
    10000,
    "Phone verification check",
  );
  if (error) throw error;
  return Boolean(
    (profile as { phone_verified?: boolean } | null)?.phone_verified &&
      (profile as { phone?: string | null } | null)?.phone,
  );
}

/** After verified phone — owners without access-granting sub go to plans (web → /pricing). */
export async function resolveAfterPhoneVerifyHref(role: UserRole, userId: string): Promise<AppHref> {
  if (!(await profilePhoneVerified(userId))) return "/verify-phone";
  if (role === "owner") {
    const sub = await db.currentSubscription(userId).catch(() => null);
    const status = String(sub?.status ?? "").toLowerCase();
    const hasAccess = ["active", "authenticated"].includes(status);
    if (!hasAccess) return "/owner/plans";
    const buildings = await db.listOwnerBuildings(userId).catch(() => []);
    if (buildings.length === 0) return "/owner/onboarding";
    return "/owner";
  }
  return resolvePostAuthHref("tenant", userId);
}

/**
 * Mirrors web `redirectByRole` for mobile.
 * Unverified phone → `/verify-phone`. Verification is confirmed only from Supabase;
 * there is no local skip or bypass.
 */
export async function resolvePostAuthHref(role: UserRole, userId: string): Promise<AppHref> {
  if (!(await profilePhoneVerified(userId))) return "/verify-phone";

  if (role === "owner") {
    const buildings = await withTimeout(db.listOwnerBuildings(userId), 10000, "Building lookup");
    if (buildings.length === 0) return "/owner/onboarding";
    return "/owner";
  }

  const [tenant, pending] = await withTimeout(
    Promise.all([db.getActiveTenantForAuth(userId), db.pendingJoinForAuth(userId)]),
    10000,
    "Tenant lookup",
  );
  if (tenant?.flat_id) return "/tenant";
  if (pending) return "/tenant/awaiting";
  return "/tenant/search";
}

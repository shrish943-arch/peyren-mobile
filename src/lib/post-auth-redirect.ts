import AsyncStorage from "@react-native-async-storage/async-storage";
import type { UserRole } from "@/data/types";
import * as db from "@/lib/db";
import { supabase } from "@/lib/supabase";

const PHONE_SOFT_SKIP_KEY = "peyren_phone_soft_skip";

export type AppHref =
  | "/owner"
  | "/owner/plans"
  | "/owner/onboarding"
  | "/tenant"
  | "/tenant/search"
  | "/tenant/awaiting"
  | "/verify";

export async function markPhoneSoftSkipped() {
  await AsyncStorage.setItem(PHONE_SOFT_SKIP_KEY, "1");
}

export async function hasPhoneSoftSkip() {
  return (await AsyncStorage.getItem(PHONE_SOFT_SKIP_KEY)) === "1";
}

async function profilePhoneVerified(userId: string) {
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("phone, phone_verified")
    .eq("id", userId)
    .maybeSingle();
  return Boolean(
    (profile as { phone_verified?: boolean } | null)?.phone_verified &&
      (profile as { phone?: string | null } | null)?.phone,
  );
}

/** After soft phone skip — owners without access-granting sub go to plans (web → /pricing). */
export async function resolveAfterPhoneVerifyHref(role: UserRole, userId: string): Promise<AppHref> {
  await markPhoneSoftSkipped();
  if (role === "owner") {
    const sub = await db.currentSubscription(userId).catch(() => null);
    const status = String(sub?.status ?? "").toLowerCase();
    const hasAccess = ["active", "authenticated"].includes(status);
    if (!hasAccess) return "/owner/plans";
    const buildings = await db.listOwnerBuildings(userId).catch(() => []);
    if (buildings.length === 0) return "/owner/onboarding";
    return "/owner";
  }
  return resolvePostAuthHref("tenant", userId, { skipPhoneCheck: true });
}

/**
 * Mirrors web `redirectByRole` for mobile.
 * Unverified phone → `/verify` once (MSG91 stays on web); soft-skip is remembered.
 */
export async function resolvePostAuthHref(
  role: UserRole,
  userId: string,
  opts?: { skipPhoneCheck?: boolean },
): Promise<AppHref> {
  if (!opts?.skipPhoneCheck) {
    const phoneVerified = await profilePhoneVerified(userId);
    const softSkipped = await hasPhoneSoftSkip();
    if (!phoneVerified && !softSkipped) return "/verify";
  }

  if (role === "owner") {
    const buildings = await db.listOwnerBuildings(userId).catch(() => []);
    if (buildings.length === 0) return "/owner/onboarding";
    return "/owner";
  }

  const tenant = await db.getActiveTenantForAuth(userId);
  if (tenant?.flat_id) return "/tenant";

  const pending = await db.pendingJoinForAuth(userId);
  if (pending) return "/tenant/awaiting";
  return "/tenant/search";
}

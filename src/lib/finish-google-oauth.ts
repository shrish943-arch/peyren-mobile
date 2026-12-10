import type { User } from "@supabase/supabase-js";
import type { UserRole } from "@/data/types";
import { readOAuthPending } from "@/lib/google-auth";
import { supabase } from "@/lib/supabase";

export type OAuthFinishResult =
  | { ok: true; role: UserRole }
  | { ok: false; error: "auth_failed" | "no_google_account" | "profile_error" };

/**
 * After a Google session exists, mirror the web /auth/callback profile rules:
 * - Sign-in: existing user_profiles only
 * - Sign-up: insert profile with pending Owner/Tenant role
 */
export async function finishGoogleOAuthProfile(user: User): Promise<OAuthFinishResult> {
  const { intent, role: pendingRole } = await readOAuthPending();
  const isSignUpFlow = intent === "signup" || Boolean(pendingRole);

  const { data: existingProfile } = await supabase
    .from("user_profiles")
    .select("id, role")
    .eq("id", user.id)
    .maybeSingle();

  const profileMissing = !existingProfile;

  if (!isSignUpFlow) {
    if (profileMissing) {
      await supabase.auth.signOut();
      return { ok: false, error: "no_google_account" };
    }
    return { ok: true, role: (existingProfile as { role: UserRole }).role };
  }

  if (existingProfile && !profileMissing) {
    return { ok: true, role: (existingProfile as { role: UserRole }).role };
  }

  if (pendingRole !== "owner" && pendingRole !== "tenant") {
    await supabase.auth.signOut();
    return { ok: false, error: "profile_error" };
  }

  const full_name =
    (user.user_metadata?.full_name as string | undefined) ??
    (user.user_metadata?.name as string | undefined) ??
    user.email?.split("@")[0] ??
    "";

  const { error: insertError } = await supabase.from("user_profiles").insert({
    id: user.id,
    email: user.email,
    full_name,
    role: pendingRole,
    phone: null,
    phone_verified: false,
  });

  if (insertError) {
    const { data: raceProfile } = await supabase
      .from("user_profiles")
      .select("id, role")
      .eq("id", user.id)
      .maybeSingle();

    if (!raceProfile) {
      await supabase.auth.signOut();
      return { ok: false, error: "profile_error" };
    }
    return { ok: true, role: (raceProfile as { role: UserRole }).role };
  }

  return { ok: true, role: pendingRole };
}

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";
import * as QueryParams from "expo-auth-session/build/QueryParams";
import { makeRedirectUri } from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import type { UserRole } from "@/data/types";
import { supabase } from "@/lib/supabase";

WebBrowser.maybeCompleteAuthSession();

const INTENT_KEY = "pendingOAuthIntent";
const ROLE_KEY = "pendingOAuthRole";

export type OAuthIntent = "signin" | "signup";

export function getOAuthRedirectTo() {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `${window.location.origin}/auth/callback`;
  }
  return makeRedirectUri({ scheme: "peyren", path: "auth/callback" });
}

export async function setOAuthPending(intent: OAuthIntent, role?: UserRole) {
  if (intent === "signin") {
    await AsyncStorage.multiRemove([ROLE_KEY]);
    await AsyncStorage.setItem(INTENT_KEY, "signin");
    return;
  }
  if (!role) throw new Error("Select Owner or Tenant before continuing with Google.");
  await AsyncStorage.setItem(ROLE_KEY, role);
  await AsyncStorage.setItem(INTENT_KEY, "signup");
}

export async function clearOAuthPending() {
  await AsyncStorage.multiRemove([INTENT_KEY, ROLE_KEY]);
}

export async function readOAuthPending(): Promise<{
  intent: string | null;
  role: UserRole | null;
}> {
  const [[, intent], [, role]] = await AsyncStorage.multiGet([INTENT_KEY, ROLE_KEY]);
  await clearOAuthPending();
  const validRole = role === "owner" || role === "tenant" ? role : null;
  return { intent, role: validRole };
}

/** Exchange ?code= / tokens from the OAuth redirect URL into a Supabase session. */
export async function createSessionFromUrl(url: string) {
  const { params, errorCode } = QueryParams.getQueryParams(url);
  if (errorCode) throw new Error(errorCode);

  const { access_token, refresh_token, code } = params;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return;
  }

  if (access_token && refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) throw error;
  }
}

/**
 * Start Google OAuth.
 * Web: full-page redirect (same as the Next.js app).
 * Native: in-app browser + session exchange; caller should then finish profile routing.
 */
export async function startGoogleOAuth(intent: OAuthIntent, role?: UserRole) {
  await setOAuthPending(intent, role);
  const redirectTo = getOAuthRedirectTo();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      skipBrowserRedirect: Platform.OS !== "web",
      ...(intent === "signup" ? { queryParams: { access_type: "offline" } } : {}),
    },
  });

  if (error) {
    await clearOAuthPending();
    throw error;
  }

  if (Platform.OS === "web") {
    // Browser navigates to Google; callback route finishes the flow.
    return { kind: "redirect" as const };
  }

  if (!data.url) {
    await clearOAuthPending();
    throw new Error("Google sign-in did not return a URL.");
  }

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== "success" || !result.url) {
    await clearOAuthPending();
    throw new Error(result.type === "cancel" ? "Google sign-in was cancelled." : "Google sign-in failed.");
  }

  await createSessionFromUrl(result.url);
  return { kind: "native" as const };
}

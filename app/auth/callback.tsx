import { useEffect, useRef } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAppState } from "@/lib/app-state";
import { createSessionFromUrl } from "@/lib/google-auth";
import { finishGoogleOAuthProfile } from "@/lib/finish-google-oauth";
import { registerPushToken } from "@/lib/push-notifications";
import { resolvePostAuthHref } from "@/lib/post-auth-redirect";
import { supabase } from "@/lib/supabase";
import type { UserRole } from "@/data/types";
import * as Linking from "expo-linking";

export default function AuthCallbackScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const params = useLocalSearchParams<{ code?: string; error?: string; error_description?: string }>();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    const run = async () => {
      try {
        if (params.error) {
          router.replace({ pathname: "/auth", params: { mode: "login", error: "auth_failed" } });
          return;
        }

        const code = typeof params.code === "string" ? params.code : undefined;
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        } else {
          // Native deep link may land here with tokens in the full URL.
          const url = await Linking.getInitialURL();
          if (url && (url.includes("access_token") || url.includes("code="))) {
            await createSessionFromUrl(url);
          }
        }

        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError || !session) {
          router.replace({ pathname: "/auth", params: { mode: "login", error: "auth_failed" } });
          return;
        }

        const provider = session.user.app_metadata?.provider;
        if (provider && provider !== "email") {
          const result = await finishGoogleOAuthProfile(session.user);
          if (!result.ok) {
            router.replace({ pathname: "/auth", params: { mode: "login", error: result.error } });
            return;
          }
          const href = await resolvePostAuthHref(result.role, session.user.id);
          router.replace(href);
          // Register push token after successful OAuth login (non-blocking).
          void registerPushToken(session.user.id).catch(() => {});
          return;
        }

        const { data: profile } = await supabase
          .from("user_profiles")
          .select("id, role")
          .eq("id", session.user.id)
          .maybeSingle();

        if (!profile) {
          router.replace({ pathname: "/auth", params: { mode: "login" } });
          return;
        }

        const href = await resolvePostAuthHref((profile as { role: UserRole }).role, session.user.id);
        router.replace(href);
        // Register push token after successful email login (non-blocking).
        void registerPushToken(session.user.id).catch(() => {});
      } catch (e) {
        if (__DEV__) console.warn("[auth/callback]", e instanceof Error ? e.message : e);
        router.replace({ pathname: "/auth", params: { mode: "login", error: "auth_failed" } });
      }
    };

    void run();
  }, [params.code, params.error, router]);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background, gap: 12 }}>
      <ActivityIndicator color={colors.primary} size="large" />
      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.mutedForeground }}>
        Signing you in…
      </Text>
    </View>
  );
}

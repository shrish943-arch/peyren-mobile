import { ActivityIndicator, Text, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { useAuth } from "@/lib/auth-context";
import { useAppState } from "@/lib/app-state";
import { BtnLabel, ClayButton } from "@/components/clay/clay";
import { resolvePostAuthHref } from "@/lib/post-auth-redirect";
import type { UserRole } from "@/data/types";

export default function Entry() {
  const { user, profile, loading, signOut } = useAuth();
  const { colors, hydrated } = useAppState();
  const router = useRouter();
  const routedFor = useRef<string | null>(null);

  useEffect(() => {
    if (loading || !hydrated) return;
    if (!user || !profile) {
      routedFor.current = null;
      return;
    }
    const key = `${user.id}:${profile.role}`;
    if (routedFor.current === key) return;
    routedFor.current = key;

    let cancelled = false;
    (async () => {
      try {
        const href = await resolvePostAuthHref(profile.role as UserRole, user.id);
        if (!cancelled) router.replace(href);
      } catch (e) {
        console.warn("[entry]", e);
        if (!cancelled) router.replace(profile.role === "owner" ? "/owner" : "/tenant");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loading, hydrated, user, profile, router]);

  if (loading || !hydrated) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/welcome" />;
  }

  if (!profile) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          padding: 24,
          gap: 16,
          backgroundColor: colors.background,
        }}
      >
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 22, color: colors.foreground }}>
          Signed in, but no profile
        </Text>
        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.mutedForeground }}>
          Your Auth user exists, but there is no matching row in `user_profiles` (or RLS blocked the read). Create the
          profile on the web app, then try again.
        </Text>
        <ClayButton
          variant="primary"
          size="lg"
          onPress={async () => {
            await signOut();
            router.replace("/auth?mode=login");
          }}
        >
          <BtnLabel color={colors.primaryForeground}>Sign out</BtnLabel>
        </ClayButton>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

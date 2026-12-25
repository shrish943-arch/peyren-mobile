import { ActivityIndicator, Text, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { useAppState } from "@/lib/app-state";
import { BtnLabel, ClayButton } from "@/components/clay/clay";
import { resolvePostAuthHref } from "@/lib/post-auth-redirect";
import type { UserRole } from "@/data/types";
import { readableError, withTimeout } from "@/lib/async";

export default function Entry() {
  const { user, profile, loading, error: authError, retry, signOut } = useAuth();
  const { colors, hydrated } = useAppState();
  const router = useRouter();
  const routedFor = useRef<string | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeAttempt, setRouteAttempt] = useState(0);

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
    setRouteError(null);
    (async () => {
      try {
        const href = await withTimeout(
          resolvePostAuthHref(profile.role as UserRole, user.id),
          14000,
          "Dashboard loading",
        );
        if (!cancelled) router.replace(href);
      } catch (e) {
        if (__DEV__) console.warn("[entry]", e);
        if (!cancelled) {
          routedFor.current = null;
          setRouteError(readableError(e, "Could not open your dashboard. Please try again."));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loading, hydrated, user, profile, router, routeAttempt]);

  if (authError) {
    return <StartupError message={authError} onRetry={retry} onSignOut={signOut} />;
  }

  if (routeError) {
    return (
      <StartupError
        message={routeError}
        onRetry={() => {
          routedFor.current = null;
          setRouteError(null);
          setRouteAttempt((attempt) => attempt + 1);
        }}
        onSignOut={signOut}
      />
    );
  }

  if (loading || !hydrated) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
        <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Starting Peyren…</Text>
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
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.primary} />
      <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Opening your dashboard…</Text>
    </View>
  );
}

function StartupError({ message, onRetry, onSignOut }: { message: string; onRetry: () => void; onSignOut: () => Promise<void> }) {
  const { colors } = useAppState();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 28, gap: 16, backgroundColor: colors.background }}>
      <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 26, color: colors.foreground }}>Peyren could not start</Text>
      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, lineHeight: 22, color: colors.mutedForeground }}>{message}</Text>
      <ClayButton variant="primary" size="lg" disabled={busy} onPress={onRetry}>
        <BtnLabel color={colors.primaryForeground}>Try again</BtnLabel>
      </ClayButton>
      <ClayButton
        size="lg"
        disabled={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await onSignOut();
            router.replace("/welcome");
          } finally {
            setBusy(false);
          }
        }}
      >
        <BtnLabel>Sign out and continue</BtnLabel>
      </ClayButton>
    </View>
  );
}

import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useLinkingURL } from "expo-linking";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ArrowLeft } from "lucide-react-native";
import { BtnLabel, ClayButton, ClayCard, ClayInput, ClaySurface } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import { supabase } from "@/lib/supabase";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const RESET_PASSWORD_URL_KEY = "peyren-reset-password-url";

export default function ResetPasswordScreen() {
  const router = useRouter();
  const url = useLinkingURL();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    let processed = false;

    const processUrl = (u: string | null) => {
      if (!u || cancelled || processed) return;
      const hash = u.split("#")[1] || "";
      if (!hash) return;
      processed = true;

      const params = new URLSearchParams(hash);
      const accessToken = params.get("access_token");
      const refreshToken = params.get("refresh_token");
      const errorParam = params.get("error");
      const errorDescription = params.get("error_description");

      if (errorParam || errorDescription) {
        setError("Invalid or expired reset link.");
        setLoading(false);
        setTimedOut(true);
        if (timer) clearTimeout(timer);
        return;
      }

      if (!accessToken || !refreshToken) {
        setError("Invalid reset link: missing session tokens.");
        setLoading(false);
        setTimedOut(true);
        if (timer) clearTimeout(timer);
        return;
      }

      (async () => {
        const { error: setErr } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (setErr) {
          if (!cancelled) {
            setError("Reset link has expired or is invalid. Request a new one.");
            setLoading(false);
            setTimedOut(true);
          }
          return;
        }
        if (!cancelled) {
          setSessionReady(true);
          setLoading(false);
          setTimedOut(true);
        }
      })();
    };

    const init = async () => {
      // Check the URL from useLinkingURL (app already open).
      processUrl(url);

      // Remove the stored URL after any successful read so an old link is never reused.
      if (processed) {
        try {
          await AsyncStorage.removeItem(RESET_PASSWORD_URL_KEY);
        } catch {
          // Ignore storage errors.
        }
      }

      // Also check the URL stored by +native-intent.tsx (app was closed).
      if (!processed && !cancelled) {
        try {
          const stored = await AsyncStorage.getItem(RESET_PASSWORD_URL_KEY);
          if (stored) {
            await AsyncStorage.removeItem(RESET_PASSWORD_URL_KEY);
            processUrl(stored);
          }
        } catch {
          // Ignore storage errors; fall through to timeout.
        }
      }

      timer = setTimeout(() => {
        if (!cancelled && loading && !sessionReady && !error && !processed) {
          setError("Invalid or expired reset link.");
          setLoading(false);
          setTimedOut(true);
        }
      }, 10000);
    };

    void init();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [url]);

  const goBack = () => router.replace("/auth?mode=login");

  const submit = async () => {
    setError(null);
    setSuccess(null);
    if (!password || password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) throw updateErr;
      await supabase.auth.signOut();
      router.replace("/auth?mode=login");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update password.");
    } finally {
      setBusy(false);
    }
  };

  const showErrorState = (timedOut || error) && !sessionReady;

  if (loading && !showErrorState) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + 16, paddingHorizontal: 24 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
      >
        <Pressable onPress={goBack} style={{ marginBottom: 32, alignSelf: "flex-start" }}>
          <ClaySurface radius={16} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <ArrowLeft size={18} color={colors.foreground} />
          </ClaySurface>
        </Pressable>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 30, color: colors.foreground }}>Reset password</Text>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={{ marginTop: 12, fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Opening reset link…</Text>
      </ScrollView>
    );
  }

  if (showErrorState) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + 16, paddingHorizontal: 24 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
      >
        <Pressable onPress={goBack} style={{ marginBottom: 32, alignSelf: "flex-start" }}>
          <ClaySurface radius={16} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <ArrowLeft size={18} color={colors.foreground} />
          </ClaySurface>
        </Pressable>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 30, color: colors.foreground }}>Reset password</Text>
        <Text style={{ marginTop: 32, fontFamily: "Nunito_700Bold", fontSize: 13, color: colors.destructive, textAlign: "center" }}>
          {error ?? "Invalid or expired reset link."}
        </Text>
        <View style={{ marginTop: 24, gap: 12 }}>
          <ClayButton variant="primary" size="lg" onPress={goBack}>
            <BtnLabel color={colors.primaryForeground}>Back to sign in</BtnLabel>
          </ClayButton>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + 16, paddingHorizontal: 24 }}
      contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
    >
      <Pressable onPress={goBack} style={{ marginBottom: 32, alignSelf: "flex-start" }}>
        <ClaySurface radius={16} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <ArrowLeft size={18} color={colors.foreground} />
        </ClaySurface>
      </Pressable>

      <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 30, color: colors.foreground }}>Reset password</Text>
      <Text style={{ marginTop: 8, fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.mutedForeground }}>
        Enter your new password below.
      </Text>

      {!sessionReady ? (
        <View style={{ marginTop: 32, alignItems: "center" }}>
          <ActivityIndicator color={colors.primary} size="large" />
          <Text style={{ marginTop: 12, fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
            Verifying reset link…
          </Text>
        </View>
      ) : (
        <>
          <ClayCard style={{ marginTop: 24, gap: 16 }}>
            <ClayInput
              label="New password"
              placeholder="••••••••"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <ClayInput
              label="Confirm new password"
              placeholder="••••••••"
              secureTextEntry
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
          </ClayCard>

          {error && (
            <Text style={{ marginTop: 12, fontFamily: "Nunito_700Bold", fontSize: 13, color: colors.destructive }}>
              {error}
            </Text>
          )}
          {success && (
            <Text style={{ marginTop: 12, fontFamily: "Nunito_600SemiBold", fontSize: 13, color: colors.primary }}>
              {success}
            </Text>
          )}

          <View style={{ marginTop: 24, gap: 12 }}>
            <ClayButton variant="primary" size="lg" disabled={busy || !sessionReady} onPress={submit}>
              <BtnLabel color={colors.primaryForeground}>{busy ? "Please wait…" : "Reset password"}</BtnLabel>
            </ClayButton>
          </View>
        </>
      )}
    </ScrollView>
  );
}

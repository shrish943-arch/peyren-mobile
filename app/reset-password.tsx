import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft, Mail, Lock } from "lucide-react-native";
import { BtnLabel, ClayButton, ClayCard, ClayInput, ClaySurface } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import { supabase } from "@/lib/supabase";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    let cancelled = false;
    let subscription: { remove: () => void } | null = null;

    const init = async () => {
      try {
        // Handle deep link when app is already open.
        subscription = Linking.addEventListener("url", ({ url }) => {
          handleUrl(url);
        });

        // Handle deep link when app was closed.
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl) handleUrl(initialUrl);
      } catch (e) {
        if (!cancelled) setError("Invalid or expired reset link.");
        if (!cancelled) setLoading(false);
      }
    };

    void init();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, []);

  const handleUrl = (url: string) => {
    try {
      const hash = url.split("#")[1] || "";
      const params = new URLSearchParams(hash);
      const accessToken = params.get("access_token");
      const refreshToken = params.get("refresh_token");
      const errorParam = params.get("error");
      const errorDescription = params.get("error_description");

      if (errorParam || errorDescription) {
        setError("Invalid or expired reset link.");
        setLoading(false);
        return;
      }

      if (!accessToken || !refreshToken) {
        setError("Invalid reset link: missing session tokens.");
        setLoading(false);
        return;
      }

      (async () => {
        const { error: setErr } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (setErr) {
          setError("Reset link has expired or is invalid. Request a new one.");
          setLoading(false);
          return;
        }
        setSessionReady(true);
        setLoading(false);
      })();
    } catch {
      setError("Invalid or expired reset link.");
      setLoading(false);
    }
  };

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
      setSuccess("Password updated successfully. You can now sign in.");
      setPassword("");
      setConfirmPassword("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update password.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + 16, paddingHorizontal: 24 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
      >
        <Pressable onPress={() => router.replace("/auth?mode=login")} style={{ marginBottom: 32, alignSelf: "flex-start" }}>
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

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + 16, paddingHorizontal: 24 }}
      contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
    >
      <Pressable onPress={() => router.replace("/auth?mode=login")} style={{ marginBottom: 32, alignSelf: "flex-start" }}>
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

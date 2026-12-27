import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, Building2, User } from "lucide-react-native";
import Svg, { Path } from "react-native-svg";
import { BtnLabel, ClayButton, ClayCard, ClayInput, ClaySurface } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import { finishGoogleOAuthProfile } from "@/lib/finish-google-oauth";
import { startGoogleOAuth } from "@/lib/google-auth";
import { resolvePostAuthHref } from "@/lib/post-auth-redirect";
import { registerPushToken } from "@/lib/push-notifications";
import { supabase } from "@/lib/supabase";
import type { UserRole } from "@/data/types";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function GoogleMark() {
  return (
    <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
      <Path
        d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
        fill="#4285F4"
      />
      <Path
        d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.859-3.048.859-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z"
        fill="#34A853"
      />
      <Path
        d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
        fill="#FBBC05"
      />
      <Path
        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
        fill="#EA4335"
      />
    </Svg>
  );
}

function oauthErrorMessage(code?: string) {
  if (code === "no_google_account") {
    return "No Peyren account for this Google login. Create an account first (pick Owner or Tenant).";
  }
  if (code === "profile_error") {
    return "Could not finish Google sign-up. Try again or use email.";
  }
  if (code === "auth_failed") {
    return "Google sign-in failed. Please try again.";
  }
  return null;
}

export default function AuthScreen() {
  const { mode, error: errorParam } = useLocalSearchParams<{ mode?: string; error?: string }>();
  const router = useRouter();
  const { colors } = useAppState();
  const [role, setRole] = useState<UserRole>("tenant");
  const register = mode === "register";
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const requestPasswordReset = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg("Please enter your email first.");
      return;
    }
    if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) {
      setErrorMsg("Missing Supabase env. Restart Expo after setting .env.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: "peyren://reset-password",
      });
      if (error) throw error;
      setInfoMsg("Password reset email sent. Check your inbox.");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Failed to send reset email.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const msg = oauthErrorMessage(typeof errorParam === "string" ? errorParam : undefined);
    if (msg) setErrorMsg(msg);
  }, [errorParam]);

  const goAfterAuth = async (nextRole: UserRole, userId: string) => {
    const href = await resolvePostAuthHref(nextRole, userId);
    router.replace(href);
    // Register push token after successful login (non-blocking).
    void registerPushToken(userId).catch(() => {});
  };

  const continueWithGoogle = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) {
      setErrorMsg("Missing Supabase env. Restart Expo after setting .env.");
      return;
    }

    setGoogleBusy(true);
    try {
      const result = await startGoogleOAuth(register ? "signup" : "signin", register ? role : undefined);
      if (result.kind === "native") {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) throw new Error("Google sign-in failed");
        const finished = await finishGoogleOAuthProfile(user);
        if (!finished.ok) {
          setErrorMsg(oauthErrorMessage(finished.error) ?? "Google sign-in failed.");
          return;
        }
        await goAfterAuth(finished.role, user.id);
      }
      // Web: browser redirects to /auth/callback
    } catch (e) {
      const message = e instanceof Error ? e.message : "Google sign-in failed";
      if (__DEV__) console.warn("[auth] google", message);
      setErrorMsg(message);
    } finally {
      setGoogleBusy(false);
    }
  };

  const submit = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg("Email and password are required.");
      return;
    }
    if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) {
      setErrorMsg("Missing Supabase env. Restart Expo after setting .env.");
      return;
    }

    setBusy(true);
    try {
      if (register) {
        if (!fullName.trim()) {
          setErrorMsg("Please enter your full name.");
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { role, full_name: fullName.trim() },
          },
        });
        if (error) throw error;

        if (data.user) {
          const { error: upErr } = await supabase.from("user_profiles").upsert({
            id: data.user.id,
            email: email.trim(),
            full_name: fullName.trim(),
            role,
            phone: null,
            phone_verified: false,
          });
          if (upErr && __DEV__) console.warn("[auth] profile upsert", upErr.message);
        }

        if (!data.session) {
          setInfoMsg("Check your email to confirm, then sign in.");
          router.setParams({ mode: "login" });
          return;
        }

        await goAfterAuth(role, data.user!.id);
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      if (!data.user) throw new Error("Sign-in failed");

      // Small delay so auth lock from onAuthStateChange is released.
      await new Promise((r) => setTimeout(r, 50));

      const { data: profile, error: pErr } = await supabase
        .from("user_profiles")
        .select("id, role")
        .eq("id", data.user.id)
        .maybeSingle();
      if (pErr) throw pErr;
      if (!profile) {
        await supabase.auth.signOut();
        throw new Error("Profile not found for this account. Sign up on the web app first, or contact support.");
      }

      await goAfterAuth((profile as { role: UserRole }).role, data.user.id);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Something went wrong";
      if (__DEV__) console.warn("[auth] submit", message);
      setErrorMsg(message);
    } finally {
      setBusy(false);
    }
  };

  const anyBusy = busy || googleBusy;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingTop: insets.top + 16,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 24,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable onPress={() => router.replace("/")} style={{ marginBottom: 32, alignSelf: "flex-start" }}>
        <ClaySurface radius={16} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <ArrowLeft size={18} color={colors.foreground} />
        </ClaySurface>
      </Pressable>

      <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 30, color: colors.foreground }}>
        {register ? "Create account" : "Welcome back"}
      </Text>
      <Text style={{ marginTop: 8, fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.mutedForeground }}>
        {register ? "Sign up with the same Peyren account as the web app." : "Sign in with your production credentials."}
      </Text>

      {register ? (
        <View style={{ flexDirection: "row", gap: 12, marginTop: 28 }}>
          {(["owner", "tenant"] as UserRole[]).map((r) => {
            const Icon = r === "owner" ? Building2 : User;
            const active = role === r;
            return (
              <Pressable key={r} onPress={() => setRole(r)} style={{ flex: 1 }}>
                <ClaySurface surface={active ? "primary" : "clay"} radius={24} style={{ padding: 16, gap: 10 }}>
                  <Icon size={22} color={active ? colors.primaryForeground : colors.foreground} />
                  <Text
                    style={{
                      fontFamily: "Nunito_800ExtraBold",
                      textTransform: "capitalize",
                      color: active ? colors.primaryForeground : colors.foreground,
                    }}
                  >
                    {r}
                  </Text>
                </ClaySurface>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Pressable
        onPress={continueWithGoogle}
        disabled={anyBusy}
        style={{
          marginTop: register ? 20 : 28,
          opacity: anyBusy ? 0.55 : 1,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.card,
          borderRadius: 16,
          paddingVertical: 14,
          paddingHorizontal: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
        }}
      >
        {googleBusy ? (
          <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 14, color: colors.mutedForeground }}>Connecting…</Text>
        ) : (
          <>
            <GoogleMark />
            <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 14, color: colors.foreground }}>
              Continue with Google
            </Text>
          </>
        )}
      </Pressable>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 20, marginBottom: 4 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 12, color: colors.mutedForeground }}>
          or email & password
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </View>

      <ClayCard style={{ marginTop: 16, gap: 16 }}>
        {register ? (
          <ClayInput label="Full name" placeholder="Ananya Sharma" value={fullName} onChangeText={setFullName} />
        ) : null}
        <ClayInput
          label="Email"
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          value={email}
          onChangeText={setEmail}
        />
        <ClayInput label="Password" placeholder="••••••••" secureTextEntry value={password} onChangeText={setPassword} />
      </ClayCard>

      {errorMsg ? (
        <Text style={{ marginTop: 12, fontFamily: "Nunito_700Bold", fontSize: 13, color: colors.destructive }}>
          {errorMsg}
        </Text>
      ) : null}
      {infoMsg ? (
        <Text style={{ marginTop: 12, fontFamily: "Nunito_600SemiBold", fontSize: 13, color: colors.primary }}>
          {infoMsg}
        </Text>
      ) : null}

      <View style={{ marginTop: 24, gap: 12 }}>
        <ClayButton variant="primary" size="lg" disabled={anyBusy} onPress={submit}>
          <BtnLabel color={colors.primaryForeground}>
            {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
          </BtnLabel>
        </ClayButton>
        {!register && (
          <ClayButton variant="ghost" size="lg" disabled={anyBusy} onPress={requestPasswordReset}>
            <BtnLabel color={colors.mutedForeground}>Forgot password?</BtnLabel>
          </ClayButton>
        )}
        <ClayButton
          variant="ghost"
          size="lg"
          disabled={anyBusy}
          onPress={() => {
            setErrorMsg(null);
            setInfoMsg(null);
            router.setParams({ mode: register ? "login" : "register" });
          }}
        >
          <BtnLabel color={colors.mutedForeground}>
            {register ? "I already have an account" : "New here? Create an account"}
          </BtnLabel>
        </ClayButton>
      </View>
    </ScrollView>
  );
}

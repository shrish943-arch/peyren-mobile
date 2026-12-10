import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ShieldCheck } from "lucide-react-native";
import { BtnLabel, ClayButton, ClayCard, ClaySurface } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { resolveAfterPhoneVerifyHref } from "@/lib/post-auth-redirect";
import type { UserRole } from "@/data/types";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useState } from "react";

/**
 * Soft phone gate — MSG91 OTP stays on the web app (`/api/auth/verify-phone`).
 * Mirrors web PhoneVerificationOnboarding: must pass here before join / owner setup.
 */
export default function VerifyScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);

  const continueApp = async () => {
    if (!user || !profile) {
      router.replace("/auth?mode=login");
      return;
    }
    setBusy(true);
    try {
      const href = await resolveAfterPhoneVerifyHref(profile.role as UserRole, user.id);
      router.replace(href);
    } catch (e) {
      console.warn("[verify]", e);
      router.replace(profile.role === "owner" ? "/owner" : "/tenant");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingTop: insets.top + 40,
        paddingBottom: insets.bottom + 24,
        paddingHorizontal: 24,
      }}
    >
      <ClaySurface surface="primary" radius={24} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
        <ShieldCheck size={28} color={colors.primaryForeground} />
      </ClaySurface>
      <Text style={{ marginTop: 24, fontFamily: "Baloo2_800ExtraBold", fontSize: 28, color: colors.foreground }}>
        Phone verification
      </Text>
      <Text style={{ marginTop: 8, fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.mutedForeground }}>
        On the web app, MSG91 OTP verifies your number before joining a building or managing properties. Verify on
        peyren.com when you can — you can continue in the mobile app for now.
      </Text>

      <ClayCard style={{ marginTop: 28, gap: 8 }}>
        <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>Current status</Text>
        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.mutedForeground }}>
          {profile?.phone_verified && profile.phone
            ? `Verified · ${profile.phone}`
            : profile?.phone
              ? `Saved · ${profile.phone} (not verified yet)`
              : "No phone on file yet"}
        </Text>
      </ClayCard>

      <View style={{ marginTop: "auto", gap: 12, paddingTop: 40 }}>
        <ClayButton variant="primary" size="lg" disabled={busy} onPress={continueApp}>
          <BtnLabel color={colors.primaryForeground}>{busy ? "Continuing…" : "Continue"}</BtnLabel>
        </ClayButton>
      </View>
    </View>
  );
}

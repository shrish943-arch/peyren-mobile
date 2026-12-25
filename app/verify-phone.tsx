import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ShieldCheck } from "lucide-react-native";
import { BtnLabel, ClayButton, ClayCard, ClaySurface } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { resolveAfterPhoneVerifyHref } from "@/lib/post-auth-redirect";
import type { UserRole } from "@/data/types";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useState, useEffect, useCallback } from "react";
import { DefaultWidget } from "@msg91comm/sendotp-react-native";
import { verifyWidgetAccessToken, isValidIndianPhone, formatPhoneDisplay } from "@/lib/msg91-otp";

/** Phone verification screen using MSG91 React Native Widget SDK. */
export default function VerifyScreen() {
  const router = useRouter();
  const { user, profile, refreshProfile } = useAuth();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();

  const [widgetVisible, setWidgetVisible] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const widgetId = process.env.EXPO_PUBLIC_MSG91_WIDGET_ID;
  const tokenAuth = process.env.EXPO_PUBLIC_MSG91_TOKEN_AUTH;

  // Validate widget configuration
  useEffect(() => {
    if (!widgetId || !tokenAuth) {
      setError("MSG91 widget configuration missing. Please contact support.");
    }
  }, [widgetId, tokenAuth]);

  const handleWidgetCompletion = useCallback(async (result: {
    success: boolean;
    identifier?: string;
    message?: string;
    code?: number;
  }) => {
    if (!user) {
      router.replace("/auth?mode=login");
      return;
    }

    if (!result.success) {
      setError(result.message || "OTP verification failed.");
      return;
    }

    if (!result.identifier || !result.message) {
      setError("Invalid verification response from widget.");
      return;
    }

    // result.message contains the MSG91 access token
    const accessToken = result.message;
    const phone = result.identifier.replace(/\D/g, ""); // Normalize to digits only

    // Verify the access token server-side and update profile
    setBusy(true);
    setError(null);

    try {
      const verifyResult = await verifyWidgetAccessToken(accessToken, phone);

      if (!verifyResult.success) {
        setError(verifyResult.error || "Server verification failed.");
        return;
      }

      // Refresh profile to get updated phone_verified status
      const latest = await refreshProfile();

      if (!latest?.phone_verified || !latest.phone) {
        setError("Verification could not be confirmed. Please try again.");
        return;
      }

      const role = profile?.role as UserRole | undefined;

      if (!role) {
        setError("User profile not loaded. Please try again.");
        return;
      }

      const href = await resolveAfterPhoneVerifyHref(role, user.id);
      router.replace(href);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }, [user, router, refreshProfile, profile]);

  const handleWidgetClose = useCallback(() => {
    // User closed widget without completing - go back to previous screen
    router.back();
  }, [router]);

  if (!widgetId || !tokenAuth) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          paddingTop: insets.top + 40,
          paddingBottom: insets.bottom + 24,
          paddingHorizontal: 24,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ClaySurface
          surface="primary"
          radius={24}
          style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}
        >
          <ShieldCheck size={28} color={colors.primaryForeground} />
        </ClaySurface>

        <Text style={{ marginTop: 24, fontFamily: "Baloo2_800ExtraBold", fontSize: 28, color: colors.foreground, textAlign: "center" }}>
          Configuration Error
        </Text>

        <Text style={{ marginTop: 8, fontFamily: "Nunito_500Medium", fontSize: 14, lineHeight: 22, color: colors.mutedForeground, textAlign: "center" }}>
          MSG91 widget is not configured. Please contact support.
        </Text>
      </View>
    );
  }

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
      <ClaySurface
        surface="primary"
        radius={24}
        style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}
      >
        <ShieldCheck size={28} color={colors.primaryForeground} />
      </ClaySurface>

      <Text style={{ marginTop: 24, fontFamily: "Baloo2_800ExtraBold", fontSize: 28, color: colors.foreground }}>
        Phone verification
      </Text>

      <Text style={{ marginTop: 8, fontFamily: "Nunito_500Medium", fontSize: 14, lineHeight: 22, color: colors.mutedForeground }}>
        Verify your mobile number using MSG91 OTP.
      </Text>

      {error ? (
        <Text style={{ marginTop: 14, fontFamily: "Nunito_600SemiBold", fontSize: 13, lineHeight: 20, color: colors.destructive }}>
          {error}
        </Text>
      ) : null}

      <DefaultWidget
        visible={widgetVisible}
        widgetId={widgetId}
        tokenAuth={tokenAuth}
        onCompletion={handleWidgetCompletion}
        onClose={handleWidgetClose}
        defaultCountry={{ name: "India", code: "IN", dial_code: "+91", flag: "🇮🇳" }}
        defaultVerificationType="mobile"
        autoFocus={true}
      />
    </View>
  );
}

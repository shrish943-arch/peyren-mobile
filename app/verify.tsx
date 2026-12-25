import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ShieldCheck } from "lucide-react-native";
import { ClaySurface } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Redirect to the new phone verification screen. */
export default function VerifyScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();

  // Redirect to the new phone verification screen
  if (typeof router !== 'undefined') {
    router.replace('/verify-phone');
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
      <ClaySurface surface="primary" radius={24} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
        <ShieldCheck size={28} color={colors.primaryForeground} />
      </ClaySurface>
      <Text style={{ marginTop: 24, fontFamily: "Baloo2_800ExtraBold", fontSize: 28, color: colors.foreground }}>
        Redirecting...
      </Text>
    </View>
  );
}

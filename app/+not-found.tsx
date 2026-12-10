import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { BtnLabel, ClayButton } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";

export default function NotFound() {
  const router = useRouter();
  const { colors } = useAppState();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center", padding: 24 }}>
      <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 48, color: colors.foreground }}>404</Text>
      <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground, marginBottom: 24 }}>This screen doesn't exist.</Text>
      <ClayButton variant="primary" onPress={() => router.replace("/")}>
        <BtnLabel color={colors.primaryForeground}>Go home</BtnLabel>
      </ClayButton>
    </View>
  );
}

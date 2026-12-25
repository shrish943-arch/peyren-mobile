import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { Image as ImageIcon, Maximize2 } from "lucide-react-native";
import { BtnLabel, ClayButton, ClayCard, ClaySurface, IconWell } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import { formatDate } from "@/lib/format";
import type { ElectricityMeter } from "@/data/types";

interface Props {
  reading: ElectricityMeter | null;
  onPress: () => void;
}

/** Card showing the initial baseline meter reading, placed below the Government ID card. */
export function InitialBaselineCard({ reading, onPress }: Props) {
  const { colors } = useAppState();

  if (!reading) {
    return (
      <ClayCard style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ImageIcon size={18} color={colors.primary} />
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Initial Baseline</Text>
        </View>
        <ClaySurface surface="inset" radius={16} style={{ padding: 20, alignItems: "center", gap: 8 }}>
          <ImageIcon size={24} color={colors.mutedForeground} />
          <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>No baseline reading recorded</Text>
        </ClaySurface>
      </ClayCard>
    );
  }

  return (
    <Pressable onPress={onPress} accessibilityLabel="View initial baseline photo" hitSlop={10}>
      <ClayCard style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ImageIcon size={18} color={colors.primary} />
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Initial Baseline</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 45, paddingHorizontal: 17 }}>
            <View style={{ alignItems: "center", gap: 6 }}>
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground }}>Date</Text>
              <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 15, color: colors.foreground }}>
                {formatDate(reading.submitted_at)}
              </Text>
            </View>
            <View style={{ alignItems: "center", gap: 6 }}>
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground }}>Reading</Text>
              <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 15, color: colors.foreground }}>
                {reading.reading_value} kWh
              </Text>
            </View>
            <View style={{ alignItems: "center", gap: 6 }}>
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground }}>Image</Text>
              <ImageIcon size={20} color={colors.primary} />
            </View>
          </View>
        </ScrollView>
        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, textAlign: "center" }}>
          Tap to view baseline photo
        </Text>
        <ClayButton size="lg" onPress={onPress} disabled={!reading.reading_photo_url}>
          <Maximize2 size={16} color={colors.foreground} />
          <BtnLabel>View baseline photo</BtnLabel>
        </ClayButton>
      </ClayCard>
    </Pressable>
  );
}

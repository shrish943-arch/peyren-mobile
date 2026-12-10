import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft, BellRing } from "lucide-react-native";
import { EmptyState, IconWell, ScreenTitle } from "@/components/clay/clay";
import { Screen } from "@/components/clay/shell";
import { useAppState } from "@/lib/app-state";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Phase 1: no push inbox table wired — empty state. */
export default function NotificationsScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Pressable onPress={() => router.back()}>
          <IconWell>
            <ArrowLeft size={18} color={colors.mutedForeground} />
          </IconWell>
        </Pressable>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>Notifications</Text>
      </View>
      <ScrollView>
        <Screen>
          <ScreenTitle title="Recent" subtitle="0 unread" />
          <EmptyState icon={<BellRing size={24} color={colors.mutedForeground} />} title="All quiet" body="New alerts will show up here." />
        </Screen>
      </ScrollView>
    </View>
  );
}

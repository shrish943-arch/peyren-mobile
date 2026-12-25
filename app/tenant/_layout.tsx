import { Slot } from "expo-router";
import { View } from "react-native";
import { Home, MessageCircle, Receipt, Settings, Zap } from "lucide-react-native";
import { BottomDock, type TabItem } from "@/components/clay/shell";
import { useAppState } from "@/lib/app-state";
import { TenantFlowGate, useIsBareTenantRoute } from "@/lib/flow-gates";

const tabs: TabItem[] = [
  { to: "/tenant", label: "Home", icon: Home, exact: true },
  { to: "/tenant/bills", label: "Bills", icon: Receipt },
  { to: "/tenant/reading", label: "Reading", icon: Zap, center: true },
  { to: "/tenant/messages", label: "Chat", icon: MessageCircle },
  { to: "/tenant/settings", label: "You", icon: Settings },
];

export default function TenantLayout() {
  const { colors } = useAppState();
  const bare = useIsBareTenantRoute();

  return (
    <TenantFlowGate>
      <View style={{ flex: 1, backgroundColor: colors.background, width: "100%", maxWidth: "100%" }}>
        <Slot />
        {bare ? null : <BottomDock items={tabs} />}
      </View>
    </TenantFlowGate>
  );
}

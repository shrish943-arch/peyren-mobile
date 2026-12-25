import { Slot } from "expo-router";
import { View } from "react-native";
import { Building2, ClipboardList, LayoutDashboard, MessageCircle, Receipt } from "lucide-react-native";
import { BottomDock, type TabItem } from "@/components/clay/shell";
import { useAppState } from "@/lib/app-state";
import { OwnerFlowGate, useIsBareOwnerRoute } from "@/lib/flow-gates";

/** Matches web owner sidebar: Dashboard, Buildings, Requests, Billing, Messages (Tenants via Home/Properties). */
const tabs: TabItem[] = [
  { to: "/owner", label: "Home", icon: LayoutDashboard, exact: true },
  { to: "/owner/buildings", label: "Buildings", icon: Building2 },
  { to: "/owner/billing", label: "Billing", icon: Receipt, center: true },
  { to: "/owner/requests", label: "Requests", icon: ClipboardList },
  { to: "/owner/messages", label: "Chat", icon: MessageCircle },
];

export default function OwnerLayout() {
  const { colors } = useAppState();
  const bare = useIsBareOwnerRoute();

  return (
    <OwnerFlowGate>
      <View style={{ flex: 1, backgroundColor: colors.background, width: "100%", maxWidth: "100%" }}>
        <Slot />
        {bare ? null : <BottomDock items={tabs} />}
      </View>
    </OwnerFlowGate>
  );
}

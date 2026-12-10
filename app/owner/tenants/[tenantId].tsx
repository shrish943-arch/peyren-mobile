import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, Briefcase, Mail, MessageCircle, Phone, Receipt } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, IconWell } from "@/components/clay/clay";
import { Screen } from "@/components/clay/shell";
import type { Bill, Building, Flat, Tenant } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import * as db from "@/lib/db";
import { inr, monthShort } from "@/lib/format";
import { initials } from "@/lib/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function TenantDetail() {
  const { tenantId } = useLocalSearchParams<{ tenantId: string }>();
  const router = useRouter();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [flat, setFlat] = useState<Flat | null>(null);
  const [building, setBuilding] = useState<Building | null>(null);
  const [payments, setPayments] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const t = await db.getTenant(tenantId);
      setTenant(t);
      if (!t) return;
      if (t.flat_id) {
        setFlat(await db.getFlat(t.flat_id));
        setBuilding(await db.buildingOfFlat(t.flat_id));
      }
      setPayments(await db.billsOfTenant(t.id));
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!tenant) {
    return (
      <Screen>
        <ClayCard>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", textAlign: "center", color: colors.foreground }}>Tenant not found</Text>
        </ClayCard>
      </Screen>
    );
  }

  const outstanding = payments.filter((p) => p.status === "pending").reduce((a, p) => a + p.total_amount, 0);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Pressable onPress={() => router.back()}>
          <IconWell>
            <ArrowLeft size={18} color={colors.mutedForeground} />
          </IconWell>
        </Pressable>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>{tenant.full_name}</Text>
      </View>
      <Screen>
        <ClayCard>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <ClayCard primary style={{ width: 64, height: 64, padding: 0, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 20, color: colors.primaryForeground }}>{initials(tenant.full_name)}</Text>
            </ClayCard>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>{tenant.full_name}</Text>
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                {building?.name} · Flat {flat?.flat_number}
              </Text>
              <View style={{ marginTop: 8 }}>
                <ClayBadge tone={outstanding > 0 ? "warning" : "success"}>
                  {outstanding > 0 ? `${inr(outstanding)} due` : "All paid"}
                </ClayBadge>
              </View>
            </View>
          </View>
        </ClayCard>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <ClayCard>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, textTransform: "uppercase", color: colors.mutedForeground }}>Monthly rent</Text>
              <Text style={{ marginTop: 4, fontFamily: "Baloo2_800ExtraBold", fontSize: 20, color: colors.foreground }}>{inr(flat?.rent_amount ?? 0)}</Text>
            </ClayCard>
          </View>
          <View style={{ flex: 1 }}>
            <ClayCard>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, textTransform: "uppercase", color: colors.mutedForeground }}>Tenant since</Text>
              <Text style={{ marginTop: 4, fontFamily: "Baloo2_800ExtraBold", fontSize: 20, color: colors.foreground }}>{monthShort(tenant.created_at)}</Text>
            </ClayCard>
          </View>
        </View>
        <ClayCard style={{ gap: 12 }}>
          <Contact icon={<Phone size={16} color={colors.mutedForeground} />} label={tenant.phone} />
          <Contact icon={<Mail size={16} color={colors.mutedForeground} />} label={tenant.email} />
          <Contact icon={<Briefcase size={16} color={colors.mutedForeground} />} label={tenant.profession} />
        </ClayCard>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Payment history</Text>
        {payments.map((p) => (
          <ClayCard key={p.id}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              <IconWell>
                <Receipt size={16} color={colors.mutedForeground} />
              </IconWell>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{monthShort(p.month)}</Text>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                  {p.payment_method === "razorpay" ? "Online" : "Cash / manual"}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{inr(p.total_amount)}</Text>
                <ClayBadge tone={p.status === "paid" ? "success" : "warning"}>{p.status}</ClayBadge>
              </View>
            </View>
          </ClayCard>
        ))}
        <ClayButton variant="primary" size="lg" onPress={() => router.push("/owner/messages")}>
          <MessageCircle size={18} color={colors.primaryForeground} />
          <BtnLabel color={colors.primaryForeground}>Message {tenant.full_name.split(" ")[0]}</BtnLabel>
        </ClayButton>
      </Screen>
    </ScrollView>
  );
}

function Contact({ icon, label }: { icon: React.ReactNode; label: string }) {
  const { colors } = useAppState();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <IconWell>{icon}</IconWell>
      <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 13, color: colors.foreground }}>{label}</Text>
    </View>
  );
}

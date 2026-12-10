import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CalendarDays, LogOut, MessageCircle, Receipt, Zap } from "lucide-react-native";
import { AreaTrend } from "@/components/charts";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, IconWell } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Bill } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { useTenantSelf } from "@/lib/flow-gates";
import { inr, monthLabel, monthShort } from "@/lib/format";

/** Mirrors web tenant dashboard */
export default function TenantHome() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user } = useAuth();
  const { tenant, flat, building, loading: tenantLoading, refresh } = useTenantSelf();
  const [bills, setBills] = useState<Bill[]>([]);
  const [leavePending, setLeavePending] = useState(false);
  const [loadingBills, setLoadingBills] = useState(true);

  const load = useCallback(async () => {
    if (!tenant || !user) {
      setBills([]);
      setLoadingBills(false);
      return;
    }
    setLoadingBills(true);
    try {
      const [mine, pendingMove] = await Promise.all([
        db.billsOfTenant(tenant.id),
        db.pendingMoveOutForAuth(user.id),
      ]);
      setBills(mine);
      setLeavePending(Boolean(pendingMove));
    } catch (e) {
      console.warn(e);
    } finally {
      setLoadingBills(false);
    }
  }, [tenant, user]);

  useEffect(() => {
    load();
  }, [load]);

  const current = useMemo(
    () => bills.find((b) => b.status === "pending") ?? bills[0] ?? null,
    [bills],
  );

  const rate = building?.rate_per_unit ?? 0;
  const unitsOf = (b: { electricity_charge: number }) => (rate > 0 ? b.electricity_charge / rate : 0);

  const usageTrend = useMemo(
    () =>
      [...bills]
        .reverse()
        .slice(-6)
        .map((b) => ({
          month: monthShort(b.month),
          units: unitsOf(b),
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bills, rate],
  );

  if (tenantLoading || loadingBills) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!tenant || !flat || !building) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
        <TopBar title="Home" subtitle="Tenant" />
        <Screen>
          <ClayCard>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>No active flat yet</Text>
            <Text style={{ marginTop: 6, fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
              Finish join and onboarding to see bills here.
            </Text>
          </ClayCard>
        </Screen>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <TopBar title={`Hi, ${tenant.full_name.split(" ")[0]}`} subtitle={`${building.name} · Flat ${flat.flat_number}`} />
      <Screen>
        {current ? (
          <ClayCard primary>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <View>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1.1, textTransform: "uppercase", color: colors.primaryForeground, opacity: 0.85 }}>
                  {monthLabel(current.month)} bill
                </Text>
                <Text style={{ marginTop: 8, fontFamily: "Baloo2_800ExtraBold", fontSize: 36, color: colors.primaryForeground }}>
                  {inr(current.total_amount)}
                </Text>
              </View>
              <ClayBadge tone={current.status === "paid" ? "success" : "warning"}>{current.status === "paid" ? "Paid" : "Due"}</ClayBadge>
            </View>
            <View style={{ flexDirection: "row", gap: 12, marginTop: 18 }}>
              <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.1)", borderRadius: 16, padding: 12 }}>
                <Text style={{ color: colors.primaryForeground, opacity: 0.8 }}>Rent</Text>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.primaryForeground }}>{inr(current.rent_amount)}</Text>
              </View>
              <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.1)", borderRadius: 16, padding: 12 }}>
                <Text style={{ color: colors.primaryForeground, opacity: 0.8 }}>Electricity</Text>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.primaryForeground }}>{inr(current.electricity_charge)}</Text>
              </View>
            </View>
            {current.status === "pending" ? (
              <View style={{ marginTop: 16 }}>
                <ClayButton
                  size="lg"
                  onPress={async () => {
                    try {
                      await db.markBillPaid(current.id, "manual");
                      await load();
                    } catch (e) {
                      Alert.alert("Payment failed", e instanceof Error ? e.message : "Try again");
                    }
                  }}
                >
                  <BtnLabel color={colors.primary}>Mark as paid (manual)</BtnLabel>
                </ClayButton>
              </View>
            ) : null}
          </ClayCard>
        ) : (
          <ClayCard>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>No bills yet</Text>
            <Text style={{ marginTop: 6, fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
              Submit a monthly reading to generate your first bill.
            </Text>
          </ClayCard>
        )}

        {current ? (
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <ClayCard>
                <Zap size={18} color={colors.primary} />
                <Text style={{ marginTop: 10, fontFamily: "Baloo2_800ExtraBold", fontSize: 22, color: colors.foreground }}>{current.units ?? 0}</Text>
                <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 12, color: colors.mutedForeground }}>units this month</Text>
              </ClayCard>
            </View>
            <View style={{ flex: 1 }}>
              <ClayCard>
                <CalendarDays size={18} color={colors.accent} />
                <Text style={{ marginTop: 10, fontFamily: "Baloo2_800ExtraBold", fontSize: 22, color: colors.foreground }}>
                  {new Date(current.month).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                </Text>
                <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 12, color: colors.mutedForeground }}>bill month</Text>
              </ClayCard>
            </View>
          </View>
        ) : null}

        {usageTrend.length > 0 ? (
          <ClayCard>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Electricity trend</Text>
            <AreaTrend data={usageTrend} />
          </ClayCard>
        ) : null}

        <View style={{ flexDirection: "row", gap: 12 }}>
          <Pressable style={{ flex: 1 }} onPress={() => router.push("/tenant/reading")}>
            <ClayCard>
              <Zap size={18} color={colors.primary} />
              <Text style={{ marginTop: 10, fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>Submit reading</Text>
            </ClayCard>
          </Pressable>
          <Pressable style={{ flex: 1 }} onPress={() => router.push("/tenant/messages")}>
            <ClayCard>
              <MessageCircle size={18} color={colors.accent} />
              <Text style={{ marginTop: 10, fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>Message owner</Text>
            </ClayCard>
          </Pressable>
        </View>

        <ClayCard>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>Move-out request</Text>
          <Text style={{ marginTop: 4, fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
            Owner will review outstanding bills before approving.
          </Text>
          {leavePending ? (
            <View style={{ marginTop: 12 }}>
              <ClayBadge tone="accent">pending</ClayBadge>
            </View>
          ) : (
            <View style={{ marginTop: 12 }}>
              <ClayButton
                size="lg"
                onPress={() => {
                  Alert.alert("Request move-out?", "Owner will see outstanding bills before approving.", [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Send request",
                      onPress: async () => {
                        if (!user) return;
                        try {
                          await db.requestMoveOut({
                            tenantAuthId: user.id,
                            buildingId: building.id,
                            full_name: tenant.full_name,
                            email: tenant.email,
                            phone: tenant.phone,
                            profession: tenant.profession,
                            reason: "Relocating",
                          });
                          await load();
                          refresh();
                        } catch (e) {
                          Alert.alert("Request failed", e instanceof Error ? e.message : "Try again");
                        }
                      },
                    },
                  ]);
                }}
              >
                <LogOut size={16} color={colors.foreground} />
                <BtnLabel>Request to leave</BtnLabel>
              </ClayButton>
            </View>
          )}
        </ClayCard>

        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Recent bills</Text>
        {bills.map((bill) => (
          <Pressable key={bill.id} onPress={() => router.push("/tenant/bills")}>
            <ClayCard>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                <IconWell>
                  <Receipt size={16} color={colors.mutedForeground} />
                </IconWell>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{monthLabel(bill.month)}</Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>{bill.units ?? 0} units</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{inr(bill.total_amount)}</Text>
                  <ClayBadge tone={bill.status === "paid" ? "success" : "warning"}>{bill.status}</ClayBadge>
                </View>
              </View>
            </ClayCard>
          </Pressable>
        ))}
      </Screen>
    </ScrollView>
  );
}

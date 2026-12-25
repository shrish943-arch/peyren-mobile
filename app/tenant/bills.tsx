import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Download, Receipt, AlertCircle, Zap } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClaySurface, IconWell, ScreenTitle } from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Bill } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import * as db from "@/lib/db";
import { useTenantSelf } from "@/lib/flow-gates";
import { inr, monthLabel } from "@/lib/format";

export default function BillsScreen() {
  const { colors } = useAppState();
  const { tenant, flat, building, loading: tenantLoading } = useTenantSelf();
  const [mine, setMine] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (!tenant) {
      setMine([]);
      setLoading(false);
      return;
    }
    if (!isRefresh) setLoading(true);
    try {
      const tenancy = await db.getActiveTenancyForTenant(tenant.id);
      setMine(tenancy ? await db.getTenancyBills(tenancy.id) : []);
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [tenant]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load(true);
  }, [load]);

  useEffect(() => {
    load();
  }, [load]);

  const outstanding = mine.filter((b) => b.status === "pending").reduce((a, b) => a + b.total_amount, 0);
  const liveSelected = selected ? mine.find((b) => b.id === selected.id) ?? selected : null;

  if (tenantLoading || loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
          progressBackgroundColor={colors.background}
        />
      }
    >
      <TopBar
        title="My bills"
        subtitle={flat && building ? `Flat ${flat.flat_number} · ${building.name}` : "Tenant bills"}
      />
      <Screen>
        <ScreenTitle title="Bills" subtitle="Tap any bill for the full breakdown" />
        <ClayCard primary>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", color: colors.primaryForeground, opacity: 0.8 }}>
            Outstanding
          </Text>
          <Text style={{ marginTop: 8, fontFamily: "Baloo2_800ExtraBold", fontSize: 32, color: colors.primaryForeground }}>{inr(outstanding)}</Text>
          <Text style={{ marginTop: 4, color: colors.primaryForeground, opacity: 0.8 }}>
            Across {mine.filter((b) => b.status === "pending").length} bill(s)
          </Text>
        </ClayCard>
        {mine.map((bill) => (
          <Pressable key={bill.id} onPress={() => setSelected(bill)}>
            <ClayCard>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                <IconWell>
                  <Receipt size={18} color={colors.mutedForeground} />
                </IconWell>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{monthLabel(bill.month)}</Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                    {inr(bill.rent_amount)} rent · {bill.units ?? 0} units
                  </Text>
                  {(bill.billing_months_covered && bill.billing_months_covered.length > 1) && (
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.primary, marginTop: 2 }}>
                      Electricity covers: {bill.billing_months_covered.join(" + ")}
                    </Text>
                  )}
                  {bill.electricity_charge === 0 && bill.units === 0 && bill.units !== undefined && (
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.warning, marginTop: 2 }}>
                      Reading Missed — electricity carried forward
                    </Text>
                  )}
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
      <ClaySheet
        open={Boolean(liveSelected)}
        onClose={() => setSelected(null)}
        title={liveSelected ? monthLabel(liveSelected.month) : ""}
        subtitle={liveSelected ? `Bill · ${liveSelected.status}` : undefined}
      >
        {liveSelected ? (
          <View style={{ gap: 12 }}>
            <SheetRow label="Rent" value={inr(liveSelected.rent_amount)} />
            
            {liveSelected.electricity_charge === 0 && liveSelected.units === 0 && liveSelected.units !== undefined ? (
              <ClayCard style={{ backgroundColor: "#FFF1F2", borderColor: "#FECDD3" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <AlertCircle size={16} color="#E11D48" />
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: "#E11D48" }}>
                    Reading Missed
                  </Text>
                </View>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.foreground }}>
                  No electricity charge for this month. Consumption will be carried forward to the next bill.
                </Text>
              </ClayCard>
            ) : (
              <>
                <SheetRow label={`Electricity (${liveSelected.units ?? 0} units)`} value={inr(liveSelected.electricity_charge)} />
                {(liveSelected.billing_months_covered && liveSelected.billing_months_covered.length > 1) && (
                  <ClayCard style={{ backgroundColor: colors.primary + "10", borderColor: colors.primary + "40" }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <Zap size={16} color={colors.primary} />
                      <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.primary }}>
                        Combined electricity charge
                      </Text>
                    </View>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.foreground }}>
                      This electricity charge covers: {liveSelected.billing_months_covered.join(" + ")}
                    </Text>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground, marginTop: 4 }}>
                      Includes accumulated consumption from previously missed reading(s).
                    </Text>
                  </ClayCard>
                )}
              </>
            )}
            
            <ClayCard inset>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>Total</Text>
                <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>{inr(liveSelected.total_amount)}</Text>
              </View>
            </ClayCard>
            <SheetRow label="Payment method" value={liveSelected.payment_method === "razorpay" ? "Online" : "Cash / manual"} />
            <SheetRow label="Status" value={liveSelected.status === "paid" ? "Paid" : "Pending"} />
            {liveSelected.status === "pending" ? (
              <ClayButton
                variant="primary"
                size="lg"
                onPress={async () => {
                  try {
                    await db.markBillPaid(liveSelected.id, "manual");
                    await load();
                  } catch (e) {
                    Alert.alert("Payment failed", e instanceof Error ? e.message : "Try again");
                  }
                }}
              >
                <BtnLabel color={colors.primaryForeground}>Pay {inr(liveSelected.total_amount)}</BtnLabel>
              </ClayButton>
            ) : null}
            <ClayButton size="lg">
              <Download size={16} color={colors.foreground} />
              <BtnLabel>Download receipt</BtnLabel>
            </ClayButton>
          </View>
        ) : null}
      </ClaySheet>
    </ScrollView>
  );
}

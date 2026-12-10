import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Text, View } from "react-native";
import { CheckCircle2, Gauge, Lock, Receipt, Send, Wallet } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClayInput, EmptyState, IconWell, ScreenTitle } from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Bill, Building, Flat, Tenant } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { currentMonthKey, inr, monthLabel } from "@/lib/format";

export default function BillingScreen() {
  const { colors } = useAppState();
  const { user } = useAuth();
  const month = currentMonthKey();
  const [bills, setBills] = useState<Bill[]>([]);
  const [flats, setFlats] = useState<Flat[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [buildingsByFlat, setBuildingsByFlat] = useState<Record<string, Building | null>>({});
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<Bill | null>(null);
  const [units, setUnits] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [billRows, tens, blds] = await Promise.all([
        db.listOwnerBills(user.id, month),
        db.listTenantsForOwner(user.id),
        db.listOwnerBuildings(user.id),
      ]);
      setBills(billRows);
      setTenants(tens);
      const allFlats: Flat[] = [];
      const map: Record<string, Building | null> = {};
      for (const b of blds) {
        const fs = await db.flatsOfBuilding(b.id);
        allFlats.push(...fs);
        for (const f of fs) map[f.id] = b;
      }
      setFlats(allFlats);
      setBuildingsByFlat(map);
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  }, [user, month]);

  useEffect(() => {
    load();
  }, [load]);

  const liveActive = active ? bills.find((b) => b.id === active.id) ?? active : null;
  const collected = bills.filter((b) => b.status === "paid").reduce((a, b) => a + b.total_amount, 0);
  const total = bills.reduce((a, b) => a + b.total_amount, 0);
  const pct = total === 0 ? 0 : Math.round((collected / total) * 100);

  const flatById = useMemo(() => Object.fromEntries(flats.map((f) => [f.id, f])), [flats]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <TopBar title="Billing" subtitle={monthLabel(month)} />
      <Screen>
        <ScreenTitle title="Billing" subtitle={`${monthLabel(month)} cycle`} />
        <ClayCard>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
            <View>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, textTransform: "uppercase", color: colors.mutedForeground }}>Collected</Text>
              <Text style={{ marginTop: 4, fontFamily: "Baloo2_800ExtraBold", fontSize: 32, color: colors.foreground }}>{inr(collected)}</Text>
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>of {inr(total)} billed</Text>
            </View>
            <ClayBadge tone={pct === 100 ? "success" : "accent"}>{pct}%</ClayBadge>
          </View>
          <View style={{ marginTop: 16, height: 12, borderRadius: 999, backgroundColor: colors.muted, overflow: "hidden" }}>
            <View style={{ width: `${pct}%`, height: "100%", backgroundColor: colors.primary, borderRadius: 999 }} />
          </View>
        </ClayCard>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Bills this month</Text>
        {bills.length === 0 ? (
          <EmptyState icon={<Receipt size={24} color={colors.mutedForeground} />} title="No bills yet" body="Add readings to generate bills." />
        ) : (
          bills.map((b) => {
            const flat = flatById[b.flat_id];
            const tenant = tenants.find((t) => t.id === b.tenant_id);
            const done = b.status === "paid";
            return (
              <ClayCard key={b.id}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <IconWell>
                    <Wallet size={18} color={colors.mutedForeground} />
                  </IconWell>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>
                      Flat {flat?.flat_number} · {tenant?.full_name ?? "Vacant"}
                    </Text>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                      {buildingsByFlat[b.flat_id]?.name} · {b.units ?? 0} units
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{inr(b.total_amount)}</Text>
                    <ClayBadge tone={done ? "success" : "warning"}>{done ? "paid" : "pending"}</ClayBadge>
                  </View>
                </View>
                <View style={{ flexDirection: "row", gap: 12, marginTop: 16 }}>
                  <ClayButton
                    style={{ flex: 1 }}
                    onPress={() => {
                      setActive(b);
                      setUnits(String(b.units ?? 0));
                    }}
                  >
                    <Gauge size={16} color={colors.foreground} />
                    <BtnLabel>Details</BtnLabel>
                  </ClayButton>
                  {done ? null : (
                    <ClayButton
                      variant="primary"
                      style={{ flex: 1 }}
                      onPress={async () => {
                        try {
                          await db.markBillPaid(b.id, "manual");
                          await load();
                        } catch (e) {
                          Alert.alert("Update failed", e instanceof Error ? e.message : "Try again");
                        }
                      }}
                    >
                      <CheckCircle2 size={16} color={colors.primaryForeground} />
                      <BtnLabel color={colors.primaryForeground}>Mark paid</BtnLabel>
                    </ClayButton>
                  )}
                </View>
              </ClayCard>
            );
          })
        )}
      </Screen>
      <ClaySheet
        open={Boolean(liveActive)}
        onClose={() => setActive(null)}
        title={`Flat ${flatById[liveActive?.flat_id ?? ""]?.flat_number ?? ""}`}
        subtitle={liveActive ? monthLabel(liveActive.month) : undefined}
      >
        {liveActive ? (
          <View style={{ gap: 12 }}>
            <SheetRow label="Rent" value={inr(liveActive.rent_amount)} />
            <SheetRow label="Electricity" value={inr(liveActive.electricity_charge)} />
            <SheetRow label="Rate per unit" value={inr(buildingsByFlat[liveActive.flat_id]?.rate_per_unit ?? 0)} />
            <SheetRow label="Total" value={inr(liveActive.total_amount)} />
            <ClayInput label="Meter units" keyboardType="number-pad" value={units} onChangeText={setUnits} editable={!liveActive.is_locked} />
            {liveActive.is_locked ? (
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>This bill is locked — reading already published.</Text>
            ) : (
              <ClayButton
                size="lg"
                onPress={async () => {
                  try {
                    await db.lockBill(liveActive.id);
                    await load();
                  } catch (e) {
                    Alert.alert("Lock failed", e instanceof Error ? e.message : "Try again");
                  }
                }}
              >
                <Lock size={16} color={colors.foreground} />
                <BtnLabel>Lock bill</BtnLabel>
              </ClayButton>
            )}
            <ClayButton variant="primary" size="lg" onPress={() => setActive(null)}>
              <Send size={18} color={colors.primaryForeground} />
              <BtnLabel color={colors.primaryForeground}>Close</BtnLabel>
            </ClayButton>
          </View>
        ) : null}
      </ClaySheet>
    </ScrollView>
  );
}

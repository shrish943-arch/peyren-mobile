import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, AppStateStatus, Pressable, RefreshControl, ScrollView, Share, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CalendarDays, Home, LogOut, MessageCircle, Receipt, Share as ShareIcon, Zap } from "lucide-react-native";
import { AreaTrend } from "@/components/charts";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, IconWell } from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Bill, Flat, OldDuePayment, OldDueWithPayments } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { useTenantSelf } from "@/lib/flow-gates";
import { inr, monthLabel, monthShort, formatDate } from "@/lib/format";

/** Mirrors web tenant dashboard */
export default function TenantHome() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user } = useAuth();
  const { tenant, flat, building, loading: tenantLoading, refresh } = useTenantSelf();
  const [bills, setBills] = useState<Bill[]>([]);
  const [oldDues, setOldDues] = useState<OldDueWithPayments[]>([]);
  const [leavePending, setLeavePending] = useState(false);
  const [loadingBills, setLoadingBills] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [floorNumber, setFloorNumber] = useState<number | null>(null);
  const [loadingFloor, setLoadingFloor] = useState(true);
  const appStateRef = useRef<AppStateStatus | null>(null);
  const [receiptOpen, setReceiptOpen] = useState<OldDuePayment | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (!tenant || !user) {
      setBills([]);
      setOldDues([]);
      setLoadingBills(false);
      return;
    }
    if (!isRefresh) setLoadingBills(true);
    try {
      const tenancy = await db.getActiveTenancyForTenant(tenant.id);
      const [mine, pendingMove, dues] = await Promise.all([
        tenancy ? db.getTenancyBills(tenancy.id) : [],
        db.pendingMoveOutForAuth(user.id),
        tenancy ? db.listOldDuesForTenancy(tenancy.id) : [],
      ]);
      setBills(mine);
      setOldDues(dues);
      setLeavePending(Boolean(pendingMove));
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoadingBills(false);
      setRefreshing(false);
    }
  }, [tenant, user]);

  // Fetch floor number for the flat
  useEffect(() => {
    if (!flat) {
      setFloorNumber(null);
      setLoadingFloor(false);
      return;
    }
    setLoadingFloor(true);
    (async () => {
      try {
        const { data: floor } = await supabase
          .from("floors")
          .select("floor_number")
          .eq("id", flat.floor_id)
          .maybeSingle();
        setFloorNumber(floor?.floor_number ?? null);
      } catch (e) {
        if (__DEV__) console.warn("[TenantHome] floor fetch failed", e);
        setFloorNumber(null);
      } finally {
        setLoadingFloor(false);
      }
    })();
  }, [flat]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load(true);
  }, [load]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (appStateRef.current === "background" && next === "active") {
        void load();
      }
      appStateRef.current = next;
    });
    return () => { sub.remove(); };
  }, [load]);

  const current = useMemo(
    () => bills.find((b) => b.status === "pending") ?? bills[0] ?? null,
    [bills],
  );

  const oldDuesBalance = useMemo(
    () =>
      oldDues
        .filter((d) => d.status === "accepted")
        .reduce((a, d) => a + d.amount - d.amount_paid, 0),
    [oldDues],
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
      <TopBar title={`Hi, ${tenant.full_name.split(" ")[0]}`} subtitle="Tenant Dashboard" />
      <Screen>
        {/* Property Details Card - Top Section */}
        <ClayCard style={{ marginBottom: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 14 }}>
            <View style={{ marginTop: 2 }}>
              <IconWell>
                <Home size={24} color={colors.primary} />
              </IconWell>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 28, color: colors.foreground }}>
                Flat {flat.flat_number}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 14, color: colors.mutedForeground }}>Floor</Text>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: colors.foreground }}>
                    {floorNumber !== null ? floorNumber : loadingFloor ? "—" : "—"}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 14, color: colors.mutedForeground }}>{building.name}</Text>
                </View>
              </View>
              {(building.address_line1 || building.city || building.state) && (
                <Text style={{ marginTop: 8, fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.mutedForeground, lineHeight: 18 }}>
                  {building.address_line1}
                  {building.city && `, ${building.city}`}
                  {building.state && `, ${building.state}`}
                  {building.postal_code && ` ${building.postal_code}`}
                </Text>
              )}
            </View>
          </View>
        </ClayCard>

        {/* Main Actions - Directly below property details */}
        <View style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
          <Pressable style={{ flex: 1 }} onPress={() => router.push("/tenant/reading")}>
            <ClayCard>
              <Zap size={22} color={colors.primary} />
              <Text style={{ marginTop: 10, fontFamily: "Nunito_800ExtraBold", fontSize: 15, color: colors.foreground }}>Submit Reading</Text>
            </ClayCard>
          </Pressable>
          <Pressable style={{ flex: 1 }} onPress={() => router.push("/tenant/messages")}>
            <ClayCard>
              <MessageCircle size={22} color={colors.accent} />
              <Text style={{ marginTop: 10, fontFamily: "Nunito_800ExtraBold", fontSize: 15, color: colors.foreground }}>Message Owner</Text>
            </ClayCard>
          </Pressable>
        </View>

        {/* Move-out Request - Less prominent */}
        <ClayCard style={{ marginBottom: 16 }}>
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

        {/* Bills Section - Below actions */}
        {current ? (
          <ClayCard primary style={{ marginBottom: 16 }}>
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
          </ClayCard>
        ) : (
          <ClayCard style={{ marginBottom: 16 }}>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>No bills yet</Text>
            <Text style={{ marginTop: 6, fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
              Submit a monthly reading to generate your first bill.
            </Text>
          </ClayCard>
        )}

        {current ? (
          <View style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
            <View style={{ flex: 1 }}>
              <ClayCard>
                <Zap size={18} color={colors.primary} />
                <Text style={{ marginTop: 10, fontFamily: "Baloo2_800ExtraBold", fontSize: 22, color: colors.foreground }}>{unitsOf(current).toFixed(2)}</Text>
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
          <ClayCard style={{ marginBottom: 16 }}>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Electricity trend</Text>
            <AreaTrend data={usageTrend} />
          </ClayCard>
        ) : null}

        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground, marginBottom: 12 }}>Recent bills</Text>
        {bills.map((bill) => (
          <Pressable key={bill.id} onPress={() => router.push("/tenant/bills")}>
            <ClayCard style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                <IconWell>
                  <Receipt size={16} color={colors.mutedForeground} />
                </IconWell>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{monthLabel(bill.month)}</Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>{unitsOf(bill).toFixed(2)} units</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{inr(bill.total_amount)}</Text>
                  <ClayBadge tone={bill.status === "paid" ? "success" : "warning"}>{bill.status}</ClayBadge>
                </View>
              </View>
            </ClayCard>
          </Pressable>
        ))}
        {bills.length === 0 && (
          <ClayCard>
            <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground, textAlign: "center" }}>
              No bills found
            </Text>
          </ClayCard>
        )}

        {/* Old dues - separate from monthly bills */}
        <ClayCard style={{ marginBottom: 16 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Old dues</Text>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 18, color: colors.primary }}>
              {inr(oldDuesBalance)}
            </Text>
          </View>
          {oldDues.length === 0 ? (
            <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
              No old dues
            </Text>
          ) : (
            <>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.mutedForeground, marginBottom: 8 }}>
                Active dues
              </Text>
              {oldDues.filter((d) => d.status === "proposed" || d.status === "accepted").map((due) => (
                <Pressable key={due.id} style={{ marginBottom: 12 }}>
                  <ClayCard>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <View>
                        <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{due.description}</Text>
                        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, marginTop: 2 }}>
                          {formatDate(due.created_at)}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={{ fontFamily: "Baloo2_800ExtraBold", color: colors.foreground }}>
                          {inr(due.amount - due.amount_paid)}
                        </Text>
                        <ClayBadge
                          tone={
                            due.status === "accepted"
                              ? "success"
                              : "warning"
                          }
                        >
                          {due.status}
                        </ClayBadge>
                      </View>
                    </View>
                    {due.payments.length > 0 && (
                      <View style={{ marginTop: 8 }}>
                        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground }}>
                          Payments:
                        </Text>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                          {due.payments.map((p) => (
                            <Pressable key={p.id} onPress={() => setReceiptOpen(p)}>
                              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.primary, textDecorationLine: "underline" }}>
                                Receipt OD-{p.receipt_no ?? p.id}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    )}
                  </ClayCard>
                </Pressable>
              ))}
            </>
          )}
        </ClayCard>
      </Screen>
      <ClaySheet
        open={receiptOpen !== null}
        onClose={() => setReceiptOpen(null)}
        title="Receipt"
        subtitle={`Receipt OD-${receiptOpen?.receipt_no ?? receiptOpen?.id}`}
      >
        {receiptOpen && (
          <View style={{ gap: 14 }}>
            <SheetRow label="Receipt number" value={`OD-${receiptOpen.receipt_no ?? receiptOpen.id}`} />
            <SheetRow label="Payment date" value={formatDate(receiptOpen.paid_on ?? receiptOpen.created_at)} />
            <SheetRow label="Building" value={building?.name ?? ""} />
            <SheetRow label="Flat" value={flat?.flat_number ?? ""} />
            <SheetRow label="Tenant" value={tenant?.full_name ?? ""} />
            <SheetRow label="Due description" value={oldDues.find((d) => d.payments.some((p) => p.id === receiptOpen.id))?.description ?? receiptOpen.due_id} />
            <SheetRow label="Original amount" value={inr(receiptOpen.amount)} />
            <SheetRow label="Amount received" value={inr(receiptOpen.amount)} />
            <SheetRow label="Outstanding" value={inr(receiptOpen.balance_after ?? 0)} />
            <View style={{ marginTop: 12 }}>
              <ClayButton variant="primary" size="lg" onPress={() => {
                const shareText = `Receipt OD-${receiptOpen.receipt_no ?? receiptOpen.id}\nPayment date: ${formatDate(receiptOpen.paid_on ?? receiptOpen.created_at)}\nBuilding: ${building?.name ?? ""}\nFlat: ${flat?.flat_number ?? ""}\nTenant: ${tenant?.full_name ?? ""}\nDue: ${receiptOpen.due_id}\nOriginal amount: ${inr(receiptOpen.amount)}\nAmount received: ${inr(receiptOpen.amount)}\nOutstanding: ${inr(receiptOpen.balance_after ?? 0)}`;
                Share.share({ message: shareText });
              }}>
                <ShareIcon size={16} color={colors.primaryForeground} />
                <BtnLabel color={colors.primaryForeground}>Share</BtnLabel>
              </ClayButton>
            </View>
          </View>
        )}
      </ClaySheet>
    </ScrollView>
  );
}

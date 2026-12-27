import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, AppStateStatus, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Download, Receipt, AlertCircle, Zap, Edit3 } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClayInput, ClaySurface, EmptyState, IconWell, ScreenTitle } from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { Screen, TopBar } from "@/components/clay/shell";
import { PaymentBill } from "@/components/old-dues/PaymentBill";
import { PaidBill } from "@/components/bills/PaidBill";
import type { Bill, OldDuePayment, OldDueWithPayments } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import * as db from "@/lib/db";
import { useTenantSelf } from "@/lib/flow-gates";
import { inr, monthLabel, formatDate } from "@/lib/format";
import { MeterPhotoPicker } from "@/components/tenant/MeterPhotoPicker";
import type { MeterPhoto } from "@/lib/meter-photo";
import { discardMeterPhoto, uploadMeterPhoto } from "@/lib/meter-photo";

type Tab = "current" | "old-dues";

export default function BillsScreen() {
  const { colors } = useAppState();
  const { tenant, flat, building, loading: tenantLoading } = useTenantSelf();
  const [tab, setTab] = useState<Tab>("current");
  const [mine, setMine] = useState<Bill[]>([]);
  const [oldDues, setOldDues] = useState<OldDueWithPayments[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const appStateRef = useRef<AppStateStatus | null>(null);
  const [receiptOpen, setReceiptOpen] = useState<OldDuePayment | null>(null);
  const [paidBillOpen, setPaidBillOpen] = useState<Bill | null>(null);
  // Reading correction state
  const [correctionPhoto, setCorrectionPhoto] = useState<MeterPhoto | null>(null);
  const [correctionValue, setCorrectionValue] = useState("");
  const [submittingCorrection, setSubmittingCorrection] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (!tenant) {
      setMine([]);
      setOldDues([]);
      setLoading(false);
      return;
    }
    if (!isRefresh) setLoading(true);
    try {
      const tenancy = await db.getActiveTenancyForTenant(tenant.id);
      const [mine, dues] = await Promise.all([
        tenancy ? db.getTenancyBills(tenancy.id) : [],
        tenancy ? db.listOldDuesForTenancy(tenancy.id) : [],
      ]);
      setMine(mine);
      setOldDues(dues);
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

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (appStateRef.current === "background" && next === "active") {
        void load();
      }
      appStateRef.current = next;
    });
    return () => { sub.remove(); };
  }, [load]);

  const outstanding = mine.filter((b) => b.status === "pending").reduce((a, b) => a + b.total_amount, 0);
  const oldDuesBalance = oldDues
    .filter((d) => d.status === "accepted")
    .reduce((a, d) => a + d.amount - d.amount_paid, 0);
  const liveSelected = selected ? mine.find((b) => b.id === selected.id) ?? selected : null;

  const selectedDue = useMemo(() => {
    if (!receiptOpen) return null;
    return oldDues.find((d) => d.payments.some((p) => p.id === receiptOpen.id)) ?? null;
  }, [receiptOpen, oldDues]);

  const tenantPaymentBills = useMemo(() => {
    return oldDues.flatMap((d) =>
      d.payments.map((p) => ({ payment: p, due: d }))
    ).sort(
      (a, b) => new Date(b.payment.created_at).getTime() - new Date(a.payment.created_at).getTime(),
    );
  }, [oldDues]);

  const submitCorrectedReading = async () => {
    if (!tenant) return;
    const val = Number(correctionValue);
    if (!Number.isFinite(val) || val < 0) {
      Alert.alert("Invalid reading", "Please enter a valid meter reading");
      return;
    }
    if (!correctionPhoto) {
      Alert.alert("Photo required", "Please take or choose a meter photo before submitting");
      return;
    }
    const tenancy = await db.getActiveTenancyForTenant(tenant.id);
    if (!tenancy) {
      Alert.alert("No active tenancy", "Could not find an active tenancy for this tenant.");
      return;
    }
    setSubmittingCorrection(true);
    try {
      const photoPath = await uploadMeterPhoto(correctionPhoto, liveSelected!.flat_id, "monthly");
      try {
        const corrections = await db.getReadingCorrections(liveSelected!.id);
        const pendingCorrection = corrections.find((c) => c.status === "pending");
        if (!pendingCorrection) {
          await discardMeterPhoto(photoPath);
          Alert.alert("No correction", "No pending correction request found for this bill.");
          return;
        }
        const result = await db.submitCorrectedReading(pendingCorrection.id, val, photoPath);
        setCorrectionValue("");
        setCorrectionPhoto(null);
        await load();
      } catch (error) {
        await discardMeterPhoto(photoPath);
        throw error;
      }
    } catch (e) {
      Alert.alert("Submit failed", e instanceof Error ? e.message : "Correction submission failed — nothing was saved");
    } finally {
      setSubmittingCorrection(false);
    }
  };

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

        {/* Tabs */}
        <View style={{ flexDirection: "row", marginBottom: 16, gap: 8 }}>
          <ClayButton
            variant={tab === "current" ? "primary" : "clay"}
            size="lg"
            onPress={() => setTab("current")}
          >
            <BtnLabel color={tab === "current" ? colors.primaryForeground : colors.foreground}>Current</BtnLabel>
          </ClayButton>
          <ClayButton
            variant={tab === "old-dues" ? "primary" : "clay"}
            size="lg"
            onPress={() => setTab("old-dues")}
          >
            <BtnLabel color={tab === "old-dues" ? colors.primaryForeground : colors.foreground}>Old dues</BtnLabel>
          </ClayButton>
        </View>

        {tab === "current" ? (
          <>
            <ClayCard primary>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", color: colors.primaryForeground, opacity: 0.8 }}>
                Outstanding
              </Text>
              <Text style={{ marginTop: 8, fontFamily: "Baloo2_800ExtraBold", fontSize: 32, color: colors.primaryForeground }}>{inr(outstanding)}</Text>
              <Text style={{ marginTop: 4, color: colors.primaryForeground, opacity: 0.8 }}>
                Across {mine.filter((b) => b.status === "pending").length} bill(s)
              </Text>
            </ClayCard>
            {mine.length === 0 ? (
              <EmptyState icon={<Receipt size={24} color={colors.mutedForeground} />} title="No bills yet" body="Your monthly bills will appear here." />
            ) : (
              mine.map((bill) => (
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
                    {bill.status === "paid" && (
                      <ClayButton
                        variant="ghost"
                        style={{ marginTop: 12 }}
                        onPress={() => setPaidBillOpen(bill)}
                      >
                        <Receipt size={16} color={colors.foreground} />
                        <BtnLabel>View paid bill</BtnLabel>
                      </ClayButton>
                    )}
                  </ClayCard>
                </Pressable>
              ))
            )}
          </>
        ) : (
          <>
            <ClayCard>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
                <View>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, textTransform: "uppercase", color: colors.mutedForeground }}>Paid</Text>
                  <Text style={{ marginTop: 4, fontFamily: "Baloo2_800ExtraBold", fontSize: 32, color: colors.foreground }}>{inr(oldDuesBalance)}</Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>of accepted total</Text>
                </View>
              </View>
            </ClayCard>

            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground, marginTop: 24 }}>Outstanding</Text>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 24, color: colors.foreground }}>{inr(oldDuesBalance)}</Text>

            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground, marginTop: 24 }}>Your dues</Text>
            {oldDues.length === 0 ? (
              <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground, marginTop: 8 }}>
                No old dues
              </Text>
            ) : (
              oldDues.filter((d) => d.status === "proposed" || d.status === "accepted").map((due) => (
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
                                Payment bill OD-{p.receipt_no ?? p.id}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    )}
                  </ClayCard>
                </Pressable>
              ))
            )}

            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground, marginTop: 24 }}>Payment bills</Text>
            {tenantPaymentBills.length === 0 ? (
              <EmptyState icon={<Receipt size={24} color={colors.mutedForeground} />} title="No payment bills yet" body="Your old dues payment bills will appear here." />
            ) : (
              tenantPaymentBills.map(({ payment, due }) => (
                <Pressable key={payment.id} onPress={() => setReceiptOpen(payment)}>
                  <ClayCard style={{ marginBottom: 12 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <View>
                        <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>Payment bill OD-{payment.receipt_no ?? payment.id}</Text>
                        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, marginTop: 2 }}>
                          {due.description} · {formatDate(payment.created_at)}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={{ fontFamily: "Baloo2_800ExtraBold", color: colors.foreground }}>{inr(payment.amount)}</Text>
                      </View>
                    </View>
                  </ClayCard>
                </Pressable>
              ))
            )}
          </>
        )}
      </Screen>

      {receiptOpen && selectedDue && (
        <PaymentBill
          open={Boolean(receiptOpen)}
          onClose={() => setReceiptOpen(null)}
          payment={receiptOpen}
          due={selectedDue}
          buildingName={flat?.flat_number ? `${building?.name ?? ""} · Flat ${flat.flat_number}` : building?.name ?? ""}
          flatNumber={flat?.flat_number ?? ""}
          tenantName={tenant?.full_name ?? ""}
        />
      )}

      {paidBillOpen && (
        <PaidBill
          open={Boolean(paidBillOpen)}
          onClose={() => setPaidBillOpen(null)}
          bill={paidBillOpen}
          buildingName={flat?.flat_number ? `${building?.name ?? ""} · Flat ${flat.flat_number}` : building?.name ?? ""}
          flatNumber={flat?.flat_number ?? ""}
          tenantName={tenant?.full_name ?? ""}
        />
      )}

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

            {/* Reading correction section */}
            {liveSelected.status === "pending" && (
              <ClayCard inset style={{ marginTop: 12 }}>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground, marginBottom: 6 }}>
                  Reading Correction
                </Text>
                <ClayButton
                  size="lg"
                  onPress={async () => {
                    try {
                      const corrections = await db.getReadingCorrections(liveSelected!.id);
                      const pendingCorrection = corrections.find((c) => c.status === "pending");
                      if (pendingCorrection) {
                        let msg = `Reason: ${pendingCorrection.reason}\n`;
                        msg += `Status: ${pendingCorrection.status}\n`;
                        msg += `Requested: ${new Date(pendingCorrection.requested_at).toLocaleDateString()}\n`;
                        if (pendingCorrection.submitted_at) {
                          msg += `Submitted: ${new Date(pendingCorrection.submitted_at).toLocaleDateString()}\n`;
                        }
                        Alert.alert("Correction Request", msg);
                      } else {
                        Alert.alert("No correction", "No correction request found for this bill.");
                      }
                    } catch (e) {
                      Alert.alert("Error", e instanceof Error ? e.message : "Could not load correction details");
                    }
                  }}
                >
                  <Edit3 size={16} color={colors.foreground} />
                  <BtnLabel>View correction request</BtnLabel>
                </ClayButton>
                {liveSelected.is_locked && !liveSelected.is_immutable ? (
                  <>
                    <MeterPhotoPicker
                      photo={correctionPhoto}
                      onChange={setCorrectionPhoto}
                      disabled={submittingCorrection}
                      required
                    />
                    <ClayCard>
                      <ClayInput
                        label="Corrected meter reading (kWh)"
                        keyboardType="decimal-pad"
                        placeholder="Enter corrected reading"
                        value={correctionValue}
                        onChangeText={(v) => setCorrectionValue(v.replace(/[^0-9.]/g, ""))}
                      />
                    </ClayCard>
                    <ClayButton
                      variant="primary"
                      size="lg"
                      disabled={submittingCorrection || !correctionPhoto || !correctionValue}
                      onPress={submitCorrectedReading}
                    >
                      <Zap size={18} color={colors.primaryForeground} />
                      <BtnLabel color={colors.primaryForeground}>
                        {submittingCorrection ? "Submitting…" : "Submit Corrected Reading"}
                      </BtnLabel>
                    </ClayButton>
                  </>
                ) : null}
              </ClayCard>
            )}
            {liveSelected.status === "paid" && (
              <ClayButton
                variant="ghost"
                size="lg"
                onPress={() => setPaidBillOpen(liveSelected)}
              >
                <Receipt size={16} color={colors.foreground} />
                <BtnLabel>View paid bill</BtnLabel>
              </ClayButton>
            )}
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

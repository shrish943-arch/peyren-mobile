import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, AppStateStatus, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { CheckCircle2, Gauge, Lock, Receipt, Send, Wallet, AlertCircle, Zap, Clock, Calendar } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClayInput, EmptyState, IconWell, ScreenTitle } from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Bill, Building, Flat, Tenant, ReadingWindowStatus, OldDueWithPayments, OldDuePayment } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { currentMonthKey, inr, monthLabel, toBillMonth, formatDate } from "@/lib/format";
import { PaymentBill } from "@/components/old-dues/PaymentBill";
import { PaidBill } from "@/components/bills/PaidBill";

type Tab = "current" | "old-dues";

export default function BillingScreen() {
  const { colors } = useAppState();
  const { user } = useAuth();
  const month = currentMonthKey();
  const [tab, setTab] = useState<Tab>("current");
  const [bills, setBills] = useState<Bill[]>([]);
  const [flats, setFlats] = useState<Flat[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [buildingsByFlat, setBuildingsByFlat] = useState<Record<string, Building | null>>({});
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<Bill | null>(null);
  const [units, setUnits] = useState("");

  const [readingStatuses, setReadingStatuses] = useState<Record<string, ReadingWindowStatus>>({});
  const [refreshing, setRefreshing] = useState(false);

  // Old dues state
  const [oldDues, setOldDues] = useState<OldDueWithPayments[]>([]);
  const [tenancyTenants, setTenancyTenants] = useState<Record<string, Tenant | null>>({});
  const [tenancyFlats, setTenancyFlats] = useState<Record<string, Flat | null>>({});
  const [tenancyBuildings, setTenancyBuildings] = useState<Record<string, Building | null>>({});
  const [tenancyStatuses, setTenancyStatuses] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  const appStateRef = useRef<AppStateStatus | null>(null);
  const [receiptOpen, setReceiptOpen] = useState<OldDuePayment | null>(null);
  const [paidBillOpen, setPaidBillOpen] = useState<Bill | null>(null);
  const [recordDueId, setRecordDueId] = useState<string | null>(null);
  const [recordAmount, setRecordAmount] = useState("");
  const [recordDate, setRecordDate] = useState("");
  const [recordSaving, setRecordSaving] = useState(false);
  const [recordConfirmOpen, setRecordConfirmOpen] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (!user) return;
    if (!isRefresh) setLoading(true);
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

      // Load reading statuses for all occupied flats
      const occupiedFlats = allFlats.filter(f => f.status === "occupied");
      const statusMap: Record<string, ReadingWindowStatus> = {};
      await Promise.all(occupiedFlats.map(async (flat) => {
        try {
          const status = await db.getReadingWindowStatus(flat.id, toBillMonth(month));
          statusMap[flat.id] = status;
        } catch (e) {
          if (__DEV__) console.warn(e);
        }
      }));
      setReadingStatuses(statusMap);

      // Load old dues for ALL tenancies (active and moved-out) of this owner
      const tenancies = await db.getAllTenanciesForOwner(user.id);
      const allDues: OldDueWithPayments[] = [];
      const tenMap: Record<string, Tenant | null> = {};
      const flatMap: Record<string, Flat | null> = {};
      const bldMap: Record<string, Building | null> = {};
      const tenancyStatusMap: Record<string, string> = {};
      for (const t of tenancies) {
        try {
          const dues = await db.listOldDuesForTenancy(t.id);
          if (dues.length === 0) continue;
          allDues.push(...dues);
          const tenantRow = await db.getTenant(t.tenant_id);
          tenMap[t.id] = tenantRow ?? null;
          tenancyStatusMap[t.id] = t.status;
          if (t.flat_id) {
            const f = await db.getFlat(t.flat_id);
            flatMap[t.id] = f ?? null;
            if (f) {
              const b = await db.buildingOfFlat(f.id);
              bldMap[t.id] = b ?? null;
            } else {
              bldMap[t.id] = null;
            }
          } else {
            flatMap[t.id] = null;
            bldMap[t.id] = null;
          }
        } catch (e) {
          if (__DEV__) console.warn(e);
        }
      }
      setOldDues(allDues);
      setTenancyTenants(tenMap);
      setTenancyFlats(flatMap);
      setTenancyBuildings(bldMap);
      setTenancyStatuses(tenancyStatusMap);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to load billing data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, month]);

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

  const handleRecordPayment = async (dueId: string) => {
    const due = oldDues.find((d) => d.id === dueId);
    if (!due) return;
    const amount = Number(recordAmount);
    const balance = due.amount - due.amount_paid;
    if (!Number.isFinite(amount) || amount <= 0) {
      setRecordError("Enter a valid amount greater than 0.");
      return;
    }
    if (amount > balance) {
      setRecordError(`Amount cannot exceed the balance of ${inr(balance)}.`);
      return;
    }
    const paidOn = recordDate;
    if (!paidOn || !/^\d{2}\/\d{2}\/\d{4}$/.test(paidOn)) {
      setRecordError("Enter a valid date (DD/MM/YYYY).");
      return;
    }
    const [dd, mm, yyyy] = paidOn.split("/").map(Number);
    const paidDate = new Date(yyyy, mm - 1, dd);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (isNaN(paidDate.getTime()) || paidDate > today) {
      setRecordError("Date cannot be invalid or in the future.");
      return;
    }
    const paidOnIso = `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    setRecordConfirmOpen(true);
  };

  const confirmRecordPayment = async () => {
    if (!recordDueId) return;
    const due = oldDues.find((d) => d.id === recordDueId);
    if (!due) return;
    const amount = Number(recordAmount);
    const balance = due.amount - due.amount_paid;
    if (!Number.isFinite(amount) || amount <= 0) {
      setRecordError("Enter a valid amount greater than 0.");
      return;
    }
    if (amount > balance) {
      setRecordError(`Amount cannot exceed the balance of ${inr(balance)}.`);
      return;
    }
    const paidOn = recordDate;
    if (!paidOn || !/^\d{2}\/\d{2}\/\d{4}$/.test(paidOn)) {
      setRecordError("Enter a valid date (DD/MM/YYYY).");
      return;
    }
    const [dd, mm, yyyy] = paidOn.split("/").map(Number);
    const paidDate = new Date(yyyy, mm - 1, dd);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (isNaN(paidDate.getTime()) || paidDate > today) {
      setRecordError("Date cannot be invalid or in the future.");
      return;
    }
    const paidOnIso = `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    setRecordSaving(true);
    try {
      await db.recordOldDuePayment({ dueId: recordDueId, amount, paidOn: paidOnIso });
      await load();
      setRecordDueId(null);
      setRecordAmount("");
      setRecordDate("");
      setRecordConfirmOpen(false);
      setRecordError(null);
    } catch (e) {
      setRecordError(e instanceof Error ? e.message : "Failed to record payment.");
    } finally {
      setRecordSaving(false);
    }
  };

  const liveActive = active ? bills.find((b) => b.id === active.id) ?? active : null;
  const collected = bills.filter((b) => b.status === "paid").reduce((a, b) => a + b.total_amount, 0);
  const total = bills.reduce((a, b) => a + b.total_amount, 0);
  const pct = total === 0 ? 0 : Math.round((collected / total) * 100);

  const flatById = useMemo(() => Object.fromEntries(flats.map((f) => [f.id, f])), [flats]);

  // Old dues aggregates (accepted dues only)
  const acceptedDues = oldDues.filter((d) => d.status === "accepted");
  const oldDuesBilled = acceptedDues.reduce((a, d) => a + d.amount, 0);
  const oldDuesCollected = acceptedDues.reduce((a, d) => a + d.amount_paid, 0);
  const oldDuesPct = oldDuesBilled === 0 ? 0 : Math.round((oldDuesCollected / oldDuesBilled) * 100);

  // Tenants with old dues balance (accepted dues with outstanding)
  const tenantsWithBalance = useMemo(() => {
    const byTenancy: Record<string, { tenancyId: string; tenant: Tenant | null; flat: Flat | null; building: Building | null; status: string; balance: number; dues: OldDueWithPayments[] }> = {};
    for (const d of acceptedDues) {
      const existing = byTenancy[d.tenancy_id];
      const balance = d.amount - d.amount_paid;
      if (existing) {
        existing.balance += balance;
        existing.dues.push(d);
      } else {
        byTenancy[d.tenancy_id] = {
          tenancyId: d.tenancy_id,
          tenant: tenancyTenants[d.tenancy_id] ?? null,
          flat: tenancyFlats[d.tenancy_id] ?? null,
          building: tenancyBuildings[d.tenancy_id] ?? null,
          status: tenancyStatuses[d.tenancy_id] ?? "",
          balance,
          dues: [d],
        };
      }
    }
    return Object.values(byTenancy).filter((t) => t.balance > 0);
  }, [acceptedDues, tenancyTenants, tenancyFlats, tenancyBuildings, tenancyStatuses]);

  const selectedDue = useMemo(() => {
    if (!receiptOpen) return null;
    return oldDues.find((d) => d.payments.some((p) => p.id === receiptOpen.id)) ?? null;
  }, [receiptOpen, oldDues]);

  // All payment bills across old dues, newest first
  const allPaymentBills = useMemo(() => {
    const items: { payment: OldDuePayment; due: OldDueWithPayments; tenantName: string; flatNumber: string; buildingName: string }[] = [];
    for (const d of oldDues) {
      for (const p of d.payments) {
        items.push({
          payment: p,
          due: d,
          tenantName: tenancyTenants[d.tenancy_id]?.full_name ?? "",
          flatNumber: tenancyFlats[d.tenancy_id]?.flat_number ?? "",
          buildingName: tenancyBuildings[d.tenancy_id]?.name ?? "",
        });
      }
    }
    return items.sort(
      (a, b) => new Date(b.payment.created_at).getTime() - new Date(a.payment.created_at).getTime(),
    );
  }, [oldDues, tenancyTenants, tenancyFlats, tenancyBuildings]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center", padding: 16 }}>
        <Text style={{ fontFamily: "Nunito_500Medium", color: "#E11D48", textAlign: "center" }}>
          {loadError}
        </Text>
        <ClayButton variant="primary" size="lg" style={{ marginTop: 16 }} onPress={() => { setLoadError(null); void load(true); }}>
          <BtnLabel>Retry</BtnLabel>
        </ClayButton>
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
      <TopBar title="Billing" subtitle={monthLabel(month)} />
      <Screen>
        <ScreenTitle title="Billing" subtitle={`${monthLabel(month)} cycle`} />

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
                const readingStatus = readingStatuses[flat?.id ?? ""];
                
                const getReadingStatusDisplay = () => {
                  if (!readingStatus) return null;
                  switch (readingStatus.status) {
                    case "before_window":
                      return { icon: Calendar, color: colors.primary, label: "Waiting for reading", tone: "accent" as const };
                    case "window_open":
                      return { icon: Zap, color: colors.success, label: "Reading window open", tone: "success" as const };
                    case "grace_period":
                      return { icon: Clock, color: colors.warning, label: "Grace period", tone: "warning" as const };
                    case "submitted":
                      return { icon: CheckCircle2, color: colors.success, label: "Reading submitted", tone: "success" as const };
                    case "missed":
                    case "closed":
                      return { icon: AlertCircle, color: "#E11D48", label: "Reading missed", tone: "warning" as const };
                    default:
                      return null;
                  }
                };
                
                const readingDisplay = getReadingStatusDisplay();
                const isCarriedForward = b.billing_months_covered && b.billing_months_covered.length > 1;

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
                        {readingDisplay && (
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
                            <readingDisplay.icon size={12} color={readingDisplay.color} />
                            <ClayBadge tone={readingDisplay.tone}>{readingDisplay.label}</ClayBadge>
                          </View>
                        )}
                        {isCarriedForward && (
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
                            <Zap size={12} color={colors.primary} />
                            <ClayBadge tone="accent">Electricity carried forward</ClayBadge>
                          </View>
                        )}
                        {b.electricity_charge === 0 && b.units === 0 && b.units !== undefined && (
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
                            <AlertCircle size={12} color="#E11D48" />
                            <ClayBadge tone="warning">Reading missed — rent only</ClayBadge>
                          </View>
                        )}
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
                      {done ? (
                        <ClayButton
                          variant="ghost"
                          style={{ flex: 1 }}
                          onPress={() => setPaidBillOpen(b)}
                        >
                          <Receipt size={16} color={colors.foreground} />
                          <BtnLabel>View paid bill</BtnLabel>
                        </ClayButton>
                      ) : (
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
          </>
        ) : (
          <>
            <ClayCard>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
                <View>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, textTransform: "uppercase", color: colors.mutedForeground }}>Collected</Text>
                  <Text style={{ marginTop: 4, fontFamily: "Baloo2_800ExtraBold", fontSize: 32, color: colors.foreground }}>{inr(oldDuesCollected)}</Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>of {inr(oldDuesBilled)} billed</Text>
                </View>
                <ClayBadge tone={oldDuesPct === 100 ? "success" : "accent"}>{oldDuesPct}%</ClayBadge>
              </View>
              <View style={{ marginTop: 16, height: 12, borderRadius: 999, backgroundColor: colors.muted, overflow: "hidden" }}>
                <View style={{ width: `${oldDuesPct}%`, height: "100%", backgroundColor: colors.primary, borderRadius: 999 }} />
              </View>
            </ClayCard>

            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground, marginTop: 24 }}>Tenants with outstanding balance</Text>
            {tenantsWithBalance.length === 0 ? (
              <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground, marginTop: 8 }}>
                No outstanding old dues
              </Text>
            ) : (
              tenantsWithBalance.map((t) => {
                const isMovedOut = t.status === "ended" || Boolean(t.status && t.status !== "active");
                const displayName = t.tenant?.full_name ?? "Former tenant";
                return (
                  <ClayCard key={t.tenancyId} style={{ marginBottom: 12 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <View>
                        <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>
                          {displayName} · Flat {t.flat?.flat_number ?? "—"}
                        </Text>
                        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, marginTop: 2 }}>
                          {t.building?.name ?? ""} {isMovedOut ? "· Moved out" : ""}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={{ fontFamily: "Baloo2_800ExtraBold", color: colors.foreground }}>{inr(t.balance)}</Text>
                      </View>
                    </View>
                    {t.dues.map((d) => (
                      <View key={d.id} style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.muted + "33" }}>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                          <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>{formatDate(d.created_at)}</Text>
                          <Text style={{ fontFamily: "Baloo2_800ExtraBold", color: colors.foreground }}>{inr(d.amount - d.amount_paid)}</Text>
                        </View>
                      </View>
                    ))}
                  </ClayCard>
                );
              })
            )}

            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground, marginTop: 24 }}>Payment bills</Text>
            {allPaymentBills.length === 0 ? (
              <EmptyState icon={<Receipt size={24} color={colors.mutedForeground} />} title="No payment bills yet" body="Record payments against old dues to generate payment bills." />
            ) : (
              allPaymentBills.map((item) => (
                <Pressable key={item.payment.id} onPress={() => setReceiptOpen(item.payment)}>
                  <ClayCard style={{ marginBottom: 12 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <View>
                        <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>Payment bill OD-{item.payment.receipt_no ?? item.payment.id}</Text>
                        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, marginTop: 2 }}>
                          {item.due.description} · {formatDate(item.payment.created_at)}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <Text style={{ fontFamily: "Baloo2_800ExtraBold", color: colors.foreground }}>{inr(item.payment.amount)}</Text>
                      </View>
                    </View>
                  </ClayCard>
                </Pressable>
              ))
            )}

            {recordDueId && (
              <ClayCard style={{ marginTop: 24 }}>
                <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground, marginBottom: 12 }}>
                  Record amount received
                </Text>
                {recordError && (
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: "#E11D48", marginBottom: 8 }}>
                    {recordError}
                  </Text>
                )}
                <ClayInput
                  label="Amount received"
                  keyboardType="number-pad"
                  value={recordAmount}
                  onChangeText={setRecordAmount}
                  editable={!recordSaving}
                  error={recordError ? "Enter a valid amount" : undefined}
                />
                <ClayInput
                  label="Date of payment (DD/MM/YYYY)"
                  value={recordDate}
                  onChangeText={setRecordDate}
                  editable={!recordSaving}
                  error={recordError ? "Enter a valid date" : undefined}
                />
                <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                  <ClayButton
                    variant="ghost"
                    size="lg"
                    style={{ flex: 1 }}
                    disabled={recordSaving}
                    onPress={() => {
                      setRecordDueId(null);
                      setRecordAmount("");
                      setRecordDate("");
                      setRecordError(null);
                    }}
                  >
                    <BtnLabel>Cancel</BtnLabel>
                  </ClayButton>
                  <ClayButton
                    variant="primary"
                    size="lg"
                    style={{ flex: 1 }}
                    disabled={recordSaving || !recordDueId}
                    onPress={() => {
                      if (recordDueId) handleRecordPayment(recordDueId);
                    }}
                  >
                    <BtnLabel color={colors.primaryForeground}>{recordSaving ? "Recording…" : "Confirm"}</BtnLabel>
                  </ClayButton>
                </View>
              </ClayCard>
            )}
          </>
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
            
            {liveActive.electricity_charge === 0 && liveActive.units === 0 && liveActive.units !== undefined ? (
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
                <SheetRow label={`Electricity (${liveActive.units ?? 0} units)`} value={inr(liveActive.electricity_charge)} />
                <SheetRow label="Rate per unit" value={inr(buildingsByFlat[liveActive.flat_id]?.rate_per_unit ?? 0)} />
                {(liveActive.billing_months_covered && liveActive.billing_months_covered.length > 1) && (
                  <ClayCard style={{ backgroundColor: colors.primary + "10", borderColor: colors.primary + "40" }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <Zap size={16} color={colors.primary} />
                      <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.primary }}>
                        Combined electricity charge
                      </Text>
                    </View>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.foreground }}>
                      This electricity charge covers: {liveActive.billing_months_covered.join(" + ")}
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
                <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>{inr(liveActive.total_amount)}</Text>
              </View>
            </ClayCard>
            <ClayInput label="Meter units" keyboardType="number-pad" value={units} onChangeText={setUnits} editable={!liveActive.is_locked} />
            {liveActive.is_locked ? (
          <>
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>This bill is locked — reading already published.</Text>
            {!liveActive.is_immutable && (
              <ClayButton
                variant="ghost"
                size="lg"
                onPress={async () => {
                  const reason = prompt("Reason for correction request:");
                  if (!reason) return;
                  try {
                    await db.requestReadingCorrection(liveActive.id, reason);
                    await load();
                  } catch (e) {
                    Alert.alert("Request failed", e instanceof Error ? e.message : "Try again");
                  }
                }}
              >
                <BtnLabel>Request reading correction</BtnLabel>
              </ClayButton>
            )}
          </>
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
            
        {/* Reading corrections history */}
        {liveActive.is_locked && (
          <ClayButton
            variant="ghost"
            size="sm"
            onPress={async () => {
              try {
                const corrections = await db.getReadingCorrections(liveActive.id);
                if (corrections.length === 0) {
                  Alert.alert("No corrections", "No reading corrections found for this bill.");
                  return;
                }
                let msg = "Reading Corrections:\n\n";
                corrections.forEach((c, i) => {
                  msg += `${i + 1}. ${c.reason}\n   Status: ${c.status}\n   Requested: ${new Date(c.requested_at).toLocaleDateString()}\n\n`;
                });
                Alert.alert("Correction History", msg);
              } catch (e) {
                Alert.alert("Error", e instanceof Error ? e.message : "Could not load corrections");
              }
            }}
          >
            <BtnLabel>View correction history</BtnLabel>
          </ClayButton>
        )}
            
            <ClayButton variant="primary" size="lg" onPress={() => setActive(null)}>
              <Send size={18} color={colors.primaryForeground} />
              <BtnLabel color={colors.primaryForeground}>Close</BtnLabel>
            </ClayButton>
          </View>
        ) : null}
      </ClaySheet>

      {receiptOpen && selectedDue && (
        <PaymentBill
          open={true}
          onClose={() => setReceiptOpen(null)}
          payment={receiptOpen}
          due={selectedDue}
          buildingName={tenancyBuildings[selectedDue.tenancy_id]?.name ?? ""}
          flatNumber={tenancyFlats[selectedDue.tenancy_id]?.flat_number ?? ""}
          tenantName={tenancyTenants[selectedDue.tenancy_id]?.full_name ?? ""}
        />
      )}

      {paidBillOpen && (
        <PaidBill
          open={Boolean(paidBillOpen)}
          onClose={() => setPaidBillOpen(null)}
          bill={paidBillOpen}
          buildingName={buildingsByFlat[paidBillOpen.flat_id ?? ""]?.name ?? ""}
          flatNumber={flatById[paidBillOpen.flat_id ?? ""]?.flat_number ?? ""}
          tenantName={tenants.find((t) => t.id === paidBillOpen.tenant_id)?.full_name ?? ""}
        />
      )}

      {recordConfirmOpen && (
        <ClaySheet
          open={recordConfirmOpen}
          onClose={() => setRecordConfirmOpen(false)}
          title="Confirm payment"
          subtitle="Review before saving"
        >
          <View style={{ gap: 14 }}>
            <SheetRow label="Amount received" value={inr(Number(recordAmount))} />
            <SheetRow label="Date of payment" value={recordDate} />
            {recordError && <SheetRow label="Error" value={recordError} />}
            <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
              <ClayButton variant="ghost" size="lg" style={{ flex: 1 }} onPress={() => setRecordConfirmOpen(false)}>
                <BtnLabel>Go back</BtnLabel>
              </ClayButton>
              <ClayButton variant="primary" size="lg" style={{ flex: 1 }} disabled={recordSaving} onPress={confirmRecordPayment}>
                <BtnLabel color={colors.primaryForeground}>{recordSaving ? "Recording…" : "Confirm"}</BtnLabel>
              </ClayButton>
            </View>
          </View>
        </ClaySheet>
      )}
    </ScrollView>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, AppStateStatus, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, Briefcase, FileText, Mail, Maximize2, MessageCircle, Phone, Receipt } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClayInput, ClaySurface, IconWell } from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { Screen } from "@/components/clay/shell";
import { GovernmentIdViewer } from "@/components/documents/GovernmentIdViewer";
import { InitialBaselineCard } from "@/components/tenant/InitialBaselineCard";
import { BaselineFullScreenViewer } from "@/components/tenant/BaselineFullScreenViewer";
import { PaymentBill } from "@/components/old-dues/PaymentBill";
import type { Bill, Building, ElectricityMeter, Flat, OldDuePayment, OldDueWithPayments, Tenant } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import * as db from "@/lib/db";
import { createGovernmentIdSignedUrl, isPdfGovernmentId } from "@/lib/government-id";
import { formatDate, inr, monthShort } from "@/lib/format";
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
  const [govtIdPath, setGovtIdPath] = useState<string | null>(null);
  const [govtIdUrl, setGovtIdUrl] = useState<string | null>(null);
  const [govtIdLoading, setGovtIdLoading] = useState(true);
  const [govtIdError, setGovtIdError] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [baselineReading, setBaselineReading] = useState<ElectricityMeter | null>(null);
  const [baselineLoading, setBaselineLoading] = useState(true);
  const [baselineFullScreenOpen, setBaselineFullScreenOpen] = useState(false);

  // Old dues state
  const [oldDues, setOldDues] = useState<OldDueWithPayments[]>([]);
  const [oldDuesLoading, setOldDuesLoading] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addAmount, setAddAmount] = useState("");
  const [addDescription, setAddDescription] = useState("");
  const [addSaving, setAddSaving] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [cancelDueId, setCancelDueId] = useState<string | null>(null);
  const [cancelSaving, setCancelSaving] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [recordDueId, setRecordDueId] = useState<string | null>(null);
  const [recordAmount, setRecordAmount] = useState("");
  const [recordDate, setRecordDate] = useState("");
  const [recordSaving, setRecordSaving] = useState(false);
  const [recordConfirmOpen, setRecordConfirmOpen] = useState(false);
  const [moveOutConfirmOpen, setMoveOutConfirmOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState<OldDuePayment | null>(null);

  const selectedDue = useMemo(() => {
    if (!receiptOpen) return null;
    return oldDues.find((d) => d.payments.some((p) => p.id === receiptOpen.id)) ?? null;
  }, [receiptOpen, oldDues]);
  const appStateRef = useRef<AppStateStatus | null>(null);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setGovtIdLoading(true);
    setViewerOpen(false);
    setGovtIdPath(null);
    setGovtIdUrl(null);
    setGovtIdError(null);
    try {
      const t = await db.getTenant(tenantId);
      setTenant(t);
      if (!t) return;
      if (t.flat_id) {
        setFlat(await db.getFlat(t.flat_id));
        setBuilding(await db.buildingOfFlat(t.flat_id));
      }

      try {
        const joinRequest = await db.latestJoinForAuth(t.auth_user_id);
        const path = joinRequest?.govt_id_url ?? "";
        if (path) {
          setGovtIdPath(path);
          setGovtIdUrl(await createGovernmentIdSignedUrl(path));
        }
      } catch (e) {
        setGovtIdError(e instanceof Error ? e.message : "Could not load the tenant's ID.");
      } finally {
        setGovtIdLoading(false);
      }

      setPayments(await db.billsOfTenant(t.id));

      try {
        const tenancy = await db.getActiveTenancyForTenant(t.id);
        if (tenancy) {
          const initial = await db.getInitialReadingForTenancy(tenancy.id);
          setBaselineReading(initial);
        }
      } catch (e) {
        if (__DEV__) console.warn(e);
      } finally {
        setBaselineLoading(false);
      }

      // Load old dues for the tenant's active tenancy
      try {
        const tenancy = await db.getActiveTenancyForTenant(t.id);
        if (tenancy) {
          setOldDuesLoading(true);
          const dues = await db.listOldDuesForTenancy(tenancy.id);
          setOldDues(dues);
        } else {
          setOldDues([]);
        }
      } catch (e) {
        if (__DEV__) console.warn(e);
        setOldDues([]);
      } finally {
        setOldDuesLoading(false);
      }
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoading(false);
      setGovtIdLoading(false);
    }
  }, [tenantId]);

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

  const openGovernmentId = () => {
    if (govtIdUrl) setViewerOpen(true);
  };

  // ── Old dues helpers ─────────────────────────────────────

  const oldDuesBalance = useMemo(
    () =>
      oldDues
        .filter((d) => d.status === "accepted")
        .reduce((a, d) => a + d.amount - d.amount_paid, 0),
    [oldDues],
  );

  const proposedCount = useMemo(
    () => oldDues.filter((d) => d.status === "proposed").length,
    [oldDues],
  );

  const hasBlockingDues = oldDuesBalance > 0 || proposedCount > 0;

  const handleAddOldDue = async () => {
    if (!tenant) return;
    const amount = Number(addAmount);
    const description = addDescription.trim();
    if (!Number.isFinite(amount) || amount <= 0) {
      setAddError("Enter a valid amount greater than 0.");
      return;
    }
    if (description.length < 3) {
      setAddError("Description must be at least 3 characters.");
      return;
    }
    const tenancy = await db.getActiveTenancyForTenant(tenant.id);
    if (!tenancy) {
      setAddError("No active tenancy for this tenant.");
      return;
    }
    setAddError(null);
    setAddSaving(true);
    try {
      await db.proposeOldDue({ tenancyId: tenancy.id, amount, description });
      setAddAmount("");
      setAddDescription("");
      setAddOpen(false);
      const dues = await db.listOldDuesForTenancy(tenancy.id);
      setOldDues(dues);
    } catch (e) {
      setAddError(e instanceof Error ? e.message : "Failed to add old due.");
    } finally {
      setAddSaving(false);
    }
  };

  const handleCancelOldDue = async (dueId: string) => {
    if (!tenant) return;
    setCancelDueId(dueId);
    setCancelSaving(true);
    try {
      await db.cancelOldDue(dueId);
      const tenancy = await db.getActiveTenancyForTenant(tenant.id);
      if (tenancy) {
        const dues = await db.listOldDuesForTenancy(tenancy.id);
        setOldDues(dues);
      }
    } catch (e) {
      setAddError(e instanceof Error ? e.message : "Cancel failed");
    } finally {
      setCancelSaving(false);
      setCancelDueId(null);
    }
  };

  const handleRecordPayment = async (dueId: string) => {
    if (!tenant) return;
    const due = oldDues.find((d) => d.id === dueId);
    if (!due) return;
    const amount = Number(recordAmount);
    const balance = due.amount - due.amount_paid;
    if (!Number.isFinite(amount) || amount <= 0) {
      setAddError("Enter a valid amount greater than 0.");
      return;
    }
    if (amount > balance) {
      setAddError(`Amount cannot exceed the balance of ${inr(balance)}.`);
      return;
    }
    const paidOn = recordDate;
    if (!paidOn || !/^\d{2}\/\d{2}\/\d{4}$/.test(paidOn)) {
      setAddError("Enter a valid date (DD/MM/YYYY).");
      return;
    }
    const [dd, mm, yyyy] = paidOn.split("/").map(Number);
    const paidDate = new Date(yyyy, mm - 1, dd);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (isNaN(paidDate.getTime()) || paidDate > today) {
      setAddError("Date cannot be invalid or in the future.");
      return;
    }
    const paidOnIso = `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    setRecordDueId(null);
    setRecordConfirmOpen(true);
  };

  const confirmRecordPayment = async () => {
    if (!tenant || !recordDueId) return;
    const due = oldDues.find((d) => d.id === recordDueId);
    if (!due) return;
    const amount = Number(recordAmount);
    const balance = due.amount - due.amount_paid;
    if (!Number.isFinite(amount) || amount <= 0) {
      setAddError("Enter a valid amount greater than 0.");
      return;
    }
    if (amount > balance) {
      setAddError(`Amount cannot exceed the balance of ${inr(balance)}.`);
      return;
    }
    const paidOn = recordDate;
    if (!paidOn || !/^\d{2}\/\d{2}\/\d{4}$/.test(paidOn)) {
      setAddError("Enter a valid date (DD/MM/YYYY).");
      return;
    }
    const [dd, mm, yyyy] = paidOn.split("/").map(Number);
    const paidDate = new Date(yyyy, mm - 1, dd);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (isNaN(paidDate.getTime()) || paidDate > today) {
      setAddError("Date cannot be invalid or in the future.");
      return;
    }
    const paidOnIso = `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    setRecordSaving(true);
    try {
      await db.recordOldDuePayment({ dueId: recordDueId, amount, paidOn: paidOnIso });
      const tenancy = await db.getActiveTenancyForTenant(tenant.id);
      if (tenancy) {
        const dues = await db.listOldDuesForTenancy(tenancy.id);
        setOldDues(dues);
        // Find the newly recorded payment and open its payment bill
        const newPayment = dues
          .flatMap((d) => d.payments.map((p) => ({ due: d, payment: p })))
          .find((x) => x.payment.amount === amount && x.payment.paid_on === paidOnIso);
        if (newPayment) {
          setReceiptOpen(newPayment.payment);
        }
      }
      setRecordDueId(null);
      setRecordAmount("");
      setRecordDate("");
      setRecordConfirmOpen(false);
    } catch (e) {
      setAddError(e instanceof Error ? e.message : "Record payment failed");
    } finally {
      setRecordSaving(false);
    }
  };

  const handleRequestMoveOut = async () => {
    if (!tenant) return;
    if (hasBlockingDues) {
      setMoveOutConfirmOpen(true);
      return;
    }
    // No blocking dues; proceed directly.
    const tenancy = await db.getActiveTenancyForTenant(tenant.id);
    if (!tenancy) {
      Alert.alert("No active tenancy", "Could not find an active tenancy for this tenant.");
      return;
    }
    const moveOutRequest = await db.pendingMoveOutForAuth(tenant.auth_user_id);
    if (!moveOutRequest) {
      Alert.alert("No move-out request", "Could not find a pending move-out request for this tenant.");
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    try {
      await db.ownerMoveOutTenancy({
        tenancyId: tenancy.id,
        moveOutDate: today,
        joinRequestId: moveOutRequest.id,
      });
      await load();
      router.push("/owner/requests");
    } catch (e) {
      Alert.alert("Move-out failed", e instanceof Error ? e.message : "Try again");
    }
  };

  const handleConfirmMoveOut = async () => {
    if (!tenant) return;
    setMoveOutConfirmOpen(false);
    const tenancy = await db.getActiveTenancyForTenant(tenant.id);
    if (!tenancy) {
      Alert.alert("No active tenancy", "Could not find an active tenancy for this tenant.");
      return;
    }
    const moveOutRequest = await db.pendingMoveOutForAuth(tenant.auth_user_id);
    if (!moveOutRequest) {
      Alert.alert("No move-out request", "Could not find a pending move-out request for this tenant.");
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    try {
      await db.ownerMoveOutTenancy({
        tenancyId: tenancy.id,
        moveOutDate: today,
        joinRequestId: moveOutRequest.id,
      });
      await load();
      router.push("/owner/requests");
    } catch (e) {
      Alert.alert("Move-out failed", e instanceof Error ? e.message : "Try again");
    }
  };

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
              <Text style={{ marginTop: 4, fontFamily: "Baloo2_800ExtraBold", fontSize: 20, color: colors.foreground }}>{formatDate(tenant.created_at)}</Text>
            </ClayCard>
          </View>
        </View>
        <ClayCard style={{ gap: 12 }}>
          <Contact icon={<Phone size={16} color={colors.mutedForeground} />} label={tenant.phone} />
          <Contact icon={<Mail size={16} color={colors.mutedForeground} />} label={tenant.email} />
          <Contact icon={<Briefcase size={16} color={colors.mutedForeground} />} label={tenant.profession} />
        </ClayCard>

        <ClayCard style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <FileText size={18} color={colors.primary} />
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Government ID</Text>
          </View>
          {govtIdLoading ? (
            <View style={{ alignItems: "center", gap: 8, paddingVertical: 20 }}>
              <ActivityIndicator color={colors.primary} />
              <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Loading secure ID preview…</Text>
            </View>
          ) : govtIdError ? (
            <>
              <ClaySurface surface="inset" radius={16} style={{ padding: 14 }}>
                <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 13, lineHeight: 20, color: colors.destructive }}>
                  {govtIdError}
                </Text>
              </ClaySurface>
              {govtIdUrl ? (
                <ClayButton size="lg" onPress={openGovernmentId}>
                  <Maximize2 size={16} color={colors.foreground} />
                  <BtnLabel>Retry ID viewer</BtnLabel>
                </ClayButton>
              ) : null}
            </>
          ) : govtIdUrl ? (
            <>
              {isPdfGovernmentId(govtIdPath ?? "") ? (
                <ClaySurface surface="inset" radius={16} style={{ padding: 20, alignItems: "center", gap: 8 }}>
                  <FileText size={32} color={colors.primary} />
                  <Text style={{ fontFamily: "Nunito_700Bold", color: colors.foreground }}>Government ID · PDF</Text>
                </ClaySurface>
              ) : (
                <Pressable onPress={openGovernmentId}>
                  <Image
                    source={{ uri: govtIdUrl }}
                    accessibilityLabel={`Government ID uploaded by ${tenant.full_name}`}
                    onError={() => setGovtIdError("The ID image could not be displayed. Use “View full-size ID” to retry.")}
                    resizeMode="contain"
                    style={{ width: "100%", height: 240, borderRadius: 16, backgroundColor: colors.muted }}
                  />
                </Pressable>
              )}
              <ClayButton size="lg" onPress={openGovernmentId}>
                <Maximize2 size={16} color={colors.foreground} />
                <BtnLabel>{isPdfGovernmentId(govtIdPath ?? "") ? "View ID PDF" : "View full-size ID"}</BtnLabel>
              </ClayButton>
            </>
          ) : (
            <ClaySurface surface="inset" radius={16} style={{ padding: 20, alignItems: "center", gap: 8 }}>
              <FileText size={24} color={colors.mutedForeground} />
              <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>No ID document uploaded</Text>
            </ClaySurface>
          )}
        </ClayCard>

        <InitialBaselineCard
          reading={baselineReading}
          onPress={() => setBaselineFullScreenOpen(true)}
        />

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

        {/* Old dues section */}
        <ClayCard style={{ marginTop: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Old dues</Text>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 18, color: colors.primary }}>
              {inr(oldDuesBalance)}
            </Text>
          </View>
          {oldDuesLoading ? (
            <View style={{ alignItems: "center", gap: 8, paddingVertical: 20 }}>
              <ActivityIndicator color={colors.primary} />
              <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Loading old dues…</Text>
            </View>
          ) : oldDues.length === 0 ? (
            <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground, textAlign: "center" }}>
              No old dues
            </Text>
          ) : (
            <>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.mutedForeground, marginBottom: 8 }}>
                Active dues
              </Text>
              {oldDues.filter((d) => d.status === "proposed" || d.status === "accepted").map((due) => (
                <ClayCard key={due.id} style={{ gap: 10 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <View>
                      <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{due.description}</Text>
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, marginTop: 2 }}>
                        {formatDate(due.created_at)}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>
                        {inr(due.amount - due.amount_paid)} / {inr(due.amount)}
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
                  <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                      Paid: {inr(due.amount_paid)}
                    </Text>
                  </View>
                  {due.payments.length > 0 && (
                    <View style={{ marginTop: 6 }}>
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground }}>
                        Payments:
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                        {due.payments.map((p, i) => (
                          <Pressable
                            key={p.id}
                            onPress={() => setReceiptOpen(p)}
                          >
                            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.primary, textDecorationLine: "underline" }}>
                              Payment bill OD-{p.receipt_no ?? p.id}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                    {due.amount_paid === 0 && (
                      <ClayButton
                        variant="danger"
                        size="sm"
                        disabled={cancelSaving || cancelDueId === due.id}
                        onPress={() => {
                          setCancelDueId(due.id);
                          setCancelConfirmOpen(true);
                        }}
                      >
                        <BtnLabel color={colors.destructive}>Cancel</BtnLabel>
                      </ClayButton>
                    )}
                    {due.status === "accepted" && due.amount - due.amount_paid > 0 && (
                      <ClayButton
                        variant="primary"
                        size="sm"
                        disabled={recordSaving || recordDueId === due.id}
                        onPress={() => {
                          const today = new Date();
                          setRecordDate(`${String(today.getDate()).padStart(2, "0")}/${String(today.getMonth() + 1).padStart(2, "0")}/${today.getFullYear()}`);
                          setRecordDueId(due.id);
                          setRecordAmount("");
                          setAddError(null);
                        }}
                      >
                        <BtnLabel color={colors.primaryForeground}>Record amount received</BtnLabel>
                      </ClayButton>
                    )}
                  </View>
                </ClayCard>
              ))}
            </>
          )}
          {tenant.flat_id && !oldDues.some((d) => d.status === "accepted") && (
            <ClayButton
              variant="primary"
              size="lg"
              disabled={addSaving}
              onPress={() => {
                setAddOpen(true);
                setAddAmount("");
                setAddDescription("");
                setAddError(null);
              }}
            >
              <BtnLabel color={colors.primaryForeground}>{addSaving ? "Adding…" : "Add old dues"}</BtnLabel>
            </ClayButton>
          )}
          {!tenant.flat_id && (
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, textAlign: "center" }}>
              Add old dues once the tenant has an active flat.
            </Text>
          )}
        </ClayCard>

        <ClayButton variant="primary" size="lg" onPress={handleRequestMoveOut}>
          <MessageCircle size={18} color={colors.primaryForeground} />
          <BtnLabel color={colors.primaryForeground}>
            {hasBlockingDues ? "Request move-out (dues remain)" : "Request move-out"}
          </BtnLabel>
        </ClayButton>
        <ClayButton variant="primary" size="lg" onPress={() => router.push("/owner/messages")}>
          <MessageCircle size={18} color={colors.primaryForeground} />
          <BtnLabel color={colors.primaryForeground}>Message {tenant.full_name.split(" ")[0]}</BtnLabel>
        </ClayButton>
      </Screen>
      <GovernmentIdViewer
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
        url={govtIdUrl}
        isPdf={isPdfGovernmentId(govtIdPath ?? "")}
        title={`${tenant.full_name} · ID`}
      />
      <BaselineFullScreenViewer
        open={baselineFullScreenOpen}
        onClose={() => setBaselineFullScreenOpen(false)}
        photoUrl={baselineReading?.reading_photo_url ?? null}
        reading={baselineReading}
      />

      {/* Add old dues modal */}
      <ClaySheet
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          setAddAmount("");
          setAddDescription("");
          setAddError(null);
        }}
        title="Add old due"
        subtitle="Money owed from before monthly billing started in Peyren"
      >
        <View style={{ gap: 14 }}>
          <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.destructive }}>
            Only add money owed from before monthly billing started in Peyren.
          </Text>
          <ClayInput
            label="Amount (₹)"
            keyboardType="decimal-pad"
            placeholder="20000"
            value={addAmount}
            onChangeText={setAddAmount}
          />
          <ClayInput
            label="Description"
            placeholder="Rent for October and November"
            value={addDescription}
            onChangeText={setAddDescription}
          />
          {addError && (
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.destructive, marginTop: 4 }}>
              {addError}
            </Text>
          )}
          <ClayButton
            variant="primary"
            size="lg"
            disabled={addSaving}
            onPress={handleAddOldDue}
          >
            <BtnLabel color={colors.primaryForeground}>{addSaving ? "Adding…" : "Add old due"}</BtnLabel>
          </ClayButton>
        </View>
      </ClaySheet>

      {/* Record amount received modal */}
      <ClaySheet
        open={Boolean(recordDueId)}
        onClose={() => {
          setRecordDueId(null);
          setRecordAmount("");
          setRecordDate("");
          setAddError(null);
        }}
        title="Record amount received"
        subtitle="Payment toward an accepted old due"
      >
        <View style={{ gap: 14 }}>
          <ClayInput
            label="Amount received (₹)"
            keyboardType="decimal-pad"
            placeholder="0"
            value={recordAmount}
            onChangeText={setRecordAmount}
          />
          <ClayInput
            label="Date of payment (DD/MM/YYYY)"
            value={recordDate}
            onChangeText={setRecordDate}
          />
          {addError && (
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.destructive, marginTop: 4 }}>
              {addError}
            </Text>
          )}
          <ClayButton
            variant="primary"
            size="lg"
            disabled={recordSaving}
            onPress={() => handleRecordPayment(recordDueId!)}
          >
            <BtnLabel color={colors.primaryForeground}>{recordSaving ? "Recording…" : "Record amount received"}</BtnLabel>
          </ClayButton>
        </View>
      </ClaySheet>

      {/* Record payment confirmation */}
      <ClaySheet
        open={recordConfirmOpen}
        onClose={() => setRecordConfirmOpen(false)}
        title="Confirm payment"
        subtitle="Review before saving"
      >
        <View style={{ gap: 14 }}>
          <SheetRow label="Amount received" value={inr(Number(recordAmount))} />
          <SheetRow label="Date of payment" value={recordDate} />
          <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
            <ClayButton variant="ghost" size="lg" onPress={() => setRecordConfirmOpen(false)}>
              <BtnLabel>Go back</BtnLabel>
            </ClayButton>
            <ClayButton variant="primary" size="lg" disabled={recordSaving} onPress={confirmRecordPayment}>
              <BtnLabel color={colors.primaryForeground}>{recordSaving ? "Recording…" : "Confirm"}</BtnLabel>
            </ClayButton>
          </View>
        </View>
      </ClaySheet>

      {/* Cancel confirmation modal */}
      <ClaySheet
        open={cancelConfirmOpen}
        onClose={() => {
          setCancelConfirmOpen(false);
          setCancelDueId(null);
        }}
        title="Cancel old due"
        subtitle="Are you sure you want to cancel this old due?"
      >
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
            <ClayButton variant="ghost" size="lg" onPress={() => setCancelConfirmOpen(false)}>
              <BtnLabel>Go back</BtnLabel>
            </ClayButton>
            <ClayButton variant="danger" size="lg" disabled={cancelSaving} onPress={() => handleCancelOldDue(cancelDueId!)}>
              <BtnLabel color={colors.destructive}>Cancel old due</BtnLabel>
            </ClayButton>
          </View>
        </View>
      </ClaySheet>

      {/* Move-out confirmation modal */}
      <ClaySheet
        open={moveOutConfirmOpen}
        onClose={() => setMoveOutConfirmOpen(false)}
        title="Move-out with outstanding dues"
        subtitle="This tenant still has unpaid or proposed old dues."
      >
        <View style={{ gap: 14 }}>
          <Text style={{ fontFamily: "Nunito_500Medium", color: colors.foreground }}>
            Accepted balance: {inr(oldDuesBalance)}{" "}
            {proposedCount > 0 ? `· ${proposedCount} proposed due(s) pending` : ""}
          </Text>
          <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
            Proceeding will mark the tenancy as moved out. Old dues will remain on record.
          </Text>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
            <ClayButton variant="ghost" size="lg" onPress={() => setMoveOutConfirmOpen(false)}>
              <BtnLabel>Go back</BtnLabel>
            </ClayButton>
            <ClayButton variant="danger" size="lg" onPress={handleConfirmMoveOut}>
              <BtnLabel color={colors.destructive}>Continue move-out</BtnLabel>
            </ClayButton>
          </View>
        </View>
      </ClaySheet>

      {/* Payment bill modal */}
      {receiptOpen && selectedDue && (
        <PaymentBill
          open={Boolean(receiptOpen)}
          onClose={() => setReceiptOpen(null)}
          payment={receiptOpen}
          due={selectedDue}
          buildingName={building?.name ?? ""}
          flatNumber={flat?.flat_number ?? ""}
          tenantName={tenant.full_name}
        />
      )}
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

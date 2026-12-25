import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import { Lock, Zap, AlertCircle, Calendar, Clock } from "lucide-react-native";
import type { MeterPhoto } from "@/lib/meter-photo";
import { MeterPhotoPicker } from "@/components/tenant/MeterPhotoPicker";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClayInput, ClaySurface, ScreenTitle } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { ElectricityMeter, ReadingWindowStatus } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { useTenantSelf } from "@/lib/flow-gates";
import { currentMonthKey, monthLabel, round2 } from "@/lib/format";
import { discardMeterPhoto, uploadMeterPhoto } from "@/lib/meter-photo";
import { supabase } from "@/lib/supabase";

/**
 * Reading submission with fixed monthly window:
 * - Window opens: last 2 days of month
 * - Grace period: until 5th of following month (configurable per building)
 * - After grace period: Reading Missed, carry forward to next bill
 * - Server-authoritative time (IST) via Supabase RPC
 */
export default function ReadingScreen() {
  const { colors } = useAppState();
  const { user } = useAuth();
  const { tenant, flat, building, loading: tenantLoading, loadError: tenantError, refresh: refreshTenant } = useTenantSelf();
  const [value, setValue] = useState("");
  const [photo, setPhoto] = useState<MeterPhoto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [prev, setPrev] = useState<ElectricityMeter | null>(null);
  const [submitted, setSubmitted] = useState<ElectricityMeter | null>(null);
  const [billLocked, setBillLocked] = useState<boolean | null>(null);
  const [loadingPrev, setLoadingPrev] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [windowStatus, setWindowStatus] = useState<ReadingWindowStatus | null>(null);
  const [carryForwardInfo, setCarryForwardInfo] = useState<{
    last_reading_value: number;
    last_reading_month: string;
    units_consumed: number;
    electricity_charge: number;
    months_covered: string[];
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const monthKey = currentMonthKey(); // YYYY-MM-01 format
  const billMonth = monthKey.slice(0, 7); // YYYY-MM format for billing

  const loadData = useCallback(async (isRefresh = false) => {
    if (!flat || !tenant) {
      setLoadingPrev(false);
      return;
    }
    if (!isRefresh) setLoadingPrev(true);
    setLoadError(null);
    try {
      const tenancy = await db.getActiveTenancyForTenant(tenant.id);
      const tenancyId = tenancy?.id ?? null;
      const [baseline, thisMonth, bill, window] = await Promise.all([
        tenancyId ? db.previousReadingForTenancy(tenancyId, monthKey) : null,
        tenancyId ? db.thisMonthReadingForTenancy(tenancyId, monthKey) : null,
        tenancyId ? db.billForTenancyMonth(tenancyId, monthKey) : null,
        db.getReadingWindowStatus(flat.id, billMonth),
      ]);
      setPrev(baseline ?? null);
      setWindowStatus(window);
      
      // Check if reading already submitted (and bill locked)
      if (bill && bill.is_locked && thisMonth) {
        setSubmitted(thisMonth);
        if (thisMonth) setValue(String(thisMonth.reading_value));
        setBillLocked(true);
      } else if (bill && !bill.is_locked && thisMonth) {
        // Owner unlocked for re-upload
        setSubmitted(null);
        setValue(String(thisMonth.reading_value));
        setBillLocked(false);
      } else {
        setSubmitted(thisMonth);
        if (thisMonth) setValue(String(thisMonth.reading_value));
        setBillLocked(bill ? bill.is_locked : null);
      }
      
      // If in grace period, calculate carry-forward preview
      if (window.status === "grace_period" && !thisMonth) {
        const carry = await db.calculateCarryForwardCharge(flat.id, 0, billMonth);
        if (carry.success) {
          setCarryForwardInfo({
            last_reading_value: carry.last_reading_value ?? 0,
            last_reading_month: carry.last_reading_month ?? "",
            units_consumed: 0,
            electricity_charge: 0,
            months_covered: carry.months_covered ?? [],
          });
        }
      }
    } catch (e) {
      if (__DEV__) console.warn(e);
      setLoadError(e instanceof Error ? e.message : "Could not load reading data.");
    } finally {
      setLoadingPrev(false);
      setRefreshing(false);
    }
  }, [flat, monthKey, billMonth]);

  // Load reading window status and baseline data
  useEffect(() => {
    loadData(false);
  }, [loadData, reloadKey]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData(true);
  }, [loadData]);

  const previous = prev?.reading_value ?? 0;
  const parsed = value === "" ? NaN : round2(Number(value));
  const validNumber = Number.isFinite(parsed);
  const units = validNumber && parsed >= previous ? round2(parsed - previous) : 0;
  const rate = building?.rate_per_unit ?? 0;
  const charge = units * rate;

  // Update carry-forward preview when value changes during grace period
  useEffect(() => {
    if (windowStatus?.status === "grace_period" && validNumber && parsed >= previous && flat) {
      db.calculateCarryForwardCharge(flat.id, parsed, billMonth).then(carry => {
        if (carry.success) {
          setCarryForwardInfo({
            last_reading_value: carry.last_reading_value ?? 0,
            last_reading_month: carry.last_reading_month ?? "",
            units_consumed: carry.units_consumed ?? 0,
            electricity_charge: carry.electricity_charge ?? 0,
            months_covered: carry.months_covered ?? [],
          });
        }
      });
    }
  }, [parsed, validNumber, windowStatus?.status, flat, billMonth]);

  const submit = async () => {
    if (!flat || !user) return;
    if (!validNumber) {
      Alert.alert("Invalid reading", "Please enter a valid meter reading");
      return;
    }
    if (parsed < previous) {
      Alert.alert("Too low", `Reading cannot be lower than the previous reading (${previous} kWh)`);
      return;
    }
    if (!photo) {
      Alert.alert("Photo required", "Please take or choose a meter photo before submitting");
      return;
    }
    
    // Check window status before submitting
    if (windowStatus && !["window_open", "grace_period"].includes(windowStatus.status)) {
      // Allow if bill is unlocked (owner requested re-upload)
      if (!(billLocked === false)) {
        Alert.alert("Window closed", windowStatus.message);
        return;
      }
    }
    
    setSubmitting(true);
    try {
      const photoPath = await uploadMeterPhoto(photo, flat.id, "monthly");
      try {
        if (!tenant) {
          await discardMeterPhoto(photoPath);
          Alert.alert("No active tenant", "Could not find an active tenant.");
          return;
        }
        const tenancy = await db.getActiveTenancyForTenant(tenant.id);
        if (!tenancy) {
          await discardMeterPhoto(photoPath);
          Alert.alert("No active tenancy", "Could not find an active tenancy for this tenant.");
          return;
        }
        const result = await supabase.rpc("submit_monthly_reading_for_tenancy", {
          p_tenancy_id: tenancy.id,
          p_reading_value: parsed,
          p_month: billMonth,
          p_photo_path: photoPath,
        });
        if (result.error) {
          await discardMeterPhoto(photoPath);
          Alert.alert("Submit failed", result.error.message ?? "Submission failed");
          return;
        }
        setSubmitted(result.data?.reading ?? null);
        setBillLocked(true);
        setWindowStatus(prev => prev ? { ...prev, status: "submitted" } : null);
        setReloadKey(k => k + 1);
      } catch (error) {
        await discardMeterPhoto(photoPath);
        throw error;
      }
    } catch (e) {
      Alert.alert("Submit failed", e instanceof Error ? e.message : "Submission failed — nothing was saved");
    } finally {
      setSubmitting(false);
    }
  };

  if (tenantLoading || loadingPrev) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const pageError = tenantError ?? loadError;

  if (pageError) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", padding: 24 }}>
        <ClayCard style={{ gap: 14 }}>
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 20, color: colors.foreground }}>Could not open reading</Text>
          <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, lineHeight: 20, color: colors.mutedForeground }}>{pageError}</Text>
          <ClayButton variant="primary" size="lg" onPress={() => { setLoadingPrev(true); setReloadKey((key) => key + 1); refreshTenant(); }}>
            <BtnLabel color={colors.primaryForeground}>Try again</BtnLabel>
          </ClayButton>
        </ClayCard>
      </View>
    );
  }

  // Submitted / locked — show reading details
  if (submitted) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
        <TopBar title="Meter Reading" subtitle={flat && building ? `${building.name} · Flat ${flat.flat_number}` : monthLabel(monthKey)} />
        <Screen>
          <ScreenTitle title="Meter Reading" subtitle={`${monthLabel(monthKey)} · submitted`} />
          <ClayCard style={{ alignItems: "center", paddingVertical: 32, gap: 8 }}>
            <ClaySurface surface="primary" radius={999} style={{ width: 56, height: 56, alignItems: "center", justifyContent: "center" }}>
              <Lock size={22} color={colors.primaryForeground} />
            </ClaySurface>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", color: colors.mutedForeground }}>
              {monthLabel(monthKey)} Reading
            </Text>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 32, color: colors.foreground }}>
              {Number(submitted.reading_value).toLocaleString()} kWh
            </Text>
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
              Submitted on {new Date(submitted.submitted_at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
            </Text>
            {submitted.reading_photo_url && (
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, marginTop: 4 }}>
                Meter photo uploaded
              </Text>
            )}
          </ClayCard>
          
          {carryForwardInfo && carryForwardInfo.months_covered.length > 1 && (
            <ClayCard style={{ marginTop: 16, backgroundColor: colors.primary + "10", borderColor: colors.primary + "40" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <Zap size={16} color={colors.primary} />
                <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.primary }}>
                  Carried-forward electricity
                </Text>
              </View>
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.foreground }}>
                This reading covers: {carryForwardInfo.months_covered.join(", ")}
              </Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
                <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Units consumed</Text>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{carryForwardInfo.units_consumed.toFixed(2)} kWh</Text>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Electricity charge</Text>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>₹{carryForwardInfo.electricity_charge.toFixed(2)}</Text>
              </View>
            </ClayCard>
          )}
        </Screen>
      </ScrollView>
    );
  }

  // Render based on window status
  const renderWindowState = () => {
    if (!windowStatus) return null;

    switch (windowStatus.status) {
      case "before_window": {
        const windowStart = new Date(windowStatus.window_start);
        return (
          <View style={{ gap: 16 }}>
            <ClayCard style={{ backgroundColor: colors.primary + "10", borderColor: colors.primary + "40" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Calendar size={20} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: colors.primary }}>
                    Reading submission is not open yet
                  </Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, marginTop: 2 }}>
                    Window opens on {windowStart.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
                  </Text>
                </View>
              </View>
            </ClayCard>
            
            <ClayCard style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Lock size={16} color={colors.mutedForeground} />
              <Text style={{ flex: 1, fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                You can submit your reading during the last 2 days of the month.
              </Text>
            </ClayCard>
          </View>
        );
      }

      case "window_open": {
        const windowEnd = new Date(windowStatus.window_end);
        return (
          <View style={{ gap: 16 }}>
            <ClayCard style={{ backgroundColor: colors.success + "10", borderColor: colors.success + "40" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Zap size={20} color={colors.success} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: colors.success }}>
                    Monthly meter reading is open
                  </Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, marginTop: 2 }}>
                    Submit by {windowEnd.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
                  </Text>
                </View>
              </View>
            </ClayCard>
            
            <ClayCard style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Lock size={16} color={colors.mutedForeground} />
              <Text style={{ flex: 1, fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                Capture a clear meter photo, then enter the new reading (must be ≥ previous).
              </Text>
            </ClayCard>
          </View>
        );
      }

      case "grace_period": {
        const graceEnd = new Date(windowStatus.grace_end);
        return (
          <View style={{ gap: 16 }}>
            <ClayCard style={{ backgroundColor: colors.warning + "10", borderColor: colors.warning + "40" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <AlertCircle size={20} color={colors.warning} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: colors.warning }}>
                    You have missed the regular reading window
                  </Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, marginTop: 2 }}>
                    You can still submit your reading until {graceEnd.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
                  </Text>
                </View>
              </View>
            </ClayCard>

            {carryForwardInfo && carryForwardInfo.months_covered.length > 1 && (
              <ClayCard style={{ backgroundColor: colors.primary + "10", borderColor: colors.primary + "40" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <Zap size={16} color={colors.primary} />
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.primary }}>
                    This reading will cover: {carryForwardInfo.months_covered.join(" + ")}
                  </Text>
                </View>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.foreground }}>
                  Last confirmed reading: {carryForwardInfo.last_reading_value.toLocaleString()} kWh ({carryForwardInfo.last_reading_month})
                </Text>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
                  <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Estimated units</Text>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{carryForwardInfo.units_consumed.toFixed(2)} kWh</Text>
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Estimated charge</Text>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>₹{carryForwardInfo.electricity_charge.toFixed(2)}</Text>
                </View>
              </ClayCard>
            )}

            <ClayCard style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Lock size={16} color={colors.mutedForeground} />
              <Text style={{ flex: 1, fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                Capture a clear meter photo, then enter the reading for the missed month.
              </Text>
            </ClayCard>
          </View>
        );
      }

      case "closed":
      case "missed": {
        return (
          <View style={{ gap: 16 }}>
            <ClayCard style={{ backgroundColor: "#FFF1F2", borderColor: "#FECDD3" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <AlertCircle size={20} color="#E11D48" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: "#E11D48" }}>
                    Reading missed
                  </Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: "#E11D48", marginTop: 2 }}>
                    Your electricity consumption will be carried forward to the next bill.
                  </Text>
                </View>
              </View>
            </ClayCard>

            <ClayCard>
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.foreground }}>
                The rent-only bill for this month has been generated. When you submit your next actual meter reading, 
                the electricity consumption for this missed month will be calculated and added to that bill.
              </Text>
            </ClayCard>
          </View>
        );
      }

      default:
        return null;
    }
  };

  const canSubmit = windowStatus && ["window_open", "grace_period"].includes(windowStatus.status);
  const canReUpload = billLocked === false;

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
        title="Submit reading" 
        subtitle={flat && building ? `${building.name} · Flat ${flat.flat_number}` : monthLabel(monthKey)} 
      />
      <Screen>
        <ScreenTitle
          title="Monthly meter reading"
          subtitle={`Baseline: ${previous.toLocaleString()} kWh (${prev?.reading_type === "initial" ? "initial" : "previous month"})`}
        />

        {canReUpload ? (
          <ClayCard style={{ backgroundColor: colors.warning + "10", borderColor: colors.warning + "40" }}>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.warningForeground }}>
              Your owner has requested a re-upload — please re-submit your reading for this month
            </Text>
          </ClayCard>
        ) : null}

        {renderWindowState()}

        {(canSubmit || canReUpload) && (
          <>
            <MeterPhotoPicker photo={photo} onChange={setPhoto} disabled={submitting} required />

            <ClayCard>
              <ClayInput
                label="Current meter reading (kWh)"
                keyboardType="decimal-pad"
                placeholder={String(previous)}
                value={value}
                onChangeText={(v) => setValue(v.replace(/[^0-9.]/g, ""))}
              />
              {validNumber && parsed >= previous ? (
                <View style={{ gap: 8, marginTop: 16 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
                      {windowStatus?.status === "grace_period" ? "Estimated units (carried forward)" : "Units consumed"}
                    </Text>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>
                      {carryForwardInfo && windowStatus?.status === "grace_period" 
                        ? carryForwardInfo.units_consumed.toFixed(2) 
                        : units.toFixed(2)} kWh
                    </Text>
                  </View>
                  {windowStatus?.status === "grace_period" && carryForwardInfo && (
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Estimated charge</Text>
                      <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>₹{carryForwardInfo.electricity_charge.toFixed(2)}</Text>
                    </View>
                  )}
                </View>
              ) : null}
            </ClayCard>

            <ClayButton
              variant="primary"
              size="lg"
              disabled={!flat || !validNumber || parsed < previous || !photo || submitting}
              onPress={submit}
            >
              <Zap size={18} color={colors.primaryForeground} />
              <BtnLabel color={colors.primaryForeground}>
                {submitting ? "Submitting…" : `Submit ${monthLabel(billMonth)} Reading`}
              </BtnLabel>
            </ClayButton>

            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <ClayBadge tone="accent">Rule</ClayBadge>
              <Text style={{ flex: 1, fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                New reading must be ≥ previous ({previous}).
              </Text>
            </View>
          </>
        )}
      </Screen>
    </ScrollView>
  );
}

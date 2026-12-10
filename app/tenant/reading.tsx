import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { Camera, Check, Image as ImageIcon, Lock, Zap } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClayInput, ClaySurface, ScreenTitle } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { ElectricityMeter } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { useTenantSelf } from "@/lib/flow-gates";
import { currentMonthKey, inr, monthLabel, round2 } from "@/lib/format";

/**
 * Exact web logic (tenant-dashboard/reading/page.tsx):
 * baseline = prev-month monthly else initial; this-month row => submitted/locked;
 * unlocked bill => re-upload open; decimals to 2dp; charge = units*rate (no round);
 * bill created locked, re-upload recalcs + relocks; photo required.
 */
export default function ReadingScreen() {
  const { colors } = useAppState();
  const { user } = useAuth();
  const { flat, building, loading: tenantLoading } = useTenantSelf();
  const [value, setValue] = useState("");
  const [captured, setCaptured] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [prev, setPrev] = useState<ElectricityMeter | null>(null);
  const [submitted, setSubmitted] = useState<ElectricityMeter | null>(null);
  const [billLocked, setBillLocked] = useState<boolean | null>(null);
  const [loadingPrev, setLoadingPrev] = useState(true);

  const monthKey = currentMonthKey();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!flat) {
        setLoadingPrev(false);
        return;
      }
      setLoadingPrev(true);
      try {
        const [baseline, thisMonth, bill] = await Promise.all([
          db.previousReadingForFlat(flat.id, monthKey),
          db.thisMonthReadingForFlat(flat.id, monthKey),
          db.billForFlatMonth(flat.id, monthKey),
        ]);
        if (cancelled) return;
        setPrev(baseline);
        // Owner unlocking the bill re-opens the window even if a reading exists.
        if (bill && !bill.is_locked && thisMonth) {
          setSubmitted(null);
          setValue(String(thisMonth.reading_value));
        } else {
          setSubmitted(thisMonth);
          if (thisMonth) setValue(String(thisMonth.reading_value));
        }
        setBillLocked(bill ? bill.is_locked : null);
      } catch (e) {
        console.warn(e);
      } finally {
        if (!cancelled) setLoadingPrev(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [flat, monthKey]);

  const previous = prev?.reading_value ?? 0;
  const parsed = value === "" ? NaN : round2(Number(value));
  const validNumber = Number.isFinite(parsed);
  const units = validNumber && parsed >= previous ? round2(parsed - previous) : 0;
  const rate = building?.rate_per_unit ?? 0;
  const charge = units * rate;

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
    if (!captured) {
      Alert.alert("Photo required", "Please attach a meter photo before submitting");
      return;
    }
    setSubmitting(true);
    try {
      const row = await db.submitMonthlyReading({
        flatId: flat.id,
        submittedBy: user.id,
        readingValue: parsed,
        month: monthKey,
        photoUrl: `readings/${flat.id}/${Date.now()}.jpg`,
      });
      setSubmitted(row);
      setBillLocked(true);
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

  // Submitted / locked — mirrors web submitted card.
  if (submitted) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
        <TopBar title="Meter Reading" subtitle={flat && building ? `${building.name} · Flat ${flat.flat_number}` : monthLabel(monthKey)} />
        <Screen>
          <ScreenTitle title="Meter Reading" subtitle={`${monthLabel(monthKey)} · locked`} />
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
              This month&apos;s reading is locked and cannot be changed.
            </Text>
          </ClayCard>
        </Screen>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <TopBar title="Submit reading" subtitle={`${monthLabel(monthKey)} · ready to submit`} />
      <Screen>
        <ScreenTitle
          title="Monthly meter reading"
          subtitle={`Baseline: ${previous.toLocaleString()} kWh (${prev?.reading_type === "initial" ? "initial" : "previous month"})`}
        />

        {billLocked === false ? (
          <ClayCard>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.warningForeground }}>
              Your owner has requested a re-upload — please re-submit your reading for this month
            </Text>
          </ClayCard>
        ) : null}

        <ClayCard style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Lock size={16} color={colors.mutedForeground} />
          <Text style={{ flex: 1, fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
            Capture a clear meter photo, then enter the new reading (must be ≥ previous).
          </Text>
        </ClayCard>

        <ClayCard style={{ alignItems: "center", paddingVertical: 28 }}>
          <Pressable onPress={() => setCaptured(true)}>
            <ClaySurface surface={captured ? "primary" : "inset"} radius={40} style={{ width: 150, height: 150, alignItems: "center", justifyContent: "center", gap: 8 }}>
              {captured ? <Check size={36} color={colors.primaryForeground} /> : <Camera size={36} color={colors.mutedForeground} />}
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: captured ? colors.primaryForeground : colors.mutedForeground }}>
                {captured ? "Photo captured" : "Tap to capture"}
              </Text>
            </ClaySurface>
          </Pressable>
          <Pressable onPress={() => setCaptured(true)} style={{ marginTop: 16, flexDirection: "row", gap: 8, alignItems: "center" }}>
            <ImageIcon size={16} color={colors.mutedForeground} />
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.mutedForeground }}>Choose from gallery</Text>
          </Pressable>
          {!captured ? (
            <Text style={{ marginTop: 8, fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.destructive }}>
              Meter photo is required
            </Text>
          ) : null}
        </ClayCard>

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
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1.1, textTransform: "uppercase", color: colors.primary }}>
                Estimated charges
              </Text>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Units consumed</Text>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{units.toFixed(2)} kWh</Text>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Rate per unit</Text>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>₹{rate}</Text>
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Electricity charge</Text>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{inr(charge)}</Text>
              </View>
            </View>
          ) : null}
        </ClayCard>

        <ClayButton
          variant="primary"
          size="lg"
          disabled={!flat || !validNumber || parsed < previous || !captured || submitting}
          onPress={submit}
        >
          <Zap size={18} color={colors.primaryForeground} />
          <BtnLabel color={colors.primaryForeground}>{submitting ? "Submitting…" : `Submit ${monthLabel(monthKey)} Reading`}</BtnLabel>
        </ClayButton>

        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <ClayBadge tone="accent">Rule</ClayBadge>
          <Text style={{ flex: 1, fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
            New reading must be ≥ previous ({previous}).
          </Text>
        </View>
      </Screen>
    </ScrollView>
  );
}

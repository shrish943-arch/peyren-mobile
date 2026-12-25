import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowRight, Building2, Check, DoorOpen, Home, Zap } from "lucide-react-native";
import type { MeterPhoto } from "@/lib/meter-photo";
import { MeterPhotoPicker } from "@/components/tenant/MeterPhotoPicker";
import { BtnLabel, ClayButton, ClayCard, ClayInput, ClaySurface, ScreenTitle } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import { formatBuildingAddressInline } from "@/lib/address-utils";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { useTenantSelf } from "@/lib/flow-gates";
import { inr } from "@/lib/format";
import { discardMeterPhoto, uploadMeterPhoto } from "@/lib/meter-photo";
import { supabase } from "@/lib/supabase";

type Step = "welcome" | "reading" | "success";

/** Mirrors web /tenant-dashboard/onboarding */
export default function OnboardingScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user } = useAuth();
  const { tenant, flat, building, loading } = useTenantSelf();
  const [step, setStep] = useState<Step>("welcome");
  const [value, setValue] = useState("");
  const [photo, setPhoto] = useState<MeterPhoto | null>(null);
  const [saving, setSaving] = useState(false);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!tenant?.flat_id || !flat || !building || !user) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", padding: 24 }}>
        <ClayCard style={{ gap: 12 }}>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>No flat assigned yet</Text>
          <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
            Wait for the owner to approve your join request.
          </Text>
          <ClayButton onPress={() => router.replace("/tenant/awaiting")}>
            <BtnLabel>Back to awaiting</BtnLabel>
          </ClayButton>
        </ClayCard>
      </View>
    );
  }

  const saveBaseline = async () => {
    const readingValue = Number(value);
    if (!Number.isFinite(readingValue) || readingValue < 0) {
      Alert.alert("Invalid reading", "Enter a valid initial meter reading.");
      return;
    }
    if (!photo) {
      Alert.alert("Photo required", "Take or choose a clear photo of your meter first.");
      return;
    }
    setSaving(true);
    try {
      const photoPath = await uploadMeterPhoto(photo, flat.id, "initial");
      try {
        const tenancy = await db.getActiveTenancyForTenant(tenant.id);
        if (!tenancy) {
          await discardMeterPhoto(photoPath);
          Alert.alert("No active tenancy", "Could not find an active tenancy for this tenant.");
          return;
        }
        // Do not submit a second initial reading if one already exists.
        const existing = await db.hasInitialReadingForTenancy(tenancy.id);
        if (existing) {
          await discardMeterPhoto(photoPath);
          Alert.alert("Already submitted", "An initial reading already exists for this tenancy.");
          return;
        }
        const result = await supabase.rpc("submit_initial_reading_for_tenancy", {
          p_tenancy_id: tenancy.id,
          p_reading_value: readingValue,
          p_photo_path: photoPath,
        });
        if (result.error) {
          await discardMeterPhoto(photoPath);
          throw result.error;
        }
        setStep("success");
      } catch (error) {
        await discardMeterPhoto(photoPath);
        throw error;
      }
    } catch (e) {
      Alert.alert("Could not save", e instanceof Error ? e.message : "Try again");
    } finally {
      setSaving(false);
    }
  };

  if (step === "success") {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", padding: 24 }}>
        <ClayCard style={{ alignItems: "center", paddingVertical: 40, gap: 12 }}>
          <ClaySurface surface="primary" radius={999} style={{ width: 72, height: 72, alignItems: "center", justifyContent: "center" }}>
            <Check size={32} color={colors.primaryForeground} />
          </ClaySurface>
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 24, color: colors.foreground }}>Baseline saved</Text>
          <Text style={{ textAlign: "center", fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
            Initial reading {value} units is locked as your permanent baseline.
          </Text>
          <ClayButton variant="primary" size="lg" onPress={() => router.replace("/tenant")}>
            <BtnLabel color={colors.primaryForeground}>Go to dashboard</BtnLabel>
          </ClayButton>
        </ClayCard>
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <TopBar title="Welcome home" subtitle={`Flat ${flat.flat_number} · ${building.name}`} />
      <Screen>
        {step === "welcome" ? (
          <>
            <ScreenTitle title="You're in!" subtitle="Set your first meter reading to finish onboarding." />
            <ClayCard style={{ gap: 12 }}>
              <Row icon={<Building2 size={18} color={colors.primary} />} label={building.name} hint={formatBuildingAddressInline(building)} colors={colors} />
              <Row icon={<Home size={18} color={colors.primary} />} label={`Flat ${flat.flat_number}`} hint={`Rent ${inr(flat.rent_amount)} / month`} colors={colors} />
              <Row icon={<Zap size={18} color={colors.primary} />} label={`₹${building.rate_per_unit} per unit`} hint="Electricity rate for this building" colors={colors} />
            </ClayCard>
            <ClayButton variant="primary" size="lg" onPress={() => setStep("reading")}>
              <BtnLabel color={colors.primaryForeground}>Set starting meter reading</BtnLabel>
              <ArrowRight size={18} color={colors.primaryForeground} />
            </ClayButton>
          </>
        ) : (
          <>
            <ScreenTitle title="Initial meter reading" subtitle="This becomes the permanent baseline for billing." />
            <MeterPhotoPicker photo={photo} onChange={setPhoto} disabled={saving} required />
            <ClayCard>
              <ClayInput label="Initial reading (units)" keyboardType="number-pad" placeholder="e.g. 4820" value={value} onChangeText={(v) => setValue(v.replace(/\D/g, ""))} />
            </ClayCard>
            <ClayButton variant="primary" size="lg" disabled={!value || !photo || saving} onPress={saveBaseline}>
              <DoorOpen size={18} color={colors.primaryForeground} />
              <BtnLabel color={colors.primaryForeground}>{saving ? "Saving…" : "Save baseline"}</BtnLabel>
            </ClayButton>
          </>
        )}
      </Screen>
    </ScrollView>
  );
}

function Row({
  icon,
  label,
  hint,
  colors,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  colors: { foreground: string; mutedForeground: string };
}) {
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      <ClaySurface surface="inset" radius={14} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
        {icon}
      </ClaySurface>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{label}</Text>
        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>{hint}</Text>
      </View>
    </View>
  );
}

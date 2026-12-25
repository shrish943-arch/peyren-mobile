import { useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Building2, Check, ChevronLeft, ChevronRight, DoorOpen, Layers } from "lucide-react-native";
import { BtnLabel, ClayButton, ClayCard, ClayInput, ClaySurface } from "@/components/clay/clay";
import { Screen } from "@/components/clay/shell";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const STEPS = [
  { id: 1, label: "Building Info", icon: Building2 },
  { id: 2, label: "Floors", icon: Layers },
  { id: 3, label: "Flats", icon: DoorOpen },
  { id: 4, label: "Review", icon: Check },
];

/** Mirrors web /owner-dashboard/onboarding 4-step wizard. */
export default function OwnerOnboarding() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    address_line1: "",
    address_line2: "",
    city: "",
    state: "",
    postal_code: "",
    country: "India",
    rate_per_unit: "9.5",
  });
  const [floorCount, setFloorCount] = useState("2");
  const [flatsPerFloor, setFlatsPerFloor] = useState<string[]>(["2", "2"]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const Icon = STEPS[step - 1]!.icon;
  const floorsN = Math.max(1, Number(floorCount) || 1);
  const totalFlats = flatsPerFloor.slice(0, floorsN).reduce((a, n) => a + (Number(n) || 0), 0);

  const set = (key: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  const validateStep = (stepNum: number): boolean => {
    const newErrors: Record<string, string> = {};
    
    if (stepNum === 1) {
      if (!form.name.trim()) newErrors.name = "Building name is required";
      if (!form.address_line1.trim()) newErrors.address_line1 = "Address line 1 is required";
      if (!form.city.trim()) newErrors.city = "City is required";
      if (!form.state.trim()) newErrors.state = "State is required";
      if (!form.postal_code.trim()) newErrors.postal_code = "PIN code is required";
      if (!form.rate_per_unit.trim()) newErrors.rate_per_unit = "Rate per unit is required";
    }
    
    if (stepNum === 2) {
      if (!floorCount || Number(floorCount) < 1) newErrors.floorCount = "At least 1 floor is required";
    }
    
    if (stepNum === 3) {
      let hasFlats = false;
      for (let i = 0; i < floorsN; i++) {
        if (Number(flatsPerFloor[i]) > 0) {
          hasFlats = true;
          break;
        }
      }
      if (!hasFlats) newErrors.flats = "At least 1 flat is required";
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const finish = async () => {
    if (!user) return;
    if (!validateStep(4)) return;
    setSaving(true);
    try {
      const building = await db.createBuilding({
        owner_id: user.id,
        name: form.name.trim(),
        address_line1: form.address_line1.trim(),
        address_line2: form.address_line2.trim() || null,
        city: form.city.trim(),
        state: form.state.trim(),
        postal_code: form.postal_code.trim(),
        country: form.country || "India",
        rate_per_unit: Number(form.rate_per_unit) || 9.5,
      });

      for (let i = 0; i < floorsN; i++) {
        const floor = await db.createFloor(building.id, i + 1);
        const flatCount = Number(flatsPerFloor[i]) || 0;
        for (let j = 0; j < flatCount; j++) {
          const flatNumber = `${i + 1}${String(j + 1).padStart(2, "0")}`;
          await db.createFlat(floor.id, flatNumber, 25000);
        }
      }

      router.replace("/owner");
    } catch (e) {
      Alert.alert("Could not create building", e instanceof Error ? e.message : "Try again");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingTop: insets.top + 12 }}>
      <Screen>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <ClaySurface surface="primary" radius={16} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
            <Icon size={22} color={colors.primaryForeground} />
          </ClaySurface>
          <View>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", color: colors.mutedForeground }}>
              Step {step} of 4
            </Text>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 22, color: colors.foreground }}>{STEPS[step - 1]!.label}</Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 6 }}>
          {STEPS.map((s) => (
            <View key={s.id} style={{ flex: 1, height: 8, borderRadius: 999, backgroundColor: s.id <= step ? colors.primary : colors.muted }} />
          ))}
        </View>

        <ClayCard style={{ gap: 14 }}>
          {step === 1 ? (
            <>
              <ClayInput label="Building name" placeholder="Sunrise Residency" value={form.name} onChangeText={set("name")} error={errors.name} />
              <ClayInput label="Address line 1" placeholder="14 Linking Road" value={form.address_line1} onChangeText={set("address_line1")} error={errors.address_line1} />
              <ClayInput label="Address line 2" placeholder="Optional" value={form.address_line2} onChangeText={set("address_line2")} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <ClayInput label="City" value={form.city} onChangeText={set("city")} placeholder="Mumbai" error={errors.city} />
                </View>
                <View style={{ flex: 1 }}>
                  <ClayInput label="State" value={form.state} onChangeText={set("state")} placeholder="Maharashtra" error={errors.state} />
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <ClayInput label="PIN code" value={form.postal_code} onChangeText={set("postal_code")} placeholder="400050" error={errors.postal_code} />
                </View>
                <View style={{ flex: 1 }}>
                  <ClayInput label="₹ / unit" value={form.rate_per_unit} onChangeText={set("rate_per_unit")} keyboardType="decimal-pad" error={errors.rate_per_unit} />
                </View>
              </View>
            </>
          ) : null}

          {step === 2 ? (
            <ClayInput
              label="Number of floors"
              keyboardType="number-pad"
              value={floorCount}
              onChangeText={(v) => {
                setFloorCount(v);
                const n = Math.min(Math.max(Number(v) || 1, 1), 20);
                setFlatsPerFloor((prev) => Array.from({ length: n }, (_, i) => prev[i] ?? "2"));
              }}
            />
          ) : null}

          {step === 3 ? (
            <>
              {flatsPerFloor.slice(0, floorsN).map((count, i) => (
                <ClayInput
                  key={i}
                  label={`Floor ${i + 1} · flats`}
                  keyboardType="number-pad"
                  value={count}
                  onChangeText={(v) =>
                    setFlatsPerFloor((prev) => prev.map((c, idx) => (idx === i ? v : c)))
                  }
                />
              ))}
              <ClaySurface surface="inset" radius={16} style={{ padding: 14 }}>
                <Text style={{ fontFamily: "Nunito_700Bold", color: colors.foreground }}>{totalFlats} flats will be created</Text>
              </ClaySurface>
            </>
          ) : null}

          {step === 4 ? (
            <View style={{ gap: 8 }}>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 18, color: colors.foreground }}>{form.name || "Untitled building"}</Text>
              <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
                {[form.address_line1, form.city, form.state, form.postal_code].filter(Boolean).join(", ") || "Address pending"}
              </Text>
              <Text style={{ fontFamily: "Nunito_700Bold", color: colors.foreground }}>
                {floorsN} floors · {totalFlats} flats · ₹{form.rate_per_unit}/unit
              </Text>
            </View>
          ) : null}
        </ClayCard>

        <View style={{ flexDirection: "row", gap: 10 }}>
          {step > 1 ? (
            <ClayButton style={{ flex: 1 }} onPress={() => setStep((s) => s - 1)}>
              <ChevronLeft size={16} color={colors.foreground} />
              <BtnLabel>Back</BtnLabel>
            </ClayButton>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          {step < 4 ? (
            <ClayButton variant="primary" style={{ flex: 1 }} onPress={() => { if (validateStep(step)) setStep((s) => s + 1); }}>
              <BtnLabel color={colors.primaryForeground}>Continue</BtnLabel>
              <ChevronRight size={16} color={colors.primaryForeground} />
            </ClayButton>
          ) : (
            <ClayButton variant="primary" style={{ flex: 1 }} disabled={saving} onPress={finish}>
              <Check size={16} color={colors.primaryForeground} />
              <BtnLabel color={colors.primaryForeground}>{saving ? "Creating…" : "Create building"}</BtnLabel>
            </ClayButton>
          )}
        </View>
      </Screen>
    </ScrollView>
  );
}

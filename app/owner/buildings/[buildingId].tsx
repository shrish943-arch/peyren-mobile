import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, Copy, DoorOpen, Pencil, Plus, User } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClayInput, IconWell } from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { Screen } from "@/components/clay/shell";
import type { Building, Flat, Floor, Tenant } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import * as db from "@/lib/db";
import { inr } from "@/lib/format";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function BuildingDetail() {
  const { buildingId } = useLocalSearchParams<{ buildingId: string }>();
  const router = useRouter();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  const [building, setBuilding] = useState<Building | null>(null);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [flats, setFlats] = useState<Flat[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Flat | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [flatNumber, setFlatNumber] = useState("");
  const [floorNumber, setFloorNumber] = useState("");
  const [rent, setRent] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!buildingId) return;
    setLoading(true);
    try {
      const b = await db.getBuilding(buildingId);
      setBuilding(b);
      if (!b) return;
      const [fs, fls] = await Promise.all([db.floorsOfBuilding(b.id), db.flatsOfBuilding(b.id)]);
      setFloors(fs);
      setFlats(fls);
      // Tenants for occupied flats
      const ownerTenants = await db.listTenantsForOwner(b.owner_id);
      setTenants(ownerTenants.filter((t) => t.flat_id && fls.some((f) => f.id === t.flat_id)));
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoading(false);
    }
  }, [buildingId]);

  useEffect(() => {
    load();
  }, [load]);

  const tenantOfFlat = (flatId: string) => tenants.find((t) => t.flat_id === flatId);

  const resetAddForm = () => {
    setFlatNumber("");
    setFloorNumber("");
    setRent("");
  };

  const saveFlat = async () => {
    if (!building) return;
    setSaving(true);
    try {
      const n = Math.max(1, Number(floorNumber) || 1);
      let floor = floors.find((f) => f.floor_number === n);
      if (!floor) {
        floor = await db.createFloor(building.id, n);
      }
      await db.createFlat(floor.id, flatNumber.trim() || "101", Number(rent) || 20000);
      resetAddForm();
      setAddOpen(false);
      await load();
    } catch (e) {
      Alert.alert("Save failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!building) {
    return (
      <Screen>
        <ClayCard>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", textAlign: "center", color: colors.foreground }}>Building not found</Text>
        </ClayCard>
      </Screen>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Pressable onPress={() => router.back()}>
          <IconWell>
            <ArrowLeft size={18} color={colors.mutedForeground} />
          </IconWell>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1.4, textTransform: "uppercase", color: colors.mutedForeground }}>{building.city}</Text>
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>{building.name}</Text>
        </View>
      </View>
      <Screen>
        <ClayCard primary>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", color: colors.primaryForeground, opacity: 0.8 }}>
            Building code
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 28, color: colors.primaryForeground }}>{building.building_code}</Text>
            <Copy size={18} color={colors.primaryForeground} />
          </View>
          <Text style={{ marginTop: 8, color: colors.primaryForeground, opacity: 0.85 }}>Tenants use this code to request joining.</Text>
        </ClayCard>
        {floors.map((floor) => {
          const floorFlats = flats.filter((f) => f.floor_id === floor.id);
          return (
            <View key={floor.id} style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Floor {floor.floor_number}</Text>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: colors.mutedForeground }}>{floorFlats.length} flats</Text>
              </View>
              {floorFlats.map((flat) => {
                const tenant = tenantOfFlat(flat.id);
                return (
                  <Pressable key={flat.id} onPress={() => setSelected(flat)}>
                    <ClayCard>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                        <IconWell>
                          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: colors.foreground }}>{flat.flat_number}</Text>
                        </IconWell>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{tenant ? tenant.full_name : "Vacant"}</Text>
                          {flat.status === "occupied" ? (
                            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>{inr(flat.rent_amount)} / month</Text>
                          ) : null}
                        </View>
                        <ClayBadge tone={flat.status === "occupied" ? "success" : "warning"}>{flat.status}</ClayBadge>
                      </View>
                    </ClayCard>
                  </Pressable>
                );
              })}
            </View>
          );
        })}
        <ClayButton variant="primary" size="lg" onPress={() => setAddOpen(true)}>
          <Plus size={18} color={colors.primaryForeground} />
          <BtnLabel color={colors.primaryForeground}>Add flat</BtnLabel>
        </ClayButton>
      </Screen>
      <ClaySheet open={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? `Flat ${selected.flat_number}` : ""} subtitle={building.name}>
        {selected ? (
          <View style={{ gap: 12 }}>
            <SheetRow label="Status" value={selected.status} />
            {selected.status === "occupied" && (
              <SheetRow label="Monthly rent" value={inr(selected.rent_amount)} />
            )}
            <SheetRow label="Tenant" value={tenantOfFlat(selected.id)?.full_name ?? "—"} />
            <SheetRow label="Rate per unit" value={`₹${building.rate_per_unit}`} />
            <ClayButton variant="primary" size="lg">
              <Pencil size={16} color={colors.primaryForeground} />
              <BtnLabel color={colors.primaryForeground}>Edit flat</BtnLabel>
            </ClayButton>
            {tenantOfFlat(selected.id) ? (
              <ClayButton size="lg" onPress={() => router.push(`/owner/tenants/${tenantOfFlat(selected.id)!.id}`)}>
                <User size={16} color={colors.foreground} />
                <BtnLabel>View tenant</BtnLabel>
              </ClayButton>
            ) : (
              <ClayButton size="lg">
                <DoorOpen size={16} color={colors.foreground} />
                <BtnLabel>Vacant</BtnLabel>
              </ClayButton>
            )}
          </View>
        ) : null}
      </ClaySheet>
      <ClaySheet
        open={addOpen}
        onClose={() => {
          resetAddForm();
          setAddOpen(false);
        }}
        title="Add flat"
        subtitle={building.name}
      >
        <View style={{ gap: 16 }}>
          <ClayInput label="Flat number" placeholder="301" value={flatNumber} onChangeText={setFlatNumber} />
          <ClayInput label="Floor" keyboardType="number-pad" placeholder="3" value={floorNumber} onChangeText={setFloorNumber} />
          <ClayInput label="Monthly rent (₹)" keyboardType="number-pad" placeholder="20000" value={rent} onChangeText={setRent} />
          <ClayButton variant="primary" size="lg" disabled={saving} onPress={saveFlat}>
            <BtnLabel color={colors.primaryForeground}>{saving ? "Saving…" : "Save flat"}</BtnLabel>
          </ClayButton>
        </View>
      </ClaySheet>
    </ScrollView>
  );
}

import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, Copy, Pencil, Plus, User } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClayInput, ClaySurface, IconWell } from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { Screen } from "@/components/clay/shell";
import type { Building, Flat, Floor, Tenant, Tenancy } from "@/data/types";
import type { TenancyWithDetails } from "@/lib/db";
import { useAppState } from "@/lib/app-state";
import * as db from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { inr } from "@/lib/format";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Tab = "present" | "movedOut";

export default function BuildingDetail() {
  const { buildingId } = useLocalSearchParams<{ buildingId: string }>();
  const router = useRouter();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  const [building, setBuilding] = useState<Building | null>(null);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [flats, setFlats] = useState<Flat[]>([]);
  const [activeTenancies, setActiveTenancies] = useState<Tenancy[]>([]);
  const [movedOutTenancies, setMovedOutTenancies] = useState<TenancyWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Flat | null>(null);
  const [tab, setTab] = useState<Tab>("present");
  const [addOpen, setAddOpen] = useState(false);
  const [flatNumber, setFlatNumber] = useState("");
  const [floorNumber, setFloorNumber] = useState("");
  const [rent, setRent] = useState("");
  const [saving, setSaving] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingFlat, setEditingFlat] = useState<Flat | null>(null);
  const [editFlatNumber, setEditFlatNumber] = useState("");
  const [editRent, setEditRent] = useState("");
  const [editSaving, setEditSaving] = useState(false);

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

      // Active tenancies for current occupancy (Present tab)
      const flatIds = fls.map((f) => f.id);
      let active: Tenancy[] = [];
      if (flatIds.length > 0) {
        const { data, error } = await supabase
          .from("tenancies")
          .select("*")
          .in("flat_id", flatIds)
          .eq("status", "active")
          .is("move_out_date", null);
        if (error) throw error;
        active = (data ?? []) as Tenancy[];
      }
      setActiveTenancies(active);

      // Ended tenancies for historical occupancy (Moved Out tab)
      const movedOut = await db.getTenanciesForBuilding(b.id);
      setMovedOutTenancies(movedOut);
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoading(false);
    }
  }, [buildingId]);

  useEffect(() => {
    load();
  }, [load]);

  const tenantOfFlat = (flatId: string) => {
    const tenancy = activeTenancies.find((t) => t.flat_id === flatId);
    if (!tenancy) return null;
    // Tenant record is not joined in the active tenancies query; look up by tenant_id.
    return null;
  };

  const activeTenancyForFlat = (flatId: string) => activeTenancies.find((t) => t.flat_id === flatId);

  const resetAddForm = () => {
    setFlatNumber("");
    setFloorNumber("");
    setRent("");
  };

  const saveFlat = async () => {
    if (!building) return;
    const flatNumberTrimmed = flatNumber.trim();
    if (!flatNumberTrimmed) {
      Alert.alert("Invalid input", "Flat number cannot be empty.");
      return;
    }
    const rentValue = Number(rent);
    if (!Number.isFinite(rentValue) || rentValue <= 0) {
      Alert.alert("Invalid input", "Rent must be greater than 0.");
      return;
    }
    setSaving(true);
    try {
      const n = Math.max(1, Number(floorNumber) || 1);
      let floor = floors.find((f) => f.floor_number === n);
      if (!floor) {
        floor = await db.createFloor(building.id, n);
      }
      await db.createFlat(floor.id, flatNumberTrimmed, rentValue);
      resetAddForm();
      setAddOpen(false);
      await load();
    } catch (e) {
      Alert.alert("Save failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setSaving(false);
    }
  };

  const openEditFlat = (flat: Flat) => {
    setEditingFlat(flat);
    setEditFlatNumber(flat.flat_number);
    setEditRent(String(flat.rent_amount));
    setEditOpen(true);
  };

  const saveEditFlat = async () => {
    if (!editingFlat) return;
    const flatNumberTrimmed = editFlatNumber.trim();
    if (!flatNumberTrimmed) {
      Alert.alert("Invalid input", "Flat number cannot be empty.");
      return;
    }
    const rentValue = Number(editRent);
    if (!Number.isFinite(rentValue) || rentValue < 0) {
      Alert.alert("Invalid input", "Rent must be a non-negative number.");
      return;
    }
    setEditSaving(true);
    try {
      await db.updateFlat(editingFlat.id, { flatNumber: flatNumberTrimmed, rentAmount: rentValue });
      setEditOpen(false);
      setEditingFlat(null);
      await load();
    } catch (e) {
      Alert.alert("Save failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setEditSaving(false);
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

  const presentCount = flats.filter((f) => activeTenancyForFlat(f.id)).length;
  const movedOutCount = movedOutTenancies.length;

  const sheetTenancy = selected ? activeTenancyForFlat(selected.id) : null;
  const sheetIsOccupied = Boolean(sheetTenancy);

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

        {/* Tabs */}
        <View style={{ flexDirection: "row", marginHorizontal: 20, marginTop: 16, marginBottom: 12, gap: 39 }}>
          <Pressable
            onPress={() => setTab("present")}
            style={[
              { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 19 },
              tab === "present"
                ? { backgroundColor: colors.primary, shadowColor: colors.primary, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 6, elevation: 4 }
                : { backgroundColor: colors.secondary },
            ]}
          >
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: tab === "present" ? colors.primaryForeground : colors.foreground }}>
              Present ({presentCount})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTab("movedOut")}
            style={[
              { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 19 },
              tab === "movedOut"
                ? { backgroundColor: colors.primary, shadowColor: colors.primary, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 6, elevation: 4 }
                : { backgroundColor: colors.secondary },
            ]}
          >
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: tab === "movedOut" ? colors.primaryForeground : colors.foreground }}>
              Moved Out ({movedOutCount})
            </Text>
          </Pressable>
        </View>

        {tab === "present" ? (
          <>
            {floors.map((floor) => {
              const floorFlats = flats.filter((f) => f.floor_id === floor.id);
              return (
                <View key={floor.id} style={{ gap: 12 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Floor {floor.floor_number}</Text>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: colors.mutedForeground }}>{floorFlats.length} flats</Text>
                  </View>
                  {floorFlats.map((flat) => {
                    const tenancy = activeTenancyForFlat(flat.id);
                    const isOccupied = Boolean(tenancy);
                    return (
                      <Pressable key={flat.id} onPress={() => setSelected(flat)}>
                        <ClayCard>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                            <IconWell>
                              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: colors.foreground }}>{flat.flat_number}</Text>
                            </IconWell>
                            <View style={{ flex: 1 }}>
                              <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{isOccupied ? "Occupied" : "Vacant"}</Text>
                              {flat.status === "occupied" ? (
                                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>{inr(flat.rent_amount)} / month</Text>
                              ) : null}
                            </View>
                            <ClayBadge tone={isOccupied ? "success" : "warning"}>{isOccupied ? "occupied" : "vacant"}</ClayBadge>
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
          </>
        ) : (
          <>
            {movedOutTenancies.length === 0 ? (
              <View style={{ paddingHorizontal: 20, paddingTop: 24 }}>
                <ClayCard style={{ alignItems: "center", paddingVertical: 40 }}>
                  <ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
                    <User size={32} color={colors.mutedForeground} />
                  </ClaySurface>
                  <Text style={{ fontFamily: "Baloo2_700Bold", fontSize: 18, color: colors.foreground, marginTop: 12 }}>No previous tenants</Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.mutedForeground, textAlign: "center", maxWidth: 220, marginTop: 4 }}>
                    No previous tenants in this building.
                  </Text>
                </ClayCard>
              </View>
            ) : (
              <View style={{ paddingHorizontal: 20, gap: 12, paddingBottom: 24 }}>
                {movedOutTenancies.map((t) => {
                  const flat = t.flat;
                  const floor = t.floor;
                  const tenant = t.tenant;
                  return (
                    <ClayCard key={t.id}>
                      <View style={{ gap: 10 }}>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>
                            {tenant?.full_name ?? "Unknown tenant"}
                          </Text>
                          <ClayBadge tone="danger">Moved out</ClayBadge>
                        </View>
                        <View style={{ flexDirection: "row", gap: 16, flexWrap: "wrap" }}>
                          <View style={{ flex: 1, minWidth: 140 }}>
                            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: colors.mutedForeground }}>
                              Flat
                            </Text>
                            <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 14, color: colors.foreground }}>{flat?.flat_number ?? "—"}</Text>
                          </View>
                          <View style={{ flex: 1, minWidth: 140 }}>
                            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: colors.mutedForeground }}>
                              Floor
                            </Text>
                            <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 14, color: colors.foreground }}>{floor ? `Floor ${floor.floor_number}` : "—"}</Text>
                          </View>
                        </View>
                        <View style={{ flexDirection: "row", gap: 16, flexWrap: "wrap", marginTop: 8 }}>
                          <View style={{ flex: 1, minWidth: 140 }}>
                            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: colors.mutedForeground }}>
                              Move-in
                            </Text>
                            <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 14, color: colors.foreground }}>{t.move_in_date ?? "—"}</Text>
                          </View>
                          <View style={{ flex: 1, minWidth: 140 }}>
                            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: colors.mutedForeground }}>
                              Move-out
                            </Text>
                            <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 14, color: colors.foreground }}>{t.move_out_date ?? "—"}</Text>
                          </View>
                        </View>
                        {tenant?.phone && (
                          <View style={{ flexDirection: "row", gap: 16, marginTop: 8 }}>
                            <View style={{ flex: 1, minWidth: 140 }}>
                              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: colors.mutedForeground }}>
                                Contact
                              </Text>
                              <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 14, color: colors.foreground }}>{tenant.phone}</Text>
                            </View>
                          </View>
                        )}
                        <ClayButton size="lg" onPress={() => tenant && router.push(`/owner/tenants/${tenant.id}`)}>
                          <User size={16} color={colors.foreground} />
                          <BtnLabel>View tenant</BtnLabel>
                        </ClayButton>
                      </View>
                    </ClayCard>
                  );
                })}
              </View>
            )}
          </>
        )}
      </Screen>
      <ClaySheet open={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? `Flat ${selected.flat_number}` : ""} subtitle={building.name}>
        {selected ? (
          <View style={{ gap: 12 }}>
            <SheetRow label="Status" value={selected.status} />
            {selected.status === "occupied" && (
              <SheetRow label="Monthly rent" value={inr(selected.rent_amount)} />
            )}
            <SheetRow label="Tenant" value={sheetIsOccupied ? "Occupied" : "—"} />
            <SheetRow label="Rate per unit" value={`₹${building.rate_per_unit}`} />
            <ClayButton variant="primary" size="lg" onPress={() => openEditFlat(selected)}>
              <Pencil size={16} color={colors.primaryForeground} />
              <BtnLabel color={colors.primaryForeground}>Edit flat</BtnLabel>
            </ClayButton>
            {sheetIsOccupied ? (
              <ClayButton size="lg" onPress={() => {
                setSelected(null);
                router.push(`/owner/tenants/${sheetTenancy!.tenant_id}`);
              }}>
                <User size={16} color={colors.foreground} />
                <BtnLabel>View tenant</BtnLabel>
              </ClayButton>
            ) : null}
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
      <ClaySheet
        open={editOpen}
        onClose={() => {
          setEditingFlat(null);
          setEditFlatNumber("");
          setEditRent("");
          setEditOpen(false);
        }}
        title={editingFlat ? `Edit flat ${editingFlat.flat_number}` : "Edit flat"}
        subtitle={building.name}
      >
        <View style={{ gap: 16 }}>
          <ClayInput label="Flat number" placeholder="301" value={editFlatNumber} onChangeText={setEditFlatNumber} />
          <ClayInput label="Monthly rent (₹)" keyboardType="number-pad" placeholder="20000" value={editRent} onChangeText={setEditRent} />
          <ClayButton variant="primary" size="lg" disabled={editSaving} onPress={saveEditFlat}>
            <BtnLabel color={colors.primaryForeground}>{editSaving ? "Saving…" : "Save flat"}</BtnLabel>
          </ClayButton>
        </View>
      </ClaySheet>
    </ScrollView>
  );
}

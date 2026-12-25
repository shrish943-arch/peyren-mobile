import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Building2, MapPin, Plus } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClayInput, ScreenTitle } from "@/components/clay/clay";
import { ClaySheet } from "@/components/clay/sheet";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Building, Flat, Floor } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { inr } from "@/lib/format";

export default function BuildingsScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user } = useAuth();
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [flatsByBuilding, setFlatsByBuilding] = useState<Record<string, Flat[]>>({});
  const [floorsByBuilding, setFloorsByBuilding] = useState<Record<string, Floor[]>>({});
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [rate, setRate] = useState("9.5");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (!user) return;
    if (!isRefresh) setLoading(true);
    try {
      const blds = await db.listOwnerBuildings(user.id);
      setBuildings(blds);
      const flatsMap: Record<string, Flat[]> = {};
      const floorsMap: Record<string, Floor[]> = {};
      for (const b of blds) {
        flatsMap[b.id] = await db.flatsOfBuilding(b.id);
        floorsMap[b.id] = await db.floorsOfBuilding(b.id);
      }
      setFlatsByBuilding(flatsMap);
      setFloorsByBuilding(floorsMap);
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load(true);
  }, [load]);

  useEffect(() => {
    load();
  }, [load]);

  const resetForm = () => {
    setName("");
    setAddress("");
    setCity("");
    setPostalCode("");
    setRate("9.5");
  };

  const saveBuilding = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const building = await db.createBuilding({
        owner_id: user.id,
        name: name.trim() || "Untitled building",
        address_line1: address.trim() || "Address pending",
        address_line2: null,
        city: city.trim() || "Pune",
        state: "Maharashtra",
        postal_code: postalCode.trim() || "411001",
        country: "India",
        rate_per_unit: Number(rate) || 9.5,
      });
      const floor = await db.createFloor(building.id, 1);
      await db.createFlat(floor.id, "101", 25000);
      await db.createFlat(floor.id, "102", 25000);
      resetForm();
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
      <TopBar title="Buildings" subtitle="Portfolio" />
      <Screen>
        <ScreenTitle title="Your buildings" subtitle="Tap a building for floors and flats" />
        {buildings.map((b) => {
          const flats = flatsByBuilding[b.id] ?? [];
          const occupied = flats.filter((f) => f.status === "occupied").length;
          // Rent roll = filled (occupied) flats only — no estimated rent from vacant flats.
          const monthlyRent = flats
            .filter((f) => f.status === "occupied")
            .reduce((a, f) => a + f.rent_amount, 0);
          return (
            <Pressable key={b.id} onPress={() => router.push(`/owner/buildings/${b.id}`)}>
              <ClayCard>
                <View style={{ flexDirection: "row", gap: 16 }}>
                  <ClayButton variant="primary" onPress={() => router.push(`/owner/buildings/${b.id}`)}>
                    <Building2 size={20} color={colors.primaryForeground} />
                  </ClayButton>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>{b.name}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <MapPin size={12} color={colors.mutedForeground} />
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                        {b.address_line1}, {b.city}
                      </Text>
                    </View>
                  </View>
                  <ClayBadge tone={occupied === flats.length && flats.length > 0 ? "success" : "warning"}>
                    {occupied}/{flats.length}
                  </ClayBadge>
                </View>
                <View style={{ flexDirection: "row", gap: 8, marginTop: 16 }}>
                  <Stat label="Floors" value={String((floorsByBuilding[b.id] ?? []).length)} />
                  <Stat label="Rent roll" value={inr(monthlyRent)} />
                  <Stat label="₹/unit" value={String(b.rate_per_unit)} />
                </View>
              </ClayCard>
            </Pressable>
          );
        })}
        <ClayButton variant="primary" size="lg" onPress={() => setAddOpen(true)}>
          <Plus size={18} color={colors.primaryForeground} />
          <BtnLabel color={colors.primaryForeground}>Add building</BtnLabel>
        </ClayButton>
      </Screen>
      <ClaySheet
        open={addOpen}
        onClose={() => {
          resetForm();
          setAddOpen(false);
        }}
        title="Add building"
        subtitle="Creates floor 1 with two starter flats"
      >
        <View style={{ gap: 16 }}>
          <ClayInput label="Building name" placeholder="Lotus Heights" value={name} onChangeText={setName} />
          <ClayInput label="Address" placeholder="21 MG Road" value={address} onChangeText={setAddress} />
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <ClayInput label="City" placeholder="Pune" value={city} onChangeText={setCity} />
            </View>
            <View style={{ flex: 1 }}>
              <ClayInput label="PIN code" placeholder="411001" value={postalCode} onChangeText={setPostalCode} />
            </View>
          </View>
          <ClayInput label="Rate per unit (₹)" keyboardType="decimal-pad" placeholder="9.5" value={rate} onChangeText={setRate} />
          <ClayButton variant="primary" size="lg" disabled={saving} onPress={saveBuilding}>
            <BtnLabel color={colors.primaryForeground}>{saving ? "Saving…" : "Save building"}</BtnLabel>
          </ClayButton>
        </View>
      </ClaySheet>
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const { colors } = useAppState();
  return (
    <View style={{ flex: 1 }}>
      <ClayCard inset style={{ padding: 8, alignItems: "center" }}>
        <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.foreground }} numberOfLines={1}>
          {value}
        </Text>
        <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 10, textTransform: "uppercase", color: colors.mutedForeground }}>{label}</Text>
      </ClayCard>
    </View>
  );
}

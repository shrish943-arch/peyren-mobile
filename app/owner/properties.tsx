import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { DoorOpen, Search } from "lucide-react-native";
import { ClayBadge, ClayCard, ClayInput, EmptyState, ScreenTitle } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Building, Flat, Floor, Tenant } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { inr } from "@/lib/format";

type Row = { flat: Flat; floor: Floor; building: Building; tenant?: Tenant };

/** Mirrors web /owner-dashboard/properties */
export default function PropertiesScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "vacant" | "occupied">("all");
  const [rowsAll, setRowsAll] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (!user) return;
    if (!isRefresh) setLoading(true);
    try {
      const buildings = await db.listOwnerBuildings(user.id);
      const tenants = await db.listTenantsForOwner(user.id);
      const rows: Row[] = [];
      for (const building of buildings) {
        const floors = await db.floorsOfBuilding(building.id);
        const flats = await db.flatsOfBuilding(building.id);
        for (const flat of flats) {
          const floor = floors.find((f) => f.id === flat.floor_id);
          if (!floor) continue;
          const tenant = tenants.find((t) => t.flat_id === flat.id && t.status === "active");
          rows.push({ flat, floor, building, tenant });
        }
      }
      setRowsAll(rows);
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

  const rows = useMemo(() => {
    return rowsAll.filter((row) => {
      if (filter !== "all" && row.flat.status !== filter) return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return [row.flat.flat_number, row.building.name, row.tenant?.full_name ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [rowsAll, filter, query]);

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
      <TopBar title="Properties" subtitle="All flats" />
      <Screen>
        <ScreenTitle title="Properties" subtitle="Flat portfolio across every building" />
        <ClayInput placeholder="Search flat, building or tenant" value={query} onChangeText={setQuery} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          {(["all", "occupied", "vacant"] as const).map((f) => (
            <Pressable key={f} onPress={() => setFilter(f)} style={{ flex: 1 }}>
              <ClayCard inset={filter !== f} primary={filter === f} style={{ paddingVertical: 10, alignItems: "center" }}>
                <Text
                  style={{
                    fontFamily: "Nunito_800ExtraBold",
                    fontSize: 12,
                    textTransform: "capitalize",
                    color: filter === f ? colors.primaryForeground : colors.foreground,
                  }}
                >
                  {f}
                </Text>
              </ClayCard>
            </Pressable>
          ))}
        </View>

        {rows.length === 0 ? (
          <EmptyState icon={<Search size={22} color={colors.mutedForeground} />} title="No flats" body="Try another filter." />
        ) : (
          rows.map(({ flat, floor, building, tenant }) => (
            <Pressable key={flat.id} onPress={() => router.push(`/owner/buildings/${building.id}`)}>
              <ClayCard>
                <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                  <View style={{ width: 44, height: 44, borderRadius: 14, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: colors.muted }}>
                    <DoorOpen size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>
                      {building.name} · {flat.flat_number}
                    </Text>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                      Floor {floor.floor_number} · {tenant?.full_name ?? "Vacant"}
                      {flat.status === "occupied" ? ` · ${inr(flat.rent_amount)}` : ""}
                    </Text>
                  </View>
                  <ClayBadge tone={flat.status === "occupied" ? "success" : "warning"}>{flat.status}</ClayBadge>
                </View>
              </ClayCard>
            </Pressable>
          ))
        )}
      </Screen>
    </ScrollView>
  );
}

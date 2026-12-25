import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ChevronRight, Users } from "lucide-react-native";
import { ClayBadge, ClayCard, ClayInput, EmptyState, ScreenTitle } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Building, Flat, Tenant } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { inr } from "@/lib/format";
import { initials } from "@/lib/theme";

export default function TenantsScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [flats, setFlats] = useState<Record<string, Flat>>({});
  const [buildings, setBuildings] = useState<Record<string, Building | null>>({});
  const [pendingByTenant, setPendingByTenant] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (!user) return;
    if (!isRefresh) setLoading(true);
    try {
      const tens = (await db.listTenantsForOwner(user.id)).filter((t) => t.status === "active" && t.flat_id);
      setTenants(tens);
      const flatMap: Record<string, Flat> = {};
      const buildingMap: Record<string, Building | null> = {};
      const pending: Record<string, number> = {};
      for (const t of tens) {
        if (!t.flat_id) continue;
        const flat = await db.getFlat(t.flat_id);
        if (flat) flatMap[t.flat_id] = flat;
        buildingMap[t.flat_id] = await db.buildingOfFlat(t.flat_id);
        const bills = await db.billsOfTenant(t.id);
        pending[t.id] = bills.filter((b) => b.status === "pending").reduce((a, b) => a + b.total_amount, 0);
      }
      setFlats(flatMap);
      setBuildings(buildingMap);
      setPendingByTenant(pending);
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

  const list = useMemo(
    () => tenants.filter((t) => t.full_name.toLowerCase().includes(query.trim().toLowerCase())),
    [tenants, query],
  );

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
      <TopBar title="Tenants" subtitle={`${tenants.length} active`} />
      <Screen>
        <ScreenTitle title="Tenants" subtitle="Tap anyone for their full profile" />
        <ClayInput placeholder="Search by name" value={query} onChangeText={setQuery} />
        {list.length === 0 ? (
          <EmptyState icon={<Users size={24} color={colors.mutedForeground} />} title="No tenants found" body="Try a different name." />
        ) : (
          list.map((t) => {
            const flat = t.flat_id ? flats[t.flat_id] : undefined;
            const building = t.flat_id ? buildings[t.flat_id] : null;
            const pending = pendingByTenant[t.id] ?? 0;
            return (
              <Pressable key={t.id} onPress={() => router.push(`/owner/tenants/${t.id}`)}>
                <ClayCard>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                    <View style={{ width: 44, height: 44, borderRadius: 16, overflow: "hidden" }}>
                      <ClayCard primary style={{ width: 44, height: 44, padding: 0, alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.primaryForeground }}>{initials(t.full_name)}</Text>
                      </ClayCard>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{t.full_name}</Text>
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                        {building?.name} · Flat {flat?.flat_number}
                      </Text>
                    </View>
                    {pending > 0 ? (
                      <ClayBadge tone="warning">{inr(pending)}</ClayBadge>
                    ) : (
                      <ClayBadge tone="success">Clear</ClayBadge>
                    )}
                    <ChevronRight size={16} color={colors.mutedForeground} />
                  </View>
                </ClayCard>
              </Pressable>
            );
          })
        )}
      </Screen>
    </ScrollView>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ComponentType } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { BtnLabel, ClayButton } from "@/components/clay/clay";
import { readableError, withTimeout } from "@/lib/async";
import {
  ArrowUpRight,
  Building2,
  ClipboardList,
  DoorOpen,
  IndianRupee,
  MessageCircle,
  Percent,
  Users,
} from "lucide-react-native";
import { ClayBadge, ClayCard, IconWell } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import { BarPairChart, LineTrend } from "@/components/charts";
import type { Bill, Building, Flat, Tenant } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { currentMonthKey, inr, monthLabel, toBillMonth } from "@/lib/format";

export default function OwnerDashboard() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user } = useAuth();
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [flats, setFlats] = useState<Flat[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [pending, setPending] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (!user) return;
    if (!isRefresh) setLoading(true);
    setLoadError(null);
    try {
      const snapshot = await withTimeout(db.ownerDashboardSnapshot(user.id), 15000, "Owner dashboard");
      setBuildings(snapshot.buildings);
      setFlats(snapshot.flats);
      setTenants(snapshot.tenants);
      setBills(snapshot.bills);
      setPending(snapshot.joins.length + snapshot.moves.length);
    } catch (e) {
      if (__DEV__) console.warn(e);
      setLoadError(readableError(e, "Could not load the owner dashboard."));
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

  const month = currentMonthKey();
  const billMonth = toBillMonth(month);
  const monthBills = useMemo(() => bills.filter((b) => toBillMonth(b.month) === billMonth), [bills, billMonth]);
  const collected = monthBills.filter((b) => b.status === "paid").reduce((a, b) => a + b.total_amount, 0);
  const due = monthBills.filter((b) => b.status === "pending").reduce((a, b) => a + b.total_amount, 0);
  const occupancy =
    flats.length === 0 ? 0 : Math.round((flats.filter((f) => f.status === "occupied").length / flats.length) * 100);

  const rentCollection = useMemo(() => {
    const months: { month: string; collected: number; due: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const key = currentMonthKey(d);
      const billMonthKey = toBillMonth(key);
      const rows = bills.filter((b) => toBillMonth(b.month) === billMonthKey);
      months.push({
        month: d.toLocaleDateString("en-IN", { month: "short" }),
        collected: rows.filter((b) => b.status === "paid").reduce((a, b) => a + b.total_amount, 0),
        due: rows.reduce((a, b) => a + b.total_amount, 0),
      });
    }
    return months;
  }, [bills]);

  const occupancyTrend = useMemo(
    () => rentCollection.map((r) => ({ month: r.month, value: occupancy })),
    [rentCollection, occupancy],
  );

  const activity = useMemo(() => {
    const items: { id: string; text: string; time: string; tone: "success" | "warning" | "accent" | "default" }[] = [];
    for (const b of bills.slice(0, 4)) {
      const tenant = tenants.find((t) => t.id === b.tenant_id);
      items.push({
        id: b.id,
        text:
          b.status === "paid"
            ? `${tenant?.full_name ?? "Tenant"} paid ${monthLabel(b.month)} bill`
            : `${tenant?.full_name ?? "Tenant"} has pending ${monthLabel(b.month)} bill`,
        time: new Date(b.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
        tone: b.status === "paid" ? "success" : "warning",
      });
    }
    return items;
  }, [bills, tenants]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", padding: 28, gap: 14 }}>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 24, color: colors.foreground }}>Dashboard unavailable</Text>
        <Text style={{ fontFamily: "Nunito_500Medium", lineHeight: 21, color: colors.mutedForeground }}>{loadError}</Text>
        <ClayButton variant="primary" size="lg" onPress={() => void load()}>
          <BtnLabel color={colors.primaryForeground}>Try again</BtnLabel>
        </ClayButton>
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
      <TopBar title="Dashboard" subtitle={`Owner · ${monthLabel(month)}`} />
      <Screen>
        <ClayCard primary>
          <Text
            style={{
              fontFamily: "Nunito_800ExtraBold",
              fontSize: 11,
              letterSpacing: 1.2,
              textTransform: "uppercase",
              color: colors.primaryForeground,
              opacity: 0.8,
            }}
          >
            Collected this month
          </Text>
          <Text style={{ marginTop: 8, fontFamily: "Baloo2_800ExtraBold", fontSize: 36, color: colors.primaryForeground }}>
            {inr(collected)}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8 }}>
            <ArrowUpRight size={16} color={colors.primaryForeground} />
            <Text style={{ color: colors.primaryForeground, opacity: 0.85 }}>{inr(due)} still outstanding</Text>
          </View>
        </ClayCard>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          <Kpi icon={Building2} label="Buildings" value={String(buildings.length)} />
          <Kpi icon={Users} label="Tenants" value={String(tenants.filter((t) => t.status === "active").length)} />
          <Kpi icon={Percent} label="Occupancy" value={`${occupancy}%`} />
          <Kpi icon={IndianRupee} label="Flats" value={String(flats.length)} />
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {[
            { label: "Properties", href: "/owner/properties", icon: DoorOpen },
            { label: "Tenants", href: "/owner/tenants", icon: Users },
            { label: "Messages", href: "/owner/messages", icon: MessageCircle },
            { label: "Requests", href: "/owner/requests", icon: ClipboardList },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Pressable key={item.href} onPress={() => router.push(item.href as never)} style={{ width: "48%" }}>
                <ClayCard>
                  <Icon size={18} color={colors.primary} />
                  <Text style={{ marginTop: 10, fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{item.label}</Text>
                </ClayCard>
              </Pressable>
            );
          })}
        </View>

        <ClayCard>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View>
              <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Rent collection</Text>
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>Collected vs billed</Text>
            </View>
            <ClayBadge tone="success">Live</ClayBadge>
          </View>
          <BarPairChart data={rentCollection} />
        </ClayCard>

        <ClayCard>
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Occupancy</Text>
          <LineTrend data={occupancyTrend} color={colors.accent} />
        </ClayCard>

        <Pressable onPress={() => router.push("/owner/requests")}>
          <ClayCard>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              <IconWell>
                <ClipboardList size={20} color={colors.primary} />
              </IconWell>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{pending} pending requests</Text>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                  Join and move-out approvals
                </Text>
              </View>
              <ArrowUpRight size={18} color={colors.mutedForeground} />
            </View>
          </ClayCard>
        </Pressable>

        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Recent activity</Text>
        <ClayCard>
          {activity.length === 0 ? (
            <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>No recent billing activity.</Text>
          ) : (
            activity.map((item) => (
              <View key={item.id} style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    marginTop: 6,
                    backgroundColor:
                      item.tone === "success"
                        ? colors.success
                        : item.tone === "warning"
                          ? colors.warning
                          : item.tone === "accent"
                            ? colors.accent
                            : colors.mutedForeground,
                  }}
                />
                <View>
                  <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 13, color: colors.foreground }}>{item.text}</Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>{item.time}</Text>
                </View>
              </View>
            ))
          )}
        </ClayCard>
      </Screen>
    </ScrollView>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
}: {
  icon: ComponentType<{ size?: number; color?: string }>;
  label: string;
  value: string;
}) {
  const { colors } = useAppState();
  return (
    <View style={{ width: "48%" }}>
      <ClayCard>
        <Icon size={18} color={colors.primary} />
        <Text style={{ marginTop: 12, fontFamily: "Baloo2_800ExtraBold", fontSize: 24, color: colors.foreground }}>{value}</Text>
        <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 12, color: colors.mutedForeground }}>{label}</Text>
      </ClayCard>
    </View>
  );
}

import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft, BellRing, Mail, ShieldAlert, Clock, Bell } from "lucide-react-native";
import { EmptyState, IconWell, ScreenTitle } from "@/components/clay/clay";
import { Screen } from "@/components/clay/shell";
import { useAppState } from "@/lib/app-state";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { useCallback, useEffect, useState } from "react";

type ParentNotification = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
  type: string;
  data: Record<string, unknown> | null;
};

const TYPE_ICONS: Record<string, React.ElementType> = {
  app_updates: Bell,
  chat_alerts: Mail,
  reading_reminders: Clock,
  maintenance: ShieldAlert,
};

export default function NotificationsScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const role = profile?.role ?? "tenant";
  const [items, setItems] = useState<ParentNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!user) { setItems([]); setLoading(false); return; }
    const { data, error } = await supabase
      .from("notifications")
      .select("id,title,body,created_at,read_at,type,data")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (!error) setItems((data ?? []) as ParentNotification[]);
    else if (__DEV__) console.warn("[Notifications] load failed", error);
    setLoading(false);
  }, [user]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!user) return;
    const channel = supabase.channel(`notification-inbox:${user.id}`).on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` }, () => { void load(); }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user, load]);
  const markRead = async (id: string) => {
    if (!user) return;
    const now = new Date().toISOString();
    const { error } = await supabase.from("notifications").update({ read_at: now }).eq("id", id).eq("user_id", user.id).is("read_at", null);
    if (!error) setItems((old) => old.map((n) => n.id === id ? { ...n, read_at: now } : n));
  };
  const markAllRead = async () => {
    if (!user) return;
    const now = new Date().toISOString();
    const { error } = await supabase.from("notifications").update({ read_at: now }).eq("user_id", user.id).is("read_at", null);
    if (!error) setItems((old) => old.map((n) => ({ ...n, read_at: now })));
  };
  const unread = items.filter((n) => !n.read_at).length;
  const insets = useSafeAreaInsets();

  const handlePress = useCallback((item: ParentNotification) => {
    if (!item.read_at) void markRead(item.id);
    const route = (item.data ?? {})?.route as string | undefined;
    if (typeof route === "string" && route.startsWith("/")) {
      const allowed = role === "owner" ? route.startsWith("/owner") : route.startsWith("/tenant");
      if (allowed) void router.push(route);
    }
  }, [role, router, markRead]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Pressable onPress={() => router.back()}>
          <IconWell>
            <ArrowLeft size={18} color={colors.mutedForeground} />
          </IconWell>
        </Pressable>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>Notifications</Text>
        {unread > 0 ? (
          <Pressable onPress={markAllRead}>
            <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 12, color: colors.primary }}>Mark all read</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView>
        <Screen>
          <ScreenTitle title="Recent" subtitle={`${unread} unread`} />
          {loading ? (
            <Text style={{ padding: 20, color: colors.mutedForeground }}>Loading notifications…</Text>
          ) : items.length === 0 ? (
            <EmptyState icon={<BellRing size={24} color={colors.mutedForeground} />} title="All quiet" body="General Peyren updates will show up here." />
          ) : items.map((item) => {
            const Icon = TYPE_ICONS[item.type] ?? Bell;
            return (
              <Pressable
                key={item.id}
                onPress={() => void handlePress(item)}
                style={{ marginVertical: 6, padding: 16, borderRadius: 16, backgroundColor: colors.secondary, borderWidth: item.read_at ? 0 : 1, borderColor: colors.primary }}
              >
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                  <View style={{ paddingTop: 2 }}>
                    <Icon size={18} color={item.read_at ? colors.mutedForeground : colors.primary} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{item.title}</Text>
                    <Text style={{ marginTop: 5, fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>{item.body}</Text>
                    <Text style={{ marginTop: 8, fontSize: 11, color: colors.mutedForeground }}>
                      {new Date(item.created_at).toLocaleString("en-IN")}{item.read_at ? " · Read" : " · Unread"}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </Screen>
      </ScrollView>
    </View>
  );
}

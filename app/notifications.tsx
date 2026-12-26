import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft, BellRing } from "lucide-react-native";
import { EmptyState, IconWell, ScreenTitle } from "@/components/clay/clay";
import { Screen } from "@/components/clay/shell";
import { useAppState } from "@/lib/app-state";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { useCallback, useEffect, useState } from "react";

type ParentNotification = { id: string; title: string; body: string; created_at: string; read_at: string | null };
export default function NotificationsScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user } = useAuth();
  const [items, setItems] = useState<ParentNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!user) { setItems([]); setLoading(false); return; }
    const { data, error } = await supabase.from("notifications").select("id,title,body,created_at,read_at").eq("user_id", user.id).eq("type", "app_updates").order("created_at", { ascending: false });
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
  const unread = items.filter((n) => !n.read_at).length;
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Pressable onPress={() => router.back()}>
          <IconWell>
            <ArrowLeft size={18} color={colors.mutedForeground} />
          </IconWell>
        </Pressable>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>Notifications</Text>
      </View>
      <ScrollView>
        <Screen>
          <ScreenTitle title="Recent" subtitle={`${unread} unread`} />
          {loading ? (
            <Text style={{ padding: 20, color: colors.mutedForeground }}>Loading notifications…</Text>
          ) : items.length === 0 ? (
            <EmptyState icon={<BellRing size={24} color={colors.mutedForeground} />} title="All quiet" body="General Peyren updates will show up here." />
          ) : items.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => { if (!item.read_at) void markRead(item.id); }}
              style={{ marginVertical: 6, padding: 16, borderRadius: 16, backgroundColor: colors.secondary, borderWidth: item.read_at ? 0 : 1, borderColor: colors.primary }}
            >
              <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{item.title}</Text>
              <Text style={{ marginTop: 5, fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>{item.body}</Text>
              <Text style={{ marginTop: 8, fontSize: 11, color: colors.mutedForeground }}>
                {new Date(item.created_at).toLocaleString("en-IN")}{item.read_at ? " · Read" : " · Unread"}
              </Text>
            </Pressable>
          ))}
        </Screen>
      </ScrollView>
    </View>
  );
}

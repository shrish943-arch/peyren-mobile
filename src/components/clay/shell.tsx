import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { Bell, Moon, Sun } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClaySurface, IconWell } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { initials } from "@/lib/theme";
import { supabase } from "@/lib/supabase";
import * as db from "@/lib/db";

export interface TabItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ size?: number; color?: string }>;
  exact?: boolean;
  center?: boolean;
}

export function TopBar({ title, subtitle }: { title: string; subtitle?: string }) {
  const { theme, toggleTheme, colors } = useAppState();
  const { profile, user } = useAuth();
  const [hasParentUnread, setHasParentUnread] = useState(false);

  useEffect(() => {
    if (!user) { setHasParentUnread(false); return; }
    let active = true;
    const load = async () => {
      const { count, error } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("type", "app_updates")
        .is("read_at", null);
      if (active && !error) setHasParentUnread((count ?? 0) > 0);
    };
    void load();
    const channel = supabase.channel(`parent-notifications:${user.id}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` }, () => { void load(); })
      .subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [user]);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const role = profile?.role ?? "tenant";
  const name = profile?.full_name ?? "Peyren";

  return (
    <View style={[styles.top, { paddingTop: insets.top + 8, backgroundColor: colors.background }]}>
      <View style={styles.topRow}>
        <Pressable
          onPress={() => router.push(role === "owner" ? "/owner/settings" : "/tenant/settings")}
        >
          <ClaySurface surface="primary" radius={16} style={styles.avatar}>
            <Text style={[styles.avatarText, { color: colors.primaryForeground }]}>
              {initials(name)}
            </Text>
          </ClaySurface>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.kicker, { color: colors.mutedForeground }]} numberOfLines={1}>
            {subtitle ?? "Peyren"}
          </Text>
          <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <Pressable onPress={toggleTheme}>
          <IconWell>
            {theme === "dark" ? (
              <Sun size={18} color={colors.mutedForeground} />
            ) : (
              <Moon size={18} color={colors.mutedForeground} />
            )}
          </IconWell>
        </Pressable>
        <Pressable onPress={() => router.push("/notifications")}>
          <View style={{ position: "relative" }}>
            <IconWell>
              <Bell size={18} color={colors.mutedForeground} />
            </IconWell>
            {hasParentUnread ? (
              <View style={{ position: "absolute", top: 2, right: 2, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.destructive, borderWidth: 1, borderColor: colors.background }} />
            ) : null}
          </View>
        </Pressable>
      </View>
    </View>
  );
}

export function Screen({ children }: { children: React.ReactNode }) {
  return <View style={[styles.screen, { width: "100%", maxWidth: "100%" }]}>{children}</View>;
}

export function BottomDock({ items }: { items: TabItem[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const role = profile?.role === "owner" ? "owner" : "tenant";
  const [hasPendingRequests, setHasPendingRequests] = React.useState(false);
  const [hasUnreadChat, setHasUnreadChat] = React.useState(false);
  const insets = useSafeAreaInsets();

  const loadIndicators = React.useCallback(async () => {
    if (!user) {
      setHasPendingRequests(false);
      setHasUnreadChat(false);
      return;
    }
    try {
      const tasks: Promise<unknown>[] = [
        db.listConversationsForUser(user.id, role).then((rows) =>
          setHasUnreadChat(rows.some((row) => row.unread_count > 0)),
        ),
      ];
      if (role === "owner") {
        tasks.push(
          Promise.all([
            db.listPendingJoinRequests(user.id),
            db.listMoveOutRequests(user.id),
          ]).then(([joins, moves]) => setHasPendingRequests(joins.length + moves.length > 0)),
        );
      } else {
        setHasPendingRequests(false);
      }
      await Promise.all(tasks);
    } catch (error) {
      if (__DEV__) console.warn("[BottomDock] indicator refresh failed", error);
    }
  }, [user, role]);

  useEffect(() => {
    void loadIndicators();
  }, [loadIndicators, pathname]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`dock-indicators:${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => { void loadIndicators(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, () => { void loadIndicators(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "join_requests" }, () => { void loadIndicators(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user, loadIndicators]);

  return (
    <View style={[styles.dockWrap, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <ClaySurface radius={32} style={styles.dock}>
        {items.map((item) => {
          const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
          const Icon = item.icon;
          if (item.center) {
            return (
              <Pressable key={item.to} onPress={() => router.push(item.to as never)} style={styles.centerBtn}>
                <ClaySurface surface="primary" radius={999} style={styles.centerInner}>
                  <Icon size={24} color={colors.primaryForeground} />
                </ClaySurface>
              </Pressable>
            );
          }
          const showDot =
            (role === "owner" && item.to === "/owner/requests" && hasPendingRequests) ||
            (item.to.endsWith("/messages") && hasUnreadChat);
          return (
            <Pressable
              key={item.to}
              onPress={() => router.push(item.to as never)}
              style={{ flex: 1, alignItems: "center" }}
            >
              <ClaySurface surface={active ? "inset" : "clay"} radius={16} style={styles.tab}>
                <View style={{ position: "relative" }}>
                  <Icon size={20} color={active ? colors.primary : colors.mutedForeground} />
                  {showDot ? (
                    <View style={{ position: "absolute", top: -3, right: -5, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.destructive, borderWidth: 1, borderColor: colors.background }} />
                  ) : null}
                </View>
                <Text style={[styles.tabLabel, { color: active ? colors.primary : colors.mutedForeground }]}>
                  {item.label}
                </Text>
              </ClaySurface>
            </Pressable>
          );
        })}
      </ClaySurface>
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: "Nunito_800ExtraBold",
    fontSize: 13,
  },
  kicker: {
    fontFamily: "Nunito_800ExtraBold",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 1.4,
  },
  title: {
    fontFamily: "Baloo2_800ExtraBold",
    fontSize: 18,
  },
  screen: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 140,
    gap: 16,
  },
  dockWrap: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 0,
  },
  dock: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  tab: {
    minWidth: 56,
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 6,
    gap: 2,
  },
  tabLabel: {
    fontFamily: "Nunito_800ExtraBold",
    fontSize: 10,
  },
  centerBtn: {
    marginTop: -28,
  },
  centerInner: {
    width: 64,
    height: 64,
    alignItems: "center",
    justifyContent: "center",
  },
});

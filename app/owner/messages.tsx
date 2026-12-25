import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Megaphone, Send } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClayInput, ClaySurface, ScreenTitle } from "@/components/clay/clay";
import { ClaySheet } from "@/components/clay/sheet";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Building, Message, Tenant } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { initials } from "@/lib/theme";

export default function MessagesScreen() {
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const [tab, setTab] = useState<"chats" | "broadcasts">("chats");
  const [openThread, setOpenThread] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastText, setBroadcastText] = useState("");
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [buildingId, setBuildingId] = useState("");
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (!user) return;
    if (!isRefresh) setLoading(true);
    try {
      const blds = await db.listOwnerBuildings(user.id);
      setBuildings(blds);
      if (!buildingId && blds[0]) setBuildingId(blds[0].id);
      const tens = await db.listTenantsForOwner(user.id);
      setTenants(tens.filter((t) => t.status === "active"));
      const allMsgs: Message[] = [];
      for (const b of blds) {
        allMsgs.push(...(await db.messagesForBuilding(b.id)));
      }
      setMessages(allMsgs.sort((a, b) => a.created_at.localeCompare(b.created_at)));
    } catch (e) {
      if (__DEV__) console.warn(e);
      Alert.alert(
        "Messages",
        e instanceof Error ? e.message : "Chat is unavailable until a messages table exists in production.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, buildingId]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load(true);
  }, [load]);

  useEffect(() => {
    load();
  }, [load]);

  const threads = useMemo(() => {
    return tenants.map((tenant) => {
      const threadMsgs = messages.filter(
        (m) =>
          !m.is_broadcast &&
          (m.sender_id === tenant.auth_user_id || m.recipient_id === tenant.auth_user_id),
      );
      const last = threadMsgs[threadMsgs.length - 1] ?? null;
      const unread = threadMsgs.filter((m) => !m.is_read && m.recipient_id === user?.id).length;
      return { tenant, last, unread };
    });
  }, [tenants, messages, user?.id]);

  const broadcasts = useMemo(() => messages.filter((m) => m.is_broadcast).reverse(), [messages]);
  const active = threads.find((t) => t.tenant.id === openThread) ?? null;
  const activeMessages = active
    ? messages.filter(
        (m) =>
          !m.is_broadcast &&
          (m.sender_id === active.tenant.auth_user_id || m.recipient_id === active.tenant.auth_user_id),
      )
    : [];

  const send = async () => {
    if (!draft.trim() || !active || !user) return;
    const bid =
      buildingId ||
      (await db.buildingOfFlat(active.tenant.flat_id))?.id ||
      buildings[0]?.id;
    if (!bid) return;
    try {
      await db.sendMessage({
        sender_id: user.id,
        sender_name: profile?.full_name || "Owner",
        recipient_id: active.tenant.auth_user_id,
        building_id: bid,
        content: draft.trim(),
      });
      const unread = activeMessages.filter((m) => !m.is_read && m.recipient_id === user.id).map((m) => m.id);
      if (unread.length) await db.markMessagesRead(unread);
      setDraft("");
      await load();
    } catch (e) {
      Alert.alert("Send failed", e instanceof Error ? e.message : "Try again");
    }
  };

  const sendBroadcast = async () => {
    if (!broadcastText.trim() || !buildingId || !user) return;
    try {
      await db.sendMessage({
        sender_id: user.id,
        sender_name: profile?.full_name || "Owner",
        recipient_id: null,
        building_id: buildingId,
        content: broadcastText.trim(),
        is_broadcast: true,
      });
      setBroadcastText("");
      setBroadcastOpen(false);
      setTab("broadcasts");
      await load();
    } catch (e) {
      Alert.alert("Broadcast failed", e instanceof Error ? e.message : "Try again");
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
      <TopBar title="Messages" subtitle="Tenant chats" />
      <Screen>
        <ScreenTitle title="Messages" subtitle="Reply fast, broadcast when it matters" />
        <ClaySurface surface="inset" radius={999} style={{ flexDirection: "row", padding: 4, gap: 4 }}>
          {(["chats", "broadcasts"] as const).map((key) => (
            <Pressable key={key} onPress={() => setTab(key)} style={{ flex: 1 }}>
              {tab === key ? (
                <ClaySurface surface="primary" radius={999} style={{ paddingVertical: 10, alignItems: "center" }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.primaryForeground, textTransform: "capitalize" }}>{key}</Text>
                </ClaySurface>
              ) : (
                <View style={{ paddingVertical: 10, alignItems: "center" }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.mutedForeground, textTransform: "capitalize" }}>{key}</Text>
                </View>
              )}
            </Pressable>
          ))}
        </ClaySurface>

        {tab === "chats"
          ? threads.map(({ tenant, last, unread }) => (
              <Pressable
                key={tenant.id}
                onPress={async () => {
                  setOpenThread(tenant.id);
                  const unreadIds = messages
                    .filter((m) => !m.is_broadcast && !m.is_read && m.recipient_id === user?.id && (m.sender_id === tenant.auth_user_id || m.recipient_id === tenant.auth_user_id))
                    .map((m) => m.id);
                  if (unreadIds.length) {
                    await db.markMessagesRead(unreadIds);
                    await load();
                  }
                }}
              >
                <ClayCard>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                    <ClaySurface surface="primary" radius={16} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.primaryForeground }}>{initials(tenant.full_name)}</Text>
                    </ClaySurface>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{tenant.full_name}</Text>
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }} numberOfLines={1}>
                        {last?.content ?? "No messages yet"}
                      </Text>
                    </View>
                    {unread ? <ClayBadge tone="accent">new</ClayBadge> : null}
                  </View>
                </ClayCard>
              </Pressable>
            ))
          : (
            <>
              <ClayButton variant="primary" size="lg" onPress={() => setBroadcastOpen(true)}>
                <Megaphone size={18} color={colors.primaryForeground} />
                <BtnLabel color={colors.primaryForeground}>New broadcast</BtnLabel>
              </ClayButton>
              {broadcasts.map((m) => (
                <ClayCard key={m.id}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <ClayBadge tone="accent">{buildings.find((b) => b.id === m.building_id)?.name ?? "Building"}</ClayBadge>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                      {new Date(m.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                    </Text>
                  </View>
                  <Text style={{ marginTop: 12, fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.foreground }}>{m.content}</Text>
                </ClayCard>
              ))}
            </>
          )}
      </Screen>

      <ClaySheet open={Boolean(active)} onClose={() => setOpenThread(null)} title={active?.tenant.full_name ?? ""} subtitle="Direct message">
        <View style={{ gap: 12 }}>
          {activeMessages.map((m) => {
            const mine = m.sender_id === user?.id;
            return (
              <View key={m.id} style={{ alignItems: mine ? "flex-end" : "flex-start" }}>
                <ClaySurface surface={mine ? "primary" : "inset"} radius={24} style={{ maxWidth: "78%", paddingHorizontal: 16, paddingVertical: 12 }}>
                  <Text style={{ fontFamily: "Nunito_500Medium", color: mine ? colors.primaryForeground : colors.foreground }}>{m.content}</Text>
                </ClaySurface>
              </View>
            );
          })}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <ClayInput placeholder="Write a reply" value={draft} onChangeText={setDraft} onSubmitEditing={send} />
            </View>
            <Pressable onPress={send}>
              <ClaySurface surface="primary" radius={16} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
                <Send size={18} color={colors.primaryForeground} />
              </ClaySurface>
            </Pressable>
          </View>
        </View>
      </ClaySheet>

      <ClaySheet open={broadcastOpen} onClose={() => setBroadcastOpen(false)} title="New broadcast" subtitle="Goes to every tenant in the building">
        <View style={{ gap: 16 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {buildings.map((b) => (
              <Pressable key={b.id} onPress={() => setBuildingId(b.id)}>
                <ClaySurface surface={buildingId === b.id ? "primary" : "inset"} radius={999} style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
                  <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: buildingId === b.id ? colors.primaryForeground : colors.mutedForeground }}>
                    {b.name}
                  </Text>
                </ClaySurface>
              </Pressable>
            ))}
          </View>
          <ClayInput placeholder="Notice text" value={broadcastText} onChangeText={setBroadcastText} />
          <ClayButton variant="primary" size="lg" onPress={sendBroadcast}>
            <Megaphone size={18} color={colors.primaryForeground} />
            <BtnLabel color={colors.primaryForeground}>Send to tenants</BtnLabel>
          </ClayButton>
        </View>
      </ClaySheet>
    </ScrollView>
  );
}

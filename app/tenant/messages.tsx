import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Megaphone, SendHorizonal } from "lucide-react-native";
import { ClayCard, ClaySurface } from "@/components/clay/clay";
import { TopBar } from "@/components/clay/shell";
import type { Message } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { useTenantSelf } from "@/lib/flow-gates";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function TenantMessages() {
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const { building, loading: tenantLoading } = useTenantSelf();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState("");
  const [thread, setThread] = useState<Message[]>([]);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!building || !user) {
      setThread([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setOwnerId(building.owner_id);
      const msgs = await db.messagesForBuilding(building.id);
      const filtered = msgs.filter((m) => {
        if (m.is_broadcast) return true;
        return m.sender_id === user.id || m.recipient_id === user.id;
      });
      setThread(filtered);
      const unread = filtered.filter((m) => !m.is_read && m.recipient_id === user.id).map((m) => m.id);
      if (unread.length) await db.markMessagesRead(unread);
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoading(false);
    }
  }, [building, user]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  useEffect(() => {
    load();
  }, [load]);

  async function send() {
    if (!draft.trim() || !building || !user || !ownerId) return;
    setSending(true);
    try {
      await db.sendMessage({
        sender_id: user.id,
        sender_name: profile?.full_name || "Tenant",
        recipient_id: ownerId,
        building_id: building.id,
        content: draft.trim(),
      });
      setDraft("");
      await load();
    } catch (e) {
      Alert.alert("Send failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setSending(false);
    }
  }

  if (tenantLoading || loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <TopBar title="Owner" subtitle={building ? building.name : "Messages"} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 160, gap: 12 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            progressBackgroundColor={colors.background}
          />
        }
      >
        {thread.length === 0 ? (
          <ClayCard>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>Chat unavailable</Text>
            <Text style={{ marginTop: 6, fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
              Production Supabase has no `messages` table yet. Add it (matching the web app schema) to enable chat —
              we did not change your database.
            </Text>
          </ClayCard>
        ) : null}
        {thread.map((m) => {
          const mine = m.sender_id === user?.id;
          if (m.is_broadcast) {
            return (
              <ClayCard key={m.id}>
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <Megaphone size={18} color={colors.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", color: colors.mutedForeground }}>
                      Announcement
                    </Text>
                    <Text style={{ marginTop: 4, fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.foreground }}>{m.content}</Text>
                  </View>
                </View>
              </ClayCard>
            );
          }
          return (
            <View key={m.id} style={{ alignItems: mine ? "flex-end" : "flex-start" }}>
              <ClaySurface surface={mine ? "primary" : "clay"} radius={24} style={{ maxWidth: "78%", paddingHorizontal: 16, paddingVertical: 12 }}>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: mine ? colors.primaryForeground : colors.foreground }}>{m.content}</Text>
                <Text style={{ marginTop: 4, fontSize: 10, fontFamily: "Nunito_500Medium", color: mine ? colors.primaryForeground : colors.mutedForeground, opacity: 0.7 }}>
                  {new Date(m.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                </Text>
              </ClaySurface>
            </View>
          );
        })}
      </ScrollView>
      <View style={{ position: "absolute", left: 20, right: 20, bottom: 110 + insets.bottom }}>
        <ClaySurface radius={999} style={{ flexDirection: "row", alignItems: "center", padding: 8, paddingLeft: 16 }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={send}
            editable={!sending}
            placeholder="Write a message…"
            placeholderTextColor={colors.mutedForeground}
            style={{ flex: 1, fontFamily: "Nunito_500Medium", color: colors.foreground }}
          />
          <Pressable onPress={send} disabled={sending}>
            <ClaySurface surface="primary" radius={999} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
              <SendHorizonal size={18} color={colors.primaryForeground} />
            </ClaySurface>
          </Pressable>
        </ClaySurface>
      </View>
    </KeyboardAvoidingView>
  );
}

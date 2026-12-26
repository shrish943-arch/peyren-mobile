import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ChevronRight, MessageCircle } from "lucide-react-native";
import { ClayBadge, ClayCard, ClaySurface, ScreenTitle, EmptyState } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { ConversationWithLastMessage } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { useUserConversationsRealtime } from "@/lib/chat-realtime";
import { ConversationThread } from "@/components/chat/ConversationThread";

export default function OwnerMessagesScreen() {
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const [conversations, setConversations] = useState<ConversationWithLastMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<ConversationWithLastMessage | null>(null);
  const [threadOpen, setThreadOpen] = useState(false);
  const conversationsInitialized = useRef(false);
  const loadConversationsInFlight = useRef(false);

  const loadConversations = useCallback(async () => {
    if (!user) return;
    if (loadConversationsInFlight.current) return;
    loadConversationsInFlight.current = true;
    setLoading(true);
    try {
      const role = (profile?.role as "owner" | "tenant") ?? "owner";

      // Auto-create conversations for all active tenancies (once per mount)
      if (!conversationsInitialized.current) {
        conversationsInitialized.current = true;
        try {
          const tenancies = await db.getActiveTenanciesForOwner(user.id);
          const results = await Promise.allSettled(
            tenancies.map((t) => db.getOrCreateConversationForTenancy(t.id)),
          );
          results.forEach((result, idx) => {
            if (result.status === "rejected") {
              if (__DEV__) console.warn("Failed to auto-create owner conversation for tenancy", tenancies[idx]?.id, result.reason);
            }
          });
        } catch (e) {
          if (__DEV__) console.warn("Failed to auto-create owner conversations:", e);
          // Non-fatal: continue to load existing conversations
        }
      }

      const rows = await db.listConversationsForUser(user.id, role);
      setConversations(rows);
    } catch (e) {
      if (__DEV__) console.warn(e);
      Alert.alert("Messages", "Failed to load conversations.");
    } finally {
      loadConversationsInFlight.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, profile?.role]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  const conversationIds = useMemo(() => conversations.map((c) => c.id), [conversations]);
  const role = (profile?.role as "owner" | "tenant") ?? "owner";

  useUserConversationsRealtime(
    user?.id ?? null,
    role,
    conversationIds,
    (msg) => {
      setConversations((prev) => {
        const existing = prev.find((c) => c.id === msg.conversation_id);
        if (!existing) return prev;
        const updated = { ...existing, last_message: msg, last_message_at: msg.created_at, updated_at: msg.created_at };
        return [updated, ...prev.filter((c) => c.id !== msg.conversation_id)];
      });
    },
    (msg) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === msg.conversation_id ? { ...c, last_message: msg, last_message_at: msg.created_at } : c,
        ),
      );
    },
  );

  const handlePress = (conv: ConversationWithLastMessage) => {
    setSelected(conv);
    setThreadOpen(true);
  };

  const onMessageSent = useCallback(() => {
    void loadConversations();
  }, [loadConversations]);

  const unreadTotal = useMemo(() => conversations.reduce((s, c) => s + c.unread_count, 0), [conversations]);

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
        <RefreshControl refreshing={refreshing} onRefresh={loadConversations} colors={[colors.primary]} />
      }
    >
      <TopBar title="Messages" subtitle="Tenant chats" />
      <Screen>
        <ScreenTitle title="Messages" subtitle="Reply fast, broadcast when it matters" />
        {unreadTotal > 0 ? (
          <ClayBadge tone="accent">{unreadTotal} unread</ClayBadge>
        ) : null}
        {conversations.length === 0 ? (
          <EmptyState
            icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
              <MessageCircle size={24} color={colors.mutedForeground} />
            </ClaySurface>}
            title="No conversations yet"
            body="Start a conversation with a tenant from one of your buildings."
          />
        ) : (
          <FlatList
            data={conversations}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <Pressable onPress={() => handlePress(item)} style={{ paddingHorizontal: 20, paddingVertical: 10 }}>
                <ClayCard style={{ flexDirection: "row", alignItems: "center", gap: 12, width: "100%" }}>
                  <ClaySurface surface="primary" radius={16} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.primaryForeground }}>
                      {item.other_participant_name.split(" ").map((p) => p[0]).join("")}
                    </Text>
                  </ClaySurface>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{item.other_participant_name}</Text>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                      {item.building_name}{item.flat_number ? ` · Flat ${item.flat_number}` : ""}
                    </Text>
                  </View>
                  <View style={{ gap: 4 }}>
                    {item.last_message ? (
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.foreground }}>
                        {item.last_message.content}
                      </Text>
                    ) : (
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.mutedForeground }}>
                        No messages yet
                      </Text>
                    )}
                    {item.last_message_at ? (
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground }}>
                        {new Date(item.last_message_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                      </Text>
                    ) : null}
                    {item.unread_count > 0 ? (
                      <ClayBadge tone="accent">{item.unread_count}</ClayBadge>
                    ) : null}
                  </View>
                  <ChevronRight size={16} color={colors.mutedForeground} />
                </ClayCard>
              </Pressable>
            )}
            contentContainerStyle={{ paddingBottom: 100 }}
          />
        )}
      </Screen>

      {threadOpen && selected && (
        <ConversationThread
          conversationId={selected.id}
          otherParticipantName={selected.other_participant_name}
          buildingName={selected.building_name}
          flatNumber={selected.flat_number}
          onMessageSent={onMessageSent}
        />
      )}
    </ScrollView>
  );
}

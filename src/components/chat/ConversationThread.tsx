import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Send } from "lucide-react-native";
import { ClaySurface } from "@/components/clay/clay";
import { EmptyState } from "@/components/clay/clay";
import { TopBar } from "@/components/clay/shell";
import type { ConversationMessage, DbMessage } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { useConversationRealtime } from "@/lib/chat-realtime";

interface ConversationThreadProps {
  conversationId: string;
  otherParticipantName: string;
  buildingName: string;
  flatNumber: string | null;
  onMessageSent?: () => void;
}

export function ConversationThread({
  conversationId,
  otherParticipantName,
  buildingName,
  flatNumber,
  onMessageSent,
}: ConversationThreadProps) {
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const flatListRef = useRef<FlatList<ConversationMessage>>(null);
  const atBottomRef = useRef(true);

  const loadMessages = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await db.listMessagesForConversation(conversationId, { pageSize: 50 });
      const mine = user.id;
      const mapped: ConversationMessage[] = rows.map((m) => ({
        ...m,
        sender_name: m.sender_id === mine ? (profile?.full_name || (user.role === "owner" ? "Owner" : "Tenant")) : "",
        is_read: !!m.read_at,
      }));
      setMessages(mapped);
      atBottomRef.current = true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load messages");
    } finally {
      setLoading(false);
    }
  }, [conversationId, user, profile?.full_name, user?.role]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useConversationRealtime(
    conversationId,
    (msg) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        const mine = msg.sender_id === user?.id;
        return [
          ...prev,
          {
            ...msg,
            sender_name: mine ? (profile?.full_name || (user?.role === "owner" ? "Owner" : "Tenant")) : "",
            is_read: !!msg.read_at,
          },
        ];
      });
      atBottomRef.current = true;
    },
    (msg) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...msg, sender_name: m.sender_name } : m)),
      );
    },
  );

  const scrollToEnd = useCallback(() => {
    flatListRef.current?.scrollToEnd({ animated: true });
  }, []);

  useEffect(() => {
    if (atBottomRef.current && !loading) {
      scrollToEnd();
    }
  }, [messages, loading, scrollToEnd]);

  const onSend = async () => {
    if (!draft.trim() || !user || sending) return;
    const content = draft.trim();
    setDraft("");
    setSending(true);
    try {
      const sent = await db.sendConversationMessage({
        conversationId,
        senderId: user.id,
        senderName: profile?.full_name || (user.role === "owner" ? "Owner" : "Tenant"),
        content,
      });
      setMessages((prev) => {
        // Avoid duplicates if Realtime already delivered this message.
        if (prev.some((m) => m.id === sent.id)) return prev;
        return [...prev, sent];
      });
      atBottomRef.current = true;
      onMessageSent?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Send failed");
      setDraft(content);
    } finally {
      setSending(false);
    }
  };

  const onMarkRead = useCallback(async () => {
    if (!user) return;
    await db.markConversationMessagesRead(conversationId, user.id);
    setMessages((prev) =>
      prev.map((m) => (m.sender_id !== user.id ? { ...m, is_read: true, read_at: new Date().toISOString() } : m)),
    );
  }, [conversationId, user]);

  useEffect(() => {
    onMarkRead();
  }, [onMarkRead]);

  const renderItem = ({ item }: { item: ConversationMessage }) => {
    const mine = item.sender_id === user?.id;
    return (
      <View key={item.id} style={{ alignItems: mine ? "flex-end" : "flex-start", marginVertical: 4 }}>
        <ClaySurface
          surface={mine ? "primary" : "inset"}
          radius={24}
          style={{
            maxWidth: "80%",
            paddingHorizontal: 14,
            paddingVertical: 10,
            ...(mine ? { alignSelf: "flex-end" } : {}),
          }}
        >
          <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: mine ? colors.primaryForeground : colors.foreground }}>
            {item.content}
          </Text>
          <Text
            style={{
              marginTop: 4,
              fontSize: 10,
              fontFamily: "Nunito_500Medium",
              color: mine ? colors.primaryForeground : colors.mutedForeground,
              opacity: 0.8,
              alignSelf: mine ? "flex-end" : "flex-start",
            }}
          >
            {new Date(item.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
            {item.is_read && !mine ? "  ✓" : ""}
          </Text>
        </ClaySurface>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <TopBar title={otherParticipantName} subtitle={`${buildingName}${flatNumber ? ` · Flat ${flatNumber}` : ""}`} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, gap: 8, paddingBottom: 120 }}
      >
        {loading ? (
          <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : messages.length === 0 ? (
          <EmptyState
            icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
              <Send size={24} color={colors.mutedForeground} />
            </ClaySurface>}
            title="No messages yet"
            body={`Start a conversation with ${otherParticipantName}.`}
          />
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            renderItem={renderItem}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: 100 }}
            showsVerticalScrollIndicator={true}
            onScrollBeginDrag={() => {
              atBottomRef.current = false;
            }}
            onMomentumScrollEnd={() => {
              atBottomRef.current = true;
            }}
          />
        )}
      </ScrollView>

      <View style={{ position: "absolute", left: 16, right: 16, bottom: 24 }}>
        <ClaySurface radius={999} style={{ flexDirection: "row", alignItems: "center", padding: 8, paddingLeft: 14 }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={onSend}
            editable={!sending}
            placeholder="Write a message…"
            placeholderTextColor={colors.mutedForeground}
            style={{ flex: 1, fontFamily: "Nunito_500Medium", color: colors.foreground }}
          />
          <Pressable onPress={onSend} disabled={sending || !draft.trim()}>
            <ClaySurface surface="primary" radius={999} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
              <Send size={18} color={colors.primaryForeground} />
            </ClaySurface>
          </Pressable>
        </ClaySurface>
      </View>

      {error && (
        <View style={{ padding: 16 }}>
          <Text style={{ color: colors.destructive, fontSize: 12, fontFamily: "Nunito_500Medium" }}>{error}</Text>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { ArrowLeft, Send } from "lucide-react-native";
import { ClaySurface } from "@/components/clay/clay";
import { EmptyState } from "@/components/clay/clay";
import { TopBar } from "@/components/clay/shell";
import type { ConversationMessage } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { useConversationRealtime } from "@/lib/chat-realtime";

interface ConversationThreadProps {
  conversationId: string;
  otherParticipantName: string;
  buildingName: string;
  flatNumber: string | null;
  onClose: () => void;
  onMessageSent?: () => void;
}

export function ConversationThread({
  conversationId,
  otherParticipantName,
  buildingName,
  flatNumber,
  onClose,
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
      const mine = msg.sender_id === user?.id;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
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
      // Mark incoming messages as read while the chat is open.
      if (!mine && user) {
        db.markConversationMessagesRead(conversationId, user.id).catch((e) => {
          console.error("Failed to mark incoming messages as read:", e);
        });
      }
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
            {item.is_read && mine ? "  ✓" : ""}
          </Text>
        </ClaySurface>
      </View>
    );
  };

  return (
    <Modal
      visible={true}
      transparent
      animationType="none"
      onRequestClose={() => {
        onClose();
      }}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <StatusBar barStyle="default" />
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior="padding">
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, gap: 8 }}>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <ArrowLeft size={20} color={colors.foreground} strokeWidth={2} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <TopBar title={otherParticipantName} subtitle={`${buildingName}${flatNumber ? ` · Flat ${flatNumber}` : ""}`} />
            </View>
          </View>
          <FlatList
            ref={flatListRef}
            data={messages}
            renderItem={renderItem}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, gap: 8, paddingBottom: 100 }}
            showsVerticalScrollIndicator={true}
            onScrollBeginDrag={() => {
              atBottomRef.current = false;
            }}
            onMomentumScrollEnd={() => {
              atBottomRef.current = true;
            }}
            ListEmptyComponent={
              <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8, paddingBottom: 120 }}>
                <EmptyState
                  icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
                    <Send size={24} color={colors.mutedForeground} />
                  </ClaySurface>}
                  title="No messages yet"
                  body={`Start a conversation with ${otherParticipantName}.`}
                />
              </View>
            }
          />
          <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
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
      </SafeAreaView>
    </Modal>
  );
}

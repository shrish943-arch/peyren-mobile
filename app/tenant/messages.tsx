import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { ChevronRight, Headphones, MessageCircle, Send } from "lucide-react-native";
import { ClayBadge, ClayCard, ClaySurface, ScreenTitle, EmptyState } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Announcement, ConversationWithLastMessage, DisputeWithLastMessage, HelpSessionWithLastMessage } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import * as db from "@/lib/db";
import {
  useAnnouncementsRealtime,
  useConversationRealtime,
  useDisputeMessagesRealtime,
} from "@/lib/chat-realtime";

type Section = "message" | "broadcast";

export default function TenantMessagesScreen() {
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const [section, setSection] = useState<Section>("message");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Tenant / tenancy resolution
  const [tenant, setTenant] = useState<{ id: string; full_name: string; flat_id: string | null } | null>(null);
  const [tenancy, setTenancy] = useState<{ id: string; building_id: string; flat_id: string } | null>(null);
  const [building, setBuilding] = useState<{ id: string; name: string; owner_id: string } | null>(null);

  // Message (private conversation) state
  const [conversations, setConversations] = useState<ConversationWithLastMessage[]>([]);
  const [conversationOpen, setConversationOpen] = useState<ConversationWithLastMessage | null>(null);

  // Broadcast (announcement) state (read-only for tenant)
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const role = (profile?.role as "owner" | "tenant") ?? "tenant";

  const loadConversations = useCallback(async () => {
    if (!user) return;
    const rows = await db.listConversationsForUser(user.id, role);
    setConversations(rows);
  }, [user, role]);

  const loadAnnouncements = useCallback(async (buildingId?: string | null) => {
    // If buildingId is explicitly null, clear announcements
    // If buildingId is undefined (omitted), use current building
    if (buildingId === null) {
      setAnnouncements([]);
      return;
    }
    const bid = buildingId ?? building?.id;
    if (!bid) {
      setAnnouncements([]);
      return;
    }
    const rows = await db.listAnnouncementsForBuilding(bid);
    setAnnouncements(rows);
  }, [building?.id]);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Resolve tenant and tenancy
      const t = await db.getActiveTenantForAuth(user.id);
      setTenant(t ? { id: t.id, full_name: t.full_name, flat_id: t.flat_id } : null);
      if (t) {
        const ten = await db.getActiveTenancyForTenant(t.id);
        setTenancy(ten ? { id: ten.id, building_id: ten.building_id, flat_id: ten.flat_id } : null);
        if (ten) {
          const b = await db.getBuilding(ten.building_id);
          setBuilding(b ? { id: b.id, name: b.name, owner_id: b.owner_id } : null);
          await loadAnnouncements(b?.id ?? null);
        } else {
          setBuilding(null);
          setAnnouncements([]);
        }
      } else {
        setTenant(null);
        setTenancy(null);
        setBuilding(null);
        setAnnouncements([]);
      }

      await loadConversations();
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, role, loadConversations, loadAnnouncements]);

  // Realtime: announcements for the tenant's building
  useAnnouncementsRealtime(
    building?.id ?? null,
    useCallback(() => {
      loadAnnouncements();
    }, [loadAnnouncements]),
  );

  // Realtime: conversation list updates for this tenant
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`realtime:tenant:${user.id}:conversations`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversations",
          filter: `tenant_id=eq.${user.id}`,
        },
        () => {
          loadConversations();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
          filter: `tenant_id=eq.${user.id}`,
        },
        () => {
          loadConversations();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadConversations]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const unreadTotal = useMemo(
    () => conversations.reduce((s, c) => s + c.unread_count, 0),
    [conversations],
  );

  const tabLabels: Record<Section, string> = {
    message: "Message",
    broadcast: "Broadcast",
  };

  const renderSectionHeader = () => {
    const tabs = ["message", "broadcast"] as Section[];
    return (
      <View style={{ paddingHorizontal: 20, paddingVertical: 12 }}>
        <TopBar title="Communication" subtitle="Message · Broadcast" />
        <ScreenTitle title="Communication" subtitle="Choose a section below" />
        {unreadTotal > 0 && <ClayBadge tone="accent">{unreadTotal} unread</ClayBadge>}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 12, marginBottom: 16 }}>
          {tabs.map((s) => (
            <Pressable
              key={s}
              onPress={() => setSection(s)}
              style={[
                { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 12 },
                section === s ? { backgroundColor: colors.primary } : { backgroundColor: colors.secondary },
              ]}
            >
              <Text style={{ fontFamily: "Nunito_800ExtraBold", color: section === s ? colors.primaryForeground : colors.secondaryForeground, fontSize: 13 }}>
                {tabLabels[s]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  };

  // ============ MESSAGE SECTION (private owner-tenant chat) ============
  const renderMessage = () => {
    return (
      <View style={{ paddingHorizontal: 20, paddingBottom: 100 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 16, color: colors.foreground }}>Message</Text>
        </View>

        {!tenant || !tenancy ? (
          <View style={{ paddingVertical: 40, alignItems: "center" }}>
            <EmptyState
              icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><ChevronRight size={24} color={colors.mutedForeground} /></ClaySurface>}
              title="No active tenancy"
              body="You need an active tenancy to view messages."
            />
          </View>
        ) : conversations.length === 0 ? (
          <View style={{ paddingHorizontal: 20, paddingVertical: 40, alignItems: "center" }}>
            <EmptyState
              icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><MessageCircle size={24} color={colors.mutedForeground} /></ClaySurface>}
              title="No conversations yet"
              body="Start a conversation with your property owner."
            />
          </View>
        ) : (
          <FlatList
            data={conversations}
            keyExtractor={(item) => item.id}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={loadAll} colors={[colors.primary]} />
            }
            renderItem={({ item }) => (
              <Pressable onPress={() => setConversationOpen(item)} style={{ paddingHorizontal: 4, paddingVertical: 8 }}>
                <ClayCard style={{ flexDirection: "row", alignItems: "center", gap: 12, width: "100%" }}>
                  <ClaySurface surface="primary" radius={16} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.primaryForeground }}>{item.other_participant_name.split(" ").map((p) => p[0]).join("")}</Text>
                  </ClaySurface>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{item.other_participant_name}</Text>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                      {item.building_name}{item.flat_number ? ` · Flat ${item.flat_number}` : ""}
                    </Text>
                  </View>
                  <View style={{ gap: 4 }}>
                    {item.last_message ? (
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.foreground }}>{item.last_message.content}</Text>
                    ) : (
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.mutedForeground }}>No messages yet</Text>
                    )}
                    {item.last_message_at ? (
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground }}>
                        {new Date(item.last_message_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                      </Text>
                    ) : null}
                    {item.unread_count > 0 ? <ClayBadge tone="accent">{item.unread_count}</ClayBadge> : null}
                  </View>
                  <ChevronRight size={16} color={colors.mutedForeground} />
                </ClayCard>
              </Pressable>
            )}
            contentContainerStyle={{ paddingBottom: 20 }}
            ListEmptyComponent={
              <View style={{ paddingHorizontal: 20, paddingVertical: 40, alignItems: "center" }}>
                <EmptyState
                  icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><MessageCircle size={24} color={colors.mutedForeground} /></ClaySurface>}
                  title="No conversations yet"
                  body="Start a conversation with your property owner."
                />
              </View>
            }
          />
        )}
      </View>
    );
  };

  // ============ BROADCAST SECTION (announcements, read-only for tenant) ============
  const renderBroadcast = () => {
    return (
      <View style={{ paddingHorizontal: 20, paddingBottom: 100 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 16, color: colors.foreground }}>Broadcast</Text>
          {building ? (
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
              {building.name}
            </Text>
          ) : null}
        </View>

        {!tenant || !tenancy ? (
          <View style={{ paddingVertical: 40, alignItems: "center" }}>
            <EmptyState
              icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><ChevronRight size={24} color={colors.mutedForeground} /></ClaySurface>}
              title="No active tenancy"
              body="You need an active tenancy to view building broadcasts."
            />
          </View>
        ) : announcements.length === 0 ? (
          <View style={{ paddingHorizontal: 20, paddingVertical: 40, alignItems: "center" }}>
            <EmptyState
              icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><MessageCircle size={24} color={colors.mutedForeground} /></ClaySurface>}
              title="No broadcasts yet"
              body="No broadcasts for your building at this time."
            />
          </View>
        ) : (
          <FlatList
            data={announcements}
            keyExtractor={(item) => item.id}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={loadAll} colors={[colors.primary]} />
            }
            renderItem={({ item }) => (
              <Pressable onPress={() => {}} style={{ paddingHorizontal: 4, paddingVertical: 8 }}>
                <ClayCard style={{ flexDirection: "row", gap: 12, width: "100%" }}>
                  <ClaySurface surface="primary" radius={16} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.primaryForeground }}>{item.title.split(" ").map((p) => p[0]).join("")}</Text>
                  </ClaySurface>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{item.title}</Text>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>{item.content}</Text>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground, marginTop: 4 }}>{new Date(item.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</Text>
                  </View>
                </ClayCard>
              </Pressable>
            )}
            contentContainerStyle={{ paddingBottom: 20 }}
            ListEmptyComponent={
              <View style={{ paddingHorizontal: 20, paddingVertical: 40, alignItems: "center" }}>
                <EmptyState
                  icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><MessageCircle size={24} color={colors.mutedForeground} /></ClaySurface>}
                  title="No broadcasts yet"
                  body="No broadcasts for your building at this time."
                />
              </View>
            }
          />
        )}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {renderSectionHeader()}

      {section === "message" && !conversationOpen && renderMessage()}
      {section === "broadcast" && renderBroadcast()}

      {conversationOpen && (
        <MessageThread
          conversation={conversationOpen}
          onMessageSent={loadConversations}
          onClose={() => setConversationOpen(null)}
        />
      )}
    </View>
  );
}

// ============ MESSAGE THREAD COMPONENT ============
function MessageThread({ conversation, onMessageSent, onClose }: { conversation: ConversationWithLastMessage; onMessageSent: () => void; onClose: () => void }) {
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const loadMessages = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const rows = await db.listMessagesForConversation(conversation.id, { pageSize: 50 });
      const mine = user.id;
      const mapped = rows.map((m) => ({
        ...m,
        sender_name: m.sender_id === mine ? (profile?.full_name || "Tenant") : "",
        is_read: !!m.read_at,
      }));
      setMessages(mapped);
    } catch (e) {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [conversation.id, user, profile?.full_name]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // Realtime: new messages for this conversation
  useConversationRealtime(
    conversation.id,
    useCallback((msg: any) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    }, []),
    useCallback((msg: any) => {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
    }, []),
  );

  const onSend = async () => {
    if (!draft.trim() || !user || sending) return;
    const content = draft.trim();
    setDraft("");
    setSending(true);
    try {
      const sent = await db.sendConversationMessage({
        conversationId: conversation.id,
        senderId: user.id,
        senderName: profile?.full_name || "Tenant",
        content,
      });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      onMessageSent();
    } catch (e: any) {
      setDraft(content);
      Alert.alert("Send failed", e.message ?? "Could not send message. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const onMarkRead = useCallback(async () => {
    if (!user) return;
    await db.markConversationMessagesRead(conversation.id, user.id);
    setMessages((prev) => prev.map((m) => (m.sender_id !== user.id ? { ...m, is_read: true } : m)));
  }, [conversation.id, user]);

  useEffect(() => {
    onMarkRead();
  }, [onMarkRead]);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <FlatList
        data={messages}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
            <TopBar title={conversation.other_participant_name} subtitle={`${conversation.building_name}${conversation.flat_number ? ` · Flat ${conversation.flat_number}` : ""}`} />
            {loading && (
              <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
                <ActivityIndicator color={colors.primary} />
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8, paddingBottom: 120 }}>
              <EmptyState
                icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><Send size={24} color={colors.mutedForeground} /></ClaySurface>}
                title="No messages yet"
                body={`Start a conversation with ${conversation.other_participant_name}.`}
              />
            </View>
          ) : null
        }
        renderItem={({ item }: { item: any }) => {
          const mine = item.sender_id === user?.id;
          return (
            <View key={item.id} style={{ alignItems: mine ? "flex-end" : "flex-start", marginVertical: 4 }}>
              <ClaySurface surface={mine ? "primary" : "inset"} radius={24} style={{ maxWidth: "80%", paddingHorizontal: 14, paddingVertical: 10, ...(mine ? { alignSelf: "flex-end" } : {}) }}>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: mine ? colors.primaryForeground : colors.foreground }}>{item.content}</Text>
                <Text style={{ marginTop: 4, fontSize: 10, fontFamily: "Nunito_500Medium", color: mine ? colors.primaryForeground : colors.mutedForeground, opacity: 0.8, alignSelf: mine ? "flex-end" : "flex-start" }}>
                  {new Date(item.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                  {item.is_read && !mine ? "  ✓" : ""}
                </Text>
              </ClaySurface>
            </View>
          );
        }}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: 100 }}
        showsVerticalScrollIndicator={true}
      />
      <View style={{ position: "absolute", left: 16, right: 16, bottom: 24 }}>
        <ClaySurface radius={999} style={{ flexDirection: "row", alignItems: "center", padding: 8, paddingLeft: 14 }}>
          <TextInput value={draft} onChangeText={setDraft} onSubmitEditing={onSend} editable={!sending} placeholder="Write a message…" placeholderTextColor={colors.mutedForeground} style={{ flex: 1, fontFamily: "Nunito_500Medium", color: colors.foreground }} />
          <Pressable onPress={onSend} disabled={sending || !draft.trim()}>
            <ClaySurface surface="primary" radius={999} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
              <Send size={18} color={colors.primaryForeground} />
            </ClaySurface>
          </Pressable>
        </ClaySurface>
      </View>
    </KeyboardAvoidingView>
  );
}

// ============ DISPUTE THREAD COMPONENT (retained, not visible in tabs) ============
function DisputeThread({ dispute, onMessageSent, onClose, setDisputeOpen }: { dispute: DisputeWithLastMessage; onMessageSent: () => void; onClose: () => void; setDisputeOpen: (d: DisputeWithLastMessage | null) => void }) {
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [closing, setClosing] = useState(false);

  const loadMessages = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const rows = await db.listDisputeMessages(dispute.id, { pageSize: 50 });
      const mine = user.id;
      const mapped = rows.map((m) => ({
        ...m,
        sender_name: m.sender_id === mine ? (profile?.full_name || "Tenant") : "",
        is_read: !!m.read_at,
      }));
      setMessages(mapped);
    } catch (e) {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [dispute.id, user, profile?.full_name]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // Realtime: new dispute messages for this thread
  useDisputeMessagesRealtime(
    dispute.id,
    useCallback((msg: any) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    }, []),
    useCallback((msg: any) => {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
    }, []),
  );

  const onSend = async () => {
    if (!draft.trim() || !user || sending) return;
    const content = draft.trim();
    setDraft("");
    setSending(true);
    try {
      const sent = await db.sendDisputeMessage({
        disputeId: dispute.id,
        senderId: user.id,
        senderName: profile?.full_name || "Tenant",
        content,
      });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      onMessageSent();
    } catch (e: any) {
      setDraft(content);
      Alert.alert("Send failed", e.message ?? "Could not send message. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const onMarkRead = useCallback(async () => {
    if (!user) return;
    await db.markDisputeMessagesRead(dispute.id, user.id);
    setMessages((prev) => prev.map((m) => (m.sender_id !== user.id ? { ...m, is_read: true } : m)));
  }, [dispute.id, user]);

  useEffect(() => {
    onMarkRead();
  }, [onMarkRead]);

  const handleCloseDispute = async () => {
    Alert.alert(
      "Close dispute?",
      "This dispute will be marked closed. The conversation history will remain available, and a new dispute can be started later.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Close", style: "destructive", onPress: async () => {
          setClosing(true);
          try {
            const updated = await db.closeDispute(dispute.id);
            onMessageSent();
            setDisputeOpen(updated as DisputeWithLastMessage);
            Alert.alert("Dispute closed", "The dispute has been marked closed. The conversation history remains available.");
          } catch (e: any) {
            Alert.alert("Close failed", e.message ?? "Could not close dispute. Please try again.");
          } finally {
            setClosing(false);
          }
        }},
      ]
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <FlatList
        data={messages}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
            <TopBar title={dispute.other_participant_name} subtitle={`${dispute.building_name}${dispute.flat_number ? ` · Flat ${dispute.flat_number}` : ""}`} />
            <Pressable
              onPress={handleCloseDispute}
              disabled={dispute.status === "closed" || closing}
              style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}
            >
              <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.destructive, fontSize: 12 }}>Close Dispute</Text>
            </Pressable>
            {loading && (
              <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
                <ActivityIndicator color={colors.primary} />
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8, paddingBottom: 120 }}>
              <EmptyState
                icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><Send size={24} color={colors.mutedForeground} /></ClaySurface>}
                title="No messages yet"
                body={`Start a dispute with ${dispute.other_participant_name}.`}
              />
            </View>
          ) : null
        }
        renderItem={({ item }: { item: any }) => {
          const mine = item.sender_id === user?.id;
          return (
            <View key={item.id} style={{ alignItems: mine ? "flex-end" : "flex-start", marginVertical: 4 }}>
              <ClaySurface surface={mine ? "primary" : "inset"} radius={24} style={{ maxWidth: "80%", paddingHorizontal: 14, paddingVertical: 10, ...(mine ? { alignSelf: "flex-end" } : {}) }}>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: mine ? colors.primaryForeground : colors.foreground }}>{item.content}</Text>
                <Text style={{ marginTop: 4, fontSize: 10, fontFamily: "Nunito_500Medium", color: mine ? colors.primaryForeground : colors.mutedForeground, opacity: 0.8, alignSelf: mine ? "flex-end" : "flex-start" }}>
                  {new Date(item.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                  {item.is_read && !mine ? "  ✓" : ""}
                </Text>
              </ClaySurface>
            </View>
          );
        }}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: 100 }}
        showsVerticalScrollIndicator={true}
      />
      <View style={{ position: "absolute", left: 16, right: 16, bottom: 24 }}>
        <ClaySurface radius={999} style={{ flexDirection: "row", alignItems: "center", padding: 8, paddingLeft: 14 }}>
          <TextInput value={draft} onChangeText={setDraft} onSubmitEditing={onSend} editable={!sending} placeholder="Write a message…" placeholderTextColor={colors.mutedForeground} style={{ flex: 1, fontFamily: "Nunito_500Medium", color: colors.foreground }} />
          <Pressable onPress={onSend} disabled={sending || !draft.trim()}>
            <ClaySurface surface="primary" radius={999} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
              <Send size={18} color={colors.primaryForeground} />
            </ClaySurface>
          </Pressable>
        </ClaySurface>
      </View>
    </KeyboardAvoidingView>
  );
}

// ============ HELP THREAD COMPONENT ============
function HelpThread({ session, onMessageSent, onClose, ending, setEnding }: { session: HelpSessionWithLastMessage; onMessageSent: () => void; onClose: () => void; ending: boolean; setEnding: (v: boolean) => void }) {
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const loadMessages = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const rows = await db.listHelpMessages(session.id, { pageSize: 50 });
      const mine = user.id;
      const mapped = rows.map((m) => ({
        ...m,
        sender_name: m.sender_id === mine ? (profile?.full_name || (user.role === "owner" ? "Owner" : "Tenant")) : "",
        is_read: !!m.read_at,
      }));
      setMessages(mapped);
    } catch (e) {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [session.id, user, profile?.full_name, user?.role]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  const onSend = async () => {
    if (!draft.trim() || !user || sending) return;
    const content = draft.trim();
    setDraft("");
    setSending(true);
    try {
      const sent = await db.sendHelpMessage({
        sessionId: session.id,
        senderId: user.id,
        senderName: profile?.full_name || (user.role === "owner" ? "Owner" : "Tenant"),
        content,
      });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      onMessageSent();
    } catch (e) {
      setDraft(content);
    } finally {
      setSending(false);
    }
  };

  const onMarkRead = useCallback(async () => {
    if (!user) return;
    await db.markHelpMessagesRead(session.id, user.id);
    setMessages((prev) => prev.map((m) => (m.sender_id !== user.id ? { ...m, is_read: true } : m)));
  }, [session.id, user]);

  useEffect(() => {
    onMarkRead();
  }, [onMarkRead]);

  const onEndSession = async () => {
    await Alert.alert("End help session?", "This will delete all messages and attachments in this session. This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "End Session", style: "destructive", onPress: async () => {
        setEnding(true);
        try {
          await db.endHelpSession(session.id);
          onClose();
        } catch (e) {
          Alert.alert("Help", "Failed to end session.");
        } finally {
          setEnding(false);
        }
      }},
    ]);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <FlatList
        data={messages}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
            <TopBar title={session.other_participant_name} subtitle={`${session.building_name}${session.flat_number ? ` · Flat ${session.flat_number}` : ""}`} />
          </View>
        }
        ListEmptyComponent={
          <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8, paddingBottom: 120 }}>
            <EmptyState icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><Headphones size={24} color={colors.mutedForeground} /></ClaySurface>} title="No messages yet" body={`Start a help conversation with ${session.other_participant_name}.`} />
          </View>
        }
        renderItem={({ item }: { item: any }) => {
          const mine = item.sender_id === user?.id;
          return (
            <View key={item.id} style={{ alignItems: mine ? "flex-end" : "flex-start", marginVertical: 4 }}>
              <ClaySurface surface={mine ? "primary" : "inset"} radius={24} style={{ maxWidth: "80%", paddingHorizontal: 14, paddingVertical: 10, ...(mine ? { alignSelf: "flex-end" } : {}) }}>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: mine ? colors.primaryForeground : colors.foreground }}>{item.content}</Text>
                <Text style={{ marginTop: 4, fontSize: 10, fontFamily: "Nunito_500Medium", color: mine ? colors.primaryForeground : colors.mutedForeground, opacity: 0.8, alignSelf: mine ? "flex-end" : "flex-start" }}>
                  {new Date(item.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                  {item.is_read && !mine ? "  ✓" : ""}
                </Text>
              </ClaySurface>
            </View>
          );
        }}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: 100 }}
        showsVerticalScrollIndicator={true}
      />
      <View style={{ position: "absolute", left: 16, right: 16, bottom: 24 }}>
        <ClaySurface radius={999} style={{ flexDirection: "row", alignItems: "center", padding: 8, paddingLeft: 14 }}>
          <TextInput value={draft} onChangeText={setDraft} onSubmitEditing={onSend} editable={!sending && !ending} placeholder="Write a message…" placeholderTextColor={colors.mutedForeground} style={{ flex: 1, fontFamily: "Nunito_500Medium", color: colors.foreground }} />
          <Pressable onPress={onSend} disabled={sending || ending || !draft.trim()}>
            <ClaySurface surface="primary" radius={999} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
              <Send size={18} color={colors.primaryForeground} />
            </ClaySurface>
          </Pressable>
        </ClaySurface>
      </View>
      <Pressable onPress={onEndSession} disabled={ending} style={{ marginTop: 8, alignItems: "center" }}>
        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.destructive }}>End Session</Text>
      </Pressable>
    </KeyboardAvoidingView>
  );
}
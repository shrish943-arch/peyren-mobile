import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { ChevronRight, Headphones, MessageCircle, Send, Trash2, Search } from "lucide-react-native";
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

export default function OwnerMessagesScreen() {
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const [section, setSection] = useState<Section>("message");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Message (private conversation) state
  const [conversations, setConversations] = useState<ConversationWithLastMessage[]>([]);
  const [conversationOpen, setConversationOpen] = useState<ConversationWithLastMessage | null>(null);

  // Start Conversation state
  const [showTenantPicker, setShowTenantPicker] = useState(false);
  const [tenantSearch, setTenantSearch] = useState("");
  const [activeTenants, setActiveTenants] = useState<Array<{
    id: string;
    tenant_id: string;
    building_id: string;
    flat_id: string;
    tenant_name: string;
    flat_number: string;
    building_name: string;
  }>>([]);
  const [loadingTenants, setLoadingTenants] = useState(false);

  // Broadcast (announcement) state
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [selectedBuilding, setSelectedBuilding] = useState<string | null>(null);
  const [buildings, setBuildings] = useState<{ id: string; name: string }[]>([]);
  const [showBuildingPicker, setShowBuildingPicker] = useState(false);
  const [announceDraft, setAnnounceDraft] = useState("");
  const [announceSending, setAnnounceSending] = useState(false);
  const [deletingAnnouncementId, setDeletingAnnouncementId] = useState<string | null>(null);

  const role = (profile?.role as "owner" | "tenant") ?? "owner";

  const loadConversations = useCallback(async () => {
    if (!user) return;
    const rows = await db.listConversationsForUser(user.id, role);
    setConversations(rows);
  }, [user, role]);

  const loadAnnouncements = useCallback(async () => {
    if (!user || !selectedBuilding) {
      setAnnouncements([]);
      return;
    }
    const rows = await db.listAnnouncementsForBuilding(selectedBuilding);
    setAnnouncements(rows);
  }, [user, selectedBuilding]);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      await Promise.all([loadConversations(), loadAnnouncements()]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, role, loadConversations, loadAnnouncements]);

  // Load active tenants for starting a conversation
  const loadActiveTenants = useCallback(async () => {
    if (!user) return;
    setLoadingTenants(true);
    try {
      const tenants = await db.getActiveTenantsForOwner(user.id);
      setActiveTenants(tenants);
    } catch (e) {
      console.error("Failed to load active tenants:", e);
    } finally {
      setLoadingTenants(false);
    }
  }, [user]);

  // Start a conversation with a tenant
  const startConversation = useCallback(async (tenantId: string) => {
    if (!user) return;

    // Validate owner ID
    if (!user.id) {
      Alert.alert("Error", "Owner ID not available");
      return;
    }

    // Validate tenant ID
    if (!tenantId || tenantId === "undefined") {
      Alert.alert("Error", "Invalid tenant ID");
      return;
    }

    try {
      // Find the tenancy for this tenant
      const tenancy = activeTenants.find((t) => t.tenant_id === tenantId);
      if (!tenancy) {
        Alert.alert("Error", "Could not find active tenancy for this tenant");
        return;
      }

      // Validate tenancy ID
      if (!tenancy.id || tenancy.id === "undefined") {
        Alert.alert("Error", "Invalid tenancy ID");
        return;
      }

      // Create or get the conversation
      const conversation = await db.createOrGetConversationForTenancy(tenancy.id);
      if (!conversation) {
        Alert.alert("Error", "Failed to create conversation");
        return;
      }

      // Build the ConversationWithLastMessage
      const convWithLastMsg: ConversationWithLastMessage = {
        ...conversation,
        other_participant_name: tenancy.tenant_name,
        building_name: tenancy.building_name,
        flat_number: tenancy.flat_number || null,
        last_message: null,
        last_message_at: null,
        unread_count: 0,
      };

      // Open the conversation
      setConversationOpen(convWithLastMsg);
      setShowTenantPicker(false);
      setTenantSearch("");
    } catch (e: any) {
      console.error("Failed to start conversation:", e);
      Alert.alert("Error", e.message ?? "Failed to start conversation");
    }
  }, [user, activeTenants]);

  // Realtime: announcements for the selected building
  useAnnouncementsRealtime(
    selectedBuilding,
    useCallback(() => {
      loadAnnouncements();
    }, [loadAnnouncements]),
  );

  // Load active tenants when tenant picker is opened
  useEffect(() => {
    if (showTenantPicker) {
      loadActiveTenants();
    }
  }, [showTenantPicker, loadActiveTenants]);

  // Realtime: conversation list updates for this owner
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`realtime:owner:${user.id}:conversations`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "conversations",
          filter: `owner_id=eq.${user.id}`,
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
          filter: `owner_id=eq.${user.id}`,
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

  // Initialize buildings when role is owner
  useEffect(() => {
    if (role === "owner" && user) {
      db.listOwnerBuildings(user.id).then((bs) => {
        setBuildings(bs.map((b) => ({ id: b.id, name: b.name })));
        if (bs.length === 1) {
          setSelectedBuilding(bs[0].id);
        }
      });
    }
  }, [role, user]);

  // Reload announcements whenever the selected building changes
  useEffect(() => {
    if (role === "owner" && selectedBuilding) {
      loadAnnouncements();
    }
  }, [role, selectedBuilding, loadAnnouncements]);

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
          <Pressable onPress={() => setShowTenantPicker(true)} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <ClaySurface surface="primary" radius={12} style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
              <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 14, color: colors.primaryForeground }}>Start Conversation</Text>
            </ClaySurface>
          </Pressable>
        </View>

        {conversations.length === 0 ? (
          <View style={{ paddingHorizontal: 20, paddingVertical: 40, alignItems: "center" }}>
            <EmptyState
              icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><MessageCircle size={24} color={colors.mutedForeground} /></ClaySurface>}
              title="No conversations yet"
              body="Start a conversation with your tenant."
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
                  body="Start a conversation with your tenant."
                />
              </View>
            }
          />
        )}
      </View>
    );
  };

  // ============ TENANT PICKER MODAL ============
  const renderTenantPicker = () => {
    const filteredTenants = tenantSearch
      ? activeTenants.filter((t) => t.tenant_name.toLowerCase().includes(tenantSearch.toLowerCase()))
      : activeTenants;

    return (
      <Modal visible={showTenantPicker} animationType="slide" transparent={true}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20 }}>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 18, color: colors.foreground, marginBottom: 12 }}>Select Tenant</Text>
            <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: colors.secondary, borderRadius: 12, paddingHorizontal: 12, marginBottom: 16 }}>
              <Search size={18} color={colors.mutedForeground} />
              <TextInput
                value={tenantSearch}
                onChangeText={setTenantSearch}
                placeholder="Search tenants..."
                placeholderTextColor={colors.mutedForeground}
                style={{ flex: 1, fontFamily: "Nunito_500Medium", color: colors.foreground, paddingVertical: 8 }}
              />
            </View>
            {loadingTenants ? (
              <View style={{ alignItems: "center", paddingVertical: 20 }}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : filteredTenants.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 20 }}>
                <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>No active tenants found</Text>
              </View>
            ) : (
              <FlatList
                data={filteredTenants}
                keyExtractor={(item) => item.tenant_id}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => startConversation(item.tenant_id)}
                    style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.secondary }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <ClaySurface surface="primary" radius={16} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: colors.primaryForeground }}>
                          {item.tenant_name.split(" ").map((p) => p[0]).join("")}
                        </Text>
                      </ClaySurface>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 15, color: colors.foreground }}>{item.tenant_name}</Text>
                        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                          {item.building_name} {item.flat_number ? `· Flat ${item.flat_number}` : ""}
                        </Text>
                      </View>
                      <ChevronRight size={16} color={colors.mutedForeground} />
                    </View>
                  </Pressable>
                )}
              />
            )}
            <Pressable
              onPress={() => {
                setShowTenantPicker(false);
                setTenantSearch("");
              }}
              style={{ marginTop: 12, paddingVertical: 12, alignItems: "center" }}
            >
              <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 14, color: colors.primary }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  };

  // ============ BROADCAST SECTION (announcements) ============
  const renderBroadcast = () => {
    if (role !== "owner") return null;

    return (
      <View style={{ paddingHorizontal: 20, paddingBottom: 100 }}>
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 16, alignItems: "center" }}>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 16, color: colors.foreground }}>Broadcast</Text>
          {buildings.length > 1 && (
            <Pressable onPress={() => setShowBuildingPicker(true)} style={{ flex: 1 }}>
              <ClaySurface surface="inset" radius={12} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 8, width: "100%" }}>
                <Text style={{ fontFamily: "Nunito_500Medium", color: colors.foreground }}>{selectedBuilding ? buildings.find((b) => b.id === selectedBuilding)?.name ?? "Select building" : "Select building"}</Text>
                <ChevronRight size={16} color={colors.mutedForeground} />
              </ClaySurface>
            </Pressable>
          )}
        </View>

        {buildings.length > 1 && !selectedBuilding ? (
          <View style={{ paddingVertical: 40, alignItems: "center" }}>
            <EmptyState
              icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><ChevronRight size={24} color={colors.mutedForeground} /></ClaySurface>}
              title="Select a building"
              body="Choose a building to view and send broadcasts."
            />
          </View>
        ) : (
          <View>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
              <TextInput
                value={announceDraft}
                onChangeText={setAnnounceDraft}
                placeholder="Write a broadcast…"
                placeholderTextColor={colors.mutedForeground}
                editable={!announceSending}
                style={{ flex: 1, fontFamily: "Nunito_500Medium", color: colors.foreground, minHeight: 44 }}
              />
              <Pressable onPress={sendAnnouncement} disabled={announceSending || !announceDraft.trim() || !selectedBuilding}>
                <ClaySurface surface="primary" radius={999} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                  <Send size={18} color={colors.primaryForeground} />
                </ClaySurface>
              </Pressable>
            </View>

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
                    <Pressable
                      onPress={() => {
                        Alert.alert(
                          "Delete broadcast?",
                          "This broadcast will be removed permanently and cannot be undone.",
                          [
                            { text: "Cancel", style: "cancel" },
                            { text: "Delete", style: "destructive", onPress: () => deleteAnnouncement(item.id) },
                          ]
                        );
                      }}
                      disabled={deletingAnnouncementId === item.id}
                    >
                      <Trash2 size={16} color={colors.mutedForeground} />
                    </Pressable>
                  </ClayCard>
                </Pressable>
              )}
              contentContainerStyle={{ paddingBottom: 20 }}
              ListEmptyComponent={
                <View style={{ paddingHorizontal: 20, paddingVertical: 40, alignItems: "center" }}>
                  <EmptyState
                    icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><MessageCircle size={24} color={colors.mutedForeground} /></ClaySurface>}
                    title="No broadcasts yet"
                    body="Send your first broadcast to tenants in this building."
                  />
                </View>
              }
            />
          </View>
        )}
      </View>
    );
  };

  const sendAnnouncement = async () => {
    if (!user || !selectedBuilding || !announceDraft.trim() || announceSending) return;
    setAnnounceSending(true);
    try {
      await db.createAnnouncement({
        buildingId: selectedBuilding,
        ownerId: user.id,
        title: announceDraft.trim(),
        content: announceDraft.trim(),
      });
      setAnnounceDraft("");
      await loadAnnouncements();
    } catch (e: any) {
      Alert.alert("Announcement", e.message ?? "Failed to send announcement.");
    } finally {
      setAnnounceSending(false);
    }
  };

  const deleteAnnouncement = async (announcementId: string) => {
    if (!user) return;
    setDeletingAnnouncementId(announcementId);
    try {
      await db.deleteAnnouncement(announcementId, user.id);
      await loadAnnouncements();
    } catch (e: any) {
      Alert.alert("Announcement", e.message ?? "Failed to delete announcement.");
    } finally {
      setDeletingAnnouncementId(null);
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
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {renderSectionHeader()}

      {/* Building picker modal */}
      {showBuildingPicker && buildings.length > 1 && (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.4)", zIndex: 1000 }}>
          <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: colors.card, padding: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 16, color: colors.foreground, marginBottom: 12 }}>Select Building</Text>
            {buildings.map((b) => (
              <Pressable
                key={b.id}
                onPress={() => {
                  setSelectedBuilding(b.id);
                  setShowBuildingPicker(false);
                }}
                style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}
              >
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 15, color: colors.foreground }}>{b.name}</Text>
                {selectedBuilding === b.id && <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: colors.primary }}>Selected</Text>}
              </Pressable>
            ))}
            <Pressable onPress={() => setShowBuildingPicker(false)} style={{ marginTop: 16, alignItems: "center" }}>
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.mutedForeground }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      )}

      {section === "message" && !conversationOpen && renderMessage()}
      {section === "broadcast" && renderBroadcast()}

      {conversationOpen && (
        <MessageThread
          conversation={conversationOpen}
          onMessageSent={loadConversations}
          onClose={() => setConversationOpen(null)}
        />
      )}

      {renderTenantPicker()}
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
        sender_name: m.sender_id === mine ? (profile?.full_name || "Owner") : "",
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
        senderName: profile?.full_name || "Owner",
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

// ============ DISPUTE THREAD COMPONENT ============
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
        sender_name: m.sender_id === mine ? (profile?.full_name || "Owner") : "",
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
        senderName: profile?.full_name || "Owner",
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
              onPress={() => {
                Alert.alert(
                  "Close dispute?",
                  "This dispute will be marked closed. The conversation history will remain available, and a new dispute can be started later.",
                  [
                    { text: "Cancel", style: "cancel" },
                    { text: "Close", style: "destructive", onPress: handleCloseDispute },
                  ]
                );
              }}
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
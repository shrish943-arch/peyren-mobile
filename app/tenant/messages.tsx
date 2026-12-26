import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { ChevronRight, MessageCircle, Send } from "lucide-react-native";
import { ClayBadge, ClayCard, ClaySurface, ScreenTitle, EmptyState } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Announcement, ConversationWithLastMessage } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import * as db from "@/lib/db";
import { useAnnouncementsRealtime } from "@/lib/chat-realtime";
import { ConversationThread } from "@/components/chat/ConversationThread";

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
  const [conversationModalOpen, setConversationModalOpen] = useState(false);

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

  // Realtime: new message inserts across this tenant's conversations
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`realtime:tenant:${user.id}:messages`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          const msg = payload.new as { conversation_id?: string };
          if (!msg.conversation_id) return;
          const convIds = conversations.map((c) => c.id);
          if (convIds.includes(msg.conversation_id)) {
            loadConversations();
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, conversations]);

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
            <Pressable
              onPress={async () => {
                if (!tenancy) return;
                try {
                  const conversation = await db.getOrCreateConversationForTenancy(tenancy.id);
                  if (!conversation) {
                    Alert.alert("Error", "Failed to create conversation");
                    return;
                  }
                  let flatNumber: string | null = null;
                  if (tenancy.flat_id) {
                    const flat = await db.getFlat(tenancy.flat_id);
                    flatNumber = flat?.flat_number ?? null;
                  }
                  const convWithLastMsg: ConversationWithLastMessage = {
                    ...conversation,
                    other_participant_name: tenant?.full_name ?? "Owner",
                    building_name: building?.name ?? "",
                    flat_number: flatNumber,
                    last_message: null,
                    last_message_at: null,
                    unread_count: 0,
                  };
                  setConversationOpen(convWithLastMsg);
                  setConversationModalOpen(true);
                } catch (e: any) {
                  console.error("Failed to start conversation:", e);
                  Alert.alert("Error", e.message ?? "Failed to start conversation");
                }
              }}
              style={{ marginTop: 16, paddingVertical: 12, paddingHorizontal: 24, backgroundColor: colors.primary, borderRadius: 12 }}
            >
              <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 14, color: colors.primaryForeground }}>Message owner</Text>
            </Pressable>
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

      {conversationOpen && conversationModalOpen && (
        <ConversationThread
          conversationId={conversationOpen.id}
          otherParticipantName={conversationOpen.other_participant_name}
          buildingName={conversationOpen.building_name}
          flatNumber={conversationOpen.flat_number}
          onClose={() => {
            setConversationModalOpen(false);
            setConversationOpen(null);
            loadConversations();
          }}
          onMessageSent={loadConversations}
        />
      )}
    </View>
  );
}

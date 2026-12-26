import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { ChevronRight, MessageCircle, Send, Headphones, Plus, Trash2 } from "lucide-react-native";
import { ClayBadge, ClayCard, ClaySurface, ScreenTitle, EmptyState } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Announcement, DisputeWithLastMessage, HelpSessionWithLastMessage } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import {
  useAnnouncementsRealtime,
  useDisputesRealtime,
  useDisputeMessagesRealtime,
} from "@/lib/chat-realtime";

type Section = "announcements" | "disputes" | "help";

export default function OwnerMessagesScreen() {
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const [section, setSection] = useState<Section>("announcements");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Announcements state
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [selectedBuilding, setSelectedBuilding] = useState<string | null>(null);
  const [buildings, setBuildings] = useState<{ id: string; name: string }[]>([]);
  const [showBuildingPicker, setShowBuildingPicker] = useState(false);
  const [announceDraft, setAnnounceDraft] = useState("");
  const [announceSending, setAnnounceSending] = useState(false);
  const [deletingAnnouncementId, setDeletingAnnouncementId] = useState<string | null>(null);

  // Disputes state
  const [disputes, setDisputes] = useState<DisputeWithLastMessage[]>([]);
  const [tenancies, setTenancies] = useState<{ id: string; building_id: string; tenant_id: string }[]>([]);
  const [tenantsForDispute, setTenantsForDispute] = useState<{ id: string; full_name: string; flat_id: string | null }[]>([]);
  const [selectedDisputeTenant, setSelectedDisputeTenant] = useState<string | null>(null);
  const [disputeOpen, setDisputeOpen] = useState<DisputeWithLastMessage | null>(null);
  const [disputeDraft, setDisputeDraft] = useState("");
  const [disputeSending, setDisputeSending] = useState(false);
  const [startDisputeOpen, setStartDisputeOpen] = useState(false);
  const [startDisputeTitle, setStartDisputeTitle] = useState("");

  // Help state
  const [helpSessions, setHelpSessions] = useState<HelpSessionWithLastMessage[]>([]);
  const [helpOpen, setHelpOpen] = useState<HelpSessionWithLastMessage | null>(null);
  const [helpDraft, setHelpDraft] = useState("");
  const [helpSending, setHelpSending] = useState(false);
  const [helpEnding, setHelpEnding] = useState(false);

  const role = (profile?.role as "owner" | "tenant") ?? "owner";

  const loadAnnouncements = useCallback(async () => {
    if (!user || !selectedBuilding) {
      setAnnouncements([]);
      return;
    }
    const rows = await db.listAnnouncementsForBuilding(selectedBuilding);
    setAnnouncements(rows);
  }, [user, selectedBuilding]);

  const loadDisputes = useCallback(async () => {
    if (!user) return;
    const rows = await db.listDisputesForUser(user.id, role);
    setDisputes(rows);
  }, [user, role]);

  const loadHelpSessions = useCallback(async () => {
    if (!user) return;
    const rows = await db.listHelpSessionsForUser(user.id, role);
    setHelpSessions(rows);
  }, [user, role]);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      await Promise.all([loadAnnouncements(), loadDisputes(), loadHelpSessions()]);
      // Load active tenancies for dispute creation context
      if (role === "owner") {
        const ts = await db.getActiveTenanciesForOwner(user.id);
        setTenancies(ts.map((t) => ({ id: t.id, building_id: t.building_id, tenant_id: t.tenant_id })));
        const tenants = await db.listTenantsForOwner(user.id);
        setTenantsForDispute(tenants.map((t) => ({ id: t.id, full_name: t.full_name, flat_id: t.flat_id })));
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, role, loadAnnouncements, loadDisputes, loadHelpSessions]);

  // Realtime: announcements for the selected building
  useAnnouncementsRealtime(
    selectedBuilding,
    useCallback(() => {
      loadAnnouncements();
    }, [loadAnnouncements]),
  );

  // Realtime: disputes for this owner
  useDisputesRealtime(
    user?.id ?? null,
    "owner",
    user?.id ?? null,
    useCallback(() => {
      loadDisputes();
    }, [loadDisputes]),
    useCallback(() => {
      loadDisputes();
    }, [loadDisputes]),
  );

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
    () =>
      disputes.reduce((s, d) => s + d.unread_count, 0) +
      helpSessions.reduce((s, h) => s + h.unread_count, 0),
    [disputes, helpSessions],
  );

  const tabLabels: Record<Section, string> = {
    announcements: "Announcements",
    disputes: "Disputes",
    help: "Help",
  };

  const renderSectionHeader = () => {
    const tabs = ["announcements", "disputes", "help"] as Section[];
    return (
      <View style={{ paddingHorizontal: 20, paddingVertical: 12 }}>
        <TopBar title="Communication" subtitle="Announcements · Disputes · Help" />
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

  // ============ ANNOUNCEMENTS SECTION ============
  const renderAnnouncements = () => {
    if (role !== "owner") return null;

    return (
      <View style={{ paddingHorizontal: 20, paddingBottom: 100 }}>
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 16, alignItems: "center" }}>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 16, color: colors.foreground }}>Announcements</Text>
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
              body="Choose a building to view and send announcements."
            />
          </View>
        ) : (
          <View>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
              <TextInput
                value={announceDraft}
                onChangeText={setAnnounceDraft}
                placeholder="Write an announcement…"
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
                          "Delete announcement?",
                          "This announcement will be removed permanently and cannot be undone.",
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
                    title="No announcements yet"
                    body="Send your first announcement to tenants in this building."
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

  const handleStartDispute = async () => {
    if (!user || !startDisputeTitle.trim() || disputeSending) return;
    if (!selectedDisputeTenant) {
      Alert.alert("Start Dispute", "Please select a tenant.");
      return;
    }
    const t = tenancies.find((x) => x.tenant_id === selectedDisputeTenant);
    if (!t) {
      Alert.alert("Start Dispute", "No active tenancy found for the selected tenant.");
      return;
    }
    setStartDisputeOpen(false);
    setStartDisputeTitle("");
    setSelectedDisputeTenant(null);
    setDisputeSending(true);
    try {
      const created = await db.createDispute({
        tenancyId: t.id,
        title: startDisputeTitle.trim(),
      });
      const tenantRow = tenantsForDispute.find((x) => x.id === t.tenant_id);
      setDisputeOpen({
        ...created,
        other_participant_name: tenantRow?.full_name ?? "Tenant",
        building_name: "",
        flat_number: null,
        last_message: null,
        last_message_at: null,
        unread_count: 0,
      } as DisputeWithLastMessage);
      await loadDisputes();
    } catch (e: any) {
      Alert.alert("Dispute", e.message ?? "Failed to start dispute.");
    } finally {
      setDisputeSending(false);
    }
  };

  // ============ DISPUTES SECTION ============
  const renderDisputes = () => {
    return (
      <View style={{ paddingHorizontal: 20, paddingBottom: 100 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 16, color: colors.foreground }}>Disputes</Text>
          {tenancies.length > 0 && (
            <Pressable onPress={() => setStartDisputeOpen(true)}>
              <ClaySurface surface="primary" radius={12} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6 }}>
                <Plus size={16} color={colors.primaryForeground} />
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.primaryForeground, fontSize: 12 }}>Start Dispute</Text>
              </ClaySurface>
            </Pressable>
          )}
        </View>

        <FlatList
          data={disputes}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={loadAll} colors={[colors.primary]} />
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => setDisputeOpen(item)} style={{ paddingHorizontal: 4, paddingVertical: 8 }}>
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
                title="No disputes yet"
                body="Start a dispute with a tenant from one of your buildings."
              />
            </View>
          }
        />
      </View>
    );
  };

  // ============ HELP SECTION ============
  const renderHelp = () => {
    return (
      <View style={{ paddingHorizontal: 20, paddingBottom: 100 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 16, color: colors.foreground }}>Help</Text>
        </View>

        <FlatList
          data={helpSessions}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={loadAll} colors={[colors.primary]} />
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => setHelpOpen(item)} style={{ paddingHorizontal: 4, paddingVertical: 8 }}>
              <ClayCard style={{ flexDirection: "row", alignItems: "center", gap: 12, width: "100%" }}>
                <ClaySurface surface="accent" radius={16} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                  <Headphones size={20} color={colors.accentForeground} />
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
                icon={<ClaySurface surface="inset" radius={999} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}><Headphones size={24} color={colors.mutedForeground} /></ClaySurface>}
                title="No help sessions yet"
                body="Start a help session with Peyren Support."
              />
            </View>
          }
        />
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

      {section === "announcements" && renderAnnouncements()}
      {section === "disputes" && renderDisputes()}
      {section === "help" && renderHelp()}

      {disputeOpen && (
        <DisputeThread
          dispute={disputeOpen}
          onMessageSent={loadDisputes}
          onClose={() => setDisputeOpen(null)}
        />
      )}
      {helpOpen && (
        <HelpThread
          session={helpOpen}
          onMessageSent={loadHelpSessions}
          onClose={() => setHelpOpen(null)}
          ending={helpEnding}
          setEnding={setHelpEnding}
        />
      )}

      {/* Start Dispute form */}
      {startDisputeOpen && (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.4)", zIndex: 1000 }}>
          <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: colors.card, padding: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 16, color: colors.foreground, marginBottom: 12 }}>Start Dispute</Text>
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.mutedForeground, marginBottom: 8 }}>Select Tenant</Text>
            {tenantsForDispute.length === 0 ? (
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.mutedForeground, marginBottom: 12 }}>No tenants available</Text>
            ) : (
              tenantsForDispute.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => setSelectedDisputeTenant(t.id)}
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingVertical: 12,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                  }}
                >
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.foreground }}>{t.full_name}</Text>
                  {selectedDisputeTenant === t.id && <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: colors.primary }}>Selected</Text>}
                </Pressable>
              ))
            )}
            <TextInput
              value={startDisputeTitle}
              onChangeText={setStartDisputeTitle}
              placeholder="Dispute title"
              placeholderTextColor={colors.mutedForeground}
              style={{ fontFamily: "Nunito_500Medium", fontSize: 15, color: colors.foreground, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginTop: 12, marginBottom: 12 }}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable onPress={() => setStartDisputeOpen(false)} style={{ flex: 1, paddingVertical: 12, alignItems: "center", borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.mutedForeground }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleStartDispute}
                disabled={disputeSending || !startDisputeTitle.trim() || !selectedDisputeTenant}
                style={{ flex: 1, paddingVertical: 12, alignItems: "center", backgroundColor: colors.primary, borderRadius: 12 }}
              >
                <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: colors.primaryForeground }}>Start</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

// ============ DISPUTE THREAD COMPONENT ============
function DisputeThread({ dispute, onMessageSent, onClose }: { dispute: DisputeWithLastMessage; onMessageSent: () => void; onClose: () => void }) {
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

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <FlatList
        data={messages}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
            <TopBar title={dispute.other_participant_name} subtitle={`${dispute.building_name}${dispute.flat_number ? ` · Flat ${dispute.flat_number}` : ""}`} />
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
    const confirmed = await Alert.alert("End help session?", "This will delete all messages and attachments in this session. This cannot be undone.", [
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
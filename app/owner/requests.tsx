import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Text, View } from "react-native";
import { Check, ClipboardList, FileText, LogOut, Maximize2, X } from "lucide-react-native";
import {
  BtnLabel,
  ClayBadge,
  ClayButton,
  ClayCard,
  ClayInput,
  ClaySurface,
  EmptyState,
  IconWell,
  ScreenTitle,
} from "@/components/clay/clay";
import { ClaySheet, SheetRow } from "@/components/clay/sheet";
import { GovernmentIdViewer } from "@/components/documents/GovernmentIdViewer";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Building, Flat, Floor, JoinRequest, Tenant } from "@/data/types";
import { MOVE_OUT_REQUEST_PREFIX } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { createGovernmentIdSignedUrl, isPdfGovernmentId } from "@/lib/government-id";
import { inr } from "@/lib/format";
import { initials } from "@/lib/theme";
import { supabase } from "@/lib/supabase";

export default function RequestsScreen() {
  const { colors } = useAppState();
  const { user } = useAuth();
  const [tab, setTab] = useState<"join" | "moveout">("join");
  const [joinOnly, setJoinOnly] = useState<JoinRequest[]>([]);
  const [moveOutPending, setMoveOutPending] = useState<JoinRequest[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [selected, setSelected] = useState<JoinRequest | null>(null);
  // Cascading selectors
  const [assignFloorId, setAssignFloorId] = useState<string | null>(null);
  const [assignFlatId, setAssignFlatId] = useState<string | null>(null);
  const [assignRent, setAssignRent] = useState("");
  const [moveInDate, setMoveInDate] = useState("");
  const [vacant, setVacant] = useState<Flat[]>([]);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [duesByAuth, setDuesByAuth] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState(false);
  const [govtIdUrl, setGovtIdUrl] = useState<string | null>(null);
  const [govtIdLoading, setGovtIdLoading] = useState(false);
  const [govtIdError, setGovtIdError] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [joins, moves, blds, tens] = await Promise.all([
        db.listPendingJoinRequests(user.id),
        db.listMoveOutRequests(user.id),
        db.listOwnerBuildings(user.id),
        db.listTenantsForOwner(user.id),
      ]);
      setJoinOnly(joins);
      setMoveOutPending(moves);
      setBuildings(blds);
      setTenants(tens);

      const dues: Record<string, number> = {};
      for (const t of tens) {
        const bills = await db.billsOfTenant(t.id);
        dues[t.auth_user_id] = bills.filter((b) => b.status === "pending").reduce((a, b) => a + b.total_amount, 0);
      }
      setDuesByAuth(dues);
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!selected) {
        setVacant([]);
        setFloors([]);
        setAssignFloorId(null);
        setAssignFlatId(null);
        setAssignRent("");
        return;
      }
      try {
        const [v, f] = await Promise.all([
          db.vacantFlatsOfBuilding(selected.building_id),
          db.floorsOfBuilding(selected.building_id),
        ]);
        if (!cancelled) {
          setVacant(v);
          setFloors(f);
        }
      } catch (e) {
        if (__DEV__) console.warn(e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected]);

  useEffect(() => {
    let cancelled = false;
    setViewerOpen(false);
    setGovtIdUrl(null);
    setGovtIdError(null);

    const path = selected?.govt_id_url ?? "";
    if (!path) {
      setGovtIdLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setGovtIdLoading(true);
    (async () => {
      try {
        const signedUrl = await createGovernmentIdSignedUrl(path);
        if (!cancelled) setGovtIdUrl(signedUrl);
      } catch (e) {
        if (!cancelled) setGovtIdError(e instanceof Error ? e.message : "Could not load the tenant's ID.");
      } finally {
        if (!cancelled) setGovtIdLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selected]);

  const openGovernmentId = () => {
    if (govtIdUrl) setViewerOpen(true);
  };

  // Reset flat/rent when floor changes
  useEffect(() => {
    setAssignFlatId(null);
    setAssignRent("");
  }, [assignFloorId]);

  const buildingName = (id: string) => buildings.find((b) => b.id === id)?.name ?? "—";

  // Vacant flats on the currently selected floor (cascade step 2).
  const vacantOnFloor = assignFloorId ? vacant.filter((f) => f.floor_id === assignFloorId) : [];

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <TopBar title="Requests" subtitle="Join & move-out" />
      <Screen>
        <ScreenTitle title="Requests" subtitle="Approve join → assign flat · move-out checks dues" />
        <ClaySurface surface="inset" radius={999} style={{ flexDirection: "row", padding: 4, gap: 4 }}>
          <TabButton active={tab === "join"} onPress={() => setTab("join")} label={`Join (${joinOnly.length})`} />
          <TabButton active={tab === "moveout"} onPress={() => setTab("moveout")} label={`Move-out (${moveOutPending.length})`} />
        </ClaySurface>

        {tab === "join"
          ? joinOnly.map((r) => (
              <ClayCard key={r.id}>
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <ClaySurface surface="primary" radius={16} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.primaryForeground }}>{initials(r.full_name)}</Text>
                  </ClaySurface>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{r.full_name}</Text>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                      {r.profession} · {buildingName(r.building_id)}
                    </Text>
                  </View>
                  <ClayBadge tone="accent">{r.status}</ClayBadge>
                </View>
                <Pressable onPress={() => { setSelected(r); setAssignFloorId(null); setAssignFlatId(null); setAssignRent(""); }} style={{ marginTop: 14 }}>
                  <ClaySurface surface="inset" radius={16} style={{ padding: 12, flexDirection: "row", gap: 10, alignItems: "center" }}>
                    <FileText size={16} color={colors.primary} />
                    <Text style={{ flex: 1, fontFamily: "Nunito_700Bold", fontSize: 13, color: colors.foreground }}>View government ID</Text>
                  </ClaySurface>
                </Pressable>
                <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
                  <ClayButton variant="primary" style={{ flex: 1 }} onPress={() => { setSelected(r); setAssignFloorId(null); setAssignFlatId(null); setAssignRent(""); }}>
                    <Check size={16} color={colors.primaryForeground} />
                    <BtnLabel color={colors.primaryForeground}>Review</BtnLabel>
                  </ClayButton>
                  <ClayButton
                    variant="danger"
                    style={{ flex: 1 }}
                    onPress={async () => {
                      try {
                        await db.rejectJoinRequest(r.id);
                        await load();
                      } catch (e) {
                        Alert.alert("Reject failed", e instanceof Error ? e.message : "Try again");
                      }
                    }}
                  >
                    <X size={16} color={colors.destructive} />
                    <BtnLabel color={colors.destructive}>Reject</BtnLabel>
                  </ClayButton>
                </View>
              </ClayCard>
            ))
          : moveOutPending.map((r) => {
              const tenant = tenants.find((t) => t.auth_user_id === r.tenant_auth_id && t.status === "active");
              const dues = duesByAuth[r.tenant_auth_id] ?? 0;
              const reason = r.govt_id_url.startsWith(MOVE_OUT_REQUEST_PREFIX)
                ? r.govt_id_url.slice(MOVE_OUT_REQUEST_PREFIX.length)
                : r.govt_id_url;
              return (
                <ClayCard key={r.id}>
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    <IconWell>
                      <LogOut size={18} color={colors.mutedForeground} />
                    </IconWell>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{tenant?.full_name ?? r.full_name}</Text>
                      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                        {buildingName(r.building_id)}
                      </Text>
                    </View>
                    <ClayBadge tone="warning">{r.status}</ClayBadge>
                  </View>
                  <ClaySurface surface="inset" radius={16} style={{ marginTop: 12, padding: 12 }}>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.mutedForeground }}>{reason || "—"}</Text>
                  </ClaySurface>
                  {dues > 0 ? (
                    <Text style={{ marginTop: 10, fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: colors.destructive }}>
                      Outstanding {inr(dues)}
                    </Text>
                  ) : (
                    <Text style={{ marginTop: 10, fontFamily: "Nunito_700Bold", fontSize: 12, color: colors.success }}>No outstanding dues</Text>
                  )}
                  <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
                    <ClayButton
                      variant="primary"
                      style={{ flex: 1 }}
                      onPress={async () => {
                        if (!tenant?.flat_id) {
                          Alert.alert("Missing tenant", "Could not find an active tenant for this request.");
                          return;
                        }
                        try {
                          const tenancy = await db.getActiveTenancyForTenant(tenant.id);
                          if (!tenancy) {
                            Alert.alert("No active tenancy", "Could not find an active tenancy for this tenant.");
                            return;
                          }
                          const today = new Date().toISOString().slice(0, 10);
                          const result = await supabase.rpc("owner_move_out_tenancy", {
                            p_tenancy_id: tenancy.id,
                            p_move_out_date: today,
                          });
                          if (result.error) throw result.error;
                          await load();
                        } catch (e) {
                          Alert.alert("Approve failed", e instanceof Error ? e.message : "Try again");
                        }
                      }}
                    >
                      <BtnLabel color={colors.primaryForeground}>Accept</BtnLabel>
                    </ClayButton>
                    <ClayButton
                      variant="danger"
                      style={{ flex: 1 }}
                      onPress={async () => {
                        try {
                          await db.rejectMoveOut(r.id);
                          await load();
                        } catch (e) {
                          Alert.alert("Decline failed", e instanceof Error ? e.message : "Try again");
                        }
                      }}
                    >
                      <BtnLabel color={colors.destructive}>Decline</BtnLabel>
                    </ClayButton>
                  </View>
                </ClayCard>
              );
            })}

        {(tab === "join" ? joinOnly : moveOutPending).length === 0 ? (
          <EmptyState icon={<ClipboardList size={24} color={colors.mutedForeground} />} title="Nothing pending" body="New requests appear here." />
        ) : null}
      </Screen>

      <ClaySheet open={Boolean(selected)} onClose={() => { setViewerOpen(false); setSelected(null); }} title={selected?.full_name ?? ""} subtitle="Approve & assign flat">
        {selected ? (
          <View style={{ gap: 12 }}>
            <SheetRow label="Phone" value={selected.phone} />
            <SheetRow label="Email" value={selected.email} />
            <SheetRow label="Profession" value={selected.profession} />
            <SheetRow label="Building" value={buildingName(selected.building_id)} />

            <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground, marginTop: 8 }}>Government ID</Text>
            {govtIdLoading ? (
              <View style={{ alignItems: "center", gap: 8, paddingVertical: 20 }}>
                <ActivityIndicator color={colors.primary} />
                <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>Loading secure ID preview…</Text>
              </View>
            ) : govtIdError ? (
              <>
                <ClaySurface surface="inset" radius={16} style={{ padding: 14 }}>
                  <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 13, lineHeight: 20, color: colors.destructive }}>
                    {govtIdError}
                  </Text>
                </ClaySurface>
                {govtIdUrl ? (
                  <ClayButton size="lg" onPress={openGovernmentId}>
                    <Maximize2 size={16} color={colors.foreground} />
                    <BtnLabel>Retry ID viewer</BtnLabel>
                  </ClayButton>
                ) : null}
              </>
            ) : govtIdUrl ? (
              <>
                {isPdfGovernmentId(selected.govt_id_url) ? (
                  <ClaySurface surface="inset" radius={16} style={{ padding: 20, alignItems: "center", gap: 8 }}>
                    <FileText size={32} color={colors.primary} />
                    <Text style={{ fontFamily: "Nunito_700Bold", color: colors.foreground }}>Government ID · PDF</Text>
                  </ClaySurface>
                ) : (
                  <Pressable onPress={openGovernmentId}>
                    <Image
                      source={{ uri: govtIdUrl }}
                      accessibilityLabel={`Government ID uploaded by ${selected.full_name}`}
                      onError={() => setGovtIdError("The ID image could not be displayed. Use “View full-size ID” to retry, or ask the tenant to upload it again.")}
                      resizeMode="contain"
                      style={{ width: "100%", height: 240, borderRadius: 16, backgroundColor: colors.muted }}
                    />
                  </Pressable>
                )}
                <ClayButton size="lg" onPress={openGovernmentId}>
                  <Maximize2 size={16} color={colors.foreground} />
                  <BtnLabel>{isPdfGovernmentId(selected.govt_id_url) ? "View ID PDF" : "View full-size ID"}</BtnLabel>
                </ClayButton>
              </>
            ) : (
              <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>No ID was attached to this request.</Text>
            )}

            {/* Step 1 — Select floor */}
            <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground, marginTop: 8 }}>
              1 · Select floor
            </Text>
            {floors.length === 0 ? (
              <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>No floors found for this building.</Text>
            ) : (
              floors.map((floor) => {
                const vacantCount = vacant.filter((f) => f.floor_id === floor.id).length;
                const active = assignFloorId === floor.id;
                return (
                  <Pressable key={floor.id} onPress={() => setAssignFloorId(floor.id)}>
                    <ClaySurface surface={active ? "primary" : "inset"} radius={16} style={{ padding: 12 }}>
                      <Text style={{ fontFamily: "Nunito_800ExtraBold", color: active ? colors.primaryForeground : colors.foreground }}>
                        Floor {floor.floor_number} · {vacantCount} vacant
                      </Text>
                    </ClaySurface>
                  </Pressable>
                );
              })
            )}

            {/* Step 2 — Select flat of that floor (vacant only) */}
            {assignFloorId ? (
              <>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground, marginTop: 8 }}>
                  2 · Select flat
                </Text>
                {vacantOnFloor.length === 0 ? (
                  <Text style={{ fontFamily: "Nunito_500Medium", color: colors.warning ?? colors.mutedForeground }}>
                    No vacant flats on this floor
                  </Text>
                ) : (
                  vacantOnFloor.map((flat) => {
                    const active = assignFlatId === flat.id;
                    return (
                      <Pressable
                        key={flat.id}
                        onPress={() => {
                          setAssignFlatId(flat.id);
                          setAssignRent(String(flat.rent_amount ?? ""));
                        }}
                      >
                        <ClaySurface surface={active ? "primary" : "inset"} radius={16} style={{ padding: 12 }}>
                          <Text style={{ fontFamily: "Nunito_800ExtraBold", color: active ? colors.primaryForeground : colors.foreground }}>
                            Flat {flat.flat_number}
                          </Text>
                          <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: active ? colors.primaryForeground : colors.mutedForeground }}>
                            {inr(flat.rent_amount)} / month
                          </Text>
                        </ClaySurface>
                      </Pressable>
                    );
                  })
                )}
              </>
            ) : null}

            {/* Step 3 — Rent */}
            {assignFlatId ? (
              <ClayInput
                label="3 · Monthly rent (₹)"
                keyboardType="number-pad"
                value={assignRent}
                onChangeText={setAssignRent}
              />
            ) : null}

            {/* Step 4 — Move-in date */}
            {assignFlatId ? (
              <ClayInput
                label="4 · Move-in date (YYYY-MM-DD)"
                value={moveInDate}
                onChangeText={setMoveInDate}
              />
            ) : null}
            <ClayButton
              variant="primary"
              size="lg"
              disabled={!assignFlatId || Number(assignRent) <= 0 || !moveInDate || approving}
              onPress={async () => {
                if (!assignFlatId || !selected || !moveInDate) return;
                setApproving(true);
                try {
                  const rent = Number(assignRent);
                  const result = await supabase.rpc("owner_approve_join_request", {
                    p_join_request_id: selected.id,
                    p_flat_id: assignFlatId,
                    p_move_in_date: moveInDate,
                  });
                  if (result.error) throw result.error;
                  // result.data contains tenant_id and tenancy_id
                  setSelected(null);
                  setMoveInDate("");
                  await load();
                } catch (e) {
                  Alert.alert("Approve failed", e instanceof Error ? e.message : "Try again");
                } finally {
                  setApproving(false);
                }
              }}
            >
              <Check size={16} color={colors.primaryForeground} />
              <BtnLabel color={colors.primaryForeground}>Approve & assign</BtnLabel>
            </ClayButton>
          </View>
        ) : null}
      </ClaySheet>
      <GovernmentIdViewer
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
        url={govtIdUrl}
        isPdf={isPdfGovernmentId(selected?.govt_id_url ?? "")}
        title={selected ? `${selected.full_name} · ID` : "Government ID"}
      />
    </ScrollView>
  );
}

function TabButton({ active, onPress, label }: { active: boolean; onPress: () => void; label: string }) {
  const { colors } = useAppState();
  return (
    <Pressable onPress={onPress} style={{ flex: 1 }}>
      {active ? (
        <ClaySurface surface="primary" radius={999} style={{ paddingVertical: 10, alignItems: "center" }}>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.primaryForeground }}>{label}</Text>
        </ClaySurface>
      ) : (
        <View style={{ paddingVertical: 10, alignItems: "center" }}>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.mutedForeground }}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, Briefcase, FileText, Mail, Maximize2, MessageCircle, Phone, Receipt } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClaySurface, IconWell } from "@/components/clay/clay";
import { Screen } from "@/components/clay/shell";
import { GovernmentIdViewer } from "@/components/documents/GovernmentIdViewer";
import { InitialBaselineCard } from "@/components/tenant/InitialBaselineCard";
import { BaselineFullScreenViewer } from "@/components/tenant/BaselineFullScreenViewer";
import type { Bill, Building, ElectricityMeter, Flat, Tenant } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import * as db from "@/lib/db";
import { createGovernmentIdSignedUrl, isPdfGovernmentId } from "@/lib/government-id";
import { formatDate, inr, monthShort } from "@/lib/format";
import { initials } from "@/lib/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function TenantDetail() {
  const { tenantId } = useLocalSearchParams<{ tenantId: string }>();
  const router = useRouter();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [flat, setFlat] = useState<Flat | null>(null);
  const [building, setBuilding] = useState<Building | null>(null);
  const [payments, setPayments] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [govtIdPath, setGovtIdPath] = useState<string | null>(null);
  const [govtIdUrl, setGovtIdUrl] = useState<string | null>(null);
  const [govtIdLoading, setGovtIdLoading] = useState(true);
  const [govtIdError, setGovtIdError] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [baselineReading, setBaselineReading] = useState<ElectricityMeter | null>(null);
  const [baselineLoading, setBaselineLoading] = useState(true);
  const [baselineFullScreenOpen, setBaselineFullScreenOpen] = useState(false);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setGovtIdLoading(true);
    setViewerOpen(false);
    setGovtIdPath(null);
    setGovtIdUrl(null);
    setGovtIdError(null);
    try {
      const t = await db.getTenant(tenantId);
      setTenant(t);
      if (!t) return;
      if (t.flat_id) {
        setFlat(await db.getFlat(t.flat_id));
        setBuilding(await db.buildingOfFlat(t.flat_id));
      }

      try {
        const joinRequest = await db.latestJoinForAuth(t.auth_user_id);
        const path = joinRequest?.govt_id_url ?? "";
        if (path) {
          setGovtIdPath(path);
          setGovtIdUrl(await createGovernmentIdSignedUrl(path));
        }
      } catch (e) {
        setGovtIdError(e instanceof Error ? e.message : "Could not load the tenant's ID.");
      } finally {
        setGovtIdLoading(false);
      }

      setPayments(await db.billsOfTenant(t.id));

      try {
        const tenancy = await db.getActiveTenancyForTenant(t.id);
        if (tenancy) {
          const initial = await db.getInitialReadingForTenancy(tenancy.id);
          setBaselineReading(initial);
        }
      } catch (e) {
        if (__DEV__) console.warn(e);
      } finally {
        setBaselineLoading(false);
      }
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoading(false);
      setGovtIdLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    load();
  }, [load]);

  const openGovernmentId = () => {
    if (govtIdUrl) setViewerOpen(true);
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!tenant) {
    return (
      <Screen>
        <ClayCard>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", textAlign: "center", color: colors.foreground }}>Tenant not found</Text>
        </ClayCard>
      </Screen>
    );
  }

  const outstanding = payments.filter((p) => p.status === "pending").reduce((a, p) => a + p.total_amount, 0);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Pressable onPress={() => router.back()}>
          <IconWell>
            <ArrowLeft size={18} color={colors.mutedForeground} />
          </IconWell>
        </Pressable>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>{tenant.full_name}</Text>
      </View>
      <Screen>
        <ClayCard>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <ClayCard primary style={{ width: 64, height: 64, padding: 0, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 20, color: colors.primaryForeground }}>{initials(tenant.full_name)}</Text>
            </ClayCard>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>{tenant.full_name}</Text>
              <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                {building?.name} · Flat {flat?.flat_number}
              </Text>
              <View style={{ marginTop: 8 }}>
                <ClayBadge tone={outstanding > 0 ? "warning" : "success"}>
                  {outstanding > 0 ? `${inr(outstanding)} due` : "All paid"}
                </ClayBadge>
              </View>
            </View>
          </View>
        </ClayCard>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <ClayCard>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, textTransform: "uppercase", color: colors.mutedForeground }}>Monthly rent</Text>
              <Text style={{ marginTop: 4, fontFamily: "Baloo2_800ExtraBold", fontSize: 20, color: colors.foreground }}>{inr(flat?.rent_amount ?? 0)}</Text>
            </ClayCard>
          </View>
          <View style={{ flex: 1 }}>
            <ClayCard>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 11, textTransform: "uppercase", color: colors.mutedForeground }}>Tenant since</Text>
              <Text style={{ marginTop: 4, fontFamily: "Baloo2_800ExtraBold", fontSize: 20, color: colors.foreground }}>{formatDate(tenant.created_at)}</Text>
            </ClayCard>
          </View>
        </View>
        <ClayCard style={{ gap: 12 }}>
          <Contact icon={<Phone size={16} color={colors.mutedForeground} />} label={tenant.phone} />
          <Contact icon={<Mail size={16} color={colors.mutedForeground} />} label={tenant.email} />
          <Contact icon={<Briefcase size={16} color={colors.mutedForeground} />} label={tenant.profession} />
        </ClayCard>

        <ClayCard style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <FileText size={18} color={colors.primary} />
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Government ID</Text>
          </View>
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
              {isPdfGovernmentId(govtIdPath ?? "") ? (
                <ClaySurface surface="inset" radius={16} style={{ padding: 20, alignItems: "center", gap: 8 }}>
                  <FileText size={32} color={colors.primary} />
                  <Text style={{ fontFamily: "Nunito_700Bold", color: colors.foreground }}>Government ID · PDF</Text>
                </ClaySurface>
              ) : (
                <Pressable onPress={openGovernmentId}>
                  <Image
                    source={{ uri: govtIdUrl }}
                    accessibilityLabel={`Government ID uploaded by ${tenant.full_name}`}
                    onError={() => setGovtIdError("The ID image could not be displayed. Use “View full-size ID” to retry.")}
                    resizeMode="contain"
                    style={{ width: "100%", height: 240, borderRadius: 16, backgroundColor: colors.muted }}
                  />
                </Pressable>
              )}
              <ClayButton size="lg" onPress={openGovernmentId}>
                <Maximize2 size={16} color={colors.foreground} />
                <BtnLabel>{isPdfGovernmentId(govtIdPath ?? "") ? "View ID PDF" : "View full-size ID"}</BtnLabel>
              </ClayButton>
            </>
          ) : (
            <ClaySurface surface="inset" radius={16} style={{ padding: 20, alignItems: "center", gap: 8 }}>
              <FileText size={24} color={colors.mutedForeground} />
              <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>No ID document uploaded</Text>
            </ClaySurface>
          )}
        </ClayCard>

        <InitialBaselineCard
          reading={baselineReading}
          onPress={() => setBaselineFullScreenOpen(true)}
        />

        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 16, color: colors.foreground }}>Payment history</Text>
        {payments.map((p) => (
          <ClayCard key={p.id}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              <IconWell>
                <Receipt size={16} color={colors.mutedForeground} />
              </IconWell>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{monthShort(p.month)}</Text>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
                  {p.payment_method === "razorpay" ? "Online" : "Cash / manual"}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{inr(p.total_amount)}</Text>
                <ClayBadge tone={p.status === "paid" ? "success" : "warning"}>{p.status}</ClayBadge>
              </View>
            </View>
          </ClayCard>
        ))}
        <ClayButton variant="primary" size="lg" onPress={() => router.push("/owner/messages")}>
          <MessageCircle size={18} color={colors.primaryForeground} />
          <BtnLabel color={colors.primaryForeground}>Message {tenant.full_name.split(" ")[0]}</BtnLabel>
        </ClayButton>
      </Screen>
      <GovernmentIdViewer
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
        url={govtIdUrl}
        isPdf={isPdfGovernmentId(govtIdPath ?? "")}
        title={`${tenant.full_name} · ID`}
      />
      <BaselineFullScreenViewer
        open={baselineFullScreenOpen}
        onClose={() => setBaselineFullScreenOpen(false)}
        photoUrl={baselineReading?.reading_photo_url ?? null}
        reading={baselineReading}
      />
    </ScrollView>
  );
}

function Contact({ icon, label }: { icon: React.ReactNode; label: string }) {
  const { colors } = useAppState();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <IconWell>{icon}</IconWell>
      <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 13, color: colors.foreground }}>{label}</Text>
    </View>
  );
}

import { useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Building2, FileText, MapPin, Search, Upload } from "lucide-react-native";
import type { DocumentPickerAsset } from "expo-document-picker";
import { BtnLabel, ClayButton, ClayCard, ClayInput, ClaySurface, ScreenTitle } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Building } from "@/data/types";
import { formatBuildingAddressInline } from "@/lib/address-utils";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import {
  discardGovernmentId,
  formatGovernmentIdSize,
  isPdfGovernmentId,
  pickGovernmentId,
  uploadGovernmentId,
} from "@/lib/government-id";

/** Mirrors web /tenant-dashboard/search */
export default function SearchScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user, profile } = useAuth();
  const [query, setQuery] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [results, setResults] = useState<Building[]>([]);
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selected, setSelected] = useState<Building | null>(null);
  const [idDocument, setIdDocument] = useState<DocumentPickerAsset | null>(null);
  const [pickingId, setPickingId] = useState(false);
  const [form, setForm] = useState({
    full_name: profile?.full_name ?? "",
    email: profile?.email ?? "",
    phone: profile?.phone ?? "",
    profession: "",
  });

  const runSearch = async () => {
    setHasSearched(true);
    setSelected(null);
    setSearching(true);
    try {
      setResults(await db.searchBuildings(query));
    } catch (e) {
      if (__DEV__) console.warn(e);
      Alert.alert("Search failed", e instanceof Error ? e.message : "Try again");
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const chooseId = async () => {
    setPickingId(true);
    try {
      const document = await pickGovernmentId();
      if (document) setIdDocument(document);
    } catch (e) {
      Alert.alert("Could not select ID", e instanceof Error ? e.message : "Try another file");
    } finally {
      setPickingId(false);
    }
  };

  const submit = async () => {
    if (!selected || !idDocument || !user) return;

    if (!form.full_name.trim() || !form.email.trim() || !form.profession.trim()) {
      Alert.alert("Missing details", "Full name, email, and profession are required.");
      return;
    }

    if (!profile?.phone_verified || !profile.phone) {
      Alert.alert("Phone verification required", "Verify your phone with MSG91 before submitting a join request.", [
        { text: "Cancel", style: "cancel" },
        { text: "Verify phone", onPress: () => router.replace("/verify") },
      ]);
      return;
    }

    await doSubmit(profile.phone);
  };

  const doSubmit = async (phone: string) => {
    if (!selected || !user || !idDocument) return;
    setSubmitting(true);
    try {
      const govtIdPath = await uploadGovernmentId(idDocument, user.id);
      try {
        await db.submitJoinRequest({
          tenant_auth_id: user.id,
          building_id: selected.id,
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          phone,
          profession: form.profession.trim(),
          govt_id_url: govtIdPath,
        });
      } catch (error) {
        await discardGovernmentId(govtIdPath);
        throw error;
      }
      router.replace("/tenant/awaiting");
    } catch (e) {
      const message = e instanceof Error ? e.message : "Try again";
      if (message.includes("already have a pending")) {
        Alert.alert("Already submitted", message, [
          { text: "OK", onPress: () => router.replace("/tenant/awaiting") },
        ]);
      } else {
        Alert.alert("Could not submit", message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} keyboardShouldPersistTaps="handled">
      <TopBar title="Find your building" subtitle="Join flow" />
      <Screen>
        <ScreenTitle
          title="Search a building"
          subtitle="Match name, address, city, PIN or building code."
        />

        <ClayCard style={{ gap: 12 }}>
          <ClayInput
            label="Search"
            placeholder="e.g. Sunrise, Mumbai, SUNR42"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={runSearch}
          />
          <ClayButton variant="primary" size="lg" disabled={searching} onPress={runSearch}>
            <Search size={16} color={colors.primaryForeground} />
            <BtnLabel color={colors.primaryForeground}>{searching ? "Searching…" : "Search buildings"}</BtnLabel>
          </ClayButton>
        </ClayCard>

        {hasSearched && results.length === 0 && !searching ? (
          <Text style={{ fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
            No buildings match. Try another name or code.
          </Text>
        ) : null}

        {results.map((b) => {
          const active = selected?.id === b.id;
          return (
            <Pressable key={b.id} onPress={() => setSelected(b)}>
              <ClaySurface surface={active ? "primary" : "clay"} radius={28} style={{ padding: 18, gap: 8 }}>
                <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                  <Building2 size={20} color={active ? colors.primaryForeground : colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Nunito_800ExtraBold", color: active ? colors.primaryForeground : colors.foreground }}>
                      {b.name}
                    </Text>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: active ? colors.primaryForeground : colors.mutedForeground, opacity: 0.9 }}>
                      {formatBuildingAddressInline(b)}
                    </Text>
                    <Text style={{ marginTop: 4, fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: active ? colors.primaryForeground : colors.primary }}>
                      Code {b.building_code} · ₹{b.rate_per_unit}/unit
                    </Text>
                  </View>
                </View>
              </ClaySurface>
            </Pressable>
          );
        })}

        {selected ? (
          <ClayCard style={{ gap: 14 }}>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>Join request</Text>
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
              {selected.name}
            </Text>
            <ClayInput label="Full name" value={form.full_name} onChangeText={(v) => setForm((f) => ({ ...f, full_name: v }))} />
            <ClayInput label="Email" value={form.email} onChangeText={(v) => setForm((f) => ({ ...f, email: v }))} keyboardType="email-address" />
            <ClayInput
              label="Phone"
              value={profile?.phone ?? ""}
              keyboardType="phone-pad"
              editable={false}
            />
            <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 12, color: colors.mutedForeground }}>
              Your MSG91-verified phone is used for this request.
            </Text>
            <ClayInput label="Profession" value={form.profession} onChangeText={(v) => setForm((f) => ({ ...f, profession: v }))} />
            <Pressable onPress={chooseId} disabled={pickingId || submitting}>
              <ClaySurface surface={idDocument ? "primary" : "inset"} radius={20} style={{ paddingVertical: 20, paddingHorizontal: 16, alignItems: "center", gap: 8 }}>
                {pickingId ? (
                  <ActivityIndicator color={colors.primary} />
                ) : idDocument && idDocument.mimeType !== "application/pdf" && !isPdfGovernmentId(idDocument.name) ? (
                  <Image
                    source={{ uri: idDocument.uri }}
                    accessibilityLabel="Selected government ID preview"
                    style={{ width: "100%", height: 160, borderRadius: 12, backgroundColor: colors.card }}
                    resizeMode="contain"
                  />
                ) : idDocument ? (
                  <FileText size={30} color={colors.primaryForeground} />
                ) : (
                  <Upload size={24} color={colors.mutedForeground} />
                )}
                <Text
                  numberOfLines={1}
                  style={{ fontFamily: "Nunito_800ExtraBold", maxWidth: "100%", color: idDocument ? colors.primaryForeground : colors.mutedForeground }}
                >
                  {pickingId ? "Opening files…" : idDocument ? idDocument.name : "Upload government ID"}
                </Text>
                <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: idDocument ? colors.primaryForeground : colors.mutedForeground }}>
                  {idDocument
                    ? `${formatGovernmentIdSize(idDocument.size)} · Tap to choose a different file`
                    : "JPG, PNG or PDF · up to 5 MB"}
                </Text>
              </ClaySurface>
            </Pressable>
            <ClayButton variant="primary" size="lg" disabled={!idDocument || pickingId || submitting} onPress={submit}>
              <BtnLabel color={colors.primaryForeground}>{submitting ? "Submitting…" : "Submit join request"}</BtnLabel>
            </ClayButton>
          </ClayCard>
        ) : null}

        {!hasSearched ? (
          <ClayCard style={{ alignItems: "center", gap: 8, paddingVertical: 28 }}>
            <MapPin size={22} color={colors.mutedForeground} />
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.mutedForeground, textAlign: "center" }}>
              Search by building name, city, PIN, or code
            </Text>
          </ClayCard>
        ) : null}
      </Screen>
    </ScrollView>
  );
}

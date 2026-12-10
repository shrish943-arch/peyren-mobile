import { useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Building2, MapPin, Search, Upload } from "lucide-react-native";
import { BtnLabel, ClayButton, ClayCard, ClayInput, ClaySurface, ScreenTitle } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Building } from "@/data/types";
import { formatBuildingAddressInline } from "@/lib/address-utils";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";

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
  const [uploaded, setUploaded] = useState(false);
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
      console.warn(e);
      Alert.alert("Search failed", e instanceof Error ? e.message : "Try again");
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const submit = async () => {
    if (!selected || !uploaded || !user) return;

    if (!form.full_name.trim() || !form.email.trim() || !form.profession.trim()) {
      Alert.alert("Missing details", "Full name, email, and profession are required.");
      return;
    }

    const phone =
      profile?.phone_verified && profile.phone ? profile.phone : form.phone.trim();

    // Web requires MSG91-verified phone. Mobile soft-skips OTP but still needs a number.
    if (!phone) {
      Alert.alert(
        "Phone required",
        profile?.phone_verified
          ? "No phone on your profile."
          : "Enter your phone number. Full OTP verification runs on the web app.",
      );
      return;
    }

    if (!profile?.phone_verified) {
      Alert.alert(
        "Phone not verified",
        "On the web app, MSG91 OTP is required before joining. Continue with this number on mobile anyway?",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Continue", onPress: () => void doSubmit(phone) },
        ],
      );
      return;
    }

    await doSubmit(phone);
  };

  const doSubmit = async (phone: string) => {
    if (!selected || !user) return;
    setSubmitting(true);
    try {
      await db.submitJoinRequest({
        tenant_auth_id: user.id,
        building_id: selected.id,
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone,
        profession: form.profession.trim(),
        govt_id_url: "govt-id.jpg",
      });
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
              value={profile?.phone_verified && profile.phone ? profile.phone : form.phone}
              onChangeText={(v) => setForm((f) => ({ ...f, phone: v }))}
              keyboardType="phone-pad"
              editable={!(profile?.phone_verified && profile.phone)}
            />
            {!profile?.phone_verified ? (
              <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 12, color: colors.mutedForeground }}>
                Web requires MSG91-verified phone. Mobile allows joining with the number you enter.
              </Text>
            ) : null}
            <ClayInput label="Profession" value={form.profession} onChangeText={(v) => setForm((f) => ({ ...f, profession: v }))} />
            <Pressable onPress={() => setUploaded(true)}>
              <ClaySurface surface={uploaded ? "primary" : "inset"} radius={20} style={{ paddingVertical: 28, alignItems: "center", gap: 8 }}>
                <Upload size={24} color={uploaded ? colors.primaryForeground : colors.mutedForeground} />
                <Text style={{ fontFamily: "Nunito_800ExtraBold", color: uploaded ? colors.primaryForeground : colors.mutedForeground }}>
                  {uploaded ? "govt-id.jpg uploaded" : "Upload government ID"}
                </Text>
              </ClaySurface>
            </Pressable>
            <ClayButton variant="primary" size="lg" disabled={!uploaded || submitting} onPress={submit}>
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

import { useRef, useState } from "react";
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import { Building2, Receipt, Zap } from "lucide-react-native";
import { BtnLabel, ClayButton, ClaySurface } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SLIDES = [
  {
    title: "Every building, one pocket",
    body: "Buildings, floors, flats and tenants — organised and always with you.",
    Icon: Building2,
  },
  {
    title: "Readings in one snap",
    body: "Tenants photograph the meter, units and charges calculate themselves.",
    Icon: Zap,
  },
  {
    title: "Rent that collects itself",
    body: "Monthly bills, reminders and online payments, all in one soft little app.",
    Icon: Receipt,
  },
] as const;

export default function WelcomeScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scroller = useRef<ScrollView>(null);
  const [index, setIndex] = useState(0);
  const last = index === SLIDES.length - 1;

  const goToLogin = () => {
    router.replace({ pathname: "/auth", params: { mode: "login" } });
  };

  const goToRegister = () => {
    router.replace({ pathname: "/auth", params: { mode: "register" } });
  };

  const next = () => {
    if (last) {
      goToLogin();
      return;
    }
    const nextIndex = index + 1;
    scroller.current?.scrollTo({ x: nextIndex * width, animated: true });
    setIndex(nextIndex);
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingTop: insets.top + 20,
        paddingBottom: insets.bottom + 24,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 24 }}>
        <ClaySurface surface="primary" radius={999} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 20, color: colors.primaryForeground }}>P</Text>
        </ClaySurface>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 19, color: colors.foreground }}>Peyren</Text>
      </View>

      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const nextIndex = Math.round(e.nativeEvent.contentOffset.x / width);
          setIndex(nextIndex);
        }}
        style={{ flex: 1 }}
      >
        {SLIDES.map(({ title, body, Icon }) => (
          <View
            key={title}
            style={{
              width,
              flex: 1,
              paddingHorizontal: 32,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ClaySurface
              surface="clay"
              radius={54}
              style={{ width: 148, height: 148, alignItems: "center", justifyContent: "center" }}
            >
              <ClaySurface
                surface="primary"
                radius={30}
                style={{ width: 100, height: 100, alignItems: "center", justifyContent: "center" }}
              >
                <Icon size={46} color={colors.primaryForeground} />
              </ClaySurface>
            </ClaySurface>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 30, lineHeight: 36, marginTop: 36, color: colors.foreground, textAlign: "center" }}>
              {title}
            </Text>
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 15, lineHeight: 24, marginTop: 12, maxWidth: 300, color: colors.mutedForeground, textAlign: "center" }}>
              {body}
            </Text>
            <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 32 }}>
              {SLIDES.map((slide, i) => (
                <View
                  key={slide.title}
                  style={{
                    width: i === index ? 26 : 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: i === index ? colors.primary : `${colors.mutedForeground}40`,
                  }}
                />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={{ paddingHorizontal: 24, paddingTop: 8, gap: 12 }}>
        {!last ? (
          <>
            <ClayButton variant="primary" size="lg" onPress={next}>
              <BtnLabel color={colors.primaryForeground}>Continue</BtnLabel>
            </ClayButton>
            <Pressable onPress={goToLogin} hitSlop={12} style={{ alignSelf: "center", paddingVertical: 4 }}>
              <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 15, color: colors.mutedForeground }}>Skip</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ClayButton variant="primary" size="lg" onPress={goToRegister}>
              <BtnLabel color={colors.primaryForeground}>Create an account</BtnLabel>
            </ClayButton>
            <ClayButton size="lg" onPress={goToLogin}>
              <BtnLabel>I already have one</BtnLabel>
            </ClayButton>
          </>
        )}
      </View>
    </View>
  );
}

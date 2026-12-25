import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Minus, Plus, RotateCcw, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppState } from "@/lib/app-state";
import { formatDate } from "@/lib/format";
import { createMeterPhotoSignedUrl } from "@/lib/meter-photo";
import type { ElectricityMeter } from "@/data/types";
import { useEffect, useState } from "react";

interface Props {
  open: boolean;
  onClose: () => void;
  photoUrl: string | null;
  reading: ElectricityMeter | null;
}

/** Full-screen viewer for the baseline meter photograph with zoom and pan. */
export function BaselineFullScreenViewer({ open, onClose, photoUrl, reading }: Props) {
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [zoom, setZoom] = useState(1);
  const [imageError, setImageError] = useState(false);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setImageError(false);
    setSignedUrl(null);

    const path = photoUrl ?? reading?.reading_photo_url ?? null;
    if (path) {
      setSigning(true);
      createMeterPhotoSignedUrl(path)
        .then(setSignedUrl)
        .catch(() => setSignedUrl(null))
        .finally(() => setSigning(false));
    }
  }, [open, photoUrl, reading?.reading_photo_url]);

  const title = reading ? `Initial Baseline · ${formatDate(reading.submitted_at)}` : "Initial Baseline Photo";
  const url = signedUrl;
  const headerHeight = 64 + insets.top;
  const footerHeight = 64 + insets.bottom;
  const viewportHeight = Math.max(240, height - headerHeight - footerHeight);
  const baseWidth = Math.max(1, width - 24);
  const baseHeight = Math.max(1, viewportHeight - 24);

  return (
    <Modal visible={open} animationType="fade" transparent onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.container, { backgroundColor: "#100D0B" }]}>
        <View style={[styles.header, { height: headerHeight, paddingTop: insets.top, backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <View style={styles.titleWrap}>
            <Text numberOfLines={1} style={[styles.title, { color: colors.foreground }]}>{title}</Text>
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>Initial Baseline Photo · pinch or double-tap to zoom</Text>
          </View>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close baseline photo viewer" hitSlop={10} style={[styles.close, { backgroundColor: colors.muted }]}>
            <X size={22} color={colors.foreground} />
          </Pressable>
        </View>

        {url ? (
          <View style={{ height: viewportHeight }}>
            {imageError ? (
              <View style={styles.errorWrap}>
                <Text style={styles.errorText}>This image could not be displayed.</Text>
                <Pressable onPress={() => setImageError(false)} style={[styles.retry, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.retryText, { color: colors.primaryForeground }]}>Try again</Text>
                </Pressable>
              </View>
            ) : (
              <ScrollView style={styles.imageScroll} contentContainerStyle={styles.imageScrollContent} maximumZoomScale={4} minimumZoomScale={1} bouncesZoom showsVerticalScrollIndicator={false}>
                <ScrollView horizontal contentContainerStyle={styles.imageScrollContent} showsHorizontalScrollIndicator={false}>
                  <View style={{ width: baseWidth * zoom, height: baseHeight * zoom, padding: zoom === 1 ? 12 : 0 }}>
                    <Image
                      key={url}
                      source={{ uri: url }}
                      accessibilityLabel={title}
                      resizeMode="contain"
                      onError={() => setImageError(true)}
                      style={{ width: "100%", height: "100%" }}
                    />
                  </View>
                </ScrollView>
              </ScrollView>
            )}
          </View>
        ) : signing ? (
          <View style={[styles.errorWrap, { height: viewportHeight }]}><ActivityIndicator color={colors.primary} /></View>
        ) : (
          <View style={[styles.errorWrap, { height: viewportHeight }]}><ActivityIndicator color={colors.primary} /></View>
        )}

        <View style={[styles.footer, { height: footerHeight, paddingBottom: insets.bottom, backgroundColor: colors.card }]}>
          <Pressable accessibilityLabel="Zoom out" disabled={zoom <= 1} onPress={() => setZoom((value) => Math.max(1, value - 0.5))} style={[styles.zoomButton, { backgroundColor: colors.muted, opacity: zoom <= 1 ? 0.4 : 1 }]}>
            <Minus size={20} color={colors.foreground} />
          </Pressable>
          <Pressable onPress={() => setZoom(1)} style={styles.zoomLabel}>
            <RotateCcw size={15} color={colors.mutedForeground} />
            <Text style={[styles.zoomText, { color: colors.foreground }]}>{Math.round(zoom * 100)}%</Text>
          </Pressable>
          <Pressable accessibilityLabel="Zoom in" disabled={zoom >= 4} onPress={() => setZoom((value) => Math.min(4, value + 0.5))} style={[styles.zoomButton, { backgroundColor: colors.muted, opacity: zoom >= 4 ? 0.4 : 1 }]}>
            <Plus size={20} color={colors.foreground} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 12, borderBottomWidth: 1 },
  titleWrap: { flex: 1, minWidth: 0 },
  title: { fontFamily: "Baloo2_800ExtraBold", fontSize: 18 },
  subtitle: { fontFamily: "Nunito_500Medium", fontSize: 11, marginTop: -2 },
  close: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  imageScroll: { flex: 1 },
  imageScrollContent: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 28, paddingHorizontal: 20 },
  zoomButton: { width: 44, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  zoomLabel: { minWidth: 80, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  zoomText: { fontFamily: "Nunito_800ExtraBold", fontSize: 14 },
  errorWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 18 },
  errorText: { color: "white", fontFamily: "Nunito_700Bold", fontSize: 15, textAlign: "center" },
  retry: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 999 },
  retryText: { fontFamily: "Nunito_800ExtraBold" },
});

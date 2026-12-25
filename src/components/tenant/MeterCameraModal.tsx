import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions, type FlashMode } from "expo-camera";
import { Check, RefreshCw, X, Zap, ZapOff } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BtnLabel, ClayButton } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import type { MeterPhoto } from "@/lib/meter-photo";

interface Props {
  open: boolean;
  onClose: () => void;
  onCapture: (photo: MeterPhoto) => void;
}

/** Live camera rendered inside Peyren; no external camera or gallery is launched. */
export function MeterCameraModal({ open, onClose, onCapture }: Props) {
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [flash, setFlash] = useState<FlashMode>("off");
  const [photo, setPhoto] = useState<MeterPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPhoto(null);
    setReady(false);
    setCapturing(false);
    setError(null);
    if (permission && !permission.granted && permission.canAskAgain) void requestPermission();
    // Request only when the modal opens, not after every permission response.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const capture = async () => {
    if (!camera.current || !ready || capturing) return;
    setCapturing(true);
    setError(null);
    try {
      const picture = await camera.current.takePictureAsync({
        quality: 0.8,
        base64: Platform.OS === "web",
        exif: false,
        skipProcessing: false,
      });
      setPhoto(picture);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not take the photo. Please try again.");
    } finally {
      setCapturing(false);
    }
  };

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} accessibilityLabel="Close camera" style={styles.iconButton}>
            <X size={24} color="white" />
          </Pressable>
          <Text style={styles.headerText}>Electricity meter</Text>
          {!photo ? (
            <Pressable onPress={() => setFlash((value) => value === "off" ? "on" : "off")} style={styles.iconButton} accessibilityLabel="Toggle flash">
              {flash === "off" ? <ZapOff size={22} color="white" /> : <Zap size={22} color="#FDE68A" />}
            </Pressable>
          ) : <View style={styles.iconButton} />}
        </View>

        {!permission ? (
          <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /></View>
        ) : !permission.granted ? (
          <View style={styles.center}>
            <Text style={styles.message}>Camera access is required to photograph your meter inside Peyren.</Text>
            {permission.canAskAgain ? (
              <ClayButton variant="primary" onPress={() => void requestPermission()}>
                <BtnLabel color={colors.primaryForeground}>Allow camera</BtnLabel>
              </ClayButton>
            ) : (
              <Text style={styles.smallMessage}>Enable camera access in your device settings, then return here.</Text>
            )}
            <ClayButton onPress={onClose}><BtnLabel>Close camera</BtnLabel></ClayButton>
          </View>
        ) : photo ? (
          <View style={styles.content}>
            <Image source={{ uri: photo.uri }} resizeMode="contain" style={styles.preview} accessibilityLabel="Captured meter preview" />
            <Text style={styles.hint}>Make sure the meter reading is clear and readable.</Text>
            <View style={styles.actions}>
              <ClayButton style={{ flex: 1 }} onPress={() => { setPhoto(null); setReady(false); }}>
                <RefreshCw size={16} color={colors.foreground} /><BtnLabel>Retake</BtnLabel>
              </ClayButton>
              <ClayButton variant="primary" style={{ flex: 1 }} onPress={() => { onCapture(photo); onClose(); }}>
                <Check size={16} color={colors.primaryForeground} /><BtnLabel color={colors.primaryForeground}>Use photo</BtnLabel>
              </ClayButton>
            </View>
          </View>
        ) : (
          <View style={styles.content}>
            <View style={styles.cameraWrap}>
              <CameraView
                ref={camera}
                style={StyleSheet.absoluteFill}
                facing="back"
                flash={flash}
                mode="picture"
                onCameraReady={() => setReady(true)}
                onMountError={(event) => setError(event.message)}
              />
              <View style={styles.meterFrame} pointerEvents="none" />
              {!ready ? <ActivityIndicator style={styles.cameraLoading} size="large" color="white" /> : null}
            </View>
            <Text style={styles.hint}>Center the meter in the frame. Capture and review without leaving Peyren.</Text>
            {error ? <Text style={[styles.hint, { color: colors.destructive }]}>{error}</Text> : null}
            <Pressable onPress={() => void capture()} disabled={!ready || capturing} accessibilityLabel="Take meter photo" style={[styles.shutter, { opacity: ready && !capturing ? 1 : 0.5 }]}>
              {capturing ? <ActivityIndicator color={colors.primary} /> : <View style={styles.shutterInner} />}
            </Pressable>
          </View>
        )}
      </View>
    </Modal>
  );
}


const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#100D0B" },
  header: { height: 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14 },
  iconButton: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  headerText: { color: "white", fontFamily: "Baloo2_800ExtraBold", fontSize: 19 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 18 },
  content: { flex: 1, paddingHorizontal: 18, paddingBottom: 12, gap: 14 },
  message: { color: "white", fontFamily: "Nunito_700Bold", fontSize: 16, lineHeight: 24, textAlign: "center" },
  smallMessage: { color: "#D6D3D1", fontFamily: "Nunito_500Medium", fontSize: 13, lineHeight: 20, textAlign: "center" },
  preview: { flex: 1, width: "100%", borderRadius: 22, backgroundColor: "#292524" },
  cameraWrap: { flex: 1, overflow: "hidden", borderRadius: 24, backgroundColor: "#292524" },
  meterFrame: { position: "absolute", left: "7%", right: "7%", top: "27%", height: "42%", borderWidth: 3, borderColor: "rgba(255,255,255,0.85)", borderRadius: 22 },
  cameraLoading: { position: "absolute", alignSelf: "center", top: "48%" },
  hint: { color: "#E7E5E4", fontFamily: "Nunito_500Medium", fontSize: 12, textAlign: "center" },
  actions: { flexDirection: "row", gap: 10 },
  shutter: { alignSelf: "center", width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: "white", alignItems: "center", justifyContent: "center" },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: "white" },
});

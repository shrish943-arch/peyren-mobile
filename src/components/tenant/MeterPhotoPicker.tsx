import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { Camera, RefreshCw, Trash2 } from "lucide-react-native";
import { MeterCameraModal } from "@/components/tenant/MeterCameraModal";
import { BtnLabel, ClayButton, ClayCard, ClaySurface } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";
import type { MeterPhoto } from "@/lib/meter-photo";

interface Props {
  photo: MeterPhoto | null;
  onChange: (photo: MeterPhoto | null) => void;
  disabled?: boolean;
  required?: boolean;
}

/** In-app camera capture and preview; no gallery or external picker. */
export function MeterPhotoPicker({ photo, onChange, disabled = false, required = true }: Props) {
  const { colors } = useAppState();
  const [cameraOpen, setCameraOpen] = useState(false);

  return (
    <ClayCard style={{ gap: 14 }}>
      {photo ? (
        <View>
          <Image
            source={{ uri: photo.uri }}
            accessibilityLabel="Captured electricity meter"
            resizeMode="contain"
            style={{ width: "100%", height: 240, borderRadius: 18, backgroundColor: colors.muted }}
          />
          <View style={{ position: "absolute", top: 10, right: 10 }}>
            <Pressable
              accessibilityLabel="Remove meter photo"
              disabled={disabled}
              onPress={() => onChange(null)}
              style={{ width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.card }}
            >
              <Trash2 size={18} color={colors.destructive} />
            </Pressable>
          </View>
        </View>
      ) : (
        <ClaySurface surface="inset" radius={22} style={{ height: 150, alignItems: "center", justifyContent: "center", gap: 8 }}>
          <Camera size={34} color={colors.mutedForeground} />
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.mutedForeground }}>No meter photo captured</Text>
          <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
            Use the in-app camera so the reading is visible
          </Text>
        </ClaySurface>
      )}

      <ClayButton disabled={disabled} onPress={() => setCameraOpen(true)}>
        {photo ? <RefreshCw size={16} color={colors.foreground} /> : <Camera size={16} color={colors.foreground} />}
        <BtnLabel>{photo ? "Retake in app" : "Take photo in app"}</BtnLabel>
      </ClayButton>

      {!photo && required ? (
        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.destructive }}>Meter photo is required</Text>
      ) : null}

      <MeterCameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={onChange}
      />
    </ClayCard>
  );
}

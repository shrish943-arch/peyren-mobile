import { File as ExpoFile } from "expo-file-system";
import { Platform } from "react-native";
import { supabase } from "@/lib/supabase";

const BUCKET = "meter-readings";
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export type MeterPhotoKind = "initial" | "monthly";
export type MeterPhoto = {
  uri: string;
  width: number;
  height: number;
  format: "jpg" | "png";
  base64?: string;
};

function photoFormat(photo: MeterPhoto) {
  return photo.format === "png"
    ? { extension: "png", contentType: "image/png" }
    : { extension: "jpg", contentType: "image/jpeg" };
}

async function readPhoto(photo: MeterPhoto): Promise<ArrayBuffer> {
  if (Platform.OS === "web") {
    let uri = photo.uri;
    if (!uri.startsWith("data:") && !uri.startsWith("blob:") && !uri.startsWith("http") && photo.base64) {
      uri = `data:image/${photo.format};base64,${photo.base64}`;
    }
    const response = await fetch(uri);
    if (!response.ok) throw new Error("Could not read the captured meter photo.");
    return response.arrayBuffer();
  }
  return new ExpoFile(photo.uri).arrayBuffer();
}

/** Upload an in-app camera capture using the web app's private storage contract. */
export async function uploadMeterPhoto(photo: MeterPhoto, flatId: string, kind: MeterPhotoKind) {
  const body = await readPhoto(photo);
  if (body.byteLength === 0) throw new Error("The captured meter photo is empty. Take another photo.");
  if (body.byteLength > MAX_PHOTO_BYTES) throw new Error("The meter photo is too large. Take another photo at lower quality.");

  const { extension, contentType } = photoFormat(photo);
  const prefix = kind === "initial" ? `initial-${Date.now()}` : String(Date.now());
  const path = `readings/${flatId}/${prefix}.${extension}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, {
    contentType,
    upsert: false,
  });
  if (error) throw new Error(`Meter photo upload failed: ${error.message}`);
  return path;
}

/** Best-effort storage rollback when saving the meter row or bill fails. */
export async function discardMeterPhoto(path: string) {
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error && __DEV__) console.warn("[meter-photo] rollback", error.message);
}

/** Create a short-lived signed URL for a private meter photo (never expose public URLs). */
export async function createMeterPhotoSignedUrl(path: string) {
  if (!path.trim()) throw new Error("No meter photo path provided.");
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) throw new Error(`Could not load the meter photo: ${error.message}`);
  if (!data?.signedUrl) throw new Error("Could not load the meter photo. Please try again.");
  return data.signedUrl;
}

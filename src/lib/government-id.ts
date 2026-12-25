import * as DocumentPicker from "expo-document-picker";
import type { DocumentPickerAsset } from "expo-document-picker";
import { File as ExpoFile } from "expo-file-system";
import { Platform } from "react-native";
import { supabase } from "@/lib/supabase";

export const MAX_GOVERNMENT_ID_BYTES = 5 * 1024 * 1024;
const GOVERNMENT_ID_BUCKET = "govt-ids";
const LEGACY_PLACEHOLDER_PATH = "govt-id.jpg";

const EXTENSION_BY_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
};

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  pdf: "application/pdf",
  png: "image/png",
};

function documentFormat(asset: DocumentPickerAsset) {
  const mime = asset.mimeType?.toLowerCase().split(";")[0] ?? "";
  const nameExtension = asset.name.toLowerCase().split(".").pop() ?? "";
  const extension = EXTENSION_BY_MIME[mime] ?? (MIME_BY_EXTENSION[nameExtension] ? nameExtension : null);

  if (!extension) {
    throw new Error("Choose a JPG, PNG, or PDF government ID.");
  }

  return { extension, contentType: MIME_BY_EXTENSION[extension] };
}

function validateSize(size: number | undefined) {
  if (typeof size === "number" && size > MAX_GOVERNMENT_ID_BYTES) {
    throw new Error("The ID file is too large. Choose a file up to 5 MB.");
  }
  if (size === 0) {
    throw new Error("The selected ID file is empty. Choose another file.");
  }
}

/** Open the system document picker. Photo library images exported to Files are supported. */
export async function pickGovernmentId(): Promise<DocumentPickerAsset | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["image/jpeg", "image/png", "application/pdf"],
    multiple: false,
    copyToCacheDirectory: true,
    base64: false,
  });
  if (result.canceled) return null;

  const asset = result.assets[0];
  if (!asset) return null;
  documentFormat(asset);
  validateSize(asset.size);
  return asset;
}

async function readAsArrayBuffer(asset: DocumentPickerAsset): Promise<ArrayBuffer> {
  if (Platform.OS === "web") {
    if (asset.file) return asset.file.arrayBuffer();
    const response = await fetch(asset.uri);
    if (!response.ok) throw new Error("Could not read the selected ID file.");
    return response.arrayBuffer();
  }

  return new ExpoFile(asset.uri).arrayBuffer();
}

/** Upload to the same private bucket/path convention as the Peyren web app. */
export async function uploadGovernmentId(asset: DocumentPickerAsset, tenantAuthId: string) {
  const { extension, contentType } = documentFormat(asset);
  validateSize(asset.size);
  const body = await readAsArrayBuffer(asset);
  validateSize(body.byteLength);

  const path = `${tenantAuthId}/${Date.now()}.${extension}`;
  const { error } = await supabase.storage.from(GOVERNMENT_ID_BUCKET).upload(path, body, {
    contentType,
    upsert: false,
  });
  if (error) throw new Error(`ID upload failed: ${error.message}`);
  return path;
}

/** Owners read private IDs through a short-lived signed URL, never a public URL. */
export async function createGovernmentIdSignedUrl(path: string) {
  if (!path.trim()) throw new Error("No government ID was attached to this request.");
  if (path === LEGACY_PLACEHOLDER_PATH) {
    throw new Error(
      "This older request contains only a placeholder, not an uploaded ID. Reject it and ask the tenant to submit again with their ID.",
    );
  }

  const { data, error } = await supabase.storage.from(GOVERNMENT_ID_BUCKET).createSignedUrl(path, 3600);
  if (error) throw new Error(`Could not load the tenant's ID: ${error.message}`);
  if (!data?.signedUrl) throw new Error("Could not load the tenant's ID. Please try again.");
  return data.signedUrl;
}

/** Best-effort rollback when the join-request insert fails after a successful upload. */
export async function discardGovernmentId(path: string) {
  const { error } = await supabase.storage.from(GOVERNMENT_ID_BUCKET).remove([path]);
  if (error) console.warn("[government-id] rollback", error.message);
}

export function isPdfGovernmentId(path: string) {
  return path.toLowerCase().split("?")[0].endsWith(".pdf");
}

export function formatGovernmentIdSize(size: number | undefined) {
  if (typeof size !== "number" || !Number.isFinite(size)) return "";
  return size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;
}

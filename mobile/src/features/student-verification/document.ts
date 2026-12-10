import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { inspectEvidence, MAX_EVIDENCE_BYTES, type InspectResult } from "./evidence";
import { decodeBase64 } from "../../lib/image";

/**
 * Choosing an evidence document on the device.
 *
 * Two routes, because a student has their attestation in one of two places: a PDF in Files (or
 * iCloud, or a mail attachment saved there), or a photo of a printed letter in Photos. Both end
 * at the same place -- real bytes in memory, inspected before anything leaves the phone.
 *
 * Nothing is cached. The picker hands back a URI inside the app's own temporary directory, the
 * bytes are read once, and `uploadEvidence` sends them straight to the private bucket. An
 * evidence document must never end up in a persistent cache on the device, which is also why
 * this does not keep a copy, a thumbnail or a last-used path.
 */

export type PickedDocument =
  | { ok: true; bytes: Uint8Array; mime: string; name: string; inspected: Extract<InspectResult, { ok: true }> }
  | { ok: false; message: string };

/** Null means the member backed out of the picker, which is not an error to report. */
export type PickOutcome = PickedDocument | null;

/**
 * The file's real bytes.
 *
 * `new File(uri).arrayBuffer()` is the SDK 58 API. The older
 * `FileSystem.readAsStringAsync(uri, { encoding: Base64 })` still type-checks but throws at
 * runtime now -- it only exists as a deprecation stub -- so do not reach for it here.
 */
async function readBytes(uri: string): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await new File(uri).arrayBuffer());
  } catch {
    return null;
  }
}

function finish(bytes: Uint8Array, declaredMime: string | undefined, name: string): PickedDocument {
  if (bytes.length > MAX_EVIDENCE_BYTES) {
    return { ok: false, message: "The file is larger than 5 MB." };
  }
  const inspected = inspectEvidence(bytes, declaredMime);
  if (!inspected.ok) return { ok: false, message: inspected.reason };
  return { ok: true, bytes, mime: inspected.mime, name, inspected };
}

/** A PDF or image from Files. The one route that can reach a PDF. */
export async function pickDocumentFile(): Promise<PickOutcome> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/pdf", "image/jpeg", "image/png"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;
  if (typeof asset.size === "number" && asset.size > MAX_EVIDENCE_BYTES) {
    return { ok: false, message: "The file is larger than 5 MB." };
  }
  const bytes = await readBytes(asset.uri);
  if (!bytes) return { ok: false, message: "That file could not be read. Try choosing it again." };
  return finish(bytes, asset.mimeType ?? undefined, asset.name ?? "document");
}

/**
 * A photo of a printed attestation. The permission is requested here, at the moment the member
 * taps "Choose a photo", rather than at launch -- a prompt with no context is a prompt people
 * decline.
 */
export async function pickDocumentPhoto(): Promise<PickOutcome> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return {
      ok: false,
      message: "Medyra needs access to your photos to attach one. You can allow it in Settings.",
    };
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: false,
    exif: false,
    quality: 1,
    base64: true,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;
  const bytes = asset.base64 ? decodeBase64(asset.base64) : await readBytes(asset.uri);
  if (!bytes) return { ok: false, message: "That photo could not be read. Try choosing it again." };
  return finish(bytes, asset.mimeType ?? undefined, asset.fileName ?? "photo");
}

/** For the screen: "attestation.pdf · 412 KB". */
export const describeSize = (bytes: number): string =>
  bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

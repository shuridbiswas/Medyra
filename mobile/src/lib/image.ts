import * as ImagePicker from "expo-image-picker";

/**
 * Choosing an image and checking it before it is uploaded.
 *
 * The checks mirror `src/features/onboarding/avatar.ts` on the web: the real first bytes decide
 * the type, never the file name or the MIME type the picker reports, both of which a crafted file
 * can lie about. The `avatars` and `covers` buckets also enforce their own size and MIME limits
 * in Supabase, so this is the first of three gates, not the only one.
 */
export type ImageCheck =
  | { ok: true; bytes: Uint8Array; extension: "jpg" | "png" | "webp"; contentType: string }
  | { ok: false; message: string };

/** The real image type from the first bytes. Identical to the web's `sniffImage`. */
export function sniffImage(bytes: Uint8Array) {
  const startsWith = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (startsWith(0xff, 0xd8, 0xff)) return { extension: "jpg", contentType: "image/jpeg" } as const;
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return { extension: "png", contentType: "image/png" } as const;
  }
  if (
    startsWith(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { extension: "webp", contentType: "image/webp" } as const;
  }
  return null;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * Base64 to bytes, written out rather than pulled from a dependency: `atob` is not guaranteed on
 * Hermes, and a 20-line decoder that can be unit-tested is a smaller risk than another package
 * in the bundle. Throws on a character outside the alphabet, which means the picker gave us
 * something that is not base64 at all.
 */
export function decodeBase64(input: string): Uint8Array {
  // Padding and any whitespace an encoder wrapped the string in carry no bits.
  const clean = input.replace(/[\s=]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let index = 0;
  for (const char of clean) {
    const digit = B64.indexOf(char);
    if (digit === -1) throw new Error("not base64");
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[index] = (value >> bits) & 0xff;
      index += 1;
    }
  }
  return out.subarray(0, index);
}

export function checkImageBytes(bytes: Uint8Array, maxBytes: number): ImageCheck {
  if (bytes.length === 0) return { ok: false, message: "That file is empty." };
  if (bytes.length > maxBytes) {
    return {
      ok: false,
      message: `Choose an image under ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }
  const detected = sniffImage(bytes);
  if (!detected) return { ok: false, message: "Use a JPEG, PNG or WebP image." };
  return { ok: true, bytes, ...detected };
}

/**
 * Opens the photo library and returns the chosen image's bytes.
 *
 * Permission is requested at the moment it is needed, with the reason already on screen, rather
 * than at launch: iOS shows the prompt once, and a member who refuses it before understanding
 * why has to go to Settings to undo that.
 *
 * `base64: true` is what makes this work without `expo-file-system`: Supabase's storage client
 * needs the bytes, and a `file://` URI is not something it can read.
 */
export async function pickImage(options: {
  aspect?: [number, number];
  maxBytes: number;
}): Promise<ImageCheck | { ok: false; message: string; cancelled: true } | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return {
      ok: false,
      message:
        "Medyra needs access to your photos to set a picture. You can allow it in iOS Settings.",
    };
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: options.aspect,
    quality: 0.85,
    base64: true,
    exif: false,
  });
  if (result.canceled) return null;

  const asset = result.assets[0];
  if (!asset?.base64) return { ok: false, message: "That image could not be read. Try another." };
  try {
    return checkImageBytes(decodeBase64(asset.base64), options.maxBytes);
  } catch {
    return { ok: false, message: "That image could not be read. Try another." };
  }
}

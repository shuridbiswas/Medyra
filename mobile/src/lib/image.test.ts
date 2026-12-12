import { checkImageBytes, decodeBase64, sniffImage } from "./image";

/** The first bytes of a real file of each type, which is all `sniffImage` looks at. */
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

describe("sniffImage", () => {
  it("reads the type from the bytes, not from a name or a claimed MIME type", () => {
    expect(sniffImage(JPEG)).toEqual({ contentType: "image/jpeg", extension: "jpg" });
    expect(sniffImage(PNG)).toEqual({ contentType: "image/png", extension: "png" });
    expect(sniffImage(WEBP)).toEqual({ contentType: "image/webp", extension: "webp" });
  });

  it("refuses a file that is not one of the three types, whatever it is called", () => {
    // A PDF. A member who renames `payload.pdf` to `photo.jpg` gets nowhere.
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    expect(sniffImage(pdf)).toBeNull();
    // A GIF -- a real image, but not in the buckets' allow-list.
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00]);
    expect(sniffImage(gif)).toBeNull();
    expect(sniffImage(new Uint8Array([]))).toBeNull();
  });

  it("does not mistake a RIFF container that is not WebP for one", () => {
    // RIFF....WAVE -- an audio file. The WEBP tag at offset 8 is what matters.
    const wav = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20,
    ]);
    expect(sniffImage(wav)).toBeNull();
  });
});

describe("checkImageBytes", () => {
  const max = 2 * 1024 * 1024;

  it("accepts a real image under the limit", () => {
    const result = checkImageBytes(JPEG, max);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.contentType).toBe("image/jpeg");
  });

  it("refuses one over the limit before anything is uploaded", () => {
    const big = new Uint8Array(max + 1);
    big.set(JPEG, 0);
    const result = checkImageBytes(big, max);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/2 MB/);
  });

  it("refuses a non-image before anything is uploaded", () => {
    const result = checkImageBytes(new Uint8Array([1, 2, 3, 4]), max);
    expect(result.ok).toBe(false);
  });
});

describe("decodeBase64", () => {
  // Hermes has no `atob`, so this is hand-written and therefore worth pinning.
  it("round-trips the bytes Node encodes", () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 255, 65, 66, 67]);
    const encoded = Buffer.from(bytes).toString("base64");
    expect(Array.from(decodeBase64(encoded))).toEqual(Array.from(bytes));
  });

  it("handles every padding length", () => {
    for (const text of ["a", "ab", "abc", "abcd", "abcde", ""]) {
      const encoded = Buffer.from(text, "utf8").toString("base64");
      expect(Buffer.from(decodeBase64(encoded)).toString("utf8")).toBe(text);
    }
  });

  it("ignores whitespace and newlines, which some encoders insert", () => {
    const encoded = Buffer.from("hello world", "utf8").toString("base64");
    const wrapped = `${encoded.slice(0, 4)}\n ${encoded.slice(4)}`;
    expect(Buffer.from(decodeBase64(wrapped)).toString("utf8")).toBe("hello world");
  });

  it("decodes a JPEG header, the case this exists for", () => {
    const encoded = Buffer.from(JPEG).toString("base64");
    expect(sniffImage(decodeBase64(encoded))?.contentType).toBe("image/jpeg");
  });
});

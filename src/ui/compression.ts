export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlToBytes(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function lzwCompressBytes(inputBytes: Uint8Array): Uint8Array {
  const dict = new Map<string, number>();
  for (let i = 0; i < 256; i++) dict.set(String.fromCharCode(i), i);
  let nextCode = 256;
  let phrase = "";
  const codes: number[] = [];

  for (let i = 0; i < inputBytes.length; i++) {
    const ch = String.fromCharCode(inputBytes[i]);
    const combined = phrase + ch;
    if (dict.has(combined)) {
      phrase = combined;
    } else {
      codes.push(dict.get(phrase)!);
      if (nextCode < 65536) dict.set(combined, nextCode++);
      phrase = ch;
    }
  }
  if (phrase.length > 0) codes.push(dict.get(phrase)!);

  const out = new Uint8Array(codes.length * 2);
  for (let i = 0; i < codes.length; i++) {
    out[i * 2] = (codes[i] >> 8) & 0xff;
    out[i * 2 + 1] = codes[i] & 0xff;
  }
  return out;
}

export function lzwDecompressBytes(compressedBytes: Uint8Array): Uint8Array {
  const codes: number[] = [];
  for (let i = 0; i + 1 < compressedBytes.length; i += 2) {
    codes.push((compressedBytes[i] << 8) | compressedBytes[i + 1]);
  }
  if (codes.length === 0) return new Uint8Array(0);

  const dict: string[] = [];
  for (let i = 0; i < 256; i++) dict.push(String.fromCharCode(i));

  let prev = dict[codes[0]];
  const parts: string[] = [prev];

  for (let i = 1; i < codes.length; i++) {
    const code = codes[i];
    let entry: string;
    if (code < dict.length) entry = dict[code];
    else if (code === dict.length) entry = prev + prev[0];
    else throw new Error("Corrupted compressed share link.");
    parts.push(entry);
    if (dict.length < 65536) dict.push(prev + entry[0]);
    prev = entry;
  }

  const joined = parts.join("");
  const out = new Uint8Array(joined.length);
  for (let i = 0; i < joined.length; i++) out[i] = joined.charCodeAt(i);
  return out;
}

export function encodeCodeForUrl(code: string): string {
  return bytesToBase64Url(new TextEncoder().encode(code));
}

export function decodeCodeFromUrl(encoded: string): string {
  return new TextDecoder().decode(base64UrlToBytes(encoded));
}

export function encodeCompressedForUrl(code: string): string {
  const utf8 = new TextEncoder().encode(code);
  return bytesToBase64Url(lzwCompressBytes(utf8));
}

export function decodeCompressedFromUrl(encoded: string): string {
  const raw = lzwDecompressBytes(base64UrlToBytes(encoded));
  return new TextDecoder().decode(raw);
}

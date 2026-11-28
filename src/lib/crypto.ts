import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type EncryptedKey = { cipher: string; iv: string; tag: string; last4: string };

function keyFrom(secretB64: string | undefined): Buffer {
  if (!secretB64) throw new Error("Missing environment variable TORN_KEY_SECRET. See .env.example and HANDOVER.md → Setup.");
  const key = Buffer.from(secretB64, "base64");
  if (key.length !== 32) throw new Error("TORN_KEY_SECRET must be 32 bytes, base64-encoded.");
  return key;
}

/** AES-256-GCM. Only the last 4 characters stay readable (for display). */
export function encryptKey(plain: string, secretB64: string | undefined = process.env.TORN_KEY_SECRET): EncryptedKey {
  const key = keyFrom(secretB64);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const cipher = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return { cipher: cipher.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), last4: plain.slice(-4) };
}

export function decryptKey(enc: Pick<EncryptedKey, "cipher" | "iv" | "tag">, secretB64: string | undefined = process.env.TORN_KEY_SECRET): string {
  const key = keyFrom(secretB64);
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(enc.iv, "base64"));
  d.setAuthTag(Buffer.from(enc.tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(enc.cipher, "base64")), d.final()]).toString("utf8");
}

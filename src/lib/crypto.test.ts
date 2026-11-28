import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptKey, encryptKey } from "./crypto";

const secret = randomBytes(32).toString("base64");

describe("Torn key encryption", () => {
  it("round-trips a key and keeps only the last 4 characters in clear", () => {
    const enc = encryptKey("AbCdEfGhIjKl3f9a", secret);
    expect(enc.last4).toBe("3f9a");
    expect(enc.cipher).not.toContain("AbCdEfGh");
    expect(decryptKey(enc, secret)).toBe("AbCdEfGhIjKl3f9a");
  });

  it("rejects a tampered cipher", () => {
    const enc = encryptKey("AbCdEfGhIjKl3f9a", secret);
    const bytes = Buffer.from(enc.cipher, "base64");
    bytes[0] ^= 0xff;
    expect(() => decryptKey({ ...enc, cipher: bytes.toString("base64") }, secret)).toThrow();
  });

  it("rejects a secret that isn't 32 bytes", () => {
    expect(() => encryptKey("x", Buffer.from("short").toString("base64"))).toThrow(/32 bytes/);
  });
});

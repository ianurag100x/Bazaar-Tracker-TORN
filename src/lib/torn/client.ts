// Minimal Torn API v2 client. Docs: https://www.torn.com/swagger/openapi.json
// Auth header: "Authorization: ApiKey <key>". Limit: 100 requests/minute per user.

export const TORN_BASE = "https://api.torn.com/v2";

export type TornErrorKind = "bad-key" | "access" | "paused" | "rate" | "retry" | "other";
export type TornError = { code: number; kind: TornErrorKind; message: string };

const MESSAGES: Record<TornErrorKind, string> = {
  "bad-key": "Torn says this API key is wrong. Paste it again from Torn → Settings → API Keys.",
  access: "This key isn't Full access. Torn only shares your trade logs with a Full access key.",
  paused: "This key is paused or disabled in Torn. Re-enable it there, or add a new one.",
  rate: "Torn asked us to slow down. The next sync will pick up where this one stopped.",
  retry: "The Torn API is having trouble right now. The next sync will try again.",
  other: "The Torn API returned an error.",
};

function kindOf(code: number): TornErrorKind {
  if (code === 1 || code === 2) return "bad-key";
  if (code === 16) return "access";
  if (code === 13 || code === 18 || code === 10) return "paused";
  if (code === 5 || code === 8) return "rate";
  if (code === 9 || code === 17 || code === 24) return "retry";
  return "other";
}

/** Torn returns errors as {error:{code,error}} (and sometimes {code,error}). Null means success. */
export function mapTornError(json: unknown): TornError | null {
  if (!json || typeof json !== "object") return null;
  const obj = json as Record<string, unknown>;
  const inner = (obj.error && typeof obj.error === "object" ? obj.error : obj) as Record<string, unknown>;
  const code = typeof inner.code === "number" ? inner.code : null;
  if (code === null || (obj.error === undefined && typeof inner.error !== "string")) return null;
  const kind = kindOf(code);
  const detail = typeof inner.error === "string" ? inner.error : "";
  return { code, kind, message: kind === "other" ? `${MESSAGES.other} (${code}${detail ? `: ${detail}` : ""})` : MESSAGES[kind] };
}

export class TornApiError extends Error {
  constructor(public readonly info: TornError) {
    super(info.message);
    this.name = "TornApiError";
  }
}

/** GET a Torn v2 path. Throws TornApiError for API errors, Error for network/HTTP problems. */
export async function tornFetch<T>(path: string, key: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const qs = new URLSearchParams({ comment: "BazaarFlip" });
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
  const res = await fetch(`${TORN_BASE}${path}?${qs}`, {
    headers: { Authorization: `ApiKey ${key}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as unknown;
  const err = mapTornError(json);
  if (err) throw new TornApiError(err);
  if (!res.ok || json === null) throw new Error(`Torn API HTTP ${res.status}`);
  return json as T;
}

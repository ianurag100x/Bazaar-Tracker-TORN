"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { btn, Field, inputClass, TypeTag, cx } from "@/components/ui";
import type { ActionState } from "@/lib/validation";
import { importLegacy, importPaste, previewPaste, saveTornKey, type PastePreview } from "./actions";

const idle: ActionState = { ok: false, message: "" };
const idlePreview: PastePreview = { ok: false, message: "", rows: [], importable: 0 };

function Msg({ s }: { s: ActionState }) {
  return s.message ? <p role="status" className={`text-[13px] ${s.ok ? "text-ok-ink" : "text-loss"}`}>{s.message}</p> : null;
}

export function KeyForm({ replacing }: { replacing: boolean }) {
  const [state, action, pending] = useActionState(saveTornKey, idle);
  return (
    <form action={action} className="flex flex-col gap-2.5">
      <Field label={replacing ? "New API key" : "Torn API key (Full access)"} hint="Torn → Settings → API Keys → create a key with Full access. It's stored encrypted.">
        <input name="key" required autoComplete="off" spellCheck={false} placeholder="16 letters and numbers" className={`${inputClass} num tracking-wider`} />
      </Field>
      <button type="submit" disabled={pending} className={cx(btn("primary"), "self-start")}>
        {pending ? "Checking with Torn…" : replacing ? "Replace key" : "Connect and sync"}
      </button>
      <Msg s={state} />
    </form>
  );
}

const STATUS_STYLE = {
  new: "bg-ok-tint text-ok-ink",
  stored: "bg-card text-muted",
  bad: "bg-loss-tint text-loss",
} as const;
const STATUS_LABEL = { new: "New", stored: "Already stored", bad: "Fix it" } as const;

export function PasteImport() {
  const [text, setText] = useState("");
  const [preview, previewAction, previewing] = useActionState(previewPaste, idlePreview);
  const [result, importAction, importing] = useActionState(importPaste, idle);
  const counts = { new: 0, stored: 0, bad: 0 };
  for (const r of preview.rows) counts[r.status] += 1;
  return (
    <div className="flex flex-wrap items-start gap-3.5">
      <form action={previewAction} className="flex min-w-0 flex-[1_1_440px] flex-col gap-3">
        <label htmlFor="paste-log" className="text-[12.5px] text-muted">
          Torn log lines, one per line. Times are read as Torn City Time.
        </label>
        <textarea
          id="paste-log"
          name="text"
          rows={10}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"12:58:02 - 28/11/26 You bought 40x Bottle of Beer on Hollis's bazaar at $861 each for a total of $34,440"}
          className="num w-full resize-y rounded-2xl border border-line-strong bg-inset p-3.5 text-[12.5px] leading-[1.75] text-text placeholder:text-faint"
        />
        <button type="submit" disabled={previewing || !text.trim()} className={cx(btn("outline"), "self-start")}>
          {previewing ? "Checking…" : "Check log"}
        </button>
        {!preview.ok && <Msg s={preview} />}
      </form>

      <div className="flex min-w-0 flex-[1.3_1_480px] flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[18px] font-medium">Preview{preview.rows.length ? ` · ${preview.rows.length} lines` : ""}</h3>
          {preview.rows.length > 0 && (
            <span className="flex gap-1.5 text-[12.5px] font-semibold">
              <span className="rounded-full bg-ok-tint px-2.5 py-[3px] text-ok-ink">{counts.new} new</span>
              <span className="rounded-full bg-inset px-2.5 py-[3px] text-muted">{counts.stored} already stored</span>
              <span className="rounded-full bg-loss-tint px-2.5 py-[3px] text-loss">{counts.bad} need fixing</span>
            </span>
          )}
        </div>
        {preview.rows.length === 0 ? (
          <p className="rounded-2xl bg-inset px-4 py-8 text-center text-[13px] text-muted">Paste log lines and press “Check log” to see what will be imported.</p>
        ) : (
          <div className="flex max-h-[420px] flex-col gap-2 overflow-y-auto">
            {preview.rows.map((r) => (
              <div key={r.line} className={cx("flex flex-wrap items-center gap-3 rounded-2xl bg-inset px-3.5 py-3", r.status === "stored" && "opacity-75", r.status === "bad" && "border border-loss/40")}>
                {r.type ? <TypeTag type={r.type} /> : <span className="inline-block w-11 rounded-md bg-card py-[3px] text-center text-[11px] font-bold text-muted">?</span>}
                <div className="flex min-w-[200px] flex-1 flex-col gap-0.5">
                  <span className="truncate font-semibold">{r.status === "bad" ? r.raw : r.text.split(" · ")[0]}</span>
                  <span className="num text-[12px] text-muted">{r.status === "bad" ? r.text : r.text.split(" · ").slice(1).join(" · ")}</span>
                </div>
                <span className={cx("rounded-full px-2.5 py-[3px] text-[12px] font-semibold", STATUS_STYLE[r.status])}>{STATUS_LABEL[r.status]}</span>
              </div>
            ))}
          </div>
        )}
        <form action={importAction} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="text" value={text} />
          <button type="submit" disabled={importing || preview.importable === 0} className={btn("accent")}>
            {importing ? "Importing…" : `Import ${preview.importable} new trade${preview.importable === 1 ? "" : "s"}`}
          </button>
          <span className="text-[12.5px] text-muted">Lines already stored are skipped automatically.</span>
        </form>
        <Msg s={result} />
      </div>
    </div>
  );
}

let ZONES_CACHE: string[] | null = null;
const EMPTY: string[] = [];
const subscribeNoop = () => () => {};
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const allZones = (): string[] => {
  const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  return intl.supportedValuesOf ? intl.supportedValuesOf("timeZone") : [];
};

export function LegacyImport() {
  const [state, action, pending] = useActionState(importLegacy, idle);
  const zone = useSyncExternalStore(subscribeNoop, deviceZone, () => "");
  const zones = useSyncExternalStore(subscribeNoop, () => ZONES_CACHE ?? (ZONES_CACHE = ["UTC", ...allZones()]), () => EMPTY);
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Backup file (.json)">
          <input name="file" type="file" accept="application/json,.json" required className="text-[13px] file:mr-3 file:rounded-full file:border-0 file:bg-inset file:px-3.5 file:py-2 file:text-text" />
        </Field>
        <Field label="Old tracker's time zone" hint="The old app read Torn times in your computer's time zone. Pick the zone it ran in (usually this device's); choose UTC to keep times as they are.">
          <input key={zone} name="timeZone" list="tz-list" defaultValue={zone} required className={`${inputClass} w-60`} />
        </Field>
        <datalist id="tz-list">
          {zones.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
      </div>
      <button type="submit" disabled={pending} className={cx(btn("primary"), "self-start")}>
        {pending ? "Importing…" : "Import old tracker backup"}
      </button>
      <Msg s={state} />
    </form>
  );
}

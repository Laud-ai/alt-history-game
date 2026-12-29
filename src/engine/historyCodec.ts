import type { WorldSnapshot } from "./engine";
import type { WorldState } from "./state";

/**
 * Timeline history in exported saves. Each snapshot after the first is stored as a
 * delta against the previous one, which keeps long campaigns small. In memory the
 * engine always keeps full snapshots, so replay and branching are unchanged.
 *
 * Delta nodes:
 * - [0, value]: replace the previous value with value
 * - { "~": [keys], key: node }: change an object; "~" lists removed keys
 * - { "#n": length, index: node }: change an array, which then has length n
 */
type Delta = unknown;

const isObj = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

function diff(prev: unknown, next: unknown): Delta | undefined {
  if (same(prev, next)) return undefined;
  if (isObj(prev) && isObj(next)) {
    const out: Record<string, unknown> = {};
    const removed = Object.keys(prev).filter((k) => !(k in next));
    for (const k of Object.keys(next)) {
      if (!(k in prev)) out[k] = [0, next[k]];
      else {
        const d = diff(prev[k], next[k]);
        if (d !== undefined) out[k] = d;
      }
    }
    if (removed.length) out["~"] = removed;
    return out;
  }
  if (Array.isArray(prev) && Array.isArray(next)) {
    const out: Record<string, unknown> = { ["#n"]: next.length };
    for (let i = 0; i < next.length; i++) {
      if (i >= prev.length) out[i] = [0, next[i]];
      else {
        const d = diff(prev[i], next[i]);
        if (d !== undefined) out[i] = d;
      }
    }
    return out;
  }
  return [0, next];
}

function apply(prev: unknown, delta: Delta): unknown {
  if (Array.isArray(delta) && delta.length === 2 && delta[0] === 0) return structuredClone(delta[1]);
  if (isObj(delta) && "#n" in delta) {
    const length = Number(delta["#n"]);
    const out = Array.isArray(prev) ? prev.slice(0, length) : [];
    out.length = length;
    for (const [k, d] of Object.entries(delta)) {
      if (k === "#n") continue;
      out[Number(k)] = apply(out[Number(k)], d);
    }
    return out;
  }
  if (isObj(delta)) {
    const out: Record<string, unknown> = isObj(prev) ? { ...prev } : {};
    const removed = delta["~"];
    if (Array.isArray(removed)) for (const k of removed) delete out[String(k)];
    for (const [k, d] of Object.entries(delta)) {
      if (k === "~") continue;
      out[k] = apply(out[k], d);
    }
    return out;
  }
  return structuredClone(delta);
}

export interface EncodedSnapshot extends Omit<WorldSnapshot, "state"> {
  state?: WorldState;
  /** Present instead of state for delta-encoded snapshots. */
  delta?: Delta;
}

/** Encode full in-memory snapshots for export. */
export function encodeHistory(history: WorldSnapshot[]): EncodedSnapshot[] {
  const out: EncodedSnapshot[] = [];
  let prev: WorldState | null = null;
  for (const snap of history) {
    const { state, ...meta } = snap;
    if (!prev) out.push({ ...meta, state });
    else {
      const delta = diff(prev, state) ?? {};
      if (JSON.stringify(delta).length < JSON.stringify(state).length) out.push({ ...meta, delta });
      else out.push({ ...meta, state });
    }
    prev = state;
  }
  return out;
}

/** Decode exported history, accepting both full snapshots and delta-encoded ones. */
export function decodeHistory(history: EncodedSnapshot[] | undefined): WorldSnapshot[] {
  const out: WorldSnapshot[] = [];
  let prev: WorldState | null = null;
  for (const snap of history ?? []) {
    const { delta, ...rest } = snap;
    let state = rest.state;
    if (!state && delta !== undefined && prev) state = apply(prev, delta) as WorldState;
    if (!state) continue;
    out.push({ ...rest, state });
    prev = state;
  }
  return out;
}

// Decodes the Amino TypedValue JSON that vm/qeval_json returns into plain
// JavaScript values. The shapes were read from real responses of the Noren
// hub on a local gno chain (see __fixtures__): a struct is its fields in
// declaration order, an integer is little-endian bytes in base64 under "N",
// a string is under V.value, a slice is an array value, and a zero value has
// neither N nor V.

export type TypedValue = {
  T?: { "@type": string; value?: string; ID?: string; Elt?: unknown };
  V?: {
    "@type": string;
    value?: string;
    Fields?: TypedValue[];
    Base?: { List?: TypedValue[] | null; Data?: string | null };
    Offset?: string;
    Length?: string;
  } | null;
  N?: string;
};

// Bits of gnolang.PrimitiveType (gnovm/pkg/gnolang/types.go).
const BOOL = 4;
const STRING = 16;
const UNTYPED_STRING = 8;
const INTEGER_KINDS = new Set([32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536]);

function readInt(n: string | undefined, signed: boolean): number {
  if (!n) return 0;
  const bytes = Uint8Array.from(atob(n), (c) => c.charCodeAt(0));
  let v = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(bytes[i]);
  if (signed && bytes.length === 8 && v >= 1n << 63n) v -= 1n << 64n;
  if (v > BigInt(Number.MAX_SAFE_INTEGER) || v < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error("integer out of safe range");
  }
  return Number(v);
}

/** A decoded value: string, number, boolean, null, or an array (struct fields or slice elements). */
export type Decoded = string | number | boolean | null | Decoded[];

export function decode(tv: TypedValue): Decoded {
  const kind = tv.T?.["@type"];
  if (kind === "/gno.PrimitiveType") {
    const bits = Number(tv.T?.value);
    if (bits === STRING || bits === UNTYPED_STRING) return tv.V?.value ?? "";
    if (bits === BOOL) return readInt(tv.N, false) !== 0;
    if (INTEGER_KINDS.has(bits)) return readInt(tv.N, bits <= 1024);
    throw new Error(`unsupported primitive type ${bits}`);
  }
  const v = tv.V;
  if (!v) return kind === "/gno.SliceType" ? [] : null;
  if (v["@type"] === "/gno.StructValue") return (v.Fields ?? []).map(decode);
  if (v["@type"] === "/gno.SliceValue") {
    const list = v.Base?.List ?? [];
    const off = Number(v.Offset ?? "0");
    const len = Number(v.Length ?? list.length);
    return list.slice(off, off + len).map(decode);
  }
  if (v["@type"] === "/gno.StringValue") return v.value ?? "";
  throw new Error(`unsupported value ${v["@type"]}`);
}

/** Turns decoded struct fields into an object, using the Go field order. */
export function struct<K extends string>(fields: Decoded, names: readonly K[]): Record<K, Decoded> {
  const arr = Array.isArray(fields) ? fields : [];
  const out = {} as Record<K, Decoded>;
  names.forEach((n, i) => {
    out[n] = arr[i] ?? null;
  });
  return out;
}

export function results(raw: { results?: TypedValue[] }): Decoded[] {
  return (raw.results ?? []).map(decode);
}

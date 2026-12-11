import "server-only";

// Fetches a page owner's photo for the share card. The URL is chosen by any
// page owner, so this is a server-side request on someone else's behalf: it
// must never reach this machine, the private network or cloud metadata.
//   - https only, default port only, no credentials;
//   - every address is parsed to bytes: IPv4 must be public, IPv6 must be
//     global unicast (2000::/3) outside reserved ranges, and any IPv4 carried
//     inside IPv6 (mapped, compatible, NAT64, 6to4) is checked as IPv4;
//   - an IP written in the URL is checked before connecting (Node does not
//     call lookup for literals); a name is resolved by our lookup, which
//     refuses any non-public answer, and the socket uses that checked answer;
//   - no redirects, 2 MB, 5 s for the whole request, PNG or JPEG by magic
//     bytes, and at most 2048×2048 pixels, read from the image header;
//   - results are cached per URL for 5 minutes.
// Anything else gives null, and the card shows the name's first letter.

import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { isIP } from "node:net";

const DEADLINE_MS = 5_000;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_SIDE = 2048;
const CACHE_MS = 5 * 60_000;
const CACHE_ENTRIES = 500;
/** What the cached photos (data URLs) may hold in all, so a flood of distinct photo links cannot exhaust memory. */
const CACHE_BYTES = 64 * 1024 * 1024;

function v4Public(b: number[]): boolean {
  const [a, c] = b;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && c >= 64 && c <= 127) return false; // carrier-grade NAT
  if (a === 169 && c === 254) return false; // link-local, cloud metadata
  if (a === 172 && c >= 16 && c <= 31) return false;
  if (a === 192 && c === 168) return false;
  if (a === 192 && c === 0) return false; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 198 && (c === 18 || c === 19 || c === 51)) return false;
  if (a === 203 && c === 0) return false;
  return true;
}

function parseV4(s: string): number[] | null {
  const parts = s.split(".");
  if (parts.length !== 4) return null;
  const b = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return b.every((x) => x >= 0 && x <= 255) ? b : null;
}

/** An IPv6 address as 16 bytes, accepting :: and a dotted IPv4 tail; null if malformed. */
export function parseV6(input: string): number[] | null {
  let s = input.toLowerCase().replace(/^\[|\]$/g, "");
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  let tail: number[] = [];
  const lastColon = s.lastIndexOf(":");
  if (s.slice(lastColon + 1).includes(".")) {
    const v4 = parseV4(s.slice(lastColon + 1));
    if (!v4) return null;
    tail = v4;
    s = `${s.slice(0, lastColon + 1)}0:0`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const words = (h: string) => (h === "" ? [] : h.split(":"));
  const head = words(halves[0]);
  const rest = halves.length === 2 ? words(halves[1]) : [];
  const fill = 8 - head.length - rest.length;
  if ((halves.length === 1 && fill !== 0) || fill < 0) return null;
  const all = [...head, ...Array(halves.length === 2 ? fill : 0).fill("0"), ...rest];
  if (all.length !== 8 || !all.every((w) => /^[0-9a-f]{1,4}$/.test(w))) return null;
  const bytes = all.flatMap((w) => {
    const n = parseInt(w, 16);
    return [n >> 8, n & 0xff];
  });
  if (tail.length) bytes.splice(12, 4, ...tail);
  return bytes;
}

function v6Public(b: number[]): boolean {
  const zero = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
  // IPv4 carried inside IPv6 is judged as that IPv4 address.
  if (zero(0, 10) && b[10] === 0xff && b[11] === 0xff) return v4Public(b.slice(12)); // ::ffff:0:0/96 mapped
  if (zero(0, 12)) return false; // ::/96 compatible, ::1, ::
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) return false; // 64:ff9b::/96 NAT64
  if (b[0] === 0x20 && b[1] === 0x02) return v4Public(b.slice(2, 6)); // 2002::/16 6to4
  // Only global unicast, minus reserved and documentation ranges.
  if ((b[0] & 0xe0) !== 0x20) return false; // outside 2000::/3: fc00::/7, fe80::/10, ff00::/8, fec0::/10 ...
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] < 0x02) return false; // 2001::/23 IETF special, incl. Teredo
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return false; // 2001:db8::/32
  if (b[0] === 0x3f && b[1] === 0xff && (b[2] & 0xf0) === 0) return false; // 3fff::/20 documentation
  return true;
}

/** Whether an IP address (v4 or v6, any notation Node or a URL produces) is on the public internet. */
export function isPublicAddress(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, "");
  const kind = isIP(bare);
  if (kind === 4) {
    const v4 = parseV4(bare);
    return !!v4 && v4Public(v4);
  }
  if (kind === 6) {
    const v6 = parseV6(bare);
    return !!v6 && v6Public(v6);
  }
  return false;
}

/** Image type from the first bytes, or null when it is not PNG or JPEG. */
export function imageType(bytes: Uint8Array): "image/png" | "image/jpeg" | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

/** Width and height from a PNG IHDR or a JPEG SOF segment, or null when not found. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const type = imageType(bytes);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (type === "image/png") {
    if (bytes.length < 24 || String.fromCharCode(...bytes.slice(12, 16)) !== "IHDR") return null;
    return { width: dv.getUint32(16), height: dv.getUint32(20) };
  }
  if (type === "image/jpeg") {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const len = dv.getUint16(i + 2);
      // Start of frame: baseline, extended, progressive, lossless (not DHT/JPG/DAC).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: dv.getUint16(i + 5), width: dv.getUint16(i + 7) };
      }
      i += 2 + len;
    }
  }
  return null;
}

/** dns.lookup that refuses any answer containing a non-public address. */
function guardedLookup(hostname: string, options: object, cb: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) {
  dnsLookup(hostname, { all: true }, (err, addresses) => {
    if (err) return cb(err, "", 4);
    const list = addresses as LookupAddress[];
    if (!list.length || !list.every((a) => isPublicAddress(a.address))) {
      return cb(Object.assign(new Error("address not allowed"), { code: "EACCES" }), "", 4);
    }
    if ((options as { all?: boolean }).all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}

function fetchOnce(url: URL): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      req.destroy();
      resolve(v);
    };
    const req = request(
      url,
      { method: "GET", lookup: guardedLookup as never, headers: { "user-agent": "noren-share-card", accept: "image/png,image/jpeg" } },
      (res) => {
        if (res.statusCode !== 200) return finish(null);
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) return finish(null);
          chunks.push(c);
        });
        res.on("end", () => {
          const body = Buffer.concat(chunks);
          const type = imageType(body);
          const dims = imageSize(body);
          if (!type || !dims || dims.width < 1 || dims.height < 1 || dims.width > MAX_SIDE || dims.height > MAX_SIDE) return finish(null);
          finish(`data:${type};base64,${body.toString("base64")}`);
        });
        res.on("error", () => finish(null));
      },
    );
    // One deadline for the whole request, however slowly the server trickles.
    const deadline = setTimeout(() => finish(null), DEADLINE_MS);
    req.on("error", () => finish(null));
    req.end();
  });
}

type Cached = { at: number; value: Promise<string | null>; bytes: number };
const cache = new Map<string, Cached>();
let cachedBytes = 0;

function forget(key: string): void {
  const e = cache.get(key);
  if (!e) return;
  cachedBytes -= e.bytes;
  cache.delete(key);
}

/** Drops expired photos, then the oldest, until the cache fits its limits. */
function makeRoom(now: number): void {
  for (const [k, e] of cache) if (now - e.at >= CACHE_MS) forget(k);
  while (cache.size >= CACHE_ENTRIES || cachedBytes > CACHE_BYTES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    forget(oldest);
  }
}

/** For tests: how much the cache holds. */
export function photoCacheSize(): { entries: number; bytes: number } {
  return { entries: cache.size, bytes: cachedBytes };
}

/** Photo downloads running now, and the most allowed at once. */
let inFlight = 0;
const MAX_FETCHES = 16;

/** The photo as a data URL, or null when it can't be fetched safely. */
export function fetchPhoto(raw: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return Promise.resolve(null);
  }
  if (url.protocol !== "https:" || (url.port && url.port !== "443") || url.username || url.password) return Promise.resolve(null);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) return Promise.resolve(null);

  const key = url.href;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.value;
  forget(key);
  makeRoom(now);
  // Each download can hold a few megabytes until it finishes; only so many run at once.
  if (inFlight >= MAX_FETCHES) return Promise.resolve(null);
  inFlight++;
  const value = fetchOnce(url).finally(() => {
    inFlight--;
  });
  const entry: Cached = { at: now, value, bytes: 0 };
  cache.set(key, entry);
  // Count the photo's size once it arrives, if it is still the cached one.
  void value.then((v) => {
    if (cache.get(key) !== entry || !v) return;
    entry.bytes = v.length;
    cachedBytes += v.length;
    makeRoom(Date.now());
  });
  return value;
}

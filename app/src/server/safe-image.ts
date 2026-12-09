import "server-only";

// Fetches a page owner's photo for the share card. The URL is chosen by any
// page owner, so this is a server-side request on someone else's behalf: it
// must never reach this machine, the private network or cloud metadata.
//   - https only, default port only;
//   - every address the name resolves to must be public, and the connection
//     is pinned to the address that was checked (no DNS rebinding);
//   - no redirects, 5 s, 2 MB, and only PNG or JPEG, checked by magic bytes.
// Anything else gives null, and the card shows the name's first letter.

import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { isIP } from "node:net";

const TIMEOUT_MS = 5_000;
const MAX_BYTES = 2 * 1024 * 1024;

/** Whether an IP address is on the public internet (v4 or v6). */
export function isPublicAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a === 169 && b === 254) return false; // link-local, cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0) return false; // 192.0.0.0/24 and 192.0.2.0/24
    if (a === 198 && (b === 18 || b === 19 || b === 51)) return false;
    if (a === 203 && b === 0) return false;
    return true;
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === "::" || x === "::1") return false;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
    if (mapped) return isPublicAddress(mapped[1]);
    if (/^(fc|fd)/.test(x)) return false; // unique local
    if (/^fe[89ab]/.test(x)) return false; // link-local
    if (/^ff/.test(x)) return false; // multicast
    if (x.startsWith("2001:db8") || x.startsWith("64:ff9b")) return false;
    return true;
  }
  return false;
}

/** Image type from the first bytes, or null when it is not PNG or JPEG. */
export function imageType(bytes: Uint8Array): "image/png" | "image/jpeg" | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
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
    const wantAll = (options as { all?: boolean }).all;
    if (wantAll) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}

/** The photo as a data URL, or null when it can't be fetched safely. */
export async function fetchPhoto(raw: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || (url.port && url.port !== "443") || url.username || url.password) return null;
  if (isIP(url.hostname.replace(/^\[|\]$/g, "")) && !isPublicAddress(url.hostname.replace(/^\[|\]$/g, ""))) return null;

  return new Promise((resolve) => {
    const req = request(
      url,
      { method: "GET", lookup: guardedLookup as never, timeout: TIMEOUT_MS, headers: { "user-agent": "noren-share-card", accept: "image/png,image/jpeg" } },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return resolve(null);
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            req.destroy();
            resolve(null);
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          const body = Buffer.concat(chunks);
          const type = imageType(body);
          resolve(type ? `data:${type};base64,${body.toString("base64")}` : null);
        });
        res.on("error", () => resolve(null));
      },
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(null);
    });
    req.on("error", () => resolve(null));
    req.end();
  });
}

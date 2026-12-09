import { describe, expect, it } from "vitest";

import { fetchPhoto, imageSize, imageType, isPublicAddress, parseV6 } from "./safe-image";

/** The host as Node's URL parser normalises it, which is what the guard sees. */
const hostOf = (u: string) => new URL(u).hostname.replace(/^\[|\]$/g, "");

describe("share-card photo fetch guard", () => {
  it("refuses private, loopback, link-local and metadata IPv4", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
  });

  it("refuses IPv4 hidden inside IPv6, in the forms a URL actually produces", () => {
    for (const u of ["https://[::ffff:127.0.0.1]/", "https://[::ffff:169.254.169.254]/", "https://[::ffff:10.0.0.5]/", "https://[::127.0.0.1]/", "https://[2002:7f00:1::]/", "https://[64:ff9b::a9fe:a9fe]/"]) {
      expect(isPublicAddress(hostOf(u)), `${u} -> ${hostOf(u)}`).toBe(false);
    }
    expect(hostOf("https://[::ffff:127.0.0.1]/")).toBe("::ffff:7f00:1");
  });

  it("allows only global unicast IPv6", () => {
    for (const ip of ["::1", "::", "fd00::1", "fc00::1", "fe80::1", "fec0::1", "ff02::1", "2001:db8::1", "2001::1", "2001:0:4136::1", "3fff::1"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    for (const ip of ["2606:4700::6810:84e5", "2a00:1450:4001:82f::200e", "2002:808:808::1"]) expect(isPublicAddress(ip), ip).toBe(true);
  });

  it("allows public IPv4", () => {
    for (const ip of ["140.82.112.3", "8.8.8.8", "172.32.0.1"]) expect(isPublicAddress(ip), ip).toBe(true);
  });

  it("parses IPv6 notations to the same bytes", () => {
    expect(parseV6("::ffff:7f00:1")).toEqual(parseV6("::ffff:127.0.0.1"));
    expect(parseV6("1:2:3")).toBeNull();
    expect(parseV6("1::2::3")).toBeNull();
  });

  it("recognises PNG and JPEG by their bytes and reads their size", () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(png.buffer).setUint32(16, 30_000);
    new DataView(png.buffer).setUint32(20, 30_000);
    expect(imageType(png)).toBe("image/png");
    expect(imageSize(png)).toEqual({ width: 30_000, height: 30_000 });
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x01, 0x40, 0x00, 0xf0, 3, 0, 0, 0, 0]);
    expect(imageType(jpeg)).toBe("image/jpeg");
    expect(imageSize(jpeg)).toEqual({ width: 240, height: 320 });
    expect(imageType(new TextEncoder().encode("<svg onload=x>"))).toBeNull();
  });

  it("never requests non-https, odd ports, credentials or private hosts", async () => {
    for (const u of ["http://example.com/a.png", "https://example.com:8443/a.png", "https://u:p@example.com/a.png", "https://127.0.0.1/a.png", "https://[::1]/a.png", "https://[::ffff:127.0.0.1]/a.png", "https://169.254.169.254/latest", "file:///etc/passwd", "not a url"]) {
      expect(await fetchPhoto(u), u).toBeNull();
    }
  });

  it("refuses a name that resolves to loopback", async () => {
    expect(await fetchPhoto("https://localhost/a.png")).toBeNull();
  });

  it.skipIf(!process.env.NOREN_ONYX)("fetches a real public photo (network)", async () => {
    const photo = await fetchPhoto("https://avatars.githubusercontent.com/u/1?v=4");
    expect(photo?.startsWith("data:image/")).toBe(true);
  });
});

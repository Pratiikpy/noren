import { describe, expect, it } from "vitest";

import { fetchPhoto, imageType, isPublicAddress } from "./safe-image";

describe("share-card photo fetch guard", () => {
  it("refuses private, loopback, link-local and metadata addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
  });

  it("allows public addresses", () => {
    for (const ip of ["140.82.112.3", "8.8.8.8", "172.32.0.1", "2606:4700::6810:84e5"]) expect(isPublicAddress(ip), ip).toBe(true);
  });

  it("recognises PNG and JPEG by their bytes only", () => {
    expect(imageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(imageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(imageType(new TextEncoder().encode("<svg onload=x>"))).toBeNull();
  });

  it("never requests non-https, odd ports, credentials or private hosts", async () => {
    for (const u of ["http://example.com/a.png", "https://example.com:8443/a.png", "https://u:p@example.com/a.png", "https://127.0.0.1/a.png", "https://[::1]/a.png", "https://169.254.169.254/latest", "file:///etc/passwd", "not a url"]) {
      expect(await fetchPhoto(u), u).toBeNull();
    }
  });

  it("refuses a public-looking name that resolves to loopback", async () => {
    expect(await fetchPhoto("https://localhost/a.png")).toBeNull();
  });

  it.skipIf(!process.env.NOREN_ONYX)("fetches a real public photo (network)", async () => {
    const photo = await fetchPhoto("https://avatars.githubusercontent.com/u/1?v=4");
    expect(photo?.startsWith("data:image/")).toBe(true);
  });
});

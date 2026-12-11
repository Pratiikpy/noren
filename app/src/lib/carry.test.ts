import { describe, expect, it } from "vitest";

import { carriedBytes, carriedSupporters, carryFrom, carryMessages, carryStorageBytes, goalStillHolds } from "./carry";
import { STORAGE } from "./costs";
import type { Goal, HubPage } from "./views";

const OWNER = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";
const V2 = "gno.land/r/nym-noren001/hub/v2";
const HASH = "ab".repeat(32);

const goal = (over: Partial<Goal>): Goal => ({
  id: 1, title: "Desk", targetUgnot: 3_000_000, raisedUgnot: 0, refundedUgnot: 0, backers: 0,
  largestUgnot: 0, deadline: 100, status: "open", ...over,
});

const page = (over: Partial<HubPage>): HubPage => ({
  owner: OWNER, unit: "ramen", priceUgnot: 2_000_000, thanks: "Thanks\\!", listed: true, openedAt: 1, supporters: 4,
  tippedUgnot: 0, withdrawnUgnot: 0, reactions: [0, 0, 0, 0], recent: [], goal: null, goals: 0,
  wishes: [], paidLinks: [], emaCount: 0, height: 10, emaSupportersOnly: false, settling: [], ...over,
});

describe("carrying a page to the current hub", () => {
  it("brings the wishlist and paid links back to raw text, keeping each link's id and hash", () => {
    const c = carryFrom(V2, page({
      wishes: [
        { name: "New \\*brushes\\*", icon: "brush", costUgnot: 5_000_000, coveredUgnot: 1_000_000 },
        { name: "Paper", icon: "book", costUgnot: 1_000_000, coveredUgnot: 0 },
      ],
      paidLinks: [{ id: "brush-pack", label: "Brush pack \\(v2\\)", priceUgnot: 500_000, secretHash: HASH, unlocks: 3 }],
    }));
    expect(c.wishes).toBe("New *brushes*\tbrush\t5000000\nPaper\tbook\t1000000");
    expect(c.paidLinks).toEqual([{ id: "brush-pack", label: "Brush pack (v2)", priceUgnot: 500_000, secretHash: HASH }]);
    expect(c.supporters).toBe(4);

    const msgs = carryMessages(OWNER, c);
    expect(msgs.map((m) => (m.type === "/vm.m_call" ? m.value.func : m.type))).toEqual(["SetWishes", "SetPaidLink"]);
    expect(msgs[1].type === "/vm.m_call" && msgs[1].value.args).toEqual(["brush-pack", "Brush pack (v2)", "500000", HASH]);
    expect(carryStorageBytes(c)).toBeGreaterThan(2_000);
  });

  it("sends nothing extra for a page with no wishlist or paid links", () => {
    const c = carryFrom(V2, page({}));
    expect(carryMessages(OWNER, c)).toEqual([]);
    expect(carryStorageBytes(c)).toBe(0);
  });

  it("names a goal only while it still holds GNOT where it was pledged", () => {
    expect(goalStillHolds(goal({ status: "open" }))).toBe(true);
    expect(goalStillHolds(goal({ status: "succeeded", raisedUgnot: 3_000_000 }))).toBe(true);
    expect(goalStillHolds(goal({ status: "failed", raisedUgnot: 900_000, refundedUgnot: 300_000 }))).toBe(true);
    expect(goalStillHolds(goal({ status: "failed", raisedUgnot: 900_000, refundedUgnot: 900_000 }))).toBe(false);
    expect(goalStillHolds(goal({ status: "cancelled", raisedUgnot: 0 }))).toBe(false);
    expect(goalStillHolds(goal({ status: "withdrawn", raisedUgnot: 3_000_000 }))).toBe(false);
    expect(carryFrom(V2, page({ goal: goal({ status: "open", raisedUgnot: 300_000 }) })).goal?.id).toBe(1);
  });
});

describe("what the current hub carries when a page moves (hub/v6 carry.gno)", () => {
  const V5 = "gno.land/r/nym-noren001/hub/v5";
  const V4 = "gno.land/r/nym-noren001/hub/v4";
  const V3 = "gno.land/r/nym-noren001/hub/v3";
  const FAN = "g1nhguez98vtnymkzvsm8ezdra6gyzvv0eeex3av";

  it("carries the largest supporter count of the two hubs before it", () => {
    expect(carriedSupporters([
      { hubPath: V5, page: page({ supporters: 0 }) },
      { hubPath: V4, page: page({ supporters: 3 }) },
      { hubPath: V3, page: page({ supporters: 9 }) },
    ])).toBe(3);
    expect(carriedSupporters([])).toBe(0);
  });

  it("sizes the newest ten payments and one chunk of visible wishes, pinned ones twice", () => {
    const recent = Array.from({ length: 12 }, (_, i) => ({ fan: FAN, ugnot: 1_000_000, message: i === 11 ? "あ" : "", height: 100 + i, kind: "tip" }));
    // Ten lines of "<fan>|1000000|1xx|tip|" plus a newline; the newest carries "あ" (3 bytes).
    const line = `${FAN}|1000000|100|tip|`.length + 1;
    expect(carriedBytes(recent, [])).toBe(10 * line + 3);

    const wish = (height: number, over: Partial<{ hidden: boolean; pinned: boolean; text: string }> = {}) => ({
      id: height, fan: FAN, text: "hi", height, hidden: false, pinned: false, ...over,
    });
    const wall = [wish(1, { hidden: true }), wish(2, { pinned: true }), wish(2), wish(3)];
    // Two lines kept (the hidden one is dropped, the pinned twin counts once and is stored twice).
    const l1 = `1|${FAN}|2|0|hi`.length + 1;
    const l2 = `2|${FAN}|3|0|hi`.length + 1;
    expect(carriedBytes([], wall)).toBe(2 * l1 + l2 + STORAGE.emaNewChunk);
    expect(carriedBytes([], [])).toBe(0);

    const crowd = Array.from({ length: 30 }, (_, i) => wish(10 + i));
    const kept = crowd.slice(-20).reduce((n, w, i) => n + `${i + 1}|${FAN}|${w.height}|0|hi`.length + 1, 0);
    expect(carriedBytes([], crowd)).toBe(kept + STORAGE.emaNewChunk);
  });
});

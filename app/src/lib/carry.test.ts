import { describe, expect, it } from "vitest";

import { carryFrom, carryMessages, carryStorageBytes, goalStillHolds } from "./carry";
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
  wishes: [], paidLinks: [], emaCount: 0, height: 10, emaSupportersOnly: false, ...over,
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

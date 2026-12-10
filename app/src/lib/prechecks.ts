// Re-reads, just before a payment goes to Adena, what it depends on, so a
// fan learns in plain words that something changed instead of meeting
// Adena's "Insufficient Fees" (what Adena 1.23.1 shows when the chain would
// refuse a transaction). Each returns a reason, or null when the payment can
// go ahead. The hub enforces every rule anyway; these only explain.

import { chainHeight, getGoal, getHubPage, pledgeOf } from "./chain";

export async function goalTakesPledges(page: string, goalId: number): Promise<string | null> {
  const [g, height] = await Promise.all([getGoal(page, goalId), chainHeight()]);
  if (!g || (g.status !== "open" && g.status !== "succeeded") || g.deadline <= height) {
    return "This goal closed a moment ago.";
  }
  return null;
}

export async function linkUnchanged(page: string, id: string, secretHash: string, priceUgnot: number): Promise<string | null> {
  const hub = await getHubPage(page);
  const l = hub?.paidLinks.find((x) => x.id === id);
  if (!l) return "This paid link was removed a moment ago.";
  if (l.secretHash !== secretHash || l.priceUgnot !== priceUgnot) return "This paid link changed a moment ago. Reload the page to see it as it is now.";
  return null;
}

export async function pageTakesTips(page: string): Promise<string | null> {
  return (await getHubPage(page)) ? null : "This page is no longer open for tips.";
}

export async function refundAvailable(page: string, goalId: number, fan: string): Promise<string | null> {
  const [g, held] = await Promise.all([getGoal(page, goalId), pledgeOf(page, goalId, fan)]);
  if (held <= 0) return "There is nothing left to take back from this goal.";
  if (!g || (g.status !== "failed" && g.status !== "cancelled" && g.status !== "unclaimed")) return "This goal is no longer closed, so pledges stay with it for now.";
  return null;
}

import { createHash, randomUUID } from "node:crypto";
import type { Rows, Store } from "./store.js";
import type { Actor, Recovery, Report, State } from "../types/models.js";
import type { Intelligence } from "./intelligence.js";
import { requireThat } from "../middleware/errors.js";
export const MAX_ATTEMPTS = 3;
const budgetId = (uid: string, found: string) =>
  createHash("sha256")
    .update(JSON.stringify([uid, found]))
    .digest("hex");
export function audit(tx: Rows, id: string, actor: Actor, state: string) {
  tx.put("audit", {
    id: randomUUID(),
    subject: id,
    actor: actor.uid,
    state,
    at: Date.now(),
  });
}
export function notify(tx: Rows, owners: string[], text: string) {
  for (const owner of new Set(owners))
    tx.put("notifications", {
      id: randomUUID(),
      owner,
      text,
      read: false,
      at: Date.now(),
    });
}
export async function claim(
  store: Store,
  ai: Intelligence,
  actor: Actor,
  matchId: string,
) {
  const found = await store.atomic(async (tx) => {
    const m = await tx.get("matches", matchId);
    requireThat(m, 404, "Match unavailable.");
    const lost = await tx.get("reports", m.lost);
    requireThat(
      lost?.owner === actor.uid,
      403,
      "Only the lost-item reporter may claim.",
    );
    return await tx.get("reports", m.found);
  });
  requireThat(found, 404, "Report unavailable.");
  const question = await ai.question(found.privateNote);
  return store.atomic(async (tx) => {
    const m = await tx.get("matches", matchId);
    requireThat(m, 404, "Match unavailable.");
    const [l, f, current] = await Promise.all([
      tx.get("reports", m.lost),
      tx.get("reports", m.found),
      tx.get("cases", matchId),
    ]);
    requireThat(l && f && l.owner === actor.uid, 403, "Claim unavailable.");
    if (current) return current;
    const budget = await tx.get("claimAttempts", budgetId(l.owner, f.id));
    requireThat(
      (budget?.used ?? 0) < MAX_ATTEMPTS,
      429,
      "Attempt limit reached for this item.",
    );
    requireThat(
      !l.closed && !f.closed && !l.caseId && !f.caseId,
      409,
      "An item is already in recovery.",
    );
    const c: Recovery = {
      id: m.id,
      lost: l.id,
      found: f.id,
      owners: m.owners,
      claimant: l.owner,
      state: "VERIFICATION",
      question,
      attempts: budget?.used ?? 0,
      locked: false,
    };
    for (const row of [l, f])
      tx.put("reports", { ...row, state: c.state, caseId: c.id });
    tx.put("cases", c);
    audit(tx, c.id, actor, c.state);
    notify(tx, c.owners, "Ownership verification started for " + l.name);
    return c;
  });
}
export async function advance(
  store: Store,
  actor: Actor,
  id: string,
  action: "answer" | "approve" | "retry" | "returned",
  answer = "",
) {
  return store.atomic(async (tx) => {
    const c = await tx.get("cases", id);
    requireThat(c, 404, "Case unavailable.");
    const [l, f] = await Promise.all([
      tx.get("reports", c.lost),
      tx.get("reports", c.found),
    ]);
    requireThat(l && f, 409, "Case reports unavailable.");
    let next: State;
    if (action === "answer") {
      requireThat(actor.uid === c.claimant, 403, "Claimant required.");
      requireThat(
        !c.locked && c.attempts < MAX_ATTEMPTS,
        429,
        "Attempt limit reached.",
      );
      requireThat(
        c.state === "VERIFICATION",
        409,
        "Answers are not being accepted.",
      );
      const key = budgetId(c.claimant, c.found);
      const budget = await tx.get("claimAttempts", key);
      c.attempts = (budget?.used ?? c.attempts) + 1;
      requireThat(
        c.attempts <= MAX_ATTEMPTS,
        429,
        "Attempt limit reached for this item.",
      );
      tx.put("claimAttempts", { id: key, used: c.attempts });
      tx.put("verification", { id: c.id, answer, attempt: c.attempts });
      next = "ADMIN REVIEW";
    } else {
      requireThat(actor.admin, 403, "Administrator required.");
      requireThat(
        c.state === (action === "returned" ? "HANDOVER" : "ADMIN REVIEW"),
        409,
        "Invalid recovery transition.",
      );
      if (action === "retry" && c.attempts >= MAX_ATTEMPTS) c.locked = true;
      next =
        action === "approve"
          ? "HANDOVER"
          : action === "returned"
            ? "RETURNED"
            : "VERIFICATION";
    }
    c.state = next;
    tx.put("cases", c);
    for (const r of [l, f])
      tx.put("reports", {
        ...r,
        state: c.locked ? "POTENTIAL MATCH" : next,
        caseId: c.locked ? "" : c.id,
        closed: next === "RETURNED",
      });
    audit(tx, c.id, actor, c.locked ? "ATTEMPT LIMIT" : next);
    notify(
      tx,
      c.owners,
      l.name + " · " + (c.locked ? "Verification attempts exhausted" : next),
    );
    return c;
  });
}
export function publicReport(r: Report, actor: Actor) {
  const { owner, fingerprint, privateNote, hasPhoto, caseId, ...fields } = r;
  const mine = owner === actor.uid;
  return {
    ...fields,
    mine,
    hasPhoto: hasPhoto && (mine || actor.admin),
    caseId: mine || actor.admin ? caseId : "",
    ...(mine ? { privateNote } : {}),
  };
}

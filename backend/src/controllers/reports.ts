import { createHash } from "node:crypto";
import type { z } from "zod";
import type { reportInput } from "../schemas/input.js";
import type { Report, Actor } from "../types/models.js";
import type { Store } from "../services/store.js";
import type { Intelligence } from "../services/intelligence.js";
import { decodeImage, type Images } from "../services/images.js";
import { compare } from "../services/matching.js";
import { audit, notify, publicReport } from "../services/recovery.js";
import { requireThat } from "../middleware/errors.js";
export interface Services {
  store: Store;
  images?: Images;
  ai: Intelligence;
}
export async function createReport(
  s: Services,
  a: Actor,
  input: z.infer<typeof reportInput>,
) {
  const { photo, id: requestId, ...fields } = input;
  const digest = (v: string) => createHash("sha256").update(v).digest("hex");
  const id = digest(a.uid + "/" + requestId).slice(0, 32),
    fingerprint = digest(JSON.stringify(input));
  const { images } = s;
  requireThat(!photo || images, 503, "Photo uploads are unavailable. Remove the photo to submit your report.");
  const bytes = images ? await decodeImage(photo) : undefined;
  let row = await s.store.atomic(async (tx) => {
    const old = await tx.get("reports", id);
    if (old) {
      requireThat(
        old.fingerprint === fingerprint,
        409,
        "Report identifier already used.",
      );
      return old;
    }
    const r: Report = {
      ...fields,
      id,
      fingerprint,
      owner: a.uid,
      created: Date.now(),
      closed: false,
      caseId: "",
      state: "REPORTED",
      hasPhoto: false,
      attributes: { brand: "", color: "", features: [] },
      analysis: "Pending",
    };
    const profile = await tx.get("users", a.uid);
    tx.put("reports", r);
    tx.put("users", { ...profile, id: a.uid, lastSeen: Date.now() });
    audit(tx, id, a, r.state);
    return r;
  });
  if (row.state === "REPORTED") {
    if (bytes && images) await images.put(id, bytes);
    const analysis = await s.ai.analyze(row.name, row.desc, bytes);
    row = await s.store.atomic(async (tx) => {
      const current = (await tx.get("reports", id))!;
      if (current.state !== "REPORTED") return current;
      const r: Report = {
        ...current,
        ...analysis,
        state: "ANALYZED",
        hasPhoto: !!bytes,
      };
      tx.put("reports", r);
      audit(tx, id, a, r.state);
      return r;
    });
  }
  await syncMatches(s, a, row);
  return publicReport(
    (await s.store.atomic((tx) => tx.get("reports", id)))!,
    a,
  );
}
export async function syncMatches(s: Services, a: Actor, row: Report) {
  const id = row.id;
  const opposite = await s.store.list(
    "reports",
    "type",
    row.type === "Found" ? "Lost" : "Found",
  );
  for (const candidate of opposite) {
    if (!compare(row, candidate)) continue;
    await s.store.atomic(async (tx) => {
      const [l, r] = await Promise.all([
        tx.get("reports", id),
        tx.get("reports", candidate.id),
      ]);
      if (
        !l ||
        !r ||
        l.caseId ||
        r.caseId ||
        l.state === "REPORTED" ||
        r.state === "REPORTED"
      )
        return;
      const m = compare(l, r);
      if (!m || (await tx.get("matches", m.id))) return;
      tx.put("matches", m);
      for (const report of [l, r])
        if (report.state === "ANALYZED") {
          tx.put("reports", { ...report, state: "POTENTIAL MATCH" });
          audit(tx, report.id, a, "POTENTIAL MATCH");
        }
      notify(tx, m.owners, "Possible match for " + l.name + " and " + r.name);
    });
  }
}

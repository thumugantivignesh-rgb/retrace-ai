import { Router } from "express";
import { z } from "zod";
import { reportInput, claimInput, actionInput } from "../schemas/input.js";
import { createReport, syncMatches } from "../controllers/reports.js";
import { advance, claim, publicReport, audit } from "../services/recovery.js";
import { requireThat } from "../middleware/errors.js";
export function routes() {
  const api = Router();
  api.use(async (req, _res, next) => {
    if (
      req.method === "POST" &&
      /^\/reports$|^\/cases$|\/explanation$/.test(req.path)
    ) {
      const { store, actor } = req.ctx;
      await store.atomic(async (tx) => {
        const id = actor.uid,
          now = Date.now(),
          old = await tx.get("quotas", id);
        const quota =
          old && now - old.window < 3600000
            ? old
            : { id, window: now, used: 0 };
        requireThat(
          quota.used < 30,
          429,
          "Hourly request limit reached. Try again later.",
        );
        tx.put("quotas", { ...quota, used: quota.used + 1 });
      });
    }
    next();
  });
  api.get("/me", async (req, res) => {
    const { store, actor } = req.ctx;
    const profile = await store.atomic((tx) => tx.get("users", actor.uid));
    res.json({ displayName: profile?.displayName || "", admin: actor.admin });
  });
  api.patch("/me", async (req, res) => {
    const { displayName } = z
      .object({ displayName: z.string().trim().min(1).max(80) })
      .strict()
      .parse(req.body);
    const { actor, store } = req.ctx;
    await store.atomic(async (tx) =>
      tx.put("users", { id: actor.uid, displayName, lastSeen: Date.now() }),
    );
    res.json({ displayName });
  });
  api.get("/workspace", async (req, res) => {
    const { store, actor } = req.ctx;
    const [reports, matches, cases, notifications] = await Promise.all([
      store.list("reports"),
      store.list("matches", "owners", actor.uid, true),
      actor.admin
        ? store.list("cases")
        : store.list("cases", "owners", actor.uid, true),
      store.list("notifications", "owner", actor.uid),
    ]);
    const open = new Set(reports.filter((r) => !r.closed).map((r) => r.id));
    res.json({
      admin: actor.admin,
      reports: reports
        .filter((r) => !r.closed || r.owner === actor.uid || actor.admin)
        .sort((a, b) => b.created - a.created)
        .map((r) => publicReport(r, actor)),
      matches: matches
        .filter((m) => open.has(m.lost) && open.has(m.found))
        .sort((a, b) => b.score - a.score),
      cases,
      notifications: notifications.sort((a, b) => b.at - a.at).slice(0, 50),
    });
  });
  api.post("/reports", async (req, res) => {
    res
      .status(201)
      .json(
        await createReport(req.ctx, req.ctx.actor, reportInput.parse(req.body)),
      );
  });
  api.patch("/reports/:id", async (req, res) => {
    const { closed } = z
      .object({ closed: z.boolean() })
      .strict()
      .parse(req.body);
    const { store, actor } = req.ctx;
    await store.atomic(async (tx) => {
      const r = await tx.get("reports", req.params.id);
      requireThat(r, 404, "Report unavailable.");
      requireThat(r.owner === actor.uid, 403, "Report owner required.");
      requireThat(!r.caseId, 409, "Use the active recovery case.");
      tx.put("reports", { ...r, closed });
      audit(tx, r.id, actor, closed ? "ARCHIVED" : "REOPENED");
    });
    if (!closed) {
      const row = await store.atomic((tx) => tx.get("reports", req.params.id));
      if (row) await syncMatches(req.ctx, actor, row);
    }
    res.json({ closed });
  });
  api.get("/reports/:id/photo", async (req, res) => {
    const { store, actor, images } = req.ctx;
    const r = await store.atomic((tx) => tx.get("reports", req.params.id));
    requireThat(
      r?.hasPhoto && (r.owner === actor.uid || actor.admin),
      404,
      "Photo unavailable.",
    );
    requireThat(images, 404, "Photo unavailable.");
    res.type("jpeg").send(await images.get(r.id));
  });
  api.post("/matches/:id/explanation", async (req, res) => {
    const { store, actor, ai } = req.ctx;
    const data = await store.atomic(async (tx) => {
      const m = await tx.get("matches", req.params.id);
      requireThat(m && m.owners.includes(actor.uid), 404, "Match unavailable.");
      const records = await Promise.all([
        tx.get("reports", m.lost),
        tx.get("reports", m.found),
      ]);
      return {
        signals: m.reasons,
        items: records.map(
          (r) =>
            r && {
              name: r.name,
              description: r.desc,
              category: r.category,
              color: r.color,
              brand: r.brand,
            },
        ),
      };
    });
    res.json(await ai.explain(data));
  });
  api.post("/cases", async (req, res) =>
    res
      .status(201)
      .json(
        await claim(
          req.ctx.store,
          req.ctx.ai,
          req.ctx.actor,
          claimInput.parse(req.body).matchId,
        ),
      ),
  );
  api.post("/cases/:id/action", async (req, res) => {
    const input = actionInput.parse(req.body);
    res.json(
      await advance(
        req.ctx.store,
        req.ctx.actor,
        req.params.id,
        input.action,
        input.action === "answer" ? input.answer : "",
      ),
    );
  });
  api.get("/cases/:id/review", async (req, res) => {
    const { store, actor } = req.ctx;
    requireThat(actor.admin, 403, "Administrator required.");
    res.json(
      await store.atomic(async (tx) => {
        const c = await tx.get("cases", req.params.id);
        requireThat(
          c?.state === "ADMIN REVIEW",
          409,
          "Case is not awaiting review.",
        );
        const [found, submission] = await Promise.all([
          tx.get("reports", c.found),
          tx.get("verification", c.id),
        ]);
        return {
          evidence: found?.privateNote || "",
          answer: submission?.answer || "",
        };
      }),
    );
  });
  api.patch("/notifications/:id", async (req, res) => {
    const { store, actor } = req.ctx;
    await store.atomic(async (tx) => {
      const n = await tx.get("notifications", req.params.id);
      requireThat(n?.owner === actor.uid, 404, "Notification unavailable.");
      tx.put("notifications", { ...n, read: true });
    });
    res.json({ read: true });
  });
  api.get("/audit/:subject", async (req, res) => {
    requireThat(req.ctx.actor.admin, 403, "Administrator required.");
    res.json(await req.ctx.store.list("audit", "subject", req.params.subject));
  });
  api.post("/demo/persona", (req, res) => {
    requireThat(req.ctx.demo, 404, "Route unavailable.");
    const { role } = z
      .object({ role: z.enum(["student", "admin"]) })
      .strict()
      .parse(req.body);
    req.ctx.switchRole!(role);
    res.json({ role });
  });
  return api;
}

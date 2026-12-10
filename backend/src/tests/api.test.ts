import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { createApp } from "../app.js";
import { authenticated } from "../middleware/session.js";
import { cloud, demoServices } from "../config/runtime.js";
import { compare } from "../services/matching.js";
import { Intelligence } from "../services/intelligence.js";
import type { Workspace } from "../../../frontend/api.js";

async function fixture(t: { after: (fn: () => void) => void }) {
  const server = createApp(true).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base =
    "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/";
  function client() {
    let cookie = "";
    return async (path: string, method = "GET", body?: unknown) => {
      const res = await fetch(base + path, {
        method,
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: method === "GET" ? undefined : JSON.stringify(body || {}),
      });
      cookie = res.headers.get("set-cookie")?.split(";")[0] || cookie;
      return res;
    };
  }
  return client;
}
const input = () => ({
  id: randomUUID(),
  name: "Library earbuds",
  category: "Electronics",
  type: "Lost",
  desc: "White wireless earbuds inside a case.",
  date: "2026-09-12",
  place: "Central Library",
  privateNote: "inside engraving",
});
test("Firebase bearer verification rejects missing and invalid tokens, derives admin from verifier", async () => {
  await assert.rejects(
    authenticated(undefined, async () => {
      throw Error();
    }),
    { status: 401 },
  );
  await assert.rejects(
    authenticated("Bearer expired", async () => {
      throw Error();
    }),
    { status: 401 },
  );
  assert.deepEqual(
    await authenticated("Bearer signed", async (t) => ({
      uid: t,
      admin: false,
    })),
    { uid: "signed", admin: false },
  );
});
test("create, retry, validation, private fields, session isolation and API errors", async (t) => {
  const client = await fixture(t),
    call = client(),
    record = input();
  assert.equal(
    (await call("reports", "POST", { ...record, owner: "admin" })).status,
    400,
  );
  assert.equal(
    (await call("reports", "POST", { ...record, date: "2026-02-31" })).status,
    400,
  );
  assert.equal(
    (
      await call("reports", "POST", {
        ...record,
        photo: "data:image/jpeg;base64,YmFk",
      })
    ).status,
    400,
  );
  const created = await (await call("reports", "POST", record)).json();
  assert.ok(created.mine);
  assert.equal(created.privateNote, record.privateNote);
  assert.equal(
    (await (await call("reports", "POST", record)).json()).id,
    created.id,
  );
  assert.equal(
    (await call("reports", "POST", { ...record, name: "different" })).status,
    409,
  );
  const w: Workspace = await (await call("workspace")).json();
  assert.equal(w.reports.filter((r) => r.id === created.id).length, 1);
  assert.ok(w.matches.length);
  const other = w.reports.find((r) => !r.mine)!;
  assert.ok(!("privateNote" in other));
  assert.ok(!("owner" in other));
  assert.equal(
    (await call("reports/" + other.id, "PATCH", { closed: true })).status,
    403,
  );
  assert.equal((await call("reports/" + other.id + "/photo")).status, 404);
  assert.equal((await call("unknown")).status, 404);
  const separate: Workspace = await (await client()("workspace")).json();
  assert.ok(!separate.reports.some((r) => r.id === created.id));
});
test("ranker uses multiple independent signals and excludes mismatched roles", async () => {
  const { store } = await demoServices();
  const rows = await store.list("reports");
  const lost = rows.find((r) => r.type === "Lost")!,
    found = rows.find((r) => r.type === "Found" && r.name.includes("earbuds"))!;
  const match = compare(lost, found)!;
  assert.ok(match.score > 30);
  assert.ok(match.reasons.includes("brand") && match.reasons.includes("color"));
  assert.equal(compare(lost, lost), null);
  assert.equal(compare(lost, { ...found, closed: true }), null);
});
test("one case per item, private evidence, admin-only approval, handover and return", async (t) => {
  const call = (await fixture(t))();
  const w: Workspace = await (await call("workspace")).json(),
    id = w.matches[0].id;
  const created = await Promise.all([
    call("cases", "POST", { matchId: id }),
    call("cases", "POST", { matchId: id }),
  ]);
  for (const r of created) assert.equal((await r.json()).state, "VERIFICATION");
  const action = (name: string, answer?: string) =>
    call("cases/" + id + "/action", "POST", {
      action: name,
      ...(answer ? { answer } : {}),
    });
  assert.equal((await action("approve")).status, 403);
  assert.equal((await action("answer", "blue comet sticker")).status, 200);
  assert.equal((await call("cases/" + id + "/review")).status, 403);
  await call("demo/persona", "POST", { role: "admin" });
  assert.match(
    (await (await call("cases/" + id + "/review")).json()).evidence,
    /comet/i,
  );
  assert.equal((await action("returned")).status, 409);
  assert.equal((await (await action("approve")).json()).state, "HANDOVER");
  assert.equal((await (await action("returned")).json()).state, "RETURNED");
  const final: Workspace = await (await call("workspace")).json();
  assert.ok(
    final.reports.filter((r) => r.caseId === id).every((r) => r.closed),
  );
  assert.ok((await (await call("audit/" + id)).json()).length >= 4);
});
test("declined answers exhaust the limit; opening the same claim cannot reset it", async (t) => {
  const call = (await fixture(t))(),
    w: Workspace = await (await call("workspace")).json(),
    id = w.matches[0].id;
  await call("cases", "POST", { matchId: id });
  for (let i = 0; i < 3; i++) {
    assert.equal(
      (
        await call("cases/" + id + "/action", "POST", {
          action: "answer",
          answer: "guess",
        })
      ).status,
      200,
    );
    await call("demo/persona", "POST", { role: "admin" });
    assert.equal(
      (await call("cases/" + id + "/action", "POST", { action: "retry" }))
        .status,
      200,
    );
    await call("demo/persona", "POST", { role: "student" });
  }
  assert.ok(
    (await (await call("cases", "POST", { matchId: id })).json()).locked,
  );
  assert.equal(
    (
      await call("cases/" + id + "/action", "POST", {
        action: "answer",
        answer: "guess",
      })
    ).status,
    429,
  );
});
test("demo analysis and unavailable Gemini are labeled honestly", async () => {
  const ai = new Intelligence(undefined, "example", true);
  assert.match((await ai.analyze("item", "desc")).analysis, /demo/i);
  await assert.rejects(ai.explain({}), { status: 503 });
});
test("Gemini enforces structured responses, rate limits and safe question categories", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch");
  const ai = new Intelligence("test-only", "test-model", false);
  fetchMock.mock.mockImplementation(
    async () => new Response("{}", { status: 429 }),
  );
  assert.match((await ai.analyze("bag", "canvas")).analysis, /rate limit/);
  await assert.rejects(ai.explain({}), { status: 429 });
  fetchMock.mock.mockImplementation(async () =>
    Response.json({
      candidates: [{ content: { parts: [{ text: '{"kind":"engraving"}' }] } }],
    }),
  );
  assert.equal(
    await ai.question("private engraving"),
    "What inscription or engraving is on the item?",
  );
  await assert.rejects(ai.explain({}), { status: 502 });
  fetchMock.mock.mockImplementation(async () => {
    throw Error("timeout");
  });
  assert.match((await ai.analyze("bag", "canvas")).analysis, /timed out/);
});

test("cloud mode initializes without a storage bucket", async () => {
  const { deleteApp, getApp } = await import("firebase-admin/app");
  const keys = ["GOOGLE_CLOUD_PROJECT", "GCS_BUCKET", "FIREBASE_SERVICE_ACCOUNT_JSON"];
  const previous = keys.map((key) => process.env[key]);
  process.env.GOOGLE_CLOUD_PROJECT = "retrace-no-storage-test";
  delete process.env.GCS_BUCKET;
  delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  try {
    const runtime = cloud();
    assert.equal(runtime.config.projectId, "retrace-no-storage-test");
    assert.equal(runtime.services.images, undefined);
  } finally {
    await deleteApp(getApp());
    keys.forEach((key, index) => {
      const value = previous[index];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  }
});

test("photo submissions without storage fail before a report is written", async () => {
  const { createReport } = await import("../controllers/reports.js");
  const { reportInput } = await import("../schemas/input.js");
  const services = { ...await demoServices(), images: undefined };
  const actor = { uid: "no-storage-test", admin: false };
  const report = input();
  await assert.rejects(
    createReport(services, actor, reportInput.parse({ ...report, photo: "data:image/jpeg;base64,AAAA" })),
    { status: 503, message: /Remove the photo/ },
  );
  assert.equal((await services.store.list("reports", "owner", actor.uid)).length, 0);
  await createReport(services, actor, reportInput.parse(report));
  assert.equal((await services.store.list("reports", "owner", actor.uid)).length, 1);
});

test("Firebase credential failures fail closed and surface as service errors", async () => {
  await assert.rejects(authenticated("Bearer token", async () => {
    throw Object.assign(new Error("private credential diagnostic"), {
      code: "auth/insufficient-permission",
    });
  }), { status: 503, message: /verification is unavailable/ });
});

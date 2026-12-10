import { initializeApp, applicationDefault, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { FireStore, MemoryStore } from "../services/store.js";
import { CloudImages, MemoryImages } from "../services/images.js";
import { Intelligence } from "../services/intelligence.js";
import type { Services } from "../controllers/reports.js";
import type { Actor } from "../types/models.js";
import { createReport } from "../controllers/reports.js";
import { reportInput } from "../schemas/input.js";
export function cloud() {
  const projectId = process.env.GOOGLE_CLOUD_PROJECT,
    bucket = process.env.GCS_BUCKET,
    apiKey = process.env.FIREBASE_WEB_API_KEY,
    authDomain = process.env.FIREBASE_AUTH_DOMAIN;
  if (!projectId || !bucket || !apiKey || !authDomain)
    throw Error(
      "Missing cloud configuration. See .env.example or set APP_MODE=demo for the isolated demo.",
    );
  const account = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const app = initializeApp({ projectId, credential: account ? cert(JSON.parse(account)) : applicationDefault() });
  return {
    config: { projectId, apiKey, authDomain },
    services: {
      store: new FireStore(getFirestore(app)),
      images: new CloudImages(getStorage(app), bucket),
      ai: new Intelligence(
        process.env.GEMINI_API_KEY,
        process.env.GEMINI_MODEL || "gemini-2.5-flash",
        false,
      ),
    },
    verify: async (token: string): Promise<Actor> => {
      const claims = await getAuth(app).verifyIdToken(token, true);
      return { uid: claims.uid, admin: claims.admin === true };
    },
  };
}
export async function demoServices() {
  const services: Services = {
    store: new MemoryStore(),
    images: new MemoryImages(),
    ai: new Intelligence(undefined, "", true),
  };
  const base = {
    category: "Electronics",
    place: "Central Library",
    date: "2026-09-12",
    color: "white",
    brand: "Acme",
  };
  for (const [i, type, owner, name, desc, note] of [
    [
      "1",
      "Found",
      "demo-finder",
      "Wireless earbuds",
      "White wireless earbuds in a charging case at the library desk.",
      "Blue comet sticker inside the lid",
    ],
    [
      "2",
      "Lost",
      "demo-student",
      "Lost wireless earbuds",
      "White wireless earbuds in their charging case after study group.",
      "Blue comet sticker",
    ],
    [
      "3",
      "Found",
      "demo-finder",
      "Studio headphones",
      "Black padded headphones recovered in the music lab.",
      "",
    ],
  ]) {
    const r = await createReport(
      services,
      { uid: owner, admin: false },
      reportInput.parse({
        ...base,
        id: "00000000-0000-4000-8000-00000000000" + i,
        type,
        name,
        desc,
        privateNote: note,
        ...(i === "3"
          ? {
              place: "Music lab",
              brand: "",
              color: "black",
              date: "2026-08-10",
            }
          : {}),
      }),
    );
    if (i === "3")
      await services.store.atomic(async (tx) => {
        const row = (await tx.get("reports", r.id))!;
        tx.put("reports", { ...row, sampleImage: "headphones" });
      });
  }
  return services;
}

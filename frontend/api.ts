import type { Auth } from "firebase/auth";
import type {
  Report,
  Recovery,
  Match,
  Collections,
} from "../backend/src/types/models.js";
export type Item = Omit<Report, "owner" | "fingerprint" | "privateNote"> & {
  mine: boolean;
  privateNote?: string;
};
export interface Workspace {
  admin: boolean;
  reports: Item[];
  matches: Match[];
  cases: Recovery[];
  notifications: Collections["notifications"][];
}
export let demo = false;
let auth: Auth | undefined;
export async function configure() {
  const response = await fetch("/api/config");
  if (!response.ok) throw Error("Cannot reach the RETRACE server.");
  const config = await response.json();
  demo = config.demo;
  if (!demo) {
    const [{ getApps, initializeApp }, { getAuth, onAuthStateChanged }] =
      await Promise.all([import("firebase/app"), import("firebase/auth")]);
    const web = import.meta.env;
    const projectId = web.VITE_FIREBASE_PROJECT_ID || config.firebase?.projectId;
    const apiKey = web.VITE_FIREBASE_API_KEY || config.firebase?.apiKey;
    const authDomain = web.VITE_FIREBASE_AUTH_DOMAIN || config.firebase?.authDomain;
    if (!projectId || !apiKey || !authDomain)
      throw Error("Firebase web configuration is incomplete.");
    if (projectId !== config.firebase?.projectId)
      throw Error("Firebase web and server project IDs must match.");
    const app = getApps().find((candidate) => candidate.name === "[DEFAULT]") ??
      initializeApp({
        projectId, apiKey, authDomain,
        appId: web.VITE_FIREBASE_APP_ID,
        storageBucket: web.VITE_FIREBASE_STORAGE_BUCKET,
        messagingSenderId: web.VITE_FIREBASE_MESSAGING_SENDER_ID,
        measurementId: web.VITE_FIREBASE_MEASUREMENT_ID,
      });
    auth = getAuth(app);
    await auth.authStateReady();
    const initialUid = auth.currentUser?.uid;
    // Reload on identity changes to discard the previous account's reports and private photos.
    onAuthStateChanged(auth, (user) => {
      if (user?.uid !== initialUid) location.reload();
    });
  }
}
export const signedIn = () => demo || !!auth?.currentUser;
export async function login() {
  const fb = await import("firebase/auth");
  if (!auth) throw Error("Firebase sign-in is unavailable.");
  try {
    await fb.signInWithPopup(auth, new fb.GoogleAuthProvider());
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "auth/popup-blocked")
      throw Error("Your browser blocked Google sign-in. Allow pop-ups and try again.");
    if (code === "auth/popup-closed-by-user")
      throw Error("Google sign-in was closed. Select Sign in with Google to try again.");
    if (code === "auth/unauthorized-domain")
      throw Error("Google sign-in is unavailable on this domain. Contact the site administrator.");
    throw Error("Google sign-in failed. Try again or contact the site administrator.");
  }
}
export async function logout() {
  if (!auth) throw Error("Firebase sign-out is unavailable.");
  await auth.signOut();
}
async function request(path: string, method: string, data?: unknown) {
  const headers: Record<string, string> = {};
  const user = auth?.currentUser;
  if (!demo && !user) throw Error("Sign in with Google to continue.");
  if (method !== "GET") headers["Content-Type"] = "application/json";
  const send = () => fetch("/api/" + path, {
    method,
    headers,
    body: method === "GET" ? undefined : JSON.stringify(data ?? {}),
  });
  async function authorize(forceRefresh: boolean) {
    if (!user) return;
    let token: string;
    try {
      token = await user.getIdToken(forceRefresh);
    } catch {
      throw Error("Could not refresh your Google session. Sign out and sign in again.");
    }
    if (auth?.currentUser?.uid !== user.uid)
      throw Error("Your account changed. Sign in again to continue.");
    headers.Authorization = "Bearer " + token;
  }
  if (!demo) await authorize(false);
  let res = await send();
  // A 401 is returned by auth middleware before a protected handler runs.
  if (!demo && res.status === 401) {
    await authorize(true);
    res = await send();
  }
  if (!res.ok) {
    const message = await res.json().catch(() => ({}));
    throw Error(message.error || "Server unavailable. Please retry.");
  }
  return res;
}
export async function api<T = unknown>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  return (await request(path, method, data)).json();
}
export async function photoURL(id: string) {
  return URL.createObjectURL(
    await (await request("reports/" + id + "/photo", "GET")).blob(),
  );
}

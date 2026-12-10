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
    const [{ initializeApp }, { getAuth }] = await Promise.all([
      import("firebase/app"),
      import("firebase/auth"),
    ]);
    auth = getAuth(initializeApp(config.firebase));
    await auth.authStateReady();
  }
}
export const signedIn = () => demo || !!auth?.currentUser;
export async function login() {
  const fb = await import("firebase/auth");
  await fb.signInWithPopup(auth!, new fb.GoogleAuthProvider());
}
export async function logout() {
  await auth!.signOut();
}
async function request(path: string, method: string, data?: unknown) {
  const headers: Record<string, string> = {};
  if (!demo && auth?.currentUser)
    headers.Authorization = "Bearer " + (await auth.currentUser.getIdToken());
  if (method !== "GET") headers["Content-Type"] = "application/json";
  const res = await fetch("/api/" + path, {
    method,
    headers,
    body: method === "GET" ? undefined : JSON.stringify(data ?? {}),
  });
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

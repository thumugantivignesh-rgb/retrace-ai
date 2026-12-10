import { randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
import { cloud, demoServices } from "../config/runtime.js";
import type { Services } from "../controllers/reports.js";
import type { Actor } from "../types/models.js";
import { Problem, requireThat } from "./errors.js";
type Context = Services & {
  actor: Actor;
  demo: boolean;
  switchRole?: (role: "student" | "admin") => void;
};
declare global {
  namespace Express {
    interface Request {
      ctx: Context;
    }
  }
}
export async function authenticated(
  header: string | undefined,
  verify: (token: string) => Promise<Actor>,
) {
  const token = header?.match(/^Bearer (\S+)$/i)?.[1];
  requireThat(token, 401, "Sign in to continue.");
  try {
    return await verify(token);
  } catch (error) {
    const code = (error as { code?: unknown } | undefined)?.code;
    const safeCode = typeof code === "string" && /^(auth|app)\/[a-z-]+$/.test(code)
      ? code
      : "unknown";
    console.warn("Firebase token verification failed", safeCode);
    if ([
      "app/invalid-credential", "app/network-error", "app/network-timeout",
      "auth/invalid-credential", "auth/insufficient-permission",
      "auth/project-not-found", "auth/internal-error",
    ].includes(safeCode)) {
      throw new Problem(503, "Google sign-in verification is unavailable. Contact the site administrator.");
    }
    throw new Problem(
      401,
      "Sign in again. Your session is invalid or expired.",
    );
  }
}
export function sessions(demo: boolean) {
  const live = demo ? undefined : cloud();
  const sandboxes = new Map<
    string,
    { expires: number; services: Promise<Services>; admin: boolean }
  >();
  const middleware: RequestHandler = async (req, res, next) => {
    if (!demo) {
      const actor = await authenticated(req.get("Authorization"), live!.verify);
      req.ctx = { ...live!.services, actor, demo: false };
    } else {
      const now = Date.now();
      for (const [k, v] of sandboxes) if (v.expires < now) sandboxes.delete(k);
      const cookie = req.headers.cookie?.match(
        /(?:^|;\s*)retrace_demo=([a-f0-9]{48})(?:;|$)/,
      )?.[1];
      let sandbox = cookie ? sandboxes.get(cookie) : undefined;
      if (!sandbox) {
        requireThat(
          sandboxes.size < 100,
          503,
          "Demo is at capacity. Try later.",
        );
        sandbox = {
          expires: now + 3600000,
          services: demoServices(),
          admin: false,
        };
        const key = randomBytes(24).toString("hex");
        sandboxes.set(key, sandbox);
        res.cookie("retrace_demo", key, {
          httpOnly: true,
          sameSite: "strict",
          secure: req.secure || req.get("x-forwarded-proto") === "https",
          maxAge: 3600000,
        });
      }
      const selected = sandbox;
      req.ctx = {
        ...(await selected.services),
        demo: true,
        actor: {
          uid: selected.admin ? "demo-admin" : "demo-student",
          admin: selected.admin,
        },
        switchRole: (role) => {
          selected.admin = role === "admin";
        },
      };
    }
    next();
  };
  return { middleware, config: { demo, firebase: live?.config } };
}

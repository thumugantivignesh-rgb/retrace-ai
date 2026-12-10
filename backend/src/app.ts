import express from "express";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { sessions } from "./middleware/session.js";
import { routes } from "./routes/api.js";
import { errors, Problem } from "./middleware/errors.js";
export function createApp(demo = false) {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    const id = randomUUID(),
      start = Date.now();
    res
      .set("X-Request-Id", id)
      .set("X-Content-Type-Options", "nosniff")
      .set("Referrer-Policy", "same-origin");
    res.on("finish", () =>
      console.info(
        JSON.stringify({
          id,
          method: req.method,
          status: res.statusCode,
          ms: Date.now() - start,
        }),
      ),
    );
    next();
  });
  app.get(["/healthz", "/api/health"], (_req, res) => res.json({ status: "ok" }));
  const auth = sessions(demo);
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.get("/api/config", (_req, res) => res.json(auth.config));
  app.use(
    "/api",
    (req, _res, next) => {
      if (
        !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
        !req.is("application/json")
      )
        return next(new Problem(415, "Send application/json."));
      next();
    },
    auth.middleware,
    express.json({ limit: "3mb" }),
    routes(),
    (_req, _res, next) => next(new Problem(404, "Unknown endpoint.")),
  );
  app.use(express.static(path.resolve("dist/public"), { index: "index.html" }));
  app.use(errors);
  return app;
}

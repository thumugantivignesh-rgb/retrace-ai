import { createApp } from "./app.js";
const server = createApp(process.env.APP_MODE === "demo").listen(
  Number(process.env.PORT || 8080),
  "0.0.0.0",
);
process.on("SIGTERM", () => server.close());

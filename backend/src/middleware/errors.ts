import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function requireThat(
  test: unknown,
  status: number,
  message: string,
): asserts test {
  if (!test) throw new Problem(status, message);
}
export const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  const status =
    err instanceof Problem
      ? err.status
      : err instanceof ZodError
        ? 400
        : err.type === "entity.too.large"
          ? 413
          : err.type === "entity.parse.failed"
            ? 400
            : 500;
  res
    .status(status)
    .json({
      error:
        err instanceof Problem
          ? err.message
          : err instanceof ZodError
            ? "Check the submitted fields."
            : status === 413
              ? "Image or request is too large."
              : status === 400
                ? "Invalid JSON."
                : "The request could not be completed.",
    });
};

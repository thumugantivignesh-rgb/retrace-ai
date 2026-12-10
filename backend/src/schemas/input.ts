import { z } from "zod";
const text = (max: number) => z.string().trim().min(1).max(max);
export const reportInput = z
  .object({
    id: z.uuid(),
    type: z.enum(["Lost", "Found"]),
    name: text(80),
    category: z.enum([
      "Electronics",
      "Bags",
      "Accessories",
      "Clothing",
      "Keys",
      "Other",
    ]),
    desc: text(500),
    place: text(100),
    date: z.iso.date(),
    privateNote: z.string().trim().max(250).default(""),
    color: z.string().trim().max(48).default(""),
    brand: z.string().trim().max(60).default(""),
    photo: z.string().max(2_800_000).default(""),
  })
  .strict();
export const attributes = z
  .object({
    brand: z.string().max(60),
    color: z.string().max(48),
    features: z.array(z.string().max(80)).max(8),
  })
  .strict();
export const claimInput = z
  .object({ matchId: z.string().regex(/^[a-zA-Z0-9_-]{1,150}$/) })
  .strict();
export const actionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("answer"), answer: text(500) }).strict(),
  z.object({ action: z.enum(["approve", "retry", "returned"]) }).strict(),
]);

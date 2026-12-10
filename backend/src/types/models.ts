import type { z } from "zod";
import type { attributes, reportInput } from "../schemas/input.js";
export type Actor = { uid: string; admin: boolean };
export type State =
  | "REPORTED"
  | "ANALYZED"
  | "POTENTIAL MATCH"
  | "VERIFICATION"
  | "ADMIN REVIEW"
  | "HANDOVER"
  | "RETURNED";
export type Report = Omit<z.infer<typeof reportInput>, "photo"> & {
  owner: string;
  fingerprint: string;
  created: number;
  state: State;
  closed: boolean;
  caseId: string;
  hasPhoto: boolean;
  attributes: z.infer<typeof attributes>;
  analysis: string;
  sampleImage?: string;
};
export interface Match {
  id: string;
  lost: string;
  found: string;
  owners: string[];
  score: number;
  reasons: string[];
}
export interface Recovery {
  id: string;
  lost: string;
  found: string;
  owners: string[];
  claimant: string;
  state: State;
  attempts: number;
  question: string;
  locked: boolean;
}
export interface Collections {
  users: { id: string; lastSeen: number; displayName?: string };
  claimAttempts: { id: string; used: number };
  quotas: { id: string; window: number; used: number };
  reports: Report;
  matches: Match;
  verification: { id: string; answer: string; attempt: number };
  cases: Recovery;
  notifications: {
    id: string;
    owner: string;
    text: string;
    read: boolean;
    at: number;
  };
  audit: {
    id: string;
    subject: string;
    actor: string;
    state: string;
    at: number;
  };
}
export type Table = keyof Collections;

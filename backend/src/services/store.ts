import type { Firestore, Transaction, Query } from "firebase-admin/firestore";
import type { Collections, Table } from "../types/models.js";
export interface Rows {
  get<K extends Table>(c: K, id: string): Promise<Collections[K] | undefined>;
  put<K extends Table>(c: K, row: Collections[K]): void;
}
export interface Store {
  atomic<T>(fn: (rows: Rows) => Promise<T>): Promise<T>;
  list<K extends Table>(
    c: K,
    field?: keyof Collections[K] & string,
    value?: unknown,
    array?: boolean,
  ): Promise<Collections[K][]>;
}
export class MemoryStore implements Store {
  private data = new Map<string, Collections[Table]>();
  private queue = Promise.resolve();
  atomic<T>(fn: (rows: Rows) => Promise<T>): Promise<T> {
    const task = this.queue.then(async () => {
      const pending = new Map<string, Collections[Table]>();
      const rows: Rows = {
        get: async <K extends Table>(c: K, id: string) =>
          structuredClone(this.data.get(c + "/" + id)) as
            | Collections[K]
            | undefined,
        put: (c, r) => {
          pending.set(c + "/" + r.id, structuredClone(r));
        },
      };
      const result = await fn(rows);
      for (const [k, v] of pending) this.data.set(k, v);
      return result;
    });
    this.queue = task.then(
      () => {},
      () => {},
    );
    return task;
  }
  async list<K extends Table>(
    c: K,
    field?: keyof Collections[K] & string,
    value?: unknown,
    array = false,
  ) {
    return [...this.data.entries()]
      .filter(([k]) => k.startsWith(c + "/"))
      .map(([, v]) => structuredClone(v) as Collections[K])
      .filter(
        (row) =>
          !field ||
          (array
            ? (row[field] as unknown[]).includes(value)
            : row[field] === value),
      );
  }
}
export class FireStore implements Store {
  constructor(private db: Firestore) {}
  atomic<T>(fn: (rows: Rows) => Promise<T>) {
    return this.db.runTransaction((tx: Transaction) =>
      fn({
        get: async <K extends Table>(c: K, id: string) =>
          (await tx.get(this.db.collection(c).doc(id))).data() as
            | Collections[K]
            | undefined,
        put: (c, r) => {
          tx.set(this.db.collection(c).doc(r.id), r);
        },
      }),
    );
  }
  async list<K extends Table>(
    c: K,
    field?: keyof Collections[K] & string,
    value?: unknown,
    array = false,
  ) {
    let q: Query = this.db.collection(c);
    if (field) q = q.where(field, array ? "array-contains" : "==", value);
    return (await q.get()).docs.map((d) => d.data() as Collections[K]);
  }
}

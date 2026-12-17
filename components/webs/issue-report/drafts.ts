import { REPORT_DRAFT_TTL } from "@/lib/webs/issue-report/contract";
import type { ReportContext, ReportDestination, ReportResult } from "@/lib/webs/issue-report/contract";

export type Draft = {
  id: string;
  title: string;
  description: string;
  editedAt: number;
  context: ReportContext;
  png?: string;
  confirmed: boolean;
  saved?: boolean;
  destination?: ReportDestination;
  result?: ReportResult;
  error?: string;
  conflict?: "destination" | "id";
};

type Stored = { scope: string; id: string; expiresAt: number; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };
const getRequest = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function openDrafts(scope: string, bytes: string) {
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(atob(bytes), c => c.charCodeAt(0)), "AES-GCM", false, ["encrypt", "decrypt"]);
  const request = indexedDB.open("webs-issue-report", 1);
  request.onupgradeneeded = () => {
    const drafts = request.result.createObjectStore("drafts", { keyPath: ["scope", "id"] });
    drafts.createIndex("scope", "scope");
    drafts.createIndex("expires", "expiresAt");
  };
  const db = await getRequest(request);
  const transact = (write: (store: IDBObjectStore) => void) => new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("drafts", "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
    write(transaction.objectStore("drafts"));
  });
  const aad = (id: string, expiresAt: number) => new TextEncoder().encode(JSON.stringify([scope, id, expiresAt]));
  let ordered = Promise.resolve();
  const write = (op: () => Promise<void>) => {
    const next = ordered.then(op);
    ordered = next.catch(() => undefined);
    return next;
  };
  return {
    close: () => { void ordered.then(() => db.close()); },
    async load() {
      await transact(store => {
        const expired = store.index("expires").openCursor(IDBKeyRange.upperBound(Date.now()));
        expired.onsuccess = () => {
          const cursor = expired.result;
          if (cursor) { cursor.delete(); cursor.continue(); }
        };
      });
      const records = await getRequest<Stored[]>(db.transaction("drafts").objectStore("drafts").index("scope").getAll(scope));
      const drafts = await Promise.all(records.map(async ({ id, expiresAt, iv, ciphertext }) => {
        if (expiresAt <= Date.now()) return null;
        try {
          const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aad(id, expiresAt) }, key, ciphertext);
          return JSON.parse(new TextDecoder().decode(data)) as Draft;
        } catch { return null; }
      }));
      return drafts.filter((draft): draft is Draft => Boolean(draft)).sort((a, b) => b.editedAt - a.editedAt);
    },
    save(draft: Draft) {
      return write(async () => {
        const expiresAt = draft.editedAt + REPORT_DRAFT_TTL;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ciphertext = await crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData: aad(draft.id, expiresAt) }, key,
          new TextEncoder().encode(JSON.stringify(draft)),
        );
        await transact(store => { store.put({ scope, id: draft.id, expiresAt, iv, ciphertext } satisfies Stored); });
      });
    },
    remove(id: string) {
      return write(() => transact(store => { store.delete([scope, id]); }));
    },
  };
}

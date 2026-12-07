import type { AiOutput, Credits } from "@/lib/ai/shared";
import type { AcademicYear, Doc, Folder, Profile, Session, Subject, Task, Workspace } from "@/lib/types";
import { m } from "../mark";
import { StoreError } from "./errors";
import type { Store } from "./index";

/**
 * Demo mode. Accounts and data live in this browser only: records in
 * localStorage, uploaded files in IndexedDB.
 * It exists so the product can be tried without a backend; it is not a
 * security boundary and nothing leaves the device.
 */
interface DemoUser {
  id: string;
  email: string;
  name: string;
  salt: string;
  hash: string;
}

const USERS_KEY = "studyspace.demo.users";
const SESSION_KEY = "studyspace.demo.session";
const wsKey = (userId: string) => `studyspace.demo.workspace.${userId}`;
const aiKey = (userId: string) => `studyspace.demo.ai.${userId}`;

const EMPTY: Workspace = { profile: null, years: [], subjects: [], tasks: [], folders: [], documents: [] };

/* Uploaded files: IndexedDB, keyed by the same path the real storage bucket uses. */
let dbPromise: Promise<IDBDatabase> | null = null;

function openFiles(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("studyspace-demo", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new StoreError(m("This browser is blocking file storage, so uploads can't be saved.")));
  });
  return dbPromise;
}

async function files<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openFiles();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", mode);
    const request = run(tx.objectStore("files"));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(new StoreError(tx.error?.name === "QuotaExceededError" ? "This browser is out of storage space." : "The file couldn't be saved in this browser."));
  });
}

const objectUrls = new Map<string, string>();

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new StoreError(m("This browser is blocking storage, so changes can't be saved. Check private-browsing or storage settings."));
  }
}

const toHex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

async function hashPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100_000 },
    key,
    256,
  );
  return toHex(bits);
}

export class LocalStore implements Store {
  readonly mode = "demo" as const;
  private listeners = new Set<(session: Session | null) => void>();

  private emit(session: Session | null) {
    this.listeners.forEach((l) => l(session));
  }

  async getSession(): Promise<Session | null> {
    return read<Session | null>(SESSION_KEY, null);
  }

  onAuthChange(callback: (session: Session | null) => void): () => void {
    this.listeners.add(callback);
    const onStorage = (e: StorageEvent) => {
      if (e.key === SESSION_KEY) callback(read<Session | null>(SESSION_KEY, null));
    };
    window.addEventListener("storage", onStorage);
    return () => {
      this.listeners.delete(callback);
      window.removeEventListener("storage", onStorage);
    };
  }

  async signUp({ email, password, name }: { email: string; password: string; name: string }) {
    const users = read<DemoUser[]>(USERS_KEY, []);
    const normalized = email.trim().toLowerCase();
    if (users.some((u) => u.email === normalized)) {
      throw new StoreError(m("An account with this email already exists. Log in instead."));
    }
    const salt = crypto.randomUUID();
    const user: DemoUser = {
      id: crypto.randomUUID(),
      email: normalized,
      name: name.trim(),
      salt,
      hash: await hashPassword(password, salt),
    };
    write(USERS_KEY, [...users, user]);
    const session: Session = { userId: user.id, email: user.email, name: user.name };
    write(SESSION_KEY, session);
    this.emit(session);
    return { session };
  }

  async signIn({ email, password }: { email: string; password: string }): Promise<Session> {
    const users = read<DemoUser[]>(USERS_KEY, []);
    const user = users.find((u) => u.email === email.trim().toLowerCase());
    if (!user || (await hashPassword(password, user.salt)) !== user.hash) {
      throw new StoreError(m("Email or password is incorrect."));
    }
    const session: Session = { userId: user.id, email: user.email, name: user.name };
    write(SESSION_KEY, session);
    this.emit(session);
    return session;
  }

  async signOut(): Promise<void> {
    localStorage.removeItem(SESSION_KEY);
    this.emit(null);
  }

  async loadWorkspace(userId: string): Promise<Workspace> {
    return { ...EMPTY, ...read<Partial<Workspace>>(wsKey(userId), {}) };
  }

  private async update(userId: string, change: (ws: Workspace) => Workspace): Promise<void> {
    write(wsKey(userId), change(await this.loadWorkspace(userId)));
  }

  saveProfile(userId: string, profile: Profile) {
    return this.update(userId, (ws) => ({ ...ws, profile }));
  }

  saveYear(userId: string, year: AcademicYear) {
    return this.update(userId, (ws) => ({
      ...ws,
      years: [
        ...ws.years.filter((y) => y.id !== year.id).map((y) => (year.isCurrent ? { ...y, isCurrent: false } : y)),
        year,
      ],
    }));
  }

  saveSubjects(userId: string, subjects: Subject[]) {
    const incoming = new Map(subjects.map((s) => [s.id, s]));
    return this.update(userId, (ws) => {
      const existing = new Set(ws.subjects.map((s) => s.id));
      return {
        ...ws,
        subjects: [
          ...ws.subjects.map((s) => incoming.get(s.id) ?? s),
          ...subjects.filter((s) => !existing.has(s.id)),
        ],
      };
    });
  }

  removeSubject(userId: string, subjectId: string) {
    return this.update(userId, (ws) => ({
      ...ws,
      subjects: ws.subjects.filter((s) => s.id !== subjectId),
      tasks: ws.tasks.map((t) => (t.subjectId === subjectId ? { ...t, subjectId: null } : t)),
      folders: ws.folders.filter((f) => f.subjectId !== subjectId),
      documents: ws.documents.map((d) =>
        d.subjectId === subjectId ? { ...d, subjectId: null, folderId: null, status: "needs_confirmation" as const } : d,
      ),
    }));
  }

  saveTask(userId: string, task: Task) {
    return this.update(userId, (ws) => ({ ...ws, tasks: [...ws.tasks.filter((t) => t.id !== task.id), task] }));
  }

  removeTask(userId: string, taskId: string) {
    return this.update(userId, (ws) => ({ ...ws, tasks: ws.tasks.filter((t) => t.id !== taskId) }));
  }

  async putFile(path: string, file: Blob): Promise<void> {
    const existing = await files("readonly", (s) => s.getKey(path));
    if (existing !== undefined) throw new StoreError(m("Upload failed: a file already exists at this location."));
    await files("readwrite", (s) => s.put(file, path));
  }

  async removeFiles(paths: string[]): Promise<void> {
    for (const path of paths) {
      await files("readwrite", (s) => s.delete(path));
      const url = objectUrls.get(path);
      if (url) URL.revokeObjectURL(url);
      objectUrls.delete(path);
    }
  }

  async fileUrls(paths: string[]): Promise<Record<string, string>> {
    const session = read<Session | null>(SESSION_KEY, null);
    const urls: Record<string, string> = {};
    for (const path of paths) {
      // Same rule the storage bucket enforces: only your own folder.
      if (!session || !path.startsWith(`${session.userId}/`)) continue;
      let url = objectUrls.get(path);
      if (!url) {
        const blob = await files<Blob | undefined>("readonly", (s) => s.get(path));
        if (!blob) continue;
        url = URL.createObjectURL(blob);
        objectUrls.set(path, url);
      }
      urls[path] = url;
    }
    return urls;
  }

  async saveDocument(userId: string, doc: Doc): Promise<void> {
    const ws = await this.loadWorkspace(userId);
    if (!doc.deletedAt && ws.documents.some((d) => d.id !== doc.id && !d.deletedAt && d.contentHash === doc.contentHash)) {
      throw new StoreError(m("This exact file is already in your workspace."), "duplicate");
    }
    write(wsKey(userId), { ...ws, documents: [doc, ...ws.documents.filter((d) => d.id !== doc.id)] });
  }

  removeDocument(userId: string, docId: string) {
    // Same as the database: notes made from a document go when it is deleted for good.
    write(aiKey(userId), read<AiOutput[]>(aiKey(userId), []).filter((o) => o.documentId !== docId));
    return this.update(userId, (ws) => ({ ...ws, documents: ws.documents.filter((d) => d.id !== docId) }));
  }

  async saveFolder(userId: string, folder: Folder): Promise<void> {
    const ws = await this.loadWorkspace(userId);
    const clash = ws.folders.some(
      (f) => f.id !== folder.id && f.subjectId === folder.subjectId && f.name.toLowerCase() === folder.name.toLowerCase(),
    );
    if (clash) throw new StoreError(`A folder called “${folder.name}” already exists here.`);
    write(wsKey(userId), { ...ws, folders: [...ws.folders.filter((f) => f.id !== folder.id), folder] });
  }

  removeFolder(userId: string, folderId: string) {
    return this.update(userId, (ws) => ({
      ...ws,
      folders: ws.folders.filter((f) => f.id !== folderId),
      documents: ws.documents.map((d) => (d.folderId === folderId ? { ...d, folderId: null } : d)),
    }));
  }

  async listAiOutputs(userId: string): Promise<AiOutput[]> {
    return read<AiOutput[]>(aiKey(userId), []);
  }

  async saveAiOutput(userId: string, output: AiOutput): Promise<void> {
    write(aiKey(userId), [output, ...read<AiOutput[]>(aiKey(userId), []).filter((o) => o.id !== output.id)]);
  }

  async removeAiOutput(userId: string, outputId: string): Promise<void> {
    write(aiKey(userId), read<AiOutput[]>(aiKey(userId), []).filter((o) => o.id !== outputId));
  }

  /** Demo mode has no AI service, so there is nothing to meter. */
  async getCredits(): Promise<Credits | null> {
    return null;
  }

  async deleteAccount(userId: string): Promise<void> {
    await files("readwrite", (s) => s.delete(IDBKeyRange.bound(`${userId}/`, `${userId}/\uffff`)));
    write(
      USERS_KEY,
      read<DemoUser[]>(USERS_KEY, []).filter((u) => u.id !== userId),
    );
    localStorage.removeItem(wsKey(userId));
    localStorage.removeItem(aiKey(userId));
    localStorage.removeItem(SESSION_KEY);
    this.emit(null);
  }
}

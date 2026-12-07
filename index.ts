import { DEMO_MODE } from "@/lib/env";
import { getSupabase } from "@/lib/supabase/client";
import type { AiOutput, Credits } from "@/lib/ai/shared";
import type { AcademicYear, Doc, Folder, Profile, Session, Subject, Task, Workspace } from "@/lib/types";
import { LocalStore } from "./local";
import { SupabaseStore } from "./supabase";

export { StoreError } from "./errors";

/**
 * The single seam between the interface and where data lives.
 *
 * Two implementations exist:
 *  - SupabaseStore: real accounts, Postgres with row-level security, private storage.
 *  - LocalStore: demo mode, everything stays in this browser.
 *
 * Screens never import either directly; they call `getStore()`.
 */
export interface Store {
  readonly mode: "demo" | "supabase";

  getSession(): Promise<Session | null>;
  onAuthChange(callback: (session: Session | null) => void): () => void;
  signUp(input: { email: string; password: string; name: string }): Promise<{ session: Session | null }>;
  signIn(input: { email: string; password: string }): Promise<Session>;
  signOut(): Promise<void>;

  loadWorkspace(userId: string): Promise<Workspace>;
  saveProfile(userId: string, profile: Profile): Promise<void>;
  saveYear(userId: string, year: AcademicYear): Promise<void>;
  saveSubjects(userId: string, subjects: Subject[]): Promise<void>;
  /** Deletes the subject and its folders; its documents return to "To file". */
  removeSubject(userId: string, subjectId: string): Promise<void>;
  saveTask(userId: string, task: Task): Promise<void>;
  removeTask(userId: string, taskId: string): Promise<void>;

  /** Stores a file privately. Never overwrites: an existing path is an error. */
  putFile(path: string, file: Blob, contentType: string): Promise<void>;
  removeFiles(paths: string[]): Promise<void>;
  /** Short-lived links to private files, keyed by path. Missing files are left out. */
  fileUrls(paths: string[]): Promise<Record<string, string>>;
  saveDocument(userId: string, doc: Doc): Promise<void>;
  /** Removes the record only; callers remove the files first. */
  removeDocument(userId: string, docId: string): Promise<void>;
  saveFolder(userId: string, folder: Folder): Promise<void>;
  /** Deletes the folder; its documents stay in the subject. */
  removeFolder(userId: string, folderId: string): Promise<void>;

  /** Saved AI output (summaries, quizzes, examples, text reviews), newest first. */
  listAiOutputs(userId: string): Promise<AiOutput[]>;
  saveAiOutput(userId: string, output: AiOutput): Promise<void>;
  removeAiOutput(userId: string, outputId: string): Promise<void>;
  /** The AI credit balance, or null where credits don't exist (demo mode). */
  getCredits(userId: string): Promise<Credits | null>;

  /** Removes the account, every stored file and everything else stored for it. */
  deleteAccount(userId: string): Promise<void>;
}

let store: Store | null = null;

export function getStore(): Store {
  if (!store) store = DEMO_MODE ? new LocalStore() : new SupabaseStore(getSupabase);
  return store;
}

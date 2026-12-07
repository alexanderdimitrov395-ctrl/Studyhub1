import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { AiOutput, Credits } from "../ai/shared";
import type { AcademicYear, Doc, Folder, Profile, Session, Subject, Task, Workspace } from "../types";
import { m } from "../mark";
import { StoreError } from "./errors";
import type { Store } from "./index";

/**
 * Production store. Every table has row-level security keyed on auth.uid()
 * and the storage bucket is private with per-student folders (see
 * supabase/migrations), so the publishable key used here can only ever reach
 * the signed-in student's own rows and files.
 *
 * The client is injected so the same code runs in the browser and in the
 * live self-test (scripts/live-selftest).
 */
type Row = Record<string, unknown>;
const BUCKET = "documents";

const toSession = (user: User): Session => ({
  userId: user.id,
  email: user.email ?? "",
  name: (user.user_metadata?.display_name as string | undefined) ?? "",
});

function check(action: string, error: { message: string; code?: string } | null): void {
  if (!error) return;
  if (error.code === "23505" && error.message.includes("documents_no_duplicates")) {
    throw new StoreError(m("This exact file is already in your workspace."), "duplicate");
  }
  throw new StoreError(`Couldn't ${action}: ${error.message}`);
}

/** Supabase answers in English; these are the cases a student actually meets. */
const AUTH_MESSAGES: Record<string, string> = {
  "Invalid login credentials": m("Email or password is incorrect."),
  "Email not confirmed": m("Confirm your email first. The link is in the message we sent you."),
  "User already registered": m("An account with this email already exists. Log in instead."),
};

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);

const rowToProfile = (r: Row): Profile => ({
  displayName: str(r.display_name),
  country: str(r.country),
  institution: str(r.institution_name),
  educationType: str(r.education_type, "other") as Profile["educationType"],
  educationTypeLabel: str(r.education_type_label),
  educationSystem: str(r.education_system),
  level: str(r.level),
  classLabel: str(r.class_label),
  degree: str(r.degree),
  faculty: str(r.faculty),
  major: str(r.major),
  currentTerm: str(r.current_term),
  language: str(r.language, "en"),
  explanationLevel: str(r.explanation_level, "standard") as Profile["explanationLevel"],
  onboardedAt: (r.onboarded_at as string | null) ?? null,
});

const rowToYear = (r: Row): AcademicYear => ({
  id: str(r.id),
  label: str(r.label),
  startsOn: str(r.starts_on),
  endsOn: str(r.ends_on),
  terms: (r.terms as string[]) ?? [],
  isCurrent: Boolean(r.is_current),
});

const rowToSubject = (r: Row): Subject => ({
  id: str(r.id),
  name: str(r.name),
  kind: str(r.kind, "subject") as Subject["kind"],
  color: str(r.color),
  academicYearId: str(r.academic_year_id),
  createdAt: str(r.created_at),
});

const rowToTask = (r: Row): Task => ({
  id: str(r.id),
  title: str(r.title),
  type: str(r.type, "other") as Task["type"],
  dueDate: str(r.due_date),
  subjectId: (r.subject_id as string | null) ?? null,
  done: Boolean(r.done),
  createdAt: str(r.created_at),
});

const rowToFolder = (r: Row): Folder => ({
  id: str(r.id),
  subjectId: str(r.subject_id),
  name: str(r.name),
  createdAt: str(r.created_at),
});

const rowToDoc = (r: Row): Doc => ({
  id: str(r.id),
  title: str(r.title),
  originalName: str(r.original_name),
  mimeType: str(r.mime_type),
  sizeBytes: Number(r.size_bytes ?? 0),
  contentHash: str(r.content_hash),
  storagePath: str(r.storage_path),
  thumbnailPath: (r.thumbnail_path as string | null) ?? null,
  subjectId: (r.subject_id as string | null) ?? null,
  folderId: (r.folder_id as string | null) ?? null,
  status: r.status === "ready" ? "ready" : "needs_confirmation",
  suggestedSubjectId: (r.suggested_subject_id as string | null) ?? null,
  suggestedFolderName: str(r.suggested_folder_name),
  filingConfidence: r.filing_confidence == null ? null : Number(r.filing_confidence),
  filingReason: str(r.filing_reason),
  filingMethod: (r.filing_method as Doc["filingMethod"]) ?? null,
  deletedAt: (r.deleted_at as string | null) ?? null,
  createdAt: str(r.created_at),
});

export class SupabaseStore implements Store {
  readonly mode = "supabase" as const;

  constructor(private readonly client: () => SupabaseClient) {}

  private get db(): SupabaseClient {
    return this.client();
  }

  async getSession(): Promise<Session | null> {
    const { data } = await this.db.auth.getSession();
    return data.session ? toSession(data.session.user) : null;
  }

  onAuthChange(callback: (session: Session | null) => void): () => void {
    const { data } = this.db.auth.onAuthStateChange((_event, session) => {
      callback(session ? toSession(session.user) : null);
    });
    return () => data.subscription.unsubscribe();
  }

  async signUp({ email, password, name }: { email: string; password: string; name: string }) {
    const origin = (globalThis as { location?: { origin?: string } }).location?.origin;
    const { data, error } = await this.db.auth.signUp({
      email,
      password,
      options: { data: { display_name: name.trim() }, emailRedirectTo: origin ? `${origin}/login` : undefined },
    });
    if (error) throw new StoreError(AUTH_MESSAGES[error.message] ?? error.message);
    // With email confirmation on, Supabase returns a user but no session.
    return { session: data.session ? toSession(data.session.user) : null };
  }

  async signIn({ email, password }: { email: string; password: string }): Promise<Session> {
    const { data, error } = await this.db.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw new StoreError(AUTH_MESSAGES[error?.message ?? ""] ?? error?.message ?? m("Email or password is incorrect."));
    return toSession(data.user);
  }

  async signOut(): Promise<void> {
    await this.db.auth.signOut();
  }

  async loadWorkspace(userId: string): Promise<Workspace> {
    const db = this.db;
    const [profile, years, subjects, tasks, folders, documents] = await Promise.all([
      db.from("profiles").select("*").eq("id", userId).maybeSingle(),
      db.from("academic_years").select("*").order("starts_on"),
      db.from("subjects").select("*").is("archived_at", null).order("created_at"),
      db.from("tasks").select("*").order("due_date"),
      db.from("folders").select("*").is("parent_folder_id", null).order("name"),
      db.from("documents").select("*").order("created_at", { ascending: false }),
    ]);
    for (const r of [profile, years, subjects, tasks, folders, documents]) check("load your workspace", r.error);
    return {
      profile: profile.data ? rowToProfile(profile.data) : null,
      years: (years.data ?? []).map(rowToYear),
      subjects: (subjects.data ?? []).map(rowToSubject),
      tasks: (tasks.data ?? []).map(rowToTask),
      folders: (folders.data ?? []).map(rowToFolder),
      documents: (documents.data ?? []).map(rowToDoc),
    };
  }

  async saveProfile(userId: string, p: Profile): Promise<void> {
    const { error } = await this.db.from("profiles").upsert({
      id: userId,
      display_name: p.displayName,
      country: p.country,
      institution_name: p.institution,
      education_type: p.educationType,
      education_type_label: p.educationTypeLabel,
      education_system: p.educationSystem,
      level: p.level,
      class_label: p.classLabel,
      degree: p.degree,
      faculty: p.faculty,
      major: p.major,
      current_term: p.currentTerm,
      language: p.language,
      explanation_level: p.explanationLevel,
      onboarded_at: p.onboardedAt,
    });
    check("save your profile", error);
  }

  async saveYear(userId: string, year: AcademicYear): Promise<void> {
    if (year.isCurrent) {
      const { error } = await this.db.from("academic_years").update({ is_current: false }).neq("id", year.id);
      check("save the academic year", error);
    }
    const { error } = await this.db.from("academic_years").upsert({
      id: year.id,
      user_id: userId,
      label: year.label,
      starts_on: year.startsOn,
      ends_on: year.endsOn,
      terms: year.terms,
      is_current: year.isCurrent,
    });
    check("save the academic year", error);
  }

  async saveSubjects(userId: string, subjects: Subject[]): Promise<void> {
    if (subjects.length === 0) return;
    const { error } = await this.db.from("subjects").upsert(
      subjects.map((s) => ({
        id: s.id,
        user_id: userId,
        name: s.name,
        kind: s.kind,
        color: s.color,
        academic_year_id: s.academicYearId,
        created_at: s.createdAt,
      })),
    );
    check("save your subjects", error);
  }

  async removeSubject(_userId: string, subjectId: string): Promise<void> {
    // Folders cascade; a database trigger sends the subject's documents back to "To file".
    const { error } = await this.db.from("subjects").delete().eq("id", subjectId);
    check("delete the subject", error);
  }

  async saveTask(userId: string, task: Task): Promise<void> {
    const { error } = await this.db.from("tasks").upsert({
      id: task.id,
      user_id: userId,
      title: task.title,
      type: task.type,
      due_date: task.dueDate,
      subject_id: task.subjectId,
      done: task.done,
      completed_at: task.done ? new Date().toISOString() : null,
      created_at: task.createdAt,
    });
    check("save the task", error);
  }

  async removeTask(_userId: string, taskId: string): Promise<void> {
    const { error } = await this.db.from("tasks").delete().eq("id", taskId);
    check("delete the task", error);
  }

  async putFile(path: string, file: Blob, contentType: string): Promise<void> {
    const { error } = await this.db.storage.from(BUCKET).upload(path, file, { contentType, upsert: false });
    if (error) throw new StoreError(`Upload failed: ${error.message}`);
  }

  async removeFiles(paths: string[]): Promise<void> {
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await this.db.storage.from(BUCKET).remove(paths.slice(i, i + 100));
      if (error) throw new StoreError(`Couldn't delete the stored file: ${error.message}`);
    }
  }

  async fileUrls(paths: string[]): Promise<Record<string, string>> {
    if (paths.length === 0) return {};
    const { data, error } = await this.db.storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (error) throw new StoreError(`Couldn't open the file: ${error.message}`);
    const urls: Record<string, string> = {};
    for (const item of data ?? []) if (item.path && item.signedUrl && !item.error) urls[item.path] = item.signedUrl;
    return urls;
  }

  async saveDocument(userId: string, d: Doc): Promise<void> {
    const { error } = await this.db.from("documents").upsert({
      id: d.id,
      user_id: userId,
      title: d.title,
      original_name: d.originalName,
      mime_type: d.mimeType,
      size_bytes: d.sizeBytes,
      content_hash: d.contentHash,
      storage_path: d.storagePath,
      thumbnail_path: d.thumbnailPath,
      subject_id: d.subjectId,
      folder_id: d.folderId,
      status: d.status,
      suggested_subject_id: d.suggestedSubjectId,
      suggested_folder_name: d.suggestedFolderName,
      filing_confidence: d.filingConfidence,
      filing_reason: d.filingReason,
      filing_method: d.filingMethod,
      filing_confirmed_by_user: d.filingMethod === "user",
      deleted_at: d.deletedAt,
      created_at: d.createdAt,
    });
    check("save the document", error);
  }

  async removeDocument(_userId: string, docId: string): Promise<void> {
    const { error } = await this.db.from("documents").delete().eq("id", docId);
    check("delete the document", error);
  }

  async saveFolder(userId: string, f: Folder): Promise<void> {
    const { error } = await this.db
      .from("folders")
      .upsert({ id: f.id, user_id: userId, subject_id: f.subjectId, name: f.name, created_at: f.createdAt });
    if (error?.code === "23505") throw new StoreError(`A folder called “${f.name}” already exists here.`);
    check("save the folder", error);
  }

  async removeFolder(_userId: string, folderId: string): Promise<void> {
    const { error } = await this.db.from("folders").delete().eq("id", folderId);
    check("delete the folder", error);
  }

  async listAiOutputs(): Promise<AiOutput[]> {
    const { data, error } = await this.db
      .from("ai_outputs")
      .select("id, document_id, kind, title, content, model, language, created_at")
      .order("created_at", { ascending: false })
      .limit(300);
    check("load your AI notes", error);
    return (data ?? []).map((r) => ({
      id: r.id,
      documentId: r.document_id,
      kind: r.kind,
      title: r.title,
      content: r.content,
      model: r.model,
      language: r.language,
      createdAt: r.created_at,
    }));
  }

  async saveAiOutput(userId: string, o: AiOutput): Promise<void> {
    const { error } = await this.db.from("ai_outputs").insert({
      id: o.id,
      user_id: userId,
      document_id: o.documentId,
      kind: o.kind,
      title: o.title,
      content: o.content,
      model: o.model,
      language: o.language,
      created_at: o.createdAt,
    });
    check("save the result", error);
  }

  async removeAiOutput(_userId: string, outputId: string): Promise<void> {
    const { error } = await this.db.from("ai_outputs").delete().eq("id", outputId);
    check("delete the result", error);
  }

  async getCredits(): Promise<Credits | null> {
    const { data, error } = await this.db.rpc("my_credits").single<{ plan: string; monthly: number; extra: number; allowance: number; renews_on: string }>();
    check("load your credits", error);
    return data ? { plan: data.plan, monthly: data.monthly, extra: data.extra, allowance: data.allowance, renewsOn: data.renews_on } : null;
  }

  async deleteAccount(): Promise<void> {
    // Files first: the database function removes rows, not stored objects.
    const { data, error } = await this.db.from("documents").select("storage_path, thumbnail_path");
    check("delete your account", error);
    const paths = (data ?? []).flatMap((r) => [r.storage_path, r.thumbnail_path]).filter((p): p is string => Boolean(p));
    await this.removeFiles(paths);
    const { error: rpcError } = await this.db.rpc("delete_my_account");
    check("delete your account", rpcError);
    await this.db.auth.signOut();
  }
}

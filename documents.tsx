"use client";

import { ExternalLink, FileText, FolderInput, Image as ImageIcon, MoreHorizontal, Pencil, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { StudyDialog } from "@/components/study";
import { Button, cn, Dialog, Field, Input, Select } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import { formatBytes, kindOf } from "@/lib/files";
import type { Doc } from "@/lib/types";
import { getLanguage, m, useT } from "@/lib/i18n";

const NEW_FOLDER = "__new__";

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(getLanguage(), { day: "numeric", month: "short", year: "numeric" });
}

/** Temporary links for private files. Fetched once per path and reused. */
export function useFileUrls(paths: (string | null)[]): Record<string, string> {
  const { fileUrls } = useWorkspace();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const requested = useRef(new Set<string>());
  const key = paths.filter(Boolean).join("|");
  useEffect(() => {
    const missing = key.split("|").filter((p) => p && !requested.current.has(p));
    if (missing.length === 0) return;
    missing.forEach((p) => requested.current.add(p));
    let active = true;
    fileUrls(missing).then(
      (found) => active && setUrls((current) => ({ ...current, ...found })),
      () => missing.forEach((p) => requested.current.delete(p)),
    );
    return () => {
      active = false;
    };
  }, [key, fileUrls]);
  return urls;
}

export function DocThumb({ doc, url, className }: { doc: Doc; url?: string; className?: string }) {
  const Icon = kindOf(doc.mimeType) === "pdf" ? FileText : ImageIcon;
  return (
    <span className={cn("flex items-center justify-center overflow-hidden bg-surface-2 text-faint", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, short-lived URL; the image optimizer must not cache it
        <img src={url} alt="" loading="lazy" className="size-full object-cover object-top" />
      ) : (
        <Icon className="size-6" aria-hidden />
      )}
    </span>
  );
}

/* ----------------------------------- Menu --------------------------------- */

export function Menu({ label, items }: { label: string; items: { label: string; icon: typeof Pencil; onSelect: () => void; danger?: boolean }[] }) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <MoreHorizontal className="size-[18px]" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-44 animate-pop rounded-xl border border-line bg-surface p-1 shadow-pop">
          {items.map(({ label: itemLabel, icon: Icon, onSelect, danger }) => (
            <button
              key={tr(itemLabel)}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSelect();
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-surface-2",
                danger ? "text-danger" : "text-ink",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {tr(itemLabel)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Filing dialog ------------------------------ */

/** Confirms a suggested place or moves a document: pick a subject, then a folder. */
export function FilingDialog({ doc, mode, onClose }: { doc: Doc; mode: "confirm" | "move"; onClose: () => void }) {
  const tr = useT();
  const { subjects, workspace, fileDocument } = useWorkspace();
  const initialSubject = doc.subjectId ?? doc.suggestedSubjectId ?? "";
  const [subjectId, setSubjectId] = useState(subjects.some((s) => s.id === initialSubject) ? initialSubject : "");
  const folders = workspace.folders.filter((f) => f.subjectId === subjectId);
  const suggestedFolder = workspace.folders.find((f) => f.subjectId === initialSubject && f.name === doc.suggestedFolderName);
  const [folderId, setFolderId] = useState(doc.folderId ?? suggestedFolder?.id ?? "");
  const [newFolder, setNewFolder] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const course = subjects[0]?.kind === "course";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!subjectId) return setError(tr(course ? "Choose a course." : "Choose a subject."));
    if (folderId === NEW_FOLDER && !newFolder.trim()) return setError("Name the new folder.");
    setSaving(true);
    const choice = folderId === NEW_FOLDER ? { newName: newFolder } : { id: folderId || null };
    const ok = await fileDocument(doc.id, subjectId, choice, mode === "confirm" ? "Filed in" : "Moved to");
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={mode === "confirm" ? tr("Where does this belong?") : tr("Move document")}
      description={mode === "confirm" && doc.filingReason ? doc.filingReason : doc.title}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label={course ? tr("Course") : tr("Subject")}>
          {(f) => (
            <Select
              {...f}
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value);
                setFolderId("");
                setError("");
              }}
            >
              <option value="">{tr("Choose…")}</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.id === doc.suggestedSubjectId ? ` (${tr("suggested")})` : ""}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={tr("Folder")} optional>
          {(f) => (
            <Select {...f} value={folderId} onChange={(e) => setFolderId(e.target.value)} disabled={!subjectId}>
              <option value="">{tr("No folder")}</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
              <option value={NEW_FOLDER}>{tr("New folder…")}</option>
            </Select>
          )}
        </Field>
        {folderId === NEW_FOLDER && (
          <Field label={tr("New folder name")} hint={tr("For example a topic: Algebra, World War II.")}>
            {(f) => <Input {...f} value={newFolder} onChange={(e) => setNewFolder(e.target.value)} autoFocus />}
          </Field>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {tr(error)}
          </p>
        )}
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {tr("Cancel")}
          </Button>
          <Button type="submit" loading={saving}>
            {mode === "confirm" ? tr("File document") : tr("Move")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function RenameDialog({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const tr = useT();
  const { renameDocument } = useWorkspace();
  const [title, setTitle] = useState(doc.title);
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open onClose={onClose} title={tr("Rename document")} description={tr("The original file keeps its own name.")}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          const ok = await renameDocument(doc.id, title);
          setSaving(false);
          if (ok) onClose();
        }}
      >
        <Field label={tr("Name")}>{(f) => <Input {...f} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />}</Field>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {tr("Cancel")}
          </Button>
          <Button type="submit" loading={saving} disabled={!title.trim()}>
            {tr("Rename")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/* ---------------------------------- Viewer -------------------------------- */

function Viewer({ doc, onClose, onAction }: { doc: Doc; onClose: () => void; onAction: (kind: "study" | "rename" | "move" | "trash") => void }) {
  const tr = useT();
  const { workspace } = useWorkspace();
  const url = useFileUrls([doc.storagePath])[doc.storagePath];
  const subject = workspace.subjects.find((s) => s.id === doc.subjectId);
  const folder = workspace.folders.find((f) => f.id === doc.folderId);
  const place = [subject?.name ?? tr("To file"), folder?.name].filter(Boolean).join(" / ");
  const isPdf = kindOf(doc.mimeType) === "pdf";
  const heic = doc.mimeType === "image/heic" || doc.mimeType === "image/heif";

  return (
    <Dialog open onClose={onClose} wide title={doc.title} description={tr("{place}. Uploaded {date}, {size}.", { place, date: formatDate(doc.createdAt), size: formatBytes(doc.sizeBytes) })}>
      <div className="flex min-h-[240px] items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2">
        {!url ? (
          <div className="skeleton h-[50dvh] w-full" role="status" aria-label={tr("Loading the original")} />
        ) : isPdf ? (
          <iframe src={url} title={doc.title} className="h-[60dvh] w-full" />
        ) : heic ? (
          <p className="max-w-xs p-8 text-center text-sm text-muted">{tr("This browser can't display HEIC photos. Open the original to view it.")}</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- private, short-lived URL
          <img src={url} alt={doc.title} className="max-h-[60dvh] w-auto max-w-full object-contain" />
        )}
      </div>
      <p className="mt-3 text-[13px] text-muted">
        {tr("This is your original file ({name}), stored exactly as uploaded. Notes and summaries are kept separately and never replace it.", { name: doc.originalName })}
      </p>
      <div className="mt-5 flex flex-wrap justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onAction("study")}>
            <Sparkles className="size-3.5" aria-hidden />
            {tr("Study with AI")}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onAction("rename")}>
            <Pencil className="size-3.5" aria-hidden />
            {tr("Rename")}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onAction("move")}>
            <FolderInput className="size-3.5" aria-hidden />
            {doc.status === "ready" ? tr("Move") : tr("File")}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onAction("trash")}>
            <Trash2 className="size-3.5" aria-hidden />
            {tr("Move to trash")}
          </Button>
        </div>
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-2 rounded-[10px] border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-2"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            {tr("Open original")}
          </a>
        )}
      </div>
    </Dialog>
  );
}

/* ------------------------------ Document views ----------------------------- */

type Action = { doc: Doc; kind: "view" | "study" | "rename" | "move" } | null;

/** Owns the dialogs for a set of documents and hands each one an `open` function. */
export function DocumentActions({ docs, children }: { docs: Doc[]; children: (api: { open: (doc: Doc, kind?: "view" | "rename" | "move") => void; menuFor: (doc: Doc) => ReactNode; thumbs: Record<string, string> }) => ReactNode }) {
  const tr = useT();
  const { trashDocument } = useWorkspace();
  const [action, setAction] = useState<Action>(null);
  const thumbs = useFileUrls(docs.map((d) => d.thumbnailPath));
  // Always act on the newest version of the document (it may have been renamed meanwhile).
  const current = action && docs.find((d) => d.id === action.doc.id);
  const api = useMemo(
    () => ({
      open: (doc: Doc, kind: "view" | "rename" | "move" = "view") => setAction({ doc, kind }),
      menuFor: (doc: Doc) => (
        <Menu
          label={tr("Actions for {name}", { name: doc.title })}
          items={[
            { label: m("Study with AI"), icon: Sparkles, onSelect: () => setAction({ doc, kind: "study" }) },
            { label: m("Rename"), icon: Pencil, onSelect: () => setAction({ doc, kind: "rename" }) },
            { label: doc.status === "ready" ? m("Move") : m("File"), icon: FolderInput, onSelect: () => setAction({ doc, kind: "move" }) },
            { label: m("Move to trash"), icon: Trash2, onSelect: () => trashDocument(doc.id), danger: true },
          ]}
        />
      ),
      thumbs,
    }),
    [thumbs, trashDocument, tr],
  );
  const close = () => setAction(null);
  return (
    <>
      {children(api)}
      {current && action?.kind === "view" && (
        <Viewer
          key={current.id}
          doc={current}
          onClose={close}
          onAction={(kind) => {
            if (kind === "trash") {
              close();
              trashDocument(current.id);
            } else setAction({ doc: current, kind });
          }}
        />
      )}
      {current && action?.kind === "study" && <StudyDialog key={current.id} doc={current} onClose={close} />}
      {current && action?.kind === "rename" && <RenameDialog key={current.id} doc={current} onClose={close} />}
      {current && action?.kind === "move" && (
        <FilingDialog key={current.id} doc={current} mode={current.status === "ready" ? "move" : "confirm"} onClose={close} />
      )}
    </>
  );
}

export function DocumentGrid({ docs }: { docs: Doc[] }) {
  const tr = useT();
  const { workspace } = useWorkspace();
  return (
    <DocumentActions docs={docs}>
      {({ open, menuFor, thumbs }) => (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {docs.map((doc) => {
            const folder = workspace.folders.find((f) => f.id === doc.folderId);
            return (
              <li key={doc.id} className="group relative flex flex-col rounded-2xl border border-line bg-surface shadow-card transition-colors hover:border-line-strong">
                <button type="button" onClick={() => open(doc)} className="flex flex-col text-left" aria-label={tr("Open {name}", { name: doc.title })}>
                  <DocThumb doc={doc} url={doc.thumbnailPath ? thumbs[doc.thumbnailPath] : undefined} className="aspect-[4/3] w-full rounded-t-2xl border-b border-line" />
                  <span className="block w-full px-3.5 pb-3 pt-3">
                    <span className="block truncate pr-7 text-sm font-medium text-ink">{doc.title}</span>
                    <span className="mt-0.5 block truncate pr-7 text-xs text-muted">{folder ? `${folder.name}, ` : ""}{formatDate(doc.createdAt)}</span>
                  </span>
                </button>
                <div className="absolute bottom-2 right-1.5">{menuFor(doc)}</div>
              </li>
            );
          })}
        </ul>
      )}
    </DocumentActions>
  );
}

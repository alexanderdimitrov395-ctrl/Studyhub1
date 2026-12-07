"use client";

import { Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatDate } from "@/components/documents";
import { CreditsNote, ReviewView, useStudy } from "@/components/study";
import { Button, Card, Field, Input } from "@/components/ui";
import { CREDIT_COST, REVIEW_MAX_CHARS, type ReviewContent } from "@/lib/ai/shared";
import { useT } from "@/lib/i18n";

const MIN_CHARS = 20;

/** The student pastes a text; the AI corrects it and explains every change. */
export default function TextCheckPage() {
  const tr = useT();
  const { outputs, create, remove } = useStudy();
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const reviews = outputs.filter((o) => o.kind === "review");
  const open = reviews.find((o) => o.id === openId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (trimmed.length < MIN_CHARS) return setError(tr("Write or paste at least a sentence or two."));
    setError("");
    setBusy(true);
    const title = note.trim() || trimmed.slice(0, 60);
    const output = await create("review", null, { text: trimmed, note: note.trim() }, title);
    setBusy(false);
    if (output) {
      setOpenId(output.id);
      setText("");
      setNote("");
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-2xl font-semibold">{tr("Text check")}</h1>
        <p className="mt-2 max-w-2xl text-muted">
          {tr("Paste an essay, a summary or a text in a foreign language. The AI corrects it, explains every change and keeps your original next to it.")}
        </p>
      </header>

      <Card className="p-5 sm:p-6">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <Field label={tr("Your text")} error={error} hint={tr("{n} of {max} characters", { n: text.length, max: REVIEW_MAX_CHARS })}>
            {(f) => (
              <textarea
                {...f}
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={10}
                maxLength={REVIEW_MAX_CHARS}
                className="w-full rounded-[10px] border border-line-strong bg-surface px-3.5 py-3 text-[15px] leading-relaxed outline-none placeholder:text-faint focus:border-accent"
              />
            )}
          </Field>
          <Field label={tr("What is it for?")} optional hint={tr("For example: French homework, a letter to a friend, 150 words.")}>
            {(f) => <Input {...f} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />}
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CreditsNote />
            <Button type="submit" loading={busy}>
              {tr("Check my text")}
              <span className="font-normal opacity-80">· {tr("{n} credits", { n: CREDIT_COST.review })}</span>
            </Button>
          </div>
          {busy && (
            <p role="status" className="text-sm text-muted">
              {tr("The AI is reading your text. This can take up to a minute.")}
            </p>
          )}
        </form>
      </Card>

      {open && (
        <Card className="p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 className="text-lg font-semibold">{open.title}</h2>
            <Button variant="ghost" size="sm" onClick={() => setOpenId(null)}>
              {tr("Close")}
            </Button>
          </div>
          <ReviewView content={open.content as ReviewContent} />
        </Card>
      )}

      {reviews.length > 0 && (
        <section aria-labelledby="past-checks">
          <h2 id="past-checks" className="text-lg font-semibold">
            {tr("Earlier checks")}
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {reviews.map((review) => (
              <li key={review.id} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3">
                <button type="button" onClick={() => setOpenId(review.id)} className="min-w-0 flex-1 text-left" aria-current={review.id === openId || undefined}>
                  <span className="block truncate text-sm font-medium">{review.title}</span>
                  <span className="block text-xs text-muted">
                    {formatDate(review.createdAt)} · {tr("Corrections: {n}", { n: (review.content as ReviewContent).corrections.length })}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => remove(review.id)}
                  aria-label={tr("Delete check {name}", { name: review.title })}
                  className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-2 hover:text-danger"
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

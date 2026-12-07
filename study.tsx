"use client";

import { Check, Copy, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth, useToast } from "@/components/providers";
import { Button, Chip, cn, Dialog } from "@/components/ui";
import { useWorkspace } from "@/components/workspace";
import {
  CREDIT_COST,
  type AiAction,
  type AiContent,
  type AiErrorCode,
  type AiKind,
  type AiOutput,
  type Credits,
  type ExamplesContent,
  type GradeResult,
  type QuizContent,
  type QuizQuestion,
  type ReviewContent,
  type SummaryContent,
} from "@/lib/ai/shared";
import { getLanguage, m, useT } from "@/lib/i18n";
import type { Doc } from "@/lib/types";

/* --------------------------------- Messages -------------------------------- */

const ERRORS: Record<AiErrorCode, string> = {
  demo: m("The AI isn't available in demo mode. It needs real accounts."),
  no_key: m("The AI isn't switched on yet. An AI key still has to be added to the site."),
  signin: m("Log in again to use the AI."),
  no_credits: m("You don't have enough credits for this. Monthly credits refill at the start of next month."),
  too_large: m("This file is too large for the AI. The limit is 15 MB."),
  unsupported: m("The AI can't read this file type yet. Upload it as a PDF, JPG or PNG."),
  not_found: m("This document couldn't be found."),
  ai_failed: m("The AI didn't give a usable answer, so no credits were used. Try again."),
  invalid: m("That request wasn't valid."),
};

/* --------------------------------- Provider -------------------------------- */

type AiResult<T> = { ok: true; content: T; model: string } | { ok: false; code: AiErrorCode };

interface StudyContextValue {
  outputs: AiOutput[];
  /** Null while loading and in demo mode. */
  credits: Credits | null;
  /** Asks the AI. Shows the reason as a message when it fails. */
  ask<T>(action: AiAction, payload: Record<string, unknown>): Promise<T | null>;
  /** Asks the AI for a piece of study material and saves it. */
  create(kind: AiKind, doc: Doc | null, payload: Record<string, unknown>, title: string): Promise<AiOutput | null>;
  remove(id: string): Promise<void>;
}

const StudyContext = createContext<StudyContextValue | null>(null);

export function useStudy(): StudyContextValue {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error("useStudy must be used inside StudyProvider");
  return ctx;
}

export function StudyProvider({ children }: { children: ReactNode }) {
  const tr = useT();
  const { store } = useAuth();
  const { session } = useWorkspace();
  const toast = useToast();
  const userId = session.userId;
  // Tagged with its owner so one account never sees another's notes.
  const [loaded, setLoaded] = useState<{ userId: string; outputs: AiOutput[]; credits: Credits | null } | null>(null);
  const mine = loaded?.userId === userId ? loaded : null;

  useEffect(() => {
    let active = true;
    Promise.all([store.listAiOutputs(userId).catch(() => []), store.getCredits(userId).catch(() => null)]).then(
      ([outputs, credits]) => active && setLoaded({ userId, outputs, credits }),
    );
    return () => {
      active = false;
    };
  }, [userId, store]);

  const request = useCallback(async <T,>(action: AiAction, payload: Record<string, unknown>): Promise<AiResult<T>> => {
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, language: getLanguage(), ...payload }),
      });
      const data = (await response.json().catch(() => null)) as { content?: T; model?: string; code?: AiErrorCode } | null;
      if (!response.ok || !data?.content) return { ok: false, code: data?.code && data.code in ERRORS ? data.code : "ai_failed" };
      return { ok: true, content: data.content, model: data.model ?? "" };
    } catch {
      return { ok: false, code: "ai_failed" };
    }
  }, []);

  const value = useMemo<StudyContextValue>(() => {
    const refreshCredits = () =>
      store.getCredits(userId).then(
        (credits) => setLoaded((s) => (s && s.userId === userId ? { ...s, credits } : s)),
        () => {},
      );
    return {
      outputs: mine?.outputs ?? [],
      credits: mine?.credits ?? null,

      async ask<T>(action: AiAction, payload: Record<string, unknown>) {
        const result = await request<T>(action, payload);
        if (!result.ok) {
          toast(tr(ERRORS[result.code]), "error");
          return null;
        }
        void refreshCredits();
        return result.content;
      },

      async create(kind, doc, payload, title) {
        const result = await request<AiContent>(kind, { ...payload, docId: doc?.id });
        if (!result.ok) {
          toast(tr(ERRORS[result.code]), "error");
          return null;
        }
        void refreshCredits();
        const output: AiOutput = {
          id: crypto.randomUUID(),
          documentId: doc?.id ?? null,
          kind,
          title,
          content: result.content,
          model: result.model,
          language: getLanguage(),
          createdAt: new Date().toISOString(),
        };
        try {
          await store.saveAiOutput(userId, output);
        } catch {
          toast(tr("The result is shown here but couldn't be saved. Copy what you need before closing."), "error");
        }
        setLoaded((s) => (s && s.userId === userId ? { ...s, outputs: [output, ...s.outputs] } : s));
        return output;
      },

      async remove(id) {
        try {
          await store.removeAiOutput(userId, id);
          setLoaded((s) => (s && s.userId === userId ? { ...s, outputs: s.outputs.filter((o) => o.id !== id) } : s));
        } catch (err) {
          toast(err instanceof Error ? err.message : tr("That didn't save. Try again."), "error");
        }
      },
    };
  }, [mine, request, store, toast, tr, userId]);

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

/* --------------------------------- Credits --------------------------------- */

export function CreditsNote({ className }: { className?: string }) {
  const tr = useT();
  const { credits } = useStudy();
  if (!credits) return null;
  const date = new Date(`${credits.renewsOn}T00:00:00`).toLocaleDateString(getLanguage(), { day: "numeric", month: "long" });
  return (
    <p className={cn("text-xs text-muted", className)}>
      <span className="font-medium text-ink">{tr("AI credits: {n}", { n: credits.monthly + credits.extra })}</span>
      {" · "}
      {tr("refill on {date}", { date })}
    </p>
  );
}

function CreateButton({ label, cost, loading, onClick, variant = "primary" }: { label: string; cost: number; loading: boolean; onClick: () => void; variant?: "primary" | "secondary" }) {
  const tr = useT();
  return (
    <Button onClick={onClick} loading={loading} variant={variant}>
      {!loading && <Sparkles className="size-4" aria-hidden />}
      {label}
      <span className="font-normal opacity-80">· {tr("{n} credits", { n: cost })}</span>
    </Button>
  );
}

function Working() {
  const tr = useT();
  return (
    <div role="status" className="flex flex-col gap-3 py-2">
      <p className="text-sm text-muted">{tr("The AI is reading your document. This can take up to a minute.")}</p>
      <div className="skeleton h-4 w-11/12 rounded" />
      <div className="skeleton h-4 w-9/12 rounded" />
      <div className="skeleton h-4 w-10/12 rounded" />
    </div>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h3 className="mb-2 mt-6 text-sm font-semibold text-ink first:mt-0">{children}</h3>;

/* --------------------------------- Summary --------------------------------- */

function SummaryView({ content }: { content: SummaryContent }) {
  const tr = useT();
  return (
    <div className="text-[15px] leading-relaxed">
      {content.overview && <p>{content.overview}</p>}
      {content.keyPoints.length > 0 && (
        <>
          <Heading>{tr("Key points")}</Heading>
          <ul className="list-disc space-y-1.5 pl-5">
            {content.keyPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </>
      )}
      {content.terms.length > 0 && (
        <>
          <Heading>{tr("Terms")}</Heading>
          <dl className="space-y-2">
            {content.terms.map((t) => (
              <div key={t.term}>
                <dt className="inline font-medium">{t.term}: </dt>
                <dd className="inline text-muted">{t.meaning}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {content.facts.length > 0 && (
        <>
          <Heading>{tr("Worth memorizing")}</Heading>
          <ul className="list-disc space-y-1.5 pl-5">
            {content.facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </>
      )}
      {content.unreadable && (
        <p className="mt-6 rounded-xl bg-warn-soft px-4 py-3 text-sm">
          <span className="font-medium">{tr("Not readable:")}</span> {content.unreadable}
        </p>
      )}
    </div>
  );
}

/* ----------------------------------- Quiz ---------------------------------- */

type Verdict = "correct" | "partly" | "incorrect";

function QuizView({ content }: { content: QuizContent }) {
  const tr = useT();
  const { ask } = useStudy();
  // Questions answered wrongly come back once at the end.
  const [queue, setQueue] = useState<{ q: QuizQuestion; retry: boolean }[]>(() => content.questions.map((q) => ({ q, retry: false })));
  const [position, setPosition] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [answer, setAnswer] = useState("");
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [feedback, setFeedback] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [firstTryRight, setFirstTryRight] = useState(0);

  const total = content.questions.length;
  const current = queue[position];

  function restart() {
    setQueue(content.questions.map((q) => ({ q, retry: false })));
    setPosition(0);
    setFirstTryRight(0);
    reset();
  }
  function reset() {
    setPicked(null);
    setAnswer("");
    setVerdict(null);
    setFeedback("");
    setRevealed(false);
  }
  function settle(result: Verdict) {
    setVerdict(result);
    if (result === "correct" && !current.retry) setFirstTryRight((n) => n + 1);
    if (result !== "correct" && !current.retry) setQueue((items) => [...items, { q: current.q, retry: true }]);
  }
  async function grade() {
    setChecking(true);
    const result = await ask<GradeResult>("grade", { question: current.q.question, modelAnswer: current.q.modelAnswer, answer });
    setChecking(false);
    if (!result) return;
    setFeedback(result.feedback);
    settle(result.verdict);
  }

  if (!current) {
    return (
      <div className="py-4 text-center">
        <p className="text-2xl font-semibold">{tr("{right} of {total} right first time", { right: firstTryRight, total })}</p>
        <p className="mt-2 text-sm text-muted">
          {firstTryRight === total ? tr("Everything correct. You know this document.") : tr("The questions you missed came back at the end. Run it again in a few days to make it stick.")}
        </p>
        <Button variant="secondary" className="mt-6" onClick={restart}>
          <RotateCcw className="size-4" aria-hidden />
          {tr("Start again")}
        </Button>
      </div>
    );
  }

  const q = current.q;
  const done = verdict !== null;
  const tone = verdict === "correct" ? "bg-success-soft" : verdict === "partly" ? "bg-warn-soft" : "bg-danger-soft";
  return (
    <div>
      <p className="text-xs font-medium text-muted">
        {current.retry ? tr("Once more: a question you missed") : tr("Question {n} of {total}", { n: position + 1, total })}
      </p>
      <p className="mt-2 text-[17px] font-medium leading-snug">{q.question}</p>

      {q.type === "choice" ? (
        <div className="mt-4 flex flex-col gap-2">
          {q.options.map((option, i) => {
            const right = done && i === q.correctIndex;
            const wrong = done && i === picked && i !== q.correctIndex;
            return (
              <button
                key={option}
                type="button"
                disabled={done}
                aria-pressed={picked === i}
                onClick={() => {
                  setPicked(i);
                  settle(i === q.correctIndex ? "correct" : "incorrect");
                }}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-[15px] transition-colors",
                  right ? "border-success bg-success-soft" : wrong ? "border-danger bg-danger-soft" : "border-line-strong bg-surface",
                  !done && "hover:border-accent/60",
                )}
              >
                {option}
                {right && <Check className="size-4 shrink-0 text-success" aria-label={tr("Correct answer")} />}
                {wrong && <X className="size-4 shrink-0 text-danger" aria-label={tr("Your answer")} />}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="mt-4">
          <label htmlFor="quiz-answer" className="sr-only">
            {tr("Your answer")}
          </label>
          <textarea
            id="quiz-answer"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            disabled={done || revealed}
            rows={4}
            maxLength={2000}
            placeholder={tr("Write your answer in your own words.")}
            className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-[15px] outline-none placeholder:text-faint focus:border-accent"
          />
          {!done && !revealed && (
            <div className="mt-3 flex flex-wrap gap-2">
              <CreateButton label={tr("Check my answer")} cost={CREDIT_COST.grade} loading={checking} onClick={grade} />
              <Button variant="ghost" onClick={() => setRevealed(true)} disabled={checking}>
                {tr("Show the model answer")}
              </Button>
            </div>
          )}
          {revealed && !done && (
            <div className="mt-4">
              <p className="rounded-xl bg-surface-2 px-4 py-3 text-[15px]">{q.modelAnswer}</p>
              <p className="mt-3 text-sm text-muted">{tr("Compare honestly. Was your answer right?")}</p>
              <div className="mt-2 flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => settle("correct")}>
                  {tr("I had it right")}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => settle("incorrect")}>
                  {tr("I missed it")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {done && (
        <div className={cn("mt-4 rounded-xl px-4 py-3 text-[15px]", tone)} role="status">
          <p className="font-medium">{verdict === "correct" ? tr("Correct") : verdict === "partly" ? tr("Partly right") : tr("Not right yet")}</p>
          {feedback && <p className="mt-1">{feedback}</p>}
          {q.type === "open" && !revealed && (
            <p className="mt-2">
              <span className="font-medium">{tr("Model answer:")}</span> {q.modelAnswer}
            </p>
          )}
          {q.explanation && <p className="mt-2 text-muted">{q.explanation}</p>}
        </div>
      )}
      {done && (
        <div className="mt-4 flex justify-end">
          <Button
            onClick={() => {
              setPosition((n) => n + 1);
              reset();
            }}
          >
            {position + 1 < queue.length ? tr("Next question") : tr("See result")}
          </Button>
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Examples -------------------------------- */

function ExamplesView({ content }: { content: ExamplesContent }) {
  return (
    <ol className="flex flex-col gap-6">
      {content.examples.map((example, i) => (
        <li key={example.title} className="rounded-2xl border border-line p-5">
          <h3 className="font-semibold">
            {i + 1}. {example.title}
          </h3>
          {example.svg && (
            <figure className="mt-4">
              {/* A data URL in <img> shows the drawing without running anything inside it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(example.svg)}`}
                alt={example.caption}
                className="mx-auto w-full max-w-[460px] rounded-xl border border-line bg-white"
              />
              {example.caption && <figcaption className="mt-2 text-center text-xs text-muted">{example.caption}</figcaption>}
            </figure>
          )}
          {example.explanation && <p className="mt-4 text-[15px] leading-relaxed">{example.explanation}</p>}
          {example.steps.length > 0 && (
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed">
              {example.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
        </li>
      ))}
    </ol>
  );
}

/* ---------------------------------- Review --------------------------------- */

const CATEGORIES: Record<string, string> = {
  spelling: m("Spelling"),
  grammar: m("Grammar"),
  punctuation: m("Punctuation"),
  wording: m("Wording"),
  style: m("Style"),
  content: m("Content"),
};

export function ReviewView({ content }: { content: ReviewContent }) {
  const tr = useT();
  const toast = useToast();
  return (
    <div className="text-[15px] leading-relaxed">
      <p>{content.overall}</p>
      {content.strengths.length > 0 && (
        <>
          <Heading>{tr("What works well")}</Heading>
          <ul className="list-disc space-y-1.5 pl-5">
            {content.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </>
      )}
      <Heading>{tr("Corrections: {n}", { n: content.corrections.length })}</Heading>
      {content.corrections.length === 0 ? (
        <p className="text-muted">{tr("No mistakes found.")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {content.corrections.map((c, i) => (
            <li key={`${i}-${c.original}`} className="rounded-xl border border-line px-4 py-3">
              <p>
                <del className="text-danger decoration-danger/60">{c.original}</del>
                <span className="mx-2 text-faint" aria-hidden>
                  →
                </span>
                <ins className="font-medium text-success no-underline">{c.corrected}</ins>
              </p>
              <p className="mt-1 text-sm text-muted">
                {CATEGORIES[c.category] && <span className="mr-2 rounded-full bg-surface-2 px-2 py-0.5 text-xs text-ink">{tr(CATEGORIES[c.category])}</span>}
                {c.explanation}
              </p>
            </li>
          ))}
        </ul>
      )}
      {content.improved && (
        <>
          <div className="mb-2 mt-6 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">{tr("Corrected version")}</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigator.clipboard.writeText(content.improved).then(() => toast(tr("Copied")), () => toast(tr("Couldn't copy. Select the text and copy it by hand."), "error"))}
            >
              <Copy className="size-3.5" aria-hidden />
              {tr("Copy")}
            </Button>
          </div>
          <p className="whitespace-pre-wrap rounded-xl bg-surface-2 px-4 py-3">{content.improved}</p>
        </>
      )}
      {content.tips.length > 0 && (
        <>
          <Heading>{tr("Practise next")}</Heading>
          <ul className="list-disc space-y-1.5 pl-5">
            {content.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </>
      )}
      <details className="mt-6">
        <summary className="cursor-pointer text-sm font-medium text-muted hover:text-ink">{tr("Your original text")}</summary>
        <p className="mt-2 whitespace-pre-wrap rounded-xl border border-line px-4 py-3 text-muted">{content.original}</p>
      </details>
    </div>
  );
}

/* ------------------------------- Study dialog ------------------------------ */

const TABS: { kind: Exclude<AiKind, "review">; label: string; create: string; again: string; about: string }[] = [
  {
    kind: "summary",
    label: m("Summary"),
    create: m("Create summary"),
    again: m("New summary"),
    about: m("The main ideas, the terms and everything worth memorizing, taken only from this document."),
  },
  {
    kind: "quiz",
    label: m("Quiz"),
    create: m("Create quiz"),
    again: m("New quiz"),
    about: m("Eight questions on this document. Missed ones come back, and the AI can check answers you write yourself."),
  },
  {
    kind: "examples",
    label: m("Examples"),
    create: m("Create examples"),
    again: m("New examples"),
    about: m("Three new worked examples on this topic, with drawings where a picture helps."),
  },
];

/** Summary, quiz and examples for one document. The original is only read, never changed. */
export function StudyDialog({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const tr = useT();
  const { outputs, create, remove } = useStudy();
  const [kind, setKind] = useState<Exclude<AiKind, "review">>("summary");
  const [busy, setBusy] = useState<AiKind | null>(null);
  const tab = TABS.find((t) => t.kind === kind)!;
  const saved = outputs.find((o) => o.documentId === doc.id && o.kind === kind);

  async function make() {
    setBusy(kind);
    await create(kind, doc, {}, doc.title);
    setBusy(null);
  }

  return (
    <Dialog open onClose={onClose} wide title={tr("Study: {name}", { name: doc.title })} description={tr("Made from your document. The original stays untouched.")}>
      <div role="tablist" aria-label={tr("Study material")} className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Chip key={t.kind} role="tab" aria-selected={kind === t.kind} selected={kind === t.kind} onClick={() => setKind(t.kind)}>
            {tr(t.label)}
          </Chip>
        ))}
      </div>

      {busy === kind ? (
        <Working />
      ) : saved ? (
        <>
          {/* A new key restarts the quiz when a fresh one arrives. */}
          {kind === "summary" && <SummaryView content={saved.content as SummaryContent} />}
          {kind === "quiz" && <QuizView key={saved.id} content={saved.content as QuizContent} />}
          {kind === "examples" && <ExamplesView content={saved.content as ExamplesContent} />}
          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <CreditsNote />
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" size="sm" onClick={() => remove(saved.id)}>
                <Trash2 className="size-3.5" aria-hidden />
                {tr("Delete")}
              </Button>
              <CreateButton label={tr(tab.again)} cost={CREDIT_COST[kind]} loading={false} onClick={make} variant="secondary" />
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-line-strong px-6 py-10 text-center">
          <p className="mx-auto max-w-md text-[15px] text-muted">{tr(tab.about)}</p>
          <div className="mt-5 flex justify-center">
            <CreateButton label={tr(tab.create)} cost={CREDIT_COST[kind]} loading={false} onClick={make} />
          </div>
          <CreditsNote className="mt-4" />
        </div>
      )}
    </Dialog>
  );
}

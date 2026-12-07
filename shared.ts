/**
 * Shapes shared by the AI route (server) and the study screens (browser).
 * Everything the model returns is validated into these before it is shown or saved.
 */
export type AiKind = "summary" | "quiz" | "examples" | "review";
export type AiAction = AiKind | "grade";

/** Credits per action. Longer, harder work costs more. */
export const CREDIT_COST: Record<AiAction, number> = { summary: 2, quiz: 3, examples: 4, review: 3, grade: 1 };

export const REVIEW_MAX_CHARS = 12000;

export interface SummaryContent {
  overview: string;
  keyPoints: string[];
  terms: { term: string; meaning: string }[];
  /** Dates, formulas, numbers and names worth memorizing. */
  facts: string[];
  /** What the model could not read, in its own words. Empty when everything was legible. */
  unreadable: string;
}

export interface QuizQuestion {
  type: "choice" | "open";
  question: string;
  /** Empty for open questions. */
  options: string[];
  correctIndex: number;
  modelAnswer: string;
  explanation: string;
}
export interface QuizContent {
  questions: QuizQuestion[];
}

export interface ExampleItem {
  title: string;
  explanation: string;
  steps: string[];
  /** A standalone SVG drawing, or "" when a drawing would not help. Shown as an image, never run as code. */
  svg: string;
  caption: string;
}
export interface ExamplesContent {
  examples: ExampleItem[];
}

export interface ReviewContent {
  /** The student's text exactly as submitted. */
  original: string;
  overall: string;
  strengths: string[];
  corrections: { original: string; corrected: string; explanation: string; category: string }[];
  improved: string;
  tips: string[];
}

export interface GradeResult {
  verdict: "correct" | "partly" | "incorrect";
  feedback: string;
}

export type AiContent = SummaryContent | QuizContent | ExamplesContent | ReviewContent;

/** A saved piece of AI output. Stored apart from the document it is about. */
export interface AiOutput {
  id: string;
  documentId: string | null;
  kind: AiKind;
  title: string;
  content: AiContent;
  model: string;
  language: string;
  createdAt: string;
}

export interface Credits {
  plan: string;
  monthly: number;
  extra: number;
  allowance: number;
  /** YYYY-MM-DD */
  renewsOn: string;
}

/** Why an AI request did not produce a result. The screens turn these into sentences. */
export type AiErrorCode =
  | "demo"
  | "no_key"
  | "signin"
  | "no_credits"
  | "too_large"
  | "unsupported"
  | "not_found"
  | "ai_failed"
  | "invalid";

/* ------------------------------- Validation ------------------------------- */

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown, maxItems: number, maxLen: number): string[] =>
  Array.isArray(v) ? v.map((x) => text(x, maxLen)).filter(Boolean).slice(0, maxItems) : [];
const rows = (v: unknown, max: number): Record<string, unknown>[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Record<string, unknown>[]).slice(0, max) : [];

/**
 * Keeps a drawing only if it is a plain, self-contained SVG. The interface also
 * renders it through <img>, where scripts and outside requests cannot run; this
 * check is a second barrier.
 */
export function cleanSvg(v: unknown): string {
  const svg = text(v, 30000);
  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>\s*$/i.test(svg)) return "";
  if (/<script|<foreignObject|<iframe|<image|<use|javascript:|\son\w+\s*=|href\s*=\s*["'](?!#)|url\(\s*["']?(?!#)/i.test(svg)) return "";
  return /xmlns=/.test(svg) ? svg : svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
}

/** Returns validated content, or null when the answer is unusable. */
export function validateContent(kind: AiKind, raw: unknown): AiContent | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (kind === "summary") {
    const c: SummaryContent = {
      overview: text(r.overview, 2000),
      keyPoints: list(r.key_points, 12, 500),
      terms: rows(r.terms, 15)
        .map((t) => ({ term: text(t.term, 120), meaning: text(t.meaning, 500) }))
        .filter((t) => t.term && t.meaning),
      facts: list(r.facts, 15, 300),
      unreadable: text(r.unreadable, 500),
    };
    return c.overview || c.unreadable ? c : null;
  }
  if (kind === "quiz") {
    const questions = rows(r.questions, 12)
      .map((q): QuizQuestion => {
        const options = list(q.options, 5, 300);
        const type = q.type === "choice" && options.length >= 2 ? "choice" : "open";
        const index = typeof q.correct_index === "number" ? Math.trunc(q.correct_index) : -1;
        return {
          type,
          question: text(q.question, 600),
          options: type === "choice" ? options : [],
          correctIndex: type === "choice" ? index : -1,
          modelAnswer: text(q.model_answer, 800),
          explanation: text(q.explanation, 800),
        };
      })
      .filter((q) => q.question && (q.type === "open" ? q.modelAnswer : q.correctIndex >= 0 && q.correctIndex < q.options.length));
    return questions.length ? { questions } : null;
  }
  if (kind === "examples") {
    const examples = rows(r.examples, 5)
      .map((e): ExampleItem => ({
        title: text(e.title, 200),
        explanation: text(e.explanation, 1500),
        steps: list(e.steps, 10, 500),
        svg: cleanSvg(e.svg),
        caption: text(e.caption, 300),
      }))
      .filter((e) => e.title && (e.explanation || e.steps.length));
    return examples.length ? { examples } : null;
  }
  const c: ReviewContent = {
    original: "",
    overall: text(r.overall, 1500),
    strengths: list(r.strengths, 6, 400),
    corrections: rows(r.corrections, 60)
      .map((x) => ({
        original: text(x.original, 600),
        corrected: text(x.corrected, 600),
        explanation: text(x.explanation, 600),
        category: text(x.category, 40),
      }))
      .filter((x) => x.original && x.corrected),
    improved: text(r.improved, REVIEW_MAX_CHARS * 2),
    tips: list(r.tips, 6, 400),
  };
  return c.overall ? c : null;
}

export function validateGrade(raw: unknown): GradeResult | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const verdict = r.verdict === "correct" || r.verdict === "partly" || r.verdict === "incorrect" ? r.verdict : null;
  const feedback = text(r.feedback, 800);
  return verdict && feedback ? { verdict, feedback } : null;
}

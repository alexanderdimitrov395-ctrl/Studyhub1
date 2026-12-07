import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { callModel, LANGUAGE_NAMES, type Attachment } from "@/lib/ai/server";
import { CREDIT_COST, REVIEW_MAX_CHARS, validateContent, validateGrade, type AiAction, type AiErrorCode } from "@/lib/ai/shared";

/**
 * The study assistant: summaries, quizzes, worked examples with drawings,
 * text reviews and grading of quiz answers.
 *
 * - Only signed-in students can call it; documents are read with the student's
 *   own session, so row-level security decides what it may open.
 * - Each action costs credits. The balance is checked before the model is
 *   called and charged only after a usable answer came back.
 * - Without ANTHROPIC_API_KEY it answers 501. Nothing is faked.
 * - It returns the result; the browser saves it next to (never over) the original.
 */
export const maxDuration = 60;

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ACTIONS = new Set<AiAction>(["summary", "quiz", "examples", "review", "grade"]);

const fail = (code: AiErrorCode, status: number) => NextResponse.json({ code }, { status });
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return fail("demo", 501);
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail("no_key", 501);

  const cookieStore = await cookies();
  const supabase = createServerClient(url, key, { cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} } });
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("signin", 401);

  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = raw?.action as AiAction;
  if (!raw || !ACTIONS.has(action)) return fail("invalid", 400);
  const language = typeof raw.language === "string" && raw.language in LANGUAGE_NAMES ? raw.language : "en";
  const cost = CREDIT_COST[action];

  const { data: balance, error: balanceError } = await supabase.rpc("my_credits").single<{ monthly: number; extra: number }>();
  if (balanceError || !balance) return fail("ai_failed", 500);
  if (balance.monthly + balance.extra < cost) return fail("no_credits", 402);

  let attachment: Attachment = null;
  let body = "";
  if (action === "review") {
    const text = typeof raw.text === "string" ? raw.text.trim() : "";
    if (text.length < 20 || text.length > REVIEW_MAX_CHARS) return fail("invalid", 400);
    const note = str(raw.note, 300).trim();
    body = `${note ? `What the text is for, in the student's words: ${note}\n\n` : ""}The student's text:\n"""\n${text}\n"""`;
  } else if (action === "grade") {
    const question = str(raw.question, 600).trim();
    const modelAnswer = str(raw.modelAnswer, 800).trim();
    const answer = str(raw.answer, 2000).trim();
    if (!question || !modelAnswer || !answer) return fail("invalid", 400);
    body = `Question: ${question}\n\nModel answer: ${modelAnswer}\n\nThe student's answer:\n"""\n${answer}\n"""`;
  } else {
    const docId = str(raw.docId, 64);
    const { data: doc } = await supabase
      .from("documents")
      .select("title, storage_path, mime_type, size_bytes")
      .eq("id", docId)
      .is("deleted_at", null)
      .maybeSingle<{ title: string; storage_path: string; mime_type: string; size_bytes: number }>();
    if (!doc) return fail("not_found", 404);
    if (doc.size_bytes > MAX_FILE_BYTES) return fail("too_large", 413);
    const isPdf = doc.mime_type === "application/pdf";
    if (!isPdf && !IMAGE_TYPES.has(doc.mime_type)) return fail("unsupported", 415);
    const { data: file } = await supabase.storage.from("documents").download(doc.storage_path);
    if (!file) return fail("not_found", 404);
    attachment = {
      kind: isPdf ? "pdf" : "image",
      mediaType: doc.mime_type,
      base64: Buffer.from(await file.arrayBuffer()).toString("base64"),
    };
    body = `Document title: ${doc.title}`;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("country, education_type_label, level, explanation_level")
    .maybeSingle<{ country: string; education_type_label: string; level: string; explanation_level: string }>();

  const result = await callModel(apiKey, {
    action,
    language,
    attachment,
    body,
    student: {
      level: profile?.level ?? "",
      stage: profile?.education_type_label ?? "",
      country: profile?.country ?? "",
      depth: profile?.explanation_level ?? "standard",
    },
  });
  if (!result.ok) {
    console.error("AI request failed", action, result.status, result.detail);
    return fail("ai_failed", 502);
  }

  const content = action === "grade" ? validateGrade(result.input) : validateContent(action, result.input);
  if (!content) return fail("ai_failed", 502);
  if (action === "review" && "original" in content) content.original = (raw.text as string).trim();

  // Charge only now that there is something to show.
  const { data: left, error: spendError } = await supabase.rpc("spend_credits", { p_amount: cost, p_action: action });
  if (spendError) return fail(spendError.message.includes("insufficient_credits") ? "no_credits" : "ai_failed", 402);

  return NextResponse.json({ content, model: result.model, creditsLeft: left });
}

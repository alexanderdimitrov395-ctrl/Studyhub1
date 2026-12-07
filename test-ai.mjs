// Tests the real /api/ai route end to end, with stand-ins for the two outside
// services it talks to: Supabase (accounts, documents, credits) and the
// Anthropic API. No real AI is called and nothing here proves answer quality;
// it proves the route's own behaviour: who may call it, what it sends, what it
// accepts back, and when credits are charged.
//
// Run: npm run test:ai   (builds against the stand-in Supabase address first)
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import assert from "node:assert/strict";

const SUPA_PORT = 54399, AI_PORT = 54398, APP_PORT = 3111;
const USER = "00000000-0000-0000-0000-00000000000a";
const TOKEN = ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ sub: USER, exp: 4102444800, role: "authenticated" })).toString("base64url"), "sig"].join(".");
const PDF = Buffer.from("%PDF-1.4 stand-in worksheet about linear equations");
const DOCS = {
  "doc-pdf": { title: "Linear equations", storage_path: `${USER}/a.pdf`, mime_type: "application/pdf", size_bytes: PDF.length },
  "doc-img": { title: "Photo", storage_path: `${USER}/b.jpg`, mime_type: "image/jpeg", size_bytes: 10 },
  "doc-big": { title: "Big", storage_path: `${USER}/c.pdf`, mime_type: "application/pdf", size_bytes: 16 * 1024 * 1024 },
  "doc-heic": { title: "Heic", storage_path: `${USER}/d.heic`, mime_type: "image/heic", size_bytes: 10 },
};
const state = { monthly: 30, extra: 0, spent: [], aiCalls: [], aiMode: "ok" };

const readBody = (req) => new Promise((resolve) => { const chunks = []; req.on("data", (c) => chunks.push(c)); req.on("end", () => resolve(Buffer.concat(chunks).toString())); });
const json = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };

/* Stand-in Supabase: answers only for the signed-in student, like row-level security would. */
const supabase = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const body = await readBody(req);
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return json(res, 401, { message: "invalid token" });
  const one = (req.headers.accept ?? "").includes("vnd.pgrst.object");
  if (url.pathname === "/auth/v1/user") return json(res, 200, { id: USER, aud: "authenticated", role: "authenticated", email: "a@example.com" });
  if (url.pathname === "/rest/v1/rpc/my_credits") {
    const row = { plan: "free", monthly: state.monthly, extra: state.extra, allowance: 30, renews_on: "2027-01-01" };
    return json(res, 200, one ? row : [row]);
  }
  if (url.pathname === "/rest/v1/rpc/spend_credits") {
    const { p_amount, p_action } = JSON.parse(body);
    if (state.monthly + state.extra < p_amount) return json(res, 400, { code: "P0001", message: "insufficient_credits" });
    state.monthly -= p_amount;
    state.spent.push([p_action, p_amount]);
    return json(res, 200, state.monthly + state.extra);
  }
  if (url.pathname === "/rest/v1/documents") {
    const doc = DOCS[(url.searchParams.get("id") ?? "").replace("eq.", "")];
    return json(res, 200, doc ? (one ? doc : [doc]) : one ? null : []);
  }
  if (url.pathname === "/rest/v1/profiles") {
    const row = { country: "CH", education_type_label: "Sekundarschule", level: "3. Sek", explanation_level: "simple" };
    return json(res, 200, one ? row : [row]);
  }
  if (url.pathname.startsWith("/storage/v1/object/documents/")) {
    res.writeHead(200, { "content-type": "application/octet-stream" });
    return res.end(url.pathname.endsWith(".pdf") ? PDF : Buffer.from("jpegbytes!"));
  }
  json(res, 404, { message: `unexpected ${url.pathname}` });
}).listen(SUPA_PORT);

const ANSWERS = {
  summary: { overview: "About linear equations.", key_points: ["Balance both sides."], terms: [{ term: "Unknown", meaning: "The value sought." }], facts: ["x = 4"], unreadable: "" },
  quiz: { questions: [
    { type: "choice", question: "x in 2x = 8?", options: ["2", "4", "6", "8"], correct_index: 1, model_answer: "4", explanation: "Divide by 2." },
    { type: "choice", question: "Broken: index out of range", options: ["a", "b"], correct_index: 7, model_answer: "a", explanation: "" },
    { type: "open", question: "How do you check?", options: [], correct_index: -1, model_answer: "Substitute.", explanation: "Both sides match." },
  ] },
  examples: { examples: [
    { title: "Balance", explanation: "Both sides equal.", steps: ["Subtract 3."], svg: '<svg viewBox="0 0 400 260"><rect width="400" height="260" fill="#fff"/></svg>', caption: "A balance." },
    { title: "Hostile", explanation: "Carries a script.", steps: [], svg: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', caption: "" },
    { title: "Outside link", explanation: "Loads a remote image.", steps: [], svg: '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/x.png"/></svg>', caption: "" },
  ] },
  review: { overall: "Good, one mistake.", strengths: ["Clear."], corrections: [{ original: "recieve", corrected: "receive", explanation: "i before e.", category: "spelling" }], improved: "I receive it.", tips: ["Reread."] },
  grade: { verdict: "partly", feedback: "The idea is there." },
};
const actionOf = (request) => {
  const p = request.tools[0].input_schema.properties;
  return p.overview && p.key_points ? "summary" : p.questions ? "quiz" : p.examples ? "examples" : p.corrections ? "review" : "grade";
};

/* Stand-in Anthropic API: records what it was sent and answers through the forced tool. */
const anthropic = createServer(async (req, res) => {
  const request = JSON.parse(await readBody(req));
  state.aiCalls.push({ headers: req.headers, request });
  if (state.aiMode === "down") return json(res, 529, { error: { type: "overloaded_error" } });
  const input = state.aiMode === "empty" ? {} : ANSWERS[actionOf(request)];
  json(res, 200, { model: request.model, stop_reason: state.aiMode === "cut" ? "max_tokens" : "tool_use", content: [{ type: "tool_use", name: "record", input }] });
}).listen(AI_PORT);

const startApp = (port, env) => new Promise((resolve, reject) => {
  const child = spawn("npx", ["next", "start", "-p", String(port)], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (d) => String(d).includes("Ready") && resolve(child));
  child.stderr.on("data", (d) => /EADDRINUSE|Could not find a production build/.test(String(d)) && reject(new Error(String(d))));
  setTimeout(() => reject(new Error("the app did not start")), 30000);
});
const cookie = `sb-127-auth-token=base64-${Buffer.from(JSON.stringify({ access_token: TOKEN, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user: { id: USER } })).toString("base64url")}`;
const call = async (body, { signedIn = true, port = APP_PORT } = {}) => {
  const res = await fetch(`http://127.0.0.1:${port}/api/ai`, { method: "POST", headers: { "content-type": "application/json", ...(signedIn ? { cookie } : {}) }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const ok = (msg) => console.log("ok ", msg);
const untouched = (label) => { assert.equal(state.aiCalls.length, 0, `${label}: the AI was called`); assert.equal(state.spent.length, 0, `${label}: credits were charged`); };
const reset = () => { state.monthly = 30; state.spent = []; state.aiCalls = []; state.aiMode = "ok"; };

const app = await startApp(APP_PORT, { ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: `http://127.0.0.1:${AI_PORT}`, AI_MODEL_STRONG: "" });
const noKeyApp = await startApp(APP_PORT + 1, { ANTHROPIC_API_KEY: "" });
try {
  assert.deepEqual(await call({ action: "summary", docId: "doc-pdf" }, { port: APP_PORT + 1 }), { status: 501, body: { code: "no_key" } });
  ok("without an AI key the route answers 'not switched on' instead of inventing a result");

  assert.deepEqual(await call({ action: "summary", docId: "doc-pdf" }, { signedIn: false }), { status: 401, body: { code: "signin" } });
  assert.equal((await call({ action: "poem" })).status, 400);
  untouched("signed out / unknown action");
  ok("signed-out callers and unknown actions are refused before anything is read or charged");

  // Summary of a PDF
  let r = await call({ action: "summary", docId: "doc-pdf", language: "de" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.content, { overview: "About linear equations.", keyPoints: ["Balance both sides."], terms: [{ term: "Unknown", meaning: "The value sought." }], facts: ["x = 4"], unreadable: "" });
  assert.equal(r.body.creditsLeft, 28);
  assert.deepEqual(state.spent, [["summary", 2]]);
  let sent = state.aiCalls[0];
  assert.equal(sent.headers["x-api-key"], "test-key");
  assert.equal(sent.headers["anthropic-version"], "2023-06-01");
  assert.equal(sent.request.model, "claude-sonnet-5-5");
  assert.deepEqual(sent.request.tool_choice, { type: "tool", name: "record" });
  assert.deepEqual(sent.request.messages[0].content[0], { type: "document", source: { type: "base64", media_type: "application/pdf", data: PDF.toString("base64") } });
  assert.match(sent.request.messages[0].content[1].text, /Document title: Linear equations/);
  assert.match(sent.request.system, /Answer language: German/);
  assert.match(sent.request.system, /3\. Sek, Sekundarschule, country CH/);
  assert.match(sent.request.system, /Preferred depth of explanation: simple/);
  ok("summary: the student's own PDF is sent with their level and language; the answer is validated; 2 credits charged afterwards");

  reset();
  r = await call({ action: "quiz", docId: "doc-img", language: "xx" });
  assert.equal(r.status, 200);
  assert.equal(state.aiCalls[0].request.messages[0].content[0].type, "image");
  assert.equal(state.aiCalls[0].request.messages[0].content[0].source.media_type, "image/jpeg");
  assert.match(state.aiCalls[0].request.system, /Answer language: English/);
  assert.equal(r.body.content.questions.length, 2);
  assert.deepEqual(r.body.content.questions.map((q) => q.type), ["choice", "open"]);
  assert.deepEqual(state.spent, [["quiz", 3]]);
  ok("quiz: photos are sent as images, an unknown language falls back to English, a broken question is dropped");

  reset();
  r = await call({ action: "examples", docId: "doc-pdf" });
  assert.deepEqual(r.body.content.examples.map((e) => [e.title, e.svg.startsWith("<svg xmlns"), e.svg.length > 0]), [["Balance", true, true], ["Hostile", false, false], ["Outside link", false, false]]);
  assert.deepEqual(state.spent, [["examples", 4]]);
  ok("examples: a clean drawing is kept; drawings with scripts or outside links are removed, the text stays");

  reset();
  for (const [docId, status, code] of [["nope", 404, "not_found"], ["doc-big", 413, "too_large"], ["doc-heic", 415, "unsupported"]]) {
    assert.deepEqual(await call({ action: "summary", docId }), { status, body: { code } });
  }
  untouched("unusable documents");
  ok("missing, oversized and unsupported documents are refused with a reason, at no cost");

  reset();
  state.monthly = 1;
  assert.deepEqual(await call({ action: "summary", docId: "doc-pdf" }), { status: 402, body: { code: "no_credits" } });
  untouched("too few credits");
  ok("too few credits: refused before the AI is called");

  for (const mode of ["down", "empty", "cut"]) {
    reset();
    state.aiMode = mode;
    assert.deepEqual(await call({ action: "summary", docId: "doc-pdf" }), { status: 502, body: { code: "ai_failed" } });
    assert.equal(state.spent.length, 0, mode);
  }
  ok("AI unavailable, empty answer or cut-off answer: reported as a failure and not charged");

  reset();
  assert.equal((await call({ action: "review", text: "too short" })).status, 400);
  assert.equal((await call({ action: "review", text: "x".repeat(12001) })).status, 400);
  untouched("invalid review text");
  const essay = "  I hope to recieve your answer soon.  ";
  r = await call({ action: "review", text: essay, note: "English letter" });
  assert.equal(r.body.content.original, essay.trim());
  assert.equal(r.body.content.corrections[0].corrected, "receive");
  assert.equal(state.aiCalls[0].request.messages[0].content.length, 1);
  assert.match(state.aiCalls[0].request.messages[0].content[0].text, /English letter[\s\S]*I hope to recieve your answer soon\./);
  assert.deepEqual(state.spent, [["review", 3]]);
  ok("text check: length limits enforced, the student's exact text is returned as the original, 3 credits");

  reset();
  assert.equal((await call({ action: "grade", question: "Q?", modelAnswer: "A." })).status, 400);
  r = await call({ action: "grade", question: "Q?", modelAnswer: "A.", answer: "Mine." });
  assert.deepEqual(r.body.content, { verdict: "partly", feedback: "The idea is there." });
  assert.deepEqual(state.spent, [["grade", 1]]);
  ok("answer check: needs question, model answer and the student's answer; 1 credit");

  console.log("\nAll AI route checks passed.");
} finally {
  app.kill(); noKeyApp.kill(); supabase.close(); anthropic.close();
}
process.exit(0);

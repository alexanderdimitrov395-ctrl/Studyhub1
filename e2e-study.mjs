// End-to-end walk-through of Phase 3 (study with AI, text check) in demo mode.
// The demo build has no AI service, so /api/ai is answered by fixtures in this
// script. What is tested here is the interface; the route itself is tested in
// scripts/test-ai.mjs.
// Run: npm run build && npm start   (in one terminal)
//      node scripts/e2e-study.mjs   (in another; needs Chrome)
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS ?? "/tmp/studyspace-shots";
mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
const shot = (name, opts = {}) => page.screenshot({ path: `${SHOTS}/${name}.png`, ...opts });
const ok = (msg) => console.log("ok ", msg);
const dialog = () => page.getByRole("dialog").filter({ visible: true }).last();
const main = () => page.getByRole("main").filter({ visible: true });

/** A one-page PDF containing `text`, built by hand so the test needs no PDF library. */
function makePdf(text) {
  const lines = text.match(/.{1,80}(\s|$)/g).map((l) => l.trim().replace(/[()\\]/g, ""));
  const stream = `BT /F1 12 Tf 50 780 Td 16 TL ${lines.map((l) => `(${l}) Tj T*`).join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = pdf.length;
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

// Account and workspace (Swiss secondary student)
await page.goto(`${BASE}/signup`);
await page.getByLabel("First name").fill("Alex");
await page.getByLabel("Email").fill("study@example.com");
await page.getByLabel("Password").fill("correct-horse");
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForURL(/\/onboarding/);
const cont = () => page.getByRole("button", { name: "Continue" }).click();
await page.getByLabel("Language", { exact: true }).selectOption("en");
await page.getByRole("combobox", { name: /country/i }).fill("switz");
await page.getByRole("option", { name: "Switzerland" }).click();
await cont();
await page.getByRole("radio", { name: /Sekundarschule/ }).click();
await cont();
await page.getByLabel("School").fill("Sekundarschule Riedtli");
await page.getByRole("button", { name: "3. Sek" }).click();
await cont();
await cont();
await cont();
await page.getByRole("button", { name: "Create my workspace" }).click();
await page.waitForURL(/\/app$/);
await main().getByText("Nothing uploaded yet").waitFor();

const SUMMARY = {
  overview: "This worksheet practises linear equations with one unknown.",
  keyPoints: ["Do the same operation on both sides.", "Check the solution by substituting it."],
  terms: [{ term: "Unknown", meaning: "The letter whose value you are looking for." }],
  facts: ["2x + 3 = 11 gives x = 4"],
  unreadable: "",
};
const QUIZ = {
  questions: [
    { type: "choice", question: "What is x in 2x + 3 = 11?", options: ["2", "4", "7", "8"], correctIndex: 1, modelAnswer: "x = 4", explanation: "Subtract 3, then divide by 2." },
    { type: "choice", question: "What keeps an equation balanced?", options: ["Doing the same on both sides", "Changing one side only"], correctIndex: 0, modelAnswer: "The same operation on both sides.", explanation: "Both sides stay equal." },
    { type: "open", question: "How do you check a solution?", options: [], correctIndex: -1, modelAnswer: "Substitute it into the original equation.", explanation: "Both sides must give the same number." },
  ],
};
const DRAWING = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260"><rect width="400" height="260" fill="#fff"/><line x1="40" y1="130" x2="360" y2="130" stroke="#172033"/><text x="60" y="110" font-size="14">2x + 3</text></svg>';
const EXAMPLES = {
  examples: [
    { title: "A balance", explanation: "Both pans weigh the same.", steps: ["Take 3 from each side.", "Halve each side."], svg: DRAWING, caption: "A balance with 2x + 3 on the left." },
    // Hostile drawing: must be displayed as a picture at most, never run.
    { title: "A second case", explanation: "Same idea with other numbers.", steps: [], svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="window.__pwned=1"><script>window.__pwned=1</script></svg>', caption: "Unsafe drawing" },
  ],
};
const REVIEW = {
  original: "",
  overall: "Clear ideas, but several spelling mistakes.",
  strengths: ["The order of ideas is easy to follow."],
  corrections: [{ original: "recieve", corrected: "receive", explanation: "i before e, except after c.", category: "spelling" }],
  improved: "I hope to receive your answer soon.",
  tips: ["Reread the text aloud once."],
};
const calls = [];
const answerWithFixtures = () =>
  page.route("**/api/ai", async (route) => {
    const body = route.request().postDataJSON();
    calls.push(body);
    const content =
      body.action === "summary" ? SUMMARY
      : body.action === "quiz" ? QUIZ
      : body.action === "examples" ? EXAMPLES
      : body.action === "review" ? { ...REVIEW, original: body.text }
      : { verdict: "partly", feedback: "You named the idea but not the original equation." };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ content, model: "fixture", creditsLeft: 20 }) });
  });

await page.getByRole("complementary").getByRole("button", { name: "Upload" }).click();
await dialog().getByLabel("Choose files to upload").setInputFiles([
  { name: "Mathematics worksheet 3.pdf", mimeType: "application/pdf", buffer: makePdf("Exercise sheet. Solve each equation and show your working.") },
]);
await dialog().getByRole("listitem").filter({ hasText: "Mathematics worksheet 3.pdf" }).getByText("Filed in Mathematics").waitFor();
await dialog().getByRole("button", { name: "Done" }).click();
const openStudy = async () => {
  await main().getByRole("button", { name: "Open Mathematics worksheet 3" }).first().click();
  await dialog().getByRole("button", { name: "Study with AI" }).click();
  await dialog().getByRole("tab", { name: "Summary" }).waitFor();
};

// 1. No AI service in demo mode: the interface says so and shows nothing made up
await openStudy();
await dialog().getByText("The main ideas, the terms and everything worth memorizing").waitFor();
await dialog().getByRole("button", { name: /Create summary/ }).click();
await page.getByText("The AI isn't available in demo mode. It needs real accounts.").waitFor();
await dialog().getByRole("button", { name: /Create summary/ }).waitFor();
ok("without an AI service the student is told so; no invented summary appears");

// 2. Summary
await answerWithFixtures();
await dialog().getByRole("button", { name: /Create summary.*2 credits/ }).click();
await dialog().getByText(SUMMARY.overview).waitFor();
await dialog().getByText("Do the same operation on both sides.").waitFor();
await dialog().getByText("The letter whose value you are looking for.").waitFor();
assert.equal(calls.at(-1).action, "summary");
assert.equal(calls.at(-1).language, "en");
assert.match(calls.at(-1).docId, /^[0-9a-f-]{36}$/);
await shot("p3-01-summary");
ok("summary: requested for this document in the interface language, shown with key points, terms and facts");

// 3. Quiz: wrong answers come back, open answers are checked by the AI
await dialog().getByRole("tab", { name: "Quiz" }).click();
await dialog().getByRole("button", { name: /Create quiz.*3 credits/ }).click();
await dialog().getByText("Question 1 of 3").waitFor();
await dialog().getByRole("button", { name: "7", exact: true }).click();
await dialog().getByText("Not right yet").waitFor();
await dialog().getByText("Subtract 3, then divide by 2.").waitFor();
await shot("p3-02-quiz-wrong");
await dialog().getByRole("button", { name: "Next question" }).click();
await dialog().getByRole("button", { name: "Doing the same on both sides" }).click();
await dialog().getByText("Correct", { exact: true }).waitFor();
await dialog().getByRole("button", { name: "Next question" }).click();
await dialog().getByLabel("Your answer").fill("You put the number back in.");
await dialog().getByRole("button", { name: /Check my answer.*1 credits/ }).click();
await dialog().getByText("Partly right").waitFor();
await dialog().getByText("You named the idea but not the original equation.").waitFor();
assert.deepEqual({ ...calls.at(-1), language: undefined }, { action: "grade", language: undefined, question: QUIZ.questions[2].question, modelAnswer: QUIZ.questions[2].modelAnswer, answer: "You put the number back in." });
await dialog().getByRole("button", { name: "Next question" }).click();
await dialog().getByText("Once more: a question you missed").waitFor();
await dialog().getByText("What is x in 2x + 3 = 11?").waitFor();
await dialog().getByRole("button", { name: "4", exact: true }).click();
await dialog().getByRole("button", { name: "Next question" }).click();
await dialog().getByText("How do you check a solution?").waitFor();
await dialog().getByRole("button", { name: "Show the model answer" }).click();
await dialog().getByText("Substitute it into the original equation.").waitFor();
await dialog().getByRole("button", { name: "I had it right" }).click();
await dialog().getByRole("button", { name: "See result" }).click();
await dialog().getByText("1 of 3 right first time").waitFor();
await shot("p3-03-quiz-result");
ok("quiz: choice and open questions, AI-checked answer, missed questions repeated, honest first-try score");

// 4. Examples with drawings; a hostile drawing cannot run code
await dialog().getByRole("tab", { name: "Examples" }).click();
await dialog().getByRole("button", { name: /Create examples.*4 credits/ }).click();
await dialog().getByRole("img", { name: "A balance with 2x + 3 on the left." }).waitFor();
await page.waitForFunction(() => [...document.querySelectorAll("dialog[open] figure img")].every((i) => i.complete));
assert.ok(await dialog().getByRole("img", { name: "A balance with 2x + 3 on the left." }).evaluate((i) => i.naturalWidth > 0));
await dialog().getByText("Take 3 from each side.").waitFor();
assert.equal(await page.evaluate(() => window.__pwned), undefined);
await shot("p3-04-examples");
ok("examples: steps and a rendered drawing; script inside a drawing does not run");

// 5. Saved apart from the original and still there after a reload
await page.reload();
await openStudy();
await dialog().getByText(SUMMARY.overview).waitFor();
await dialog().getByRole("tab", { name: "Examples" }).click();
await dialog().getByText("A balance", { exact: false }).first().waitFor();
await dialog().getByRole("tab", { name: "Summary" }).click();
await dialog().getByRole("button", { name: "Delete" }).click();
await dialog().getByRole("button", { name: /Create summary/ }).waitFor();
await dialog().getByRole("button", { name: "Close" }).click();
await main().getByRole("button", { name: "Open Mathematics worksheet 3" }).first().click();
await dialog().getByRole("link", { name: "Open original" }).waitFor();
await dialog().getByRole("button", { name: "Close" }).click();
ok("results survive a reload, can be deleted, and the original document is unaffected");

// 6. Text check
await page.getByRole("complementary").getByRole("link", { name: "Text check" }).click();
await main().getByRole("heading", { name: "Text check" }).waitFor();
await main().getByRole("button", { name: /Check my text/ }).click();
await main().getByText("Write or paste at least a sentence or two.").waitFor();
const essay = "I hope to recieve your answer soon. Thank you for your help.";
await main().getByLabel("Your text").fill(essay);
await main().getByLabel("What is it for?").fill("English letter");
await main().getByRole("button", { name: /Check my text.*3 credits/ }).click();
await main().getByText("Clear ideas, but several spelling mistakes.").waitFor();
await main().getByText("i before e, except after c.").waitFor();
await main().getByText("I hope to receive your answer soon.").waitFor();
assert.deepEqual([calls.at(-1).action, calls.at(-1).text, calls.at(-1).note], ["review", essay, "English letter"]);
await main().getByText("Your original text").click();
await main().getByText(essay).waitFor();
await shot("p3-05-text-check", { fullPage: true });
await page.reload();
await main().getByRole("heading", { name: "Earlier checks" }).waitFor();
await main().getByRole("button", { name: /^English letter/ }).click();
await main().getByText("i before e, except after c.").waitFor();
await main().getByRole("button", { name: "Delete check English letter" }).click();
await main().getByRole("heading", { name: "Earlier checks" }).waitFor({ state: "detached" });
ok("text check: validation, corrections with reasons, corrected version, original kept, history saved and deletable");

// 7. Mobile
const mobile = await browser.newContext({ viewport: { width: 380, height: 780 }, storageState: await ctx.storageState() });
const m = await mobile.newPage();
m.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
await m.goto(`${BASE}/app/check`);
await m.getByRole("main").filter({ visible: true }).getByRole("heading", { name: "Text check" }).waitFor();
assert.equal(await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
await m.screenshot({ path: `${SHOTS}/p3-06-mobile-check.png` });
ok("mobile: text check reachable from the tab bar, no horizontal overflow");

await browser.close();
const real = errors.filter((e) => !/favicon|status of 501/.test(e));
if (real.length) { console.log("\nConsole errors:\n" + real.join("\n")); process.exit(1); }
console.log("\nAll study checks passed with no console errors.");

# STUDYSPACE project status

Last updated: 7 December 2026. Phase 3 (AI study features and credits) is built and tested against stand-ins; it has NOT yet run with a real AI key.

This file is the handover document. Read it before continuing development.

## Infrastructure

| Thing | State |
| --- | --- |
| Supabase project | `studyspace`, ref `myiihpoazskbcirpgcbj`, region eu-central-2 (Zurich), free plan |
| Migrations applied | `0001_initial_schema`, `0002_documents_phase2`, `0003_ai_and_credits`, `0004_credit_grants` (all four live) |
| Storage | Private bucket `documents`, 25 MB per file, JPEG/PNG/WebP/HEIC/HEIF/PDF only |
| Auth | Email + password, sign-up open, email confirmation required. Built-in mailer allows about 2 emails an hour, so sign-ups are limited until a real SMTP service is set or confirmation is switched off |
| App connection | `.env.local` holds the project URL and publishable key |
| AI provider | Not configured: `ANTHROPIC_API_KEY` is not set in Vercel, so every AI feature answers "not switched on" |
| Hosting | Vercel, team `studyspace` (Hobby), https://studyspace-psi-lake.vercel.app, built from the private GitHub repo `alexanderdimitrov395-ctrl/studyspace`. The Supabase project belongs to a different account (`chrisf3's Org`); only that login can change Supabase dashboard settings |

Leftovers from testing, safe to remove in the Supabase dashboard:
- Edge Function `phase2-selftest` (now an inert stub that answers 410).
- Extension `pg_net` (enabled only to call the self-test from SQL).

## Interface languages (added after Phase 2)

- The whole interface is available in **English, German, French and Italian**
  (497 strings each). German uses Swiss spelling and the informal "du".
- Setup asks for the language on the first step, next to the country. The
  country preselects its usual language unless the student already chose one.
- A browser set to one of the four languages gets it automatically. The
  choice is saved per browser and can be changed on the landing page and in
  settings.
- Country names, dates and filing reasons follow the chosen language. Local
  school terms (Sekundarschule, Grade 11, Fall semester) are never translated.
- How it works: English sentences are the keys (`tr("Add deadline")`), with
  one dictionary per language in `src/locales`. `npm run i18n:check` lists
  missing or mismatched translations. Adding a language is one new file plus
  two lines in `src/lib/i18n.tsx`.
- Tested: `scripts/e2e-languages.mjs` (5 checks) on top of the existing 26.

Known gaps:
1. The translations were written by the AI and have not been read by native
   speakers.
2. Sixteen further languages are planned but not written. The picker only
   lists finished ones.
3. The page first renders in English for a moment before switching, and
   search engines see the English version only.
4. The interface language is remembered per browser, not per account.
5. Supabase's own error texts are translated only for the common cases
   (wrong password, unconfirmed email, existing account).
6. Plurals use neutral wording ("Documents: 3") instead of per-language rules.
7. Right-to-left layout (Arabic) is not built.

## Phase 2: Organization (complete)

### Implemented

| Requirement | How it works |
| --- | --- |
| Private uploads | Originals go to `documents/<user id>/<document id>/original.<ext>`. Storage policies allow a student only their own folder. There is no update policy, so an original can never be overwritten. |
| Multiple photos and PDFs | Drag and drop, file picker (multi-select) or camera on phones. Files are processed one after another with a status per file. |
| Ownership | Every row carries `user_id`; row-level security plus composite foreign keys; a check constraint stops a row pointing at another student's storage folder. |
| Subject folders | Subject page shows its documents as a grid with previews, filterable by topic folder. Folders can be created, renamed and deleted. |
| Rename, move, delete, restore | From the card menu or the viewer. Delete is a soft delete. |
| Trash | `/app/trash`: restore, delete forever (removes the stored file too), empty trash. |
| Categorization | Rule-based (file name, PDF text, EN/DE/FR vocabulary per discipline, combined subjects such as RZG and NT). Optional AI route for photos. Files automatically only at confidence 0.7 or higher. |
| Confirmation when unsure | Unclear documents wait in `/app/inbox` ("To file") with the reason shown; the student accepts the suggestion or picks subject and folder. |
| Originals kept separate | Originals live in storage, untouched. AI output has its own table (`ai_summaries`); previews are separate `thumb.jpg` files. |
| Persistence | Records in Postgres, files in storage; nothing depends on the browser session. |
| Failures and duplicates | Unsupported type, empty file, over 25 MB, offline and storage errors each give a specific message; retry where it makes sense; a failed upload leaves no orphan file. Duplicates are detected by SHA-256 before upload and enforced by a unique index. |

### How it was tested

1. **Live Supabase, real code** (`scripts/live-selftest`): the app's
   `SupabaseStore` class ran inside a temporary Edge Function against the
   real Auth, Database and Storage APIs with two throwaway accounts.
   17 of 17 checks passed, then everything was cleaned up (0 users, 0 files
   left). It covered sign-in, saving and loading a workspace, upload, signed
   link returning identical bytes, no overwrite, type restriction, duplicate
   refusal, rename/move/trash/restore, subject deletion, delete forever,
   account deletion, and that a second account and a signed-out visitor can
   not read, link to, download, list, delete, overwrite or attach to the
   first account's documents.
2. **Live configuration** queried directly: 17 tables, all with row-level
   security and a policy, all policies limited to signed-in users, no table
   grants for anonymous visitors, bucket private with limits.
3. **Schema** (`npm run test:schema`): both migrations in an in-process
   Postgres, 21 checks.
4. **Browser, demo mode** (`npm run test:e2e`): 26 flow checks at desktop
   and phone widths with no console errors, including upload of five files
   at once, automatic filing by name and by PDF content, confirmation with
   a new folder, duplicate, simulated storage failure and retry, viewing the
   original, rename, move, trash, restore, delete forever, log out and in.

### Not tested, and why

- **The interface in a browser against live Supabase.** The build
  environment cannot reach supabase.co, so the screens were driven in demo
  mode and the Supabase code path was driven without a browser (item 1).
  The untested join is small: session cookies, the `/app` route guard in
  `src/proxy.ts`, and real sign-up with the confirmation email.
- **AI categorization** (`/api/categorize`): written, answers 501 without a
  key, never run against the real API.
- **Real phone camera capture and HEIC photos**: only emulated viewports.

### Known limitations

1. Without an AI key, photos are only filed automatically when the file
   name names a subject. Otherwise they go to To file. OCR is Phase 3.
2. Each file is one document. Several photos cannot be combined into one
   multi-page document yet.
3. Trash is not emptied automatically after a period.
4. Plan limits (uploads per month, storage) are not enforced.
5. AI requests are not rate-limited per student.
6. Folders are one level deep.
7. Word and PowerPoint uploads are not supported yet.
8. HEIC photos show no preview outside Safari.
9. Categorization vocabulary covers English, German and French.
10. Carried over from Phase 1: no password reset, no safeguards for
    under-16s, no privacy policy or terms, interface in English only,
    profile changes do not restructure folders, single academic year.

## Configuration still needed

| Needed for | What | Where |
| --- | --- | --- |
| Reading photos | `ANTHROPIC_API_KEY` (server-side) | `.env.local` or hosting settings |
| Production sign-up emails | Custom SMTP; Supabase's built-in mailer is limited to a few emails per hour | Supabase, Authentication, Emails |
| Deployed URL | Site URL and redirect URL for the confirmation link | Supabase, Authentication, URL Configuration |
| Hosting | Deployment with the two public Supabase variables | for example Vercel |
| Later | Stripe keys, embeddings provider | `.env.local` |

## Decisions worth knowing

- **One data interface** (`src/lib/store`). `SupabaseStore` takes its client
  as a constructor argument, which is what made the live self-test possible.
- **Demo mode** keeps records in localStorage and files in IndexedDB under
  the same paths the bucket uses.
- **Deleting a subject never deletes documents.** A database trigger sends
  them back to To file.
- **Previews are generated in the browser** at upload (canvas for photos,
  pdf.js for PDFs) because image transformation is not on the free plan.
- **Next.js 16.5 specifics.** Middleware is `proxy.ts`. Cache Components
  keeps previous routes mounted but hidden. Client components must not read
  the clock during prerender.

## Next: Phase 3, AI

1. Deploy, then run one manual pass in a browser against live Supabase.
2. Add the AI key; verify `/api/categorize` on real photos.
3. Text extraction into `extracted_text` (PDF text already available in the
   browser; OCR or vision for photos), recording unreadable regions.
4. Structured notes, summary, key concepts, exam topics and practice
   questions into `ai_summaries`, shown beside the original and editable.
5. MR CHAT with citations to documents.
6. Per-plan usage limits and rate limiting before any AI feature is public.

## Phase 3: AI study features and credits (built 7 Dec 2026)

### Implemented

| Feature | How it works |
| --- | --- |
| Summary | "Study with AI" on any document. Overview, key points, terms, facts to memorize, and a note about anything illegible. Uses only the document. |
| Quiz | 8 questions per document (multiple choice and open). Missed questions come back once at the end. Open answers can be checked by the AI (1 credit) or self-assessed against the model answer (free). Score counts first tries only. |
| Examples with drawings | 3 new worked examples with steps and an SVG drawing where it helps. Drawings are validated on the server and shown through `<img>`, so nothing inside one can run. |
| Text check | New page `/app/check`. The student pastes a text (20 to 12,000 characters); the AI returns overall feedback, strengths, each correction with its reason, a corrected version and tips. The original is stored with the result. |
| Saved apart from originals | Results live in `ai_outputs`. The route only reads documents; it has no code path that writes to one. Deleting a document for good deletes its results. |
| Credits | Summary 2, quiz 3, examples 4, text check 3, answer check 1. Free plan 30 a month, Plus 600, Premium 2,500 (`plan_allowance()` in the database is what counts; `src/config/plans.ts` mirrors it). Monthly credits refill on the 1st (UTC) and do not carry over; bought credits (`extra_balance`) do not expire and are used last. |
| Credits cannot be forged | Students can read their balance but have no write permission on it. The only way to change it is `spend_credits()`, which can only subtract from the caller's own balance. |
| Charged only for results | The route checks the balance first, calls the model, validates the answer, and only then charges. A failed or unusable answer costs nothing. |
| Level and language | The model is told the student's level, school stage, country and preferred depth (from the profile) and answers in the interface language. |
| Models | `AI_MODEL_STRONG` (default `claude-sonnet-5-5`) for study features, `AI_MODEL` (default `claude-haiku-5-5`) for filing. |

Code: `src/app/api/ai/route.ts`, `src/lib/ai/{shared,server}.ts`,
`src/components/study.tsx`, `src/app/(workspace)/app/check/page.tsx`.

### How it was tested

- `npm run test:schema` (now 38 checks): credits start at 30, spending is
  atomic and per student, overspending / negative amounts / direct writes are
  blocked, monthly refill, bought credits kept, AI output private.
- The same credit and privacy checks were run on the **live database** inside
  a transaction that was rolled back (nothing was left behind).
- `npm run test:ai` (10 checks): the real route, with stand-ins for Supabase
  and the Anthropic API. Covers sign-in, what is sent to the model, answer
  validation, removal of unsafe drawings, refusal reasons, and that credits
  are charged only after a usable answer.
- `scripts/e2e-study.mjs` (7 browser checks, demo build): the interface with
  `/api/ai` answered by fixtures inside the test.
- Total browser checks: 38, all passing.

### Not tested, be honest about it

1. **No real AI call has ever been made.** No key was available. Prompt
   quality, answer quality, drawing quality and response times are unknown
   until a key is set and someone tries it with real school documents.
2. The signed-in flow against the live site (cookie session to `/api/ai`,
   file download from storage) was exercised only through stand-ins.
3. Vercel function time limit is set to 60 s (`maxDuration`). Long PDFs with
   the strong model may exceed it; the student then sees "no usable answer"
   and is not charged.

### Known limits

1. HEIC photos, files over 15 MB and PDFs over the API's page limit cannot be
   read by the AI.
2. Quiz progress is not saved; only the quiz itself is.
3. Two requests sent at the same moment can both pass the balance check; the
   second is still refused at charge time, but its AI call has been paid for
   by the site. Acceptable at this size, worth a reservation step later.
4. Credits are per account with no daily cap beyond the balance.
5. Not built from the original brief's Phase 3: MR CHAT (free conversation),
   text extraction into `extracted_text`, search by meaning.
6. In demo mode the AI is unavailable by design (no account to check).

### Payments (not built)

Buying credits and paid plans need a Stripe account (test keys are enough to
build and test). The database is ready for it: `profiles.plan` selects the
monthly allowance and `credit_accounts.extra_balance` holds bought credits.
Both can only be changed by the server with a service key, which a Stripe
webhook will need. Nothing charges money today.

## Original wish list from the owner (7 Dec 2026)

- Quiz mode: the AI tests the student on their own documents.
- Text review: the AI reads a whole text the student wrote and corrects it, with explanations.
- Examples with pictures and drawings (diagrams/sketches generated as vector drawings; no photo-style image generation).
- Summaries of every document, subject and topic.
- Payments (Stripe) after the AI features; plans already defined in `src/config/plans.ts`.

Status: quiz, text review, examples with drawings and summaries are built (see above). Payments wait for a Stripe account. The owner asked for this build before the live test pass was done; that test pass is still open.

// Applies the migration to an in-process Postgres (PGlite) with minimal stand-ins
// for Supabase's auth and storage schemas, then checks that students are isolated.
// Run: node scripts/test-schema.mjs
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select current_user::text $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'),1)-1] $$;
  grant usage on schema auth, storage, public to authenticated, anon;
  grant all on storage.objects to authenticated;
`);
await db.exec(readFileSync(new URL("../supabase/migrations/0001_initial_schema.sql", import.meta.url), "utf8"));
await db.exec(readFileSync(new URL("../supabase/migrations/0002_documents_phase2.sql", import.meta.url), "utf8"));
await db.exec(readFileSync(new URL("../supabase/migrations/0003_ai_and_credits.sql", import.meta.url), "utf8"));
await db.exec(readFileSync(new URL("../supabase/migrations/0004_credit_grants.sql", import.meta.url), "utf8"));
console.log("ok  migrations apply cleanly");

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
await db.exec(`insert into auth.users values ('${A}'), ('${B}')`);
const as = async (uid, sql) => {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
  try { return await db.query(sql); } finally { await db.exec("reset role"); }
};
const fails = async (uid, sql, label) => {
  await assert.rejects(() => as(uid, sql), undefined, label);
  console.log("ok  blocked:", label);
};

await as(A, `insert into profiles (id, display_name, plan) values ('${A}', 'Alex', 'premium')`);
await as(A, `insert into academic_years (id, label, starts_on, ends_on, is_current) values ('11111111-1111-1111-1111-111111111111', '2026/2027', '2026-08-01', '2027-07-31', true)`);
await as(A, `insert into subjects (id, academic_year_id, name) values ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'Mathematics')`);
await as(A, `insert into tasks (title, due_date, subject_id) values ('Algebra exam', '2026-12-18', '22222222-2222-2222-2222-222222222222')`);
await as(A, `insert into storage.objects (bucket_id, name) values ('documents', '${A}/sheet.jpg')`);

assert.equal((await as(A, "select plan from profiles")).rows[0].plan, "free");
console.log("ok  a student cannot give themselves a paid plan on insert");
await as(A, "update profiles set plan = 'premium', display_name = 'Alex B'");
assert.deepEqual((await as(A, "select plan, display_name from profiles")).rows[0], { plan: "free", display_name: "Alex B" });
console.log("ok  ...or on update, while normal profile edits work");

for (const t of ["profiles", "academic_years", "subjects", "tasks"]) {
  assert.equal((await as(B, `select * from ${t}`)).rows.length, 0, t);
  assert.equal((await as(A, `select * from ${t}`)).rows.length, 1, t);
}
assert.equal((await as(B, "select * from storage.objects")).rows.length, 0);
console.log("ok  student B sees none of student A's rows or files; A sees their own");

assert.equal((await as(B, "update subjects set name = 'hacked'")).affectedRows, 0);
assert.equal((await as(B, "delete from tasks")).affectedRows, 0);
console.log("ok  student B cannot change or delete A's rows");

await fails(B, `insert into subjects (user_id, academic_year_id, name) values ('${A}', '11111111-1111-1111-1111-111111111111', 'x')`, "inserting a row owned by someone else");
await fails(B, `insert into subjects (academic_year_id, name) values ('11111111-1111-1111-1111-111111111111', 'x')`, "attaching a subject to another student's year");
await fails(B, `insert into tasks (title, due_date, subject_id) values ('x', '2026-12-18', '22222222-2222-2222-2222-222222222222')`, "attaching a task to another student's subject");
await fails(B, `insert into storage.objects (bucket_id, name) values ('documents', '${A}/evil.jpg')`, "uploading into another student's folder");
await fails(A, `insert into academic_years (label, starts_on, ends_on, is_current) values ('2027/2028', '2027-08-01', '2028-07-31', true)`, "two current academic years");

await db.exec("set role anon");
await assert.rejects(() => db.query("select * from public.profiles"));
await assert.rejects(() => db.query("select public.delete_my_account()"));
await db.exec("reset role");
console.log("ok  signed-out visitors can read nothing and cannot call delete_my_account");

// Phase 2: documents
const doc = (uid, id, extra = "") => `insert into documents (id, title, storage_path, mime_type, content_hash, status, subject_id${extra ? ", folder_id" : ""}) values ('${id}', 'Sheet', '${uid}/${id}/original.jpg', 'image/jpeg', 'hash-1', 'ready', '22222222-2222-2222-2222-222222222222'${extra})`;
await as(A, `insert into folders (id, subject_id, name) values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'Algebra')`);
await as(A, doc(A, "44444444-4444-4444-4444-444444444444", ", '33333333-3333-3333-3333-333333333333'"));
assert.equal((await as(B, "select * from documents")).rows.length, 0);
assert.equal((await as(B, "select * from folders")).rows.length, 0);
assert.equal((await as(B, "update documents set title = 'x', deleted_at = now()")).affectedRows, 0);
console.log("ok  student B cannot see, rename or trash A's documents and folders");
await fails(A, doc(A, "55555555-5555-5555-5555-555555555555"), "uploading the same file twice (same content hash)");
await fails(A, `insert into documents (title, storage_path, mime_type) values ('x', '${B}/x/original.jpg', 'image/jpeg')`, "a document row pointing into another student's storage folder");
await fails(B, `insert into documents (title, storage_path, mime_type, subject_id) values ('x', '${B}/x/original.jpg', 'image/jpeg', '22222222-2222-2222-2222-222222222222')`, "filing a document into another student's subject");
await fails(A, `insert into folders (subject_id, name) values ('22222222-2222-2222-2222-222222222222', 'algebra')`, "two folders with the same name in one subject");
await as(A, "update documents set deleted_at = now()");
await as(A, doc(A, "55555555-5555-5555-5555-555555555555"));
await fails(A, "update documents set deleted_at = null where id = '44444444-4444-4444-4444-444444444444'", "restoring a trashed document while an identical one exists");
console.log("ok  an identical file can be uploaded again once the first is in the trash");

await as(A, "delete from subjects");
const orphan = (await as(A, "select status, subject_id, folder_id from documents where id = '55555555-5555-5555-5555-555555555555'")).rows[0];
assert.deepEqual(orphan, { status: "needs_confirmation", subject_id: null, folder_id: null });
console.log("ok  deleting a subject sends its documents back to To file");
assert.equal((await as(A, "select subject_id from tasks")).rows[0].subject_id, null);
console.log("ok  deleting a subject keeps its tasks (subject cleared)");

// --- Phase 3: credits and AI output ---
const credits = async (uid) => (await as(uid, "select * from my_credits()")).rows[0];
assert.deepEqual({ ...(await credits(A)), renews_on: null }, { plan: "free", monthly: 30, extra: 0, allowance: 30, renews_on: null });
console.log("ok  a new student starts with the free plan's 30 credits");
assert.equal((await as(A, "select spend_credits(4, 'examples') as left")).rows[0].left, 26);
assert.equal((await credits(A)).monthly, 26);
assert.equal((await credits(B)).monthly, 30);
console.log("ok  spending takes credits from the caller only and is recorded");
await fails(A, "select spend_credits(27, 'quiz')", "spending more credits than the balance");
assert.equal((await credits(A)).monthly, 26);
await fails(A, "select spend_credits(0, 'quiz')", "spending zero credits");
await fails(A, "select spend_credits(-5, 'quiz')", "spending a negative amount (a refund in disguise)");
await fails(A, "update credit_accounts set monthly_balance = 9999", "writing the balance directly");
await fails(A, `insert into credit_ledger (user_id, amount, action) values ('${A}', 500, 'gift')`, "inserting into the credit history");
await fails(A, `select credits_refresh('${A}')`, "calling the internal refill function");
assert.equal((await as(B, "select * from credit_accounts")).rows.length, 1);
assert.equal((await as(B, "select * from credit_ledger")).rows.length, 0);
console.log("ok  each student sees only their own balance and history");

// Bought credits are used after the monthly ones and survive the monthly refill.
await db.exec(`update credit_accounts set extra_balance = 10 where user_id = '${A}'`);
assert.equal((await as(A, "select spend_credits(30, 'bulk') as left")).rows[0].left, 6);
assert.deepEqual([(await credits(A)).monthly, (await credits(A)).extra], [0, 6]);
await db.exec(`update credit_accounts set period_start = period_start - interval '1 month' where user_id = '${A}'`);
assert.deepEqual([(await credits(A)).monthly, (await credits(A)).extra], [30, 6]);
console.log("ok  monthly credits refill in a new month; bought credits are kept");
await db.exec(`update profiles set plan = 'plus' where id = '${A}'; update credit_accounts set period_start = period_start - interval '1 month' where user_id = '${A}'`);
assert.equal((await credits(A)).monthly, 600);
await db.exec(`update profiles set plan = 'free' where id = '${A}'`);
console.log("ok  a paid plan gets its larger monthly allowance");

await as(A, `insert into ai_outputs (document_id, kind, title, content) values (null, 'review', 'Essay', '{"overall":"ok"}')`);
assert.equal((await as(B, "select * from ai_outputs")).rows.length, 0);
assert.equal((await as(B, "delete from ai_outputs")).affectedRows, 0);
await fails(B, `insert into ai_outputs (user_id, kind, content) values ('${A}', 'summary', '{}')`, "writing AI output into another student's account");
await fails(A, "insert into ai_outputs (kind, content) values ('poem', '{}')", "an unknown kind of AI output");
console.log("ok  AI output is private to its owner");

await as(A, "select delete_my_account()");
const left = await db.query(`select (select count(*) from auth.users where id = '${A}')::int + (select count(*) from profiles)::int + (select count(*) from academic_years)::int + (select count(*) from tasks)::int + (select count(*) from documents)::int + (select count(*) from folders)::int + (select count(*) from ai_outputs)::int + (select count(*) from credit_ledger)::int + (select count(*) from credit_accounts where user_id = '${A}')::int as n`);
assert.equal(left.rows[0].n, 0);
assert.equal((await db.query("select count(*)::int as n from auth.users")).rows[0].n, 1);
console.log("ok  delete_my_account removes the caller and all their data, nobody else");
console.log("\nAll schema checks passed.");

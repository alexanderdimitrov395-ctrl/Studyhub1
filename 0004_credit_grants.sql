-- Supabase gives new tables broad default privileges. Row-level security
-- already blocks every write below, but the grants should say the same thing.
revoke all on public.ai_outputs, public.credit_accounts, public.credit_ledger from anon;
revoke all on public.credit_accounts, public.credit_ledger from authenticated;
grant select on public.credit_accounts, public.credit_ledger to authenticated;
revoke all on public.ai_outputs from authenticated;
grant select, insert, delete on public.ai_outputs to authenticated;

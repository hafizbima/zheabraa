-- ============================================================
-- Zheabraa — FULL SETUP SQL (schema + semua migration)
-- Jalankan SEKALI di: Supabase Dashboard > SQL Editor
-- ============================================================

-- ########## schema.sql ##########

-- ============================================================
-- Gimme Money â€” Supabase schema (PostgreSQL + RLS + Realtime)
-- Jalankan sekali di: Supabase Dashboard > SQL Editor
-- (Auth wajib aktif: Authentication > Providers > Email)
-- ============================================================

-- ---------- wallets ----------
create table if not exists public.wallets (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'Dompet',
  color text not null default '#3B82F6',
  opening_balance integer not null default 0,
  sort_order integer not null default 0,
  deleted boolean not null default false,
  created_at bigint not null default 0,
  primary key (id, user_id)
);

create index if not exists idx_wallets_user on public.wallets (user_id);

alter table public.wallets enable row level security;

create policy "wallets_select" on public.wallets
  for select using (auth.uid() = user_id);
create policy "wallets_insert" on public.wallets
  for insert with check (auth.uid() = user_id);
create policy "wallets_update" on public.wallets
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "wallets_delete" on public.wallets
  for delete using (auth.uid() = user_id);

-- ---------- months ----------
create table if not exists public.months (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  label text not null,
  carry_over integer not null default 0,
  incomes jsonb not null default '[]'::jsonb,
  note text not null default '',
  created_at bigint not null default 0,
  primary key (id, user_id)
);

create index if not exists idx_months_user on public.months (user_id);

alter table public.months enable row level security;

create policy "months_select" on public.months
  for select using (auth.uid() = user_id);
create policy "months_insert" on public.months
  for insert with check (auth.uid() = user_id);
create policy "months_update" on public.months
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "months_delete" on public.months
  for delete using (auth.uid() = user_id);

-- ---------- categories ----------
create table if not exists public.categories (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  month_id text not null,
  name text not null,
  budget_amount integer not null default 0,
  goal_amount integer not null default 0,
  saved_amount integer not null default 0,
  goal_deadline text,
  color text not null default '#8B5CF6',
  sort_order integer not null default 0,
  created_at bigint not null default 0,
  primary key (id, user_id)
);

create index if not exists idx_categories_month on public.categories (user_id, month_id);

alter table public.categories enable row level security;

create policy "categories_select" on public.categories
  for select using (auth.uid() = user_id);
create policy "categories_insert" on public.categories
  for insert with check (auth.uid() = user_id);
create policy "categories_update" on public.categories
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "categories_delete" on public.categories
  for delete using (auth.uid() = user_id);

-- ---------- transactions ----------
create table if not exists public.transactions (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  month_id text not null,
  date text not null,
  amount integer not null default 0,
  type text not null default 'expense',
  category_id text,
  wallet_id text,
  to_wallet_id text,
  recurring_template_id text,
  description text not null default '',
  created_at bigint not null default 0,
  primary key (id, user_id)
);

create index if not exists idx_transactions_month on public.transactions (user_id, month_id);

alter table public.transactions enable row level security;

create policy "transactions_select" on public.transactions
  for select using (auth.uid() = user_id);
create policy "transactions_insert" on public.transactions
  for insert with check (auth.uid() = user_id);
create policy "transactions_update" on public.transactions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "transactions_delete" on public.transactions
  for delete using (auth.uid() = user_id);

-- ---------- recurring_templates ----------
create table if not exists public.recurring_templates (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  day_of_month integer not null default 1,
  amount integer not null default 0,
  category_id text,
  wallet_id text,
  description text not null default '',
  active boolean not null default true,
  created_at bigint not null default 0,
  primary key (id, user_id)
);

create index if not exists idx_templates_user on public.recurring_templates (user_id);

alter table public.recurring_templates enable row level security;

create policy "templates_select" on public.recurring_templates
  for select using (auth.uid() = user_id);
create policy "templates_insert" on public.recurring_templates
  for insert with check (auth.uid() = user_id);
create policy "templates_update" on public.recurring_templates
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "templates_delete" on public.recurring_templates
  for delete using (auth.uid() = user_id);

-- ---------- realtime ----------
alter publication supabase_realtime add table public.wallets;
alter publication supabase_realtime add table public.months;
alter publication supabase_realtime add table public.categories;
alter publication supabase_realtime add table public.transactions;


-- ########## migration-recurring-income.sql ##########

-- ============================================================
-- Migration: pemasukan berulang
-- 1. Kolom type pada recurring_templates ('expense' | 'income')
--    Template income menambah ke daftar Pemasukan bulan, bukan transaksi.
-- Jalankan SEKALI di Supabase Dashboard > SQL Editor.
-- Aman dijalankan ulang (no-op jika kolom sudah ada).
-- ============================================================

alter table public.recurring_templates add column if not exists type text not null default 'expense';

-- ########## migration-category-key.sql ##########

-- Kategori stabil antar bulan: kolom `key` (slug) jadi identitas, bukan id (id berganti tiap bulan).
-- Jalankan sekali di: Supabase Dashboard > SQL Editor
alter table public.categories add column if not exists key text;

-- Backfill key dari nama untuk data lama
update public.categories
set key = lower(regexp_replace(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g'), '^-+|-+$', '', 'g'))
where key is null or key = '';

create index if not exists idx_categories_key on public.categories (user_id, month_id, key);


-- ########## migration-rls-referential.sql ##########
alter table public.recurring_templates add column if not exists to_wallet_id text;

-- RLS referensial: cegah transaksi/template menunjuk kategori atau dompet milik user lain
-- (sebelumnya kategori_id/wallet_id adalah teks bebas tanpa cek kepemilikan).
-- Jalankan sekali di: Supabase Dashboard > SQL Editor

drop policy if exists "transactions_insert" on public.transactions;
create policy "transactions_insert" on public.transactions
  for insert with check (
    auth.uid() = user_id
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = auth.uid()))
    and (wallet_id is null or exists (select 1 from public.wallets w where w.id = wallet_id and w.user_id = auth.uid() and w.deleted = false))
    and (to_wallet_id is null or exists (select 1 from public.wallets w where w.id = to_wallet_id and w.user_id = auth.uid() and w.deleted = false))
  );

drop policy if exists "transactions_update" on public.transactions;
create policy "transactions_update" on public.transactions
  for update using (auth.uid() = user_id) with check (
    auth.uid() = user_id
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = auth.uid()))
    and (wallet_id is null or exists (select 1 from public.wallets w where w.id = wallet_id and w.user_id = auth.uid() and w.deleted = false))
    and (to_wallet_id is null or exists (select 1 from public.wallets w where w.id = to_wallet_id and w.user_id = auth.uid() and w.deleted = false))
  );

drop policy if exists "templates_insert" on public.recurring_templates;
create policy "templates_insert" on public.recurring_templates
  for insert with check (
    auth.uid() = user_id
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = auth.uid()))
    and (wallet_id is null or exists (select 1 from public.wallets w where w.id = wallet_id and w.user_id = auth.uid() and w.deleted = false))
    and (to_wallet_id is null or exists (select 1 from public.wallets w where w.id = to_wallet_id and w.user_id = auth.uid() and w.deleted = false))
  );

drop policy if exists "templates_update" on public.recurring_templates;
create policy "templates_update" on public.recurring_templates
  for update using (auth.uid() = user_id) with check (
    auth.uid() = user_id
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = auth.uid()))
    and (wallet_id is null or exists (select 1 from public.wallets w where w.id = wallet_id and w.user_id = auth.uid() and w.deleted = false))
    and (to_wallet_id is null or exists (select 1 from public.wallets w where w.id = to_wallet_id and w.user_id = auth.uid() and w.deleted = false))
  );


-- ########## migration-recurring-transfer.sql ##########

-- Tambah kolom to_wallet_id pada recurring_templates untuk transfer berulang
-- Jalankan sekali di: Supabase Dashboard > SQL Editor
alter table public.recurring_templates add column if not exists to_wallet_id text;
create index if not exists idx_templates_to_wallet on public.recurring_templates (user_id, to_wallet_id);

-- ########## migration-bill-payment.sql ##########

alter table public.transactions add column if not exists recurring_template_id text;
create index if not exists idx_transactions_recurring_template on public.transactions (user_id, recurring_template_id);

-- ########## migration-budget-templates.sql ##########

create table if not exists public.budget_templates (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  categories jsonb not null default '[]'::jsonb,
  created_at bigint not null default 0,
  primary key (id, user_id)
);

create index if not exists idx_budget_templates_user on public.budget_templates (user_id);
alter table public.budget_templates enable row level security;

drop policy if exists "budget_templates_select" on public.budget_templates;
create policy "budget_templates_select" on public.budget_templates
  for select using (auth.uid() = user_id);
drop policy if exists "budget_templates_insert" on public.budget_templates;
create policy "budget_templates_insert" on public.budget_templates
  for insert with check (auth.uid() = user_id);
drop policy if exists "budget_templates_update" on public.budget_templates;
create policy "budget_templates_update" on public.budget_templates
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "budget_templates_delete" on public.budget_templates;
create policy "budget_templates_delete" on public.budget_templates
  for delete using (auth.uid() = user_id);

-- ########## migration-category-savings.sql ##########
alter table public.categories add column if not exists saved_amount integer not null default 0;

-- ########## migration-recurring-skip.sql ##########
alter table public.recurring_templates add column if not exists skip_months jsonb not null default '[]'::jsonb;

-- ########## migration-features.sql & carry-over ##########
alter table public.months add column if not exists note text not null default '';
alter table public.months add column if not exists carry_over_wallet_id text;
alter table public.categories add column if not exists goal_amount integer not null default 0;
alter table public.categories add column if not exists goal_deadline text;

-- Required next steps: run migration-financial-integrity.sql and migration-virtual-savings.sql before deploying the current frontend.


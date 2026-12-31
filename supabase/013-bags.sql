-- 013: bags — the packet of beans itself, logged once.
--
-- Run this in the Supabase dashboard: SQL Editor -> New query -> Run.
-- schema.sql now includes this table for fresh setups.
--
-- Why its own table rather than more columns on brews: a bag outlives the
-- cups made from it. Retyping the roastery, origin and roast date on every
-- brew is how a log stops getting filled in; picking the bag copies those
-- fields onto the brew and links the two rows.
--
-- Remaining weight is DERIVED, never stored: bag.size_g minus the dose_g of
-- every brew linked to it (bagSummary in src/bagInventory.js). Editing a brew's dose
-- or deleting a brew therefore keeps the number honest with no bookkeeping.
-- A manual "remaining" field would be a second source of truth that drifts.
--
-- Bags hold the single-bean fields only — bean_name (roastery / lot),
-- origin, process, roast_level, roast_date. A blend's components stay a
-- per-brew detail (blend_components on brews), since the share of each bean
-- is a property of the cup being brewed.
--
-- bag_id on brews is nullable: existing rows and bagless brews are fine, and
-- deleting a bag leaves its brews intact with their typed-in bean fields
-- (on delete set null). RLS keeps bags private; the app only offers the
-- signed-in user's own bags in the picker.

create table if not exists bags (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users not null default auth.uid(),
  created_at   timestamptz not null default now(),
  bean_name    text,           -- roastery / bean name, same meaning as on brews
  origin       text,
  process      text,
  roast_level  text,
  roast_date   date,
  size_g       numeric not null check (size_g > 0)
);

create index if not exists bags_user_created_idx
  on bags (user_id, created_at desc);

alter table bags enable row level security;

drop policy if exists "Users can view their own bags" on bags;
create policy "Users can view their own bags"
on bags for select
using (auth.uid() = user_id);

drop policy if exists "Users can insert their own bags" on bags;
create policy "Users can insert their own bags"
on bags for insert
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own bags" on bags;
create policy "Users can update their own bags"
on bags for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own bags" on bags;
create policy "Users can delete their own bags"
on bags for delete
using (auth.uid() = user_id);

grant select, insert, update, delete on table bags to authenticated;

-- A brew brewed from a bag points at it. Deleting the bag must not delete or
-- block the brew history, so the foreign key nulls the link instead.
alter table brews add column if not exists bag_id uuid references bags(id) on delete set null;

-- History/bag summaries read "brews for this bag" when computing remaining.
create index if not exists brews_bag_idx on brews (bag_id);

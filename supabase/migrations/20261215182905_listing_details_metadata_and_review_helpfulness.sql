-- Add structured Google Play-style metadata to MAS listings and review helpfulness voting.
-- Existing listings retain NULL for declarations that developers have not supplied.

alter table public.listings
  add column if not exists age_rating text,
  add column if not exists contains_ads boolean,
  add column if not exists has_in_app_purchases boolean,
  add column if not exists permissions text[],
  add column if not exists data_safety_shared text[],
  add column if not exists data_safety_collected text[],
  add column if not exists data_safety_encrypted_in_transit boolean,
  add column if not exists data_safety_deletion_available boolean,
  add column if not exists data_safety_deletion_url text,
  add column if not exists data_safety_updated_at timestamptz,
  add column if not exists privacy_policy_url text,
  add column if not exists support_email text,
  add column if not exists support_address text;

alter table public.listings
  alter column age_rating set default 'Not rated';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.listings'::regclass
      and conname = 'listings_age_rating_check'
  ) then
    alter table public.listings
      add constraint listings_age_rating_check
      check (age_rating is null or age_rating in ('3+', '7+', '12+', '16+', '18+', 'Not rated'));
  end if;
end $$;

alter table public.reviews
  add column if not exists helpful_count integer not null default 0,
  add column if not exists not_helpful_count integer not null default 0;

create table if not exists public.review_votes (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  is_helpful boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint review_votes_review_user_key unique (review_id, user_id)
);

create index if not exists review_votes_review_id_idx
  on public.review_votes(review_id);

alter table public.review_votes enable row level security;

drop policy if exists review_votes_select_own on public.review_votes;
create policy review_votes_select_own
  on public.review_votes for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists review_votes_insert_own on public.review_votes;
create policy review_votes_insert_own
  on public.review_votes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.reviews r
      where r.id = review_id and r.user_id <> (select auth.uid())
    )
  );

drop policy if exists review_votes_update_own on public.review_votes;
create policy review_votes_update_own
  on public.review_votes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.reviews r
      where r.id = review_id and r.user_id <> (select auth.uid())
    )
  );

drop policy if exists review_votes_delete_own on public.review_votes;
create policy review_votes_delete_own
  on public.review_votes for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.review_votes from anon, authenticated, public;
grant select, delete on table public.review_votes to authenticated;
grant insert (review_id, user_id, is_helpful) on table public.review_votes to authenticated;
grant update (is_helpful) on public.review_votes to authenticated;

create schema if not exists private;

create or replace function private.sync_review_helpfulness_counts()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    update public.reviews
    set helpful_count = helpful_count + case when new.is_helpful then 1 else 0 end,
        not_helpful_count = not_helpful_count + case when new.is_helpful then 0 else 1 end
    where id = new.review_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.reviews
    set helpful_count = greatest(0, helpful_count - case when old.is_helpful then 1 else 0 end),
        not_helpful_count = greatest(0, not_helpful_count - case when old.is_helpful then 0 else 1 end)
    where id = old.review_id;
    return old;
  else
    update public.reviews
    set helpful_count = greatest(0, helpful_count + (new.is_helpful::integer - old.is_helpful::integer)),
        not_helpful_count = greatest(0, not_helpful_count + (old.is_helpful::integer - new.is_helpful::integer))
    where id = new.review_id;
    return new;
  end if;
end;
$$;

revoke all on function private.sync_review_helpfulness_counts() from public, anon, authenticated;

drop trigger if exists review_votes_sync_helpfulness on public.review_votes;
create trigger review_votes_sync_helpfulness
after insert or update of is_helpful or delete on public.review_votes
for each row execute function private.sync_review_helpfulness_counts();

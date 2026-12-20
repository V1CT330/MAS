-- Developer follows for public developer profiles.
create table if not exists public.developer_follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references public.profiles(id) on delete cascade,
  developer_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint developer_follows_not_self check (follower_id <> developer_id),
  constraint developer_follows_unique unique (follower_id, developer_id)
);

create index if not exists developer_follows_developer_idx
  on public.developer_follows (developer_id, created_at desc);

alter table public.developer_follows enable row level security;

drop policy if exists developer_follows_public_read on public.developer_follows;
create policy developer_follows_public_read
  on public.developer_follows for select
  to anon, authenticated
  using (true);

drop policy if exists developer_follows_insert_own on public.developer_follows;
create policy developer_follows_insert_own
  on public.developer_follows for insert
  to authenticated
  with check (
    (select auth.uid()) = follower_id
    and follower_id <> developer_id
    and exists (
      select 1 from public.profiles p
      where p.id = developer_id
        and p.is_developer = true
        and p.suspended = false
    )
  );

drop policy if exists developer_follows_delete_own on public.developer_follows;
create policy developer_follows_delete_own
  on public.developer_follows for delete
  to authenticated
  using ((select auth.uid()) = follower_id);

grant select on public.developer_follows to anon, authenticated;
grant insert, delete on public.developer_follows to authenticated;

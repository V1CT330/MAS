-- Keep developer-profile conversations completely separate from MAS Social messages.
create table if not exists public.developer_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint developer_messages_not_self check (sender_id <> recipient_id),
  constraint developer_messages_body_length check (char_length(btrim(body)) between 1 and 4000)
);

create index if not exists developer_messages_sender_created_idx
  on public.developer_messages (sender_id, created_at desc);
create index if not exists developer_messages_recipient_created_idx
  on public.developer_messages (recipient_id, created_at desc);

alter table public.developer_messages enable row level security;

revoke all on table public.developer_messages from anon, authenticated;
grant select, insert on table public.developer_messages to authenticated;
grant update (read_at) on table public.developer_messages to authenticated;

drop policy if exists "Participants can read developer messages" on public.developer_messages;
create policy "Participants can read developer messages"
  on public.developer_messages for select to authenticated
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

drop policy if exists "Users can send developer messages" on public.developer_messages;
create policy "Users can send developer messages"
  on public.developer_messages for insert to authenticated
  with check (
    auth.uid() = sender_id
    and sender_id <> recipient_id
    and char_length(btrim(body)) between 1 and 4000
  );

drop policy if exists "Recipients can mark developer messages read" on public.developer_messages;
create policy "Recipients can mark developer messages read"
  on public.developer_messages for update to authenticated
  using (auth.uid() = recipient_id)
  with check (auth.uid() = recipient_id);

-- Enable live inbox refreshes without subscribing the Social app to this table.
alter publication supabase_realtime add table public.developer_messages;

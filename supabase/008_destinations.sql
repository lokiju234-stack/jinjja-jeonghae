-- 008 — 여행지: 계획 방식을 고른 뒤 "어디로 갈지 정했어요 / 아직 안 정했어요(추천 받기)"
--   events.destination : 확정된 여행지 (방장만 바꿀 수 있음 — 기존 events_update 정책: owner_id = auth.uid())
--   events.dest_mode   : '' 아직 안 물음 · 'set' 정했어요 · 'ask' 팀원들한테 추천 받기(어디로 탭이 생김)
--   dest_ideas         : 여행지 후보 (멤버 누구나 올림, 올린 사람·방장만 고치거나 지움)
--   dest_votes         : 후보마다 1인 1표 (여러 후보에 각각 누를 수 있음)
-- SQL Editor 에서 실행하세요. 여러 번 실행해도 안전합니다.

alter table public.events add column if not exists destination text not null default '';
alter table public.events add column if not exists dest_mode text not null default '';
do $$ begin
  alter table public.events add constraint events_dest_mode_chk check (dest_mode in ('', 'set', 'ask'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.events add constraint events_destination_chk check (char_length(destination) <= 40);
exception when duplicate_object then null; end $$;

create table if not exists public.dest_ideas (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 40),
  link       text not null default '' check (char_length(link) <= 500 and (link = '' or link ~* '^https?://')),
  memo       text not null default '' check (char_length(memo) <= 200),
  created_by uuid default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists dest_ideas_event_idx on public.dest_ideas(event_id);

create table if not exists public.dest_votes (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  idea_id    uuid not null references public.dest_ideas(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_by uuid default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (idea_id, user_id)
);
create index if not exists dest_votes_event_idx on public.dest_votes(event_id);

create or replace function public.dest_idea_in(eid uuid, iid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from dest_ideas where id = iid and event_id = eid);
$$;
revoke execute on function public.dest_idea_in(uuid, uuid) from public, anon;
grant execute on function public.dest_idea_in(uuid, uuid) to authenticated;

alter table public.dest_ideas enable row level security;
alter table public.dest_votes enable row level security;

drop policy if exists dest_ideas_select on public.dest_ideas;
drop policy if exists dest_ideas_insert on public.dest_ideas;
drop policy if exists dest_ideas_update on public.dest_ideas;
drop policy if exists dest_ideas_delete on public.dest_ideas;
create policy dest_ideas_select on public.dest_ideas for select to authenticated using (public.is_member(event_id));
create policy dest_ideas_insert on public.dest_ideas for insert to authenticated
  with check (created_by = auth.uid() and public.is_member(event_id));
create policy dest_ideas_update on public.dest_ideas for update to authenticated
  using (public.is_member(event_id) and (created_by = auth.uid() or public.is_event_owner(event_id)))
  with check (public.is_member(event_id));
create policy dest_ideas_delete on public.dest_ideas for delete to authenticated
  using (created_by = auth.uid() or public.is_event_owner(event_id));

drop policy if exists dest_votes_select on public.dest_votes;
drop policy if exists dest_votes_insert on public.dest_votes;
drop policy if exists dest_votes_delete on public.dest_votes;
create policy dest_votes_select on public.dest_votes for select to authenticated using (public.is_member(event_id));
create policy dest_votes_insert on public.dest_votes for insert to authenticated
  with check (user_id = auth.uid() and created_by = auth.uid() and public.is_member(event_id) and public.dest_idea_in(event_id, idea_id));
create policy dest_votes_delete on public.dest_votes for delete to authenticated using (user_id = auth.uid());

revoke all on public.dest_ideas, public.dest_votes from anon;
grant select, insert, update, delete on public.dest_ideas to authenticated;
grant select, insert, delete on public.dest_votes to authenticated;

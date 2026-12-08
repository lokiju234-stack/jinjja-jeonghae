-- 005 — 일정 짜는 방식 4가지 + 일정 댓글·좋아요 + 구역 담당
--   owner    : 나빼고 다 P예요   — 방장이 전부 짜고, 멤버는 댓글로 의견
--   together : 다같이 정해요     — 뼈대는 방장, 세부 일정은 누구나 후보로 올리고 좋아요·댓글로 정해 방장이 확정
--   zones    : 구역을 나눠요     — 방장이 구간마다 담당을 정하면, 담당자가 자기 구간 일정을 짬
--   free     : 자유롭게 정해요   — 누구나 뼈대부터 일정까지 (예전 방식)
-- SQL Editor 에서 실행하세요. 여러 번 실행해도 안전합니다.

alter table public.events add column if not exists plan_mode text not null default 'free';
do $$ begin
  alter table public.events add constraint events_plan_mode_chk check (plan_mode in ('owner','together','zones','free'));
exception when duplicate_object then null; end $$;

alter table public.plan_segments add column if not exists assignee uuid references auth.users(id) on delete set null;
alter table public.plan_items add column if not exists status text not null default 'set';
do $$ begin
  alter table public.plan_items add constraint plan_items_status_chk check (status in ('set','proposal'));
exception when duplicate_object then null; end $$;

create table if not exists public.plan_comments (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  item_id    uuid not null references public.plan_items(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 500),
  created_by uuid default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists plan_comments_event_idx on public.plan_comments(event_id);

create table if not exists public.plan_votes (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  item_id    uuid not null references public.plan_items(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_by uuid default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (item_id, user_id)
);
create index if not exists plan_votes_event_idx on public.plan_votes(event_id);

-- ─────────────────────────────────────────────
-- 권한 판단 함수
-- ─────────────────────────────────────────────
create or replace function public.plan_mode_of(eid uuid) returns text
language sql stable security definer set search_path = public as $$
  select plan_mode from events where id = eid;
$$;

-- 이 날(null = 아이디어 보관함)이 내 담당 구간인지
create or replace function public.plan_my_zone(eid uuid, day smallint) returns boolean
language sql stable security definer set search_path = public as $$
  select day is null or exists (
    select 1 from plan_segments s
    where s.event_id = eid and s.assignee = auth.uid() and day between s.start_day and s.end_day);
$$;

-- 일정 하나를 쓰거나 고칠 수 있는지 (방장은 항상 가능)
create or replace function public.plan_item_ok(eid uuid, day smallint, st text, creator uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member(eid) and (
    public.is_event_owner(eid) or case public.plan_mode_of(eid)
      when 'free' then true
      when 'together' then st = 'proposal' and creator = auth.uid()
      when 'zones' then public.plan_my_zone(eid, day)
      else false end);
$$;

-- 뼈대(구간)를 만들고 고칠 수 있는지
create or replace function public.plan_skeleton_ok(eid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_event_owner(eid) or (public.is_member(eid) and public.plan_mode_of(eid) = 'free');
$$;

-- 댓글·좋아요가 같은 여행의 일정에 달리는지
create or replace function public.plan_item_in(eid uuid, iid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from plan_items where id = iid and event_id = eid);
$$;

-- ─────────────────────────────────────────────
-- 행 수준 보안
-- ─────────────────────────────────────────────
drop policy if exists plan_items_insert on public.plan_items;
drop policy if exists plan_items_update on public.plan_items;
drop policy if exists plan_items_delete on public.plan_items;
create policy plan_items_insert on public.plan_items for insert to authenticated
  with check (created_by = auth.uid() and public.plan_item_ok(event_id, day_index, status, created_by));
create policy plan_items_update on public.plan_items for update to authenticated
  using (public.plan_item_ok(event_id, day_index, status, created_by))
  with check (public.plan_item_ok(event_id, day_index, status, created_by));
create policy plan_items_delete on public.plan_items for delete to authenticated
  using (public.is_event_owner(event_id) or (created_by = auth.uid() and public.plan_item_ok(event_id, day_index, status, created_by)));

drop policy if exists plan_segments_insert on public.plan_segments;
drop policy if exists plan_segments_update on public.plan_segments;
drop policy if exists plan_segments_delete on public.plan_segments;
create policy plan_segments_insert on public.plan_segments for insert to authenticated
  with check (created_by = auth.uid() and public.plan_skeleton_ok(event_id)
              and (assignee is null or public.all_members(event_id, array[assignee])));
create policy plan_segments_update on public.plan_segments for update to authenticated
  using (public.plan_skeleton_ok(event_id))
  with check (public.plan_skeleton_ok(event_id) and (assignee is null or public.all_members(event_id, array[assignee])));
create policy plan_segments_delete on public.plan_segments for delete to authenticated
  using (public.is_event_owner(event_id) or (created_by = auth.uid() and public.plan_skeleton_ok(event_id)));

alter table public.plan_comments enable row level security;
alter table public.plan_votes    enable row level security;
drop policy if exists plan_comments_select on public.plan_comments;
drop policy if exists plan_comments_insert on public.plan_comments;
drop policy if exists plan_comments_delete on public.plan_comments;
create policy plan_comments_select on public.plan_comments for select to authenticated using (public.is_member(event_id));
create policy plan_comments_insert on public.plan_comments for insert to authenticated
  with check (created_by = auth.uid() and public.is_member(event_id) and public.plan_item_in(event_id, item_id));
create policy plan_comments_delete on public.plan_comments for delete to authenticated
  using (created_by = auth.uid() or public.is_event_owner(event_id));

drop policy if exists plan_votes_select on public.plan_votes;
drop policy if exists plan_votes_insert on public.plan_votes;
drop policy if exists plan_votes_delete on public.plan_votes;
create policy plan_votes_select on public.plan_votes for select to authenticated using (public.is_member(event_id));
create policy plan_votes_insert on public.plan_votes for insert to authenticated
  with check (user_id = auth.uid() and created_by = auth.uid() and public.is_member(event_id) and public.plan_item_in(event_id, item_id));
create policy plan_votes_delete on public.plan_votes for delete to authenticated using (user_id = auth.uid());

revoke all on public.plan_comments, public.plan_votes from anon;
grant select, insert, delete on public.plan_comments, public.plan_votes to authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'public.plan_mode_of(uuid)', 'public.plan_my_zone(uuid, smallint)', 'public.plan_item_ok(uuid, smallint, text, uuid)',
    'public.plan_skeleton_ok(uuid)', 'public.plan_item_in(uuid, uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

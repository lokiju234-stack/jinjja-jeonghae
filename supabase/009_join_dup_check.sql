-- 009 — 초대 링크로 참여할 때 같은 이름의 멤버가 이미 있는지 확인 (다른 계정으로 또 들어오는 것 막기)
--   이름 목록은 돌려주지 않고 있다/없다만 알려 줌. 로그인한 사람만 호출 가능.
-- SQL Editor 에서 실행하세요. 여러 번 실행해도 안전합니다.

create or replace function public.member_name_taken(p_code text, p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from event_members m join events e on e.id = m.event_id
    where e.code = p_code
      and m.user_id <> auth.uid()
      and lower(btrim(m.display_name)) = lower(btrim(coalesce(p_name, '')))
  );
$$;
revoke execute on function public.member_name_taken(text, text) from public, anon;
grant execute on function public.member_name_taken(text, text) to authenticated;

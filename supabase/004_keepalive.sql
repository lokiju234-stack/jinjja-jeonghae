-- 004 — 무료 요금제 자동 일시정지(7일 무활동) 방지용 가벼운 핑
-- .github/workflows/keepalive.yml 이 며칠마다 anon 키로 호출합니다.
-- 어떤 데이터도 읽지 않고 1만 돌려줍니다.
create or replace function public.keepalive()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$ select 1 $$;

revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;

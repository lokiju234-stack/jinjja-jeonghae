-- 006 — 여행 길이(추천 기준 박 수)를 6박 7일 → 최대 59박 60일까지
-- SQL Editor 에서 실행하세요. 여러 번 실행해도 안전합니다.
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.events'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%default_nights%'
  loop
    execute format('alter table public.events drop constraint %I', c);
  end loop;
  alter table public.events add constraint events_default_nights_check check (default_nights between 0 and 59);
end $$;

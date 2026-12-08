-- 007 — "날짜부터 정해요" 진행 순서
--   dates_first = true 이면 날짜가 확정될 때까지 일정표·준비물·정산·다이어리 탭을 잠그고
--   '지금 할 일' 안내가 날짜부터 하도록 이끕니다. 방장만 바꿀 수 있습니다(events_update 정책: owner_id = auth.uid()).
-- SQL Editor 에서 실행하세요. 여러 번 실행해도 안전합니다.

alter table public.events add column if not exists dates_first boolean not null default false;

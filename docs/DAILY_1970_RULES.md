# 일자료 기반 비교 = 1970년부터, 시간자료 기반 = 1990년부터 (2026-11-29)

공식 일자료(ASOS)는 8개 지점이 1970-01-01부터, 시간자료는 1990-01-01부터 있다. 실시간·예보 화면의 '전체(all) 기준'은 이제 자료 종류별로 시작 해가 다르다.

## 일자료 기준(1970~)
`rt-baseline.mjs` 의 `dailyPeriods(refYmd, store)`·`dailyFromYear(store, refYmd)`.
- 시작 해 = 1970. 단 그 지점의 일자료가 늦게 시작하거나 듬성듬성하면(그 해 일자료 90% 이상인 해가 구간의 90% 미만) 충분한 해부터로 늦춘다. 끝내 안 되면 1990. 라벨(`1970년 이후 평균`)에 실제 시작 해가 나온다.
- 적용: `dailyReference`(예보 최고·최저 vs 평균·기록, 날씨 기록 화면의 최고·최저 기록, 이번 주 편차·주말 질문), `ytdCompare`(올해 누적), `firstHotSeasons`·`rt-season.mjs`(첫 30℃·첫 영하·첫 신적설·마지막 30℃, 일자료 사건).
- 응답: `/api/rt/forecast`·`/api/rt/records` 의 `dailyPeriods`(일자료 기준 3개). 기존 `periods` 는 시간자료 기준(1990~)으로 그대로.
- DB 저장본(`wx_baseline_snapshot`)의 일자료 판 이름은 `ref1-d1970`(시간자료는 `ref1`)이라 옛 1990판 일자료 분포를 읽지 않는다. 옛 행은 지우지 않는다.

## 1990에 남는 것(시간자료가 필요)
지금 기온 순위(`now_rank`)·1시간 강수 기록(`rain1h`)·시간별/72시간 예보와 평균 차이·열대야 추정(`first-warm-night`)·지역별 지금 기온·출퇴근 질문·산책/러닝 조건·오늘의 이야기 중 일자료·시간 혼합 선별 규칙(이야기 카탈로그의 `derivedCompare`·`dailyCompare` 직접 호출).
화면 기준 선택의 '전체 기간' = 비교마다 위 시작 해(라벨·range 참고).

## 명절 시계열
`public/date-weather.js` `EV_DEFAULT_FROM.holiday = 1970`(일자료 시작 해). 설날·추석 양력 날짜는 `calendar_events`(1900~)에 이미 있어 추가 시딩 없음.

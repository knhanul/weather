// 절기·복날 '의미 검증': 이름이 말하는 것(겨울이 시작된다, 대한이 더 춥다, 더위가 꺾인다 …)이
// 그해 같은 관측소 공식 일자료(ASOS 일평균·최고·최저·강수·적설)로 실제로 그랬는지 판정한다.
// 읽기 전용 순수 계산. 결측은 0 으로 세지 않고, 판정할 수 없으면 unavailable, 아직 기간이 끝나지 않았으면 pending.
// 규칙 문서: docs/WEATHER_CONTEXT.md '절기 의미 검증'.
import { ymdToDn, dnToYmd } from "./stats-engine.mjs";
import { seasonDates, shiftDate } from "./season-calendar.mjs";

const fin = (v) => (Number.isFinite(v) ? v : null);
const avgOf = (xs) => {
  const a = xs.filter(Number.isFinite);
  return a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
};
const gap = (a, b) => ymdToDn(a) - ymdToDn(b); // a - b (일)
// 같은 해 1월 1일 기준 몇째 날(0부터). 다음 해 1월이면 365 이상, 전년 12월이면 음수.
export const dayOfYear = (date, year) => ymdToDn(date) - ymdToDn(`${year}-01-01`);
// 평균 날짜 표시용: 평년(2001년) 달력으로 'M월 D일' (365 이상이면 '다음 해 …', 음수면 '전년 …').
export function doyLabel(doy) {
  if (!Number.isFinite(doy)) return null;
  const n = Math.round(doy);
  const d = dnToYmd(ymdToDn("2001-01-01") + n);
  const label = `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;
  return n >= 365 ? `다음 해 ${label}` : n < 0 ? `전년 ${label}` : label;
}
const md = (d) => (d ? `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일` : null);
const dayDiffText = (days, term) =>
  days === 0 ? `${term} 당일` : `${term}보다 ${Math.abs(days)}일 ${days > 0 ? "늦게" : "먼저"}`;

// 기상학적 계절 시작(기상청 기후분석 정의): 일평균기온 9일 이동평균이
// 봄 5℃ 이상·여름 20℃ 이상으로 올라간 뒤 다시 내려가지 않는 첫날 / 가을 20℃ 미만·겨울 5℃ 미만으로 내려간 뒤 다시 올라가지 않는 첫날.
export const SEASON_RULES = {
  입춘: { season: "봄", thr: 5, up: true, from: "02-01", to: "05-31" },
  입하: { season: "여름", thr: 20, up: true, from: "04-01", to: "07-31" },
  입추: { season: "가을", thr: 20, up: false, from: "08-01", to: "11-30" },
  입동: { season: "겨울", thr: 5, up: false, from: "10-15", to: "01-31" },
};
export const MEANINGS = {
  입춘: "봄이 시작된다",
  입하: "여름이 시작된다",
  입추: "가을이 시작된다",
  입동: "겨울이 시작된다",
  소서: "작은 더위 — 대서보다 덜 덥다",
  대서: "큰 더위 — 소서보다 더 덥다",
  소한: "작은 추위 — 대한보다 덜 춥다",
  대한: "큰 추위 — 소한보다 더 춥다",
  처서: "더위가 그친다",
  한로: "찬 이슬이 맺힌다",
  상강: "서리가 내린다",
  소설: "첫눈이 내린다",
  대설: "눈이 많이 내린다",
  경칩: "겨울잠 자던 개구리가 깬다 (날이 풀린다)",
  초복: "삼복 더위의 시작 — 한여름 가장 더운 때",
  중복: "삼복 더위의 한가운데 — 가장 더운 때",
  말복: "삼복 더위의 끝 — 아직 가장 더운 때",
  우수: "눈이 비로 바뀌고 얼음이 녹는다",
  춘분: "낮과 밤의 길이가 같다",
  청명: "하늘이 맑고 밝아진다",
  곡우: "곡식을 키우는 봄비가 내린다",
  소만: "만물이 자라 가득 찬다",
  망종: "보리를 거두고 모를 심는다",
  하지: "낮이 가장 길다",
  백로: "흰 이슬이 맺힌다",
  추분: "낮과 밤의 길이가 같다",
  동지: "밤이 가장 길다",
};
export const MEANING_KIND = {
  입춘: "season",
  입하: "season",
  입추: "season",
  입동: "season",
  소서: "pairHot",
  대서: "pairHot",
  소한: "pairCold",
  대한: "pairCold",
  처서: "heatEnd",
  한로: "frost",
  상강: "frost",
  소설: "snow",
  대설: "snow",
  경칩: "thaw",
  초복: "bok",
  중복: "bok",
  말복: "bok",
};
export const MEANING_METHODS = {
  season:
    "기상청 기상학적 계절 정의: 일평균기온의 9일 이동평균(그날 ±4일, 9일 중 7일 이상 관측)이 기준을 넘어 다시 돌아가지 않는 첫날. 봄 5℃↑, 여름 20℃↑, 가을 20℃↓(미만), 겨울 5℃↓(미만). 탐색 기간 봄 2/1~5/31, 여름 4/1~7/31, 가을 8/1~11/30, 겨울 10/15~다음 해 1/31. 그 시작일이 절기 당일이나 그 전이면 '맞음'.",
  pairHot:
    "소서·대서 각각 당일 ±3일(7일, 6일 이상 관측) 일평균기온 평균을 비교. 대서 쪽이 0.1℃ 넘게 더 더우면 '맞음'.",
  pairCold:
    "소한·대한 각각 당일 ±3일(7일, 6일 이상 관측) 일평균기온 평균을 비교. 대한 쪽이 0.1℃ 넘게 더 추우면 '맞음'.",
  heatEnd:
    "처서 다음 날부터 9월 30일까지 일최고기온 30℃ 이상인 날을 셈(관측 90% 이상). 하나도 없으면 '맞음'. 처서 전 15일의 30℃ 이상 일수도 함께 표시.",
  frost:
    "9월 1일부터 다음 해 2월 말까지 일최저기온이 처음 기준 이하로 내려간 날. 한로는 3℃ 이하(찬 이슬·서리가 생길 수 있는 기온), 상강은 0℃ 이하(영하). 첫날이 절기 + 7일 이내(그 전 포함)면 '맞음'. 서리·이슬 자체는 관측 자료에 없어 기온으로 대신합니다.",
  snow:
    "절기 앞뒤 7일(15일) 중 신적설 또는 적설이 0cm보다 큰 날이 있으면 '맞음'. 첫 적설은 10월 1일 이후 처음 눈이 쌓인(신적설·적설>0) 날로, 눈발만 날린 '첫눈' 목측과는 다릅니다. 적설 공란은 강수처럼 눈 없음으로 봅니다.",
  thaw:
    "전년 12월 1일부터 4월 30일까지 일평균기온이 마지막으로 0℃ 이하였던 날의 다음 날을 '영상 정착일'로 봄. 정착일이 경칩 당일이나 그 전이면 '맞음'.",
  bok: "복날 일최고기온이 그해 6~9월(122일, 110일 이상 관측) 중 몇째로 더운지(같은 값은 같은 순위). 가장 더운 30일 안(30위 이내)이면 '맞음'. 그해 가장 더운 날도 함께 표시.",
};

function makeReader(daily, today) {
  const last = daily.lastDate && daily.lastDate < today ? daily.lastDate : shiftDate(today, -1);
  const v = (d, k) => {
    if (!d || d >= today) return null;
    const i = ymdToDn(d) - daily.base;
    if (i < 0 || i >= daily.n || !daily.present[i]) return null;
    return fin(daily[k]?.[i]);
  };
  return { v, last };
}
const span = (a, b) => {
  const n = ymdToDn(b) - ymdToDn(a) + 1;
  return Array.from({ length: Math.max(0, n) }, (_, i) => shiftDate(a, i));
};

function seasonCheck(r, year, name, term) {
  const rule = SEASON_RULES[name];
  const from = `${year}-${rule.from}`,
    to = rule.to < rule.from ? `${year + 1}-${rule.to}` : `${year}-${rule.to}`;
  const ma = (d) => {
    const xs = span(shiftDate(d, -4), shiftDate(d, 4)).map((x) => r.v(x, "avg"));
    return xs.filter((x) => x !== null).length >= 7 ? avgOf(xs) : null;
  };
  const days = span(from, to);
  const complete = shiftDate(to, 4) <= r.last;
  let lastOpp = null,
    missing = 0,
    known = 0;
  for (const d of days) {
    if (shiftDate(d, 4) > r.last) break;
    const m = ma(d);
    if (m === null) {
      missing++;
      continue;
    }
    known++;
    const opp = rule.up ? m < rule.thr : m >= rule.thr;
    if (opp) lastOpp = d;
  }
  const base = {
    season: rule.season,
    threshold: rule.thr,
    direction: rule.up ? "up" : "down",
    window: { from, to },
  };
  if (missing > 5 || (complete && known === 0) || (!complete && known === 0))
    return { ...base, status: known === 0 && !complete ? "pending" : "unavailable", start: null };
  const reached = lastOpp !== to;
  const already = lastOpp === null;
  const start = already ? from : reached ? shiftDate(lastOpp, 1) : null;
  const lag = start ? gap(start, term) : null;
  let status;
  if (complete) status = start && (already || lag <= 0) ? "holds" : "fails";
  else status = lastOpp && lastOpp >= term ? "fails" : "pending";
  const lastMaDay = shiftDate(r.last, -4);
  const knownStart = complete ? start : already ? from : lastOpp < lastMaDay ? shiftDate(lastOpp, 1) : null;
  const lagNow = knownStart ? gap(knownStart, term) : null;
  const sign = rule.up ? "이상" : "미만";
  let headline;
  if (status === "pending")
    headline = knownStart
      ? `아직 판정 전 — 지금까지는 ${md(knownStart)}부터 ${rule.season} 기온(9일 평균 ${rule.thr}℃ ${sign})이 이어지는 중 (${dayDiffText(lagNow, name)}, 잠정)`
      : `아직 판정 전 — 실제 ${rule.season} 시작(9일 평균 ${rule.thr}℃ ${sign})을 기다리는 중`;
  else if (!start)
    headline = `${md(to)}까지 9일 평균이 ${rule.thr}℃ ${sign}로 자리 잡지 않아 기상학적 ${rule.season}이 오지 않았어요`;
  else if (already)
    headline = `${md(from)} 이전부터 이미 ${rule.season} 기온이라 ${name} 무렵엔 벌써 ${rule.season}이었어요`;
  else if (status === "fails" && !complete)
    headline = knownStart
      ? `실제 ${rule.season}은 ${dayDiffText(lagNow, name)} 시작한 것으로 보여요 (${md(knownStart)}, 잠정)`
      : `${name} 뒤에도 9일 평균이 ${rule.thr}℃ ${rule.up ? "아래" : "위"}라 아직 실제 ${rule.season}이 오지 않았어요`;
  else headline = `실제 ${rule.season}은 ${dayDiffText(lag, name)} 시작했어요 (${md(start)})`;
  const note = complete
    ? null
    : `잠정: ${md(to)}까지 9일 평균이 ${rule.thr}℃ ${rule.up ? "아래" : "위"}로 다시 돌아가지 않아야 시작일이 확정돼요.${status === "fails" ? ` ${name} 뒤에 이미 ${rule.thr}℃ ${rule.up ? "아래" : "위"}였던 날이 있어 '${name}까지 시작'은 아님으로 확정이에요.` : ""}`;
  return {
    ...base,
    status,
    note,
    start: complete ? start : knownStart,
    provisional: !complete,
    already,
    lag: complete ? lag : lagNow,
    metric: complete && start ? dayOfYear(start, year) : null,
    headline,
    short:
      status === "pending"
        ? "판정 전"
        : !start
          ? "시작 안 함"
          : already
            ? "이미 시작"
            : `${md(start)} (${lag > 0 ? "+" : ""}${lag}일)`,
  };
}

function pairCheck(r, year, name, hot) {
  const small = hot ? "소서" : "소한",
    big = hot ? "대서" : "대한";
  const dates = seasonDates(year);
  const win = (term) => {
    const xs = span(shiftDate(dates[term], -3), shiftDate(dates[term], 3)).map((d) => r.v(d, "avg"));
    const n = xs.filter((x) => x !== null).length;
    return { date: dates[term], mean: n >= 6 ? avgOf(xs) : null, days: n, expected: 7 };
  };
  const a = win(small),
    b = win(big);
  const complete = shiftDate(dates[big], 3) <= r.last;
  const diff = a.mean !== null && b.mean !== null ? b.mean - a.mean : null;
  let status, headline;
  if (!complete) {
    status = "pending";
    headline = `아직 판정 전 — ${big} 앞뒤 3일 관측이 다 모이지 않았어요`;
  } else if (diff === null) {
    status = "unavailable";
    headline = "관측이 모자라 비교할 수 없어요";
  } else {
    const holds = hot ? diff > 0.1 : diff < -0.1;
    status = holds ? "holds" : "fails";
    const A = a.mean.toFixed(1),
      B = b.mean.toFixed(1),
      d = Math.abs(+B - +A).toFixed(1);
    const sj = hot ? "가" : "이"; // 소서가/대서가, 소한이/대한이
    headline =
      Math.abs(diff) <= 0.1
        ? `${big}(${B}℃)와 ${small}(${A}℃) 무렵 기온이 거의 같았어요`
        : holds
          ? `이름대로 ${big}(${B}℃)${sj} ${small}(${A}℃)보다 ${d}℃ ${hot ? "더 더웠어요" : "더 추웠어요"}`
          : `이름과 반대로 ${small}(${A}℃)${sj} ${big}(${B}℃)보다 ${d}℃ ${hot ? "더 더웠어요" : "더 추웠어요"}`;
  }
  return {
    status,
    small: a,
    big: b,
    diff: fin(diff),
    metric: status === "holds" || status === "fails" ? diff : null,
    headline,
    short:
      status === "pending"
        ? "판정 전"
        : diff === null
          ? "자료 부족"
          : `${big}-${small} ${diff > 0 ? "+" : ""}${diff.toFixed(1)}℃`,
  };
}

function heatEndCheck(r, year, term) {
  const after = span(shiftDate(term, 1), `${year}-09-30`),
    before = span(shiftDate(term, -15), shiftDate(term, -1));
  const count = (ds) => {
    const xs = ds.map((d) => r.v(d, "max")).filter((x) => x !== null);
    return { hot: xs.filter((x) => x >= 30).length, days: xs.length, expected: ds.length };
  };
  const a = count(after),
    b = count(before);
  const complete = `${year}-09-30` <= r.last;
  let status, headline;
  if (a.hot > 0) {
    status = "fails";
    headline = `처서 뒤에도 30℃ 넘는 날이 ${a.hot}일${complete ? "" : " (9월 말까지 진행 중)"} — 더위가 바로 그치진 않았어요`;
  } else if (!complete) {
    status = "pending";
    headline = "아직 판정 전 — 지금까지는 처서 뒤 30℃ 이상인 날이 없어요";
  } else if (a.days < a.expected * 0.9) {
    status = "unavailable";
    headline = "처서 뒤 관측이 모자라 판정할 수 없어요";
  } else {
    status = "holds";
    headline = `이름대로 처서 뒤 9월 말까지 30℃ 이상인 날이 하루도 없었어요${b.hot ? ` (처서 전 15일엔 ${b.hot}일)` : ""}`;
  }
  return {
    status,
    after: a,
    before: b,
    metric: complete && a.days >= a.expected * 0.9 ? a.hot : null,
    headline,
    short: status === "pending" ? "판정 전" : status === "unavailable" ? "자료 부족" : `30℃↑ ${a.hot}일`,
  };
}

function firstBelow(r, from, to, k, thr) {
  let missing = 0;
  for (const d of span(from, to)) {
    if (d > r.last) return { date: null, missing, searchedTo: r.last, complete: false };
    const v = r.v(d, k);
    if (v === null) missing++;
    else if (v <= thr) return { date: d, missing, complete: true };
  }
  return { date: null, missing, searchedTo: to, complete: true };
}

function frostCheck(r, year, name, term) {
  const thr = name === "한로" ? 3 : 0,
    other = name === "한로" ? 0 : 3;
  const end = shiftDate(`${year + 1}-03-01`, -1);
  const main = firstBelow(r, `${year}-09-01`, end, "min", thr),
    alt = firstBelow(r, `${year}-09-01`, end, "min", other);
  const deadline = shiftDate(term, 7);
  const label = thr === 3 ? "일최저 3℃ 이하(찬 이슬·서리 가능)" : "일최저 영하(서리)";
  let status, headline;
  const lag = main.date ? gap(main.date, term) : null;
  if (main.date && main.date <= deadline) {
    status = main.missing > 5 ? "unavailable" : "holds";
    headline = `첫 ${label}는 ${md(main.date)} — ${dayDiffText(lag, name)} 와서 이름대로였어요`;
  } else if (deadline > r.last) {
    status = "pending";
    headline = `아직 판정 전 — ${name} 뒤 7일까지 ${label} 날을 기다리는 중`;
  } else if (main.missing > 5) {
    status = "unavailable";
    headline = "가을 최저기온 관측이 모자라 판정할 수 없어요";
  } else {
    status = "fails";
    headline = main.date
      ? `첫 ${label}는 ${md(main.date)} — ${name}보다 ${lag}일 늦었어요`
      : `${name} 뒤 7일이 지나도록 ${label} 날이 없었어요${main.complete ? " (그 겨울 내내 없음)" : " (아직 오지 않음)"}`;
  }
  return {
    status,
    threshold: thr,
    first: main.date,
    lag,
    other: { threshold: other, first: alt.date, lag: alt.date ? gap(alt.date, term) : null },
    metric: status === "holds" || status === "fails" ? (main.date ? dayOfYear(main.date, year) : null) : null,
    headline,
    short:
      status === "pending"
        ? "판정 전"
        : status === "unavailable"
          ? "자료 부족"
          : main.date
            ? `${md(main.date)} (${lag > 0 ? "+" : ""}${lag}일)`
            : "없음",
  };
}

function snowCheck(r, year, name, term) {
  const ds = span(shiftDate(term, -7), shiftDate(term, 7));
  const snowy = (d) => {
    const a = r.v(d, "nsnow"),
      b = r.v(d, "sdep");
    return a === null && b === null ? null : (a ?? 0) > 0 || (b ?? 0) > 0;
  };
  const marks = ds.map((d) => ({ date: d, snow: snowy(d) }));
  const known = marks.filter((m) => m.snow !== null),
    hits = known.filter((m) => m.snow);
  const complete = shiftDate(term, 7) <= r.last;
  // 첫 적설: 10월 1일 ~ 다음 해 3월 31일
  let first = null;
  for (const d of span(`${year}-10-01`, `${year + 1}-03-31`)) {
    if (d > r.last) break;
    if (snowy(d)) {
      first = d;
      break;
    }
  }
  let status, headline;
  if (hits.length) {
    status = "holds";
    headline = `${name} 앞뒤 7일 중 ${hits.length}일 눈이 쌓였어요 (${hits.map((h) => md(h.date)).join(", ")})`;
  } else if (!complete) {
    status = "pending";
    headline = `아직 판정 전 — ${name} 앞뒤 7일이 다 지나지 않았어요 (지금까지 쌓인 눈 없음)`;
  } else if (known.length < 12) {
    status = "unavailable";
    headline = "적설 관측이 모자라 판정할 수 없어요";
  } else {
    status = "fails";
    headline = `${name} 앞뒤 7일 동안 쌓인 눈이 없었어요${first ? ` — 그 겨울 첫 적설은 ${md(first)}` : ""}`;
  }
  return {
    status,
    snowDays: hits.length,
    days: known.length,
    expected: ds.length,
    firstSnow: first,
    firstLag: first ? gap(first, term) : null,
    metric: status === "holds" ? 1 : status === "fails" ? 0 : null,
    headline,
    short: status === "pending" ? "판정 전" : status === "unavailable" ? "자료 부족" : hits.length ? `눈 ${hits.length}일` : "눈 없음",
  };
}

function thawCheck(r, year, term) {
  const from = `${year - 1}-12-01`,
    to = `${year}-04-30`;
  let lastSub = null,
    missing = 0;
  for (const d of span(from, to)) {
    if (d > r.last) break;
    const v = r.v(d, "avg");
    if (v === null) missing++;
    else if (v <= 0) lastSub = d;
  }
  const complete = to <= r.last;
  const settle = lastSub ? shiftDate(lastSub, 1) : from;
  const lag = gap(settle, term);
  let status, headline;
  if (missing > 7 && !(lastSub && lastSub >= term)) {
    status = complete ? "unavailable" : "pending";
    headline = "겨울~봄 일평균 관측이 모자라 판정할 수 없어요";
  } else if (lastSub && lastSub >= term) {
    status = "fails";
    headline = `경칩 뒤 ${md(lastSub)}에도 일평균이 영하(0℃ 이하)였어요 — 영상 정착은 ${dayDiffText(lag, "경칩")}${complete ? "" : " (4월 말까지 진행 중)"}`;
  } else if (!complete) {
    status = "pending";
    headline = `아직 판정 전 — 지금까지는 ${lastSub ? `${md(settle)}부터` : "겨울 내내"} 일평균 영상`;
  } else {
    status = "holds";
    headline = lastSub
      ? `일평균 영상이 자리 잡은 날은 ${md(settle)} — ${dayDiffText(lag, "경칩")}, 이름대로 날이 풀렸어요`
      : "겨울 내내 일평균이 영하로 내려가지 않았어요 — 경칩 전에 이미 풀려 있었어요";
  }
  return {
    status,
    settle: lastSub ? settle : null,
    lastSubzero: lastSub,
    lag: lastSub ? lag : null,
    metric: complete && missing <= 7 ? dayOfYear(settle, year) : null,
    headline,
    short:
      status === "pending"
        ? "판정 전"
        : status === "unavailable"
          ? "자료 부족"
          : lastSub
            ? `${md(settle)} (${lag > 0 ? "+" : ""}${lag}일)`
            : "겨울 내내 영상",
  };
}

function bokCheck(r, year, name, term) {
  const ds = span(`${year}-06-01`, `${year}-09-30`);
  const pts = ds.map((d) => ({ date: d, max: r.v(d, "max") })).filter((p) => p.max !== null);
  const v = r.v(term, "max");
  const complete = `${year}-09-30` <= r.last;
  const top = pts.length ? Math.max(...pts.map((p) => p.max)) : null;
  const hottest = pts.filter((p) => p.max === top).map((p) => p.date);
  const rank = v === null ? null : 1 + pts.filter((p) => p.max > v).length;
  let status, headline;
  if (v === null) {
    status = term >= r.last || term > r.last ? "pending" : "unavailable";
    headline = status === "pending" ? "아직 판정 전 — 복날 관측이 아직 없어요" : "복날 최고기온 관측이 없어요";
  } else if (rank > 30) {
    status = "fails";
    headline = `${name} 최고 ${v.toFixed(1)}℃는 그해 6~9월 중 ${rank}번째로 더운 날 — 가장 더운 30일 밖이었어요`;
  } else if (!complete) {
    status = "pending";
    headline = `아직 판정 전 — 지금까지 ${name} 최고 ${v.toFixed(1)}℃는 ${rank}번째로 더운 날`;
  } else if (pts.length < 110) {
    status = "unavailable";
    headline = "여름 관측이 모자라 순위를 매길 수 없어요";
  } else {
    status = "holds";
    headline = `${name} 최고 ${v.toFixed(1)}℃는 그해 6~9월 중 ${rank}번째로 더운 날 — 가장 더운 30일 안이었어요`;
  }
  return {
    status,
    max: v,
    rank,
    days: pts.length,
    expected: ds.length,
    hottest: { value: top, dates: hottest, lag: hottest.length ? gap(hottest[0], term) : null },
    metric: complete && pts.length >= 110 && rank !== null ? rank : null,
    headline,
    short: status === "pending" ? "판정 전" : rank === null ? "자료 부족" : `${rank}위`,
  };
}

// 한 해의 의미 검증. 검증할 수 있는 주장이 없는 절기는 kind=null.
export function seasonMeaning({ daily, today, year, name }) {
  const kind = MEANING_KIND[name] || null;
  const meaning = MEANINGS[name] || null;
  if (!kind) return { kind: null, meaning, status: "none" };
  const r = makeReader(daily, today);
  const term = seasonDates(year)[name];
  let res;
  if (kind === "season") res = seasonCheck(r, year, name, term);
  else if (kind === "pairHot") res = pairCheck(r, year, name, true);
  else if (kind === "pairCold") res = pairCheck(r, year, name, false);
  else if (kind === "heatEnd") res = heatEndCheck(r, year, term);
  else if (kind === "frost") res = frostCheck(r, year, name, term);
  else if (kind === "snow") res = snowCheck(r, year, name, term);
  else if (kind === "thaw") res = thawCheck(r, year, term);
  else res = bokCheck(r, year, name, term);
  return { kind, meaning, term, ...res };
}

const METRIC = {
  season: { label: "평균 실제 시작일", type: "date" },
  pairHot: { label: "대서-소서 평균 기온차", type: "number", unit: "℃" },
  pairCold: { label: "대한-소한 평균 기온차", type: "number", unit: "℃" },
  heatEnd: { label: "처서 뒤 30℃ 이상 평균 일수", type: "number", unit: "일" },
  frost: { label: "평균 첫날", type: "date" },
  snow: { label: "앞뒤 7일 눈 쌓인 해 비율", type: "ratio" },
  thaw: { label: "평균 영상 정착일", type: "date" },
  bok: { label: "복날 평균 더위 순위", type: "number", unit: "위" },
};
const QUESTIONS = {
  season: (n) => `${n}에 정말 ${SEASON_RULES[n].season}이 시작될까?`,
  pairHot: () => "대서가 소서보다 정말 더 더울까?",
  pairCold: () => "대한이 소한보다 정말 더 추울까?",
  heatEnd: () => "처서가 지나면 정말 더위가 그칠까?",
  frost: (n) => (n === "한로" ? "한로 무렵 정말 찬 이슬이 맺힐 만큼 추울까?" : "상강 무렵 정말 서리가 내릴까?"),
  snow: (n) => (n === "소설" ? "소설 무렵 정말 첫눈이 쌓일까?" : "대설 무렵 정말 눈이 올까?"),
  thaw: () => "경칩이면 정말 날이 풀릴까?",
  bok: (n) => `${n}은 정말 한여름 가장 더운 때일까?`,
};

// 여러 해 요약: 판정된 해 중 맞은 해, 1970년대 vs 최근 10년(완료 연도) 맞은 비율과 지표 평균.
export function meaningHistory(name, rows, from, to) {
  const kind = MEANING_KIND[name] || null;
  if (!kind || from === null || to === null) return null;
  const judged = rows.filter((p) => p.meaning.status === "holds" || p.meaning.status === "fails");
  const period = (a, b) => {
    const ps = judged.filter((p) => p.year >= a && p.year <= b);
    const metrics = ps.map((p) => p.meaning.metric).filter(Number.isFinite);
    return {
      from: a,
      to: b,
      years: ps.length,
      holds: ps.filter((p) => p.meaning.status === "holds").length,
      metric: avgOf(metrics),
      metricYears: metrics.length,
    };
  };
  const m = METRIC[kind];
  const early = period(Math.max(1970, from), Math.max(1970, from) + 9);
  const recent = period(Math.max(from, to - 9), to);
  const fmt = (p) =>
    p.metric === null
      ? null
      : m.type === "date"
        ? doyLabel(p.metric)
        : m.type === "ratio"
          ? `${Math.round(p.metric * 100)}%`
          : `${p.metric > 0 && m.unit === "℃" ? "+" : ""}${p.metric.toFixed(1)}${m.unit}`;
  early.metricLabel = fmt(early);
  recent.metricLabel = fmt(recent);
  return {
    kind,
    question: QUESTIONS[kind](name),
    from,
    to,
    eligibleYears: rows.length,
    years: judged.length,
    holds: judged.filter((p) => p.meaning.status === "holds").length,
    // 날짜형(계절 시작·첫 추위·영상 정착): 절기 ±7일 안에 실제로 온 해
    near: ["season", "frost", "thaw"].includes(kind)
      ? judged.filter((p) => Number.isFinite(p.meaning.lag) && Math.abs(p.meaning.lag) <= 7).length
      : null,
    unavailable: rows.filter((p) => p.meaning.status === "unavailable").length,
    metric: m,
    early,
    recent,
    method: MEANING_METHODS[kind],
  };
}
export { QUESTIONS as MEANING_QUESTIONS };

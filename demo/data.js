/* WhiteEye 데모 — 시드 고정 가짜 거래 · 패턴 기반 위험점수 (숫자는 모두 예시) */
(function (root) {
  "use strict";

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const BANKS = ["iM뱅크", "국민", "신한", "우리", "하나"];
  const DATES = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"];
  const pad = (n, w) => String(n).padStart(w, "0");
  const acc = n => "A-" + pad(n, 2);
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  function makeData(seed = 7) {
    const rnd = mulberry32(seed);
    const pick = arr => arr[Math.floor(rnd() * arr.length)];
    const accounts = [];
    for (let i = 1; i <= 40; i++) accounts.push({ id: acc(i), bank: pick(BANKS) });

    const raw = [];
    const time = (h0, h1) => pad(h0 + Math.floor(rnd() * (h1 - h0)), 2) + ":" + pad(Math.floor(rnd() * 60), 2);
    const add = (from, to, amount, date, t, pattern, group, label) =>
      raw.push({ from, to, amount: Math.round(amount / 1000) * 1000, date, time: t, pattern, group, label });

    // 정상 거래 (특수 계좌는 제외)
    const special = new Set([3, 17, 8, 21, 33, 12, 26, 40]);
    const normalIds = [];
    for (let i = 1; i <= 40; i++) if (!special.has(i)) normalIds.push(i);
    for (let i = 0; i < 126; i++) {
      const a = pick(normalIds); let b = pick(normalIds);
      while (b === a) b = pick(normalIds);
      const g = Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
      add(acc(a), acc(b), Math.exp(13.4 + 0.9 * g), pick(DATES), time(9, 21), null, null, 0);
    }

    // 흩어 보내기 (fan-out) — 1천만 원 바로 아래로 쪼개 보냄
    const outTargets = [5, 9, 14, 22, 30];
    outTargets.forEach((t, i) => add(acc(3), acc(t), 9500000 + rnd() * 400000, DATES[0], "14:" + pad(5 + i * 7, 2), "fan-out", "G1", 1));
    // 모으기 (fan-in) — 여러 계좌가 한 계좌로
    const inSources = [6, 11, 19, 27, 35];
    inSources.forEach((s, i) => add(acc(s), acc(17), 2000000 + rnd() * 2500000, DATES[2], "10:" + pad(12 + i * 8, 2), "fan-in", "G2", 1));
    // 돌려 보내기 (cycle) — 원래 계좌로 돌아옴
    const cyc = [8, 21, 33, 12];
    let amt = 30000000;
    cyc.forEach((c, i) => { add(acc(c), acc(cyc[(i + 1) % cyc.length]), amt, DATES[3], pad(11 + i, 2) + ":30", "cycle", "G3", 1); amt *= 0.97; });
    // 두 번째 흩어 보내기 — 금액 기준엔 안 걸리는 크기
    [2, 13, 24, 37, 39].forEach((t, i) => add(acc(26), acc(t), 4800000 + rnd() * 300000, DATES[4], "16:" + pad(2 + i * 9, 2), "fan-out", "G4", 1));
    // 정상인데 의심스러워 보이는 거래 — 회사 급여 일괄 이체 (오탐 예시)
    [4, 7, 15, 31].forEach((t, i) => add(acc(40), acc(t), 3100000 + rnd() * 300000, DATES[1], "09:0" + i, null, "P1", 0));

    raw.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
    const txs = raw.map((t, i) => ({ id: "TX-" + pad(i + 1, 4), ...t }));

    // 특징: 같은 날 보낸 상대 수 · 받은 상대 수 · 순환 · 금액 구간
    const key = (d, a) => d + "|" + a;
    const outDeg = {}, inDeg = {}, dayEdges = {};
    txs.forEach(t => {
      outDeg[key(t.date, t.from)] = (outDeg[key(t.date, t.from)] || 0) + 1;
      inDeg[key(t.date, t.to)] = (inDeg[key(t.date, t.to)] || 0) + 1;
      (dayEdges[t.date] = dayEdges[t.date] || []).push(t);
    });
    function inCycle(t) {
      const edges = dayEdges[t.date];
      const stack = [[t.to, 1]];
      const seen = new Set();
      while (stack.length) {
        const [n, depth] = stack.pop();
        if (n === t.from) return true;
        if (depth >= 4 || seen.has(n)) continue;
        seen.add(n);
        edges.forEach(e => { if (e.from === n && Math.abs(e.amount - t.amount) <= t.amount * 0.15) stack.push([e.to, depth + 1]); });
      }
      return false;
    }
    txs.forEach(t => {
      t.f = {
        fanOut: outDeg[key(t.date, t.from)] >= 4,
        fanIn: inDeg[key(t.date, t.to)] >= 4,
        cycle: inCycle(t),
        structuring: t.amount >= 9000000 && t.amount < 10000000,
      };
      const s = 8 + rnd() * 30 + (t.f.fanOut ? 36 : 0) + (t.f.fanIn ? 42 : 0) + (t.f.cycle ? 50 : 0) + (t.f.structuring ? 18 : 0);
      t.score = Math.round(clamp(s, 0, 99));
      t.noise = rnd();
    });
    return { accounts, txs, dates: DATES.slice() };
  }

  function queue(data, date, k) {
    return data.txs
      .filter(t => t.date === date)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, k)
      .map((t, i) => ({ ...t, rank: i + 1 }));
  }

  function subgraph(data, txId) {
    const sel = data.txs.find(t => t.id === txId);
    if (!sel) return { nodes: [], edges: [] };
    const focus = new Set([sel.from, sel.to]);
    const group = sel.group && sel.pattern ? data.txs.filter(t => t.group === sel.group && t.id !== sel.id) : [];
    const groupIds = new Set(group.map(t => t.id));
    const near = data.txs
      .filter(t => t.id !== sel.id && t.date === sel.date && !groupIds.has(t.id) && (focus.has(t.from) || focus.has(t.to)))
      .sort((a, b) => b.score - a.score);
    const edges = [{ t: sel, role: "selected" }, ...group.map(t => ({ t, role: "evidence" }))];
    const nodes = new Set();
    edges.forEach(({ t }) => { nodes.add(t.from); nodes.add(t.to); });
    for (const t of near) {
      const extra = [t.from, t.to].filter(n => !nodes.has(n)).length;
      if (nodes.size + extra > 25) continue;
      nodes.add(t.from); nodes.add(t.to);
      edges.push({ t, role: "other" });
    }
    return {
      nodes: [...nodes].map(id => ({ id, kind: focus.has(id) ? "focus" : "near" })),
      edges: edges.map(({ t, role }) => ({ id: t.id, source: t.from, target: t.to, amount: t.amount, role })),
    };
  }

  // 예시 비교: 모델마다 볼 수 있는 정보가 다르다는 것만 보여 주는 가짜 점수
  function compareModels(data, k) {
    const total = data.txs.filter(t => t.label === 1).length;
    const models = [
      ["규칙 기반", t => (t.f.structuring ? 60 : 0) + t.noise * 50],
      ["LightGBM + 그래프 통계", t => (t.f.structuring ? 20 : 0) + (t.f.fanOut ? 35 : 0) + (t.f.fanIn ? 35 : 0) + t.noise * 30],
      ["GNN (GraphSAGE)", t => t.score],
    ];
    return models.map(([model, f]) => {
      const top = [...data.txs].sort((a, b) => f(b) - f(a) || a.id.localeCompare(b.id)).slice(0, k);
      return { model, found: top.filter(t => t.label === 1).length, total };
    });
  }

  const api = { makeData, queue, subgraph, compareModels };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.WhiteEyeData = api;
})(typeof window !== "undefined" ? window : globalThis);

/* WhiteEye 데모 화면 — data.js의 WhiteEyeData를 그린다 */
(function () {
  "use strict";
  const D = window.WhiteEyeData;
  const data = D.makeData(7);
  const accBank = Object.fromEntries(data.accounts.map(a => [a.id, a.bank]));
  const state = { date: data.dates[0], k: 10, selectedTxId: null, step: 1 };
  const $ = id => document.getElementById(id);
  const won = n => n >= 10000 ? (n / 10000).toLocaleString("ko-KR", { maximumFractionDigits: 0 }) + "만 원" : n.toLocaleString("ko-KR") + "원";
  const md = d => d.slice(5).replace("-", "/");

  const STEPS = {
    1: "<b>거래</b> — 송금 한 건마다 보낸 계좌 · 받은 계좌 · 금액 · 시각이 있어요. 데모에는 5일치 거래 약 150건이 있어요. <span style='color:#6B6B6B'>(데이터 역할)</span>",
    2: "<b>그래프</b> — 계좌는 점, 거래는 선. 한 건만 보면 평범해도 주변 선을 같이 보면 「한 계좌가 여러 곳에 쪼개 보냄」 같은 모양이 드러나요. <span style='color:#6B6B6B'>(데이터 · GNN 역할)</span>",
    3: "<b>점수</b> — 모델이 거래마다 위험점수를 매겨요. 확정 판정이 아니라 <b>먼저 볼 순서</b>예요. <span style='color:#6B6B6B'>(기준모델·평가 · GNN · 시간모델 역할)</span>",
    4: "<b>심사</b> — 담당자가 상위 K건을 보고 정상 / 추가 조사 / 보류를 정해요. 최종 판단은 사람이 해요. <span style='color:#6B6B6B'>(서비스 · XAI 역할)</span>",
  };

  // 판단 저장: localStorage가 막혀 있으면(노션 임베드 등) 메모리에만
  const KEY = "whiteeye-demo-reviews";
  let mem = {};
  function loadReviews() { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return mem; } }
  function saveReview(txId, d) {
    const r = loadReviews(); r[txId] = d; mem = r;
    try { localStorage.setItem(KEY, JSON.stringify(r)); } catch (e) { /* 메모리만 */ }
  }
  const LABEL = { normal: "정상", investigate: "추가 조사", hold: "보류" };

  function setStep(n) {
    state.step = n;
    document.querySelectorAll(".steps button").forEach(b => b.classList.toggle("on", Number(b.dataset.step) <= n));
    $("stepNote").innerHTML = STEPS[n];
  }

  function renderQueue() {
    const reviews = loadReviews();
    const rows = D.queue(data, state.date, state.k);
    if (!rows.some(t => t.id === state.selectedTxId)) state.selectedTxId = rows[0] ? rows[0].id : null;
    $("queue").innerHTML = rows.map(t => `
      <tr class="row${t.id === state.selectedTxId ? " sel" : ""}" data-id="${t.id}">
        <td class="rank">${t.rank}</td><td><b>${t.id}</b></td>
        <td class="acc">${t.from} → ${t.to}</td><td>${won(t.amount)}</td>
        <td><div class="score${t.score >= 70 ? " hi" : ""}"><span class="bar"><i style="width:${t.score}%"></i></span><b>${t.score}</b></div></td>
        <td><span class="dot ${reviews[t.id] || ""}" title="${LABEL[reviews[t.id]] || "미검토"}"></span></td>
      </tr>`).join("");
    $("queue").querySelectorAll("tr.row").forEach(tr => tr.addEventListener("click", () => select(tr.dataset.id)));
  }

  function reasons(t) {
    const r = [];
    if (t.f.fanOut) r.push(`${t.from}이(가) 같은 날 4곳 이상에 나눠 보냄`);
    if (t.f.fanIn) r.push(`${t.to}이(가) 같은 날 4곳 이상에서 받음`);
    if (t.f.cycle) r.push("비슷한 금액이 몇 계좌를 돌아 원래 계좌로 돌아옴");
    if (t.f.structuring) r.push("1천만 원 바로 아래 금액 (보고 기준 회피 의심)");
    if (!r.length) r.push("눈에 띄는 패턴 없음 — 낮은 순위");
    return r;
  }

  let cy = null;
  function renderDetail() {
    const t = data.txs.find(x => x.id === state.selectedTxId);
    if (!t) { $("facts").innerHTML = "<p class='note'>이 날짜에는 거래가 없어요.</p>"; if (cy) cy.elements().remove(); return; }
    const g = D.subgraph(data, t.id);
    const ev = g.edges.filter(e => e.role === "evidence").length;
    const reviews = loadReviews();
    $("facts").innerHTML = `
      <div style="color:#6B6B6B;font-size:12px">${t.id} · ${md(t.date)} ${t.time}</div>
      <div class="big">${t.score}<small>/ 100 위험 (예시)</small></div>
      <dl><dt>보냄</dt><dd>${t.from} · ${accBank[t.from]}</dd><dt>받음</dt><dd>${t.to} · ${accBank[t.to]}</dd><dt>금액</dt><dd>${won(t.amount)}</dd><dt>근거 거래</dt><dd>${ev}건</dd></dl>
      <b style="font-size:12px">왜 높게 봤나</b>
      <ul class="why">${reasons(t).map(s => `<li>${s}</li>`).join("")}</ul>
      <div class="decide">${Object.entries(LABEL).map(([k, v]) => `<button data-d="${k}" class="${reviews[t.id] === k ? "on" : ""}">${v}</button>`).join("")}</div>
      <p class="note">점수는 검토 우선순위용이에요. 확정 판정이 아니고, 최종 판단은 담당자가 해요.</p>`;
    $("facts").querySelectorAll(".decide button").forEach(b => b.addEventListener("click", () => {
      saveReview(t.id, b.dataset.d); setStep(4); renderQueue(); renderDetail();
    }));
    drawGraph(g);
  }

  function drawGraph(g) {
    if (!window.cytoscape) { $("cy").innerHTML = "<p class='note' style='padding:14px'>관계망 라이브러리를 불러오지 못했어요.</p>"; return; }
    const els = [
      ...g.nodes.map(n => ({ data: { id: n.id, label: n.id, kind: n.kind } })),
      ...g.edges.map(e => ({ data: { id: e.id, source: e.source, target: e.target, role: e.role } })),
    ];
    if (!cy) {
      cy = cytoscape({
        container: $("cy"), elements: els,
        style: [
          { selector: "node", style: { "background-color": "#fff", "border-width": 2, "border-color": "#BDBDBD", width: 22, height: 22, label: "data(label)", "font-size": 10, "font-family": "Pretendard Variable, sans-serif", color: "#6B6B6B", "text-valign": "bottom", "text-margin-y": 4 } },
          { selector: "node[kind='focus']", style: { "background-color": "#0A0A0A", "border-color": "#0A0A0A", color: "#0A0A0A", "font-weight": 700, width: 28, height: 28 } },
          { selector: "edge", style: { width: 1.2, "line-color": "#D4D4D4", "target-arrow-color": "#D4D4D4", "target-arrow-shape": "triangle", "arrow-scale": 0.8, "curve-style": "bezier" } },
          { selector: "edge[role='evidence']", style: { width: 3, "line-color": "#0A0A0A", "target-arrow-color": "#0A0A0A" } },
          { selector: "edge[role='selected']", style: { width: 4.5, "line-color": "#FF5A4E", "target-arrow-color": "#FF5A4E", "z-index": 9 } },
        ],
      });
    } else {
      cy.elements().remove(); cy.add(els);
    }
    cy.layout({ name: "cose", animate: false, randomize: false, nodeRepulsion: 9000, idealEdgeLength: 70, padding: 24 }).run();
    cy.fit(undefined, 24);
  }

  function renderBars() {
    const m = D.compareModels(data, 10);
    const max = Math.max(...m.map(x => x.found));
    $("bars").innerHTML = m.map(x => `
      <div class="brow${x.found === max ? " best" : ""}"><div><b>${x.model}</b></div>
        <div class="track"><i style="width:${(x.found / 10) * 100}%"></i></div>
        <div class="n">${x.found}<small> / 10건</small></div></div>`).join("");
  }

  function select(id) { state.selectedTxId = id; setStep(Math.max(state.step, 3)); renderQueue(); renderDetail(); }

  function init() {
    $("date").innerHTML = data.dates.map(d => `<option value="${d}">${md(d)} (${data.txs.filter(t => t.date === d).length}건)</option>`).join("");
    $("date").addEventListener("change", e => { state.date = e.target.value; state.selectedTxId = null; renderQueue(); renderDetail(); });
    $("k").addEventListener("change", e => { state.k = Number(e.target.value); renderQueue(); renderDetail(); });
    document.querySelectorAll(".steps button").forEach(b => b.addEventListener("click", () => setStep(Number(b.dataset.step))));
    setStep(2);
    renderQueue(); renderDetail(); renderBars();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();

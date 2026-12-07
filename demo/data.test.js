const test = require("node:test");
const assert = require("node:assert");
const { makeData, queue, subgraph, compareModels } = require("./data.js");

test("same seed same data", () => {
  assert.strictEqual(JSON.stringify(makeData(7)), JSON.stringify(makeData(7)));
});

test("sizes", () => {
  const d = makeData(7);
  assert.strictEqual(d.accounts.length, 40);
  assert.ok(d.txs.length >= 130 && d.txs.length <= 170, `txs=${d.txs.length}`);
  assert.strictEqual(d.dates.length, 5);
});

test("patterns present", () => {
  const d = makeData(7);
  for (const p of ["fan-out", "fan-in", "cycle"]) {
    assert.ok(d.txs.some(t => t.pattern === p), p);
  }
  assert.ok(d.txs.filter(t => t.pattern).every(t => t.label === 1));
});

test("pattern scores high", () => {
  const d = makeData(7);
  const top = [...d.txs].sort((a, b) => b.score - a.score).slice(0, 10);
  assert.ok(top.filter(t => t.label === 1).length >= 7);
  assert.ok(d.txs.every(t => t.score >= 0 && t.score <= 100));
});

test("queue", () => {
  const d = makeData(7);
  const q = queue(d, d.dates[0], 10);
  assert.ok(q.length <= 10 && q.length > 0);
  q.forEach((t, i) => assert.strictEqual(t.rank, i + 1));
  for (let i = 1; i < q.length; i++) assert.ok(q[i - 1].score >= q[i].score);
  const sameDay = d.txs.filter(t => t.date === d.dates[0]).length;
  assert.strictEqual(queue(d, d.dates[0], 999).length, sameDay);
});

test("subgraph", () => {
  const d = makeData(7);
  const tx = d.txs.find(t => t.pattern);
  const g = subgraph(d, tx.id);
  assert.strictEqual(g.edges.filter(e => e.role === "selected").length, 1);
  assert.ok(g.edges.filter(e => e.role === "evidence").length >= 1);
  assert.ok(g.nodes.length <= 25, `nodes=${g.nodes.length}`);
  const ids = new Set(g.nodes.map(n => n.id));
  assert.ok(g.edges.every(e => ids.has(e.source) && ids.has(e.target)));
});

test("compareModels", () => {
  const d = makeData(7);
  const m = compareModels(d, 10);
  assert.strictEqual(m.length, 3);
  assert.deepStrictEqual(m.map(x => x.model), ["규칙 기반", "LightGBM + 그래프 통계", "GNN (GraphSAGE)"]);
  assert.ok(m[0].found < m[1].found && m[1].found < m[2].found, JSON.stringify(m));
});

test("subgraph: 주변 거래는 선택 거래와 같은 날만", () => {
  const d = makeData(7);
  const byId = new Map(d.txs.map(t => [t.id, t]));
  for (const sel of d.txs) {
    const g = subgraph(d, sel.id);
    for (const e of g.edges.filter(e => e.role === "other")) {
      assert.equal(byId.get(e.id).date, sel.date, `${sel.id}: ${e.id}`);
    }
  }
});

# WhiteEye 데모 프로토타입 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 팀원이 링크 하나로 열어 심사 흐름(목록 → 상세 · 관계망 → 판단)과 모델 비교를 눌러 보는 정적 데모 페이지.

**Architecture:** `demo/data.js`가 시드 고정 가짜 거래와 패턴 기반 위험점수를 만드는 순수 함수(브라우저 전역 + Node `module.exports` 겸용). `demo/app.js`가 그 데이터로 S-01 · S-02 · S-03을 그린다. 관계망은 Cytoscape.js(CDN).

**Tech Stack:** HTML/CSS/바닐라 JS, Cytoscape.js 3.x (jsdelivr CDN), Pretendard, 테스트는 Node 22 `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-07-prototype-design.md`

## Global Constraints
- 위치 `demo/` (URL `https://whiteeye-dl.github.io/demo/`), 빌드 도구 없음.
- 색: 흰 바탕 · 검정 `#0A0A0A` · 강조 빨강 `#FF5A4E`, 보조 회색 `#6B6B6B`, 폰트 Pretendard. 이모지 아이콘 쓰지 않음.
- 모든 숫자 근처에 「예시」 표시, 상단에 「가짜 데이터 데모」 고지.
- ID: S-01 심사 대기 목록, S-02 거래 상세 · 관계망, S-03 모델 비교 / F-01~F-05 (노션 서비스 명세와 동일).
- 역할 태그 이름: 데이터 · 기준모델·평가 · GNN · 시간모델 · 서비스 · XAI.
- 판단(정상 / 추가 조사 / 보류)은 `localStorage` 키 `whiteeye-demo-reviews`에만 저장.

## Review Focus
1. 같은 시드면 새로고침해도 같은 데이터·순위 — 팀원끼리 화면을 맞춰 볼 수 있어야 함 (Task 1 결정성 테스트).
2. K를 바꾸거나 날짜를 바꿔도 목록이 비지 않음 — 하루 거래가 K보다 적으면 있는 만큼만 (Task 1 `queue` 테스트).
3. 관계망에 노드가 많아도 겹쳐 안 보이는 일이 없게 — 선택 거래 기준 1단계 이웃만 그림 (Task 1 `subgraph` 테스트).
4. localStorage가 막힌 환경(노션 임베드 iframe 등)에서도 페이지가 죽지 않음 — try/catch로 메모리 대체 (Task 2 수동 확인).
5. 좁은 화면(노션 임베드 폭 ~700px)에서 S-01과 S-02가 세로로 쌓임 (Task 3 렌더링 확인).

---

### Task 1: 가짜 데이터와 점수 (`demo/data.js`)

**Files:**
- Create: `demo/data.js`
- Test: `demo/data.test.js`

**Interfaces:**
- Produces (전역 `WhiteEyeData` 및 `module.exports`):
  - `makeData(seed: number = 7) -> { accounts: Account[], txs: Tx[], dates: string[] }`
    - `Account = { id: "A-01".., bank: string }` 40개
    - `Tx = { id: "TX-0001".., from, to, amount: number, date: "2026-11-0X", time: "HH:MM", pattern: null|"fan-out"|"fan-in"|"cycle", label: 0|1, score: 0..100 }` 150개 내외, 날짜 5일
  - `queue(data, date: string, k: number) -> Tx[]` 그날 거래를 score 내림차순, 최대 k개, 각 항목에 `rank` 1..
  - `subgraph(data, txId: string) -> { nodes: {id, kind:"focus"|"near"}[], edges: {id, source, target, amount, role:"selected"|"evidence"|"other"}[] }` 선택 거래의 두 계좌와 그들의 1단계 이웃 거래만; 같은 패턴 그룹 거래는 `evidence`
  - `compareModels(data, k: number) -> { model: "규칙 기반"|"LightGBM + 그래프 통계"|"GNN (GraphSAGE)", found: number, total: number }[]` 예시 숫자 — 규칙 < LightGBM+그래프 통계 < GNN 이 되도록 점수에 모델별 잡음 차이를 둠

- [ ] **Step 1: 실패하는 테스트 작성** — `demo/data.test.js` (`node:test`, `assert`):
  - `same seed same data`: `makeData(7)` 두 번의 `JSON.stringify` 동일
  - `sizes`: accounts 40, txs 130~170, dates 길이 5
  - `patterns present`: fan-out · fan-in · cycle 각각 1개 그룹 이상, 패턴 거래 `label === 1`
  - `pattern scores high`: 전체 score 상위 10개 중 7개 이상이 `label === 1`
  - `queue`: `queue(d, d.dates[0], 10)` 길이 ≤ 10, rank 1..n, score 내림차순; `queue(d, d.dates[0], 999).length` = 그날 거래 수
  - `subgraph`: 임의 패턴 거래의 결과에 `role === "selected"` 간선 정확히 1개, `evidence` ≥ 1, 노드 수 ≤ 25
  - `compareModels`: 3개, `found`가 규칙 < LightGBM+그래프 통계 < GNN

- [ ] **Step 2: 실행해 실패 확인** — `node --test demo/` → FAIL (`Cannot find module './data.js'`)

- [ ] **Step 3: 구현** — 시드 난수는 mulberry32. 정상 거래는 무작위 계좌쌍 · 로그정규 금액. 패턴: fan-out(1→5, 같은 날 짧은 간격, 비슷한 금액), fan-in(5→1), cycle(A→B→C→D→A, 금액 조금씩 감소). 점수 = 패턴 특징(같은 날 상대 수, 금액 유사도, 순환 여부)으로 0~100 휴리스틱 + 작은 잡음, 정상 거래 일부도 높게 나오게 해 오탐 예시를 남김.

- [ ] **Step 4: 테스트 통과 확인** — `node --test demo/` → 모든 테스트 PASS

- [ ] **Step 5: 커밋** — `git add demo/data.js demo/data.test.js && git commit -m "feat(demo): 시드 고정 가짜 거래 · 패턴 점수"`

### Task 2: 화면 (`demo/index.html`, `demo/app.js`)

**Files:**
- Create: `demo/index.html`, `demo/app.js`

**Interfaces:**
- Consumes: Task 1의 `WhiteEyeData.makeData / queue / subgraph / compareModels`
- `app.js` 진입: `init()` on `DOMContentLoaded`; `render(state)` 상태 `{ date, k, selectedTxId, step }`

- [ ] **Step 1: 골격** — 상단 바(제목 「WhiteEye 데모」 · 「가짜 데이터 데모 — 숫자는 모두 예시」 배지 · 안내페이지 링크), 단계 표시 ① 거래 ② 그래프 ③ 점수 ④ 심사(누르면 아래 설명 한 줄 펼침, 현재 화면에 맞는 단계 강조), 2열 본문(S-01 왼쪽 38% · S-02 오른쪽), 아래 S-03. 각 화면 제목 옆 ID 칩과 역할 태그: S-01 「서비스 · 기준모델·평가」, S-02 「서비스 · GNN · XAI」, S-03 「기준모델·평가 · GNN · 시간모델」. `@media (max-width:860px)` 1열.
- [ ] **Step 2: S-01** — 날짜 선택(dates), K 선택(5/10/20, 기본 10). 행: 순위 · 거래 ID · 보낸→받은 계좌 · 금액 · 위험 막대+점수(70 이상 빨강) · 판단 상태 점. 첫 행 자동 선택.
- [ ] **Step 3: S-02** — 거래 정보(금액 · 시각 · 계좌 · 점수 「예시」), Cytoscape 관계망(높이 340px, layout `cose`, selected 간선 빨강 굵게, evidence 검정 굵게, other 회색 가늘게, focus 노드 검정 채움), 「근거 거래 N건」 목록, 판단 버튼 3개 → localStorage(try/catch, 실패 시 메모리) → S-01 상태 점 갱신. 「점수는 검토 우선순위용 · 확정 판정 아님」 문구.
- [ ] **Step 4: S-03** — `compareModels(data, k)` 가로 막대 3개(GNN만 빨강), 「같은 K=10건을 검토했을 때 찾은 자금세탁 거래 수 (예시)」.
- [ ] **Step 5: 확인** — headless Chrome으로 1280×900, 760×1200 스크린샷; 콘솔 오류 없음; 행 클릭 시 관계망 바뀜(브라우저 패인에서 클릭).
- [ ] **Step 6: 커밋** — `git add demo/index.html demo/app.js && git commit -m "feat(demo): S-01 · S-02 · S-03 화면"`

### Task 3: 연결 · 배포

**Files:**
- Modify: `index.html` (안내페이지 hero `.links`와 embed `.e-bot`에 「데모 써 보기」 링크)
- 노션 홈 바로가기 · 슬랙 캔버스 바로가기에 데모 링크

- [ ] **Step 1:** 안내페이지 링크 추가 후 push, Pages 빌드 `built` 확인, `curl -s https://whiteeye-dl.github.io/demo/ | grep -c S-01` ≥ 1
- [ ] **Step 2:** 노션 홈 바로가기 · 슬랙 캔버스에 링크 추가
- [ ] **Step 3:** 커밋 `docs: 데모 링크 연결`

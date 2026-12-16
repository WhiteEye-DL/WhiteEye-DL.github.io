# INTERFACE_SPEC — 통합 연동 명세 (v0.4 · 12/11 방향 확정)

> 12/11 방향 확정(spec v0.6): §6 은행 시야 판단 불가 처리, §7 070 고정 은행 시야 · 연구 결과 연동 추가. §0~§5 계약은 그대로다.

> **BE API 계약**(`WhiteEye-DL_BE/docs/API.md`, 이성진)이 기준이다. 12/12 현재 BE main은 v3.3(070 은행 시야 빌드, BE #30)이고, 연구 결과 읽기 전용 API가 든 v3.4는 BE #31에서 병합을 기다린다. 버전 번호와 변경 이력은 API.md를 따른다. 이 문서는 그것을 바꾸지 않고, RAG · 보고 단계를 **깨지 않는 확장**으로만 더한다.
> 기계가 읽는 정의: [`schemas/`](schemas/) (JSON Schema 2020-12), 예시: [`examples/`](examples/).

## 0. 시각 네 가지 [추천안 D-I2]

| 이름 | 뜻 | 쓰는 곳 | 제한 |
|---|---|---|---|
| `feature_time` | 탐지 특성 기준 시각 = 거래 시각 직전 | AI 특성 · GNN 이웃 | 거래 시각보다 **엄격히 이전**(같은 분 제외). 그래프 스냅샷은 전날까지 |
| `tx_time` | 심사 대상 거래 시각(`timestamp`) | 심사 기준 ①~⑤ 계산 | 기준 창 `[tx_time − 24h, tx_time)`. 이번 거래 자신은 "이번 거래 포함" 규칙으로만 더함 |
| `visible_until` | 화면에서 지금 볼 수 있는 마지막 시각 | 관련 거래 · CaseFacts · RAG 입력 | 서버가 정함: 재생 중 min(t, processed_until), 마감 후 그날 24:00. 이 시각 이후 거래는 어디에도 넣지 않음 |
| `generated_at` | 심사 의견 · 보고서를 만든 실제 시각 | 감사 · 이력 | 기록용. 데이터 필터에 쓰지 않음 |

- 관련 거래에는 `tx_time` 이후 · `visible_until` 이전 거래가 있을 수 있다(사후 자금 이동 확인용). 이런 거래는 `after_target: true`로 표시하고, **심사 기준 해당 근거로 쓰지 않는다.**

## 1. AI 모델 → BE (API.md §4 그대로) [확정 — BE 구현]

| 파일 | 열 |
|---|---|
| `scores_<model_run_id>.parquet` | `tx_id`, `day`, `score`(raw), `rank_in_day`(1부터, 동점 tx_id 오름차순으로 AI가 만들어 넣음. BE는 이 값을 그대로 순위로 씀), `model_run_id` |
| `rule_hits_v<번호>.parquet` | `tx_id`, `rule_id`, `reason_text` |
| `related_<run_id>.parquet` (선택) | `anchor_tx_id`, `related_tx_id`, `rank`, `score`, `method` |
| `model_card_<model_run_id>.json` | 모델명, 학습 기간, 데이터 버전, Val 지표, 생성 시각, 커밋 해시 |
| 거래 원본(BE 입력) | `tx_id, timestamp, sender, receiver, amount_paid, payment_currency, amount_received, receiving_currency, payment_format` |

- `model_run_id` 규칙 [추천안]: `<모델>-<특성>-<프로필>-s<시드>` 예: `lgbm-relhist-common_v1-s42`.
- 서비스용 점수 날짜: 재생 대상일(9/7~10). 점수 파일에 `true_label` · `split` · `pattern_id` · `group_id` 금지.
- BE 문서 기준(`docs/API.md`, 이 항목은 v2.1 때 확인): `related[].row.rank`는 항상 `null`, mock에서 `cluster_id`는 `null`, `GET /metrics`는 Task 6d 예정(아직 구현 안 됨).
- **조치 필요(양대천)**: AI 쪽 서비스 샘플(`service_sample_val0907`)은 v2.1 이전 열 이름(`score_raw`, `from_account` 등)이다 → 위 형식으로 다시 만든다.

## 2. BE → RAG: CaseFacts [확정 D-I3 — 이성진 · 이재혁 동의, BE #22 병합 · 경계 조건은 BE #26 병합]

스키마: [`schemas/case_facts.schema.json`](schemas/case_facts.schema.json), 예시: [`examples/case_facts.example.json`](examples/case_facts.example.json)

- **만드는 쪽: BE(이성진)** — 거래 사실 · 집계 · 심사 기준은 SQL/Python으로 계산한다. LLM은 계산하지 않는다.
- 내용: `case_id`, `as_of`(= visible_until), `tx_time`, `target`(거래 원본 열 + `amount_usd`), `score` · `rank_in_day` · `model_run_id`, `criteria`[{`id`, `met`(true/false/null), `values`, `evidence_tx_ids`}], `related`[{거래, `hop`, `direction`, `method`, `relation`, `after_target`}], `aggregates`(이름 규칙 `<대상>_<방향>_<기간>_<통계>` 예 `sender_out_24h_usd_sum`), `unknowns`(확인할 수 없는 정보 문장 목록), `criteria_version`.
- `met: null` = 판단 불가(예: 이력 부족). 이유는 `unknowns`에 적는다. FE는 「판단 불가」로 표시한다(해당 · 해당 없음과 구분).
- 기준별 `values` 키(BE #26, `criteria_version: be-v3-c1to5`). 값 주소는 `crit:<번호>.<키>`(예 `crit:2.recv_usd_24h`).

| 기준 | `values` 키 | `evidence_tx_ids` |
|---|---|---|
| ① 분산 송금 | `n_receivers` | 보낸 거래들 |
| ② 입금 후 송금 | `recv_usd_24h`(받은 금액 합, USD) · `amount_usd`(이번 송금액, USD) · `recv_ratio` | 받은 거래들 |
| ③ 연쇄 이동 | `chain_depth` | 해당이면 연쇄 거래 3건 |
| ④ 금액 급증 | `n_prior_sends` · `prior_median_usd` · `usd_to_median_ratio` | 없음 |
| ⑤ 여러 계좌에서 모임 | `n_senders_to_receiver` | 받는 계좌로 들어온 입금들 |

- ③ 연쇄 이동의 근거 거래는 2단계 관련 거래 범위 밖(3단계)일 수 있다 → **③의 `evidence_tx_ids` 거래는 순위 · 범위와 상관없이 `related`에 `method: "criterion_chain"`으로 함께 넣는다.**

## 3. RAG → 검증기: 심사 의견 [확정 D-I4 — 이재혁 동의]

스키마: [`schemas/review_opinion.schema.json`](schemas/review_opinion.schema.json), 결과: [`schemas/validation_result.schema.json`](schemas/validation_result.schema.json)

- `facts`[{`text`, `refs`}]: 사실 문장. 숫자 · 날짜 · 거래 ID마다 값 주소(`refs`) 필수 — `tx:<tx_id>.<열>`, `agg:<이름>`, `crit:<번호>.<키>`
- `inferences`[{`text`, `basis_refs`}]: 추론 · 해석 문장(사실과 분리). 단정 표현 금지
- `criteria`[{`id`, `text`, `refs`}]: CaseFacts에서 `met: true`인 기준만
- `citations`[{`doc_id`, `article`, `purpose`, `quote`}]: 지식베이스 등록 문서만. **국내 법령 `doc_id` = 지식베이스 조각 ID**(이재혁 `laws.jsonl`, `<법령코드>-제N조[의M]-<조각번호>`, 예 `FTRA_Rep-제3조-1`; 법령코드 `FTRA_Act` 특금법 · `FTRA_Enf` 시행령 · `FTRA_Rep` 보고 및 감독규정 · `AML_CFT` 업무규정). `article`은 선택(쓰면 조각의 조와 같아야 함), `quote`는 그 조각 원문의 연속 구간. 법령명 · 번호 · 시행일 · 조 제목은 LLM이 쓰지 않고 `laws.jsonl`에서 가져와 표시한다. 검증기 오류 `CITATION_ARTICLE_MISMATCH` · `CITATION_QUOTE_MISMATCH`. 해외 자료(FATF · FFIEC)는 국내 법적 근거로 쓰지 않고 원문 인용 금지(요약 + 링크)
- `inferences[*].citation_idx` [확정 D-I8, 선택]: 추론 문장이 기대는 `citations` 번호(0부터, 정수 배열). 없어도 유효하다. 생성 프롬프트는 거래를 말할 때마다 거래 ID를 쓴다.
- `missing_info`[], `additional_checks`[]: 확인 못 한 정보, 담당자가 더 볼 것
- `ai_recommendation`: `recommend_priority_review`(우선 검토 권고) | `recommend_investigation`(추가 조사 권고). **AI 권고일 뿐 담당자 결정이 아니다.** 담당자 결정은 BE `POST /api/reviews`의 `opinion`(`priority_report` · `investigate` · `exclude`)에만 저장한다. AI는 제외를 권고하지 않는다. 화면에서는 "AI 권고"로 표시하고 담당자 의견 선택 칸에 미리 채우지 않는다
- `generator`: 생성 방식(`mode`: subagent · api · mock · template) · 모델 ID · 실행 환경 · 프롬프트 버전 · 지식베이스 버전(§3-1)
- 검증 결과: `{ok, issues[{code, where, message, severity}]}`. 오류 코드는 AI 저장소 `feat/review-validator`의 `docs/review_validator.md` 표.
- **검증 실패 처리 [확정 D-I6 — 김성진 · 이성진 동의, BE #25는 `review-assist` `status: blocked`로 구현 · 리뷰 중]**: `severity=error`가 있는 문장은 화면 · 보고서에 내보내지 않고 "검증 실패" 표시, 사실 문장 전체가 실패하면 CaseFacts 기반 템플릿 문장으로 대체.

### 3-1. 생성 모델 · 생성기 [확정 D-F2 · 유료 API 호출 없음]

상용 서비스가 아니므로 고가 LLM을 쓰지 않는다. 특정 모델은 지금 정하지 않는다.

- **개발 단계**: Claude Code 하위 에이전트로 심사 의견 · 보고서 초안 생성을 시험한다. 하위 에이전트에는 실제 RAG 검색 결과(조항 원문 · `doc_id`)와 CaseFacts만 주고, §3 스키마의 JSON을 만들게 한다. 결과 파일은 저장해 두고 검증기로 거래 사실 · 수치 · 인용 근거 · 출력 형식을 확인한다. **별도 유료 LLM API 호출은 하지 않는다.**
- **시험 기록**: `generator.mode = "subagent"`, `model`(하위 에이전트 모델 ID), `runtime`(Claude Code 버전 · 실행 일시), `prompt_version`, `kb_version`. 평가 사례와 정답 근거(사실 값 · 기대 조항)는 생성 전에 정해 둔다(EXPERIMENT_SPEC §8).
- **주장 범위**: 하위 에이전트 결과는 "생성 형식 · 검증 절차가 동작한다"는 근거로만 쓰고, 실제 서비스용 LLM의 성능으로 주장하지 않는다.
- **서비스 연동 단계**: 한국어와 구조화 출력(JSON 스키마)을 지원하는 저비용 모델을 쓴다. 모델 선택은 연동 시점에 담당자 재량(D-G2)이며 비용이 드는 호출은 사용자 승인 후.
- **생성기 인터페이스**: 생성 모델을 쉽게 바꾸도록 `generate(case_facts, retrieved) -> review_opinion` 한 가지 형태로 감싼다. 구현은 ① `stored`(하위 에이전트 등이 미리 만든 JSON 파일 읽기) ② `mock`(고정 응답) ③ `template`(CaseFacts 템플릿 문장) ④ `api`(서비스 연동용). API 키가 없어도 ①~③으로 CaseFacts → 생성 → 검증기 → 보고서 → 화면 전체 흐름을 시험할 수 있어야 한다.

## 4. 심사 → 보고: 보고서 초안 [확정 D-I5 — 김성진 동의, BE #23 병합]

스키마: [`schemas/report_draft.schema.json`](schemas/report_draft.schema.json)

- 입력: 검증 통과한 사실 · 심사 의견, 담당자 의견 이력(BE `GET /api/reviews/{tx_id}/history`), 인용 근거.
- 구성(시행령 제7조 제1항 기재 사항 순서, **모의 양식**): 1 보고기관 · 2 거래 일자 · 장소 · 3 거래 상대방 · 4 거래 내용 · 5 의심 근거(해당 기준 · 수치 · 모델 점수 · 순위 · 담당자 의견) · 6 분석 참고(관련 거래 · 추가 확인).
- 버전: 저장할 때마다 `version` +1, 이전 버전 보존(덮어쓰지 않음). 작성자 ≠ 검토자(업무규정 제82조 제2항).
- "실제 FIU 보고 양식 아님 · 범죄 확정 아님" 문구를 항상 포함.

## 5. BE → FE

- **REST · WebSocket · Row · Snapshot · 오류 코드는 API.md 그대로.** FE mock: `WhiteEye-DL_BE/docs/mock/`.
- 심사 기준 ⑤(D-D2)와 경계 조건(D-D3)은 BE #26(API v3.0, 병합)에서 반영했다. 경로는 그대로이고, CaseFacts · 보고서의 ② 값 키가 `recv_usd_24h` · `amount_usd`로 바뀌고 ⑤가 생기며 ④는 `met: null`일 수 있다(§2 표).
- **담당자 의견 저장 키 [추천안 D-I9]**: 날짜 + `tx_id` 하나로 쓴다. BE 의견 API(`POST /api/reviews`의 `tx_id`)가 기준이고, 사례 ID는 `case_id = C-YYYYMMDD-{tx_id}`(자리 채움 없음, 예 `C-20220907-100`). 상위 K 목록 밖 규칙 경보도 같은 거래 키로 저장한다(따로 `out:` 키를 만들지 않음). 그래야 흐름 화면의 「저장된 의견」 수에 목록 밖 경보도 잡힌다.
- RAG · 보고 확장(제안, v2.2 후보 · 기존 경로 변경 없음):

| 메서드 · 경로 | 응답 | 상태 · 오류 |
|---|---|---|
| `GET /api/transactions/{tx_id}/case-facts` | CaseFacts | 안 보이는 거래 404 |
| `POST /api/transactions/{tx_id}/review-assist` | `{status, ai_assist, validation, generated_at, as_of}` (`ai_assist` = 심사 의견 JSON) | `status`: `pending` · `ready` · `failed` · `blocked`(검증 실패), 생성 불가 503 |
| `GET /api/transactions/{tx_id}/review-assist` | 가장 최근 결과 | 없으면 404 |
| `POST /api/reports` `{tx_id}` | ReportDraft v1, 201 | 의견 없는 거래 409 |
| `PUT /api/reports/{report_id}` | 새 버전 ReportDraft | 작성자 = 검토자 422 |
| `GET /api/reports/{report_id}/versions` | `[ReportDraft]` 오래된 순 | |

- 화면 상태: 로딩(`pending`), 실패(`failed` — 재시도 버튼), 검증 실패(`blocked` — 실패 문장 숨김 + 경고), 정상(`ready` — 사실 / 추론 / 출처 구분 표시, 국내 법령과 해외 참고 자료 구분).
- mock 예시는 이 폴더 `examples/`를 FE가 먼저 쓰고, BE가 구현하면 `docs/mock/`로 옮긴다.

## 6. 심사 기준 정의 (D-D, 팀 정의 · 법령 기준 아님)

| 번호 | 이름 | 정의(`[tx_time − 24h, tx_time이 든 분의 시작)` 창, 이번 거래 포함 규칙) | BE 구현(#26 병합) |
|---|---|---|---|
| ① | 분산 송금 | 보내는 계좌가 서로 다른 **3곳 이상**으로 송금(이번 거래 받는 계좌 포함) | 3곳 이상은 같음 · `n_receivers`. 자기 이체(보내는 = 받는 계좌)는 ① · ② · ④ · ⑤에서 모두 세지 않는다(반영) |
| ② | 입금 후 송금 | 보내는 계좌가 받은 금액 합 ≥ 이번 송금액의 **50%** | **USD 환산 후 비교**(반영) · `recv_usd_24h` · `amount_usd` · `recv_ratio` |
| ③ | 연쇄 이동 | 시각이 앞서는 입금을 거꾸로 따라가 **3단계 이상** 이어져 보내는 계좌로 들어옴 | 같음. 근거 거래를 CaseFacts에 포함(§2) · `chain_depth` |
| ④ | 금액 급증 | 이번 송금액 ≥ 이전 송금액 중앙값의 **5배** | 기간 제한 없음(9/1부터). **이전 송금 3건 미만이면 `null`(판단 불가)**(반영) · `n_prior_sends` · `prior_median_usd` · `usd_to_median_ratio`. **USD 환산으로 합의**(12/10 15:28 이재혁 · #04 스레드): ②와 같은 `amount_usd`를 쓰고, 환산이 안 되는 이전 송금은 이력에서 뺀 뒤 3건 기준을 적용, 이번 송금이 환산 안 되면 `null`. (반영) |
| ⑤ | 여러 계좌에서 모임 | 받는 계좌로 서로 다른 **3곳 이상**이 송금(이번 거래 보내는 계좌 포함) | 정의 확정(D-D2). 반영 · `n_senders_to_receiver` |

[확정 D-F6] 은행 시야(INTERFACE §7)에서는 ③ · ⑤가 타행 구간에서 끊길 수 있다. 관측 범위 때문에 확인할 수 없으면 `met: false`가 아니라 `met: null`(판단 불가)로 두고 이유를 `unknowns`에 적는다(이성진 · 이재혁 12/11 제안, 12/11 확정). 판정은 세 가지다: 관측된 근거로 조건 충족 → `true`, 충분한 정보가 있고 미충족 → `false`, 타행 정보 부족으로 판정 불가 → `null`. ① · ② · ④는 보내는 계좌 자신의 거래라 정의 그대로 계산한다.

공통: 같은 분 안의 순서를 알 수 없으므로 **같은 분 거래는 제외**한다(BE #26 반영: ③ 연쇄 · ④ 이력 · CaseFacts 집계도 같음). 경계 조건(같은 분 제외 · ② USD · ④ 3건 미만 `null`)은 **확정 D-D3**(이성진 · 이재혁 동의, 12/10). 기준별 판단 불가(`null`) 건수는 BE `docs/운영기록.md`에 있다(9/7 샘플: ④만 18,619 / 29,342건, 하루치 샘플이라 이력이 0시부터인 탓). 같은 분에 몰아 보낸 분할 송금은 덜 잡히는 한계가 있다. 계좌 구분은 `은행:계좌` ID.

## 7. 은행 시야 · 연구 결과 연동 [확정 D-F6 · D-F7 · D-I10 — 12/11]

> 기존 계약(§1~§6, BE API)은 바꾸지 않는 **깨지 않는 확장**이다. 연구 결과 파일 스키마는 `schemas/research_*.schema.json`, 예시는 `examples/research_results.example.json`.

### 7-1. 070 고정 은행 빌드 (BE, 이성진 12/11 방식 1)

- 시연 은행을 070으로 고정하고, 서빙 빌드 단계에서 070이 관여한 거래만 남긴다(은행 필터는 원본 은행 문자열 기준, DATA_SPEC §9-6). 그러면 관련 거래 · 심사 기준 · CaseFacts · 일별 마감 · 묶음(허브) 계산이 모두 070의 시야가 된다(영향 위치: BE `api.py:57`, `build.py:48 · 82`, `case_facts.py:49-50`, `close.py:31-32`, `related.py` — 12/11 BE main 확인).
- 거래마다 보낸 은행 시야로 바꾸는 방식(방식 2)과 전 은행 동적 전환은 하지 않는다(070 고정 은행 방식으로 대체, 이재혁 12/11 17:31 확인).
- 점수 파일 형식(§1)은 그대로다. 은행 시야 모델의 점수 파일을 같은 형식으로 받는다. `rank_in_day`는 **070 평가 후보 안에서의 순위**로 AI가 만든다. 최종 모델은 EXPERIMENT §9-5 채택 규칙으로 정한 모델이다(E6).
- 상위 K 기본값은 500(EXPERIMENT §9-4)이고 하루 후보 수 대비 비율을 함께 표시한다.
- **070 A 점수가 오기 전 화면 개발용 점수**: 기존 전체 시야 점수에서 070 거래만 골라 쓸 수 있다. 이때 `scenario = C-ref`, `status = reference`로 표시하고, A의 실제 성능 · 위험 순위로 표현하지 않는다. 전체 데이터 기준 순위(`rank_global`)와 070 후보 안에서 다시 매긴 순위(`rank_in_bank`)를 구분한다. A 점수가 없으면 화면은 「미실행」 또는 「시연」으로 표시한다.
- **RAG 시연(확정 D-F7)**: 070 시야 CaseFacts로 만든 검증된 저장본(`stored`)을 기본으로 쓰고, 실시간 생성이 아니라는 점을 화면에 표시한다. 통합 시연은 로컬 compose로 재현한다(외부 배포 · 분산 추적은 선택).

### 7-2. 시야 표시 칸 (CaseFacts · 응답 확장 후보)

| 칸 | 값 | 뜻 |
|---|---|---|
| `view_bank` | 원본 은행 문자열(예 `"070"`) 또는 `null`(전체 시야) | 이 응답이 어느 은행의 관측 범위로 계산됐나(DATA_SPEC §9-6) |
| `scenario` | `A` · `B1` · `C-ref` · `pooled` | 연구 결과 화면에서만. 담당자 화면은 항상 `A`. `pooled` = 전체 은행 통합 학습 · 은행 시야 평가(메인 실험, v0.6.2) |
| `observation_scope` | `bank_involved` · `bank_plus_shared_stats` · `all_banks` | 관측 정보 범위 |
| `model_run_id` · `data_version` · `as_of` | 기존 정의 | 기존과 같음 |

- C 정보(전체 그래프 · 타행 원거래)는 연구 비교 화면에서만 쓰고, 담당자 화면 · CaseFacts · RAG 입력에 넣지 않는다.
- B1 정보는 통계 값만 보여 주고 그 통계를 만든 타행 원거래는 보여 주지 않는다. B1 · C-ref 결과가 없으면 해당 화면을 만들지 않는다.
- 기존 RAG 예시 · 평가는 전체 시야 CaseFacts로 만들었다. 통합 시연은 070 시야 CaseFacts를 쓰고, 기존 KB · 검색 평가 · 생성 평가 · 검증기는 그대로 재활용한다.
- 화면에서 AI 의견(점수 · 규칙 계산 · RAG 초안)과 담당자 판단(의견 기록)을 구분해 표시한다.
- `unknowns` 예시: "상대 계좌의 다른 은행 거래는 이 은행에서 확인할 수 없음". 추가 확인 문구는 이재혁 지식베이스 조항으로만 근거를 단다.

### 7-3. 연구 결과 파일 (AI → BE · FE, 사전 계산 정적 파일)

기존 `tx_id, score` 점수 형식은 그대로 두고, 대시보드 연구 화면용 집계를 아래 최소 필드로 낸다(JSON 또는 CSV). 동적 재학습 API는 만들지 않는다. **확보된 결과만** 싣는다. 필수(070 A 모델 비교)가 기본이고, B1 · C-ref는 결과가 생기면 같은 형식으로 행만 더한다.

```text
metrics:          bank_id, scenario, model_id, day, k, k_ratio, n_candidates, n_positives,
                  n_reviewed, n_tp, n_fp, ap, recall_at_k, precision_at_k,
                  n_observable_patterns, n_detected_patterns, status, run_id
case_comparison:  bank_id, tx_id, day, scenario, model_id, rank_in_bank, rank_global(C-ref만),
                  score, in_top_k, k, as_of, observation_scope, status, run_id
manifest:         run_id, bank_id, scenario, model_id, data_version, split_version,
                  model_version, feature_set, seeds, training_scope, evaluation_scope,
                  candidate_count, status, created_at, notes(선택)
```

- `status`: `preliminary`(예비) · `final`(확정) · `not_run`(미실행) · `reference`(조건이 달라 참고만, C-ref용). 화면은 미실행 조합을 N/A로 표시하고 가짜 수치로 채우지 않는다.
- `scenario = pooled`: 학습은 전체 은행 통합(연구 가정), 점수 · 순위 · 정답 대조는 그 은행이 보내거나 받은 거래만(`observation_scope = bank_involved`). 메인 실험(001 등)이 여기에 해당한다. `day`는 검증 9/7 · 9/8과 평가 9/9~18을 받는다(v0.6.2).
- `k_ratio` = K ÷ 그날 후보 거래 수. 조사량의 절대값과 비율을 함께 보여 준다.
- 패턴 수(`n_observable_patterns` · `n_detected_patterns`)는 그 은행 평가 후보에 들어온 패턴만 센다. 070은 0 → 발견률 N/A.
- 모델끼리 점수 척도가 다를 수 있으므로 사례 비교는 같은 K에서의 순위 · 포함 여부로 설명한다.
- `as_of`는 그 순위가 확정된 시각이다. 하루 단위 순위 파일은 그날 `23:59`로 적는다(거래 시각 아님).
- `n_positives` · `n_tp` · 패턴 수는 정답 라벨에서 나온 **연구 화면 전용 집계**다. 거래 단위 라벨 · 패턴 ID는 이 파일에도 넣지 않는다(§1 금지 열 유지).

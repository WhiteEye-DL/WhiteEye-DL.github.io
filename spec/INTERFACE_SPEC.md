# INTERFACE_SPEC — 통합 연동 명세 (v0.2 · 검토안)

> **BE API 계약 v2.1**(`WhiteEye-DL_BE/docs/API.md`, 이성진)이 기준이다. 이 문서는 그것을 바꾸지 않고, RAG · 보고 단계를 **깨지 않는 확장**으로만 더한다.
> 기계가 읽는 정의: [`schemas/`](schemas/) (JSON Schema 2020-12), 예시: [`examples/`](examples/).

## 0. 시각 네 가지 [추천안 D-I2]

| 이름 | 뜻 | 쓰는 곳 | 제한 |
|---|---|---|---|
| `feature_time` | 탐지 특성 기준 시각 = 거래 시각 직전 | AI 특성 · GNN 이웃 | 거래 시각보다 **엄격히 이전**(같은 분 제외). 그래프 스냅샷은 전날까지 |
| `tx_time` | 심사 대상 거래 시각(`timestamp`) | 심사 기준 ①~⑤ 계산 | 기준 창 `[tx_time − 24h, tx_time)`. 이번 거래 자신은 "이번 거래 포함" 규칙으로만 더함 |
| `visible_until` | 화면에서 지금 볼 수 있는 마지막 시각 | 관련 거래 · CaseFacts · RAG 입력 | 서버가 정함: 재생 중 min(t, processed_until), 마감 후 그날 24:00. 이 시각 이후 거래는 어디에도 넣지 않음 |
| `generated_at` | 심사 의견 · 보고서를 만든 실제 시각 | 감사 · 이력 | 기록용. 데이터 필터에 쓰지 않음 |

- 관련 거래에는 `tx_time` 이후 · `visible_until` 이전 거래가 있을 수 있다(사후 자금 이동 확인용). 이런 거래는 `after_target: true`로 표시하고, **심사 기준 해당 근거로 쓰지 않는다.**

## 1. AI 모델 → BE (API v2.1 §4 그대로) [확정 — BE 구현]

| 파일 | 열 |
|---|---|
| `scores_<model_run_id>.parquet` | `tx_id`, `day`, `score`(raw), `rank_in_day`(1부터, 동점 tx_id 오름차순으로 AI가 만들어 넣음. BE는 이 값을 그대로 순위로 씀), `model_run_id` |
| `rule_hits_v<번호>.parquet` | `tx_id`, `rule_id`, `reason_text` |
| `related_<run_id>.parquet` (선택) | `anchor_tx_id`, `related_tx_id`, `rank`, `score`, `method` |
| `model_card_<model_run_id>.json` | 모델명, 학습 기간, 데이터 버전, Val 지표, 생성 시각, 커밋 해시 |
| 거래 원본(BE 입력) | `tx_id, timestamp, sender, receiver, amount_paid, payment_currency, amount_received, receiving_currency, payment_format` |

- `model_run_id` 규칙 [추천안]: `<모델>-<특성>-<프로필>-s<시드>` 예: `lgbm-relhist-common_v1-s42`.
- 서비스용 점수 날짜: 재생 대상일(9/7~10). 점수 파일에 `true_label` · `split` · `pattern_id` · `group_id` 금지.
- BE 문서 기준(`docs/API.md` v2.1, PR #13 검토 중): `related[].row.rank`는 항상 `null`, mock에서 `cluster_id`는 `null`, `GET /metrics`는 Task 6d 예정(아직 구현 안 됨).
- **조치 필요(양대천)**: AI 쪽 서비스 샘플(`service_sample_val0907`)은 v2.1 이전 열 이름(`score_raw`, `from_account` 등)이다 → 위 형식으로 다시 만든다.

## 2. BE → RAG: CaseFacts [추천안 D-I3, 이성진 · 이재혁 동의 요청]

스키마: [`schemas/case_facts.schema.json`](schemas/case_facts.schema.json), 예시: [`examples/case_facts.example.json`](examples/case_facts.example.json)

- **만드는 쪽: BE(이성진)** — 거래 사실 · 집계 · 심사 기준은 SQL/Python으로 계산한다. LLM은 계산하지 않는다.
- 내용: `case_id`, `as_of`(= visible_until), `tx_time`, `target`(거래 원본 열 + `amount_usd`), `score` · `rank_in_day` · `model_run_id`, `criteria`[{`id`, `met`(true/false/null), `values`, `evidence_tx_ids`}], `related`[{거래, `hop`, `direction`, `method`, `relation`, `after_target`}], `aggregates`(이름 규칙 `<대상>_<방향>_<기간>_<통계>` 예 `sender_out_24h_usd_sum`), `unknowns`(확인할 수 없는 정보 문장 목록), `criteria_version`.
- `met: null` = 판단 불가(예: 이력 부족). 이유는 `unknowns`에 적는다.
- ③ 연쇄 이동의 근거 거래는 2단계 관련 거래 범위 밖(3단계)일 수 있다 → **③의 `evidence_tx_ids` 거래는 순위 · 범위와 상관없이 `related`에 `method: "criterion_chain"`으로 함께 넣는다.**

## 3. RAG → 검증기: 심사 의견 [추천안 D-I4, 이재혁 동의 요청]

스키마: [`schemas/review_opinion.schema.json`](schemas/review_opinion.schema.json), 결과: [`schemas/validation_result.schema.json`](schemas/validation_result.schema.json)

- `facts`[{`text`, `refs`}]: 사실 문장. 숫자 · 날짜 · 거래 ID마다 값 주소(`refs`) 필수 — `tx:<tx_id>.<열>`, `agg:<이름>`, `crit:<번호>.<키>`
- `inferences`[{`text`, `basis_refs`}]: 추론 · 해석 문장(사실과 분리). 단정 표현 금지
- `criteria`[{`id`, `text`, `refs`}]: CaseFacts에서 `met: true`인 기준만
- `citations`[{`doc_id`, `article`, `purpose`, `quote`}]: 지식베이스 등록 문서만. 해외 자료(FATF · FFIEC)는 국내 법적 근거로 쓰지 않고 원문 인용 금지(요약 + 링크)
- `missing_info`[], `additional_checks`[]: 확인 못 한 정보, 담당자가 더 볼 것
- `ai_recommendation`: `recommend_priority_review`(우선 검토 권고) | `recommend_investigation`(추가 조사 권고). **AI 권고일 뿐 담당자 결정이 아니다.** 담당자 결정은 BE `POST /api/reviews`의 `opinion`(`priority_report` · `investigate` · `exclude`)에만 저장한다. AI는 제외를 권고하지 않는다. 화면에서는 "AI 권고"로 표시하고 담당자 의견 선택 칸에 미리 채우지 않는다
- `generator`: 모델 ID · 프롬프트 버전 · 지식베이스 버전
- 검증 결과: `{ok, issues[{code, where, message, severity}]}`. 오류 코드는 AI 저장소 `feat/review-validator`의 `docs/review_validator.md` 표.
- **검증 실패 처리 [추천안]**: `severity=error`가 있는 문장은 화면 · 보고서에 내보내지 않고 "검증 실패" 표시, 사실 문장 전체가 실패하면 CaseFacts 기반 템플릿 문장으로 대체.

### 3-1. 생성 모델 [추천안 D-F2 · 비용 미승인]

- 추천: Claude Sonnet 5.5(`claude-sonnet-5-5`). 공식 문서(12/9 확인): 입력 $2 · 출력 $10 / 100만 토큰, 배치 처리 절반, JSON 스키마 구조화 출력(`output_config.format`) 지원.
- 1회 토큰 추정: 입력 8~12K(지시문 · 스키마 2K + CaseFacts 2~3K + 검색 조각 4~6K) · 출력 1.5~2K → 1회 약 $0.03~0.045.
- 호출 수 추정: 심사 평가 사례 30건 × 비교 3종(LLM 단독 · 검색 RAG 2종 중 대표) + 보고서 30건 × 2종(LLM · RAG) + 개발 · 재시도 → 약 300회, **약 $9~13**. 비용 상한 USD 20은 제안이며 사용자 승인 전에는 유료 호출을 하지 않는다.
- 대안(비교용 기록만): Claude Haiku 5.5(`claude-haiku-5-5`, 입력 $0.10 · 출력 $0.50, 10만 토큰 이하 기준)는 같은 300회 약 $0.5 미만. 한국어 법령 인용 품질을 S/R 평가에서 확인하기 전에는 추천하지 않는다.

## 4. 심사 → 보고: 보고서 초안 [추천안 D-I5]

스키마: [`schemas/report_draft.schema.json`](schemas/report_draft.schema.json)

- 입력: 검증 통과한 사실 · 심사 의견, 담당자 의견 이력(BE `GET /api/reviews/{tx_id}/history`), 인용 근거.
- 구성(시행령 제7조 제1항 기재 사항 순서, **모의 양식**): 1 보고기관 · 2 거래 일자 · 장소 · 3 거래 상대방 · 4 거래 내용 · 5 의심 근거(해당 기준 · 수치 · 모델 점수 · 순위 · 담당자 의견) · 6 분석 참고(관련 거래 · 추가 확인).
- 버전: 저장할 때마다 `version` +1, 이전 버전 보존(덮어쓰지 않음). 작성자 ≠ 검토자(업무규정 제82조 제2항).
- "실제 FIU 보고 양식 아님 · 범죄 확정 아님" 문구를 항상 포함.

## 5. BE → FE

- **REST · WebSocket · Row · Snapshot · 오류 코드는 API.md v2.1 그대로.** FE mock: `WhiteEye-DL_BE/docs/mock/`.
- 심사 기준 ⑤가 합의되면 BE가 `criteria`에 5를 더하고 API v2.2로 올린다(형식 변화 없음, 값 범위만).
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

| 번호 | 이름 | 정의(`[tx_time − 24h, tx_time)` 창, 이번 거래 포함 규칙) | BE 현재 구현과 차이 → 추천 |
|---|---|---|---|
| ① | 분산 송금 | 보내는 계좌가 서로 다른 **3곳 이상**으로 송금(이번 거래 받는 계좌 포함) | 같음. 자기 이체(보내는 = 받는 계좌)는 세지 않음 |
| ② | 입금 후 송금 | 보내는 계좌가 받은 금액 합 ≥ 이번 송금액의 **50%** | 현재 받은 통화 금액과 보낸 통화 금액을 그대로 비교 → **USD 환산 후 비교** |
| ③ | 연쇄 이동 | 시각이 앞서는 입금을 거꾸로 따라가 **3단계 이상** 이어져 보내는 계좌로 들어옴 | 같음. 근거 거래를 CaseFacts에 포함(§2) |
| ④ | 금액 급증 | 이번 송금액 ≥ 이전 송금액 중앙값의 **5배** | 기간 제한 없음(9/1부터). **이전 송금 3건 미만이면 `null`(판단 불가)**, USD 환산 |
| ⑤ | 여러 계좌에서 모임 | 받는 계좌로 서로 다른 **3곳 이상**이 송금(이번 거래 보내는 계좌 포함) | **미구현** — 이성진 확인 후 추가 |

공통: 현재 BE 창은 같은 분 거래를 포함(`≤ tx_time`) → 같은 분 안의 순서를 알 수 없으므로 **같은 분 제외(`<`)** 추천. 계좌 구분은 `은행:계좌` ID.

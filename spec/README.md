# WhiteEye 공통 개발 기준 (spec v0.6 · 2026-12-11 · 방향 확정)

팀원과 각자의 코딩 AI(Claude Code · Codex 등)가 **같은 기준**으로 개발하기 위한 문서 묶음입니다.
Notion · Slack · 다른 문서와 내용이 다르면 **이 폴더가 기준**입니다. 바꿀 때는 [DECISIONS.md](DECISIONS.md)에 먼저 적고 버전을 올립니다.

| 순서 | 문서 | 무엇을 정하나 | 누가 주로 읽나 |
|---|---|---|---|
| 1 | [AGENTS.md](AGENTS.md) | 코딩 AI 공통 작업 지침 (먼저 읽을 것 · 금지 · 재량) | 모두 · 모든 AI |
| 2 | [PROJECT_SPEC.md](PROJECT_SPEC.md) | 목표 · 흐름 · 필수 기능 · 역할 · 일정 · 완료 기준 · 범위 밖 | 모두 |
| 3 | [DECISIONS.md](DECISIONS.md) | 결정 목록과 상태(확정 / 추천안 / 재량 / 조건부 / 보류) | 모두 |
| 4 | [DATA_SPEC.md](DATA_SPEC.md) | 원본 · 전처리 데이터, ID · 시각, 특성, 분할, 누수 규칙, 공유 · 검증 | AI · BE |
| 5 | [EXPERIMENT_SPEC.md](EXPERIMENT_SPEC.md) | 연구 질문, D01~D08 · I01~I06, 평가기, 기록, RAG 평가 | AI · RAG |
| 6 | [INTERFACE_SPEC.md](INTERFACE_SPEC.md) + [schemas/](schemas/) | AI→BE, BE→RAG(CaseFacts), RAG→검증기, 심사→보고, BE→FE | BE · FE · RAG · AI |

- 상태 표기: **[확정]** 합의 · 구현 근거 있음 / **[추천안]** 동의 요청 중 / **[재량]** 담당자가 정함 / **[조건부]** / **[보류]**
- 각 저장소의 `AGENTS.md` · `CLAUDE.md`는 이 폴더를 가리키고, 저장소 고유 규칙만 더합니다(규칙을 복사하지 않음).
- 웹에서 읽기: `https://github.com/WhiteEye-DL/WhiteEye-DL.github.io/tree/main/spec`
  (병합 전에는 브랜치 `docs/common-spec`)
- 이전 기획서(v0.3~v0.5), 회의 안건, 각자 로드맵은 **과거 기록**입니다. 내용이 다르면 이 폴더를 따릅니다.

## 문서 표기 규칙

팀원에게 쓰는 글(Slack · Notion · PR 설명 · 보고서 · 발표자료)에서는 실험 번호 · 결정 ID · 절 번호만으로 내용을 전달하지 않는다. 한국어 설명형 이름을 먼저 쓰고 번호는 괄호로 붙이며, 확인할 자료는 직접 링크를 단다. 기존 실험 ID · 설정 키 · 코드 · 파일명은 재현을 위해 그대로 둔다. 자세히는 [AGENTS.md §6](AGENTS.md), 이름표는 [EXPERIMENT_SPEC 「공유 문서에서 부르는 이름」](EXPERIMENT_SPEC.md) · [DECISIONS 「자주 부르는 결정」](DECISIONS.md).

## 버전

| 버전 | 날짜 | 내용 |
|---|---|---|
| v0.1 | 2026-12-09 | 첫 검토안 (같은 날 D02 평균 반올림 정정). 기획서 v0.5 · BE API v2.1 · 이재혁 로드맵 v0.13 · 12/9 Slack 답변 · AI 브랜치 2개를 대조해 작성 (양대천, Claude Code 초안) |
| v0.2 | 2026-12-09 | 전종문 확인 반영(D-B1 · D-C1 확정), 탐지 소문항 3개 · 전종문 업무 순서 P0~P3, LightGBM 차이 통제 실험 · L2 규제 표기, 비ACH · 대형 계좌 연구 계획, AI 권고 필드 `ai_recommendation` 분리, 생성 모델 비용 재계산, 데이터 업로드 방법, 서비스 구현 현황 (양대천, Claude Code 초안) |
| v0.3 | 2026-12-09 | 생성 모델 방침(D-F2 확정: 개발 단계 Claude Code 하위 에이전트 시험, 유료 API 없음, 생성기 인터페이스 · 저장본 · mock), RAG 병행 일정 확정(D-H1), D-I6 확정, `generator.mode` 필드, 법령 인용 = 지식베이스 조각 ID, RAG 평가셋 Q30 + N4 · 동결 규칙 (양대천, Claude Code 초안) |
| v0.4 | 2026-12-09 | 정형 모델 D04~D06 시드 3개 결과, 격차 원인 확인 실험 A01~A04 · 4분할 실패 분석(EXPERIMENT §2-1), 허브 계좌 일괄 제외 안 함, 이재혁 동의 반영(D-I4 확정 · D-I3 RAG 쪽만) (양대천, Claude Code 초안) |
| v0.4.1 | 2026-12-09 | 격차 원인 · 불균형 손실 실험 A02~A04 · I01 · I02 시드 42 결과(EXPERIMENT §2-1). 결정 변경 없음 (양대천, Claude Code 초안) |
| v0.4.2 | 2026-12-09 | 생성 시험 사례 A안(합성 3건) 반영, D03 오염 우려 확인 결과와 설정 선택 예외 기록, RAG 평가셋 dev/final 분할 (양대천, Claude Code 초안) |
| v0.4.3 | 2026-12-09 | A02 시드 3개 · I01b 결과, 누적 열 분포 이동(relhist · D07 공통)과 I06 계획(EXPERIMENT §2-1) (양대천, Claude Code 초안) |
| v0.4.4 | 2026-12-09 | I01 시드 43 · 44 결과(개선 아님 확정), I06 누적 열 제거 결과(9/6 기준 효과 없음, D03 입력 유지) (양대천, Claude Code 초안) |
| v0.6-draft | 2026-12-11 | **로컬 초안, 원격 미반영 · 팀 합의 전.** 방향 수정(필수 연구 축 1 · 선택 B1 · 참고 C-ref, 은행 관측 범위): PROJECT §1 · §3 · §5-0 · §7-1 · §8 · §9, DATA §9(관측 범위 · 070/012 사실 · 공유 통계 · 누수 점검), EXPERIMENT §9(RQ1~RQ5 · E1~E9 · 평가 규칙 · GNN+GAN 채택 규칙), INTERFACE §6 · §7(은행 고정 빌드 · 시야 칸 · 연구 결과 파일), DECISIONS 결정 후보 12개. 12/11 #05 PM 답변 반영(필수 = 연구 축 1 · 070, 선택 = B1, C = 조건부 참고, 012 탐색, 잠정 수치 · 은행 ID 문자열). 스키마 · 예시는 바꾸지 않음 (양대천, Claude Code 초안) |
| v0.6 | 2026-12-11 | **방향 확정.** 프로젝트명 「금융기관의 자금세탁 탐지 한계 분석 및 개선 방안」, 필수 = 070 모델 비교 · 개선 · 서비스 연동(S1 · S2 포함), 선택 = B1 · C-ref · 012. 주 K=500, 은행 ID 원본 문자열(`same_bank` 77건 영향 기록), RAG 저장본 · 로컬 compose. 연구 결과 스키마(`research_metrics` · `research_case_comparison` · `research_manifest`) · 예시 · 검사 추가 (양대천, Claude Code 초안) |
| v0.6.2 | 2026-12-16 | 연구 결과 스키마: `scenario`에 `pooled`(전체 은행 통합 학습 · 은행 시야 평가, 메인 실험) 추가, `day`에 평가 구간 9/9~18 허용. 시연 은행 001 결정(#03 12/16 10:03)에 맞춰 연구 결과 화면을 001 메인 실험 결과로 채우기 위함. 기존 파일은 그대로 유효 (이성진, Claude Code 초안) |
| v0.6.3 | 2026-12-17 | D-I11(`scenario = pooled` · 평가 구간 9/9~18) 확정 표시 — 양대천 #04 12/17 09:46 사후 확인(명세 #11 · BE #49 · FE #74). 스키마 변경 없음 (이성진, Claude Code 초안) |
| v0.6.1 | 2026-12-12 | BE 구현에 맞춘 정리(이성진 확인 의견, 명세 PR #5): API 버전 표기, §6의 지난 「반영 대기」 문구, `case_id` 근거 문구. 심사 의견 `generator.model` · `kb_version`은 모델 · 법령 검색을 쓰지 않는 mock · template에서만 `null` 허용. 결정 변경 없음 (양대천, Claude Code 초안) |
| v0.5.3 | 2026-12-10 | BE #26(API v3.0) 값 이름 반영: CaseFacts 기준별 `values` 키 표, 예시 `case_id` 자리 채움 제거, 담당자 의견 저장 키 추천안(D-I9) |
| v0.5.2 | 2026-12-10 | 문서 표기 규칙 추가(D-G3, PM 결정): 팀원 대상 글은 설명형 한국어 이름 + 직접 링크, 번호는 보조. AGENTS v0.3 §6, 실험 · 결정 이름표 추가. 기존 ID · 파일명은 유지 (양대천, Claude Code 초안) |
| v0.5.1 | 2026-12-10 | 이재혁 09:51 답 반영: D-D3 경계 조건 · D-I8(심사 의견 `citation_idx` 선택 필드) 확정. 남은 미확정은 D-C2 (양대천, Claude Code 초안) |
| v0.5 | 2026-12-10 | 12/9 동의 요청 체크 · 12/10 오전 답 반영: D-D2 · D-F1 · D-I1 · D-I3 · D-I5 확정, D-I6 BE 동의, D-D3 · D-C2 · D-I8(신규 제안)은 미확정. INTERFACE §2~§6 상태 표기 갱신(INTERFACE v0.3), 「확정」과 구현 · 검증 상태 구분 (양대천, Claude Code 초안) |

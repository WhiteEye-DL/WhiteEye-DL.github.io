# DATA_SPEC — 공통 데이터 명세 (v0.2 · 검토안)

> 데이터 명세서(12/14 제출, 이재혁 주 담당)의 기준 자료. 공통 코드: AI 저장소 `feat/common-data-eval` 브랜치.

## 1. 원천 데이터

| 항목 | 값 |
|---|---|
| 출처 | IBM AMLworld (Kaggle `ealtman2019/ibm-transactions-for-anti-money-laundering-aml`), 합성 데이터 |
| 라이선스 | CDLA-Sharing-1.0 (재배포 시 같은 라이선스 유지). 팀 내부 공유 · 결과 보고 용도 |
| 사용 범위 | **HI-Small만** 기본 사용. LI-Small은 독립 평가 후보(조건부), AI Hub 등 다른 데이터는 쓰지 않음 |

원본 파일 (수정 금지, 이름 그대로):

| 파일 | 바이트 | SHA-256 |
|---|---|---|
| `HI-Small_Trans.csv` | 475,664,283 | `b19d39f515523373f991b689c07e11e7b0b95c17a2c27a87d91584ae16c5b040` |
| `HI-Small_Patterns.txt` | 323,844 | `2c546b5ce6009e73851f0139af053cf845f08bf92f3bc82fe1eb937dec2ef39b` |
| `HI-Small_accounts.csv` | 34,053,187 | `786808526e33cfc441212dd6fccda7edfc24172149bed59c6ef59b186836b014` |

- **원본은 Kaggle 한 곳을 기준으로 한다.** 각자 Kaggle에서 받고 위 해시로 확인한다(`sha256sum`, PowerShell `Get-FileHash`). Drive에 원본을 다시 올리지 않는다.

## 2. 데이터 버전

`data_version = <dataset>-<원본 해시 8자리>-<설정 해시 8자리>` → 현재 **`HI-Small-892825fe-bdbf752d`**.
원본 또는 `configs/data.yaml`의 분할 · 특성 설정이 바뀌면 버전이 바뀌고, **버전이 다른 결과끼리는 비교하지 않는다.**

## 3. ID · 시각 규칙

| 항목 | 규칙 |
|---|---|
| `tx_id` | 원본 `HI-Small_Trans.csv`의 데이터 행 순번(헤더 제외, 0부터). AI · BE · FE · RAG 공통 키. 문자열로 주고받을 때도 같은 숫자 |
| 계좌 ID | `<은행 ID 정수>:<계좌번호>` (계좌번호만으로는 8개가 겹침). BE `sender` · `receiver`도 이 값을 쓴다 [확정 D-I1] |
| 거래 시각 `timestamp` | 원본 Timestamp(분 단위, 시간대 없음, 합성 시뮬레이션 시각) |
| `t` | 2022-09-01 00:00부터 분. `day` = 9/1을 0으로 하는 날짜 번호 |
| 금액 | `amount_paid`(보낸 통화) · `amount_received`(받은 통화) 원본 그대로. 통화 비교 · 합산은 **USD 환산값**(Train 기간 환율, `meta.json`의 `fx_rates_train`)으로 |

## 4. 분할

| 구간 | 날짜 | 거래 | 양성 | 용도 |
|---|---|---|---|---|
| 이력 전용 | 9/1 | 1,114,921 | — | 특성(이력) 계산에만. **학습 행으로 쓰지 않음** |
| 학습 | 9/2~5 | 1,651,911 | — | 학습 |
| 내부 검증 | 9/6 | 482,089 | — | 조기 종료 · 하이퍼파라미터 선택 |
| Val | 9/7~8 | 965,524 | 1,036 | **모델 비교 · 선정 기준** |
| Test | 9/9~10 | 862,792 | 956 | 기존 실험(EXP-1~7)에 쓰여 **탐색적**. 선정 · 튜닝에 쓰지 않음. 최종 1회 평가 여부는 [보류 D-B3] |
| 꼬리 | 9/11~ | 1,108 | 655 | 제외(하루 1만 건 미만) |

(Train 9/1~6 합계 3,248,921건 · 양성 2,530건.) 이 분할이 프로필 `common_v1`이다 [확정 D-B1].

## 5. 공유 데이터 (전처리)

### 5-1. 공유 패키지 `WhiteEye_data_HI-Small-892825fe-bdbf752d/` (789MB)

PM 로컬 `C:\WhiteEye-DL\_workspace\share\WhiteEye_data_HI-Small-892825fe-bdbf752d\` (원본 폴더의 하드링크라 디스크 추가 사용 없음, 약 790MB). Drive 업로드는 PM이 1벌만 올린다(D-B2, §8). `data_manifest.json`의 로컬 경로는 `<DATA_ROOT>`로 바꿔 두었다.

| 파일 | 크기 | 행 × 열 | 라벨 | 용도 · 필요한 사람 |
|---|---|---|---|---|
| `processed/HI-Small/base.parquet` | 148MB | 5,078,345 × 22 | 있음 | 거래 = 간선. tx_id · 시각 · 계좌 노드 번호 · 금액(USD 포함) · 범주 코드 · 라벨 · split · 패턴. **모두**(GNN 필수) |
| `processed/HI-Small/nodes.parquet` | 6MB | 515,088 × 6 | 없음 | 노드 번호 ↔ `은행:계좌`, 은행 국가, 법인 유형. GNN · BE |
| `processed/HI-Small/meta.json` | <1MB | — | — | 분할 경계, 일별 건수, Train 환율, 범주 사전. 모두 |
| `processed/HI-Small/env_A/labels.parquet` | 60MB | 5,078,345 × 9 | 있음 | 정형 모델 학습 라벨 |
| `env_A/f_tx` · `f_static` | 50 · 16MB | × 12 · 3 | 없음 | basic 특성 13열 |
| `env_A/f_src` · `f_dst` | 181 · 175MB | × 23 · 23 | 없음 | 이력(hist) 40열 + 고유 상대 수 4열 |
| `env_A/f_pair` · `f_snap` | 23 · 62MB | × 4 · 17 | 없음 | 관계 19열(거래쌍 3 + 전날까지 그래프 16) |
| `derived/HI-Small/eval_val.parquet` | 11MB | 965,524 × 16 | 있음 | **공통 평가기 입력**(라벨 · 그룹 · 지급방식). 모델 비교하는 모두 |
| `derived/HI-Small/eval_train.parquet` | 40MB | 3,248,921 × 16 | 있음 | Train 쪽 분석(선택) |
| `derived/HI-Small/{groups, tx_groups, group_summary, raw_validation, data_manifest}` | <1MB | | 있음 | 패턴 그룹 · 원본 검증 · 버전 매니페스트 |
| `service_sample_val0907/` | 18MB | | **없음** | BE · FE 연동 예시(9/7 하루). **형식이 API v2.1 이전이라 재생성 예정**(INTERFACE_SPEC §1) |
| `SHA256SUMS.txt` · `README.md` | | | | 받은 뒤 `sha256sum -c SHA256SUMS.txt` |

역할별 필요한 파일 (전부 받을 필요 없음):

| 사람 · 용도 | 필요한 파일 | 대략 크기 |
|---|---|---|
| 정형 모델(공통 코드 `run_baseline.py`) | `processed/` 전체 + `derived/` | 약 770MB |
| GNN(D07 · D08) | `base` · `nodes` · `meta` · `derived/eval_val` (+ 원하면 `env_A/f_*`를 노드 · 간선 특성으로) | 약 165MB |
| 외부 예측 채점만 | `derived/eval_val` · `data_manifest.json` | 약 11MB |
| BE · FE | `service_sample_*` (라벨 없음) | 약 18MB |
| RAG | 없음(CaseFacts는 BE가 만듦) | — |

### 5-2. 다른 위치의 데이터 (12/9 확인)

| 위치 | 내용 | 판단 |
|---|---|---|
| Drive `[1조] > 데이터 및 기타자료 > HI-Small_Trans.xlsx` | 전종문 업로드(12/8), 64.5MB | 원본 CSV를 Excel로 옮긴 것으로 보임. 시트 하나는 최대 1,048,576행이라 508만 행 전체가 들었는지(시트 수) **미확인**. 공통 기준 데이터로 쓰지 않고, 삭제하지 않음. 전종문에게 용도 확인 |
| 이재혁 `experiment_20261208` | 코드만(원본 CSV를 직접 읽음) | 데이터 중복 없음 |
| Drive 다른 곳 · 공유 문서함 | `HI-Small` · `parquet` 검색 결과 위 xlsx 외 없음 | — |

**공유 방식 [확정 D-B2 · PM 결정]**: 원본은 Kaggle + 해시. 전처리는 위 패키지 **1벌만** `[1조] > 데이터 및 기타자료/`에 올리고 Colab은 바로가기로 읽는다. 모델별 파생 데이터는 공유하지 않고 **공통 코드 + 데이터 버전**으로 각자 재현한다. 버전이 바뀌면 새 폴더(버전 이름)로 올리고 이전 폴더는 지우지 않는다.

## 6. 특성 묶음 (모두 거래 시각보다 **엄격히 이전** 거래로 계산, 같은 분 제외)

| 묶음 | 열 | 구성 |
|---|---|---|
| `basic` | 13 | `f_tx` 11(금액 log USD · 정수 금액 · 통화 불일치 · 같은 은행 · 자기 이체 · 시 · 요일 · 지급방식 · 통화 코드 2) + `f_static` 2(송 · 수신 법인 유형) |
| `hist` | 53 | basic + `f_src` · `f_dst`의 이력 40(누적 · 60분 · 24시간 · 7일 건수 · 금액, 마지막 거래 후 경과, 계좌 나이, 신규 여부, 평소 대비 금액) |
| `relhist` | 76 | hist + 관계 23(`*_uniq` 4, `pair_cnt` · `pair_dt_last` · `pair_rev_cnt`, 전날까지 그래프 `snap_*` 16: 차수 · 가중 · 연결 요소 · 상호성 · 이웃 차수 · PageRank) |

생성 시점: `processed`는 12/7 생성(원본 → interim → processed), `hist` 묶음은 열 선택만이라 새 파일이 없다(12/9 코드).

## 7. 누수 방지 규칙 [확정 — 공통 코드 구현 · 누수 점검 4종 통과]

1. 특성은 거래 시각보다 엄격히 이전(같은 분 제외) 거래만. 그래프 스냅샷은 **전날까지**.
2. 환율 · 범주 사전 · 정규화 통계는 학습일 9/2~5(D-B1 학습 구간)에서만 구한다. **12/10 정정**(전종문 요청, 예전 문구 "Train(9/1~6)"): 9/1은 이력 전용, 9/6은 내부 검증일이라 적합에서 뺀다. 공통 코드 수정은 AI `fix/preprocess-fit-range`(리뷰 중). **지금 공유 `processed` 패키지와 그 위의 결과는 9/1~6 적합 그대로**이고, 데이터 재생성 · 재검증은 AI 작업 재개 뒤에 한다.
3. 정답 라벨 · 패턴 · 그룹 ID는 **평가와 손실 가중에만**. 입력 특성 · 서비스 파일 · API에 넣지 않는다(BE `FORBIDDEN_COLUMNS`).
4. 과거 양성 라벨을 입력으로 쓰는 실험은 라벨 지연 가정에 합의한 뒤 별도 실험으로만(I05 일부) [보류 D-C3].
5. Val · Test를 학습 · 조기 종료 · 정규화 적합에 쓰지 않는다.

### 그래프 모델의 간선 · 이웃 조건

- 노드 = 계좌(`nodes.parquet`), 간선 = 거래(방향 송→수, 시각 `t`, 금액 · 통화 · 지급방식).
- 대상 거래를 점수화할 때 쓰는 이웃 · 메시지는 **`t < t_대상`인 간선만**(같은 분 제외) 또는 전날까지 스냅샷.
- 9/1 간선은 이웃으로 쓸 수 있으나 학습 대상(라벨 손실)은 9/2~5 거래.
- 이웃 간선의 라벨을 입력으로 쓰지 않는다. Val 이후 간선을 Train 그래프에 넣지 않는다.

## 8. 받기 · 확인 · 경로

```bash
sha256sum -c SHA256SUMS.txt                 # 공유 폴더 안에서 (Colab · Git Bash · Linux)
```

| 환경 | 경로 지정 |
|---|---|
| 로컬 | AI 저장소 `configs/paths.local.yaml`(커밋 금지)의 `source` · `work` · `outputs` |
| Colab | Drive 공유 폴더를 `내 드라이브`에 바로가기 → `WHITEEYE_SOURCE_ROOT` · `WHITEEYE_WORK_ROOT`를 그 폴더로 |

### 8-1. 업로드 (PM)

1. 웹 Drive에서 `공유 문서함 > [1조] > 데이터 및 기타자료`를 연다.
2. 로컬 폴더 `WhiteEye_data_HI-Small-892825fe-bdbf752d` **전체**를 끌어다 놓는다(폴더 이름 = 데이터 버전, 바꾸지 않음). 기존 `HI-Small_Trans.xlsx`는 그대로 둔다.
3. 업로드가 끝나면 Colab에서 바로가기를 만들고 아래 확인을 돌린다. 25개 파일이 모두 `OK`이면 #05에 폴더 링크를 공유한다.

```python
from google.colab import drive; drive.mount('/content/drive')
D = "/content/drive/MyDrive/WhiteEye_data_HI-Small-892825fe-bdbf752d"   # 바로가기 위치
!cd "$D" && sha256sum -c SHA256SUMS.txt | grep -v ': OK$' || echo "모두 OK"
```

Colab 로딩은 합성 데이터 스모크만 확인됨(T4, 12/8). 실데이터 Colab 로딩은 Drive 업로드 후 확인한다.

# WhiteEye-DL.github.io

[WhiteEye 프로젝트 안내](https://whiteeye-dl.github.io/) 페이지와 팀 **공통 개발 명세**([`spec/`](spec/README.md), spec v0.6.3)를 두는 저장소예요. 프로젝트는 2026-12-18 최종 발표로 끝났어요 — 최종 결과는 [조직 첫 화면](https://github.com/WhiteEye-DL)에 정리했어요.

| 폴더 | 내용 |
| --- | --- |
| `index.html` | 프로젝트 안내 한 장 (역할 필터 `?role=data#roles`) |
| [`spec/`](spec/README.md) | 목표 · 결정 · 데이터 · 실험 · 연동 명세와 JSON 스키마 · 예시(`python spec/check_examples.py`로 검사) |
| `demo/` | 초기 데모(예시 거래로 화면 둘러보기) |

| 필터 | 역할 |
| --- | --- |
| `data` | 데이터 · 금융 분석 |
| `base` | PM · 공통 평가 |
| `gnn` | 그래프 딥러닝 |
| `service` | 풀스택 · 운영 |
| `fe` | 프론트엔드 · 검토 UX |

최종 서비스 화면은 [whiteeye-six.vercel.app](https://whiteeye-six.vercel.app/)이에요. 시연용 BE가 꺼져 있으면 화면 안 시연 데이터로 동작하고 「시연 데이터」라고 표시해요.

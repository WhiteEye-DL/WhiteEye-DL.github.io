# AGENTS.md

공통 작업 지침은 [spec/AGENTS.md](spec/AGENTS.md)를 따른다. 이 저장소(안내 페이지 + 공통 명세)만의 규칙:

- `spec/` 문서를 고치면 `spec/README.md` 버전 표와 `spec/DECISIONS.md` 변경 이력을 함께 고친다.
- `spec/schemas/` · `spec/examples/`를 고치면 `python spec/check_examples.py`를 돌린다.
- `index.html` · `demo/`는 공개 안내 페이지다. 확정되지 않은 내용을 확정처럼 쓰지 않는다.

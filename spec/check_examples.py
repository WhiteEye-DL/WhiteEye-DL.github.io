"""spec/examples 가 spec/schemas 를 만족하는지, 금지 사항을 막는지 확인 (python check_examples.py)."""
import copy, json, pathlib, sys
from jsonschema import Draft202012Validator
from referencing import Registry, Resource

H = pathlib.Path(__file__).parent
S = {p.name: json.loads(p.read_text("utf-8")) for p in (H / "schemas").glob("*.json")}
reg = Registry().with_resources([(s["$id"], Resource.from_contents(s)) for s in S.values()])
V = lambda n: Draft202012Validator(S[n], registry=reg)
ok = lambda n, d: not list(V(n).iter_errors(d))
cf = json.loads((H / "examples/case_facts.example.json").read_text("utf-8"))
op = json.loads((H / "examples/review_opinion.example.json").read_text("utf-8"))
rr = json.loads((H / "examples/research_results.example.json").read_text("utf-8"))
m0, c0 = rr["metrics"][0], rr["case_comparison"][0]
checks = {
    "CaseFacts 예시 통과": ok("case_facts.schema.json", cf),
    "CaseFacts 관측 은행(view_bank) 허용": ok("case_facts.schema.json", {**cf, "view_bank": "070"}) and ok("case_facts.schema.json", {**cf, "view_bank": None}),
    "view_bank 정수 금지": not ok("case_facts.schema.json", {**cf, "view_bank": 70}),
    "심사 의견 예시 통과": ok("review_opinion.schema.json", op),
    "CaseFacts 에 정답 라벨 금지": not ok("case_facts.schema.json", {**cf, "is_laundering": 1}),
    "AI 권고에 담당자 결정 값(exclude) 금지": not ok("review_opinion.schema.json", {**op, "ai_recommendation": "exclude"}),
    "AI 권고에 담당자 결정 값(priority_report) 금지": not ok("review_opinion.schema.json", {**op, "ai_recommendation": "priority_report"}),
    "생성 출처 mode 필수": not ok("review_opinion.schema.json", {**op, "generator": {k: v for k, v in op["generator"].items() if k != "mode"}}),
    "템플릿은 모델 · 법령 버전 null 허용": ok("review_opinion.schema.json", {**op, "generator": {**op["generator"], "mode": "template", "model": None, "kb_version": None}}),
    "모델을 쓴 생성은 모델 null 금지": not any(ok("review_opinion.schema.json", {**op, "generator": {**op["generator"], "mode": m, "model": None}}) for m in ("subagent", "api")),
    "모델을 쓴 생성은 법령 버전 null 금지": not any(ok("review_opinion.schema.json", {**op, "generator": {**op["generator"], "mode": m, "kb_version": None}}) for m in ("subagent", "api")),
    "생성 출처 mode 값 제한": not ok("review_opinion.schema.json", {**op, "generator": {**op["generator"], "mode": "sonnet"}}),
    "국내 법령 옛 표기(특금법) 금지": not ok("review_opinion.schema.json", {**op, "citations": [{"doc_id": "특금법", "purpose": "법적 근거"}]}),
    "잘못된 값 주소 금지": not ok("review_opinion.schema.json", {**op, "facts": [{"text": "x", "refs": ["amount"]}]}),
    "case_id 는 자리 채움 없음": not ok("case_facts.schema.json", {**cf, "case_id": "C-20220907-000100"}),
    "계좌 ID 는 은행:계좌": not ok("transaction.schema.json", {**cf["target"], "sender": "8000A1"}),
    "연구 결과 manifest 예시 통과": ok("research_manifest.schema.json", rr["manifest"]),
    "연구 결과 metrics 예시 통과": all(ok("research_metrics.schema.json", r) for r in rr["metrics"]),
    "연구 결과 case_comparison 예시 통과": all(ok("research_case_comparison.schema.json", r) for r in rr["case_comparison"]),
    "은행 ID 는 원본 문자열(정수 금지)": not ok("research_metrics.schema.json", {**m0, "bank_id": 70}),
    "시나리오 값 제한(C 대신 C-ref)": not ok("research_metrics.schema.json", {**m0, "scenario": "C"}),
    "메인 실험 조건(pooled) 허용": ok("research_metrics.schema.json", {**m0, "scenario": "pooled"}) and ok("research_manifest.schema.json", {**rr["manifest"], "scenario": "pooled"}),
    "평가 구간 날짜(9/9 · 9/18) 허용": ok("research_metrics.schema.json", {**m0, "day": "2022-09-09"}) and ok("research_case_comparison.schema.json", {**c0, "day": "2022-09-18"}),
    "구간 밖 날짜(9/19 · 9/6) 금지": not ok("research_metrics.schema.json", {**m0, "day": "2022-09-19"}) and not ok("research_case_comparison.schema.json", {**c0, "day": "2022-09-06"}),
    "사례 비교 날짜에 all 금지": not ok("research_case_comparison.schema.json", {**c0, "day": "all"}),
    "status 값 제한": not ok("research_manifest.schema.json", {**rr["manifest"], "status": "done"}),
    "사례 비교에 정답 라벨 금지": not ok("research_case_comparison.schema.json", {**c0, "is_laundering": 1}),
    "사례 비교에 패턴 ID 금지": not ok("research_case_comparison.schema.json", {**c0, "pattern_id": 3}),
}
for k, v in checks.items():
    print(("OK  " if v else "FAIL"), k)
sys.exit(0 if all(checks.values()) else 1)

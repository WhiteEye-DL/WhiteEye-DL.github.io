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
checks = {
    "CaseFacts 예시 통과": ok("case_facts.schema.json", cf),
    "심사 의견 예시 통과": ok("review_opinion.schema.json", op),
    "CaseFacts 에 정답 라벨 금지": not ok("case_facts.schema.json", {**cf, "is_laundering": 1}),
    "AI 권고에 담당자 결정 값(exclude) 금지": not ok("review_opinion.schema.json", {**op, "ai_recommendation": "exclude"}),
    "AI 권고에 담당자 결정 값(priority_report) 금지": not ok("review_opinion.schema.json", {**op, "ai_recommendation": "priority_report"}),
    "생성 출처 mode 필수": not ok("review_opinion.schema.json", {**op, "generator": {k: v for k, v in op["generator"].items() if k != "mode"}}),
    "생성 출처 mode 값 제한": not ok("review_opinion.schema.json", {**op, "generator": {**op["generator"], "mode": "sonnet"}}),
    "국내 법령 옛 표기(특금법) 금지": not ok("review_opinion.schema.json", {**op, "citations": [{"doc_id": "특금법", "purpose": "법적 근거"}]}),
    "잘못된 값 주소 금지": not ok("review_opinion.schema.json", {**op, "facts": [{"text": "x", "refs": ["amount"]}]}),
    "case_id 는 자리 채움 없음": not ok("case_facts.schema.json", {**cf, "case_id": "C-20220907-000100"}),
    "계좌 ID 는 은행:계좌": not ok("transaction.schema.json", {**cf["target"], "sender": "8000A1"}),
}
for k, v in checks.items():
    print(("OK  " if v else "FAIL"), k)
sys.exit(0 if all(checks.values()) else 1)

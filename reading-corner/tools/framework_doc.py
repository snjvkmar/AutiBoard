#!/usr/bin/env python3
"""Write FRAMEWORK.md, a readable copy of reading-site/data/framework.json for review.

    python3 reading-corner/tools/framework_doc.py

framework.json is the source of truth. Re-run this after editing it.
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
fw = json.loads((ROOT / "reading-site" / "data" / "framework.json").read_text(encoding="utf-8"))
LV = ["beginner", "learner", "expert"]
scale = {s["id"]: s for s in fw["scale"]}
src = {s["id"]: s for s in fw["sources"]}
child = lambda t: t.replace("{child}", "your child")

out = [f"# AutiBoard skills framework (v{fw['version']})", "",
       "Generated from `reading-site/data/framework.json` by `tools/framework_doc.py`. Edit the JSON, not this file.", "",
       fw["about"]["en"], ""]
if fw.get("draft", {}).get("no"):
    out += [f"> {fw['draft']['no']}", ""]
n_s = sum(len(d["skills"]) for d in fw["dimensions"])
n_q = sum(len(s["questions"]) for d in fw["dimensions"] for s in d["skills"])
out += [f"{len(fw['dimensions'])} dimensions, {n_s} skills, {n_q} questions. A check-in is suggested every {fw['checkinWeeks']} weeks.", "",
        "## Answer scale", "", "| Answer | Norsk | Means | Score |", "| --- | --- | --- | --- |"]
out += [f"| {s['label']['en']} | {s['label']['no']} | {s['help']['en']} | {'not scored' if s['value'] is None else s['value']} |" for s in fw["scale"]]
out += ["", "A dimension's point on the spider chart is the average score of its answered questions, each put on the 0 to 3 line (skill items scored 0 to 4 count as score / 4 x 3). \"Not sure\" answers are left out.", "",
        "## Dimensions", ""]
out += [f"- [{d['title']['en']}](#{d['id']}) ({d['title']['no']})" for d in fw["dimensions"]]
for d in fw["dimensions"]:
    out += ["", f"<a id=\"{d['id']}\"></a>", f"## {d['title']['en']}", "", d["description"]["en"], ""]
    for sk in d["skills"]:
        out += [f"### {sk['title']['en']} · `{sk['id']}`", "", sk["description"]["en"], ""]
        for q in sk["questions"]:
            if q.get("scale"):
                out += [f"**{q.get('code', '')} {q['title']['en']}**", "", q.get("about", {}).get("en", ""), "",
                        f"- Goal: {q['text']['en']}", f"- What to check: {q['check']['en']}", ""]
                out += [f"- *{lv['value']} {lv['label']['en']}:* {lv['help']['en']}" for lv in q["scale"]]
                out += ["", f"id <code>{q['id']}</code> · source: {q['source']}", ""]
                continue
            out += [f"**{child(q['text']['en'])}**", ""]
            out += [f"- *{scale[lv]['label']['en']}:* {child(q['examples'][lv]['en'])}" for lv in LV]
            out += ["", f"<details><summary>Norsk (draft) · source: {q['source']} · id <code>{q['id']}</code></summary>", "",
                    q["text"]["no"].replace("{child}", "barnet"), ""]
            out += [f"- *{scale[lv]['label']['no']}:* {q['examples'][lv]['no'].replace('{child}', 'barnet')}" for lv in LV]
            out += ["", "</details>", ""]
out += ["## Sources", ""]
out += [f"- `{s['id']}`: {s['title']}" + (f" <{s['url']}>" if s.get("url") else "") for s in fw["sources"]]
(ROOT / "FRAMEWORK.md").write_text("\n".join(out) + "\n", encoding="utf-8")
print("wrote", ROOT / "FRAMEWORK.md")

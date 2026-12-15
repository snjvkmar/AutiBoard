#!/usr/bin/env python3
"""Check the content files in reading-site/data/ before they reach the tablet.

    pip install jsonschema        # once (the GitHub Action does this)
    python3 reading-corner/tools/check_data.py

Errors (exit code 1):
  - a file is not valid JSON, or does not match its entry in schema/data.schema.json
  - two items in the same list share an id
  - a picture path does not exist and there is no emoji to show instead
  - an activity's "skills" names a skill that is not in framework.json
  - framework.json: ids don't nest (dimension > skill > question), a source is unknown,
    or a text lacks English or Norwegian
Warnings: a picture is missing but an emoji / pic is shown until it is added.
"""
import json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "reading-site"
DATA = SITE / "data"
SCHEMA = json.loads((ROOT / "schema" / "data.schema.json").read_text())
IMG_KEYS = {"img", "coverImg", "cover"}
FALLBACK_KEYS = {"emoji", "pic", "icon", "e"}

errors, warnings = [], []

def schema_name(path):
    rel = path.relative_to(DATA).as_posix()
    if rel == "family/profile.json":
        return "profile"
    if rel.startswith("family/"):
        return "pack"
    name = path.stem
    if name.startswith("story-"):
        return "story"
    return name if name in SCHEMA["$defs"] else "list"

def validate(path, data):
    try:
        import jsonschema
    except ImportError:
        warnings.append("jsonschema is not installed: schema check skipped (pip install jsonschema)")
        return
    name = schema_name(path)
    schema = dict(SCHEMA, **{"$ref": "#/$defs/" + name})
    v = jsonschema.Draft202012Validator(schema)
    for e in sorted(v.iter_errors(data), key=lambda e: list(e.absolute_path)):
        where = "/".join(str(p) for p in e.absolute_path) or "(top)"
        errors.append(f"{path.relative_to(SITE)}: {where}: {e.message[:200]}")

def walk(path, v, where, base=""):
    if isinstance(v, list):
        ids = [x.get("id") for x in v if isinstance(x, dict) and "id" in x]
        dup = sorted({i for i in ids if ids.count(i) > 1})
        if dup:
            errors.append(f"{path.relative_to(SITE)}: {where or '(top)'}: duplicate ids {dup}")
        for k, x in enumerate(v):
            walk(path, x, f"{where}/{k}", base)
    elif isinstance(v, dict):
        base = v.get("dir", base)
        for k, x in v.items():
            if k in IMG_KEYS and isinstance(x, str) and not x.startswith("data:") and ("/" in x or "." in x[-5:]):
                f = SITE / (x if x.startswith("images/") else base + x)
                if not f.is_file():
                    msg = f"{path.relative_to(SITE)}: {where}/{k}: missing picture {f.relative_to(SITE)}"
                    (warnings if FALLBACK_KEYS & v.keys() else errors).append(msg)
            walk(path, x, f"{where}/{k}", base)

def check_framework(path, fw):
    """Rules the schema can't express: ids nest, sources exist, both languages agree."""
    where = path.relative_to(SITE)
    if not isinstance(fw, dict) or not isinstance(fw.get("dimensions"), list):
        return
    want = [("beginner", 1), ("learner", 2), ("expert", 3), ("not-sure", None)]
    if [(x.get("id"), x.get("value")) for x in fw.get("scale", [])] != want:
        errors.append(f"{where}: scale must be {want} in that order")
    sources = {x.get("id") for x in fw.get("sources", [])}
    seen = set()
    def text(t, at):
        if isinstance(t, dict):
            if not t.get("en") or not t.get("no"):
                errors.append(f"{where}: {at}: needs both en and no text")
            elif ("{child}" in t["en"]) != ("{child}" in t["no"]):
                errors.append(f"{where}: {at}: {{child}} is in one language but not the other")
    for d in fw["dimensions"]:
        for k in ("title", "short", "description"):
            text(d.get(k), f"{d.get('id')}/{k}")
        for sk in d.get("skills", []):
            if not str(sk.get("id", "")).startswith(f"{d.get('id')}."):
                errors.append(f"{where}: skill {sk.get('id')} must start with its dimension id {d.get('id')}.")
            for k in ("title", "description"):
                text(sk.get(k), f"{sk.get('id')}/{k}")
            for q in sk.get("questions", []):
                qid = q.get("id")
                if not str(qid).startswith(f"{sk.get('id')}."):
                    errors.append(f"{where}: question {qid} must start with its skill id {sk.get('id')}.")
                if qid in seen:
                    errors.append(f"{where}: duplicate question id {qid}")
                seen.add(qid)
                if q.get("source") not in sources:
                    errors.append(f"{where}: question {qid}: unknown source {q.get('source')!r}")
                for k in ("text", "title", "about", "check"):
                    if k in q: text(q.get(k), f"{qid}/{k}")
                for i, lv in enumerate(q.get("scale") or []):
                    if lv.get("value") != i:
                        errors.append(f"{where}: question {qid}: scale values must count up from 0")
                    text(lv.get("label"), f"{qid}/scale/{i}/label"); text(lv.get("help"), f"{qid}/scale/{i}/help")
                for lv, ex in (q.get("examples") or {}).items():
                    text(ex, f"{qid}/examples/{lv}")

files = sorted(DATA.rglob("*.json"))
for path in files:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:
        errors.append(f"{path.relative_to(SITE)}: not valid JSON: {e}")
        continue
    validate(path, data)
    walk(path, data, "")
    if path.name == "framework.json":
        check_framework(path, data)

# every "skills" list in any file must name skills that exist in framework.json
fw_path = DATA / "framework.json"
if fw_path.is_file():
    try:
        known = {sk["id"] for d in json.loads(fw_path.read_text(encoding="utf-8"))["dimensions"] for sk in d["skills"]}
    except Exception:
        known = None
    def skill_refs(path, v, where):
        if isinstance(v, dict):
            for k, x in v.items():
                if k == "skills" and isinstance(x, list) and path.name != "framework.json":
                    for sid in x:
                        if known is not None and sid not in known:
                            errors.append(f"{path.relative_to(SITE)}: {where}/skills: unknown skill id {sid!r} (see framework.json)")
                else:
                    skill_refs(path, x, f"{where}/{k}")
        elif isinstance(v, list):
            for i, x in enumerate(v):
                skill_refs(path, x, f"{where}/{i}")
    for path in files:
        try:
            skill_refs(path, json.loads(path.read_text(encoding="utf-8")), "")
        except Exception:
            pass

for w in sorted(set(warnings)):
    print("warning:", w)
for e in errors:
    print("ERROR:", e)
print(f"{len(files)} files checked, {len(errors)} errors, {len(set(warnings))} warnings")
sys.exit(1 if errors else 0)

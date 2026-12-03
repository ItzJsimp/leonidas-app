#!/usr/bin/env python3
"""Rank the skills a receiving agent can load for a task. Self-contained, reads frontmatter only.

Usage:
  rank-skills.py --root <project folder> --task "<task text>" [--mode manual|autonomous|subagent] [--json]
  rank-skills.py --root <project folder> --list   (every skill, one line each)
  rank-skills.py --selftest

The root is the folder where the receiving agent starts. The script scans
<root>/.agents/skills and <root>/.claude/skills, then finds skills that the root AGENTS.md,
CLAUDE.md and .agents/rules/*.md name. It proposes candidates. The prompt writer scores Fit
and decides. Method: IDF-weighted stem overlap with a 50 percent floor, as in common
description-matching routers.
"""
import json
import math
import os
import re
import sys
import tempfile

MIN_SCORE = 2.5
KEEP_RATIO = 0.5  # drop a match that trails the best one by half
MAX_SHOW = 12
STOP = set(
    "a an and are as at be but by can do for from has have how i if in into is it its me my of on "
    "or our so that the their them then there this to up use used using want we what when where "
    "which who will with you your skill skills any all new make add get let just need should would "
    "could about also not no yes please".split()
)
SYNONYMS = {
    "screen": "ui interface", "menu": "ui interface", "page": "ui interface", "dashboard": "ui interface",
    "layout": "ui interface", "button": "ui interface", "design": "ui interface visual",
    "bug": "broken failing diagnose", "crash": "broken failing", "slow": "performance", "memory": "performance",
    "readme": "documentation docs", "guide": "documentation docs", "refactor": "code clarity",
    "plan": "scope spec", "test": "tdd", "research": "investigate sources", "release": "ship notes",
}
INTERACTIVE = re.compile(r"\b(grill|interview|socratic|ask(?:s|ing)? the user|walks? the user)\b", re.I)


def parse_front(text):
    """Return the frontmatter keys as a flat dict. Folded scalars (> and |) are joined."""
    m = re.match(r"﻿?---\s*\n(.*?)\n---", text, re.S)
    if not m:
        return {}
    fm, lines, i = {}, m.group(1).split("\n"), 0
    while i < len(lines):
        k = re.match(r"^([A-Za-z0-9_-]+):\s*(.*)$", lines[i])
        i += 1
        if not k:
            continue
        key, val = k.group(1), k.group(2).strip()
        if val in (">", "|", ">-", "|-"):
            buf = []
            while i < len(lines) and (lines[i].startswith(" ") or not lines[i].strip()):
                buf.append(lines[i].strip())
                i += 1
            fm[key] = " ".join(b for b in buf if b)
        else:
            fm[key] = val.strip("\"'")
    return fm


def load_skills(root):
    """Skills under .agents/skills then .claude/skills. The first folder wins a name clash."""
    seen, out = set(), []
    for sub in (".agents/skills", ".claude/skills"):
        base = os.path.join(root, *sub.split("/"))
        if not os.path.isdir(base):
            continue
        for folder in sorted(os.listdir(base)):
            path = os.path.join(base, folder, "SKILL.md")
            if folder in seen or not os.path.isfile(path):
                continue
            try:
                with open(path, encoding="utf-8") as fh:
                    fm = parse_front(fh.read(8000))
            except OSError:
                continue
            desc = fm.get("description", "")
            if not desc:
                continue
            seen.add(folder)
            out.append({
                "name": fm.get("name") or folder,
                "folder": folder,
                "desc": desc,
                "path": f"{sub}/{folder}/SKILL.md",
                "manual": fm.get("disable-model-invocation", "").lower() == "true",
                "interactive": bool(INTERACTIVE.search(desc)),
            })
    return out


def rule_files(root):
    """Root instruction files, plus one @import level that stays inside the root."""
    files = [os.path.join(root, n) for n in ("AGENTS.md", "CLAUDE.md")]
    rules = os.path.join(root, ".agents", "rules")
    if os.path.isdir(rules):
        files += [os.path.join(rules, n) for n in sorted(os.listdir(rules)) if n.endswith(".md")]
    extra = []
    for f in files:
        if not os.path.isfile(f):
            continue
        with open(f, encoding="utf-8", errors="replace") as fh:
            for line in fh:
                m = re.match(r"^@(\S+)", line)
                if m:
                    target = os.path.abspath(os.path.join(os.path.dirname(f), m.group(1)))
                    if target.startswith(os.path.abspath(root) + os.sep) and os.path.isfile(target):
                        extra.append(target)
    return [f for f in dict.fromkeys(files + extra) if os.path.isfile(f)]


def mandated(root, skills):
    """Map skill name to the first 'file:line' in a root rule file that names it."""
    found = {}
    pats = {}
    for s in skills:
        n = re.escape(s["folder"])
        parts = [rf"\.agents/skills/{n}(?:/|\b)", rf"(?<![\w/-])/{n}(?![\w-])"]
        if "-" in s["folder"]:
            parts.append(rf"`{n}`")
        pats[s["folder"]] = re.compile("|".join(parts))
    for f in rule_files(root):
        rel = os.path.relpath(f, root).replace("\\", "/")
        with open(f, encoding="utf-8", errors="replace") as fh:
            for no, line in enumerate(fh, 1):
                for name, pat in pats.items():
                    if name not in found and pat.search(line):
                        found[name] = f"{rel}:{no}"
    return found


SHORT = {"ui", "ux", "db", "ci", "pr", "qa", "ai"}  # two-letter terms that carry meaning


def words(text):
    return [w for w in re.findall(r"[a-z][a-z0-9]+", text.lower()) if (len(w) > 2 or w in SHORT) and w not in STOP]


def stem(w):
    for suffix in ("ing", "ers", "er", "es", "ed", "s"):
        if w.endswith(suffix) and len(w) - len(suffix) >= (3 if suffix == "s" else 4):
            return w[: -len(suffix)]
    return w


def rank(task, skills):
    """Return (scored, best): scored is a list of (score, skill) at or above the floor."""
    docs = [{stem(w) for w in words(s["folder"].replace("-", " ") + " " + s["desc"])} for s in skills]
    names = [{stem(w) for w in words(s["folder"].replace("-", " "))} for s in skills]
    df = {}
    for d in docs:
        for w in d:
            df[w] = df.get(w, 0) + 1
    n = max(len(skills), 1)
    extra = " ".join(SYNONYMS[w] for w in {stem(x) for x in words(task)} if w in SYNONYMS)
    q = {stem(w) for w in words(task + " " + extra)}
    scored = []
    for s, d, nm in zip(skills, docs, names):
        score = sum(math.log(1 + n / df[w]) * (2 if w in nm else 1) for w in q & d)
        scored.append((score, s))
    scored.sort(key=lambda x: (-x[0], x[1]["name"]))
    best = scored[0][0] if scored else 0.0
    floor = max(MIN_SCORE, best * KEEP_RATIO)
    return [(sc, s) for sc, s in scored if sc >= floor], best


def build(root, task, mode):
    skills = load_skills(root)
    by = mandated(root, skills)
    scored, best = rank(task, skills)
    rows, seen = [], set()
    for sc, s in scored[:MAX_SHOW]:
        rows.append((sc, s))
        seen.add(s["folder"])
    for s in skills:  # mandated skills always show, even below the floor
        if s["folder"] in by and s["folder"] not in seen:
            rows.append((0.0, s))
    cands = []
    for i, (sc, s) in enumerate(rows, 1):
        cands.append({
            "rank": i, "score": round(sc, 1), "name": s["name"], "path": s["path"],
            "manual": s["manual"], "interactive": s["interactive"],
            "exclude": bool(mode == "autonomous" and s["interactive"]),
            "mandated_by": by.get(s["folder"]),
        })
    return {"root": root, "scanned": len(skills), "mode": mode, "best_score": round(best, 1),
            "no_fit": not cands, "candidates": cands}


def show(res):
    print(f"root: {res['root']}  scanned: {res['scanned']} skills  mode: {res['mode'] or 'unset'}")
    if res["no_fit"]:
        print(f"no fit: {res['scanned']} scanned, best score {res['best_score']} (floor {MIN_SCORE})")
        return
    for c in res["candidates"]:
        flags = [f for f in ("manual", "interactive", "EXCLUDE") if c[{"manual": "manual", "interactive": "interactive", "EXCLUDE": "exclude"}[f]]]
        mand = f"  mandated-by {c['mandated_by']}" if c["mandated_by"] else ""
        print(f"{c['rank']:>2}  {c['score']:>5}  {c['name']}  {c['path']}  [{','.join(flags)}]{mand}")


def selftest():
    with tempfile.TemporaryDirectory() as root:
        def skill(name, desc, extra=""):
            d = os.path.join(root, ".agents", "skills", name)
            os.makedirs(d)
            with open(os.path.join(d, "SKILL.md"), "w", encoding="utf-8") as fh:
                fh.write(f'---\nname: {name}\ndescription: "{desc}"\n{extra}---\n\nbody\n')

        skill("diagnosing-bugs", "Diagnosis loop for hard bugs: reproduce, isolate, fix, prove. Use when something is broken or failing.")
        skill("performance-gate", "Pre-ship gate that audits memory and speed. Use before any commit on code.")
        skill("grill-me", "Interview the user about a plan until it is settled.", "disable-model-invocation: true\n")
        skill("copywriting", "Write marketing copy and headlines for landing pages.")
        with open(os.path.join(root, "AGENTS.md"), "w", encoding="utf-8") as fh:
            fh.write("# Rules\n\n1. Every code change passes [`performance-gate`](./.agents/skills/performance-gate/SKILL.md).\n")
        res = build(root, "fix the crash when the app is slow to start, a failing bug", "autonomous")
        names = [c["name"] for c in res["candidates"]]
        assert names[0] == "diagnosing-bugs", names
        assert "copywriting" not in names, names
        gate = next(c for c in res["candidates"] if c["name"] == "performance-gate")
        assert gate["mandated_by"] == "AGENTS.md:3", gate
        res = build(root, "plan the roadmap, interview me", "autonomous")
        grill = [c for c in res["candidates"] if c["name"] == "grill-me"]
        assert not grill or (grill[0]["interactive"] and grill[0]["exclude"] and grill[0]["manual"]), res
        res = build(root, "zzz qqq", "manual")
        assert [c["name"] for c in res["candidates"]] == ["performance-gate"], res  # only the mandated one
        assert parse_front("---\nname: x\ndescription: >\n  one\n  two\n---\n")["description"] == "one two"
        assert words("fix the UI of a db") == ["fix", "ui", "db"], words("fix the UI of a db")
    empty = tempfile.mkdtemp()
    assert build(empty, "anything", None)["no_fit"] is True
    print("selftest ok")


def main(argv):
    if "--selftest" in argv:
        selftest()
        return 0
    arg = {}
    it = iter(argv)
    for a in it:
        if a in ("--root", "--task", "--mode"):
            arg[a] = next(it, "")
    if "--root" not in arg or ("--task" not in arg and "--list" not in argv):
        print(__doc__)
        return 2
    root = os.path.abspath(arg["--root"])
    if not os.path.isdir(root):
        print(f"root not found: {root}")
        return 2
    if "--list" in argv:  # every skill, one line each: scan it when the ranked list looks noisy
        for s in load_skills(root):
            flags = ("M" if s["manual"] else "-") + ("I" if s["interactive"] else "-")
            print(f"{s['name']} [{flags}] {s['desc'][:90]}")
        return 0
    res = build(root, arg["--task"], arg.get("--mode"))
    if "--json" in argv:
        print(json.dumps(res, indent=2))
    else:
        show(res)
    return 0


if __name__ == "__main__":
    if sys.platform == "win32":
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    sys.exit(main(sys.argv[1:]))

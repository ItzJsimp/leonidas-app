#!/usr/bin/env python3
"""Lint a composed prompt against the machine-checkable rubric checks.

Usage:
  lint-prompt.py <file|-> [--root DIR] [--mode manual|autonomous|subagent] [--score] [--json]
  lint-prompt.py --selftest

--root is the folder where the receiving agent starts. It lets the linter confirm skill paths.
Exit 1 on any definite finding. A "hint" needs a human look and never changes the exit code.
--score prints one row per rubric check: PASS, FAIL, HINT-PASS, HINT-FAIL or JUDGE (a person decides).
"""
import importlib.util
import json
import os
import re
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL_DIR = os.path.dirname(HERE)

# Rubric points per check. references/rubric.md holds the same table. The selftest compares them.
POINTS = {
    "G1": 4, "G2": 3, "G3": 3, "D1": 5, "D2": 5, "D3": 5, "D4": 5, "S1": 4, "S2": 5, "S3": 3, "S4": 3,
    "X1": 5, "X2": 4, "X3": 3, "X4": 3, "M1": 4, "M2": 3, "M3": 3, "P1": 3, "P2": 3, "P3": 2, "P4": 2,
    "R1": 4, "R2": 4, "R3": 4, "R4": 3, "L1": 2, "L2": 3,
}
CAPS = {"manual": 350, "autonomous": 650, "subagent": 450, None: 650}

NO_OPS = ("be thorough", "think carefully", "write clean code", "think step by step", "take a deep breath",
          "you are a helpful assistant", "do your best", "be careful")
VAGUE_DONE = ("ensure quality", "ensure it works", "ensure code works", "make sure it works", "looks good",
              "ensure everything works", "make sure everything works")
HISTORY = ("as discussed", "see above", "as above", "as mentioned", "earlier in this chat",
           "earlier in this conversation", "previous conversation", "as we agreed", "as we discussed",
           "the thread above", "like before", "from our chat", "you already know", "as before")
GOAL = re.compile(r"<task>|^#+\s*(objective|goal)|goal statement|^step 1\b", re.I | re.M)
VERIFY = re.compile(r"<verification>|^#+\s*(verification|definition of done)|done when", re.I | re.M)
RUNNERS = ("npm pnpm yarn vp pytest python python3 pwsh powershell node bun cargo go make git gh dotnet mvn "
           "gradle ruby bundle rspec jest vitest tsc eslint ruff rtk bash sh curl docker kubectl npx uv pip "
           "deno just task rg grep ls cat test wc diff").split()
STATE = re.compile(r"\b(exits?\b|exit code|returns?|prints?|reports?|fails?|passes|appears?|shows?|equals?|"
                   r"is empty|exists?|contains?|matches?)\b", re.I)
FENCE = re.compile(r"^```.*?^```", re.S | re.M)
PLACEHOLDER = re.compile(r"\[[A-Z][A-Z0-9 _/,'-]{2,}\]|\{\{[^}]+\}\}|<[a-zA-Z][^<>\n]* [^<>\n]*>|<<[^>\n]*>>|"
                         r"\b(?:TODO|TBD|XXX|FIXME)\b")
EMPHASIS = re.compile(r"\b(MUST|NEVER|ALWAYS|CRITICAL|IMPORTANT)\b")
SKILL_REF = re.compile(r"\.agents/skills/([A-Za-z0-9][A-Za-z0-9._-]*)/SKILL\.md")
SLASH = re.compile(r"\A\s*/([a-z0-9][a-z0-9-]*)\b")
ABS_PATH = re.compile(r"(?:\b[A-Za-z]:[\\/]|(?<![\w.])/(?:home|Users|usr|opt|mnt|srv|var|workspace|app)/)")
PATHLIKE = re.compile(r"^(?:\./)?[\w.-]+(?:/[\w.-]+)+\.\w{1,5}$")
PROHIBIT = re.compile(r"\b(don't|do not|never|avoid|must not|cannot|can't)\b", re.I)
SCOPE = re.compile(r"\b(write only|edit only|only (?:edit|write|touch|change)|scope|"
                   r"do not (?:push|delete|spend|commit)|never (?:push|delete))\b", re.I)
BLOCKED = re.compile(r"\b(if .{0,40}(?:missing|unavailable|fails?|blocked|absent|not found)|stop after|"
                     r"retry|retries|fallback|infeasible)\b", re.I)


def _ranker():
    spec = importlib.util.spec_from_file_location("rank_skills", os.path.join(HERE, "rank-skills.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def prose(text):
    """Text without fenced blocks and links. Inline code collapses to one token."""
    t = FENCE.sub("", text)
    t = re.sub(r"`[^`\n]*`", "x", t)
    return re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", t)


def sentences(text):
    for line in prose(text).splitlines():
        s = line.strip()
        if not s or s[0] in "|#<" or set(s) <= set("-=* "):
            continue
        s = re.sub(r"^([-*]|\d+[.)])\s+", "", s).replace("**", "")
        for part in re.split(r"(?<=[.!?])\s+", s):
            if part.strip():
                yield part.strip()


def infer_mode(text, mode):
    if mode:
        return mode
    if SLASH.match(text):
        return "manual"
    return "autonomous" if "required skill" in text.lower() else None


def skill_checks(text, root, mode):
    """S2 and S3. Returns a list of (id, kind, message)."""
    out = []
    names = list(dict.fromkeys(SKILL_REF.findall(text)))
    slash = SLASH.match(text)
    if slash and slash.group(1) not in names:
        names.append(slash.group(1))
    if len(names) > 5:
        out.append(("S3", "fail", f"{len(names)} skills named, the cap is 5"))
    if not names:
        out.append(("S2", "hint", "no skill named: the diagnosis must hold the no-fit line"))
        return out
    if not root:
        out.append(("S2", "hint", "skills named but no --root, so existence is unconfirmed"))
        return out
    rk = _ranker()
    for name in names:
        found = None
        for sub in (".agents/skills", ".claude/skills"):
            p = os.path.join(root, *sub.split("/"), name, "SKILL.md")
            if os.path.isfile(p):
                found = p
                break
        if not found:
            out.append(("S2", "fail", f"skill not found under the root: {name}"))
            continue
        with open(found, encoding="utf-8") as fh:
            fm = rk.parse_front(fh.read(8000))
        if (fm.get("name") or name) != name:
            out.append(("S2", "fail", f"skill name differs from its folder: {name}"))
        if mode == "autonomous" and rk.INTERACTIVE.search(fm.get("description", "")):
            out.append(("S2", "fail", f"interactive skill in an autonomous prompt: {name}"))
    if slash and mode == "autonomous":
        out.append(("S2", "fail", "slash command in an autonomous prompt: use a Required Skill line"))
    return out


def analyze(text, root=None, mode=None):
    """Return a list of (check id, 'fail' or 'hint', message)."""
    mode = infer_mode(text, mode)
    low = text.lower()
    out = [("P1", "fail", f"no-op: {p}") for p in NO_OPS if p in low]
    out += [("D1", "fail", f"vague done criterion: {p}") for p in VAGUE_DONE if p in low]
    if chr(0x2014) in text:
        out.append(("L1", "fail", "em dash (U+2014)"))
    if not GOAL.search(text):
        out.append(("G1", "fail", "no goal section"))
    v = VERIFY.search(text)
    if not v:
        out.append(("D1", "fail", "no verification section"))
    else:
        tail = text[v.end():]
        spans = re.findall(r"`([^`\n]+)`", tail)
        has_cmd = any(s.split()[0] in RUNNERS or s.startswith(("./", "scripts/")) for s in spans if s.split())
        if not (has_cmd or STATE.search(tail)):
            out.append(("D1", "fail", "verification names no command or observable state"))
    bad = [h for h in HISTORY if h in low]
    if bad or PLACEHOLDER.search(text):
        what = bad[0] if bad else PLACEHOLDER.search(text).group(0)
        out.append(("X1", "fail", f"history phrase or unreplaced placeholder: {what}"))
    longest = max((len(f.split("\n")) for f in FENCE.findall(text)), default=0)
    tree = sum(1 for ln in text.splitlines() if re.search(r"[├└│]", ln))
    if longest > 42 or tree > 10:
        out.append(("X2", "fail", "pasted block over 40 lines or a pasted file tree"))
    flat = prose(text)
    if len(EMPHASIS.findall(flat)) > 2:
        out.append(("P4", "fail", "more than 2 emphasis words (MUST, NEVER, ALWAYS, CRITICAL, IMPORTANT)"))
    if ";" in flat:
        out.append(("L1", "fail", "semicolon in prose"))
    long = [s for s in sentences(text) if len(s.split()) > 25]
    if long:
        out.append(("L1", "fail", f"sentence over 25 words: {' '.join(long[0].split()[:6])}..."))
    cap = CAPS[mode]
    if len(text.split()) > cap:
        out.append(("L2", "fail", f"{len(text.split())} words, the cap for {mode or 'unknown mode'} is {cap}"))
    out += skill_checks(text, root, mode)
    if not ABS_PATH.search(text):
        out.append(("G2", "hint", "no absolute launch folder found"))
    if root:
        miss = [s for s in re.findall(r"`([^`\n]+)`", text)
                if PATHLIKE.match(s) and not os.path.exists(os.path.join(root, s))]
        if miss:
            out.append(("D2", "hint", f"path not found under the root (fine if the agent creates it): {miss[0]}"))
    if len(PROHIBIT.findall(flat)) > 3:
        out.append(("P2", "hint", "over 3 prohibitions: pair each with its positive target"))
    if not SCOPE.search(text):
        out.append(("R1", "hint", "no write scope found"))
    if not BLOCKED.search(text):
        out.append(("R3", "hint", "no blocked branch, retry limit or fallback found"))
    return out


def lint(text, root=None, mode=None):
    return [f"{i}: {m}" for i, k, m in analyze(text, root, mode) if k == "fail"]


def score_rows(text, root=None, mode=None):
    res = analyze(text, root, mode)
    rows = []
    for cid in POINTS:
        mine = [(k, m) for i, k, m in res if i == cid]
        fails = [m for k, m in mine if k == "fail"]
        hints = [m for k, m in mine if k == "hint"]
        if fails:
            rows.append((cid, "FAIL", fails[0]))
        elif hints:
            rows.append((cid, "HINT-FAIL", hints[0]))
        elif cid in ("G1", "D1", "X1", "X2", "P1", "P4", "L1", "L2", "S2", "S3"):
            rows.append((cid, "PASS", ""))
        elif cid in ("G2", "D2", "P2", "R1", "R3"):
            rows.append((cid, "HINT-PASS", ""))
        else:
            rows.append((cid, "JUDGE", ""))
    return rows


def load_fixture(root):
    """Build the fixture project from evals/fixture-skills.json in a temp folder."""
    with open(os.path.join(SKILL_DIR, "evals", "fixture-skills.json"), encoding="utf-8") as fh:
        data = json.load(fh)
    for s in data["skills"]:
        d = os.path.join(root, ".agents", "skills", s["name"])
        os.makedirs(d)
        extra = "disable-model-invocation: true\n" if s.get("manual") else ""
        with open(os.path.join(d, "SKILL.md"), "w", encoding="utf-8") as fh:
            fh.write(f'---\nname: {s["name"]}\ndescription: "{s["description"]}"\n{extra}---\n\nbody\n')
    with open(os.path.join(root, "AGENTS.md"), "w", encoding="utf-8") as fh:
        fh.write(data["agents_md"])


def selftest():
    good = ("<task>Add retry to the `fetchSync` call in /workspace/app. Write only `src/sync/`.</task>\n"
            "<verification>`npm test` exits 0. If the network is down, stop after 2 retries.</verification>")
    assert lint(good) == [], lint(good)
    bad = "Be thorough " + chr(0x2014) + " ensure quality."
    assert len(lint(bad)) == 5, lint(bad)  # no-op, vague, em dash, no goal, no verification
    ids = lambda t, **kw: {i for i, k, m in analyze(t, **kw) if k == "fail"}
    ok = "<task>Fix /workspace/app.</task>\n<verification>`npm test` exits 0</verification>"
    assert "X1" in ids(ok + "\nUse the schema as discussed."), "history phrase"
    assert "X1" in ids(ok + "\nEdit [TARGET FILE]."), "placeholder"
    assert "X1" in ids(ok + "\nEdit <path to file>."), "angle placeholder"
    assert "P4" in ids(ok + "\nMUST do. NEVER skip. ALWAYS check."), "emphasis"
    assert "L1" in ids(ok + "\nDo this; then that."), "semicolon"
    assert "L1" in ids(ok + "\n" + " ".join(["word"] * 30) + "."), "long sentence"
    assert "L2" in ids(ok + "\n" + " ".join(["word"] * 700), mode="autonomous"), "word cap"
    assert "L2" not in ids(ok + "\n" + " ".join(["word"] * 400), mode="autonomous"), "cap is per mode"
    assert "L2" in ids(ok + "\n" + " ".join(["word"] * 400), mode="manual"), "manual cap"
    assert "X2" in ids(ok + "\n```\n" + "\n".join(["line"] * 50) + "\n```"), "pasted block"
    assert "D1" in ids("<task>x</task>\n<verification>`Run it`</verification>"), "fake command"
    rows = dict((c, s) for c, s, _ in score_rows(good))
    assert rows["D4"] == "JUDGE" and rows["P1"] == "PASS", rows
    assert sum(POINTS.values()) == 100, sum(POINTS.values())
    rubric = open(os.path.join(SKILL_DIR, "references", "rubric.md"), encoding="utf-8").read()
    table = {m.group(1): int(m.group(2)) for m in re.finditer(r"^\|\s*([A-Z]\d)\s*\|\s*(\d+)\s*\|", rubric, re.M)}
    assert table == POINTS, f"rubric.md table differs from POINTS: {set(table.items()) ^ set(POINTS.items())}"
    with tempfile.TemporaryDirectory() as root:
        load_fixture(root)
        sk = lambda n: f"- **Required Skill:** Load and follow .agents/skills/{n}/SKILL.md before executing.\n"
        base = ok + "\n"
        assert ids(base + sk("diagnosing-bugs"), root=root, mode="autonomous") == set(), "resolves"
        assert "S2" in ids(base + sk("ghost"), root=root, mode="autonomous"), "missing skill"
        assert "S2" in ids(base + sk("grill-me"), root=root, mode="autonomous"), "interactive skill"
        assert "S2" in ids("/diagnosing-bugs\n" + base, root=root, mode="autonomous"), "slash in autonomous"
        assert "S2" not in ids("/diagnosing-bugs\n" + base, root=root), "slash in manual"
        six = "".join(sk(n) for n in ("diagnosing-bugs", "performance-gate", "grill-me", "deep-research", "reui-design", "release-notes"))
        assert "S3" in ids(base + six, root=root), "cap of 5"
        with open(os.path.join(SKILL_DIR, "evals", "expected.json"), encoding="utf-8") as fh:
            expected = json.load(fh)["prompts"]
        for name, exp in expected.items():
            with open(os.path.join(SKILL_DIR, "evals", "prompts", name), encoding="utf-8") as fh:
                got = ids(fh.read(), root=root, mode=exp.get("mode"))
            assert got == set(exp["machine_fail"]), f"{name}: expected {exp['machine_fail']}, got {sorted(got)}"
    print("selftest ok")


if __name__ == "__main__":
    argv = sys.argv[1:]
    if "--selftest" in argv:
        selftest()
        sys.exit(0)
    opts, args, it = {}, [], iter(argv)
    for a in it:
        if a in ("--root", "--mode"):
            opts[a] = next(it, "")
        elif a.startswith("--"):
            opts[a] = True
        else:
            args.append(a)
    src = args[0] if args else "-"
    raw = sys.stdin.buffer.read() if src == "-" else open(src, "rb").read()
    text = raw.decode("utf-8")
    root = os.path.abspath(opts["--root"]) if opts.get("--root") else None
    mode = opts.get("--mode") or None
    found = lint(text, root, mode)
    if "--score" in opts:
        rows = score_rows(text, root, mode)
        lost = sum(POINTS[c] for c, s, _ in rows if s == "FAIL")
        if "--json" in opts:
            print(json.dumps({"rows": [{"id": c, "status": s, "detail": d, "points": POINTS[c]} for c, s, d in rows],
                              "machine_points_lost": lost}, indent=2))
        else:
            for c, s, d in rows:
                print(f"{c}\t{POINTS[c]}\t{s}\t{d}")
            print(f"machine points lost: {lost}")
    else:
        hints = [f"hint: {i}: {m}" for i, k, m in analyze(text, root, mode) if k == "hint"]
        print("\n".join(found + hints) or "ok")
    sys.exit(1 if found else 0)

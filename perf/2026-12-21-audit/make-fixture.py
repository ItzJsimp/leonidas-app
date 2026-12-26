"""Build a small bench home from a live database, which is opened read-only. Never commit the output.

  python make-fixture.py <live statev2.sqlite> <new home dir> <fixture dir>

Copies the whole chat list, but the content of 2 chats only: about 27 MB instead of 10 GB. It leaves out
schedules, queued effects, provider sessions and logins, so a bench server cannot start real work.
"""
import json, pathlib, sqlite3, sys

live, home, fixture = (pathlib.Path(p).resolve() for p in sys.argv[1:4])
out = home / "userdata" / "statev2.sqlite"
if out.exists():
    sys.exit(f"{out} exists. Pick a new home dir.")
out.parent.mkdir(parents=True, exist_ok=True)
fixture.mkdir(parents=True, exist_ok=True)

P = "orchestration_v2_projection_"
LIST = {"effect_sql_migrations", "projection_projects", "projection_threads", "orchestration_v2_legacy_imports", P + "metadata", P + "threads"}
# An allowlist: a new table stays empty until someone decides that it is safe to copy.
PER_CHAT = {P + t for t in ("runs", "run_attempts", "nodes", "provider_threads", "provider_turns", "runtime_requests", "messages", "plans", "turn_items", "checkpoint_scopes", "checkpoints", "context_handoffs", "subagents")} | {"orchestration_v2_turn_item_positions"}

db = sqlite3.connect(out.as_uri(), uri=True, isolation_level=None)
db.execute("pragma journal_mode=wal")
db.execute("attach ? as live", (live.as_uri() + "?mode=ro",))

meta = fixture / "fixture.json"
if not meta.exists():
    counts = db.execute(
        f"select i.thread_id, count(*) n from live.{P}turn_items i join live.{P}threads t using (thread_id)"
        " where t.deleted_at is null and t.archived_at is null group by 1 order by n desc"
    ).fetchall()
    mid = min(counts, key=lambda row: abs(row[1] - 55))
    meta.write_text(json.dumps({"threadIds": {"p40": mid[0], "largest": counts[0][0]}}))
ids = list(json.loads(meta.read_text())["threadIds"].values())

objects = db.execute("select type, name, tbl_name, sql from live.sqlite_master where sql is not null").fetchall()
virtual = [name for _, name, _, sql in objects if sql.upper().startswith("CREATE VIRTUAL")]
shadow = lambda name: name.startswith("sqlite_") or any(name.startswith(v + "_") for v in virtual)
for kind, name, _, sql in objects:
    if kind == "table" and not shadow(name):
        db.execute(sql)
db.execute("begin")
for name in LIST:
    db.execute(f'insert into main."{name}" select * from live."{name}"')
for name in PER_CHAT:
    db.execute(f'insert into main."{name}" select * from live."{name}" where thread_id in ({",".join("?" * len(ids))})', ids)
# The projections must not look ahead of an empty event log.
db.execute("insert into main.sqlite_sequence select * from live.sqlite_sequence")
db.execute("commit")
for kind, _, table, sql in objects:
    if kind in ("index", "trigger") and not shadow(table):
        db.execute(sql)
rows = db.execute(f"select count(*) from main.{P}turn_items").fetchone()[0]
assert rows > 0, "no chat content copied"
print(f"{out}: {rows} chat items, {out.stat().st_size / 1e6:.0f} MB")

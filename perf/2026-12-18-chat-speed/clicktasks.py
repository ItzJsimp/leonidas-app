"""Per click: the main-thread task that handles pointerdown/click, its duration and style/layout/JS split.
clicktasks.py <trace.json>"""
import json, sys, collections
d = json.load(open(sys.argv[1], encoding='utf-8'))
ev = d['traceEvents'] if isinstance(d, dict) else d
names = {(e['pid'], e['tid']): e['args'].get('name') for e in ev if e.get('name') == 'thread_name'}
main = collections.Counter((e['pid'], e['tid']) for e in ev if e.get('name') == 'RunTask' and names.get((e['pid'], e['tid'])) == 'CrRendererMain').most_common(1)[0][0]
m = sorted([e for e in ev if (e['pid'], e['tid']) == main and e.get('ph') == 'X'], key=lambda e: e['ts'])
tasks = [e for e in m if e['name'] == 'RunTask']
clicks = [e for e in m if e['name'] == 'EventDispatch' and e['args'].get('data', {}).get('type') in ('pointerdown',)]
rows = []
for c in clicks:
    t0 = c['ts']
    # all tasks from pointerdown until the first Paint-producing frame after the click (approx: next 'Commit' event)
    commit = next((e for e in m if e['name'] in ('Commit',) and e['ts'] > t0), None)
    t1 = commit['ts'] if commit else t0 + 1e6
    inwin = [e for e in m if t0 <= e['ts'] < t1]
    tot = (t1 - t0) / 1000
    style = sum(e['dur'] for e in inwin if e['name'] == 'UpdateLayoutTree') / 1000
    layout = sum(e['dur'] for e in inwin if e['name'] == 'Layout') / 1000
    gc = sum(e['dur'] for e in inwin if e['name'] in ('MinorGC', 'MajorGC')) / 1000
    rows.append((tot, style, layout, gc))
print('clicks', len(rows))
print('%8s %8s %8s %6s' % ('toPaint', 'style', 'layout', 'gc'))
for r in rows: print('%8.1f %8.1f %8.1f %6.1f' % r)
import statistics as st
if rows:
    print('median  %8.1f %8.1f %8.1f %6.1f' % tuple(st.median(x[i] for x in rows) for i in range(4)))

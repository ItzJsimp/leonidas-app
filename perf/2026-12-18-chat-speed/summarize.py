"""Median of key metrics per label from client bench jsonl. summarize.py <file.jsonl>"""
import json, sys, statistics as st, collections
rows = collections.defaultdict(list)
for l in open(sys.argv[1]):
    d = json.loads(l); rows[d['label']].append(d)
def m(xs):
    xs = [x for x in xs if x is not None]
    return round(st.median(xs), 1) if xs else None
keys = [
 ('switch p50 (all sizes, median)', lambda d: st.median([v['p50'] for v in d['threadSwitch'].values()])),
 ('switch p95 largest', lambda d: d['threadSwitch']['largest']['p95']),
 ('per-switch long task p50', lambda d: d['perSwitchLongTask']['p50']),
 ('per-switch long task p90', lambda d: d['perSwitchLongTask']['p90']),
 ('settle 2s long-task sum p50', lambda d: d.get('settle', {}).get('longTaskSum', {}).get('p50')),
 ('settle 2s long-task sum p95', lambda d: d.get('settle', {}).get('longTaskSum', {}).get('p95')),
 ('settle 2s worst task p50', lambda d: d.get('settle', {}).get('longTaskMax', {}).get('p50')),
 ('click to paint p50', lambda d: d['sidebarClick']['paint']['p50']),
 ('click to paint p95', lambda d: d['sidebarClick']['paint']['p95']),
 ('click to ready p50', lambda d: d['sidebarClick']['ready']['p50']),
 ('click long task p50', lambda d: d['sidebarClick']['longTask']['p50']),
 ('scroll jump worst long task p95', lambda d: d['scroll']['worstLongTaskPerRun']['p95']),
 ('wheel dropped frames p50', lambda d: d['wheel']['dropped']['p50']),
 ('wheel worst frame p50', lambda d: d['wheel']['worstFrame']['p50']),
 ('app start p50', lambda d: d['appStart']['p50']),
 ('heap growth MB (cycle1->last)', lambda d: d['heap']['last']['heapMb'] - d['heap']['first']['heapMb']),
]
labels = list(rows)
print('%-34s' % 'metric (median of runs)' + ''.join('%14s' % ('%s n=%d' % (l, len(rows[l])))[:14] for l in labels))
for name, f in keys:
    print('%-34s' % name + ''.join('%14s' % m([f(d) for d in rows[l]]) for l in labels))

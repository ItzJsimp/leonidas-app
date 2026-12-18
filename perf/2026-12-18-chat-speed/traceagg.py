"""Summarize a Chrome trace: main-thread time per event type, and forced layouts/style recalcs by JS initiator."""
import json, sys, collections
d = json.load(open(sys.argv[1], encoding='utf-8'))
ev = d['traceEvents'] if isinstance(d, dict) else d
# renderer main thread = thread with most 'Layout' events
by_tid = collections.Counter((e['pid'], e['tid']) for e in ev if e.get('name') == 'Layout')
main = by_tid.most_common(1)[0][0]
m = [e for e in ev if (e['pid'], e['tid']) == main and e.get('ph') == 'X']
dur = collections.Counter(); cnt = collections.Counter()
for e in m:
    dur[e['name']] += e.get('dur', 0) / 1000; cnt[e['name']] += 1
print('main thread, top event types (ms, count):')
for k, v in dur.most_common(18): print('%9.1f %6d  %s' % (v, cnt[k], k))
for name in ('Layout', 'UpdateLayoutTree'):
    xs = [e for e in m if e['name'] == name]
    forced = collections.Counter(); fc = collections.Counter()
    for e in xs:
        st = (e.get('args', {}).get('beginData', {}) or {}).get('stackTrace') or []
        key = ' < '.join('%s:%s' % (f.get('functionName') or '(anon)', f.get('url', '').rsplit('/', 1)[-1][:28]) for f in st[:3]) or '(no JS: frame lifecycle)'
        forced[key] += e.get('dur', 0) / 1000; fc[key] += 1
    print('\n%s: %d events, %.1f ms total, max %.1f ms' % (name, len(xs), sum(e.get('dur',0) for e in xs)/1000, max([e.get('dur',0) for e in xs] or [0])/1000))
    for k, v in forced.most_common(15): print('%9.1f %5d  %s' % (v, fc[k], k))

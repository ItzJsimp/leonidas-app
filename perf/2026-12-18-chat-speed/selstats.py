"""Top CSS selectors by match time from SelectorStats trace events (Chrome 'CSS selector stats')."""
import json, sys, collections
d = json.load(open(sys.argv[1], encoding='utf-8'))
ev = d['traceEvents'] if isinstance(d, dict) else d
t = collections.Counter(); att = collections.Counter(); mat = collections.Counter()
n = 0
for e in ev:
    if e.get('name') != 'SelectorStats': continue
    n += 1
    for s in e['args'].get('selector_stats', {}).get('selector_timings', []):
        k = s['selector']
        t[k] += s['elapsed (us)']; att[k] += s['match_attempts']; mat[k] += s['match_count']
print('events', n, 'total selector ms %.1f' % (sum(t.values()) / 1000))
for k, v in t.most_common(int(sys.argv[2]) if len(sys.argv) > 2 else 40):
    print('%8.1f ms %8d att %6d match  %s' % (v / 1000, att[k], mat[k], k[:150]))

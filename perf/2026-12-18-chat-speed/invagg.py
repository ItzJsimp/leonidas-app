"""Whole-subtree style invalidations from a trace with invalidationTracking: which nodes, which selectors."""
import json, sys, collections
d = json.load(open(sys.argv[1], encoding='utf-8'))
ev = d['traceEvents'] if isinstance(d, dict) else d
sub = [e for e in ev if e.get('name') == 'StyleInvalidatorInvalidationTracking' and e['args']['data'].get('reason') == 'Invalidation set invalidates subtree']
print('subtree invalidations:', len(sub))
nodes = collections.Counter(e['args']['data']['nodeName'][:60] for e in sub)
print(nodes.most_common(10))
sel = collections.Counter()
for e in sub:
    if not any(x.get('allDescendantsMightBeInvalid') for x in e['args']['data'].get('invalidationList', [])): continue
    for s in e['args']['data'].get('selectors', []):
        sel[s['selector'][:230]] += 1
print('\nselectors on allDescendantsMightBeInvalid sets:', len(sel))
for k, v in sel.most_common(int(sys.argv[2]) if len(sys.argv) > 2 else 60): print('%4d  %s' % (v, k))
# what attribute/class/pseudo changes scheduled them
sch = collections.Counter()
for e in ev:
    if e.get('name') != 'ScheduleStyleInvalidationTracking': continue
    dd = e['args']['data']
    sch['%s %s%s%s' % (dd.get('nodeName', '')[:50], dd.get('changedAttribute', ''), dd.get('changedClass', ''), dd.get('changedPseudo', '') or dd.get('changedId', ''))] += 1
print('\nscheduled invalidations (node, changed):')
for k, v in sch.most_common(25): print('%4d  %s' % (v, k))

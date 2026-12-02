# Applies lenses-v8/RULES.md to the probe rows and joins them with SOURCES.md and the recall scoring.
import re, glob, csv, sys, collections as C
out = sys.argv[1]
rows = {}
for f in sorted(glob.glob(out + '/probe-*.md')):
    for line in open(f):
        m = re.match(r'^\|?\s*(M\d+[a-z]?)\s*\|(.*)$', line)
        if not m: continue
        cells = [c.strip() for c in m.group(2).rstrip().rstrip('|').split('|')]
        assert len(cells) == 12, (f, m.group(1), len(cells))
        rows[m.group(1)] = cells
first = lambda s: re.sub(r'[^a-z]', '', s.lower().split()[0]) if s.split() else ''
src = {}
for line in open(out + '/SOURCES.md'):
    m = re.match(r'^\|\s*(M\d+)\s*\|(.*)\|\s*$', line)
    if m:
        c = [x.strip() for x in m.group(2).split('|')]
        src[m.group(1)] = (c[0] != '-', c[1] != '-', c[-1].lower().startswith('yes'))
SEV = {'A': {'default': 'major', 'supported': 'major', 'hostile': 'major', 'latent': 'minor'},
       'B': {'default': 'minor', 'supported': 'minor', 'hostile': 'minor', 'latent': 'nit'},
       'C': dict.fromkeys(['default', 'supported', 'hostile', 'latent'], 'nit'),
       'D': dict.fromkeys(['default', 'supported', 'hostile', 'latent'], 'none')}
res = {}
for mid, c in rows.items():
    verdict = first(c[0]); q = [first(x) for x in c[2:10]]
    reach = 'default' if q[0] == 'yes' else 'supported' if q[1] == 'yes' else 'hostile' if q[2] == 'yes' else 'latent'
    cons = c[6].strip('`* ')[:1].upper()
    cleanup = q[6] == 'yes'
    sev = 'cleanup' if cleanup else SEV.get(cons, {}).get(reach, '?')
    if verdict == 'refuted': group = 'refuted'
    elif cleanup: group = 'cleanup'
    else:
        ok = (verdict == 'proven' or (verdict == 'unproven' and sev == 'major')) and q[5] != 'yes' and \
             (sev in ('major', 'minor') or (sev == 'nit' and q[7] == 'small' and q[3] == 'yes'))
        group = 'report' if ok else 'note'
    base = re.match(r'M\d+', mid).group(0)
    a, b, _ = src[base]
    res[mid] = dict(M=mid, base=base, verdict=verdict, reach=reach, cons=cons, sev=sev, intended=q[5], fix=q[7],
                    group=group, runs='both' if a and b else 'A' if a else 'B', where=c[10], title=c[11])
missing = [m for m in src if m not in {r['base'] for r in res.values()}]
pool = list(csv.DictReader(open(out + '/SCORING-recall.tsv'), delimiter='\t'))
m2pool = {}
for p in pool:
    if p['v8_result'] in ('found', 'partial'):
        for m in re.findall(r'M\d+', p['M_ids']): m2pool[m] = p['pool_id']
w = csv.DictWriter(open(out + '/RULES-applied.tsv', 'w'), list(next(iter(res.values()))) + ['pool_id'], delimiter='\t')
w.writeheader()
for r in sorted(res.values(), key=lambda r: (int(r['base'][1:]), r['M'])): w.writerow({**r, 'pool_id': m2pool.get(r['base'], '')})
P = print
P('rows', len(res), 'base entries', len({r['base'] for r in res.values()}), 'missing', missing)
P('verdict', dict(C.Counter(r['verdict'] for r in res.values())))
P('group', dict(C.Counter(r['group'] for r in res.values())))
P('severity (not refuted)', dict(C.Counter(r['sev'] for r in res.values() if r['verdict'] != 'refuted')))
for k in ('both', 'A', 'B'):
    s = [r for r in res.values() if r['runs'] == k]
    P('runs', k, len(s), dict(C.Counter(r['verdict'] for r in s)), dict(C.Counter(r['group'] for r in s)))
ex = [r for r in res.values() if r['base'] not in m2pool]
P('extras rows', len(ex), dict(C.Counter(r['verdict'] for r in ex)), dict(C.Counter(r['group'] for r in ex)),
  dict(C.Counter(r['sev'] for r in ex if r['group'] == 'report')))
rank = {'major': 3, 'minor': 2, 'nit': 1, 'none': 0, 'cleanup': 0, '?': 0}
conf = C.Counter(); gate = C.Counter(); verd = C.Counter()
for p in pool:
    if p['v8_result'] != 'found': continue
    rs = [r for r in res.values() if r['base'] in re.findall(r'M\d+', p['M_ids'])]
    live = [r for r in rs if r['verdict'] != 'refuted']
    best = max(live, key=lambda r: rank[r['sev']])['sev'] if live else 'refuted'
    conf[(p['pool_severity'], best)] += 1
    g = 'report' if any(r['group'] == 'report' for r in rs) else 'cleanup' if any(r['group'] == 'cleanup' for r in rs) else 'note' if live else 'refuted'
    gate[(p['pool_status'], g)] += 1
    verd['proven' if any(r['verdict'] == 'proven' for r in rs) else 'unproven' if live else 'refuted'] += 1
P('pool found: best verdict', dict(verd))
P('pool severity -> rule severity'); [P('  ', k, v) for k, v in sorted(conf.items())]
P('pool status -> gate'); [P('  ', k, v) for k, v in sorted(gate.items())]

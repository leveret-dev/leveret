# Builds the two issue texts in this directory from the probe and filter tables of the runs.
# Kept as it was run: the paths point at the working directory of the experiment, not at this repository.
import csv,re,glob,pathlib
C=pathlib.Path('/root/.cache/review-classification')
def tables(path):
    """yield dict rows from every markdown table that has an id-like first column"""
    hdr=None
    for line in open(path):
        if not line.startswith('|'): hdr=None; continue
        cells=[c.strip() for c in re.split(r'(?<!\\)\|',line.strip().strip('|'))]
        if hdr is None: hdr=[c.lower() for c in cells]; continue
        if set(cells[0])<=set('-: '): continue
        if len(cells)!=len(hdr): continue
        d=dict(zip(hdr,cells)); d['file:line']=d.get('file:line') or d.get('where') or d.get('location') or ''; yield d
def cut(s,n):
    s=s.replace('\n',' ')
    return s if len(s)<=n else s[:n].rsplit(' ',1)[0]+' …'
# ---------- pfBlockerNG
probe={}
for f in sorted(glob.glob(str(C/'pfb3517-v6/probe-*.md'))):
    for r in tables(f):
        if re.match(r'M\d+',r.get('id','')): probe[r['id']]=r
sc=list(csv.DictReader(open(C/'pfb3517-v6/scoring.tsv'),delimiter='\t'))
real=[r for r in sc if r['judgement']=='real']
seen=set()
for r in sc:
    for m in re.findall(r'M\d+[a-h]?',r.get('merged_entry','') or ''): seen.add(m)
def row(p,ev=420):
    return f"| {p['id']} | {p['impact']} | {cut(p['reach'],160)} | {p['file:line']} | {p['title']} | {cut(p['evidence'],ev)} |"
out=["""These are possible defects that the earlier reviewers of pfBlockerNG/pfBlockerNG#3517 did not report. They come from a replay of that PR with Leveret's v6 review skills (15 focused review lenses, a merge step, then one cheap probe per finding). This issue collects them so we can go over them one by one.

## What was reviewed

- PR pfBlockerNG/pfBlockerNG#3517 at the intermediate head `8ce115ea7e36968faba216c9769fa5c4b268c29b`, Python DNS proxy part only: `src/usr/local/pkg/pfblockerng/dns_proxy/` and `tests/dns_proxy/`.
- **That Python listener was replaced before the PR merged**, and `dns_proxy/` does not exist on `devel`. Every item below therefore needs one question answered first: does the same behaviour exist in the code that shipped? Items about decision order, Unbound interaction, status reporting and test practice are the most likely to carry over.
- "Earlier reviewers" means the multi-model review runs recorded for this head (a pool of 46 judged issues). None of the items below is in that pool. CodeRabbit's four inline comments on the PR are on other files and do not overlap.

## How to read the rows

- Verdict `confirmed` means the probe reproduced the behaviour or the cited lines leave no other reading. It does not mean the item is worth fixing.
- Impact is the probe's rating and tends to run high for inputs that only a manual start can produce.
- Abbreviations: `proxy` = `dns_proxy/pfb_dns_proxy.py`, `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`, `module` = `pfb_unbound.py`, `inc` = `pfblockerng.inc`, `shim` = `dns_proxy/unbound_shim.py`, `observer` = `dns_proxy/pfb_upstream_observer.py`.
- Nothing here has been checked by a human yet.

## Judged real on a second read (24)

A scorer read the cited lines of 87 of the 142 findings outside the pool and judged these 24 to be defects or gaps a maintainer would want to know about.

| Id | Impact | Reach | Location | Finding | Evidence |
|---|---|---|---|---|---|"""]
miss=[]
for r in real:
    p=probe.get(r['merged_entry'])
    if not p: miss.append(r['merged_entry']); continue
    out.append(row(p))
rest=[p for i,p in probe.items() if i not in seen and p['verdict'] in('confirmed','suspicious')]
out.append(f"""
## Not yet judged ({len(rest)})

The remaining probe rows outside the pool with verdict `confirmed` or `suspicious`. Nobody has read these a second time. In the judged sample, about four in ten `confirmed` rows were real and the rest were true but reasonable to leave.

<details><summary>Show the {len(rest)} rows</summary>

| Id | Verdict | Impact | Location | Finding |
|---|---|---|---|---|""")
for p in rest: out.append(f"| {p['id']} | {p['verdict']} | {p['impact']} | {p['file:line']} | {p['title']} |")
out.append("\n</details>\n")
pathlib.Path('pfb-issue.md').write_text('\n'.join(out))
print('pfb',len(real),'missing',miss,'rest',len(rest),len('\n'.join(out)))
# ---------- Andaru
HOLD={('286','F05'),('286','D01'),('263','A2'),('263','A10')}
PR={'286':('6ffd27a1','dynamic DNS'),'267':('24ad6e42','UPnP IGD and NAT-PMP/PCP'),'263':('a46d2631','WireGuard')}
body=["""These are possible defects that the earlier review of three Andaru pull requests did not report. They come from a replay of those PRs with Leveret's review skills (lens set v5, the direct predecessor of v6: 15 focused review lenses followed by a filter that merges the findings and probes them). This issue collects them so we can go over them one by one.

## What was reviewed

| PR | Feature | Head reviewed |
|---|---|---|
| andaru-project/andaru#286 | dynamic DNS | `6ffd27a1` |
| andaru-project/andaru#267 | UPnP IGD and NAT-PMP/PCP | `24ad6e42` |
| andaru-project/andaru#263 | WireGuard | `a46d2631` |

- Each head is an intermediate head of its PR, not the merged one. Later commits on the PR or on `main` may already have fixed an item, so the first check for each row is whether it still holds on `main`.
- "Earlier review" means the review comments the PRs received at the time. None of the rows below matches one of those comments.

## How to read the rows

- Every row was judged a real defect or gap by a scorer who read the cited lines. That is one reader's judgement; nothing here has been checked by a human yet.
- Verdict is the filter's: `confirmed` means reproduced or left with no other reading by the cited lines, `suspicious` means one cheap check did not settle it.
- Impact is the filter's rating, assuming the scenario happens. Reach says who meets it.
- Findings that describe a way to disclose a secret are left out of this public list and are tracked separately.
"""]
tot=0
for n in ('286','267','263'):
    filt={}
    for f in (C/f'andaru-v5/reports/andaru-{n}/FILTER.md', C/f'andaru-v5/filter-andaru-{n}.md'):
        if f.exists():
            for r in tables(f):
                k=list(r.values())[0]
                if re.match(r'[A-Z]\d+',k) and k not in filt: filt[k]=r
    rows=[r for r in csv.DictReader(open(C/f'andaru-v5/scoring-v5-{n}.tsv'),delimiter='\t') if r['key_id'] in('','-') and r['own_judgement']=='real' and (n,r['filter_id']) not in HOLD]
    body.append(f"\n## andaru-project/andaru#{n}: {PR[n][1]} ({len(rows)})\n\n| Id | Verdict | Impact | Reach | Location | Finding | Evidence |\n|---|---|---|---|---|---|---|")
    nf=[]
    for r in rows:
        f=filt.get(r['filter_id'])
        if not f: nf.append(r['filter_id']); loc=ev='';
        else:
            loc=next((v for k,v in f.items() if 'file' in k or 'where' in k or 'location' in k),'')
            ev=[v for k,v in f.items() if k!='file:line'][-1]
        body.append(f"| {n}-{r['filter_id']} | {r['filter_verdict']} | {r['filter_impact']} | {cut(r['reach'],120)} | {loc} | {r['title']} | {cut(ev,330)} |")
    tot+=len(rows); print(n,len(rows),'no filter row',nf, list(next(iter(filt.values())).keys()) if filt else None)
pathlib.Path('andaru-issue.md').write_text('\n'.join(body)+'\n')
print('andaru',tot,len('\n'.join(body)))

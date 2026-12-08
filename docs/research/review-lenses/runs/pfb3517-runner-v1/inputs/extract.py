import json,os,sys
S,O=sys.argv[1],sys.argv[2]
T=S+'/data/trace'
def payload(e):
    if 'payload' in e: return e['payload']
    r=e.get('payload_ref')
    if r: return json.load(open(f"{T}/blobs/sha256/{r['sha256']}"))
def cell(v): return str(v if v is not None else '').replace('|','\\|').replace('\n','<br>')
def table(rows, cols):
    out=['| '+' | '.join(cols)+' |','|'+'---|'*len(cols)]
    for r in rows: out.append('| '+' | '.join(cell(r.get(c) if not isinstance(r.get(c),(list,dict)) else json.dumps(r.get(c),ensure_ascii=False)) for c in cols)+' |')
    return '\n'.join(out)+'\n'
subs={}
for l in open(T+'/runner.ndjson'):
    e=json.loads(l)
    if e.get('event')=='phase_submitted': subs[e['phase']]=payload(e)
for ph,p in subs.items():
    res=p.get('result') if isinstance(p,dict) else p
    if ph.startswith('prewalk-'):
        open(f"{O}/prewalk/{ph[8:]}.md",'w').write(f"# Pre-walk: {ph[8:]}\n\n{res}\n")
    elif ph.startswith('lens-'):
        c=res.get('candidates',[]) if isinstance(res,dict) else []
        cols=sorted({k for x in c for k in x}, key=lambda k:(['id','file','line','title'].index(k) if k in ['id','file','line','title'] else 9,k))
        extra={k:v for k,v in (res.items() if isinstance(res,dict) else []) if k!='candidates'}
        open(f"{O}/lenses/{ph[5:]}.md",'w').write(f"# Lens report: {ph[5:]}\n\n{len(c)} candidates.\n\n"+table(c,cols)+("\n## Other fields\n\n```json\n"+json.dumps(extra,indent=1,ensure_ascii=False)+"\n```\n" if extra else ''))
d=json.load(open(S+'/runner.out'))
disc=d['run_configuration']['discovery']
m=disc['merged']
open(O+'/MERGED.md','w').write(f"# Merged entries\n\n{len(m)} entries from the merge session.\n\n"+table(m,['id','file','line','title','scenario','consequence','reach','confidence','sources']))
pr=disc['probe']
open(O+'/PROBE.md','w').write(f"# Probe verdicts\n\n{len(pr)} verdicts.\n\n"+table(pr,['id','verdict','impact','reach','file','line','title','evidence']))
rep=d['report']
open(O+'/PUBLISHED.md','w').write(f"# Published findings\n\n{len(rep)} findings in the runner result's `report`.\n\n"+table(rep,['id','tier','severity','scope','file','line','title','evidence']))
# stages
R={'in':2.0,'cached':0.10,'out':10.0}
def usd(u): return (u['input']*R['in']+u['cachedInput']*R['cached']+u['output']*R['out'])/1e6
rows=[]
s=disc['selection'];rows.append(('select',s['route'],s['duration_ms'],s['usage'],1))
for L in disc['lenses']:
    p=L['prewalk'];rows.append((f"prewalk-{L['lens']}",p['route'],p['duration_ms'],p['usage'],1))
    rows.append((f"lens-{L['lens']}",L['route'],L['duration_ms'],L['usage'],L['attempts'],L.get('candidates')))
# merge/probe from audit attempts
att={}
starts={}
for l in open(T+'/runner.ndjson'):
    e=json.loads(l)
    if e.get('event')=='attempt_started': starts[(e['phase'],e['attempt'])]=e['monotonic_ms']
    if e.get('event')=='response_metadata':
        ph=e['phase']
        if ph=='merge' or ph.startswith('probe'):
            p=payload(e); a=att.setdefault(ph,{'usage':{'input':0,'cachedInput':0,'output':0,'reasoning':0},'ms':0,'n':0,'model':p.get('model'),'effort':None})
            for k in a['usage']: a['usage'][k]+=p['usage'].get(k) or 0
            a['ms']+=e['monotonic_ms']-starts.get((ph,e['attempt']),e['monotonic_ms']); a['n']+=1
for ph,a in att.items(): rows.append((ph,{'harness':'codex','model':a['model'],'effort':'medium'},a['ms'],a['usage'],a['n']))
tsv=['stage\tharness\tmodel\teffort\tattempts\tduration_s\tinput_uncached\tcached_input\toutput\treasoning\tcandidates\test_usd']
tot={'input':0,'cachedInput':0,'output':0};tusd=0
for r in rows:
    ph,rt,ms,u,n=r[:5];c=r[5] if len(r)>5 else ''
    tsv.append(f"{ph}\t{rt['harness']}\t{rt['model']}\t{rt.get('effort')}\t{n}\t{ms/1000:.0f}\t{u['input']}\t{u['cachedInput']}\t{u['output']}\t{u.get('reasoning') or 0}\t{c}\t{usd(u):.2f}")
    for k in tot: tot[k]+=u[k]
    tusd+=usd(u)
tsv.append(f"TOTAL\t\t\t\t\t\t{tot['input']}\t{tot['cachedInput']}\t{tot['output']}\t\t\t{tusd:.2f}")
open(O+'/STAGES.tsv','w').write('\n'.join(tsv)+'\n')
print('\n'.join(tsv))
print('run usage total',d['run_configuration']['usage']['total'],'usd',round(usd(d['run_configuration']['usage']['total']),2))
print('timings',d['run_configuration']['timings'])

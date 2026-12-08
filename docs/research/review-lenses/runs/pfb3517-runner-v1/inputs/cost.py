import json,os,sys,gzip
root=sys.argv[1]
rates={'in':2.0,'cached':0.10,'out':10.0}  # USD per 1M; Sol rates, also used for Luna as upper bound
rows=[]
for d,_,fs in os.walk(root):
  for f in fs:
    p=os.path.join(d,f)
    if not f.endswith(('.jsonl','.json','.ndjson')): continue
    try: lines=open(p,errors='ignore').read().splitlines()
    except Exception: continue
    for l in lines:
      if 'response_metadata' not in l: continue
      try: e=json.loads(l)
      except Exception: continue
      if e.get('name')!='response_metadata' and e.get('event')!='response_metadata' and 'response_metadata' not in json.dumps(e)[:400]: continue
      rows.append((p,e))
tot=0;seen=set();out=[]
for p,e in rows:
  data=e.get('data') or e.get('payload') or e
  u=data.get('usage') if isinstance(data,dict) else None
  if not u: continue
  k=json.dumps(e,sort_keys=True)
  if k in seen: continue
  seen.add(k)
  inp=u.get('input',0);c=u.get('cachedInput',0);o=u.get('output',0)
  unc=inp  # runner usage.input already excludes cached input
  usd=(unc*rates['in']+c*rates['cached']+o*rates['out'])/1e6
  tot+=usd
  ctx=e.get('context') or {}
  out.append((ctx.get('phase') or data.get('phase') or '?',data.get('model'),data.get('status'),inp,c,o,round(usd,3)))
for r in out: print(*r)
print('TOTAL_USD',round(tot,2),'attempts',len(out))

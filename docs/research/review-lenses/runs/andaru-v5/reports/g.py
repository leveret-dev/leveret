import re,sys
pat=re.compile(sys.argv[1],re.I); excl=sys.argv[2].split(',') if sys.argv[2] else []
for f in sys.argv[3:]:
    if f[:-3] in excl: continue
    for i,l in enumerate(open(f),1):
        for m in pat.finditer(l):
            s=max(0,m.start()-250); print(f"{f}:{i}: …{l[s:m.end()+300].strip()}"); break

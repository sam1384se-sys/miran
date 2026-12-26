# Prints the page number of every link target in the contents, in order.
import json, sys
from pypdf import PdfReader
r = PdfReader(sys.argv[1]); out = []
for p in r.pages[:4]:
    for a in p.get('/Annots') or []:
        a = a.get_object(); d = a.get('/Dest') or (a.get('/A') or {}).get('/D')
        if d is None: continue
        d = r.named_destinations.get(d) if isinstance(d, (str, bytes)) else d
        page = d.page if hasattr(d, 'page') else d[0]; n = next(i for i, q in enumerate(r.pages) if q.indirect_reference == page or q.get_object() == page.get_object()); out.append(((r.pages.index(p) if hasattr(r.pages, 'index') else 0), -float(a['/Rect'][1]), n + 1))
print(json.dumps([x[2] for x in out]))

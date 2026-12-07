import json, sys, os

for f in sys.argv[2:]:
    r = json.load(open(os.path.join(sys.argv[1], f)))
    if "form" not in r or not isinstance(r["form"], dict):
        continue
    form = r["form"]
    d = form.get("definition") or form
    print("=" * 100)
    print(r["file"], "| blocks:", len(r["blocks"] or []), "| problems:", form.get("problems"))
    print("TITLE:", d.get("title"))
    print("DESC:", (d.get("description") or "")[:160])
    for s in d["sections"]:
        print(f"\n## {s['title']}  [src {s.get('sourceRef')}]" + (f" - {s['description'][:80]}" if s.get("description") else ""))
        for fl in s["fields"]:
            v = fl.get("validation") or {}
            v = {k: x for k, x in v.items() if x not in (None, [], "")}
            opts = fl.get("options")
            extra = ""
            if opts:
                extra += " opts=" + "|".join(o.get("label", "") for o in opts)[:120]
            if fl.get("columns"):
                extra += " cols=" + "|".join(f"{c['label']}:{c['type']}" + ("*" if c.get("required") else "") + (f"{{{','.join(o['label'] if isinstance(o,dict) else o for o in c['options'])}}}" if c.get("options") else "") for c in fl["columns"])
                if fl.get("fixedRows"):
                    extra += f" rows={fl['fixedRows']}"
                extra += f" min={fl.get('minRows')} max={fl.get('maxRows')}"
            lab = fl.get("label") or (fl.get("content") or "")[:70]
            print(f"  - {fl['type']:<15} {'*' if fl.get('required') else ' '} {lab[:70]}{extra}  {v if v else ''}  [{fl.get('sourceRef')}]")

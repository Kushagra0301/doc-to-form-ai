"""Uploads each test document to the API in $API (default: local), runs analysis, saves results as JSON."""
import json, os, sys, time, urllib.request, uuid, concurrent.futures as cf

API = os.environ.get("API", "http://localhost:8080")
docs_dir, res_dir = sys.argv[1], sys.argv[2]
only = sys.argv[3:] or None
os.makedirs(res_dir, exist_ok=True)


def req(method, path, body=None, headers=None, timeout=240):
    r = urllib.request.Request(API + path, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read() or b"null")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw.decode(errors="replace")[:300]


def upload(path):
    b = uuid.uuid4().hex
    name = os.path.basename(path)
    ct = "application/pdf" if name.endswith(".pdf") else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    data = open(path, "rb").read()
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\nContent-Type: {ct}\r\n\r\n").encode() + data + f"\r\n--{b}--\r\n".encode()
    return req("POST", "/api/documents", body, {"Content-Type": f"multipart/form-data; boundary={b}"})


def run(name):
    t0 = time.time()
    st, doc = upload(os.path.join(docs_dir, name))
    out = {"file": name, "upload_status": st}
    if st >= 300:
        out["upload_error"] = doc
        return out
    out["doc_id"] = doc["id"]
    st, full = req("GET", f"/api/documents/{doc['id']}")
    out["blocks"] = full.get("blocks") if isinstance(full, dict) else None
    st, form = req("POST", f"/api/documents/{doc['id']}/analyze")
    out["analyze_status"] = st
    out["seconds"] = round(time.time() - t0, 1)
    out["form"] = form
    return out


names = only or sorted(os.listdir(docs_dir))
urllib.request.urlopen(API + "/health", timeout=120).read()  # wake the free instance
with cf.ThreadPoolExecutor(3) as ex:
    for r in ex.map(run, names):
        json.dump(r, open(os.path.join(res_dir, r["file"] + ".json"), "w"), indent=1)
        err = json.dumps(r["upload_error"])[:160] if r.get("upload_error") else ""
        print(r["file"], r.get("upload_status"), r.get("analyze_status"), r.get("seconds"), err)

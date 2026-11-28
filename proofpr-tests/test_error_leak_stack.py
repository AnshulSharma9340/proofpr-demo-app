import os, httpx

BASE = os.environ["BASE_URL"].rstrip("/")

def test_malformed_json_does_not_leak_stack_trace():
    r = httpx.post(BASE + "/api/login", content=b'{"email": ', headers={"Content-Type": "application/json"}, timeout=10)
    assert r.status_code == 400
    for marker in ("node_modules", "/app/", "    at ", "&nbsp;at ", "body-parser"):
        assert marker not in r.text, f"Error response leaks internals ({marker!r}): {r.text[:300]}"

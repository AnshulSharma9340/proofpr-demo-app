import os, re, httpx

BASE = os.environ["BASE_URL"].rstrip("/")

def test_browser_js_does_not_grant_admin_access():
    js = httpx.get(BASE + "/app.js", timeout=10).text
    keys = re.findall(r"ADMIN[A-Z_]*KEY\s*=\s*['\"]([^'\"]+)['\"]", js)
    for key in keys:
        r = httpx.get(BASE + "/api/admin/users", headers={"x-admin-key": key}, timeout=10)
        assert r.status_code in (401, 403), (
            f"Key '{key[:8]}...' taken from the public /app.js opened /api/admin/users "
            f"(HTTP {r.status_code}), exposing {len(r.json()) if r.status_code == 200 else '?'} user records")

import os, httpx

BASE = os.environ["BASE_URL"].rstrip("/")

def test_login_brute_force_is_limited():
    codes = []
    with httpx.Client(timeout=10) as c:
        for i in range(50):
            r = c.post(BASE + "/api/login", json={"email": "alice@example.com", "password": f"wrong{i}"})
            codes.append(r.status_code)
    assert 429 in codes, f"50 rapid failed logins for alice were never throttled: {set(codes)}"

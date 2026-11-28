import os, httpx, time

BASE = os.environ["BASE_URL"].rstrip("/")

def test_profile_with_missing_fields_returns_4xx_and_server_survives():
    r = httpx.post(BASE + "/api/login", json={"email": "bob@example.com", "password": "bob123"}, timeout=10)
    h = {"Authorization": "Bearer " + r.json()["token"]}
    status = None
    try:
        r = httpx.post(BASE + "/api/profile", json={}, headers=h, timeout=10)
        status = r.status_code
    except httpx.HTTPError as e:
        status = f"no response ({type(e).__name__})"
    time.sleep(1)
    try:
        alive = httpx.get(BASE + "/health", timeout=10).status_code == 200
    except httpx.HTTPError:
        alive = False
    assert alive, f"POST /api/profile with {{}} killed the server (profile answer: {status}); /health no longer responds"
    assert isinstance(status, int) and 400 <= status < 500, f"Expected 4xx for missing name/bio, got {status}"

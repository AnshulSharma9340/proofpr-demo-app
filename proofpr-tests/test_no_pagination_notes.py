import os, uuid, httpx

BASE = os.environ["BASE_URL"].rstrip("/")

def test_notes_list_is_paginated():
    email = f"pg_{uuid.uuid4().hex[:8]}@example.com"
    httpx.post(BASE + "/api/signup", json={"email": email, "password": "Passw0rd!x"}, timeout=10)
    tok = httpx.post(BASE + "/api/login", json={"email": email, "password": "Passw0rd!x"}, timeout=10).json()["token"]
    h = {"Authorization": "Bearer " + tok}
    with httpx.Client(timeout=10, headers=h) as c:
        for i in range(300):
            c.post(BASE + "/api/notes", json={"title": f"n{i}", "body": "x"})
        r = c.get(BASE + "/api/notes?limit=20&page=1")
    data = r.json()
    items = data if isinstance(data, list) else (data.get("items") or data.get("notes") or data.get("data") or [])
    assert len(items) <= 100, f"GET /api/notes returned all {len(items)} notes in one response, ignoring limit/page"

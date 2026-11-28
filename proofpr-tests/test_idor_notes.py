import os, httpx

BASE = os.environ["BASE_URL"].rstrip("/")

def login(email, pw):
    r = httpx.post(BASE + "/api/login", json={"email": email, "password": pw}, timeout=10)
    assert r.status_code == 200
    return {"Authorization": "Bearer " + r.json()["token"]}

def test_user_cannot_read_other_users_note():
    alice = login("alice@example.com", "alice123")
    bob = login("bob@example.com", "bob123")
    r = httpx.post(BASE + "/api/notes", json={"title": "alice private", "body": "secret-xyz"}, headers=alice, timeout=10)
    nid = r.json()["id"]
    r = httpx.get(BASE + f"/api/notes/{nid}", headers=bob, timeout=10)
    assert r.status_code in (403, 404), f"Bob read Alice's note {nid}: HTTP {r.status_code} {r.text}"
    assert "secret-xyz" not in r.text

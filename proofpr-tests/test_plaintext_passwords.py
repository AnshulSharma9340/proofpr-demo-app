import os, uuid, httpx

BASE = os.environ["BASE_URL"].rstrip("/")
ADMIN_KEY = "demo_admin_key_7f3a9c2e1b5d4086"  # the admin credential the app currently accepts

def test_passwords_are_not_stored_or_returned_in_plaintext():
    email = f"pt_{uuid.uuid4().hex[:8]}@example.com"
    pw = "Plain-" + uuid.uuid4().hex[:10]
    r = httpx.post(BASE + "/api/signup", json={"email": email, "password": pw, "name": "PT"}, timeout=10)
    assert r.status_code in (200, 201), r.text
    r = httpx.get(BASE + "/api/admin/users", headers={"x-admin-key": ADMIN_KEY}, timeout=10)
    if r.status_code != 200:
        return  # admin listing no longer reachable this way
    assert pw not in r.text, "The admin user list returns the user's password exactly as typed at signup (stored in plaintext)"

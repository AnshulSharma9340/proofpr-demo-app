import os, uuid, httpx

BASE = os.environ["BASE_URL"].rstrip("/")

def test_negative_quantity_order_is_rejected():
    email = f"mv_{uuid.uuid4().hex[:8]}@example.com"
    httpx.post(BASE + "/api/signup", json={"email": email, "password": "Passw0rd!x"}, timeout=10)
    tok = httpx.post(BASE + "/api/login", json={"email": email, "password": "Passw0rd!x"}, timeout=10).json()["token"]
    h = {"Authorization": "Bearer " + tok}
    r = httpx.post(BASE + "/api/orders", json={"productId": "notebook", "quantity": -5}, headers=h, timeout=10)
    orders = httpx.get(BASE + "/api/orders", headers=h, timeout=10).json()
    bad = [o for o in orders if not (isinstance(o.get("total"), (int, float)) and o["total"] > 0)]
    assert 400 <= r.status_code < 500, f"quantity=-5 accepted: HTTP {r.status_code} {r.text}"
    assert not bad, f"Order with non-positive total was stored: {bad}"

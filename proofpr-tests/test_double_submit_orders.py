import os, uuid, httpx, threading

BASE = os.environ["BASE_URL"].rstrip("/")

def test_double_click_buy_creates_one_order():
    email = f"ds_{uuid.uuid4().hex[:8]}@example.com"
    httpx.post(BASE + "/api/signup", json={"email": email, "password": "Passw0rd!x"}, timeout=10)
    tok = httpx.post(BASE + "/api/login", json={"email": email, "password": "Passw0rd!x"}, timeout=10).json()["token"]
    h = {"Authorization": "Bearer " + tok}
    before = len(httpx.get(BASE + "/api/orders", headers=h, timeout=10).json())
    barrier = threading.Barrier(2)
    def buy():
        barrier.wait()
        try:
            httpx.post(BASE + "/api/orders", json={"productId": "notebook", "quantity": 1}, headers=h, timeout=10)
        except httpx.HTTPError:
            pass
    ts = [threading.Thread(target=buy) for _ in range(2)]
    [t.start() for t in ts]; [t.join() for t in ts]
    after = httpx.get(BASE + "/api/orders", headers=h, timeout=10).json()
    assert len(after) - before <= 1, f"One double-click created {len(after) - before} orders (charged twice): {after}"

// QuickNotes frontend

let token = localStorage.getItem('token');

async function api(path, options = {}) {
  return (await apiWithHeaders(path, options)).data;
}

async function apiWithHeaders(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return { data, headers: res.headers };
}

const PAGE_SIZE = 50;

// fetch one page of a list; returns the items and whether more pages remain
async function apiPage(path, page) {
  const { data, headers } = await apiWithHeaders(`${path}?limit=${PAGE_SIZE}&page=${page}`);
  const total = Number(headers.get('X-Total-Count'));
  const more = Number.isFinite(total) && headers.get('X-Total-Count') !== null
    ? page * PAGE_SIZE < total
    : data.length === PAGE_SIZE;
  return { items: data, more };
}

const $ = (id) => document.getElementById(id);

async function showApp() {
  const me = await api('/api/me');
  $('who').textContent = me.name;
  $('profile-name').value = me.name;
  $('profile-bio').value = me.bio;
  $('login-section').classList.add('hidden');
  $('app-section').classList.remove('hidden');
  await Promise.all([loadNotes(), loadProducts(), loadOrders()]);
}

let notesPage = 1;

async function loadNotes(append = false) {
  notesPage = append ? notesPage + 1 : 1;
  const { items, more } = await apiPage('/api/notes', notesPage);
  const html = items.map((n) => `<li><strong>${n.title}</strong>: ${n.body}</li>`).join('');
  if (append) $('notes').insertAdjacentHTML('beforeend', html);
  else $('notes').innerHTML = html;
  $('notes-more').classList.toggle('hidden', !more);
}

async function loadProducts() {
  const products = await api('/api/products');
  $('products').innerHTML = products
    .map((p) => `<p>${p.name} — ₹${p.price} <button data-product="${p.id}" class="buy">Buy now</button></p>`)
    .join('');
  document.querySelectorAll('.buy').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      const idemKey = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
      try {
        await api('/api/orders', {
          method: 'POST',
          headers: { 'Idempotency-Key': idemKey },
          body: JSON.stringify({ productId: btn.dataset.product, quantity: 1 }),
        });
        await loadOrders();
      } finally {
        btn.disabled = false;
      }
    });
  });
}

let ordersPage = 1;

async function loadOrders(append = false) {
  ordersPage = append ? ordersPage + 1 : 1;
  const { items, more } = await apiPage('/api/orders', ordersPage);
  const html = items.map((o) => `<li>#${o.id} ${o.productId} — ₹${o.total}</li>`).join('');
  if (append) $('orders').insertAdjacentHTML('beforeend', html);
  else $('orders').innerHTML = html;
  $('orders-more').classList.toggle('hidden', !more);
}

$('notes-more').addEventListener('click', () => loadNotes(true));
$('orders-more').addEventListener('click', () => loadOrders(true));

$('login-btn').addEventListener('click', async () => {
  try {
    const data = await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ email: $('email').value, password: $('password').value }),
    });
    token = data.token;
    localStorage.setItem('token', token);
    await showApp();
  } catch (err) {
    $('login-msg').textContent = err.message;
  }
});

$('logout').addEventListener('click', (e) => {
  e.preventDefault();
  localStorage.removeItem('token');
  location.reload();
});

$('add-note').addEventListener('click', async () => {
  await api('/api/notes', { method: 'POST', body: JSON.stringify({ title: $('note-title').value, body: $('note-body').value }) });
  $('note-title').value = '';
  $('note-body').value = '';
  await loadNotes();
});

$('save-profile').addEventListener('click', async () => {
  const data = await api('/api/profile', {
    method: 'POST',
    body: JSON.stringify({ name: $('profile-name').value, bio: $('profile-bio').value }),
  });
  $('profile-msg').textContent = 'Saved!';
  $('who').textContent = data.name;
});

$('load-users').addEventListener('click', async () => {
  const users = await api('/api/admin/users');
  $('admin-users').innerHTML = users.map((u) => `<li>${u.name} (${u.email})</li>`).join('');
});

if (token) showApp().catch(() => localStorage.removeItem('token'));

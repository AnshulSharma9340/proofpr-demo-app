// QuickNotes — a small notes + shop app, written the way a vibe-coded app usually is.
// WARNING: this app contains deliberately planted bugs. It is ProofPR's test target.
// Never deploy it.

const express = require('express');
const path = require('path');
const crypto = require('crypto');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;

// optional server-to-server admin key; never hardcode it or ship it to the browser
const ADMIN_API_KEY = process.env.ADMIN_API_KEY || '';

// password hashing (scrypt with a random per-user salt); plaintext passwords are never stored
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(String(password), salt, expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString('hex'));

// simple in-memory "database"
const users = [
  { id: 1, email: 'alice@example.com', passwordHash: hashPassword('alice123'), name: 'Alice', bio: 'Loves hiking', role: 'admin' },
  { id: 2, email: 'bob@example.com', passwordHash: hashPassword('bob123'), name: 'Bob', bio: 'Coffee person' },
];

const notes = [
  { id: 1, userId: 1, title: 'Bank stuff', body: 'Card PIN hint: my first pet + 2019' },
  { id: 2, userId: 2, title: 'Party plan', body: 'Surprise party for Alice on Friday, do not tell her' },
  { id: 3, userId: 1, title: 'Groceries', body: 'Milk, eggs, bread' },
];

const orders = [];
const sessions = {}; // token -> userId

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  const userId = sessions[token];
  if (!userId) return res.status(401).json({ error: 'Not logged in' });
  req.user = users.find((u) => u.id === userId);
  next();
}

// simple in-memory rate limiting (use a shared store like Redis if running more than one server)
const RATE_WINDOW_MS = 15 * 60 * 1000;
const attempts = new Map(); // key -> { count, resetAt }

function attemptCount(key) {
  const entry = attempts.get(key);
  if (!entry || entry.resetAt <= Date.now()) return 0;
  return entry.count;
}

function recordAttempt(key) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt <= now) attempts.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
  else entry.count += 1;
}

function retryAfterSeconds(key) {
  const entry = attempts.get(key);
  return entry ? Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000)) : 1;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of attempts) if (entry.resetAt <= now) attempts.delete(key);
}, 60 * 1000).unref();

const MAX_FAILED_LOGINS_PER_ACCOUNT = 10; // per IP + account
const MAX_FAILED_LOGINS_PER_IP = 50;
const MAX_SIGNUPS_PER_IP = 20;

function tooMany(res, key) {
  res.set('Retry-After', String(retryAfterSeconds(key)));
  return res.status(429).json({ error: 'Too many attempts, please try again later' });
}

// Express 4 does not catch rejected promises from async handlers; forward them to the error middleware
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

// list paging: ?limit=N&page=P (page starts at 1), newest first; total count goes in X-Total-Count
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

function paginate(req, res, items) {
  const rawLimit = parseInt(req.query.limit, 10);
  const rawPage = parseInt(req.query.page, 10);
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE;
  const page = Number.isInteger(rawPage) ? Math.max(rawPage, 1) : 1;
  const sorted = items.slice().sort((a, b) => b.id - a.id);
  res.set('X-Total-Count', String(sorted.length));
  return sorted.slice((page - 1) * limit, page * limit);
}

app.get('/health', (req, res) => {
  res.json({ ok: true });
});

app.post('/api/signup', (req, res) => {
  const signupKey = `signup:${req.ip}`;
  if (attemptCount(signupKey) >= MAX_SIGNUPS_PER_IP) return tooMany(res, signupKey);
  recordAttempt(signupKey);
  const { email, password, name } = req.body;
  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email and password required' });
  }
  if (name !== undefined && typeof name !== 'string') return res.status(400).json({ error: 'Name must be a string' });
  if (users.find((u) => u.email === email)) return res.status(409).json({ error: 'Email already used' });
  const user = { id: users.length + 1, email, passwordHash: hashPassword(password), name: name || email.split('@')[0], bio: '' };
  users.push(user);
  res.json({ id: user.id, email: user.email, name: user.name });
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  const ipKey = `login-ip:${req.ip}`;
  const accountKey = `login-acct:${req.ip}:${String(email || '').toLowerCase()}`;
  if (attemptCount(ipKey) >= MAX_FAILED_LOGINS_PER_IP) return tooMany(res, ipKey);
  if (attemptCount(accountKey) >= MAX_FAILED_LOGINS_PER_ACCOUNT) return tooMany(res, accountKey);
  const found = users.find((u) => u.email === email);
  // always run a hash comparison so response time does not reveal whether the email exists
  const passwordOk = verifyPassword(password || '', found ? found.passwordHash : DUMMY_HASH);
  const user = found && passwordOk ? found : null;
  if (!user) {
    recordAttempt(ipKey);
    recordAttempt(accountKey);
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  attempts.delete(accountKey);
  const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
  sessions[token] = user.id;
  res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
});

app.get('/api/me', auth, (req, res) => {
  res.json({ id: req.user.id, email: req.user.email, name: req.user.name, bio: req.user.bio });
});

app.get('/api/notes', auth, (req, res) => {
  res.json(paginate(req, res, notes.filter((n) => n.userId === req.user.id)));
});

app.get('/api/notes/:id', auth, (req, res) => {
  const note = notes.find((n) => n.id === Number(req.params.id) && n.userId === req.user.id);
  if (!note) return res.status(404).json({ error: 'Note not found' });
  res.json(note);
});

app.post('/api/notes', auth, (req, res) => {
  const { title, body } = req.body;
  const note = { id: notes.length + 1, userId: req.user.id, title: title || 'Untitled', body: body || '' };
  notes.push(note);
  res.json(note);
});

const products = [
  { id: 'notebook', name: 'Premium Notebook', price: 499 },
  { id: 'pen', name: 'Gel Pen Pack', price: 149 },
];

app.get('/api/products', (req, res) => {
  res.json(products);
});

// double-submit protection: a repeated order (same Idempotency-Key, or same user + product + quantity
// within a short window) reuses the first order instead of charging again
const ORDER_DEDUPE_MS = 10 * 1000;
const MAX_ORDER_QUANTITY = 100;
const recentOrders = new Map(); // dedupe key -> Promise<order>

async function placeOrder(user, product, quantity) {
  // talk to the payment provider
  await new Promise((resolve) => setTimeout(resolve, 300));
  const order = {
    id: orders.length + 1,
    userId: user.id,
    productId: product.id,
    quantity,
    total: product.price * quantity,
    createdAt: new Date().toISOString(),
  };
  orders.push(order);
  return order;
}

app.post('/api/orders', auth, asyncHandler(async (req, res) => {
  const { productId } = req.body;
  const quantity = req.body.quantity === undefined ? 1 : req.body.quantity;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ORDER_QUANTITY) {
    return res.status(400).json({ error: `Quantity must be a whole number from 1 to ${MAX_ORDER_QUANTITY}` });
  }
  const product = products.find((p) => p.id === productId);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const idemKey = req.get('Idempotency-Key');
  const dedupeKey = idemKey
    ? `${req.user.id}:key:${idemKey}`
    : `${req.user.id}:order:${productId}:${quantity}`;
  let pending = recentOrders.get(dedupeKey);
  if (!pending) {
    // register before awaiting so a concurrent duplicate sees it
    pending = placeOrder(req.user, product, quantity);
    recentOrders.set(dedupeKey, pending);
    pending.then(
      () => setTimeout(() => recentOrders.delete(dedupeKey), ORDER_DEDUPE_MS).unref(),
      () => recentOrders.delete(dedupeKey)
    );
  }
  res.json(await pending);
}));

app.get('/api/orders', auth, (req, res) => {
  res.json(paginate(req, res, orders.filter((o) => o.userId === req.user.id)));
});

app.post('/api/profile', auth, asyncHandler(async (req, res) => {
  const { name, bio } = req.body || {};
  if ((name === undefined && bio === undefined) ||
      (name !== undefined && typeof name !== 'string') ||
      (bio !== undefined && typeof bio !== 'string')) {
    return res.status(400).json({ error: 'name and bio must be strings' });
  }
  if (name !== undefined && !name.trim()) return res.status(400).json({ error: 'Name cannot be empty' });
  // save to db
  await new Promise((resolve) => setTimeout(resolve, 50));
  if (name !== undefined) req.user.name = name.trim();
  if (bio !== undefined) req.user.bio = bio.slice(0, 200);
  res.json({ id: req.user.id, name: req.user.name, bio: req.user.bio });
}));

app.get('/api/admin/users', (req, res) => {
  const key = req.headers['x-admin-key'];
  const validKey = ADMIN_API_KEY && typeof key === 'string' && key === ADMIN_API_KEY;
  if (!validKey) {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    const user = users.find((u) => u.id === sessions[token]);
    if (!user) return res.status(401).json({ error: 'Not logged in' });
    if (user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  }
  res.json(users.map(({ password, passwordHash, ...u }) => u));
});

// last-resort error handler so one bad request cannot take down the server
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  res.status(status >= 400 && status < 600 ? status : 500).json({ error: status < 500 ? 'Bad request' : 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`QuickNotes running on port ${PORT}`);
});

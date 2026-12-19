import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import test from 'node:test';
import { config } from '../src/config/index.js';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/auth/auth.service.js';
import { createUserService } from '../src/users/user.service.js';
import { createAuthenticate } from '../src/middleware/authenticate.js';

const validPassword = 'CorrectHorseBattery9';

class TestUserRepository {
  users = new Map();
  auditEntries = [];
  nextId = 1;

  addUser({ name, phone, passwordHash, role, active = true }) {
    if ([...this.users.values()].some((user) => user.phone === phone)) {
      throw { code: '23505' };
    }
    const user = {
      id: this.nextId++,
      name,
      phone,
      password_hash: passwordHash,
      role,
      active,
      created_at: new Date().toISOString(),
    };
    this.users.set(user.id, user);
    return user;
  }

  async createFarmer(input) {
    const user = this.addUser({ ...input, role: 'farmer' });
    return this.toPublicUser(user);
  }

  async findByPhone(phone) {
    return [...this.users.values()].find((user) => user.phone === phone) ?? null;
  }

  async findById(id) {
    return this.toPublicUser(this.users.get(Number(id)) ?? null);
  }

  async createStaff({ name, phone, passwordHash, role, createdBy }) {
    const user = this.addUser({ name, phone, passwordHash, role });
    this.auditEntries.push({ userId: createdBy, entityId: user.id, action: 'user.created' });
    return this.toPublicUser(user);
  }

  async listUsers({ limit, offset }) {
    return [...this.users.values()]
      .sort((left, right) => left.id - right.id)
      .slice(offset, offset + limit)
      .map((user) => this.toPublicUser(user));
  }

  toPublicUser(user) {
    if (!user) return null;
    const { password_hash: _passwordHash, ...safeUser } = user;
    return safeUser;
  }
}

async function createHarness() {
  const repository = new TestUserRepository();
  const authService = createAuthService({ repository });
  const userService = createUserService({ repository });
  const authMiddleware = createAuthenticate({ repository });
  const server = createApp({
    authenticationService: authService,
    usersService: userService,
    authMiddleware,
  }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();

  return {
    repository,
    server,
    async request(path, { method = 'GET', body, token, headers = {} } = {}) {
      return fetch(`http://127.0.0.1:${address.port}${path}`, {
        method,
        headers: {
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    },
    async close() {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    },
  };
}

async function seedUser(repository, { role, phone, active = true }) {
  const passwordHash = await bcrypt.hash(validPassword, config.BCRYPT_SALT_ROUNDS);
  return repository.addUser({
    name: `${role} user`,
    phone,
    passwordHash,
    role,
    active,
  });
}

async function login(harness, phone, password = validPassword) {
  const response = await harness.request('/api/auth/login', {
    method: 'POST',
    body: { phone, password },
  });
  return response.json();
}

test('1. successful registration returns a farmer and signed token', async () => {
  const harness = await createHarness();
  try {
    const response = await harness.request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Ravi Farmer', phone: '+919876543210', password: validPassword },
    });
    const payload = await response.json();
    assert.equal(response.status, 201);
    assert.equal(payload.user.role, 'farmer');
    assert.equal(typeof payload.token, 'string');
  } finally {
    await harness.close();
  }
});

test('2. duplicate phone registration returns 409', async () => {
  const harness = await createHarness();
  try {
    const body = { name: 'Ravi Farmer', phone: '+919876543210', password: validPassword };
    assert.equal((await harness.request('/api/auth/register', { method: 'POST', body })).status, 201);
    const duplicate = await harness.request('/api/auth/register', { method: 'POST', body });
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, 'CONFLICT');
  } finally {
    await harness.close();
  }
});

test('3. invalid phone number is rejected with 422', async () => {
  const harness = await createHarness();
  try {
    const response = await harness.request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Ravi Farmer', phone: '123', password: validPassword },
    });
    assert.equal(response.status, 422);
    assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
  } finally {
    await harness.close();
  }
});

test('4. weak password is rejected before hashing', async () => {
  const harness = await createHarness();
  try {
    const response = await harness.request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Ravi Farmer', phone: '+919876543210', password: 'weak' },
    });
    assert.equal(response.status, 422);
    assert.equal(harness.repository.users.size, 0);
  } finally {
    await harness.close();
  }
});

test('5. public registration cannot assign admin or another role', async () => {
  const harness = await createHarness();
  try {
    const response = await harness.request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Public User', phone: '+919876543210', password: validPassword, role: 'admin' },
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).user.role, 'farmer');
  } finally {
    await harness.close();
  }
});

test('6. successful login verifies the password and returns a JWT', async () => {
  const harness = await createHarness();
  try {
    await seedUser(harness.repository, { role: 'farmer', phone: '+919876543210' });
    const response = await harness.request('/api/auth/login', {
      method: 'POST',
      body: { phone: '+919876543210', password: validPassword },
    });
    const payload = await response.json();
    const claims = jwt.verify(payload.token, config.JWT_SECRET, { algorithms: ['HS256'] });
    assert.equal(response.status, 200);
    assert.equal(claims.sub, '1');
    assert.equal(claims.role, 'farmer');
  } finally {
    await harness.close();
  }
});

test('7. incorrect credentials return a generic login error', async () => {
  const harness = await createHarness();
  try {
    await seedUser(harness.repository, { role: 'farmer', phone: '+919876543210' });
    const wrongPassword = await harness.request('/api/auth/login', {
      method: 'POST', body: { phone: '+919876543210', password: 'WrongPassword123' },
    });
    const unknownPhone = await harness.request('/api/auth/login', {
      method: 'POST', body: { phone: '+919876543211', password: 'WrongPassword123' },
    });
    assert.equal(wrongPassword.status, 401);
    assert.deepEqual(await wrongPassword.json(), await unknownPhone.json());
  } finally {
    await harness.close();
  }
});

test('8. inactive accounts cannot log in', async () => {
  const harness = await createHarness();
  try {
    await seedUser(harness.repository, { role: 'farmer', phone: '+919876543210', active: false });
    const response = await harness.request('/api/auth/login', {
      method: 'POST', body: { phone: '+919876543210', password: validPassword },
    });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.message, 'Invalid phone number or password');
  } finally {
    await harness.close();
  }
});

test('9. missing JWT is rejected', async () => {
  const harness = await createHarness();
  try {
    const response = await harness.request('/api/auth/me');
    assert.equal(response.status, 401);
  } finally {
    await harness.close();
  }
});

test('10. invalid JWT is rejected', async () => {
  const harness = await createHarness();
  try {
    const response = await harness.request('/api/auth/me', { token: 'not.a.jwt' });
    assert.equal(response.status, 401);
  } finally {
    await harness.close();
  }
});

test('11. expired JWT is rejected', async () => {
  const harness = await createHarness();
  try {
    const token = jwt.sign({ role: 'admin' }, config.JWT_SECRET, {
      subject: '1', expiresIn: '-1s', algorithm: 'HS256',
    });
    const response = await harness.request('/api/auth/me', { token });
    assert.equal(response.status, 401);
  } finally {
    await harness.close();
  }
});

test('12. operator cannot access admin user management', async () => {
  const harness = await createHarness();
  try {
    await seedUser(harness.repository, { role: 'operator', phone: '+919876543210' });
    const credentials = await login(harness, '+919876543210');
    const response = await harness.request('/api/users', { token: credentials.token });
    assert.equal(response.status, 403);
  } finally {
    await harness.close();
  }
});

test('13. farmer cannot create a manager', async () => {
  const harness = await createHarness();
  try {
    await seedUser(harness.repository, { role: 'farmer', phone: '+919876543210' });
    const credentials = await login(harness, '+919876543210');
    const response = await harness.request('/api/users', {
      method: 'POST',
      token: credentials.token,
      body: { name: 'Manager User', phone: '+919876543211', password: validPassword, role: 'manager' },
    });
    assert.equal(response.status, 403);
  } finally {
    await harness.close();
  }
});

test('14. admin can create an operator and the action is audited', async () => {
  const harness = await createHarness();
  try {
    const admin = await seedUser(harness.repository, { role: 'admin', phone: '+919876543210' });
    const credentials = await login(harness, admin.phone);
    const response = await harness.request('/api/users', {
      method: 'POST',
      token: credentials.token,
      body: { name: 'Operator User', phone: '+919876543211', password: validPassword, role: 'operator' },
    });
    const payload = await response.json();
    assert.equal(response.status, 201);
    assert.equal(payload.user.role, 'operator');
    assert.equal(harness.repository.auditEntries[0].userId, admin.id);
  } finally {
    await harness.close();
  }
});

test('admin can list users with validated pagination query parameters', async () => {
  const harness = await createHarness();
  try {
    const admin = await seedUser(harness.repository, { role: 'admin', phone: '+919876543210' });
    await seedUser(harness.repository, { role: 'farmer', phone: '+919876543211' });
    const credentials = await login(harness, admin.phone);
    const response = await harness.request('/api/users?limit=1&offset=1', { token: credentials.token });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.users.length, 1);
    assert.equal(payload.users[0].role, 'farmer');
  } finally {
    await harness.close();
  }
});

test('15. login endpoint rate-limits the sixth attempt', async () => {
  const harness = await createHarness();
  try {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const response = await harness.request('/api/auth/login', {
        method: 'POST',
        body: { phone: '+919876543210', password: validPassword },
      });
      assert.equal(response.status, 401);
    }
    const limited = await harness.request('/api/auth/login', {
      method: 'POST',
      body: { phone: '+919876543210', password: validPassword },
    });
    assert.equal(limited.status, 429);
  } finally {
    await harness.close();
  }
});

test('16. registration stores a bcrypt hash, never the plaintext password', async () => {
  const harness = await createHarness();
  try {
    await harness.request('/api/auth/register', {
      method: 'POST',
      body: { name: 'Ravi Farmer', phone: '+919876543210', password: validPassword },
    });
    const stored = [...harness.repository.users.values()][0].password_hash;
    assert.notEqual(stored, validPassword);
    assert.match(stored, /^\$2[aby]\$/);
    assert.equal(await bcrypt.compare(validPassword, stored), true);
  } finally {
    await harness.close();
  }
});

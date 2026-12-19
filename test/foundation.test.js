import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import express from 'express';
import { z } from 'zod';
import app from '../src/app.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';
import { validate } from '../src/middleware/validate.js';
import { createHealthRouter } from '../src/routes/health.js';

function makeResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };
}

test('validation returns field-level errors and blocks the next handler', () => {
  let receivedError;
  const middleware = validate({ body: z.object({ quantity: z.coerce.number().int().positive() }) });
  middleware({ body: { quantity: '0' } }, {}, (error) => { receivedError = error; });

  const res = makeResponse();
  errorHandler(receivedError, {}, res, () => {});

  assert.equal(res.statusCode, 400);
  assert.equal(res.payload.error.code, 'VALIDATION_ERROR');
  assert.deepEqual(res.payload.error.fields[0], {
    field: 'body.quantity',
    message: 'Too small: expected number to be >0',
  });
});

test('validation replaces request values with parsed and typed values', () => {
  const req = { body: { quantity: '4' } };
  let continued = false;
  validate({ body: z.object({ quantity: z.coerce.number().int() }) })(req, {}, () => { continued = true; });

  assert.equal(continued, true);
  assert.equal(req.body.quantity, 4);
});

test('unknown routes use the standard not-found error shape', () => {
  const req = { method: 'GET', originalUrl: '/api/missing' };
  let receivedError;
  notFoundHandler(req, {}, (error) => { receivedError = error; });
  const res = makeResponse();
  errorHandler(receivedError, req, res, () => {});

  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.payload, {
    error: { code: 'NOT_FOUND', message: 'Route GET /api/missing not found' },
  });
});

test('database constraint errors map to friendly API responses', () => {
  const res = makeResponse();
  errorHandler({ code: '23P01' }, {}, res, () => {});

  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.payload, {
    error: { code: 'SLOT_CONFLICT', message: 'The requested time slot is already occupied' },
  });
});

test('Express accepts the validation middleware request replacements', async () => {
  const app = express();
  app.use(express.json());
  app.post('/typed', validate({ body: z.object({ quantity: z.coerce.number().int() }) }), (req, res) => {
    res.json({ quantity: req.body.quantity });
  });
  app.use(errorHandler);
  const server = app.listen(0);

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/typed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ quantity: '4' }),
    });
    assert.deepEqual(await response.json(), { quantity: 4 });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('the API app returns the standard error envelope for unknown routes', async () => {
  const server = app.listen(0);

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/anything`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: { code: 'NOT_FOUND', message: 'Route GET /api/anything not found' },
    });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('startup rejects a JWT secret shorter than 16 characters', () => {
  const result = spawnSync(process.execPath, [
    '--input-type=module',
    '-e',
    "import('./src/config/index.js')",
  ], {
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_URL: 'postgresql://dharti:dharti_pw@localhost:5432/dharti',
      JWT_SECRET: 'too-short',
    },
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /JWT_SECRET: must be at least 16 characters/);
});

test('health route preserves the connected database and domain table response', async () => {
  const app = express();
  app.use('/api/health', createHealthRouter({ queryDatabase: async () => ({ rows: [{ tables: 34 }] }) }));
  const server = app.listen(0);

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok', database: 'connected', tables: 34 });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
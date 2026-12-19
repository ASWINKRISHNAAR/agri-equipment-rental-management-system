import { createInterface } from 'node:readline';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { config } from '../config/index.js';
import { pool, withTransaction } from '../db/pool.js';

const nameSchema = z.string().trim().min(2).max(100);
const phoneSchema = z.string().trim().regex(/^\+?[1-9][0-9]{7,14}$/);
const passwordSchema = z.string().min(12).refine((value) => Buffer.byteLength(value, 'utf8') <= 72);

function prompt(question) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => terminal.question(question, (answer) => {
    terminal.close();
    resolve(answer);
  }));
}

function promptSecret(question) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Run npm run create-admin from an interactive terminal so the password can be entered without echo.');
  }

  return new Promise((resolve, reject) => {
    process.stdout.write(question);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    let value = '';
    const onData = (chunk) => {
      for (const character of chunk.toString()) {
        if (character === '\u0003') {
          process.stdin.off('data', onData);
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdout.write('\n');
          reject(new Error('Admin setup cancelled'));
          return;
        }
        if (character === '\r' || character === '\n') {
          process.stdin.off('data', onData);
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (character === '\u007f' || character === '\b') {
          value = value.slice(0, -1);
        } else {
          value += character;
        }
      }
    };
    process.stdin.on('data', onData);
  });
}

try {
  const name = nameSchema.parse(await prompt('Admin name: '));
  const phone = phoneSchema.parse(await prompt('Admin phone: '));
  const password = passwordSchema.parse(await promptSecret('Admin password (hidden): '));
  const passwordHash = await bcrypt.hash(password, config.BCRYPT_SALT_ROUNDS);
  await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [4_147_326_117]);
    const existing = await client.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
    if (existing.rowCount) throw new Error('An admin already exists; refusing to create another bootstrap account.');

    const { rows } = await client.query(
      "INSERT INTO users (name, phone, password_hash, role) VALUES ($1, $2, $3, 'admin') RETURNING id",
      [name, phone, passwordHash],
    );
    await client.query(
      `INSERT INTO audit_log (action, entity_type, entity_id, details)
       VALUES ('user.bootstrapped', 'user', $1, $2::jsonb)`,
      [rows[0].id, JSON.stringify({ role: 'admin' })],
    );
  });
  console.log('Initial admin created. Sign in at POST /api/auth/login.');
} catch (error) {
  console.error(`Admin setup failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
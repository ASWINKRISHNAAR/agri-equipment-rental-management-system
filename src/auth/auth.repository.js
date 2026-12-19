import { query } from '../db/pool.js';

const publicColumns = 'id, name, phone, role, active, created_at';

export function createAuthRepository({ database = { query } } = {}) {
  return {
    async findByPhone(phone) {
      const { rows } = await database.query(
        `SELECT id, name, phone, password_hash, role, active, created_at FROM users WHERE phone = $1`,
        [phone],
      );
      return rows[0] ?? null;
    },

    async findById(id) {
      const { rows } = await database.query(
        `SELECT ${publicColumns} FROM users WHERE id = $1`,
        [id],
      );
      return rows[0] ?? null;
    },

    async createFarmer({ name, phone, passwordHash }) {
      const { rows } = await database.query(
        `INSERT INTO users (name, phone, password_hash, role)
         VALUES ($1, $2, $3, 'farmer')
         RETURNING ${publicColumns}`,
        [name, phone, passwordHash],
      );
      return rows[0];
    },
  };
}

export const authRepository = createAuthRepository();
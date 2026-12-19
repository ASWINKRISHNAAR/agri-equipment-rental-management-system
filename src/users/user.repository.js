import { pool, query, withTransaction } from '../db/pool.js';

const publicColumns = 'id, name, phone, role, active, created_at';

export function createUserRepository({ database = { query }, transaction = withTransaction } = {}) {
  return {
    async findById(id) {
      const { rows } = await database.query(
        `SELECT ${publicColumns} FROM users WHERE id = $1`,
        [id],
      );
      return rows[0] ?? null;
    },

    async createStaff({ name, phone, passwordHash, role, createdBy }) {
      return transaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO users (name, phone, password_hash, role)
           VALUES ($1, $2, $3, $4)
           RETURNING ${publicColumns}`,
          [name, phone, passwordHash, role],
        );
        const user = rows[0];

        if (role === 'operator') {
          await client.query(
            'INSERT INTO operators (user_id, name, phone) VALUES ($1, $2, $3)',
            [user.id, user.name, user.phone],
          );
        }

        await client.query(
          `INSERT INTO audit_log (user_id, action, entity_type, entity_id, details)
           VALUES ($1, 'user.created', 'user', $2, $3::jsonb)`,
          [createdBy, user.id, JSON.stringify({ role: user.role })],
        );
        return user;
      });
    },

    async listUsers({ limit, offset }) {
      const { rows } = await database.query(
        `SELECT ${publicColumns} FROM users ORDER BY id LIMIT $1 OFFSET $2`,
        [limit, offset],
      );
      return rows;
    },
  };
}

export const userRepository = createUserRepository({ database: pool });
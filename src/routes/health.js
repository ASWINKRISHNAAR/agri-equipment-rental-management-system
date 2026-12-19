import { Router } from 'express';
import { query } from '../db/pool.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export function createHealthRouter({ queryDatabase = query } = {}) {
  const router = Router();
  router.get('/', asyncHandler(async (req, res) => {
    const { rows } = await queryDatabase(`
      SELECT count(*)::int AS tables
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'schema_migrations'
    `);
    res.json({ status: 'ok', database: 'connected', tables: rows[0].tables });
  }));
  return router;
}

export default createHealthRouter();
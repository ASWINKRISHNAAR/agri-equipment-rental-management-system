import { z } from 'zod';

const phone = z.string()
  .trim()
  .regex(/^\+?[1-9][0-9]{7,14}$/, 'Enter a valid phone number');

const password = z.string()
  .min(12, 'Password must be at least 12 characters')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 bytes');

const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(100);

export const registerSchema = z.object({ name, phone, password });
export const loginSchema = z.object({
  phone,
  password: z.string().min(1).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 bytes'),
});
export const staffCreateSchema = z.object({
  name,
  phone,
  password,
  role: z.enum(['manager', 'operator']),
}).strict();
export const listUsersSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
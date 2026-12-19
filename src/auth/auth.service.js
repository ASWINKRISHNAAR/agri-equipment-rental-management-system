import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { unauthorized, conflict } from '../utils/httpError.js';
import { authRepository } from './auth.repository.js';

export function createAuthService({ repository = authRepository, hasher = bcrypt, tokenSigner = jwt } = {}) {
  function createToken(user) {
    return tokenSigner.sign(
      { role: user.role },
      config.JWT_SECRET,
      { subject: String(user.id), expiresIn: config.JWT_EXPIRES_IN, algorithm: 'HS256' },
    );
  }

  return {
    async register({ name, phone, password }) {
      const passwordHash = await hasher.hash(password, config.BCRYPT_SALT_ROUNDS);
      let user;
      try {
        user = await repository.createFarmer({ name, phone, passwordHash });
      } catch (error) {
        if (error.code === '23505') throw conflict('A user with that phone number already exists');
        throw error;
      }
      return { user, token: createToken(user) };
    },

    async login({ phone, password }) {
      const user = await repository.findByPhone(phone);
      if (!user) {
        await hasher.hash(password, config.BCRYPT_SALT_ROUNDS);
        throw unauthorized('Invalid phone number or password');
      }
      const passwordMatches = await hasher.compare(password, user.password_hash);
      if (!user.active || !passwordMatches) {
        throw unauthorized('Invalid phone number or password');
      }
      const { password_hash: _passwordHash, ...safeUser } = user;
      return { user: safeUser, token: createToken(safeUser) };
    },

    async getCurrentUser(id) {
      const user = await repository.findById(id);
      if (!user || !user.active) throw unauthorized('Authentication required');
      return user;
    },
  };
}

export const authService = createAuthService();
import bcrypt from 'bcrypt';
import { config } from '../config/index.js';
import { conflict } from '../utils/httpError.js';
import { userRepository } from './user.repository.js';

export function createUserService({ repository = userRepository, hasher = bcrypt } = {}) {
  return {
    async createStaff(input, createdBy) {
      const passwordHash = await hasher.hash(input.password, config.BCRYPT_SALT_ROUNDS);
      try {
        return await repository.createStaff({ ...input, passwordHash, createdBy });
      } catch (error) {
        if (error.code === '23505') throw conflict('A user with that phone number already exists');
        throw error;
      }
    },

    listUsers(pagination) {
      return repository.listUsers(pagination);
    },
  };
}

export const userService = createUserService();
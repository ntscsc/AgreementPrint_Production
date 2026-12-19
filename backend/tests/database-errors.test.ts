import { Prisma } from '@prisma/client';
import {
  databaseErrorCode,
  databasePublicError,
  databaseStartupHint,
} from '../src/utils/database-error';
import { errorHandler } from '../src/middleware/errorHandler';
import { Request, Response } from 'express';

describe('Database availability diagnostics', () => {
  it('reports a safe 503 for unavailable database connections without leaking credentials', () => {
    const error = new Prisma.PrismaClientInitializationError(
      'postgresql://private-user:private-password@private-host/db',
      '5.22.0',
      'P1001',
    );
    expect(databaseErrorCode(error)).toBe('P1001');
    expect(databaseStartupHint(error)).toContain('Supabase');
    const status = jest.fn().mockReturnThis(),
      json = jest.fn();
    errorHandler(
      error,
      { headers: {}, complete: true, path: '/api/v1/auth/admin/login' } as Request,
      { status, json } as unknown as Response,
      jest.fn(),
    );
    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ error: { code: 'DATABASE_UNAVAILABLE' } }),
    );
    expect(JSON.stringify(json.mock.calls)).not.toMatch(
      /private-user|private-password|private-host/,
    );
  });
  it.each(['P2021', 'P2022'])('distinguishes schema incompatibility (%s)', (code) => {
    const error = new Prisma.PrismaClientKnownRequestError('internal column details', {
      code,
      clientVersion: '5.22.0',
    });
    expect(databasePublicError(error)).toEqual(
      expect.objectContaining({ code: 'DATABASE_SCHEMA_NOT_READY', status: 503 }),
    );
  });
  it('leaves invalid credentials, validation and unrelated application failures to their existing handlers', () => {
    expect(databasePublicError(new Error('ordinary failure'))).toBeNull();
    const unique = new Prisma.PrismaClientKnownRequestError('conflict', {
      code: 'P2002',
      clientVersion: '5.22.0',
    });
    expect(databasePublicError(unique)).toBeNull();
  });
});

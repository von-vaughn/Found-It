import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Request } from 'express';
import { keyByUserOrIp } from './rate-limit';
import { signAccessToken } from '../utils/jwt';

describe('keyByUserOrIp rate-limit key generator', () => {
  it('keys authenticated requests by verified user ID regardless of shared IP', () => {
    const tokenA = signAccessToken({
      id: 'user-a',
      email: 'a@wmsu.edu.ph',
      role: 'school_user',
    });
    const tokenB = signAccessToken({
      id: 'user-b',
      email: 'b@wmsu.edu.ph',
      role: 'school_user',
    });

    const keyA = keyByUserOrIp({
      ip: '203.0.113.10',
      headers: { authorization: `Bearer ${tokenA}` },
    } as unknown as Request);
    const keyB = keyByUserOrIp({
      ip: '203.0.113.10',
      headers: { authorization: `Bearer ${tokenB}` },
    } as unknown as Request);

    assert.equal(keyA, 'user:user-a');
    assert.equal(keyB, 'user:user-b');
    assert.notEqual(keyA, keyB);
  });

  it('falls back to IP key when token is missing or invalid', () => {
    const missingKey = keyByUserOrIp({
      ip: '203.0.113.10',
      headers: {},
    } as unknown as Request);
    const forgedKey = keyByUserOrIp({
      ip: '203.0.113.10',
      headers: { authorization: 'Bearer not-a-real-jwt' },
    } as unknown as Request);

    assert.ok(missingKey.startsWith('ip:'));
    assert.equal(forgedKey, missingKey);
  });
});

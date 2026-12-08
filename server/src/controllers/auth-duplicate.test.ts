import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import { pool } from '../config/db';
import { checkEmail, register, verifyEmail } from './auth.controller';
import { createUser, findUserByEmail } from '../repositories/user.repository';
import { hashPendingOtp } from '../repositories/pending-registration.repository';
import { hashPassword } from '../utils/password';

function createMockRes() {
  const res: {
    statusCode: number;
    body: any;
    status: (code: number) => any;
    json: (data: any) => any;
    cookie: () => any;
  } = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: any) {
      this.body = data;
      return this;
    },
    cookie() {
      return this;
    },
  };
  return res;
}

describe('Duplicate Email Prevention in Account Creation', () => {
  const EXISTING_EMAIL = 'dupeteststudent@wmsu.edu.ph';
  const NEW_EMAIL = 'newavailablestudent@wmsu.edu.ph';
  let createdUserId: string | null = null;

  before(async () => {
    // Clean up any leftovers
    await pool.query('DELETE FROM "user" WHERE email IN ($1, $2)', [EXISTING_EMAIL, NEW_EMAIL]);

    // Create an existing user
    const passwordHash = await hashPassword('ValidPassword123!');
    const user = await createUser({
      firstName: 'Existing',
      lastName: 'Student',
      email: EXISTING_EMAIL,
      passwordHash,
      role: 'school_user',
      isVerified: true,
    });
    createdUserId = user.id;
  });

  after(async () => {
    if (createdUserId) {
      await pool.query('DELETE FROM "user" WHERE id = $1', [createdUserId]);
    }
    await pool.query('DELETE FROM "user" WHERE email IN ($1, $2)', [EXISTING_EMAIL, NEW_EMAIL]);
    await pool.end();
  });

  it('rejects check-email when the email already exists in the system', async () => {
    const req = {
      method: 'POST',
      body: { email: EXISTING_EMAIL },
      query: {},
    } as any;
    const res = createMockRes();

    await checkEmail(req, res as any);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.available, false);
    assert.equal(res.body.message, 'An account with this email already exists.');
  });

  it('allows check-email when the email does not exist in the system', async () => {
    const req = {
      method: 'POST',
      body: { email: NEW_EMAIL },
      query: {},
    } as any;
    const res = createMockRes();

    await checkEmail(req, res as any);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.available, true);
    assert.equal(res.body.message, 'Email is available.');
  });

  it('rejects account registration when email is a duplicate of an existing account', async () => {
    const req = {
      method: 'POST',
      body: {
        name: 'Another Student',
        email: EXISTING_EMAIL,
        schoolId: '2025-00001',
        password: 'Password987!',
      },
      query: {},
    } as any;
    const res = createMockRes();

    await register(req, res as any);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.message, 'An account with this email already exists.');
  });

  it('rejects account registration when schoolId is missing or invalid', async () => {
    const req = {
      method: 'POST',
      body: {
        name: 'Student One',
        email: NEW_EMAIL,
        schoolId: 'a',
        password: 'Password987!',
      },
      query: {},
    } as any;
    const res = createMockRes();

    await register(req, res as any);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, 'Validation failed');
  });

  it('stages registration in pending_registration without creating a user row', async () => {
    const schoolUserEmail = `manual.id.${Date.now()}@wmsu.edu.ph`;
    const req = {
      method: 'POST',
      body: {
        name: 'Student Two',
        email: schoolUserEmail,
        schoolId: '2024-01234',
        password: 'Password987!',
      },
      query: {},
    } as any;
    const res = createMockRes();

    try {
      await register(req, res as any);
      assert.equal(res.statusCode, 200);
      assert.match(res.body.registrationToken, /^[a-f0-9]{64}$/);
      assert.equal(await findUserByEmail(schoolUserEmail), null);
      const { rows } = await pool.query(
        'SELECT school_id FROM pending_registration WHERE LOWER(email) = $1',
        [schoolUserEmail],
      );
      assert.equal(rows[0]?.school_id, '2024-01234');
    } finally {
      await pool.query('DELETE FROM pending_registration WHERE LOWER(email) = $1', [schoolUserEmail]);
    }
  });

  it('lets the real inbox owner reclaim an email that someone else tried to register', async () => {
    const email = `squat.${Date.now()}@wmsu.edu.ph`;
    try {
      // Squatter registers with the victim's email and their own password.
      const squatRes = createMockRes();
      await register(
        { body: { name: 'Squatter', email, schoolId: '2024-99999', password: 'Squatter123!' } } as any,
        squatRes as any,
      );
      assert.equal(squatRes.statusCode, 200);
      const squatToken = squatRes.body.registrationToken as string;

      // Bypass the resend cooldown so the real owner can register right away in the test.
      await pool.query(
        `UPDATE pending_registration SET last_sent_at = NOW() - INTERVAL '2 minutes' WHERE LOWER(email) = $1`,
        [email],
      );

      // Real owner registers the same email: allowed, overwrites the staged details.
      const ownerRes = createMockRes();
      await register(
        { body: { name: 'Real Owner', email, schoolId: '2024-11111', password: 'Owner12345!' } } as any,
        ownerRes as any,
      );
      assert.equal(ownerRes.statusCode, 200);
      const ownerToken = ownerRes.body.registrationToken as string;
      assert.notEqual(ownerToken, squatToken);

      // Put a known OTP on the staged row (the real one only exists in the email).
      const { rows } = await pool.query(
        'SELECT id FROM pending_registration WHERE LOWER(email) = $1',
        [email],
      );
      await pool.query('UPDATE pending_registration SET otp_hash = $2 WHERE id = $1', [
        rows[0].id,
        hashPendingOtp(rows[0].id, '424242'),
      ]);

      // The squatter's stale token cannot complete verification even with the right code.
      const squatVerify = createMockRes();
      await verifyEmail(
        { body: { email, otp: '424242', registrationToken: squatToken } } as any,
        squatVerify as any,
      );
      assert.equal(squatVerify.statusCode, 400);
      assert.equal(await findUserByEmail(email), null);

      // The owner's token + OTP creates the verified account with the owner's details.
      const ownerVerify = createMockRes();
      await verifyEmail(
        { body: { email, otp: '424242', registrationToken: ownerToken } } as any,
        ownerVerify as any,
      );
      assert.equal(ownerVerify.statusCode, 200);
      const created = await findUserByEmail(email);
      assert.ok(created);
      assert.equal(created.isVerified, true);
      assert.equal(created.schoolId, '2024-11111');
      const { rows: leftover } = await pool.query(
        'SELECT id FROM pending_registration WHERE LOWER(email) = $1',
        [email],
      );
      assert.equal(leftover.length, 0);
    } finally {
      await pool.query('DELETE FROM pending_registration WHERE LOWER(email) = $1', [email]);
      await pool.query('DELETE FROM "user" WHERE LOWER(email) = $1', [email]);
    }
  });

  it('allows registering over a legacy unverified account and replaces it after OTP verification', async () => {
    const email = `legacy.${Date.now()}@wmsu.edu.ph`;
    try {
      await createUser({
        firstName: 'Legacy',
        lastName: 'Squatter',
        email,
        passwordHash: await hashPassword('Legacy12345!'),
        role: 'school_user',
        isVerified: false,
      });

      const checkRes = createMockRes();
      await checkEmail({ method: 'POST', body: { email }, query: {} } as any, checkRes as any);
      assert.equal(checkRes.statusCode, 200);

      const regRes = createMockRes();
      await register(
        { body: { name: 'Real Owner', email, schoolId: '2024-22222', password: 'Owner12345!' } } as any,
        regRes as any,
      );
      assert.equal(regRes.statusCode, 200);

      const { rows } = await pool.query(
        'SELECT id FROM pending_registration WHERE LOWER(email) = $1',
        [email],
      );
      await pool.query('UPDATE pending_registration SET otp_hash = $2 WHERE id = $1', [
        rows[0].id,
        hashPendingOtp(rows[0].id, '135790'),
      ]);

      const verifyRes = createMockRes();
      await verifyEmail(
        { body: { email, otp: '135790', registrationToken: regRes.body.registrationToken } } as any,
        verifyRes as any,
      );
      assert.equal(verifyRes.statusCode, 200);
      const created = await findUserByEmail(email);
      assert.ok(created);
      assert.equal(created.isVerified, true);
      assert.equal(created.name, 'Real Owner');
    } finally {
      await pool.query('DELETE FROM pending_registration WHERE LOWER(email) = $1', [email]);
      await pool.query('DELETE FROM "user" WHERE LOWER(email) = $1', [email]);
    }
  });

  it('is case-insensitive when checking duplicate email', async () => {
    const req = {
      method: 'POST',
      body: { email: EXISTING_EMAIL.toUpperCase() },
      query: {},
    } as any;
    const res = createMockRes();

    await checkEmail(req, res as any);

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.available, false);
    assert.equal(res.body.message, 'An account with this email already exists.');
  });

  it('preserves multi-word first names and 49-char last names when using structured name fields', async () => {
    const email = `structured.name.${Date.now()}@wmsu.edu.ph`;
    const longLastName = 'B'.repeat(49);
    try {
      const regRes = createMockRes();
      await register(
        {
          body: {
            firstName: 'Maria Clara',
            middleInitial: 's',
            lastName: longLastName,
            email,
            schoolId: '2025-88123',
            password: 'ValidPassword123!',
          },
        } as any,
        regRes as any,
      );
      assert.equal(regRes.statusCode, 200);
      const { rows } = await pool.query(
        'SELECT first_name, last_name FROM pending_registration WHERE LOWER(email) = $1',
        [email],
      );
      assert.equal(rows[0]?.first_name, 'Maria Clara S.');
      assert.equal(rows[0]?.last_name, longLastName);
    } finally {
      await pool.query('DELETE FROM pending_registration WHERE LOWER(email) = $1', [email]);
    }
  });

  it('rejects registration when a verified user already owns the same normalized School ID', async () => {
    const dupOwnerEmail = `schoolid.owner.${Date.now()}@wmsu.edu.ph`;
    const dupAttemptEmail = `schoolid.attempt.${Date.now()}@wmsu.edu.ph`;
    try {
      await createUser({
        firstName: 'Owner',
        lastName: 'Student',
        email: dupOwnerEmail,
        schoolId: '2025-77777',
        passwordHash: await hashPassword('ValidPassword123!'),
        role: 'school_user',
        isVerified: true,
      });

      const regRes = createMockRes();
      await register(
        {
          body: {
            firstName: 'Second',
            lastName: 'Student',
            email: dupAttemptEmail,
            schoolId: '202577777',
            password: 'ValidPassword123!',
          },
        } as any,
        regRes as any,
      );
      assert.equal(regRes.statusCode, 409);
      assert.equal(regRes.body.message, 'An account with this School ID already exists.');
    } finally {
      await pool.query('DELETE FROM pending_registration WHERE LOWER(email) = $1', [dupAttemptEmail]);
      await pool.query('DELETE FROM "user" WHERE LOWER(email) IN ($1, $2)', [dupOwnerEmail, dupAttemptEmail]);
    }
  });
});

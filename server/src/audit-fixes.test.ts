import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { app } from './index';
import { pool } from './config/db';
import { migrate } from './db/migrate';
import { seed } from './db/seed';
import { createUser } from './repositories/user.repository';
import { hashPassword } from './utils/password';

let server: http.Server;
let baseUrl: string;

const RUN_ID = Date.now();
const PASS = 'AuditPass123!';
const ADMIN1_EMAIL = `audit.admin1.${RUN_ID}@foundit.local`;
const ADMIN2_EMAIL = `audit.admin2.${RUN_ID}@foundit.local`;
const STAFF_EMAIL = `audit.staff.${RUN_ID}@foundit.local`;
const USER_EMAIL = `audit.user.${RUN_ID}@wmsu.edu.ph`;

const createdUserIds: string[] = [];
const createdItemIds: string[] = [];

async function api<T = Record<string, unknown>>(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; rawBody?: string; cookies?: string[] } = {},
): Promise<{ status: number; data: T; cookies: string[] }> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined || opts.rawBody !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (opts.cookies?.length) headers.Cookie = opts.cookies.join('; ');

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: opts.rawBody !== undefined ? opts.rawBody : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const setCookies =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const raw = await res.text();
  let data: unknown = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = { raw };
  }
  return { status: res.status, data: data as T, cookies: setCookies };
}

async function login(email: string) {
  const res = await api<{ accessToken: string; user: { id: string } }>('POST', '/api/auth/login', {
    body: { email, password: PASS },
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const refreshCookie = res.cookies
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith('refreshToken='));
  return { token: res.data.accessToken, userId: res.data.user.id, cookie: refreshCookie! };
}

describe('Audit Fixes Regression Suite', () => {
  let categoryId: string;

  before(async () => {
    await migrate();
    await seed();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const pwHash = await hashPassword(PASS);
    for (const u of [
      { firstName: 'Audit', lastName: 'Admin1', email: ADMIN1_EMAIL, role: 'admin' as const },
      { firstName: 'Audit', lastName: 'Admin2', email: ADMIN2_EMAIL, role: 'admin' as const },
      { firstName: 'Audit', lastName: 'Staff', email: STAFF_EMAIL, role: 'staff' as const },
      {
        firstName: 'Audit',
        lastName: 'Student',
        email: USER_EMAIL,
        schoolId: `2025-${String(RUN_ID).slice(-5)}`,
        role: 'school_user' as const,
      },
    ]) {
      const created = await createUser({ ...u, passwordHash: pwHash, isVerified: true });
      createdUserIds.push(created.id);
    }

    const { rows } = await pool.query<{ id: string }>(
      `SELECT id FROM category WHERE is_active = TRUE LIMIT 1`,
    );
    categoryId = rows[0].id;
  });

  after(async () => {
    if (createdItemIds.length > 0) {
      await pool.query(
        `DELETE FROM report WHERE id IN (SELECT report_id FROM item WHERE id = ANY($1::uuid[]))`,
        [createdItemIds],
      );
    }
    if (createdUserIds.length > 0) {
      await pool.query(`DELETE FROM "user" WHERE id = ANY($1::uuid[])`, [createdUserIds]);
    }
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  });

  it('prevents self-deadlock when demoting, deactivating, or deleting another active admin (#1)', async () => {
    const admin1 = await login(ADMIN1_EMAIL);
    const admin2Id = createdUserIds[1];

    // Demote admin2 to staff — previously deadlocked forever
    const demote = await api('PATCH', `/api/users/${admin2Id}/role`, {
      token: admin1.token,
      body: { role: 'staff' },
    });
    assert.equal(demote.status, 200);

    // Promoting back to admin is disallowed
    const promote = await api('PATCH', `/api/users/${admin2Id}/role`, {
      token: admin1.token,
      body: { role: 'admin' },
    });
    assert.equal(promote.status, 403);

    // Restore admin2 role directly in DB so deactivate test exercises admin deactivation
    await pool.query(`UPDATE "user" SET role = 'admin' WHERE id = $1`, [admin2Id]);

    const deactivate = await api('PATCH', `/api/users/${admin2Id}/status`, {
      token: admin1.token,
      body: { isActive: false },
    });
    assert.equal(deactivate.status, 200);

    // Reactivate for cleanup
    await api('PATCH', `/api/users/${admin2Id}/status`, {
      token: admin1.token,
      body: { isActive: true },
    });
  });

  it('blocks staff from approving their own claim request (#2) and supports GET /api/claims/admin/:id (#16)', async () => {
    const student = await login(USER_EMAIL);
    const staff = await login(STAFF_EMAIL);

    // Student posts a found item
    const itemRes = await api<{ item: { id: string } }>('POST', '/api/items', {
      token: student.token,
      body: {
        reportType: 'found',
        name: 'Audit Self-Approval Test Watch',
        description: 'Found silver wristwatch near library stairs.',
        itemDate: '2026-12-01',
        itemTime: '10:00',
        categoryId,
        building: 'Library',
        location: 'Main stairs',
      },
    });
    assert.equal(itemRes.status, 201);
    const itemId = itemRes.data.item.id;
    createdItemIds.push(itemId);

    // Staff marks OSA received
    const osa = await api('PATCH', `/api/items/${itemId}/osa-receipt`, {
      token: staff.token,
      body: { receivedByOsa: true },
    });
    assert.equal(osa.status, 200);

    // Staff submits a claim on the student's found item
    const claimRes = await api<{ claim: { id: string } }>('POST', '/api/claims', {
      token: staff.token,
      body: {
        itemId,
        claimantTitle: 'My silver wristwatch',
        dateLost: '2026-12-01',
        timeLost: '09:30',
        location: 'Library stairs',
        importantDetails: 'Engraved initials on the back.',
      },
    });
    assert.equal(claimRes.status, 201);
    const claimId = claimRes.data.claim.id;

    // Single-record admin endpoint returns the claim with itemReportType
    const single = await api<{ claim: { id: string; itemReportType: string } }>(
      'GET',
      `/api/claims/admin/${claimId}`,
      { token: staff.token },
    );
    assert.equal(single.status, 200);
    assert.equal(single.data.claim.id, claimId);
    assert.equal(single.data.claim.itemReportType, 'found');

    // Staff attempts to approve their OWN claim -> must be 403
    const selfApprove = await api('PATCH', `/api/claims/admin/${claimId}/status`, {
      token: staff.token,
      body: { status: 'approved', instructions: 'Pick up at OSA desk.' },
    });
    assert.equal(selfApprove.status, 403);
  });

  it('blocks school_user from injecting unknown buildings into building table (#3)', async () => {
    const student = await login(USER_EMAIL);
    const fakeBuilding = `Fake Building ${RUN_ID}`;
    const res = await api('POST', '/api/items', {
      token: student.token,
      body: {
        reportType: 'lost',
        name: 'Audit Building Injection Test',
        description: 'Testing building validation.',
        itemDate: '2026-12-01',
        categoryId,
        building: fakeBuilding,
        location: 'Room 101',
      },
    });
    assert.equal(res.status, 400);

    const { rows } = await pool.query(`SELECT 1 FROM building WHERE name = $1`, [fakeBuilding]);
    assert.equal(rows.length, 0);
  });

  it('invalidates pre-rotation grace-window token after logout (#8)', async () => {
    const session = await login(USER_EMAIL);
    const rotated = await api<{ accessToken: string }>('POST', '/api/auth/refresh', {
      cookies: [session.cookie],
    });
    assert.equal(rotated.status, 200);
    const newCookie = rotated.cookies
      .map((c) => c.split(';')[0])
      .find((c) => c.startsWith('refreshToken='))!;

    // Logout using the new cookie
    const out = await api('POST', '/api/auth/logout', { cookies: [newCookie] });
    assert.equal(out.status, 200);

    // Replaying the old (pre-rotation) cookie within 25s must be rejected
    const replay = await api('POST', '/api/auth/refresh', { cookies: [session.cookie] });
    assert.equal(replay.status, 401);

    // Existing access token minted before logout must also be immediately rejected
    const accessAfterLogout = await api('GET', '/api/auth/me', { token: rotated.data.accessToken });
    assert.equal(accessAfterLogout.status, 401);
  });

  it('clamps huge offset (#43), maps malformed JSON to 400 (#46), hides UUID existence (#47), validates audit-log entity (#27)', async () => {
    const student = await login(USER_EMAIL);
    const staff = await login(STAFF_EMAIL);

    // #43: huge offset must not 500
    const offsetRes = await api('GET', '/api/items?offset=99999999999999999999');
    assert.equal(offsetRes.status, 200);

    // #46: malformed JSON must return 400, not 500
    const badJson = await api('POST', '/api/auth/login', { rawBody: '{bad-json' });
    assert.equal(badJson.status, 400);

    // #47: non-admin querying nonexistent UUID gets 403, not 404
    const probeUser = await api('GET', '/api/users/00000000-0000-4000-8000-000000000000', {
      token: student.token,
    });
    assert.equal(probeUser.status, 403);

    // #27: audit log important-details-view rejects non-UUID and nonexistent entity
    const badUuid = await api('POST', '/api/audit-logs/important-details-view', {
      token: staff.token,
      body: { entityType: 'item', entityId: 'not-a-uuid', itemTitle: 'Fake' },
    });
    assert.equal(badUuid.status, 400);

    const missingEntity = await api('POST', '/api/audit-logs/important-details-view', {
      token: staff.token,
      body: {
        entityType: 'item',
        entityId: '00000000-0000-4000-8000-000000000000',
        itemTitle: 'Fake',
      },
    });
    assert.equal(missingEntity.status, 404);
  });

  it('blocks promoting suspended school user until suspension is lifted (#30)', async () => {
    const admin1 = await login(ADMIN1_EMAIL);
    const staffId = createdUserIds[2];

    // Demote to school_user so we can test promoting to staff
    const demoteToUser = await api('PATCH', `/api/users/${staffId}/role`, {
      token: admin1.token,
      body: { role: 'school_user' },
    });
    assert.equal(demoteToUser.status, 200);

    const suspend = await api('PATCH', `/api/users/${staffId}/suspend`, {
      token: admin1.token,
      body: { suspended: true, durationDays: 7, reason: 'Audit test suspension' },
    });
    assert.equal(suspend.status, 200);

    const promoteWhileSuspended = await api<{ message: string }>(
      'PATCH',
      `/api/users/${staffId}/role`,
      {
        token: admin1.token,
        body: { role: 'staff' },
      },
    );
    assert.equal(promoteWhileSuspended.status, 400);
    assert.match(promoteWhileSuspended.data.message, /suspended accounts cannot be promoted/i);

    const lift = await api('PATCH', `/api/users/${staffId}/suspend`, {
      token: admin1.token,
      body: { suspended: false },
    });
    assert.equal(lift.status, 200);

    const promote = await api<{ user: { suspendedUntil: string | null } }>(
      'PATCH',
      `/api/users/${staffId}/role`,
      {
        token: admin1.token,
        body: { role: 'staff' },
      },
    );
    assert.equal(promote.status, 200);
    assert.equal(promote.data.user.suspendedUntil, null);
  });

  it('excludes suspended school users from walk-in lookups, walk-in claims, and walk-in returns', async () => {
    const admin1 = await login(ADMIN1_EMAIL);
    const staff = await login(STAFF_EMAIL);
    const user = await login(USER_EMAIL);

    // Assign a deterministic schoolId to the audit school_user
    const testSchoolId = `2026-${String(RUN_ID).slice(-5)}`;
    await pool.query(`UPDATE "user" SET school_id = $1 WHERE id = $2`, [testSchoolId, user.userId]);

    // Create a Found item (staff desk post) and Lost item (staff desk post)
    const foundRes = await api<{ item: { id: string } }>('POST', '/api/items', {
      token: staff.token,
      body: {
        reportType: 'found',
        name: 'Suspended Walk-In Found Test',
        description: 'Testing walk-in claim guard against suspended school users.',
        itemDate: '2026-04-01',
        categoryId,
        postedAsStaff: true,
      },
    });
    assert.equal(foundRes.status, 201);
    createdItemIds.push(foundRes.data.item.id);

    const lostRes = await api<{ item: { id: string } }>('POST', '/api/items', {
      token: staff.token,
      body: {
        reportType: 'lost',
        name: 'Suspended Walk-In Lost Test',
        description: 'Testing walk-in return guard against suspended school users.',
        itemDate: '2026-04-01',
        categoryId,
        postedAsStaff: true,
      },
    });
    assert.equal(lostRes.status, 201);
    createdItemIds.push(lostRes.data.item.id);

    // Suspend the school_user
    const suspendRes = await api('PATCH', `/api/users/${user.userId}/suspend`, {
      token: admin1.token,
      body: { suspended: true, durationDays: 1, reason: 'Walk-in suspension test' },
    });
    assert.equal(suspendRes.status, 200);

    try {
      const lookupById = await api<{ exists: boolean }>(
        'GET',
        `/api/claims/admin/school-users?schoolId=${encodeURIComponent(testSchoolId)}`,
        { token: staff.token },
      );
      assert.equal(lookupById.status, 200);
      assert.equal(lookupById.data.exists, false);

      const searchById = await api<{ users: Array<{ id: string }> }>(
        'GET',
        `/api/claims/admin/school-users?search=${encodeURIComponent(testSchoolId)}`,
        { token: staff.token },
      );
      assert.equal(searchById.status, 200);
      assert.equal(searchById.data.users.some((u) => u.id === user.userId), false);

      const walkInClaim = await api('POST', '/api/claims/admin/walk-in', {
        token: staff.token,
        body: {
          itemId: foundRes.data.item.id,
          mode: 'account',
          userId: user.userId,
          notes: 'Should be blocked while suspended',
        },
      });
      assert.equal(walkInClaim.status, 400);

      const walkInReturn = await api('POST', '/api/returns/admin/walk-in', {
        token: staff.token,
        body: {
          itemId: lostRes.data.item.id,
          mode: 'account',
          userId: user.userId,
          claimantTitle: 'Suspended Walk-In Lost Test',
          dateLost: '2026-04-02',
          timeLost: '10:00',
          location: 'Library',
          details: 'Found it',
          importantDetails: 'Secret mark',
          approvalInstructions: 'Pick up at OSA',
        },
      });
      assert.equal(walkInReturn.status, 400);
    } finally {
      await api('PATCH', `/api/users/${user.userId}/suspend`, {
        token: admin1.token,
        body: { suspended: false },
      });
    }
  });

  it('does not create spurious audit logs on no-op user status, unsuspend, or OSA receipt calls', async () => {
    const admin1 = await login(ADMIN1_EMAIL);
    const staff = await login(STAFF_EMAIL);
    const user = await login(USER_EMAIL);

    const beforeStatus = await api<{ logs: Array<{ id: string }> }>('GET', '/api/audit-logs?limit=1', {
      token: admin1.token,
    });
    const noopActive = await api('PATCH', `/api/users/${user.userId}/status`, {
      token: admin1.token,
      body: { isActive: true },
    });
    assert.equal(noopActive.status, 200);
    const afterStatus = await api<{ logs: Array<{ id: string }> }>('GET', '/api/audit-logs?limit=1', {
      token: admin1.token,
    });
    assert.equal(afterStatus.data.logs[0]?.id, beforeStatus.data.logs[0]?.id);

    const noopUnsuspend = await api('PATCH', `/api/users/${user.userId}/suspend`, {
      token: admin1.token,
      body: { suspended: false },
    });
    assert.equal(noopUnsuspend.status, 200);
    const afterUnsuspend = await api<{ logs: Array<{ id: string }> }>('GET', '/api/audit-logs?limit=1', {
      token: admin1.token,
    });
    assert.equal(afterUnsuspend.data.logs[0]?.id, beforeStatus.data.logs[0]?.id);

    // No-op OSA receipt toggle on a found item already marked receivedByOsa=true
    const itemRes = await api<{ item: { id: string } }>('POST', '/api/items', {
      token: staff.token,
      body: {
        reportType: 'found',
        name: 'No-op OSA Audit Check',
        description: 'Found item to verify no-op OSA receipt does not duplicate audit logs.',
        itemDate: '2026-04-01',
        categoryId,
        postedAsStaff: true,
      },
    });
    assert.equal(itemRes.status, 201);
    createdItemIds.push(itemRes.data.item.id);

    const beforeOsa = await api<{ logs: Array<{ id: string }> }>('GET', '/api/audit-logs?limit=1', {
      token: admin1.token,
    });
    const noopOsa = await api('PATCH', `/api/items/${itemRes.data.item.id}/osa-receipt`, {
      token: staff.token,
      body: { receivedByOsa: true },
    });
    assert.equal(noopOsa.status, 200);
    const afterOsa = await api<{ logs: Array<{ id: string }> }>('GET', '/api/audit-logs?limit=1', {
      token: admin1.token,
    });
    assert.equal(afterOsa.data.logs[0]?.id, beforeOsa.data.logs[0]?.id);
  });

  it('allows school_user to update only own name and password via /api/auth/profile and /api/auth/password', async () => {
    const otherDevice = await login(USER_EMAIL);
    const currentDevice = await login(USER_EMAIL);

    // Rejects unknown/immutable fields like email or schoolId
    const badExtra = await api('PATCH', '/api/auth/profile', {
      token: currentDevice.token,
      body: { firstName: 'Vaughn', lastName: 'Evangelista', email: 'hacked@wmsu.edu.ph' },
    });
    assert.equal(badExtra.status, 400);

    // Updates firstName + middleInitial + lastName
    const updateName = await api<{
      user: { name: string; firstName: string; lastName: string };
    }>('PATCH', '/api/auth/profile', {
      token: currentDevice.token,
      body: { firstName: 'Maria', middleInitial: 'c', lastName: 'Santos' },
    });
    assert.equal(updateName.status, 200);
    assert.equal(updateName.data.user.firstName, 'Maria C.');
    assert.equal(updateName.data.user.lastName, 'Santos');
    assert.equal(updateName.data.user.name, 'Maria C. Santos');

    // Wrong current password -> 403
    const wrongCurrent = await api('PATCH', '/api/auth/password', {
      token: currentDevice.token,
      body: { currentPassword: 'WrongPassword1!', newPassword: 'NewPassword99!' },
    });
    assert.equal(wrongCurrent.status, 403);

    // Same password -> 400
    const samePw = await api('PATCH', '/api/auth/password', {
      token: currentDevice.token,
      body: { currentPassword: PASS, newPassword: PASS },
    });
    assert.equal(samePw.status, 400);

    // Valid password change -> 200, refreshes current session, revokes other device
    const newPassword = 'UpdatedUserPass99!';
    const changed = await api<{ accessToken: string; user: { id: string } }>(
      'PATCH',
      '/api/auth/password',
      {
        token: currentDevice.token,
        body: { currentPassword: PASS, newPassword },
      },
    );
    assert.equal(changed.status, 200);
    assert.ok(changed.data.accessToken);

    // Current device's fresh access token works immediately
    const meNew = await api('GET', '/api/auth/me', { token: changed.data.accessToken });
    assert.equal(meNew.status, 200);

    // Other device's old access & refresh tokens are immediately revoked
    const otherMe = await api('GET', '/api/auth/me', { token: otherDevice.token });
    assert.equal(otherMe.status, 401);
    const otherRefresh = await api('POST', '/api/auth/refresh', { cookies: [otherDevice.cookie] });
    assert.equal(otherRefresh.status, 401);

    // Old password rejected, new password accepted
    const oldLogin = await api('POST', '/api/auth/login', {
      body: { email: USER_EMAIL, password: PASS },
    });
    assert.equal(oldLogin.status, 401);
    const newLogin = await api('POST', '/api/auth/login', {
      body: { email: USER_EMAIL, password: newPassword },
    });
    assert.equal(newLogin.status, 200);
  });
});

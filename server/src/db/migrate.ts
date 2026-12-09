import { pool } from "../config/db";
import { assertMailConfigured } from "../utils/mailer";
import { isDriveConfigured, uploadFileToDrive } from "../utils/google-drive";
import { fetchRemoteImageBuffer, generateBlurredImage } from "../utils/image-blur";

const MIGRATE_LOCK_KEY = 4207719;

/**
 * Code-first schema for PostgreSQL (singular table names) — fresh install.
 * Creates every table/index if missing. No upgrade/alter steps: pre-production,
 * the migration path for schema changes is wipe + re-run.
 */
export async function migrate(): Promise<void> {
  assertMailConfigured();
  const lockClient = await pool.connect();
  await lockClient.query('SELECT pg_advisory_lock($1)', [MIGRATE_LOCK_KEY]);
  try {
    await pool.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS "user" (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      first_name VARCHAR(50) NOT NULL,
      last_name VARCHAR(50) NOT NULL,
      email VARCHAR(255) NOT NULL,
      school_id VARCHAR(30),
      password_hash TEXT NOT NULL,
      role VARCHAR(20) NOT NULL DEFAULT 'school_user'
        CHECK (role IN ('school_user', 'staff', 'admin')),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      is_verified BOOLEAN NOT NULL DEFAULT FALSE,
      is_student BOOLEAN NOT NULL DEFAULT TRUE,
      is_admin BOOLEAN NOT NULL DEFAULT FALSE,
      has_seen_tutorial BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT user_flags_check CHECK (NOT (is_student AND is_admin))
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refresh_token (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_otp (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      otp_hash TEXT NOT NULL,
      purpose VARCHAR(20) NOT NULL DEFAULT 'verify_email'
        CHECK (purpose IN ('verify_email', 'reset_password')),
      expires_at TIMESTAMPTZ NOT NULL,
      consumed BOOLEAN NOT NULL DEFAULT FALSE,
      attempts INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS building (
      building_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name VARCHAR(100) NOT NULL UNIQUE,
      is_active BOOLEAN NOT NULL DEFAULT TRUE
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS location (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      building_id UUID REFERENCES building(building_id) ON DELETE CASCADE,
      description TEXT NOT NULL
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS category (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name VARCHAR(50) NOT NULL UNIQUE,
      is_active BOOLEAN NOT NULL DEFAULT TRUE
    );
  `);

  // report is the parent of item: who reported, where, when.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS report (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      location_id UUID REFERENCES location(id) ON DELETE RESTRICT,
      report_type VARCHAR(10) NOT NULL
        CHECK (report_type IN ('lost', 'found')),
      date DATE NOT NULL,
      time TIME,
      important_details TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS item (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      report_id UUID NOT NULL REFERENCES report(id) ON DELETE CASCADE,
      category_id UUID NOT NULL REFERENCES category(id) ON DELETE RESTRICT,
      name VARCHAR(100) NOT NULL,
      description TEXT NOT NULL,
      primary_color VARCHAR(50),
      custom_category VARCHAR(80),
      received_by_osa BOOLEAN NOT NULL DEFAULT FALSE,
      last_finder_reminder_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS image (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      image_url TEXT NOT NULL,
      item_id UUID NOT NULL REFERENCES item(id) ON DELETE CASCADE
    );
  `);

  // claim/return asks on an item; status tracks the request lifecycle.
  // evidence is a JSON array of uploaded photo URLs.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS request (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      item_id UUID NOT NULL REFERENCES item(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      kind VARCHAR(20) NOT NULL
        CHECK (kind IN ('claim', 'return')),
      status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'claimed', 'returned', 'rejected')),
      evidence TEXT,
      claimant_title VARCHAR(100),
      primary_color VARCHAR(50),
      building VARCHAR(100),
      date_lost DATE,
      time_lost TIME,
      location_lost TEXT,
      details TEXT,
      important_details TEXT,
      received_by_osa BOOLEAN NOT NULL DEFAULT FALSE,
      published_item_id UUID REFERENCES item(id) ON DELETE SET NULL,
      rejection_reason TEXT,
      approval_instructions TEXT,
      last_finder_reminder_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // Per-user notifications are persisted independently of their source item
  // and request so deleting either does not erase notification history.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS notification (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      item_id UUID REFERENCES item(id) ON DELETE SET NULL,
      request_id UUID REFERENCES request(id) ON DELETE SET NULL,
      kind VARCHAR(10) NOT NULL CHECK (kind IN ('claim', 'return', 'item', 'flag', 'account')),
      event VARCHAR(20) NOT NULL
        CHECK (event IN ('submitted', 'approved', 'rejected', 'claimed', 'returned', 'deleted', 'flagged', 'published', 'received', 'updated', 'expiring')),
      audience VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (audience IN ('user', 'admin')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS item_flag (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      item_id UUID NOT NULL REFERENCES item(id) ON DELETE CASCADE,
      reporter_id UUID NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      reason TEXT NOT NULL CHECK (char_length(trim(reason)) > 0),
      dismissed_at TIMESTAMPTZ,
      dismissed_by UUID REFERENCES "user"(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      actor_id UUID REFERENCES "user"(id) ON DELETE SET NULL,
      actor_name VARCHAR(120) NOT NULL,
      actor_role VARCHAR(20) NOT NULL CHECK (actor_role IN ('staff', 'admin')),
      action VARCHAR(20) NOT NULL
        CHECK (action IN ('approved', 'rejected', 'claimed', 'returned', 'published', 'deleted', 'created', 'updated', 'viewed')),
      entity_type VARCHAR(20) NOT NULL
        CHECK (entity_type IN ('item', 'claim', 'return', 'user', 'category', 'building')),
      entity_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_user_email_lower ON "user" (LOWER(email));
    CREATE INDEX IF NOT EXISTS idx_user_role ON "user"(role);
    CREATE INDEX IF NOT EXISTS idx_refresh_token_user_id ON refresh_token(user_id);
    CREATE INDEX IF NOT EXISTS idx_email_otp_user_id ON email_otp(user_id);
    CREATE INDEX IF NOT EXISTS idx_location_building_id ON location(building_id);
    CREATE INDEX IF NOT EXISTS idx_report_user_id ON report(user_id);
    CREATE INDEX IF NOT EXISTS idx_report_location_id ON report(location_id);
    CREATE INDEX IF NOT EXISTS idx_item_report_id ON item(report_id);
    CREATE INDEX IF NOT EXISTS idx_item_category_id ON item(category_id);
    CREATE INDEX IF NOT EXISTS idx_image_item_id ON image(item_id);
    CREATE INDEX IF NOT EXISTS idx_request_item_id ON request(item_id);
    CREATE INDEX IF NOT EXISTS idx_request_user_id ON request(user_id);
    CREATE INDEX IF NOT EXISTS idx_notification_user_id ON notification(user_id);
    CREATE INDEX IF NOT EXISTS idx_notification_user_created_id
      ON notification(user_id, created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_notification_user_unread
      ON notification(user_id)
      WHERE is_read = FALSE;
    CREATE INDEX IF NOT EXISTS idx_item_flag_item_id ON item_flag(item_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_item_flag_open_unique
      ON item_flag(item_id, reporter_id)
      WHERE dismissed_at IS NULL;
    CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at DESC);
  `);

  // One-time idempotent role rename migration: admin -> staff, super_admin -> admin
  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = '"user"'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%super_admin%'
      ) THEN
        EXECUTE (
          SELECT string_agg('ALTER TABLE "user" DROP CONSTRAINT ' || quote_ident(conname) || ';', ' ')
          FROM pg_constraint
          WHERE conrelid = '"user"'::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) LIKE '%super_admin%'
        );

        UPDATE "user" SET role = 'staff' WHERE role = 'admin';
        UPDATE "user" SET role = 'admin' WHERE role = 'super_admin';

        ALTER TABLE "user" ADD CONSTRAINT user_role_check
          CHECK (role IN ('school_user', 'staff', 'admin'));
      END IF;

      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'audit_log'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%super_admin%'
      ) THEN
        EXECUTE (
          SELECT string_agg('ALTER TABLE audit_log DROP CONSTRAINT ' || quote_ident(conname) || ';', ' ')
          FROM pg_constraint
          WHERE conrelid = 'audit_log'::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) LIKE '%super_admin%'
        );

        UPDATE audit_log SET actor_role = 'admin' WHERE actor_role = 'super_admin';

        ALTER TABLE audit_log ADD CONSTRAINT audit_log_actor_role_check
          CHECK (actor_role IN ('staff', 'admin'));
      END IF;

      -- Ensure audit_log allows both 'staff' and 'admin' actor_role
      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'audit_log'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%actor_role%'
          AND pg_get_constraintdef(oid) NOT LIKE '%staff%'
      ) THEN
        EXECUTE (
          SELECT string_agg('ALTER TABLE audit_log DROP CONSTRAINT ' || quote_ident(conname) || ';', ' ')
          FROM pg_constraint
          WHERE conrelid = 'audit_log'::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) LIKE '%actor_role%'
            AND pg_get_constraintdef(oid) NOT LIKE '%staff%'
        );

        ALTER TABLE audit_log ADD CONSTRAINT audit_log_actor_role_check
          CHECK (actor_role IN ('staff', 'admin'));
      END IF;

      -- Ensure audit_log allows 'viewed' in action CHECK constraint
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'audit_log'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%viewed%'
      ) THEN
        EXECUTE (
          SELECT COALESCE(
            string_agg('ALTER TABLE audit_log DROP CONSTRAINT ' || quote_ident(conname) || ';', ' '),
            'SELECT 1'
          )
          FROM pg_constraint
          WHERE conrelid = 'audit_log'::regclass
            AND contype = 'c'
            AND pg_get_constraintdef(oid) LIKE '%action%'
        );
        ALTER TABLE audit_log ADD CONSTRAINT audit_log_action_check
          CHECK (action IN ('approved', 'rejected', 'claimed', 'returned', 'published', 'deleted', 'created', 'updated', 'viewed'));
      END IF;
    END $$;

    ALTER TABLE request ADD COLUMN IF NOT EXISTS released_by UUID REFERENCES "user"(id) ON DELETE SET NULL;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS released_at TIMESTAMPTZ;
    ALTER TABLE request ALTER COLUMN user_id DROP NOT NULL;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS is_walkin BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS walkin_name VARCHAR(120);
    ALTER TABLE request ADD COLUMN IF NOT EXISTS walkin_school_id VARCHAR(30);
    ALTER TABLE request ADD COLUMN IF NOT EXISTS walkin_contact VARCHAR(120);
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'request'::regclass
          AND conname = 'request_claimant_identity_check'
      ) THEN
        ALTER TABLE request ADD CONSTRAINT request_claimant_identity_check
          CHECK (user_id IS NOT NULL OR (is_walkin = TRUE AND char_length(trim(COALESCE(walkin_name, ''))) > 0));
      END IF;
    END $$;
  `);

  await pool.query(`
    DO $$
    DECLARE
      c RECORD;
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'notification'::regclass
          AND conname = 'notification_kind_check'
          AND pg_get_constraintdef(oid) LIKE '%account%'
      ) OR NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'notification'::regclass
          AND conname = 'notification_event_check'
          AND pg_get_constraintdef(oid) LIKE '%expiring%'
      ) THEN
        FOR c IN
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'notification'::regclass
            AND contype = 'c'
            AND conname IN ('notification_kind_check', 'notification_event_check')
        LOOP
          EXECUTE format('ALTER TABLE notification DROP CONSTRAINT IF EXISTS %I', c.conname);
        END LOOP;
        ALTER TABLE notification
          ADD CONSTRAINT notification_kind_check CHECK (kind IN ('claim', 'return', 'item', 'flag', 'account')),
          ADD CONSTRAINT notification_event_check CHECK (event IN ('submitted', 'approved', 'rejected', 'claimed', 'returned', 'deleted', 'flagged', 'published', 'received', 'updated', 'expiring'));
      END IF;
    END $$;

    ALTER TABLE notification
      ADD COLUMN IF NOT EXISTS audience VARCHAR(10) NOT NULL DEFAULT 'user';

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'notification'::regclass
          AND conname = 'notification_audience_check'
      ) THEN
        ALTER TABLE notification
          ADD CONSTRAINT notification_audience_check CHECK (audience IN ('user', 'admin'));
      END IF;
    END $$;

    UPDATE notification
    SET audience = 'admin'
    WHERE audience = 'user'
      AND (
        kind = 'flag'
        OR (
          kind IN ('claim', 'return')
          AND event = 'submitted'
          AND title IN ('New claim request', 'New return request')
        )
      );

    CREATE INDEX IF NOT EXISTS idx_notification_user_audience_created
      ON notification(user_id, audience, created_at DESC, id DESC);
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_request_return_unique
      ON request(item_id, user_id)
      WHERE kind = 'return' AND status <> 'rejected';

    CREATE UNIQUE INDEX IF NOT EXISTS idx_request_claim_unique
      ON request(item_id, user_id)
      WHERE kind = 'claim' AND status <> 'rejected';

    CREATE UNIQUE INDEX IF NOT EXISTS idx_building_name_lower
      ON building (LOWER(name));

    CREATE UNIQUE INDEX IF NOT EXISTS idx_category_name_lower
      ON category (LOWER(name));
  `);

  await pool.query(`
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS verification_failed_attempts INT NOT NULL DEFAULT 0;
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS verification_locked_until TIMESTAMPTZ;
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS last_resend_at TIMESTAMPTZ;
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS resend_count_window INT NOT NULL DEFAULT 0;
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS school_id VARCHAR(30);
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS has_seen_tutorial BOOLEAN NOT NULL DEFAULT FALSE;

    ALTER TABLE email_otp ADD COLUMN IF NOT EXISTS purpose VARCHAR(20) NOT NULL DEFAULT 'verify_email';

    -- Staged sign-ups: details live here until the email OTP is verified, so an
    -- unverified (possibly squatted) email never occupies a row in "user".
    CREATE TABLE IF NOT EXISTS pending_registration (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email VARCHAR(255) NOT NULL,
      first_name VARCHAR(50) NOT NULL,
      last_name VARCHAR(50) NOT NULL,
      school_id VARCHAR(30) NOT NULL,
      password_hash TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      otp_expires_at TIMESTAMPTZ NOT NULL,
      otp_attempts INT NOT NULL DEFAULT 0,
      failed_attempts INT NOT NULL DEFAULT 0,
      locked_until TIMESTAMPTZ,
      last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      send_window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      send_count_window INT NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_registration_email
      ON pending_registration (LOWER(email));

    ALTER TABLE refresh_token ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;
    ALTER TABLE refresh_token ADD COLUMN IF NOT EXISTS revoked_reason VARCHAR(20);

    -- A report can name a location without picking a building.
    ALTER TABLE location ALTER COLUMN building_id DROP NOT NULL;

    ALTER TABLE image ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
    ALTER TABLE image ADD COLUMN IF NOT EXISTS blurred_image_url TEXT;
    ALTER TABLE item ADD COLUMN IF NOT EXISTS received_by_osa BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE item ADD COLUMN IF NOT EXISTS last_finder_reminder_at TIMESTAMPTZ;
    ALTER TABLE item ADD COLUMN IF NOT EXISTS expiry_warning_sent_at TIMESTAMPTZ;
    ALTER TABLE item ADD COLUMN IF NOT EXISTS custom_category VARCHAR(80);
    ALTER TABLE report ADD COLUMN IF NOT EXISTS posted_as_staff BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE report ADD COLUMN IF NOT EXISTS walkin_owner_name VARCHAR(100);
    ALTER TABLE report ADD COLUMN IF NOT EXISTS walkin_owner_school_id VARCHAR(30);
    ALTER TABLE report ADD COLUMN IF NOT EXISTS walkin_owner_contact VARCHAR(150);
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS suspended_until TIMESTAMPTZ;
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS suspension_reason TEXT;
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 0;
    ALTER TABLE category ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE building ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

    -- Claim form details stored on the request row.
    ALTER TABLE request ADD COLUMN IF NOT EXISTS claimant_title VARCHAR(100);
    ALTER TABLE request ADD COLUMN IF NOT EXISTS primary_color VARCHAR(50);
    ALTER TABLE request ADD COLUMN IF NOT EXISTS building VARCHAR(100);
    ALTER TABLE request ADD COLUMN IF NOT EXISTS date_lost DATE;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS time_lost TIME;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS location_lost TEXT;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS details TEXT;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS important_details TEXT;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS received_by_osa BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS published_item_id UUID REFERENCES item(id) ON DELETE SET NULL;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS approval_instructions TEXT;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS last_finder_reminder_at TIMESTAMPTZ;
    ALTER TABLE request ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES "user"(id) ON DELETE SET NULL;

    -- Performance indexes for hot queries, pagination, foreign keys, and cleanup jobs.
    CREATE INDEX IF NOT EXISTS idx_item_created_id ON item(created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_item_unsurrendered_created ON item(created_at) WHERE received_by_osa = FALSE;
    CREATE INDEX IF NOT EXISTS idx_request_item_kind_status ON request(item_id, kind, status);
    CREATE INDEX IF NOT EXISTS idx_request_kind_created_id ON request(kind, created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_request_user_kind_created ON request(user_id, kind, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_request_released_by ON request(released_by) WHERE released_by IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_request_recorded_by ON request(recorded_by) WHERE recorded_by IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_request_published_item_id ON request(published_item_id) WHERE published_item_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_user_created_id ON "user"(created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_user_normalized_school_id
      ON "user"(REGEXP_REPLACE(LOWER(TRIM(school_id)), '[^a-z0-9]', '', 'g'))
      WHERE school_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_image_item_created ON image(item_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_report_type ON report(report_type);
    CREATE INDEX IF NOT EXISTS idx_email_otp_active_lookup
      ON email_otp(user_id, purpose, created_at DESC)
      WHERE consumed = FALSE;
    CREATE INDEX IF NOT EXISTS idx_email_otp_expires_at ON email_otp(expires_at);
    CREATE INDEX IF NOT EXISTS idx_refresh_token_expires_at ON refresh_token(expires_at);
    CREATE INDEX IF NOT EXISTS idx_pending_registration_created_at ON pending_registration(created_at);
    CREATE INDEX IF NOT EXISTS idx_notification_item_id ON notification(item_id) WHERE item_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_notification_request_id ON notification(request_id) WHERE request_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_item_flag_reporter_id ON item_flag(reporter_id);
    CREATE INDEX IF NOT EXISTS idx_item_flag_dismissed_by ON item_flag(dismissed_by) WHERE dismissed_by IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_audit_log_actor_id ON audit_log(actor_id);
    DROP INDEX IF EXISTS idx_notification_user_id;
  `);

  } finally {
    await lockClient
      .query('SELECT pg_advisory_unlock($1)', [MIGRATE_LOCK_KEY])
      .catch(() => {});
    lockClient.release();
  }
}

/**
 * Non-blocking background backfill for legacy found item images missing a blurred variant.
 * Runs asynchronously after server listen so slow remote URLs cannot hang startup.
 */
export async function backfillLegacyBlurredImages(): Promise<void> {
  if (!isDriveConfigured()) return;
  try {
    const { rows: unblurredFoundImages } = await pool.query<{
      id: string;
      image_url: string;
    }>(`
      SELECT img.id, img.image_url
      FROM image img
      JOIN item i ON i.id = img.item_id
      JOIN report r ON r.id = i.report_id
      WHERE r.report_type = 'found' AND img.blurred_image_url IS NULL
    `);

    for (const row of unblurredFoundImages) {
      try {
        const remoteBuffer = await fetchRemoteImageBuffer(row.image_url);
        const blurredBuffer = await generateBlurredImage(remoteBuffer);
        const uploaded = await uploadFileToDrive({
          name: `blurred-${Date.now()}-migrated.jpg`,
          mimeType: 'image/jpeg',
          content: blurredBuffer,
        });
        await pool.query(
          `UPDATE image SET blurred_image_url = $1 WHERE id = $2`,
          [uploaded.directUrl, row.id],
        );
      } catch (err) {
        console.warn(`[Migration] Could not backfill blurred image for image ${row.id}:`, err);
      }
    }
  } catch (err) {
    console.warn('[Migration] Error during blurred image backfill:', err);
  }
}

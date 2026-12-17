import postgres from "postgres";
import { randomBytes, scryptSync } from "node:crypto";
import { encryptAccountNumber } from "../accountNumbers.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");

const sql = postgres(connectionString, { ssl: "require", max: 1, prepare: false });

function hashSecret(secret: string, salt: string) {
  return scryptSync(secret, salt, 64).toString("hex");
}

const passwordSalt = randomBytes(16).toString("hex");
const pinSalt = randomBytes(16).toString("hex");

try {
  await sql.begin(async (tx) => {
    await tx`
      CREATE TABLE IF NOT EXISTS users (
        id text PRIMARY KEY,
        user_id text UNIQUE NOT NULL,
        email text UNIQUE NOT NULL,
        password_hash text NOT NULL,
        password_salt text NOT NULL,
        pin_hash text,
        pin_salt text,
        first_name text NOT NULL,
        last_name text NOT NULL,
        member_since text NOT NULL,
        phone_number text NOT NULL DEFAULT '',
        mailing_address text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    await tx`
      CREATE TABLE IF NOT EXISTS sessions (
        token text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL,
        pin_verified boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS pin_attempts integer NOT NULL DEFAULT 0`;
    await tx`ALTER TABLE sessions ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz`;

    await tx`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_restricted boolean NOT NULL DEFAULT false`;
    await tx`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number text NOT NULL DEFAULT ''`;
    await tx`ALTER TABLE users ADD COLUMN IF NOT EXISTS mailing_address text NOT NULL DEFAULT ''`;

    await tx`
      CREATE TABLE IF NOT EXISTS accounts (
        id text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        name text NOT NULL,
        account_kind text NOT NULL,
        dashboard_type text NOT NULL,
        masked_number text NOT NULL,
        account_number_ciphertext text,
        account_number_iv text,
        account_number_auth_tag text,
        balance_cents bigint NOT NULL DEFAULT 0,
        can_spend boolean NOT NULL DEFAULT false,
        routing_number text NOT NULL DEFAULT '091310615',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    // Full account numbers are encrypted at rest; legacy rows remain masked until
    // an authorized source provides their actual number.
    await tx`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS account_number_ciphertext text`;
    await tx`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS account_number_iv text`;
    await tx`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS account_number_auth_tag text`;

    // Existing account tables may already have this required column without a
    // default; preserve their data and let newer account-creation paths omit it.
    await tx`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS routing_number text NOT NULL DEFAULT '091310615'`;
    await tx`ALTER TABLE accounts ALTER COLUMN routing_number SET DEFAULT '091310615'`;
    await tx`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS is_locked boolean NOT NULL DEFAULT false`;

    await tx`
      CREATE TABLE IF NOT EXISTS ledger_adjustments (
        account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
        adjustment_cents bigint NOT NULL DEFAULT 0,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    await tx`
      CREATE TABLE IF NOT EXISTS transactions (
        id text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        name text NOT NULL,
        amount_cents bigint NOT NULL,
        transaction_date date NOT NULL,
        description text,
        category text,
        status text NOT NULL DEFAULT 'Posted',
        method text,
        reference text,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    // Existing deployments may have transactions tables created by earlier schema
    // versions. CREATE TABLE IF NOT EXISTS does not add newly introduced columns.
    await tx`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS description text`;
    await tx`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS category text`;
    await tx`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'Posted'`;
    await tx`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS method text`;
    await tx`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS reference text`;
    await tx`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb`;
    await tx`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now()`;

    await tx`
      CREATE TABLE IF NOT EXISTS scheduled_operations (
        id text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        kind text NOT NULL CHECK (kind IN ('transfer', 'pay')),
        source_account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        destination_account_id text REFERENCES accounts(id) ON DELETE CASCADE,
        amount_cents bigint NOT NULL CHECK (amount_cents > 0),
        payee text,
        memo text,
        frequency text NOT NULL CHECK (frequency IN ('Weekly', 'Monthly')),
        next_run_date date NOT NULL,
        reference text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (user_id, reference)
      )
    `;
    await tx`CREATE INDEX IF NOT EXISTS scheduled_operations_due_idx ON scheduled_operations (next_run_date, user_id)`;
    await tx`
      CREATE TABLE IF NOT EXISTS operation_requests (
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        request_reference text NOT NULL,
        fingerprint text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, request_reference)
      )
    `;

    await tx`
      CREATE TABLE IF NOT EXISTS transaction_disputes (
        id text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        transaction_id text NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
        reason text NOT NULL,
        details text NOT NULL,
        status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved', 'rejected')),
        resolution text,
        created_by text NOT NULL,
        updated_by text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`ALTER TABLE transaction_disputes ADD COLUMN IF NOT EXISTS refund_transaction_id text`;
    await tx`ALTER TABLE transaction_disputes ADD COLUMN IF NOT EXISTS refunded_at timestamptz`;
    await tx`CREATE INDEX IF NOT EXISTS transaction_disputes_status_idx ON transaction_disputes (status, updated_at DESC)`;

    await tx`
      CREATE TABLE IF NOT EXISTS cards (
        id text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        label text NOT NULL,
        product text NOT NULL,
        last4 text NOT NULL,
        network text NOT NULL,
        holder text NOT NULL,
        expires text NOT NULL,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    await tx`
      CREATE TABLE IF NOT EXISTS card_settings (
        card_id text PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
        settings jsonb NOT NULL DEFAULT '{}'::jsonb,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    await tx`
      CREATE TABLE IF NOT EXISTS platform_settings (
        setting_key text PRIMARY KEY,
        setting_value text NOT NULL DEFAULT '',
        updated_by text,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`INSERT INTO platform_settings (setting_key, setting_value) VALUES ('support_email', ''), ('support_phone', '') ON CONFLICT (setting_key) DO NOTHING`;

    await tx`
      CREATE TABLE IF NOT EXISTS product_controls (
        product_id text PRIMARY KEY,
        daily_limit_cents bigint NOT NULL DEFAULT 0,
        transfer_fee_cents bigint NOT NULL DEFAULT 0,
        updated_by text,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`
      INSERT INTO product_controls (product_id, daily_limit_cents, transfer_fee_cents)
      VALUES ('checking', 500000, 0), ('savings', 250000, 0), ('business', 5000000, 0)
      ON CONFLICT (product_id) DO NOTHING
    `;

    await tx`
      CREATE TABLE IF NOT EXISTS staff_members (
        id text PRIMARY KEY,
        name text NOT NULL,
        role text NOT NULL,
        active boolean NOT NULL DEFAULT true,
        email text,
        password_hash text,
        password_salt text,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    await tx`ALTER TABLE users ADD COLUMN IF NOT EXISTS created_by_staff_id text`;
    await tx`
      CREATE TABLE IF NOT EXISTS customer_staff_messages (
        id text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        staff_id text REFERENCES staff_members(id) ON DELETE SET NULL,
        staff_name text NOT NULL DEFAULT 'Staff',
        sender text NOT NULL CHECK (sender IN ('staff', 'customer')),
        body text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`ALTER TABLE customer_staff_messages ADD COLUMN IF NOT EXISTS staff_name text NOT NULL DEFAULT 'Staff'`;
    await tx`ALTER TABLE customer_staff_messages ALTER COLUMN staff_id DROP NOT NULL`;
    await tx`ALTER TABLE customer_staff_messages DROP CONSTRAINT IF EXISTS customer_staff_messages_staff_id_fkey`;
    await tx`ALTER TABLE customer_staff_messages ADD CONSTRAINT customer_staff_messages_staff_id_fkey FOREIGN KEY (staff_id) REFERENCES staff_members(id) ON DELETE SET NULL`;
    await tx`UPDATE customer_staff_messages m SET staff_name = s.name FROM staff_members s WHERE m.staff_id = s.id AND m.sender = 'staff' AND m.staff_name = 'Staff'`;
    await tx`CREATE INDEX IF NOT EXISTS customer_staff_messages_thread_idx ON customer_staff_messages (user_id, created_at)`;

    await tx`
      CREATE TABLE IF NOT EXISTS staff_sessions (
        token_hash text PRIMARY KEY,
        staff_id text NOT NULL REFERENCES staff_members(id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`CREATE INDEX IF NOT EXISTS staff_sessions_expiry_idx ON staff_sessions (expires_at)`;

    await tx`
      CREATE TABLE IF NOT EXISTS audit_entries (
        id text PRIMARY KEY,
        actor text NOT NULL,
        role text NOT NULL,
        action text NOT NULL,
        target text,
        detail text,
        occurred_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    // Keep older audit tables compatible with the fields queried by the staff console.
    await tx`ALTER TABLE audit_entries ADD COLUMN IF NOT EXISTS actor text NOT NULL DEFAULT 'system'`;
    await tx`ALTER TABLE audit_entries ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'system'`;
    await tx`ALTER TABLE audit_entries ADD COLUMN IF NOT EXISTS action text NOT NULL DEFAULT 'Legacy audit event'`;
    await tx`ALTER TABLE audit_entries ADD COLUMN IF NOT EXISTS target text`;
    await tx`ALTER TABLE audit_entries ADD COLUMN IF NOT EXISTS detail text`;
    await tx`ALTER TABLE audit_entries ADD COLUMN IF NOT EXISTS occurred_at timestamptz NOT NULL DEFAULT now()`;

    await tx`
      CREATE TABLE IF NOT EXISTS monitoring_cases (
        id text PRIMARY KEY,
        subject text NOT NULL,
        description text NOT NULL,
        severity text NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
        status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'escalated', 'dismissed')),
        assignee text,
        created_by text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS monitoring_case_notes (
        id text PRIMARY KEY,
        case_id text NOT NULL REFERENCES monitoring_cases(id),
        author text NOT NULL,
        body text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`CREATE INDEX IF NOT EXISTS monitoring_cases_updated_idx ON monitoring_cases (updated_at DESC)`;
    await tx`CREATE INDEX IF NOT EXISTS monitoring_case_notes_case_idx ON monitoring_case_notes (case_id, created_at)`;

    await tx`
      CREATE TABLE IF NOT EXISTS migration_runs (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    // Demo customer/staff records contain published sample credentials. Never seed
    // them as a side effect of a production migration; opt in only for local demos.
    if (process.env.BRAVERA_SEED_DEMO_DATA === "true" && process.env.NODE_ENV === "development") {
      await tx`
      INSERT INTO users (
        id, user_id, email, password_hash, password_salt,
        pin_hash, pin_salt, first_name, last_name, member_since
      ) VALUES (
        'user-justine', 'justine.carrillo', 'zjxiera10@example.com',
        ${hashSecret("bravera2024", passwordSalt)}, ${passwordSalt},
        ${hashSecret("1234", pinSalt)}, ${pinSalt},
        'Justine', 'Carrillo', '2019'
      )
      ON CONFLICT (user_id) DO NOTHING
    `;

    const accounts = [
      ["daily", "Daily", "deposit", "checking", "5944", "801005944", 360, true],
      ["money-mk", "Money MK 0001", "deposit", "checking", "3600", "802003600", 0, true],
    ] as const;

    for (const [id, name, kind, dashboardType, maskedNumber, fullNumber, balanceCents, canSpend] of accounts) {
      const encryptedNumber = encryptAccountNumber(fullNumber);
      const ciphertext = encryptedNumber?.accountNumberCiphertext ?? null;
      const iv = encryptedNumber?.accountNumberIv ?? null;
      const authTag = encryptedNumber?.accountNumberAuthTag ?? null;
      await tx`
        INSERT INTO accounts (
          id, user_id, name, account_kind, dashboard_type, masked_number,
          account_number_ciphertext, account_number_iv, account_number_auth_tag,
          balance_cents, can_spend
        ) VALUES (
          ${id}, 'justine.carrillo', ${name}, ${kind}, ${dashboardType}, ${maskedNumber},
          ${ciphertext}, ${iv}, ${authTag}, ${balanceCents}, ${canSpend}
        )
        ON CONFLICT (id) DO UPDATE SET
          account_number_ciphertext = COALESCE(accounts.account_number_ciphertext, EXCLUDED.account_number_ciphertext),
          account_number_iv = COALESCE(accounts.account_number_iv, EXCLUDED.account_number_iv),
          account_number_auth_tag = COALESCE(accounts.account_number_auth_tag, EXCLUDED.account_number_auth_tag)
      `;
      await tx`
        INSERT INTO ledger_adjustments (account_id, adjustment_cents)
        VALUES (${id}, 0)
        ON CONFLICT (account_id) DO NOTHING
      `;
    }

    const cards = [
      ["debit-daily", "daily", "Daily Debit Card", "Bravera Visa® Debit", "5944", "Visa Debit", "Justine Regina Carril", "09/28"],
    ] as const;

    for (const [id, accountId, label, product, last4, network, holder, expires] of cards) {
      await tx`
        INSERT INTO cards (
          id, user_id, account_id, label, product, last4, network, holder, expires
        ) VALUES (
          ${id}, 'justine.carrillo', ${accountId}, ${label}, ${product},
          ${last4}, ${network}, ${holder}, ${expires}
        )
        ON CONFLICT (id) DO NOTHING
      `;
      await tx`
        INSERT INTO card_settings (card_id, settings)
        VALUES (${id}, '{}'::jsonb)
        ON CONFLICT (card_id) DO NOTHING
      `;
    }

    await tx`
      INSERT INTO staff_members (id, name, email, role, active)
      VALUES ('staff-diana-super-admin', 'Diana Smith', 'dianasmith6525@gmail.com', 'super_admin', true)
      ON CONFLICT (id) DO NOTHING
    `;
    await tx`
      INSERT INTO staff_members (id, name, email, role, active)
      VALUES ('staff-justin-limited-admin', 'Administrator', 'j.ustinerc889@outlook.com', 'limited_admin', true)
      ON CONFLICT (id) DO NOTHING
    `;

    }

    await tx`
      INSERT INTO migration_runs (name)
      VALUES ('001_initial_banking_schema')
      ON CONFLICT (name) DO NOTHING
    `;
  });

  console.log("Banking schema and baseline product controls are ready.");
} finally {
  await sql.end({ timeout: 5 });
}

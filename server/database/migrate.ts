import postgres from "postgres";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");

const sql = postgres(connectionString, { ssl: "require", max: 1, prepare: false });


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
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_e164 text`;
    await tx`CREATE UNIQUE INDEX IF NOT EXISTS users_phone_e164_unique ON users (phone_e164) WHERE phone_e164 IS NOT NULL`;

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

    await tx`
      CREATE TABLE IF NOT EXISTS accounts (
        id text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        name text NOT NULL,
        account_kind text NOT NULL,
        dashboard_type text NOT NULL,
        masked_number text NOT NULL,
        balance_cents bigint NOT NULL DEFAULT 0,
        can_spend boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    await tx`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS is_locked boolean NOT NULL DEFAULT false`;
    await tx`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS account_number text`;
    await tx`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS routing_number text`;
    await tx`ALTER TABLE accounts ALTER COLUMN routing_number DROP NOT NULL`;
    await tx`ALTER TABLE accounts ALTER COLUMN account_number DROP NOT NULL`;
    await tx`ALTER TABLE accounts ALTER COLUMN routing_number SET NOT NULL`;
    await tx`CREATE UNIQUE INDEX IF NOT EXISTS accounts_account_number_unique ON accounts (account_number)`;

    await tx`
      CREATE TABLE IF NOT EXISTS ledger_adjustments (
        account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
        adjustment_cents bigint NOT NULL DEFAULT 0,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;

    await tx`
      CREATE TABLE IF NOT EXISTS customer_external_accounts (
        id text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        bank_name text NOT NULL,
        account_name text NOT NULL,
        account_type text NOT NULL CHECK (account_type IN ('checking', 'savings')),
        masked_account_number text NOT NULL,
        masked_routing_number text NOT NULL,
        balance_cents bigint NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (user_id, masked_account_number, masked_routing_number)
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
      CREATE TABLE IF NOT EXISTS account_display_preferences (
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        nickname text,
        display_online boolean NOT NULL DEFAULT true,
        display_activity boolean NOT NULL DEFAULT true,
        alerts_enabled boolean NOT NULL DEFAULT false,
        low_balance_threshold numeric(12,2) NOT NULL DEFAULT 0,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, account_id)
      )
    `;
    await tx`ALTER TABLE account_display_preferences ADD COLUMN IF NOT EXISTS alerts_enabled boolean NOT NULL DEFAULT false`;
    await tx`ALTER TABLE account_display_preferences ADD COLUMN IF NOT EXISTS low_balance_threshold numeric(12,2) NOT NULL DEFAULT 0`;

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
    await tx`DELETE FROM product_controls WHERE updated_by IS NULL AND (product_id, daily_limit_cents, transfer_fee_cents) IN (('checking', 500000, 0), ('savings', 250000, 0), ('business', 5000000, 0))`;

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
      CREATE TABLE IF NOT EXISTS zelle_contacts (
        id text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        name text NOT NULL,
        handle text NOT NULL,
        kind text NOT NULL CHECK (kind IN ('mobile', 'email')),
        enrolled boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await tx`CREATE UNIQUE INDEX IF NOT EXISTS zelle_contacts_user_handle_idx ON zelle_contacts (user_id, lower(handle))`;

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

    await tx`
      INSERT INTO migration_runs (name)
      VALUES ('001_initial_banking_schema')
      ON CONFLICT (name) DO NOTHING
    `;
  });

  console.log("Banking schema created; no sample customers or product data were inserted.");
} finally {
  await sql.end({ timeout: 5 });
}

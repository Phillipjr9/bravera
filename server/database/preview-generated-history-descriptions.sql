-- READ-ONLY preview for the one-time generated-history wording migration.
-- Run this first in the Neon SQL editor. It selects only rows tagged as simulated
-- staff-generated history, and only everyday event types on deposit/credit accounts.
-- It does not read customer profile fields or change any data.

WITH scoped AS (
  SELECT
    t.id,
    t.transaction_date,
    t.amount_cents,
    t.name AS old_name,
    t.description AS old_description,
    t.category,
    t.metadata->>'eventType' AS event_type,
    a.name AS account_name,
    a.account_kind,
    a.dashboard_type,
    cp.name AS counterparty_name,
    cp.account_kind AS counterparty_account_kind,
    cp.dashboard_type AS counterparty_dashboard_type,
    regexp_replace(t.name, ' · simulated$', '', 'i') AS base_name
  FROM public.transactions AS t
  JOIN public.accounts AS a ON a.id = t.account_id
  LEFT JOIN public.accounts AS cp
    ON cp.id = t.metadata->>'counterpartyAccountId'
  WHERE t.metadata->>'simulated' = 'true'
    AND t.metadata->>'generator' = 'staff-history-v1'
    AND t.metadata->>'eventType' IN (
      'card_purchase', 'card_refund', 'checking_purchase', 'payroll',
      'atm_withdrawal', 'cash_deposit', 'bill_payment', 'internal_transfer',
      'card_payment', 'savings_interest', 'savings_transfer_in', 'savings_withdrawal'
    )
    AND (
      (t.metadata->>'eventType' IN ('card_purchase', 'card_refund')
        AND a.account_kind = 'credit')
      OR (t.metadata->>'eventType' IN (
            'checking_purchase', 'payroll', 'atm_withdrawal', 'cash_deposit', 'bill_payment'
          )
        AND a.account_kind = 'deposit'
        AND a.dashboard_type <> 'savings')
      OR (t.metadata->>'eventType' = 'internal_transfer'
        AND a.account_kind = 'deposit'
        AND cp.account_kind = 'deposit'
        AND ((a.dashboard_type = 'savings' AND cp.dashboard_type <> 'savings')
          OR (a.dashboard_type <> 'savings' AND cp.dashboard_type = 'savings')))
      OR (t.metadata->>'eventType' = 'card_payment'
        AND ((a.account_kind = 'credit'
              AND cp.account_kind = 'deposit'
              AND cp.dashboard_type <> 'savings')
          OR (a.account_kind = 'deposit'
              AND a.dashboard_type <> 'savings'
              AND cp.account_kind = 'credit')))
      OR (t.metadata->>'eventType' IN (
            'savings_interest', 'savings_transfer_in', 'savings_withdrawal'
          )
        AND a.account_kind = 'deposit'
        AND a.dashboard_type = 'savings')
    )
), mapped AS (
  SELECT
    scoped.*,
    CASE
      WHEN event_type IN ('card_purchase', 'checking_purchase') THEN
        CASE
          WHEN category = 'Groceries' OR base_name ILIKE '%grocery%' OR base_name ILIKE '%market%'
            THEN 'Grocery Store Purchase'
          WHEN category = 'Transportation' AND base_name ILIKE '%transit%'
            THEN 'Public Transit Fare'
          WHEN category = 'Transportation' AND (base_name ILIKE '%fuel%' OR base_name ILIKE '%gas%')
            THEN 'Gas Station Purchase'
          WHEN category = 'Transportation' THEN 'Transportation Purchase'
          WHEN category = 'Dining' AND (base_name ILIKE '%cafe%' OR base_name ILIKE '%coffee%')
            THEN 'Coffee Shop Purchase'
          WHEN category = 'Dining' THEN 'Restaurant Purchase'
          WHEN category = 'Shopping' AND base_name ILIKE '%online%'
            THEN 'Online Purchase'
          WHEN category = 'Shopping' AND base_name ILIKE '%convenience%'
            THEN 'Convenience Store Purchase'
          WHEN category = 'Shopping' THEN 'Retail Store Purchase'
          WHEN category = 'Health' AND base_name ILIKE '%pharmacy%'
            THEN 'Pharmacy Purchase'
          WHEN category = 'Health' AND base_name ILIKE '%fitness%'
            THEN 'Fitness Studio Purchase'
          WHEN category = 'Health' THEN 'Health and Wellness Purchase'
          WHEN category = 'Bills' AND base_name ILIKE '%electric%'
            THEN 'Electric Bill Payment'
          WHEN category = 'Bills' AND (base_name ILIKE '%mobile%' OR base_name ILIKE '%phone%')
            THEN 'Phone Bill Payment'
          WHEN category = 'Bills' THEN 'Household Bill Payment'
          WHEN category = 'Subscriptions' THEN 'Subscription Payment'
          WHEN category = 'Utilities' AND base_name ILIKE '%electric%'
            THEN 'Electric Bill Payment'
          WHEN category = 'Utilities' AND base_name ILIKE '%water%'
            THEN 'Water Bill Payment'
          WHEN category = 'Utilities' AND (base_name ILIKE '%mobile%' OR base_name ILIKE '%phone%')
            THEN 'Phone Bill Payment'
          WHEN category = 'Utilities' AND base_name ILIKE '%internet%'
            THEN 'Internet Bill Payment'
          WHEN category = 'Utilities' THEN 'Utility Bill Payment'
          ELSE COALESCE(NULLIF(base_name, ''), 'Everyday Purchase')
        END
      WHEN event_type = 'payroll' THEN 'DIRECT DEPOSIT'
      WHEN event_type = 'atm_withdrawal' THEN 'ATM WITHDRAWAL'
      WHEN event_type = 'cash_deposit' THEN 'CASH DEPOSIT'
      WHEN event_type = 'card_refund' THEN 'MERCHANT REFUND'
      WHEN event_type = 'bill_payment' THEN
        CASE
          WHEN base_name IN (
            'Electric Bill Payment', 'Water Bill Payment', 'Phone Bill Payment',
            'Internet Bill Payment', 'Rent Payment', 'Mortgage Payment',
            'Auto Insurance Payment', 'Subscription Payment'
          ) THEN base_name
          WHEN category = 'Utilities' AND base_name ILIKE '%electric%' THEN 'Electric Bill Payment'
          WHEN category = 'Utilities' AND base_name ILIKE '%water%' THEN 'Water Bill Payment'
          WHEN category = 'Utilities' AND (base_name ILIKE '%phone%' OR base_name ILIKE '%mobile%') THEN 'Phone Bill Payment'
          WHEN category = 'Utilities' AND base_name ILIKE '%internet%' THEN 'Internet Bill Payment'
          WHEN category = 'Utilities' THEN 'Utility Bill Payment'
          WHEN category = 'Housing' AND base_name ILIKE '%mortgage%' THEN 'Mortgage Payment'
          WHEN category = 'Housing' AND base_name ILIKE '%rent%' THEN 'Rent Payment'
          WHEN category = 'Housing' THEN 'Housing Payment'
          WHEN category = 'Insurance' THEN 'Auto Insurance Payment'
          WHEN category = 'Subscriptions' THEN 'Subscription Payment'
          ELSE 'Household Bill Payment'
        END
      WHEN event_type = 'internal_transfer' THEN
        CASE WHEN amount_cents < 0
          THEN 'Transfer to ' || counterparty_name
          ELSE 'Transfer from ' || counterparty_name
        END
      WHEN event_type = 'card_payment' AND account_kind = 'credit' THEN 'Payment received'
      WHEN event_type = 'card_payment' THEN 'CREDIT CARD PAYMENT'
      WHEN event_type = 'savings_interest' THEN 'Interest credit'
      WHEN event_type = 'savings_transfer_in' THEN 'Transfer received'
      WHEN event_type = 'savings_withdrawal' THEN 'Savings withdrawal'
    END || ' · simulated' AS new_name,
    'Simulated activity · ' || CASE
      WHEN event_type = 'card_purchase' THEN 'Card transaction on ' || account_name
      WHEN event_type = 'card_refund' THEN 'Credit returned by a merchant to ' || account_name
      WHEN event_type = 'checking_purchase' THEN 'Debit card transaction from ' || account_name
      WHEN event_type = 'payroll' THEN 'Payroll funds credited to ' || account_name
      WHEN event_type = 'atm_withdrawal' THEN 'Cash access from ' || account_name
      WHEN event_type = 'cash_deposit' THEN 'Cash added to ' || account_name
      WHEN event_type = 'bill_payment' THEN 'Household expense from ' || account_name
      WHEN event_type = 'internal_transfer' AND amount_cents < 0 THEN 'From ' || account_name
      WHEN event_type = 'internal_transfer' THEN 'To ' || account_name
      WHEN event_type = 'card_payment' AND account_kind = 'credit' THEN 'From ' || counterparty_name
      WHEN event_type = 'card_payment' THEN 'From ' || account_name
      WHEN event_type = 'savings_interest' THEN 'Earned by ' || account_name
      WHEN event_type = 'savings_transfer_in' THEN 'Added to ' || account_name
      WHEN event_type = 'savings_withdrawal' THEN 'From ' || account_name
    END AS new_description
  FROM scoped
), ranked AS (
  SELECT
    mapped.*,
    count(*) OVER (PARTITION BY event_type) AS rows_in_scope,
    count(*) FILTER (
      WHERE old_name IS DISTINCT FROM new_name
         OR old_description IS DISTINCT FROM new_description
    ) OVER (PARTITION BY event_type) AS rows_needing_update,
    row_number() OVER (
      PARTITION BY event_type
      ORDER BY
        CASE WHEN old_name IS DISTINCT FROM new_name
                   OR old_description IS DISTINCT FROM new_description THEN 0 ELSE 1 END,
        transaction_date DESC,
        id
    ) AS sample_number
  FROM mapped
)
SELECT
  event_type,
  rows_in_scope,
  rows_needing_update,
  transaction_date,
  account_name,
  old_name,
  new_name,
  old_description,
  new_description
FROM ranked
WHERE sample_number <= 5
ORDER BY event_type, sample_number;

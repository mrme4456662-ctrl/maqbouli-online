-- =====================================================================
-- المقبولي أونلاين (Al-Maqbouli Online) - PostgreSQL Reference Schema v1.0
-- المحفظة + السداد + نقاط الحساب في اليمن
-- يتضمن: الجداول + التريجر التلقائي لإنشاء المحفظة + دوال التحويل والتغذية والاسترجاع
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SEQUENCE mqb_account_seq START WITH 10001 INCREMENT BY 1;

CREATE TABLE accounts (
  id BIGSERIAL PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE DEFAULT ('MQB-' || nextval('mqb_account_seq')::TEXT),
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(25) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  pin_hash TEXT,
  pin_failed_attempts INT NOT NULL DEFAULT 0,
  pin_locked_until TIMESTAMPTZ,
  account_type VARCHAR(40) NOT NULL CHECK (account_type IN ('user','agent','merchant','point')),
  kyc_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (kyc_status IN ('pending','approved','rejected','reupload')),
  activation_code_hash TEXT,
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE businesses (
  id BIGSERIAL PRIMARY KEY,
  account_id BIGINT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  activity_type VARCHAR(60) NOT NULL,
  activity_name VARCHAR(150),
  address TEXT,
  city VARCHAR(80),
  district VARCHAR(80),
  daily_transfer_limit DECIMAL(15,2) NOT NULL DEFAULT 200000.00
);

CREATE TABLE wallets (
  account_id BIGINT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  currency VARCHAR(3) NOT NULL DEFAULT 'YER' CHECK (currency = 'YER'),
  balance DECIMAL(15,2) NOT NULL DEFAULT 0.00 CHECK (balance >= 0.00),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE transactions (
  id BIGSERIAL PRIMARY KEY,
  tx_ref VARCHAR(40) NOT NULL UNIQUE,
  idempotency_key VARCHAR(100) NOT NULL UNIQUE,
  tx_type VARCHAR(30) NOT NULL CHECK (tx_type IN ('transfer','topup','purchase','commission','refund','point_pay')),
  from_account_id BIGINT REFERENCES accounts(id),
  to_account_id BIGINT REFERENCES accounts(id),
  amount DECIMAL(15,2) NOT NULL CHECK (amount > 0.00),
  status VARCHAR(20) NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','pending','rejected')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ledger_entries (
  id BIGSERIAL PRIMARY KEY,
  transaction_id BIGINT NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
  account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  side VARCHAR(6) NOT NULL CHECK (side IN ('debit', 'credit')),
  amount DECIMAL(15,2) NOT NULL CHECK (amount > 0.00),
  balance_before DECIMAL(15,2) NOT NULL,
  balance_after DECIMAL(15,2) NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE orders (
  id BIGSERIAL PRIMARY KEY,
  order_ref VARCHAR(40) NOT NULL UNIQUE,
  account_id BIGINT NOT NULL REFERENCES accounts(id),
  transaction_id BIGINT REFERENCES transactions(id),
  category VARCHAR(50) NOT NULL,
  service_name VARCHAR(100) NOT NULL,
  package_name VARCHAR(100) NOT NULL,
  target VARCHAR(120) NOT NULL,
  amount DECIMAL(15,2) NOT NULL CHECK (amount > 0.00),
  status VARCHAR(25) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','failed','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE short_pay_codes (
  id BIGSERIAL PRIMARY KEY,
  account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  attempts INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_account_id BIGINT REFERENCES accounts(id),
  role VARCHAR(30) NOT NULL,
  action VARCHAR(80) NOT NULL,
  target_account_id BIGINT REFERENCES accounts(id),
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id BIGSERIAL PRIMARY KEY,
  account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- تريجر تلقائي لإنشاء محفظة YER لكل حساب جديد
CREATE OR REPLACE FUNCTION trg_create_wallet_fn()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO wallets (account_id, currency, balance)
  VALUES (NEW.id, 'YER', 0.00)
  ON CONFLICT (account_id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_accounts_create_wallet
AFTER INSERT ON accounts
FOR EACH ROW EXECUTE FUNCTION trg_create_wallet_fn();

-- دالة التحويل الذرية مع idempotency_key ومنع السحب على المكشوف
CREATE OR REPLACE FUNCTION mqb_transfer(
  p_idempotency_key VARCHAR,
  p_from_account_id BIGINT,
  p_to_account_id BIGINT,
  p_amount DECIMAL(15,2),
  p_note TEXT DEFAULT ''
) RETURNS TABLE(tx_ref VARCHAR, new_sender_balance DECIMAL(15,2)) AS $$
DECLARE
  v_existing transactions%ROWTYPE;
  v_sender_bal DECIMAL(15,2);
  v_recv_bal DECIMAL(15,2);
  v_tx_id BIGINT;
  v_tx_ref VARCHAR(40);
BEGIN
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'المبلغ يجب أن يكون أكبر من صفر';
  END IF;
  IF p_from_account_id = p_to_account_id THEN
    RAISE EXCEPTION 'لا يمكن التحويل لنفس الحساب';
  END IF;

  SELECT * INTO v_existing FROM transactions WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    SELECT balance INTO v_sender_bal FROM wallets WHERE account_id = p_from_account_id;
    RETURN QUERY SELECT v_existing.tx_ref, v_sender_bal;
    RETURN;
  END IF;

  -- قفل الصفوف بالترتيب التصاعدي لمنع Deadlock
  IF p_from_account_id < p_to_account_id THEN
    SELECT balance INTO v_sender_bal FROM wallets WHERE account_id = p_from_account_id FOR UPDATE;
    SELECT balance INTO v_recv_bal FROM wallets WHERE account_id = p_to_account_id FOR UPDATE;
  ELSE
    SELECT balance INTO v_recv_bal FROM wallets WHERE account_id = p_to_account_id FOR UPDATE;
    SELECT balance INTO v_sender_bal FROM wallets WHERE account_id = p_from_account_id FOR UPDATE;
  END IF;

  IF v_sender_bal < p_amount THEN
    RAISE EXCEPTION 'الرصيد غير كافٍ لإتمام التحويل';
  END IF;

  v_tx_ref := 'TX-' || to_char(NOW(), 'YYMMDDHH24MISS') || '-' || LPAD((random()*9999)::INT::TEXT, 4, '0');

  INSERT INTO transactions (tx_ref, idempotency_key, tx_type, from_account_id, to_account_id, amount, status, note)
  VALUES (v_tx_ref, p_idempotency_key, 'transfer', p_from_account_id, p_to_account_id, p_amount, 'completed', p_note)
  RETURNING id INTO v_tx_id;

  UPDATE wallets SET balance = v_sender_bal - p_amount, updated_at = NOW() WHERE account_id = p_from_account_id;
  UPDATE wallets SET balance = v_recv_bal + p_amount, updated_at = NOW() WHERE account_id = p_to_account_id;

  INSERT INTO ledger_entries (transaction_id, account_id, side, amount, balance_before, balance_after, note)
  VALUES
    (v_tx_id, p_from_account_id, 'debit', p_amount, v_sender_bal, v_sender_bal - p_amount, p_note),
    (v_tx_id, p_to_account_id, 'credit', p_amount, v_recv_bal, v_recv_bal + p_amount, p_note);

  RETURN QUERY SELECT v_tx_ref, (v_sender_bal - p_amount);
END;
$$ LANGUAGE plpgsql;

-- دالة التغذية الذرية مع سجل audit_logs
CREATE OR REPLACE FUNCTION mqb_topup(
  p_idempotency_key VARCHAR,
  p_actor_id BIGINT,
  p_target_account_id BIGINT,
  p_amount DECIMAL(15,2),
  p_note TEXT DEFAULT 'تغذية رصيد من الإدارة'
) RETURNS VARCHAR AS $$
DECLARE
  v_bal DECIMAL(15,2);
  v_tx_id BIGINT;
  v_tx_ref VARCHAR(40);
BEGIN
  IF p_amount <= 0 THEN RAISE EXCEPTION 'المبلغ غير صالح'; END IF;
  SELECT balance INTO v_bal FROM wallets WHERE account_id = p_target_account_id FOR UPDATE;
  v_tx_ref := 'TOP-' || to_char(NOW(), 'YYMMDDHH24MISS') || '-' || LPAD((random()*9999)::INT::TEXT, 4, '0');

  INSERT INTO transactions (tx_ref, idempotency_key, tx_type, to_account_id, amount, status, note)
  VALUES (v_tx_ref, p_idempotency_key, 'topup', p_target_account_id, p_amount, 'completed', p_note)
  RETURNING id INTO v_tx_id;

  UPDATE wallets SET balance = v_bal + p_amount, updated_at = NOW() WHERE account_id = p_target_account_id;

  INSERT INTO ledger_entries (transaction_id, account_id, side, amount, balance_before, balance_after, note)
  VALUES (v_tx_id, p_target_account_id, 'credit', p_amount, v_bal, v_bal + p_amount, p_note);

  INSERT INTO audit_logs (actor_account_id, role, action, target_account_id, details)
  VALUES (p_actor_id, 'admin', 'wallet_topup', p_target_account_id, jsonb_build_object('amount', p_amount, 'tx_ref', v_tx_ref));

  RETURN v_tx_ref;
END;
$$ LANGUAGE plpgsql;

-- دالة رفض طلب مدفوع مع استرجاع تلقائي للرصيد وإشعار للعميل
CREATE OR REPLACE FUNCTION mqb_reject_and_refund_order(
  p_actor_id BIGINT,
  p_order_id BIGINT,
  p_reason TEXT DEFAULT 'تم رفض الطلب واسترجاع المبلغ'
) RETURNS VOID AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_bal DECIMAL(15,2);
  v_tx_id BIGINT;
  v_tx_ref VARCHAR(40);
BEGIN
  SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الطلب غير موجود'; END IF;
  IF v_order.status <> 'pending' THEN RAISE EXCEPTION 'تمت معالجة الطلب مسبقاً'; END IF;

  UPDATE orders SET status = 'rejected' WHERE id = p_order_id;

  IF v_order.transaction_id IS NOT NULL THEN
    SELECT balance INTO v_bal FROM wallets WHERE account_id = v_order.account_id FOR UPDATE;
    v_tx_ref := 'RFD-' || to_char(NOW(), 'YYMMDDHH24MISS') || '-' || LPAD((random()*9999)::INT::TEXT, 4, '0');

    INSERT INTO transactions (tx_ref, idempotency_key, tx_type, to_account_id, amount, status, note)
    VALUES (v_tx_ref, 'refund-' || p_order_id::TEXT, 'refund', v_order.account_id, v_order.amount, 'completed', p_reason)
    RETURNING id INTO v_tx_id;

    UPDATE wallets SET balance = v_bal + v_order.amount, updated_at = NOW() WHERE account_id = v_order.account_id;

    INSERT INTO ledger_entries (transaction_id, account_id, side, amount, balance_before, balance_after, note)
    VALUES (v_tx_id, v_order.account_id, 'credit', v_order.amount, v_bal, v_bal + v_order.amount, p_reason);

    INSERT INTO notifications (account_id, title, body)
    VALUES (v_order.account_id, 'استرجاع مبلغ طلب مرفوض', 'تم استرجاع مبلغ ' || v_order.amount || ' ريال للطلب ' || v_order.order_ref);
  END IF;

  INSERT INTO audit_logs (actor_account_id, role, action, target_account_id, details)
  VALUES (p_actor_id, 'admin', 'order_rejected_refunded', v_order.account_id, jsonb_build_object('order_ref', v_order.order_ref, 'amount', v_order.amount));
END;
$$ LANGUAGE plpgsql;

-- Service calculator: a per-account catalogue of services with prices,
-- and saved quotes (orçamentos) built from them.

CREATE TABLE IF NOT EXISTS service_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT,
  unit TEXT NOT NULL DEFAULT 'un',
  price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_items_account ON service_items(account_id);

CREATE TABLE IF NOT EXISTS service_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  client_name TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_type TEXT NOT NULL DEFAULT 'percent' CHECK (discount_type IN ('percent', 'value')),
  discount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_quotes_account_created
  ON service_quotes(account_id, created_at DESC);

ALTER TABLE service_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_quotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_items_select ON service_items;
DROP POLICY IF EXISTS service_items_insert ON service_items;
DROP POLICY IF EXISTS service_items_update ON service_items;
DROP POLICY IF EXISTS service_items_delete ON service_items;
CREATE POLICY service_items_select ON service_items FOR SELECT
  USING (is_account_member(account_id));
CREATE POLICY service_items_insert ON service_items FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY service_items_update ON service_items FOR UPDATE
  USING (is_account_member(account_id, 'agent'));
CREATE POLICY service_items_delete ON service_items FOR DELETE
  USING (is_account_member(account_id, 'agent'));

DROP POLICY IF EXISTS service_quotes_select ON service_quotes;
DROP POLICY IF EXISTS service_quotes_insert ON service_quotes;
DROP POLICY IF EXISTS service_quotes_update ON service_quotes;
DROP POLICY IF EXISTS service_quotes_delete ON service_quotes;
CREATE POLICY service_quotes_select ON service_quotes FOR SELECT
  USING (is_account_member(account_id));
CREATE POLICY service_quotes_insert ON service_quotes FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY service_quotes_update ON service_quotes FOR UPDATE
  USING (is_account_member(account_id, 'agent'));
CREATE POLICY service_quotes_delete ON service_quotes FOR DELETE
  USING (is_account_member(account_id, 'agent'));

DROP TRIGGER IF EXISTS set_updated_at ON service_items;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON service_items
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
DROP TRIGGER IF EXISTS set_updated_at ON service_quotes;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON service_quotes
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- New Supabase projects don't grant table privileges to API roles by default.
GRANT SELECT, INSERT, UPDATE, DELETE ON service_items, service_quotes TO authenticated;
GRANT ALL ON service_items, service_quotes TO service_role;

-- Cost breakdown per service: part + delivery (motoboy), plus the card
-- machine fee. `price` keeps the final value used by the calculator.
ALTER TABLE service_items
  ADD COLUMN IF NOT EXISTS part_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (part_cost >= 0),
  ADD COLUMN IF NOT EXISTS delivery_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (delivery_cost >= 0),
  ADD COLUMN IF NOT EXISTS card_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 10.38 CHECK (card_fee_percent >= 0 AND card_fee_percent < 100),
  ADD COLUMN IF NOT EXISTS card_fee_value NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (card_fee_value >= 0);

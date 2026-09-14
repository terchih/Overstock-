-- Add this to Supabase SQL Editor to enable fast materialized view refresh

CREATE OR REPLACE FUNCTION refresh_besoins_view()
RETURNS void AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY v_besoins;
END;
$$ LANGUAGE plpgsql;

-- Also create a function to get surplus data fast
CREATE OR REPLACE FUNCTION get_surplus_report()
RETURNS TABLE (
  bom_id UUID,
  parent_pf VARCHAR,
  code_erp VARCHAR,
  designation TEXT,
  type VARCHAR,
  stock_quantity NUMERIC,
  total_besoin NUMERIC,
  surplus_stock NUMERIC
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    b.bom_id,
    b.parent_pf,
    b.code_erp,
    b.designation,
    b.type,
    COALESCE(s.stock_quantity, 0)::NUMERIC,
    b.total_besoin,
    (COALESCE(s.stock_quantity, 0) - b.total_besoin)::NUMERIC
  FROM v_besoins b
  LEFT JOIN stock s ON b.code_erp = s.code_erp;
END;
$$ LANGUAGE plpgsql;

-- Get kits data efficiently
CREATE OR REPLACE FUNCTION get_kits_report()
RETURNS TABLE (
  code_erp VARCHAR,
  designation TEXT,
  quantite_possible NUMERIC
) AS $$
BEGIN
  RETURN QUERY
  WITH kit_limits AS (
    SELECT
      b.code_erp,
      MIN(FLOOR(COALESCE(s.stock_quantity, 0) / b.quantite)) as max_kits
    FROM bom b
    LEFT JOIN stock s ON b.code_erp = s.code_erp
    WHERE b.type IN ('PLASTIQUE', 'PLASTIQUE_IMPORTE', 'PLASTIQUE_FABRIQUE')
    GROUP BY b.code_erp
  )
  SELECT
    b.code_erp,
    b.designation,
    kl.max_kits::NUMERIC
  FROM bom b
  JOIN kit_limits kl ON b.code_erp = kl.code_erp
  WHERE kl.max_kits > 0;
END;
$$ LANGUAGE plpgsql;

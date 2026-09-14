-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- USERS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(50) DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_email ON users(email);

-- ============================================
-- PDP TABLE (Production Planning)
-- ============================================
CREATE TABLE IF NOT EXISTS pdp (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  atelier VARCHAR(255),
  chaine VARCHAR(255),
  marque VARCHAR(255),
  produit_fini VARCHAR(255) NOT NULL,
  classe VARCHAR(10),
  s23 NUMERIC(12,2) DEFAULT 0,
  s24 NUMERIC(12,2) DEFAULT 0,
  s25 NUMERIC(12,2) DEFAULT 0,
  s26 NUMERIC(12,2) DEFAULT 0,
  s27 NUMERIC(12,2) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_pdp_produit_fini ON pdp(produit_fini);
CREATE INDEX idx_pdp_atelier ON pdp(atelier);
CREATE INDEX idx_pdp_marque ON pdp(marque);

-- ============================================
-- BOM TABLE (Bill of Materials)
-- ============================================
CREATE TABLE IF NOT EXISTS bom (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  parent_pf VARCHAR(255) NOT NULL,
  code_erp VARCHAR(255) NOT NULL,
  designation TEXT,
  quantite NUMERIC(12,4) DEFAULT 1,
  type VARCHAR(50) NOT NULL CHECK (type IN ('FINI', 'SEMI', 'PLASTIQUE', 'PLASTIQUE_FABRIQUE', 'PLASTIQUE_IMPORTE', 'METALISE', 'MATIERE')),
  nmoule VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_bom_parent_erp UNIQUE(parent_pf, code_erp)
);

CREATE INDEX idx_bom_parent_pf ON bom(parent_pf);
CREATE INDEX idx_bom_code_erp ON bom(code_erp);
CREATE INDEX idx_bom_type ON bom(type);

-- ============================================
-- STOCK TABLE (Stock Plastique)
-- ============================================
CREATE TABLE IF NOT EXISTS stock (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code_erp VARCHAR(255) UNIQUE NOT NULL,
  designation TEXT,
  stock_quantity NUMERIC(12,2) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_stock_code_erp ON stock(code_erp);

-- ============================================
-- STOCK TEINTURE TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS stock_teinture (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code_erp VARCHAR(255) UNIQUE NOT NULL,
  designation TEXT,
  stock_quantity NUMERIC(12,2) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_stock_teinture_code_erp ON stock_teinture(code_erp);

-- ============================================
-- CORRESPONDANCE TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS correspondance (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code_pf VARCHAR(255) NOT NULL,
  code_erp VARCHAR(255) NOT NULL,
  designation TEXT,
  type VARCHAR(50) NOT NULL CHECK (type IN ('FABRIQUE', 'METALISE')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_correspondance_codes UNIQUE(code_pf, code_erp)
);

CREATE INDEX idx_correspondance_code_pf ON correspondance(code_pf);
CREATE INDEX idx_correspondance_code_erp ON correspondance(code_erp);

-- ============================================
-- MATERIALIZED VIEW: Besoins (PDP × BOM)
-- ============================================
CREATE MATERIALIZED VIEW IF NOT EXISTS v_besoins AS
SELECT
  bom.id as bom_id,
  bom.parent_pf,
  bom.code_erp,
  bom.designation,
  bom.type,
  pdp.s23 * bom.quantite as besoin_s23,
  pdp.s24 * bom.quantite as besoin_s24,
  pdp.s25 * bom.quantite as besoin_s25,
  pdp.s26 * bom.quantite as besoin_s26,
  pdp.s27 * bom.quantite as besoin_s27,
  (pdp.s23 + pdp.s24 + pdp.s25 + pdp.s26 + pdp.s27) * bom.quantite as total_besoin
FROM pdp
JOIN bom ON pdp.produit_fini = bom.parent_pf;

CREATE UNIQUE INDEX idx_v_besoins_id ON v_besoins(bom_id);

-- ============================================
-- VIEW: Surplus (Stock - Besoin)
-- ============================================
CREATE VIEW IF NOT EXISTS v_surplus AS
SELECT
  b.bom_id,
  b.parent_pf,
  b.code_erp,
  b.designation,
  b.type,
  COALESCE(s.stock_quantity, 0) as stock_quantity,
  b.total_besoin,
  COALESCE(s.stock_quantity, 0) - b.total_besoin as surplus_stock
FROM v_besoins b
LEFT JOIN stock s ON b.code_erp = s.code_erp;

-- ============================================
-- ENABLE ROW LEVEL SECURITY
-- ============================================
ALTER TABLE pdp ENABLE ROW LEVEL SECURITY;
ALTER TABLE bom ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_teinture ENABLE ROW LEVEL SECURITY;
ALTER TABLE correspondance ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Allow all authenticated users to read
CREATE POLICY "pdp_read" ON pdp FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "pdp_write" ON pdp FOR INSERT, UPDATE, DELETE USING (
  EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
);

CREATE POLICY "bom_read" ON bom FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "bom_write" ON bom FOR INSERT, UPDATE, DELETE USING (
  EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
);

CREATE POLICY "stock_read" ON stock FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "stock_write" ON stock FOR INSERT, UPDATE, DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "stock_teinture_read" ON stock_teinture FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "stock_teinture_write" ON stock_teinture FOR INSERT, UPDATE, DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "correspondance_read" ON correspondance FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "correspondance_write" ON correspondance FOR INSERT, UPDATE, DELETE USING (
  EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
);

CREATE POLICY "users_read" ON users FOR SELECT USING (auth.uid() = id);

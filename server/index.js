const createSubscriber = require('pg-listen');
const WebSocket = require('ws');
const express = require('express');
const bodyParser = require('body-parser');
const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/postgres';
const WS_PORT = process.env.WS_PORT ? Number(process.env.WS_PORT) : 4000;
const API_PORT = process.env.API_PORT ? Number(process.env.API_PORT) : 3000;

async function start() {
  // Postgres pool for API
  const pool = new Pool({ connectionString: DATABASE_URL });

  // Express API
  const app = express();
  app.use(bodyParser.json());

  // Simple SELECT handler: GET /:table?select=*
  app.get('/:table', async (req, res) => {
    const table = req.params.table;
    const select = req.query.select ? String(req.query.select) : '*';
    try {
      const result = await pool.query(`SELECT ${select} FROM ${table}`);
      res.json(result.rows);
    } catch (err) {
      res.status(500).send(String(err));
    }
  });

  // Simple upsert handler for an array or single object
  app.post('/:table', async (req, res) => {
    const table = req.params.table;
    const payload = req.body;
    const rows = Array.isArray(payload) ? payload : [payload];
    try {
      await pool.query('BEGIN');
      for (const row of rows) {
        const keys = Object.keys(row);
        const cols = keys.map(k => `"${k}"`).join(', ');
        const vals = keys.map((_, i) => `$${i + 1}`).join(', ');

        // Determine conflict target: prefer id, else code_erp
        const conflictTarget = row.id ? 'id' : (row.code_erp ? 'code_erp' : null);

        if (conflictTarget) {
          const updates = keys.map(k => `"${k}" = EXCLUDED."${k}"`).join(', ');
          const q = `INSERT INTO ${table} (${cols}) VALUES (${vals}) ON CONFLICT ("${conflictTarget}") DO UPDATE SET ${updates}`;
          await pool.query(q, keys.map(k => row[k]));
        } else {
          // fallback: try simple insert
          const q = `INSERT INTO ${table} (${cols}) VALUES (${vals})`;
          await pool.query(q, keys.map(k => row[k]));
        }
      }
      await pool.query('COMMIT');
      res.json({ success: true });
    } catch (err) {
      await pool.query('ROLLBACK');
      res.status(500).send(String(err));
    }
  });

  // RPC handler: POST /rpc/:fn
  app.post('/rpc/:fn', async (req, res) => {
    const fn = req.params.fn;
    const params = req.body || {};
    try {
      // Build parameter list
      const keys = Object.keys(params);
      const vals = keys.map((k, i) => `$${i + 1}`).join(', ');
      const q = `SELECT * FROM ${fn}(${vals})`;
      const result = await pool.query(q, keys.map(k => params[k]));
      res.json(result.rows);
    } catch (err) {
      res.status(500).send(String(err));
    }
  });

  app.listen(API_PORT, () => console.log(`API running on http://localhost:${API_PORT}`));

  // WS relay for pg_notify
  const subscriber = createSubscriber({ connectionString: DATABASE_URL });

  subscriber.events.on('error', (err) => {
    console.error('pg-listen error', err);
  });

  await subscriber.connect();

  // Subscribe to channels we'll use in the app
  const channels = ['pdp_changes', 'bom_changes', 'stock_changes', 'stock_teinture_changes', 'correspondance_changes'];
  for (const ch of channels) subscriber.listenTo(ch);

  const wss = new WebSocket.Server({ port: WS_PORT });

  wss.on('connection', (ws) => {
    console.log('client connected to ws relay');
  });

  subscriber.notifications.on('*', (payload, channel) => {
    // Broadcast to all connected clients
    const message = JSON.stringify({ channel, payload });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) client.send(message);
    });
  });

  console.log(`WS relay running on ws://localhost:${WS_PORT}`);
}

start().catch(err => {
  console.error(err);
  process.exit(1);
});

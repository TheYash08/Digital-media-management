#!/usr/bin/env node
// One-time fix for databases seeded before the demo accounts were merged.
//
// The sign-in page's quick demo IDs (emp123, mgr123, owner123) used to be separate
// copies of real team members, so a task assigned to "Rahul Patel" never showed up
// for the "Rahul" demo login. This moves everything that belongs to the copies onto
// the real people and deletes the copies. Nothing else is changed.
//
//   node scripts/merge-demo-accounts.js

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { pool, withTransaction, asSystem } = require('../src/db/pool');

const MERGES = [
  ['emp123', 'user_emp_01'],
  ['mgr123', 'user_mgr_01'],
  ['owner123', 'user_owner_01']
];

const REFERENCES = [
  ['tasks', 'assigned_to'],
  ['tasks', 'created_by'],
  ['tasks', 'manager_id'],
  ['users', 'manager_id'],
  ['notifications', 'recipient_id'],
  ['task_comments', 'user_id'],
  ['task_attachments', 'uploaded_by'],
  ['task_activity', 'user_id']
];

(async () => {
  try {
    await asSystem(() => withTransaction(async (client) => {
      for (const [demoId, realId] of MERGES) {
        const { rows } = await client.query('SELECT id FROM users WHERE id = ANY($1)', [[demoId, realId]]);
        const found = rows.map((r) => r.id);
        if (!found.includes(demoId)) {
          console.log(`${demoId}: already merged, skipping.`);
          continue;
        }
        if (!found.includes(realId)) {
          throw new Error(`${realId} is missing, so ${demoId} cannot be merged into it.`);
        }

        const moved = [];
        for (const [table, column] of REFERENCES) {
          const res = await client.query(
            `UPDATE ${table} SET ${column} = $1 WHERE ${column} = $2`,
            [realId, demoId]
          );
          if (res.rowCount) moved.push(`${res.rowCount} ${table}.${column}`);
        }
        await client.query('DELETE FROM users WHERE id = $1', [demoId]);
        console.log(`${demoId} -> ${realId}: moved ${moved.join(', ') || 'nothing'}; removed the copy.`);
      }
    }));
    console.log('Done.');
  } catch (err) {
    console.error('Merge failed, nothing was changed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();

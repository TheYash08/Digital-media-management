// Which plan a workspace is on. It decides how much the workspace may store
// (services/quota.js has the sizes); storage_gb still overrides it for one
// workspace. Everyone starts on the free plan; the shared demo studio is an
// agency.
exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE workspaces ADD COLUMN plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'editor', 'agency'));
    UPDATE workspaces SET plan = 'agency' WHERE id = 'ws_main';
  `);
};

exports.down = (pgm) => {
  pgm.sql('ALTER TABLE workspaces DROP COLUMN plan;');
};

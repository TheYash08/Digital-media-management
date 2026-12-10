// Local entry point: runs the Express app as a normal server.
// On Vercel, api/index.js serves the same app as a function instead.
const app = require('./app');

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`🚀 Obsidian Media Backend running on http://localhost:${PORT}`);
});

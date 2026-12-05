// One parallel test worker: starts its own HTTP test server, "runs" for a moment, then shuts it down.
// Both workers read the same fixed port from the test config, so when they start together the second
// bind fails with a real EADDRINUSE from Node (no 'error' handler, as in many small test helpers).
import http from 'node:http';

const name = process.argv[2];
const port = Number(process.env[`PORT_${name.toUpperCase()}`] ?? 3100);

const server = http.createServer((req, res) => {
  res.end(`${name} ok\n`);
});

server.listen(port, () => {
  console.log(`  [${name}] test server listening on :${port}`);
  setTimeout(() => {
    server.close(() => {
      console.log(`  [${name}] 12 tests passed`);
      process.exit(0);
    });
  }, 1500);
});

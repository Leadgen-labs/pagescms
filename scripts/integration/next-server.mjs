import { once } from 'node:events';
import { createServer } from 'node:http';
import next from 'next';
import { installProviderFixture } from './provider-fixture.mjs';

// Keep the listener open while Next starts, so another process cannot claim the port.
let handle;
const server = createServer((request, response) => {
  if (!handle) {
    response.writeHead(503).end();
    return;
  }
  void handle(request, response);
});
server.listen(0, 'localhost');
await once(server, 'listening');
const port = server.address().port;
const origin = `http://localhost:${port}`;
process.env.BASE_URL = origin;
installProviderFixture({ origin, trace: process.env.CMS_TEST_TRACE,
  legacy: process.env.CMS_TEST_LEGACY === '1', pilot: process.env.CMS_TEST_PILOT === '1' });
const app = next({ dev: true, hostname: 'localhost', port, httpServer: server,
  conf: { distDir: process.env.CMS_TEST_DIST_DIR, devIndicators: false, experimental: { turbopackFileSystemCacheForDev: false } } });
await app.prepare();
handle = app.getRequestHandler();
process.send(origin);

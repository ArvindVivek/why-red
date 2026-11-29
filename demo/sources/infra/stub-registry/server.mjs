// SIMULATED. A stand-in for Docker Hub while it rate-limits pulls, used only to capture demo logs.
// It answers the registry ping so the Docker client proceeds, then refuses every manifest request
// with HTTP 429 and the error body Docker Hub sends. The Docker client output captured against it is
// real; the 429 itself is simulated, and every payload built from these logs carries `simulated: true`.
import http from 'node:http';

const PORT = Number(process.env.PORT ?? 5055);
const BODY = JSON.stringify({
  errors: [
    {
      code: 'TOOMANYREQUESTS',
      message:
        'You have reached your pull rate limit. You may increase the limit by authenticating and upgrading: ' +
        'https://www.docker.com/increase-rate-limit',
    },
  ],
});

const server = http.createServer((req, res) => {
  if (req.url === '/v2/' || req.url === '/v2') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Docker-Distribution-API-Version': 'registry/2.0' });
    res.end('{}');
    return;
  }
  res.writeHead(429, {
    'Content-Type': 'application/json',
    'Docker-Distribution-API-Version': 'registry/2.0',
    'Retry-After': '21600',
  });
  res.end(BODY);
});

server.listen(PORT, () => console.log(`stub registry (simulated 429) listening on ${PORT}`));

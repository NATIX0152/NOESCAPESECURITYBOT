import http from 'node:http';

/**
 * Mini page web pour les hébergeurs qui exigent un site (Render gratuit).
 * `/` répond 503 si le bot est déconnecté de Discord, pour qu'un service de
 * surveillance puisse prévenir ; `/healthz` indique seulement que le programme tourne.
 */
export function startWebServer(port, isConnected) {
  const server = http.createServer((req, res) => {
    const connected = isConnected();
    const ok = connected || req.url === '/healthz';
    res.writeHead(ok ? 200 : 503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(connected ? '🟢 Bot en ligne\n' : '🔴 Bot déconnecté de Discord\n');
  });
  server.on('error', (error) => {
    console.error('Page web impossible :', error.message);
    process.exit(1);
  });
  server.listen(port, '0.0.0.0', () => console.log(`Page web sur le port ${server.address().port}`));
  return server;
}

/**
 * Anti-veille : le bot visite sa propre adresse publique, car Render endort un
 * service gratuit après 15 minutes sans visite.
 */
export function startKeepAlive(url, intervalMs = 5 * 60_000) {
  const target = new URL('/healthz', url);
  console.log('Anti-veille actif.');
  return setInterval(async () => {
    try {
      const res = await fetch(target, { signal: AbortSignal.timeout(30_000) });
      await res.arrayBuffer();
      if (!res.ok) console.warn(`[anti-veille] réponse ${res.status}`);
    } catch (error) {
      console.warn('[anti-veille]', error.message);
    }
  }, intervalMs).unref();
}

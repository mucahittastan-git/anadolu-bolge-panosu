import { createDb } from './db/client.js';
import { migrate } from './db/migrate.js';
import { buildApp } from './app.js';
import { ensureAdmin } from './lib/auth.js';
import { bakim, tur } from './lib/hatirlat.js';

const port = Number(process.env.PORT ?? 3001);
await migrate();
const { db } = createDb();
await ensureAdmin(db);
const app = await buildApp(db, {
  // Ana ekran uygulamasının adresindeki kişisel kod günlüğe yazılmaz
  logger: { level: process.env.LOG_LEVEL ?? 'info', serializers: { req: (r: { method: string; url: string; ip: string }) => ({ method: r.method, url: r.url.replace(/([?&]k=)[^&]*/, '$1***'), ip: r.ip }) } },
  trustProxy: true,
});
await app.listen({ port, host: '0.0.0.0' });

/* Ücretsiz sunucu uyurken bunlar çalışmaz; uyanınca ilk turda yetişir */
const hata = (e: unknown) => app.log.error(e);
void bakim(db).catch(hata);
void tur(db).catch(hata);
setInterval(() => void tur(db).catch(hata), 10 * 60_000);
setInterval(() => void bakim(db).catch(hata), 24 * 3600_000);

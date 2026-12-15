/** Komut satırından kullanıcı ekler: pnpm user:add <kullanici> <sifre> [admin|editor|viewer] [Görünen Ad] */
import { createDb, schema as s } from '../db/client.js';
import { migrate } from '../db/migrate.js';
import { hashPassword } from '../lib/auth.js';

const [username, password, role = 'editor', ...name] = process.argv.slice(2);
if (!username || !password || !['admin', 'editor', 'viewer'].includes(role)) {
  console.error('Kullanım: pnpm user:add <kullanici> <sifre> [admin|editor|viewer] [Görünen Ad]');
  process.exit(1);
}
await migrate();
const { db, pool } = createDb();
await db.insert(s.users).values({
  username: username.toLocaleLowerCase('tr'), displayName: name.join(' ') || username, passwordHash: await hashPassword(password), role: role as 'admin',
}).onConflictDoUpdate({ target: s.users.username, set: { passwordHash: await hashPassword(password), role: role as 'admin', active: true } });
console.log(`Kullanıcı hazır: ${username} (${role})`);
await pool.end();

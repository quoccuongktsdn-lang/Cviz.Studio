// Khóa API được mã hóa AES-GCM trước khi ghi vào kho dữ liệu. MASTER_KEY nằm riêng trong Cloudflare, do bộ cài tạo.
const enc = new TextEncoder();
async function master(env) {
  if (!env.MASTER_KEY) throw new Error('MASTER_KEY');
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(env.MASTER_KEY)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function saveKey(env, provider, key, by) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(provider) }, await master(env), enc.encode(key));
  const data = Buffer.from(iv).toString('base64') + '.' + Buffer.from(ct).toString('base64');
  await env.DB.prepare('INSERT INTO keys VALUES (?,?,?,?,?) ON CONFLICT(provider) DO UPDATE SET data=excluded.data, last4=excluded.last4, added_by=excluded.added_by, added_at=excluded.added_at').bind(provider, data, key.slice(-4), by, Date.now()).run();
}
export async function getKey(env, provider) {
  const row = await env.DB.prepare('SELECT data FROM keys WHERE provider=?').bind(provider).first();
  if (!row) return provider === 'fal' ? env.FAL_KEY || null : null;
  const [iv, ct] = row.data.split('.').map((x) => Buffer.from(x, 'base64'));
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(provider) }, await master(env), ct)); }
  catch { return null; }
}
export const dropKey = (env, provider) => env.DB.prepare('DELETE FROM keys WHERE provider=?').bind(provider).run();
// Không bao giờ trả khóa về trình duyệt, chỉ 4 ký tự cuối.
export async function listKeys(env) {
  const { results } = await env.DB.prepare('SELECT provider,last4,added_at FROM keys').all();
  if (env.FAL_KEY && !results.some((k) => k.provider === 'fal')) results.push({ provider: 'fal', last4: env.FAL_KEY.slice(-4), added_at: null });
  return results;
}

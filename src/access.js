// Kiểm tra chữ ký đăng nhập của Cloudflare Access.
// App có file giao diện tĩnh nên Cloudflare không chuyển ctx.access vào đây, phải tự xác minh mã JWT.
const dec = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (s) => JSON.parse(new TextDecoder().decode(dec(s)));
let certs = { at: 0, keys: [] };

async function keyFor(team, kid) {
  let k = certs.keys.find((x) => x.kid === kid);
  // Khóa của Cloudflare thay định kỳ: tải lại mỗi giờ, hoặc khi gặp mã khóa lạ (tối đa một lần mỗi phút).
  if (Date.now() - certs.at > 36e5 || (!k && Date.now() - certs.at > 6e4)) {
    const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
    if (!r.ok) throw new Error('certs ' + r.status);
    certs = { at: Date.now(), keys: (await r.json()).keys || [] };
    k = certs.keys.find((x) => x.kid === kid);
  }
  return k && crypto.subtle.importKey('jwk', { kty: k.kty, n: k.n, e: k.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
}

// Trả về email nếu mã hợp lệ, null nếu không.
export async function accessEmail(token, team, aud) {
  if (!token || !team || !aud) return null;
  const p = token.split('.');
  if (p.length !== 3) return null;
  let head, body;
  try { head = text(p[0]); body = text(p[1]); } catch { return null; }
  if (head.alg !== 'RS256' || body.iss !== `https://${team}` || ![].concat(body.aud).includes(aud)) return null;
  const now = Date.now() / 1000;
  if (!(body.exp > now) || (body.nbf && body.nbf > now + 60)) return null;
  const key = await keyFor(team, head.kid);
  if (!key || !(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, dec(p[2]), new TextEncoder().encode(p[0] + '.' + p[1])))) return null;
  return typeof body.email === 'string' ? body.email : null;
}

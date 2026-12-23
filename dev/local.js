// Chỉ dùng khi chạy trên máy (npm run dev). Trên máy không có Cloudflare Access, nên file này đóng vai chủ app.
// Bản chạy thật dùng src/index.js và không bao giờ nạp file này.
import app, { Runner } from '../src/index.js';
export { Runner };

const LOCAL = ['localhost', '127.0.0.1', '[::1]'];
export default {
  fetch(request, env, ctx) {
    if (!LOCAL.includes(new URL(request.url).hostname)) return new Response('Bản này chỉ chạy trên máy.', { status: 403 });
    return app.fetch(request, env, { waitUntil: (p) => ctx.waitUntil(p), access: { getIdentity: async () => ({ email: env.OWNER_EMAIL }) } });
  },
  scheduled: (event, env, ctx) => app.scheduled(event, env, ctx),
};

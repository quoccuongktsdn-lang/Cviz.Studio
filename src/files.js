// Cho KV dùng cùng cách gọi với R2, để đổi kho mà không phải sửa phần còn lại.
const MAX = 25 * 1024 * 1024;
export function withFiles(env) {
  if (env.FILES || !env.FILES_KV) return env;
  const kv = env.FILES_KV;
  return { ...env, FILES: {
    async put(key, body) {
      const b = body instanceof ArrayBuffer || ArrayBuffer.isView(body) ? body : await new Response(body).arrayBuffer();
      if (b.byteLength > MAX) throw new Error('File lớn hơn 25 MB, vượt mức của kho miễn phí.');
      await kv.put(key, b, { metadata: { size: b.byteLength } });
      return { size: b.byteLength };
    },
    async get(key, opt) {
      let b = await kv.get(key, 'arrayBuffer');
      if (!b) return null;
      const size = b.byteLength, r = opt?.range;
      if (r) b = b.slice(r.offset, r.offset + r.length);
      return { size, body: new Response(b).body, arrayBuffer: async () => b };
    },
    async head(key) { const b = await kv.get(key, 'stream'); if (!b) return null; await b.cancel(); return {}; },
    delete: (key) => kv.delete(key),
  } };
}

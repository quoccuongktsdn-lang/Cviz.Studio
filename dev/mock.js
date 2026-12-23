// AI giả lập để thử thao tác mà không tốn lượt (npm run dev:mock). Bản chạy thật không bao giờ nạp file này.
import local from './local.js';
import { Runner } from '../src/index.js';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); Buffer.from(data).copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
// Ảnh PNG một màu, màu phụ thuộc seed: cùng seed ra đúng cùng ảnh.
async function png(w, h, seed) {
  const row = Buffer.alloc(1 + w * 3), raw = Buffer.alloc(row.length * h);
  for (let x = 0; x < w; x++) row.set([seed & 255, (seed >> 8) & 255, (seed >> 16) & 255], 1 + x * 3);
  for (let y = 0; y < h; y++) row.copy(raw, y * row.length);
  const z = Buffer.from(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', z), chunk('IEND', Buffer.alloc(0))]);
}
const AI = {
  async run(model, input) {
    if (!input.multipart) {
      const text = { summary_vi: 'Kết quả giả lập.', prompt_en: 'Mock prompt: image 1 is the source and its geometry stays unchanged.', title_vi: 'Phim giả lập', shots: [{ title_vi: 'Cảnh 1', image: 1, end_image: null, duration: 5, move: 'in', prompt_en: 'Slow dolly forward.' }, { title_vi: 'Cảnh 2', image: 1, end_image: null, duration: 5, move: 'right', prompt_en: 'Slow move right.' }] };
      return { choices: [{ message: { content: JSON.stringify(text) } }], usage: {} };
    }
    const f = await new Response(input.multipart.body, { headers: { 'content-type': input.multipart.contentType } }).formData();
    if (/MOCK_FAIL/.test(f.get('prompt'))) throw new Error('mock failure');
    if (/MOCK_SLOW/.test(f.get('prompt'))) await new Promise((r) => setTimeout(r, 6000));
    return { image: (await png(+f.get('width'), +f.get('height'), +f.get('seed'))).toString('base64') };
  },
};
export class MockRunner extends Runner { constructor(ctx, env) { super(ctx, { ...env, AI }); } }
export default {
  fetch: (request, env, ctx) => local.fetch(request, { ...env, AI }, ctx),
  scheduled: (event, env, ctx) => local.scheduled(event, { ...env, AI }, ctx),
};

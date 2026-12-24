import { DurableObject } from 'cloudflare:workers';
import { IMAGE_MODELS, VIDEO_MODELS, TABLE, LONG_EDGE, ASPECTS, LLMS, FREE_UNITS, PROVIDERS, MAX_REFS, estimate, gptSize, kleinSize, ltxSize } from '../public/models.js';
import { MODE_INFO } from '../public/prompts.js';
import { accessEmail } from './access.js';
import { withFiles, forModel, wipe } from './files.js';
import { cleanUi, pickSeed } from './params.js';
import { getKey, saveKey, dropKey, listKeys } from './keys.js';
import { analyzePrompt, motionPrompt, boardPrompt, parseJson } from './prompts.js';

const TABLES = [
  `CREATE TABLE IF NOT EXISTS members (email TEXT PRIMARY KEY, added_by TEXT, added_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, name TEXT, created_by TEXT, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, project TEXT, job TEXT, name TEXT, type TEXT, size INTEGER, w INTEGER, h INTEGER, created_by TEXT, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, project TEXT, kind TEXT, mode TEXT, model TEXT, params TEXT, inputs TEXT, shot TEXT, status TEXT, status_url TEXT, response_url TEXT, outputs TEXT DEFAULT '[]', error TEXT, est REAL, cost REAL, units REAL DEFAULT 0, claimed_at INTEGER DEFAULT 0, created_by TEXT, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS boards (id TEXT PRIMARY KEY, project TEXT, title TEXT, data TEXT, created_by TEXT, updated_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS keys (provider TEXT PRIMARY KEY, data TEXT, last4 TEXT, added_by TEXT, added_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS jobs_project ON jobs(project, created_at)`,
  `CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status)`,
  `CREATE INDEX IF NOT EXISTS assets_project ON assets(project, created_at)`,
];
const DEFAULT_BUDGET = 50;
const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'];
const MODES = [...Object.keys(MODE_INFO), 'video', 'board', 'sync', 'model3d'];

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const now = () => Date.now();
const newId = () => crypto.randomUUID();
const norm = (e) => String(e || '').trim().toLowerCase();
const monthStart = () => { const d = new Date(now() + 7 * 36e5); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 7 * 36e5; };

let ready;
const init = (env) => (ready ??= (async () => {
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(t)));
  // Bản cài trước chưa có cột này.
  try { await env.DB.prepare('ALTER TABLE jobs ADD COLUMN units REAL DEFAULT 0').run(); } catch {}
})().catch((e) => { ready = undefined; throw e; }));

// ---------- Ai được vào ----------
const idCache = new Map();
async function whoami(request, env, ctx) {
  const token = request.headers.get('cf-access-jwt-assertion');
  const hit = token && idCache.get(token);
  let email = hit && hit.until > now() ? hit.email : null;
  if (!email) {
    // Chỉ tin email do Cloudflare Access xác thực. Không có thì từ chối.
    email = norm(ctx.access ? (await ctx.access.getIdentity())?.email : await accessEmail(token, env.TEAM_DOMAIN, env.POLICY_AUD));
    if (!email) throw new Fail(403, 'NO_ACCESS');
    if (idCache.size > 200) idCache.clear();
    if (token) idCache.set(token, { email, until: now() + 3e5 });
  }
  const owner = !!env.OWNER_EMAIL && email === norm(env.OWNER_EMAIL);
  if (!owner && !(await env.DB.prepare('SELECT 1 FROM members WHERE email=?').bind(email).first())) throw new Fail(403, 'NOT_MEMBER:' + email);
  return { email, owner };
}

// ---------- fal.ai ----------
const auth = async (env) => ({ authorization: `Key ${await needKey(env, 'fal')}` });
async function needKey(env, provider) {
  const k = await getKey(env, provider);
  if (!k) throw new Fail(400, `Model này cần khóa ${PROVIDERS[provider].name}. Chủ app thêm khóa ở mục Model và khóa API.`);
  return k;
}
async function falFail(r) {
  const t = await r.text(); let d = t;
  try { const j = JSON.parse(t); d = j.detail ?? j.message ?? j.error ?? t; if (Array.isArray(d)) d = d.map((x) => x.msg || JSON.stringify(x)).join('; '); } catch {}
  d = String(typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400);
  if (r.status === 401) return 'fal.ai không nhận khóa API. Chủ app kiểm tra lại ở mục Model và khóa API.';
  if (r.status === 403 && /balance|locked|exhaust/i.test(d)) return 'Tài khoản fal.ai đã hết tiền. Nạp thêm tại fal.ai rồi chạy lại.';
  if (/content|policy|safety|sensitive/i.test(d) && r.status === 422) return 'Model từ chối vì bộ lọc nội dung. Đổi prompt hoặc ảnh rồi chạy lại. Chi tiết: ' + d;
  return `fal.ai báo lỗi ${r.status}: ${d}`;
}
async function toFal(env, asset, original) {
  if (!original) asset = await forModel(env, asset);
  const obj = await env.FILES.get(asset.key || asset.id);
  if (!obj) throw new Fail(404, 'Không tìm thấy ảnh đầu vào. Tải ảnh lên lại.');
  const r = await fetch(`${env.FAL_REST || 'https://rest.fal.ai'}/storage/upload/initiate?storage_type=fal-cdn-v3`, {
    method: 'POST', headers: { ...(await auth(env)), 'content-type': 'application/json', 'X-Fal-Object-Lifecycle': JSON.stringify({ expiration_duration_seconds: 86400 }) },
    body: JSON.stringify({ content_type: asset.type, file_name: asset.id + '.' + asset.type.split('/')[1] }),
  });
  if (!r.ok) throw new Fail(502, await falFail(r));
  const { upload_url, file_url } = await r.json();
  const fixed = new FixedLengthStream(obj.size);
  const pump = obj.body.pipeTo(fixed.writable);
  const [put] = await Promise.all([fetch(upload_url, { method: 'PUT', headers: { 'content-type': asset.type }, body: fixed.readable }), pump]);
  if (!put.ok) throw new Fail(502, 'Không gửi được ảnh sang fal.ai (lỗi ' + put.status + '). Thử lại.');
  return file_url;
}
async function getAssets(env, ids, project) {
  if (!Array.isArray(ids) || ids.length > 16 || ids.some((i) => typeof i !== 'string')) throw new Fail(400, 'Danh sách ảnh không hợp lệ.');
  if (!ids.length) return [];
  const { results } = await env.DB.prepare(`SELECT * FROM assets WHERE id IN (${ids.map(() => '?').join()})`).bind(...ids).all();
  return ids.map((i) => {
    const a = results.find((x) => x.id === i && x.project === project);
    if (!a) throw new Fail(404, 'Một ảnh đầu vào không còn trong dự án này.');
    if (!a.type.startsWith('image/')) throw new Fail(400, 'Đầu vào phải là ảnh.');
    return a;
  });
}

// ---------- Ngân sách ----------
const dayStart = () => Math.floor(now() / 864e5) * 864e5; // hạn mức Cloudflare làm mới lúc 00:00 UTC, tức 7 giờ sáng Việt Nam
const unitsToday = async (env) => (await env.DB.prepare(`SELECT COALESCE(SUM(units),0) s FROM jobs WHERE created_at>=? AND status!='failed'`).bind(dayStart()).first()).s;
const budgetOf = async (env) => +((await env.DB.prepare(`SELECT v FROM settings WHERE k='budget'`).first())?.v ?? DEFAULT_BUDGET);
const spentOf = async (env) => (await env.DB.prepare(`SELECT COALESCE(SUM(COALESCE(cost,est)),0) s FROM jobs WHERE created_at>=? AND status!='failed'`).bind(monthStart()).first()).s;

// Ghi tác vụ và kiểm tra trần ngân sách trong cùng một câu lệnh, để hai người bấm cùng lúc không vượt trần.
async function reserve(env, j) {
  const budget = await budgetOf(env), u = j.units || 0;
  const r = await env.DB.prepare(`INSERT INTO jobs (id,project,kind,mode,model,params,inputs,shot,status,est,units,created_by,created_at)
    SELECT ?,?,?,?,?,?,?,?,'sending',?,?,?,? WHERE (? = 0 OR (SELECT COALESCE(SUM(COALESCE(cost,est)),0) FROM jobs WHERE created_at>=? AND status!='failed') + ? <= ?)
      AND (? = 0 OR (SELECT COALESCE(SUM(units),0) FROM jobs WHERE created_at>=? AND status!='failed') + ? <= ?)`)
    .bind(j.id, j.project, j.kind, j.mode, j.model, JSON.stringify(j.params), JSON.stringify(j.inputs), j.shot || null, j.est, u, j.by, now(), j.est, monthStart(), j.est, budget, u, dayStart(), u, FREE_UNITS).run();
  if (!r.meta.changes && u && (await unitsToday(env)) + u > FREE_UNITS) throw new Fail(429, 'Hôm nay đã hết lượt miễn phí trên Cloudflare. Lượt mới có lúc 7 giờ sáng. Bạn có thể giảm số ảnh, chọn FLUX.2 klein 4B hoặc dùng model trả phí.');
  if (!r.meta.changes) throw new Fail(402, `Lần chạy này sẽ vượt trần $${budget} của tháng. Chủ app có thể nâng trần ở mục Thành viên.`);
}

// ---------- Model đọc ảnh ----------
const llmOf = async (env) => { const v = (await env.DB.prepare(`SELECT v FROM settings WHERE k='llm'`).first())?.v; return LLMS[v] ? v : 'gemma'; };
async function smallCopy(env, a, v) {
  const o = await env.FILES.get(a.id + '.' + v);
  if (!o) throw new Fail(409, 'Thiếu bản thu nhỏ của ảnh. Tải lại trang rồi chạy lại.');
  return Buffer.from(await o.arrayBuffer());
}
const CALLS = {
  async gemma(env, assets, p) {
    const imgs = await Promise.all(assets.map((a) => smallCopy(env, a, 'm')));
    let d;
    try {
      d = await env.AI.run(LLMS.gemma.id, {
        messages: [{ role: 'system', content: p.system }, { role: 'user', content: [...imgs.map((b) => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b.toString('base64') } })), { type: 'text', text: p.prompt }] }],
        max_completion_tokens: 6000, temperature: 0.5, chat_template_kwargs: { enable_thinking: false },
      });
    } catch (e) { throw new Fail(502, cfFail(e)); }
    const u = d.usage || {};
    return { text: d.choices?.[0]?.message?.content ?? d.response ?? '', cost: 0, units: (u.prompt_tokens || 0) * 9091e-6 + (u.completion_tokens || 0) * 27273e-6 };
  },
  async gemini(env, assets, p) {
    const key = await needKey(env, 'gemini'), imgs = await Promise.all(assets.map((a) => smallCopy(env, a, 'm')));
    const r = await fetch(`${env.GEMINI_BASE || 'https://generativelanguage.googleapis.com'}/v1beta/models/${LLMS.gemini.id}:generateContent`, {
      method: 'POST', headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: p.system }] }, contents: [{ role: 'user', parts: [...imgs.map((b) => ({ inlineData: { mimeType: 'image/jpeg', data: b.toString('base64') } })), { text: p.prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.6 } }),
    });
    if (r.status === 429) throw new Fail(429, 'Gemini đã hết lượt miễn phí lúc này. Chờ một lát, hoặc đổi model đọc ảnh sang Gemma 4.');
    if (!r.ok) throw new Fail(502, `Gemini báo lỗi ${r.status}. ${r.status === 400 || r.status === 403 ? 'Kiểm tra lại khóa Google Gemini.' : 'Thử lại sau ít phút.'}`);
    const d = await r.json();
    return { text: (d.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || '').join(''), cost: 0, units: 0 };
  },
  async fal(env, assets, p) {
    const urls = await Promise.all(assets.map((a) => toFal(env, a)));
    const r = await fetch(`${env.FAL_RUN || 'https://fal.run'}/openrouter/router/vision`, {
      method: 'POST', headers: { ...(await auth(env)), 'content-type': 'application/json' },
      body: JSON.stringify({ model: LLMS.fal.id, system_prompt: p.system, prompt: p.prompt, image_urls: urls, temperature: 0.6, max_tokens: 16000 }),
    });
    if (!r.ok) throw new Fail(502, await falFail(r));
    const d = await r.json();
    return { text: d.output || '', cost: d.usage?.cost || LLMS.fal.est, units: 0 };
  },
};
async function askLLM(env, me, project, mode, assets, p, check) {
  const id = newId(), which = await llmOf(env), L = LLMS[which];
  if (L.provider !== 'cf') await needKey(env, L.provider);
  await reserve(env, { id, project, kind: 'text', mode, model: which, params: {}, inputs: assets.map((a) => a.id), est: L.est, units: L.units, by: me.email });
  let cost = 0, units = 0, ran = false;
  const close = (error) => env.DB.prepare(`UPDATE jobs SET status=?, cost=?, units=?, error=? WHERE id=?`).bind(error && !ran ? 'failed' : 'done', cost, units, error || null, id).run();
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await CALLS[which](env, assets, p);
      ran = true; cost += r.cost; units += r.units;
      let out;
      try { out = check(parseJson(r.text)); } catch { continue; }
      await close();
      return out;
    }
    throw new Fail(502, `${L.name} trả về kết quả không đọc được. Bấm chạy lại, hoặc đổi model đọc ảnh ở mục Model và khóa API.`);
  } catch (e) {
    // Lượt đã chạy vẫn được tính dù kết quả hỏng.
    await close(String(e.message));
    throw e;
  }
}

// ---------- Model miễn phí chạy nền ----------
function cfFail(e) {
  const t = String(e?.message || e);
  if (/neuron|daily free|allocation|4006/i.test(t)) return 'Tài khoản Cloudflare đã hết lượt AI miễn phí hôm nay. Lượt mới có lúc 7 giờ sáng.';
  if (/flagged|nsfw|safety|3030/i.test(t)) return 'Model từ chối vì bộ lọc nội dung. Đổi prompt hoặc ảnh rồi chạy lại.';
  if (/capacity|3040|busy|429/i.test(t)) return 'Model miễn phí đang quá tải. Chờ một phút rồi chạy lại.';
  return 'Cloudflare AI báo lỗi: ' + t.slice(0, 300);
}
const ratioOf = (p, main) => { const [a, b] = p.aspect && p.aspect !== 'auto' ? p.aspect.split(':').map(Number) : [main.w || 1, main.h || 1]; return a / b; };

async function runKlein(env, j, p, assets) {
  const size = kleinSize(p.resolution, ratioOf(p, assets[0])), imgs = await Promise.all(assets.map((a) => smallCopy(env, a, 's'))), out = [];
  for (let n = 0; n < p.count; n++) {
    const f = new FormData();
    f.append('prompt', p.prompt); f.append('width', String(size.width)); f.append('height', String(size.height)); f.append('seed', String((p.seed ?? pickSeed()) + n));
    imgs.forEach((b, i) => f.append('input_image_' + i, new Blob([b], { type: 'image/jpeg' }), i + '.jpg'));
    const body = new Response(f);
    let r;
    try { r = await env.AI.run(IMAGE_MODELS[j.model].endpoint, { multipart: { body: body.body, contentType: body.headers.get('content-type') } }); }
    catch (e) { if (out.length) break; throw new Fail(502, cfFail(e)); }
    if (!r?.image) { if (out.length) break; throw new Fail(502, 'Model không trả về ảnh. Đổi prompt rồi chạy lại.'); }
    const b = Buffer.from(r.image, 'base64');
    out.push({ body: b, type: b[0] === 0x89 ? 'image/png' : b[0] === 0x52 ? 'image/webp' : 'image/jpeg', w: size.width, h: size.height });
  }
  return out;
}

// Gọi thẳng Google bằng khóa của chủ app.
async function runGoogle(env, j, p, assets) {
  const key = await needKey(env, 'google'), out = [];
  const imgs = await Promise.all(assets.map(async (x) => {
    const a = await forModel(env, x), o = await env.FILES.get(a.key || a.id);
    if (!o) throw new Fail(404, 'Không tìm thấy ảnh đầu vào.');
    return { type: 'image', mime_type: a.type, data: Buffer.from(await o.arrayBuffer()).toString('base64') };
  }));
  const body = JSON.stringify({
    model: IMAGE_MODELS[j.model].endpoint, store: false, input: [...imgs, { type: 'text', text: p.prompt }], generation_config: { thinking_level: 'high' },
    response_format: { type: 'image', mime_type: 'image/jpeg', image_size: p.resolution, ...(p.aspect !== 'auto' && { aspect_ratio: p.aspect }) },
  });
  for (let n = 0; n < p.count; n++) {
    const r = await fetch(`${env.GEMINI_BASE || 'https://generativelanguage.googleapis.com'}/v1beta/interactions`, { method: 'POST', headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, body });
    if (!r.ok) {
      if (out.length) break;
      const t = await r.text(); let d = t; try { d = JSON.parse(t).error?.message || t; } catch {}
      d = String(d).slice(0, 300);
      if (r.status === 429 || /billing|prepa|credit|quota|free tier/i.test(d)) throw new Fail(502, 'Google chưa cho khóa này chạy Nano Banana 3. Kiểm tra trong AI Studio: dự án đã bật thanh toán, số dư trả trước lớn hơn $0 và đã nhận tín dụng tháng. Chi tiết: ' + d);
      if (r.status === 401 || r.status === 403) throw new Fail(502, 'Google không nhận khóa này. Kiểm tra lại ở mục Model và khóa API.');
      throw new Fail(502, `Google báo lỗi ${r.status}: ${d}`);
    }
    // Lấy ảnh cuối cùng trong kết quả, bỏ qua ảnh nháp ở phần suy nghĩ.
    const d = await r.json(); let img = null;
    const parts = d.steps ? d.steps.filter((s) => s.type === 'model_output').flatMap((s) => s.content || []) : d.outputs || [];
    for (const c of parts) if (c?.type === 'image' && c.data) img = c;
    img ||= d.output_image?.data ? d.output_image : null;
    if (!img) { if (out.length) break; throw new Fail(502, 'Google không trả về ảnh, thường do bộ lọc nội dung. Đổi prompt hoặc ảnh rồi chạy lại.'); }
    const b = Buffer.from(img.data, 'base64');
    out.push({ body: b, type: b[0] === 0x89 ? 'image/png' : b[0] === 0x52 ? 'image/webp' : 'image/jpeg', w: null, h: null });
  }
  return out;
}

// Gọi một trang demo trên Hugging Face và đợi kết quả qua dòng sự kiện.
function space(base, token, label) {
  const h = { authorization: 'Bearer ' + token };
  const down = (r) => new Fail(502, `${label} trên Hugging Face không phản hồi (lỗi ${r.status}). Trang này do bên khác vận hành nên có lúc ngừng. Thử lại sau.`);
  return {
    async upload(env, asset) {
      asset = await forModel(env, asset);
      const src = await env.FILES.get(asset.key || asset.id);
      if (!src) throw new Fail(404, 'Không tìm thấy ảnh đầu vào.');
      const f = new FormData(); f.append('files', new Blob([await src.arrayBuffer()], { type: asset.type }), 'input.' + asset.type.split('/')[1]);
      const up = await fetch(base + '/gradio_api/upload', { method: 'POST', headers: h, body: f });
      if (!up.ok) throw down(up);
      return { path: (await up.json())[0], meta: { _type: 'gradio.FileData' } };
    },
    async call(name, args) {
      const c = await fetch(`${base}/gradio_api/call/v2/${name}`, { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify(args) });
      if (!c.ok) throw down(c);
      const ev = await fetch(`${base}/gradio_api/call/${name}/${encodeURIComponent((await c.json()).event_id)}`, { headers: h });
      if (!ev.ok) throw down(ev);
      let buf = '', kind = '', data;
      const reader = ev.body.pipeThrough(new TextDecoderStream()).getReader();
      read: for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (line.startsWith('event:')) kind = line.slice(6).trim();
          else if (line.startsWith('data:') && (kind === 'complete' || kind === 'error')) { data = line.slice(5).trim(); break read; }
        }
      }
      reader.cancel().catch(() => {});
      if (kind !== 'complete' || !data) throw new Fail(502, /quota|exceeded|GPU/i.test(data || '') ? 'Tài khoản Hugging Face đã hết phút GPU miễn phí hôm nay. Hạn mức làm mới 24 giờ sau lần dùng đầu.' : `${label} không chạy được lần này. Thường là do hết phút GPU miễn phí hoặc trang đang quá tải. Thử lại sau, hoặc chọn độ phân giải thấp hơn.`);
      return JSON.parse(data);
    },
    // Tự dựng địa chỉ thay vì tin url trong kết quả, để khóa không bị gửi sang nơi khác.
    async file(fd) {
      if (!fd?.path) throw new Fail(502, `${label} không trả về kết quả.`);
      const r = await fetch(`${base}/gradio_api/file=${fd.path}`, { headers: h });
      if (!r.ok) throw down(r);
      return r.arrayBuffer();
    },
  };
}

async function runLtx(env, j, p, assets) {
  const s = space(env.HF_SPACE || 'https://lightricks-ltx-2-5.hf.space', await needKey(env, 'hf'), 'LTX-2.5'), size = ltxSize(p.resolution, ratioOf(p, assets[0]));
  const [v] = await s.call('run', { prompt: p.prompt, image_path: await s.upload(env, assets[0]), ...size, duration_s: p.duration, seed: 42, decoder: 'conv', auto_len: false, randomize_seed: true, do_enhance: false });
  return [{ body: await s.file(v?.video || v), type: 'video/mp4', w: size.width, h: size.height }];
}

async function runMesh(env, j, p, assets) {
  const s = space(env.HF_SPACE || 'https://microsoft-trellis-2.hf.space', await needKey(env, 'hf'), 'TRELLIS.2');
  // Bước đầu tách vật thể khỏi nền, bước sau dựng khối.
  const [cut] = await s.call('preprocess_image', { input: await s.upload(env, assets[0]) });
  const [glb] = await s.call('generate_glb', { image: { path: cut.path, meta: { _type: 'gradio.FileData' } }, seed: Math.floor(Math.random() * 2147483647), resolution: p.resolution, decimation_target: 300000, texture_size: 2048 });
  return [{ body: await s.file(glb), type: 'model/gltf-binary', w: null, h: null }];
}

export class Runner extends DurableObject {
  async start(id) { await this.ctx.storage.put('id', id); await this.ctx.storage.setAlarm(Date.now()); }
  async alarm() {
    const env = withFiles(this.env), id = await this.ctx.storage.get('id');
    await init(env);
    // Chỉ chạy đúng một lần, kể cả khi hệ thống gọi lại.
    const claim = id && await env.DB.prepare(`UPDATE jobs SET claimed_at=? WHERE id=? AND status='running' AND claimed_at=0`).bind(now(), id).run();
    if (claim?.meta.changes) {
      const j = await rawJob(env, id), saved = [];
      try {
        const p = JSON.parse(j.params), assets = await getAssets(env, JSON.parse(j.inputs), j.project);
        const prov = j.kind === 'model' ? 'mesh' : TABLE(j.kind)[j.model].provider;
        const outs = await { mesh: runMesh, hf: runLtx, cf: runKlein, google: runGoogle }[prov](env, j, p, assets);
        for (const o of outs) { const aid = newId(), put = await env.FILES.put(aid, o.body, { httpMetadata: { contentType: o.type } }); saved.push({ aid, type: o.type, size: put.size, w: o.w, h: o.h }); }
        await finish(env, j, saved, j.est > 0 ? +(j.est * saved.length / (p.count || 1)).toFixed(4) : 0);
      } catch (e) {
        if (!(e instanceof Fail)) console.error(e.stack || e);
        await Promise.all(saved.map((a) => env.FILES.delete(a.aid)));
        await fail(env, id, e instanceof Fail ? e.message : 'Tác vụ bị gián đoạn. Bấm chạy lại.');
      }
    }
    await this.ctx.storage.deleteAll();
  }
}
const str = (v, max = 4000) => String(v ?? '').slice(0, max);

// ---------- Tạo ảnh và video ----------
function falInput(kind, model, p, urls, main) {
  if (kind === 'model') return { image_url: urls[0], resolution: p.resolution, texture_size: '2048' };
  if (model === 'seedvr') return { image_url: urls[0], upscale_mode: 'factor', upscale_factor: +(LONG_EDGE[p.resolution] / Math.max(main.w || 1024, main.h || 1024)).toFixed(3), output_format: 'jpg' };
  if (kind === 'video') {
    if (model === 'seedance') return { prompt: p.prompt, image_url: urls[0], ...(urls[1] && { end_image_url: urls[1] }), resolution: p.resolution, duration: String(p.duration), generate_audio: !!p.audio, codec: 'H264', bitrate_mode: 'high' };
    return { prompt: p.prompt, start_image_url: urls[0], ...(urls[1] && { end_image_url: urls[1] }), resolution: p.resolution, duration: p.duration };
  }
  if (model === 'nano') return { prompt: p.prompt, image_urls: urls, num_images: p.count, resolution: p.resolution, aspect_ratio: p.aspect, output_format: 'png', limit_generations: true, thinking_level: 'high' };
  const [a, b] = p.aspect === 'auto' ? [main.w, main.h] : p.aspect.split(':').map(Number);
  return { prompt: p.prompt, image_urls: urls, num_images: p.count, image_size: gptSize(p.resolution, a / b), quality: 'high', output_format: 'png' };
}

async function createJob(env, me, b) {
  await project(env, b.project);
  const kind = ['video', 'model'].includes(b.kind) ? b.kind : 'image';
  if (!MODES.includes(b.mode)) throw new Fail(400, 'Chế độ không hợp lệ.');
  const m = TABLE(kind)[b.model];
  if (!m || (m.only && m.only !== b.mode)) throw new Fail(400, 'Model không hợp lệ.');
  const prompt = kind === 'model' ? 'Ảnh thành 3D' : str(b.params?.prompt, 12000).trim();
  if (prompt.length < 3) throw new Fail(400, 'Prompt đang trống.');
  const p = { prompt, resolution: b.params.resolution };
  if (kind === 'video') {
    p.duration = b.params.duration; p.audio = m.audio && !!b.params.audio;
    if (!Number.isInteger(p.duration) || p.duration < m.min || p.duration > m.max) throw new Fail(400, `${m.name} nhận thời lượng từ ${m.min} đến ${m.max} giây.`);
  } else if (kind === 'image') {
    p.count = m.only ? 1 : b.params.count; p.aspect = b.params.aspect;
    if (!Number.isInteger(p.count) || p.count < 1 || p.count > 4) throw new Fail(400, 'Số ảnh phải từ 1 đến 4.');
    if (!ASPECTS.includes(p.aspect)) throw new Fail(400, 'Tỉ lệ khung không hợp lệ.');
    if (b.params.label) p.label = str(b.params.label, 60);
    if ([2, 3, 4].includes(b.params.grid)) p.grid = b.params.grid;
    // Vùng khoanh: id ảnh gốc, khung đã cắt (c) và khung người dùng vẽ (r), tính theo tỉ lệ 0 đến 1.
    const g = b.params.region, box = (a) => Array.isArray(a) && a.length === 4 && a.every((n) => typeof n === 'number' && n >= 0 && n <= 1);
    if (g && box(g.c) && box(g.r) && (await getAssets(env, [g.id], b.project)).length) p.region = { id: str(g.id, 60), c: g.c, r: g.r };
  }
  // Seed chỉ có tác dụng với FLUX.2 klein. Cùng seed cho ảnh gần giống, Cloudflare không bảo đảm trùng hoàn toàn.
  if (m.provider === 'cf') p.seed = pickSeed(b.params.seed);
  const ui = cleanUi(b.params.ui);
  if (ui) p.ui = ui;
  const est = estimate(kind, b.model, p);
  if (est === null) throw new Fail(400, `${m.name} không hỗ trợ độ phân giải ${str(p.resolution, 10)}.`);
  if (kind !== 'image' && est > 0 && b.confirmed !== true) throw new Fail(400, 'Lệnh này cần được xác nhận chi phí trước khi chạy.');
  const assets = await getAssets(env, b.inputs, b.project);
  const max = kind === 'model' ? 1 : kind === 'video' ? (m.noEnd ? 1 : 2) : Math.min(m.maxInputs || 99, 1 + MAX_REFS);
  if (!assets.length || assets.length > max) throw new Fail(400, `${m.name} nhận tối đa ${max} ảnh đầu vào.`);
  if (m.only && Math.max(assets[0].w || 0, assets[0].h || 0) >= LONG_EDGE[p.resolution]) throw new Fail(400, `Ảnh gốc đã lớn hơn ${p.resolution}. Chọn độ phân giải cao hơn.`);
  const kl = m.provider === 'cf' && kleinSize(p.resolution, ratioOf(p, assets[0]));
  const units = kl ? +(m.units(kl.width, kl.height, assets.length) * p.count).toFixed(2) : 0;
  if (m.provider in PROVIDERS) await needKey(env, m.provider);
  if (m.provider === 'local') return saveLocal(env, me, b, p, assets);
  const id = newId();
  await reserve(env, { units, id, project: b.project, kind, mode: b.mode, model: b.model, params: p, inputs: b.inputs, shot: b.shot ? str(b.shot, 100) : null, est, by: me.email });
  if (m.provider === 'hand') {
    await env.DB.prepare(`UPDATE jobs SET status='waiting' WHERE id=?`).bind(id).run();
    return getJob(env, id);
  }
  try {
    if (m.provider !== 'fal') {
      if (m.provider === 'cf') await Promise.all(assets.map(async (a) => { if (!(await env.FILES.head(a.id + '.s'))) throw new Fail(409, 'Thiếu bản thu nhỏ của ảnh. Tải lại trang rồi chạy lại.'); }));
      await env.DB.prepare(`UPDATE jobs SET status='running' WHERE id=?`).bind(id).run();
      await env.RUNNER.get(env.RUNNER.idFromName(id)).start(id);
      return getJob(env, id);
    }
    const urls = await Promise.all(assets.map((a) => toFal(env, a, m.only === 'upscale')));
    const r = await fetch(`${env.FAL_QUEUE || 'https://queue.fal.run'}/${m.endpoint}`, {
      method: 'POST', headers: { ...(await auth(env)), 'content-type': 'application/json' }, body: JSON.stringify(falInput(kind, b.model, p, urls, assets[0])),
    });
    if (!r.ok) throw new Fail(502, await falFail(r));
    const q = await r.json();
    await env.DB.prepare(`UPDATE jobs SET status='running', status_url=?, response_url=? WHERE id=?`).bind(q.status_url, q.response_url, id).run();
  } catch (e) {
    await env.DB.prepare(`UPDATE jobs SET status='failed', error=? WHERE id=?`).bind(String(e.message).slice(0, 500), id).run();
    throw e;
  }
  return getJob(env, id);
}

// Ảnh người dùng tạo trong Google Flow rồi đưa về cho một lượt đang chờ.
async function handResult(env, me, id, list) {
  const j = await getJob(env, id), ids = [...new Set(Array.isArray(list) ? list.map((x) => str(x, 60)) : [])];
  if (j.status !== 'waiting') throw new Fail(409, 'Lượt này đã có kết quả.');
  if (!ids.length || ids.length > 4) throw new Fail(400, 'Mỗi lượt nhận từ 1 đến 4 ảnh.');
  const { results } = await env.DB.prepare(`SELECT id FROM assets WHERE project=? AND job IS NULL AND created_by=? AND type LIKE 'image/%' AND id IN (${ids.map(() => '?').join()})`).bind(j.project, me.email, ...ids).all();
  if (results.length !== ids.length) throw new Fail(400, 'Không tìm thấy ảnh vừa tải lên.');
  const r = await env.DB.prepare(`UPDATE jobs SET status='done', cost=0, outputs=? WHERE id=? AND status='waiting'`).bind(JSON.stringify(ids), id).run();
  if (!r.meta.changes) throw new Fail(409, 'Lượt này đã có kết quả.');
  await env.DB.batch(ids.map((a) => env.DB.prepare('UPDATE assets SET job=? WHERE id=?').bind(id, a)));
  return getJob(env, id);
}

// Video dựng sẵn trên trình duyệt: chỉ cần ghi nhận kết quả.
async function saveLocal(env, me, b, p, assets) {
  const v = await env.DB.prepare(`SELECT * FROM assets WHERE id=? AND project=? AND job IS NULL AND type='video/mp4' AND created_by=?`).bind(str(b.output, 60), b.project, me.email).first();
  if (!v) throw new Fail(400, 'Không tìm thấy video vừa dựng.');
  const id = newId();
  await reserve(env, { id, project: b.project, kind: 'video', mode: b.mode, model: b.model, params: p, inputs: assets.map((a) => a.id), shot: b.shot ? str(b.shot, 100) : null, est: 0, by: me.email });
  await env.DB.batch([
    env.DB.prepare(`UPDATE jobs SET status='done', cost=0, outputs=? WHERE id=?`).bind(JSON.stringify([v.id]), id),
    env.DB.prepare(`UPDATE assets SET job=? WHERE id=?`).bind(id, v.id),
  ]);
  return getJob(env, id);
}

const shape = (j) => j && ({ id: j.id, project: j.project, kind: j.kind, mode: j.mode, model: j.model, params: JSON.parse(j.params), inputs: JSON.parse(j.inputs), shot: j.shot, status: j.status === 'sending' || j.status === 'saving' ? 'running' : j.status, outputs: JSON.parse(j.outputs || '[]'), error: j.error, est: j.est, cost: j.cost, by: j.created_by, at: j.created_at });
const rawJob = (env, id) => env.DB.prepare('SELECT * FROM jobs WHERE id=?').bind(id).first();
const getJob = async (env, id) => { const j = shape(await rawJob(env, id)); if (!j) throw new Fail(404, 'Không tìm thấy tác vụ.'); return j; };

// Hỏi fal.ai xem xong chưa; xong thì chép kết quả về kho riêng.
async function refresh(env, id) {
  const j = await rawJob(env, id);
  if (!j) return;
  if (j.status === 'sending' && now() - j.created_at > 3e5) { await fail(env, id, 'Gửi tác vụ bị gián đoạn. Bấm chạy lại.'); return; }
  const stale = j.status === 'saving' && now() - j.claimed_at > 18e4;
  if (j.status !== 'running' && !stale) return;
  if (!j.status_url) { if (now() - j.created_at > 12e5) await fail(env, id, 'Quá 20 phút chưa có kết quả. Bấm chạy lại.'); return; }
  const s = await fetch(j.status_url, { headers: await auth(env) });
  if (s.status >= 500 || s.status === 429) return;
  if (!s.ok) return fail(env, id, await falFail(s));
  const st = await s.json();
  if (st.status !== 'COMPLETED') return;
  const claim = await env.DB.prepare(`UPDATE jobs SET status='saving', claimed_at=? WHERE id=? AND status=? AND claimed_at=?`).bind(now(), id, j.status, j.claimed_at).run();
  if (!claim.meta.changes) return;
  const saved = [];
  try {
    const r = await fetch(j.response_url, { headers: await auth(env) });
    if (r.status >= 500 && !st.error) { await env.DB.prepare(`UPDATE jobs SET status='running' WHERE id=?`).bind(id).run(); return; }
    if (!r.ok) return fail(env, id, await falFail(r));
    const d = await r.json();
    const mesh = d.model_glb || d.model_mesh, files = mesh ? [mesh] : d.video ? [d.video] : d.image ? [d.image] : d.images || [];
    if (!files.length) return fail(env, id, 'Model không trả về kết quả. Đổi prompt rồi chạy lại.');
    const units = parseFloat(r.headers.get('x-fal-billable-units'));
    const cost = d.usage?.cost ?? (j.model === 'gpt' && units > 0 ? units : null);
    for (const f of files) {
      const res = await fetch(f.url);
      if (!res.ok) throw new Error('download ' + res.status);
      const type = mesh ? 'model/gltf-binary' : d.video ? 'video/mp4' : ['image/png', 'image/jpeg', 'image/webp'].includes(f.content_type) ? f.content_type : 'image/png';
      const aid = newId();
      const len = +res.headers.get('content-length');
      let body;
      if (len && !res.headers.get('content-encoding')) { const fx = new FixedLengthStream(len); res.body.pipeTo(fx.writable).catch(() => {}); body = fx.readable; } else body = await res.arrayBuffer();
      const obj = await env.FILES.put(aid, body, { httpMetadata: { contentType: type } });
      saved.push({ aid, type, size: obj.size, w: f.width || null, h: f.height || null });
    }
    await finish(env, j, saved, cost);
  } catch (e) {
    await Promise.all(saved.map((a) => env.FILES.delete(a.aid)));
    if (/25 MB/.test(e.message)) return fail(env, id, e.message + ' Chọn độ phân giải thấp hơn.');
    // fal.ai chỉ giữ kết quả có hạn: thử lại trong 24 giờ rồi mới báo hỏng.
    if (now() - j.created_at > 864e5) return fail(env, id, 'Không tải được kết quả về kho: ' + e.message);
    await env.DB.prepare(`UPDATE jobs SET status='running' WHERE id=?`).bind(id).run();
  }
}
const finish = (env, j, saved, cost) => env.DB.batch([
  ...saved.map((a) => env.DB.prepare(`INSERT INTO assets (id,project,job,name,type,size,w,h,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(a.aid, j.project, j.id, `${j.mode}-${j.model}`, a.type, a.size, a.w, a.h, j.created_by, now())),
  env.DB.prepare(`UPDATE jobs SET status='done', outputs=?, cost=?, error=NULL WHERE id=?`).bind(JSON.stringify(saved.map((a) => a.aid)), cost, j.id),
]);
const fail = (env, id, msg) => env.DB.prepare(`UPDATE jobs SET status='failed', error=? WHERE id=?`).bind(String(msg).slice(0, 500), id).run();

// Thử khóa bằng một lệnh không tốn tiền trước khi lưu.
async function testKey(env, provider, key) {
  const [url, init] = {
    fal: [`${env.FAL_REST || 'https://rest.fal.ai'}/storage/upload/initiate?storage_type=fal-cdn-v3`, { method: 'POST', headers: { authorization: 'Key ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ content_type: 'image/png', file_name: 'test.png' }) }],
    hf: [`${env.HF_API || 'https://huggingface.co'}/api/whoami-v2`, { headers: { authorization: 'Bearer ' + key } }],
    gemini: [`${env.GEMINI_BASE || 'https://generativelanguage.googleapis.com'}/v1beta/models?pageSize=1`, { headers: { 'x-goog-api-key': key } }],
    google: [`${env.GEMINI_BASE || 'https://generativelanguage.googleapis.com'}/v1beta/models?pageSize=1`, { headers: { 'x-goog-api-key': key } }],
  }[provider];
  let r;
  try { r = await fetch(url, init); } catch { throw new Fail(502, `Chưa kết nối được tới ${PROVIDERS[provider].name}. Thử lại sau ít phút.`); }
  if ([400, 401, 403].includes(r.status)) throw new Fail(400, `${PROVIDERS[provider].name} không nhận khóa này. Kiểm tra lại khóa và quyền của khóa.`);
  if (!r.ok) throw new Fail(502, `${PROVIDERS[provider].name} đang lỗi (${r.status}) nên chưa kiểm tra được khóa. Thử lại sau.`);
}

const project = async (env, id) => {
  const p = id && await env.DB.prepare('SELECT * FROM projects WHERE id=?').bind(String(id)).first();
  if (!p) throw new Fail(404, 'Không tìm thấy dự án.');
  return p;
};
const ownerOnly = (me) => { if (!me.owner) throw new Fail(403, 'Chỉ chủ app làm được việc này.'); };

// ---------- Đường dẫn API ----------
async function api(request, env, me, url) {
  const m = request.method, [, , root, id] = url.pathname.split('/');
  if (m !== 'GET' && request.headers.get('x-cviz') !== '1') throw new Fail(403, 'Yêu cầu không hợp lệ.');
  const body = async () => { try { return (await request.json()) || {}; } catch { throw new Fail(400, 'Dữ liệu gửi lên không hợp lệ.'); } };
  const route = `${m} ${root}${id ? '/:id' : ''}`;
  const q = url.searchParams;

  switch (route) {
    case 'GET me': return json({ ...me, budget: await budgetOf(env), spent: await spentOf(env), llm: await llmOf(env), units: await unitsToday(env), maxFile: env.FILES_KV ? 24e6 : 95e6, has: Object.fromEntries((await listKeys(env)).map((k) => [k.provider, true])) });

    case 'GET projects': return json((await env.DB.prepare('SELECT id,name,created_by,created_at FROM projects ORDER BY created_at DESC').all()).results);
    case 'POST projects': {
      const name = str((await body()).name, 80).trim();
      if (!name) throw new Fail(400, 'Đặt tên cho dự án.');
      const p = { id: newId(), name };
      await env.DB.prepare('INSERT INTO projects VALUES (?,?,?,?)').bind(p.id, name, me.email, now()).run();
      return json(p);
    }

    case 'POST assets': {
      const type = request.headers.get('content-type');
      if (!UPLOAD_TYPES.includes(type)) throw new Fail(415, 'Chỉ nhận ảnh JPG, PNG, WebP hoặc video MP4.');
      const size = +request.headers.get('content-length');
      if (!size || size > (env.FILES_KV ? 24e6 : 95e6)) throw new Fail(413, `File phải nhỏ hơn ${env.FILES_KV ? 24 : 95} MB.`);
      await project(env, q.get('project'));
      const a = { id: newId(), name: str(q.get('name'), 120) || 'anh', type, size, w: +q.get('w') || null, h: +q.get('h') || null };
      await env.FILES.put(a.id, request.body, { httpMetadata: { contentType: type } });
      await env.DB.prepare(`INSERT INTO assets (id,project,name,type,size,w,h,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)`).bind(a.id, q.get('project'), a.name, type, size, a.w, a.h, me.email, now()).run();
      return json(a);
    }
    case 'PUT assets/:id': {
      // Bản phụ của ảnh: s dưới 512 điểm ảnh, m khoảng 1024, l tối đa 3072 để gửi model khi ảnh gốc quá lớn.
      const v = q.get('v'), size = +request.headers.get('content-length');
      if (!['s', 'm', 'l'].includes(v) || request.headers.get('content-type') !== 'image/jpeg' || !size || size > (v === 'l' ? 12e6 : 2e6)) throw new Fail(400, 'Bản thu nhỏ không hợp lệ.');
      if (!(await env.DB.prepare('SELECT 1 FROM assets WHERE id=?').bind(id).first())) throw new Fail(404, 'Không tìm thấy ảnh.');
      await env.FILES.put(`${id}.${v}`, request.body, { httpMetadata: { contentType: 'image/jpeg' } });
      return json({ ok: true });
    }
    case 'GET assets': return json((await env.DB.prepare('SELECT id,job,name,type,w,h,created_by,created_at FROM assets WHERE project=? ORDER BY created_at DESC LIMIT 500').bind(q.get('project')).all()).results);

    case 'GET assets/:id': {
      const a = await env.DB.prepare('SELECT id,job,name,type,w,h,created_by,created_at FROM assets WHERE id=?').bind(id).first();
      if (!a) throw new Fail(404, 'Ảnh này đã bị xóa.');
      return json(a);
    }
    case 'DELETE assets/:id': {
      const a = await env.DB.prepare('SELECT * FROM assets WHERE id=?').bind(id).first();
      if (!a) throw new Fail(404, 'Ảnh này đã bị xóa.');
      if (a.created_by !== me.email) ownerOnly(me);
      if (a.job) throw new Fail(400, 'Đây là kết quả của một lần chạy. Mở kết quả đó rồi bấm Xóa.');
      const like = `%${id}%`;
      if (await env.DB.prepare(`SELECT 1 FROM jobs WHERE status IN ('running','saving','sending') AND inputs LIKE ? LIMIT 1`).bind(like).first()) throw new Fail(409, 'Có tác vụ đang dùng ảnh này. Chờ xong rồi xóa.');
      const board = await env.DB.prepare('SELECT title FROM boards WHERE data LIKE ? LIMIT 1').bind(like).first();
      if (board) throw new Fail(409, `Kịch bản “${board.title}” đang dùng ảnh này. Đổi ảnh trong kịch bản trước.`);
      await wipe(env, [id]);
      await env.DB.prepare('DELETE FROM assets WHERE id=?').bind(id).run();
      return json({ ok: true });
    }
    case 'GET storage': return json({ used: (await env.DB.prepare('SELECT COALESCE(SUM(size),0) s FROM assets').first()).s, limit: env.FILES_KV ? 1e9 : null });

    case 'DELETE projects/:id': {
      // Xóa từng đợt nhỏ, giao diện gọi lại cho tới khi hết. Đứt giữa chừng thì gọi lại để xóa tiếp.
      ownerOnly(me); await project(env, id);
      if (await env.DB.prepare(`SELECT 1 FROM jobs WHERE project=? AND status IN ('running','saving','sending') LIMIT 1`).bind(id).first()) throw new Fail(409, 'Dự án còn tác vụ đang chạy. Chờ xong rồi xóa.');
      const { results } = await env.DB.prepare('SELECT id FROM assets WHERE project=? LIMIT 10').bind(id).all(), ids = results.map((r) => r.id);
      if (ids.length) {
        await wipe(env, ids);
        await env.DB.prepare(`DELETE FROM assets WHERE id IN (${ids.map(() => '?').join()})`).bind(...ids).run();
      }
      const left = (await env.DB.prepare('SELECT COUNT(*) n FROM assets WHERE project=?').bind(id).first()).n;
      // Giữ dòng chi phí để ngân sách tháng vẫn đúng.
      if (!left) await env.DB.batch([
        env.DB.prepare(`UPDATE jobs SET kind='text', inputs='[]', outputs='[]', params='{}' WHERE project=?`).bind(id),
        env.DB.prepare('DELETE FROM boards WHERE project=?').bind(id),
        env.DB.prepare('DELETE FROM projects WHERE id=?').bind(id),
      ]);
      return json({ left });
    }

    case 'GET files/:id': {
      const a = await env.DB.prepare('SELECT * FROM assets WHERE id=?').bind(id).first();
      if (!a) throw new Fail(404, 'Không tìm thấy file.');
      const h = new Headers({ 'content-type': a.type, 'cache-control': 'private, max-age=31536000, immutable', 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" });
      if (q.has('dl')) h.set('content-disposition', `attachment; filename="${a.name.replace(/[^\w.-]/g, '_')}-${a.id.slice(0, 6)}.${a.type.split('/')[1].replace('jpeg', 'jpg').replace('gltf-binary', 'glb')}"`);
      const rm = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
      if (rm && (rm[1] || rm[2])) {
        const start = rm[1] ? +rm[1] : Math.max(0, a.size - +rm[2]);
        const end = rm[1] && rm[2] ? Math.min(+rm[2], a.size - 1) : a.size - 1;
        if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${a.size}` } });
        const o = await env.FILES.get(id, { range: { offset: start, length: end - start + 1 } });
        if (!o) throw new Fail(404, 'Không tìm thấy file.');
        h.set('content-range', `bytes ${start}-${end}/${a.size}`); h.set('content-length', String(end - start + 1));
        return new Response(o.body, { status: 206, headers: h });
      }
      const o = await env.FILES.get(id);
      if (!o) throw new Fail(404, 'Không tìm thấy file.');
      h.set('content-length', String(o.size));
      return new Response(o.body, { headers: h });
    }

    case 'POST jobs': return json(await createJob(env, me, await body()));
    case 'GET jobs': return json((await env.DB.prepare(`SELECT * FROM jobs WHERE project=? AND kind!='text' ORDER BY created_at DESC LIMIT 300`).bind(q.get('project')).all()).results.map(shape));
    case 'GET jobs/:id': await refresh(env, id); return json(await getJob(env, id));
    case 'PUT jobs/:id': return json(await handResult(env, me, id, (await body()).outputs));
    case 'DELETE jobs/:id': {
      const j = await getJob(env, id);
      if (j.by !== me.email) ownerOnly(me);
      if (j.status === 'running') throw new Fail(409, 'Tác vụ đang chạy, chờ xong rồi xóa.');
      const used = await env.DB.prepare(`SELECT 1 FROM jobs WHERE status IN ('sending') AND project=? LIMIT 1`).bind(j.project).first();
      if (used) throw new Fail(409, 'Có tác vụ đang gửi ảnh. Thử lại sau vài giây.');
      await wipe(env, j.outputs);
      // Giữ dòng chi phí để ngân sách tháng vẫn đúng.
      await env.DB.batch([
        env.DB.prepare('DELETE FROM assets WHERE job=?').bind(id),
        env.DB.prepare(`UPDATE jobs SET kind='text', outputs='[]', params='{}' WHERE id=?`).bind(id),
      ]);
      return json({ ok: true });
    }

    case 'POST analyze': {
      const b = await body();
      const main = b.main ? await getAssets(env, [b.main], b.project) : [];
      const refs = await getAssets(env, b.refs || [], b.project);
      if (!main.length && !refs.length) throw new Fail(400, 'Thêm ít nhất một ảnh để phân tích.');
      const need = (o) => { if (typeof o.prompt_en !== 'string' || o.prompt_en.length < 20) throw 0; return o; };
      const p = b.target === 'video'
        ? motionPrompt({ hasEnd: refs.length > 0, duration: +b.options?.duration || 5, camera: str(b.options?.camera, 200), notes: str(b.notes) })
        : analyzePrompt({ target: MODE_INFO[b.target] ? b.target : 'general', nMain: main.length, nRefs: refs.length, notes: str(b.notes), options: b.options });
      return json(await askLLM(env, me, b.project, 'analyze', [...main, ...refs], p, need));
    }

    case 'POST boards': {
      const b = await body();
      const vm = VIDEO_MODELS[b.model];
      if (!vm) throw new Fail(400, 'Model không hợp lệ.');
      const seconds = Math.min(180, Math.max(5, Math.round(+b.seconds || 30)));
      const assets = await getAssets(env, b.images, b.project);
      if (!assets.length || assets.length > 12) throw new Fail(400, 'Chọn từ 1 đến 12 ảnh.');
      const out = await askLLM(env, me, b.project, 'board', assets, boardPrompt({ n: assets.length, brief: str(b.brief), seconds, aspect: str(b.aspect, 10), model: vm, audience: str(b.audience, 200) }), (o) => {
        if (!Array.isArray(o.shots) || !o.shots.length) throw 0;
        const pick = (n) => assets[Math.round(+n) - 1]?.id;
        const shots = o.shots.slice(0, 40).map((s) => {
          if (typeof s.prompt_en !== 'string' || !pick(s.image)) throw 0;
          return { id: newId(), title: str(s.title_vi, 200), image: pick(s.image), end: (s.end_image && s.end_image !== s.image && pick(s.end_image)) || null, duration: Math.min(vm.max, Math.max(vm.min, Math.round(+s.duration) || 5)), camera: str(s.camera_vi, 400), move: ['in', 'out', 'left', 'right', 'orbit', 'up', 'drone', 'light'].includes(s.move) ? s.move : 'in', action: str(s.action_vi, 800), prompt: str(s.prompt_en) };
        });
        return { title: str(o.title_vi, 200) || 'Kịch bản', concept: str(o.concept_vi, 2000), music: str(o.music_vi, 500), aspect: str(b.aspect, 10), model: b.model, shots };
      });
      const row = { id: newId(), title: out.title, data: out };
      await env.DB.prepare('INSERT INTO boards VALUES (?,?,?,?,?,?)').bind(row.id, b.project, row.title, JSON.stringify(out), me.email, now()).run();
      return json(row);
    }
    case 'GET boards': return json((await env.DB.prepare('SELECT * FROM boards WHERE project=? ORDER BY updated_at DESC').bind(q.get('project')).all()).results.map((r) => ({ ...r, data: JSON.parse(r.data) })));
    case 'PUT boards/:id': {
      const data = (await body()).data, s = JSON.stringify(data);
      if (!data || !Array.isArray(data.shots) || s.length > 4e5) throw new Fail(400, 'Kịch bản không hợp lệ.');
      const r = await env.DB.prepare('UPDATE boards SET data=?, title=?, updated_at=? WHERE id=?').bind(s, str(data.title, 200), now(), id).run();
      if (!r.meta.changes) throw new Fail(404, 'Kịch bản này đã bị xóa.');
      return json({ ok: true });
    }
    case 'DELETE boards/:id': await env.DB.prepare('DELETE FROM boards WHERE id=?').bind(id).run(); return json({ ok: true });

    case 'GET keys': ownerOnly(me); return json({ keys: await listKeys(env), llm: await llmOf(env), units: await unitsToday(env) });
    case 'PUT keys/:id': {
      ownerOnly(me);
      if (!PROVIDERS[id]) throw new Fail(400, 'Không có nhà cung cấp này.');
      const key = str((await body()).key, 400).trim();
      if (key.length < 10 || /[^\x21-\x7e]/.test(key)) throw new Fail(400, 'Khóa chưa đúng. Sao chép lại toàn bộ khóa rồi dán vào.');
      await testKey(env, id, key);
      await saveKey(env, id, key, me.email);
      return json({ ok: true });
    }
    case 'DELETE keys/:id': {
      ownerOnly(me); await dropKey(env, id);
      if (LLMS[await llmOf(env)].provider === id) await env.DB.prepare(`DELETE FROM settings WHERE k='llm'`).run();
      return json({ ok: true });
    }
    case 'PUT llm': {
      ownerOnly(me);
      const v = (await body()).llm;
      if (!LLMS[v]) throw new Fail(400, 'Model không hợp lệ.');
      if (LLMS[v].provider !== 'cf') await needKey(env, LLMS[v].provider);
      await env.DB.prepare(`INSERT INTO settings VALUES ('llm',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(v).run();
      return json({ ok: true });
    }

    case 'GET members': {
      ownerOnly(me);
      const [mem, use] = await env.DB.batch([
        env.DB.prepare('SELECT email,added_at FROM members ORDER BY added_at'),
        env.DB.prepare(`SELECT created_by email, SUM(COALESCE(cost,est)) usd, COUNT(*) n FROM jobs WHERE created_at>=? AND status!='failed' GROUP BY created_by`).bind(monthStart()),
      ]);
      return json({ owner: me.email, members: mem.results, usage: use.results });
    }
    case 'POST members': {
      ownerOnly(me);
      const e = norm((await body()).email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) throw new Fail(400, 'Email chưa đúng. Ví dụ: ten@gmail.com');
      await env.DB.prepare('INSERT OR IGNORE INTO members VALUES (?,?,?)').bind(e, me.email, now()).run();
      return json({ ok: true });
    }
    case 'DELETE members/:id': ownerOnly(me); await env.DB.prepare('DELETE FROM members WHERE email=?').bind(norm(decodeURIComponent(id))).run(); return json({ ok: true });
    case 'PUT budget': {
      ownerOnly(me);
      const v = +(await body()).budget;
      if (!(v >= 0 && v <= 100000)) throw new Fail(400, 'Nhập số tiền từ 0 trở lên.');
      await env.DB.prepare(`INSERT INTO settings VALUES ('budget',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(String(v)).run();
      return json({ ok: true });
    }
  }
  throw new Fail(404, 'Không có chức năng này.');
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (title, text) => new Response(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#4a4a4a;color:#f2f2f2;font:16px/1.6 system-ui"><div style="max-width:30rem;padding:24px"><h1 style="font-size:22px">${title}</h1><p>${text}</p>`, { status: 403, headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' } });

export default {
  async fetch(request, env, ctx) {
    env = withFiles(env);
    const url = new URL(request.url), isApi = url.pathname.startsWith('/api/');
    try {
      await init(env);
      const me = await whoami(request, env, ctx);
      if (isApi) return await api(request, env, me, url);
      const a = await env.ASSETS.fetch(request), r = new Response(a.body, a);
      r.headers.set('content-security-policy', "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; frame-ancestors 'none'");
      r.headers.set('x-content-type-options', 'nosniff');
      return r;
    } catch (e) {
      const status = e instanceof Fail ? e.status : 500;
      if (status === 500) console.error(e.stack || e);
      let msg = e instanceof Fail ? e.message : 'Máy chủ gặp lỗi. Thử lại, nếu vẫn lỗi hãy xem nhật ký trong Cloudflare.';
      if (msg === 'NO_ACCESS') { if (!isApi) return page('App chưa được mở khóa', 'Cloudflare Access chưa bật cho app này, nên chưa ai vào được. Trong Cloudflare, mở app này, vào thẻ Access và bấm “Protect this Worker behind Access”.'); msg = 'Phiên đăng nhập đã hết. Tải lại trang.'; }
      if (msg.startsWith('NOT_MEMBER:')) { const em = msg.slice(11); if (!isApi) return page('Email này chưa được cấp quyền', `Bạn đang đăng nhập bằng ${esc(em)}. Nhờ chủ app thêm email này ở mục Thành viên, rồi tải lại trang. Nếu muốn dùng email khác, <a style="color:#f5c93b" href="/cdn-cgi/access/logout">đăng xuất</a>.`); msg = 'Email của bạn không còn quyền vào app.'; }
      return json({ error: msg }, status);
    }
  },
  async scheduled(_e, env) {
    env = withFiles(env);
    await init(env);
    const { results } = await env.DB.prepare(`SELECT id FROM jobs WHERE kind!='text' AND status IN ('running','saving','sending') ORDER BY claimed_at, created_at LIMIT 8`).all();
    await Promise.allSettled(results.map((r) => refresh(env, r.id)));
  },
};

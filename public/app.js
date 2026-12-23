import { IMAGE_MODELS, VIDEO_MODELS, ASPECTS, MAX_REFS, LLMS, FREE_UNITS, PROVIDERS, estimate, kleinSize } from './models.js';
import { MODE_INFO, buildPrompt, CAMERAS, buildMotion } from './prompts.js';
import { samples } from './samples.js';

const $ = (s, r = document) => r.querySelector(s);
const top = $('#top'), rail = $('#rail'), main = $('#main'), panel = $('#panel'), dlg = $('#dlg');
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (['class', 'for', 'style'].includes(k) || k.includes('-')) e.setAttribute(k === 'class' ? 'class' : k, v);
    else if (k in e) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const usd = (n) => '$' + (n || 0).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (n) => (n > 0 ? usd(n) : 'Miễn phí');
const file = (id) => '/api/files/' + id;
const when = (t) => new Date(t).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

const S = { me: null, projects: [], pid: null, tab: 'screenshot', jobs: [], assets: [], boards: [], boardId: null, modes: {} };
const TABS = [
  ['Ảnh'], ['sketch', 'Sketch'], ['screenshot', 'Screenshot 3D'], ['space', 'Không gian trống'], ['floorplan', 'Mặt bằng 3D'],
  ['Video'], ['board', 'Kịch bản video'], ['video', 'Video từ ảnh'],
  ['Dự án'], ['analyze', 'Phân tích ảnh'], ['library', 'Thư viện'], ['Quản lý', '', true], ['keys', 'Model và khóa API', true], ['members', 'Thành viên', true],
];
const nameOf = (m) => (IMAGE_MODELS[m] || VIDEO_MODELS[m])?.name || m;

function freshModes() {
  const m = {};
  for (const [k, info] of Object.entries(MODE_INFO)) m[k] = { main: null, refs: [], opts: Object.fromEntries(info.selects.map((s) => [s[0], s[2][0][0]])), prompt: '', dirty: false, models: ['klein4'], resolution: '1K', count: 1, aspect: 'auto', sel: null };
  m.video = { main: null, end: null, model: 'pan', resolution: '1080p', duration: 5, audio: false, camera: 'auto', notes: '', prompt: '', dirty: false, sel: null };
  m.analyze = { refs: [], notes: '', result: null };
  m.board = { images: [], brief: '', audience: '', seconds: 30, aspect: '16:9', model: 'pan', resolution: '1080p' };
  return m;
}

// ---------- Gọi máy chủ ----------
async function api(method, path, body, raw) {
  let r;
  try {
    r = await fetch('/api/' + path, { method, headers: { ...(method !== 'GET' && { 'x-cviz': '1' }), ...(body && { 'content-type': raw || 'application/json' }) }, body: body && (raw ? body : JSON.stringify(body)) });
  } catch { throw new Error('Mất kết nối hoặc phiên đăng nhập đã hết. Kiểm tra mạng rồi tải lại trang.'); }
  if (!(r.headers.get('content-type') || '').includes('json')) throw new Error('Phiên đăng nhập đã hết. Tải lại trang để đăng nhập lại.');
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Có lỗi xảy ra.');
  return d;
}
function toast(msg, bad) { const e = h('div', { class: bad ? 'bad' : '' }, msg); $('#toasts').append(e); setTimeout(() => e.remove(), bad ? 9000 : 4000); }
// Chạy một việc từ nút bấm: khóa nút, đổi nhãn, báo lỗi.
const act = (label, fn) => async (ev) => {
  const b = ev.currentTarget, old = b.textContent;
  b.disabled = true; if (label) b.textContent = label;
  try { await fn(b); } catch (e) { toast(e.message, true); } finally { b.disabled = false; if (label) b.textContent = old; }
};
async function refreshMe() { S.me = await api('GET', 'me'); drawTop(); }

// ---------- Hộp thoại ----------
function ask(title, content, ok, big) {
  return new Promise((res) => {
    dlg.className = big ? 'big' : '';
    const done = (v) => { dlg.onclose = null; dlg.close(); res(v); };
    dlg.replaceChildren(h('form', { method: 'dialog', onsubmit: (e) => { e.preventDefault(); done(true); } }, h('h2', {}, title), content, h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => done(false) }, 'Hủy'), h('button', { class: 'btn go' }, ok))));
    dlg.onclose = () => res(false);
    dlg.showModal();
  });
}
const confirmCost = (title, est, detail) => ask(title, h('div', {}, h('p', {}, detail), h('p', { style: 'margin-top:10px;font-size:18px' }, 'Chi phí ước tính ', h('strong', {}, usd(est))), h('p', { class: 'note', style: 'margin-top:6px' }, `Tháng này team đã dùng ${usd(S.me.spent)} trên trần ${usd(S.me.budget)}.`)), 'Chạy video');

async function pickFromLibrary(max) {
  const imgs = S.assets.filter((a) => a.type.startsWith('image/'));
  if (!imgs.length) { toast('Dự án này chưa có ảnh nào. Tải ảnh lên trước.', true); return []; }
  const chosen = [];
  const grid = h('div', { class: 'grid' }, imgs.map((a) => h('button', { type: 'button', class: 'cell', 'aria-pressed': 'false', onclick: (e) => {
    const i = chosen.indexOf(a);
    if (i >= 0) chosen.splice(i, 1);
    else { if (max === 1 && chosen.length) { chosen.length = 0; grid.querySelectorAll('.cell').forEach((c) => c.setAttribute('aria-pressed', 'false')); } if (chosen.length >= max) return toast(`Chỉ chọn được ${max} ảnh.`, true); chosen.push(a); }
    e.currentTarget.setAttribute('aria-pressed', String(i < 0));
  } }, h('span', { class: 'im' }, h('img', { src: file(a.id), alt: a.name, loading: 'lazy' })), h('small', {}, a.name))));
  return (await ask('Chọn ảnh trong dự án', grid, 'Dùng ảnh đã chọn', true)) ? chosen : [];
}

// ---------- Tải ảnh lên ----------
async function upload(f) {
  if (!f.type.startsWith('image/')) throw new Error(`${f.name || 'File này'} không phải ảnh. Dùng JPG, PNG hoặc WebP.`);
  let bmp;
  try { bmp = await createImageBitmap(f); } catch { throw new Error('Trình duyệt không mở được ảnh này. Lưu lại thành JPG hoặc PNG.'); }
  const k = Math.min(1, 3072 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), hh = Math.round(bmp.height * k);
  const c = h('canvas', { width: w, height: hh }), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, hh); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, hh); bmp.close();
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.94));
  const a = await api('POST', `assets?project=${S.pid}&w=${w}&h=${hh}&name=${encodeURIComponent((f.name || 'anh-dan').replace(/\.\w+$/, ''))}`, blob, 'image/jpeg');
  const asset = { ...a, created_at: Date.now(), created_by: S.me.email };
  S.assets.unshift(asset);
  return asset;
}
// Model miễn phí cần bản ảnh nhỏ: s dưới 512 điểm ảnh cho FLUX, m khoảng 1024 cho model đọc ảnh.
const smallDone = new Set();
async function smallCopies(ids, v) {
  await Promise.all([...new Set(ids)].filter((id) => !smallDone.has(id + v)).map(async (id) => {
    const r = await fetch(file(id)); if (!r.ok) throw new Error('Không tải được ảnh gốc. Tải lại trang rồi thử lại.');
    const bmp = await createImageBitmap(await r.blob()), k = Math.min(1, (v === 's' ? 508 : 1024) / Math.max(bmp.width, bmp.height));
    const c = h('canvas', { width: Math.max(1, Math.round(bmp.width * k)), height: Math.max(1, Math.round(bmp.height * k)) }), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    await api('PUT', `assets/${id}?v=${v}`, await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9)), 'image/jpeg');
    smallDone.add(id + v);
  }));
}
const llmReady = (ids) => (LLMS[S.me.llm].provider === 'fal' ? null : smallCopies(ids, 'm'));
async function analyze(b) { await llmReady([b.main, ...(b.refs || [])].filter(Boolean)); return api('POST', 'analyze', { project: S.pid, ...b }); }
const llmCost = () => (LLMS[S.me.llm].est ? 'dưới ' + usd(LLMS[S.me.llm].est) : 'Miễn phí');

// Model cần khóa mà chưa có: chủ app nhập ngay tại chỗ, thành viên được chỉ sang chủ app.
async function ensureKey(provider) {
  const p = PROVIDERS[provider];
  if (!p || S.me.has[provider]) return true;
  if (!S.me.owner) { toast(`Model này cần khóa ${p.name}. Nhờ chủ app thêm ở mục Model và khóa API.`, true); return false; }
  const i = h('input', { type: 'password', autocomplete: 'off', required: true, 'aria-label': 'Khóa ' + p.name, placeholder: 'Dán khóa vào đây' });
  if (!(await ask(`Thêm khóa ${p.name}`, h('div', { style: 'display:grid;gap:10px' }, h('p', {}, p.paid ? 'Model này tính phí theo lượt vào tài khoản của bạn tại nhà cung cấp.' : 'Khóa này miễn phí.'), h('a', { href: p.url, target: '_blank', rel: 'noopener' }, 'Lấy khóa tại ' + p.name), i), 'Kiểm tra và lưu'))) return false;
  try { await api('PUT', 'keys/' + provider, { key: i.value }); await refreshMe(); toast(`Đã lưu khóa ${p.name}.`); return true; } catch (e) { toast(e.message, true); return false; }
}
const chooseFiles = (multiple) => new Promise((res) => { const i = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', multiple, onchange: () => res([...i.files]) }); i.oncancel = () => res([]); i.click(); });

async function takeMain(files) {
  const m = S.modes[S.tab], tab = S.tab;
  if (tab === 'analyze' || tab === 'board') return addMany(files);
  if (!files[0] || !m || !('main' in m)) return;
  toast('Đang tải ảnh lên…');
  try { m.main = await upload(files[0]); m.sel = null; if (S.tab === tab) draw(); } catch (e) { toast(e.message, true); }
}
async function addMany(files) {
  const tab = S.tab, m = S.modes[tab], list = tab === 'board' ? m.images : m.refs, max = tab === 'board' ? 12 : MAX_REFS;
  for (const f of files) {
    if (list.length >= max) { toast(`Tối đa ${max} ảnh.`, true); break; }
    try { list.push(await upload(f)); } catch (e) { toast(e.message, true); }
  }
  if (S.tab === tab) draw();
}
addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].filter((x) => x.type.startsWith('image/')); if (f.length && S.pid && !dlg.open) { e.preventDefault(); takeMain(f); } });
addEventListener('dragover', (e) => { e.preventDefault(); $('.vp')?.classList.add('over'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('.vp')?.classList.remove('over'); });
addEventListener('drop', (e) => { e.preventDefault(); $('.vp')?.classList.remove('over'); const f = [...(e.dataTransfer?.files || [])]; if (f.length && S.pid && !dlg.open) takeMain(f); });

// ---------- Mảnh giao diện ----------
const field = (label, el) => h('label', { class: 'f' }, h('span', {}, label), el);
const select = (list, value, on) => h('select', { onchange: (e) => on(e.target.value) }, list.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
const roll = (title, open, ...kids) => h('details', { open }, h('summary', {}, title), h('div', {}, kids));
const thumb = (a, onX, badge) => h('div', { class: 'th' }, h('img', { src: file(a.id), alt: a.name || '' }), badge && h('i', {}, badge), h('button', { title: 'Bỏ ảnh này', 'aria-label': 'Bỏ ảnh ' + (a.name || ''), onclick: onX }, '×'));
function imageSlot(label, list, max, change, numbered) {
  return h('div', { class: 'f', style: 'display:grid;gap:6px' }, label && h('span', { class: 'lab' }, label),
    list.length > 0 && h('div', { class: 'thumbs' }, list.map((a, i) => thumb(a, () => change(list.filter((x) => x !== a)), numbered && String(i + 1)))),
    list.length < max && h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: act('Đang tải…', async () => { const out = [...list]; for (const f of (await chooseFiles(max > 1)).slice(0, max - list.length)) out.push(await upload(f)); if (out.length > list.length) change(out); }) }, 'Tải ảnh lên'),
      h('button', { class: 'btn', onclick: act('', async () => { const got = await pickFromLibrary(max - list.length); if (got.length) change([...list, ...got]); }) }, 'Từ thư viện')));
}

function drawTop() {
  top.replaceChildren(...[
    h('b', {}, 'Cviz Render'),
    S.projects.length > 0 && select(S.projects.map((p) => [p.id, p.name]), S.pid, openProject),
    S.projects.length > 0 && h('button', { class: 'btn', onclick: act('', newProject) }, 'Dự án mới'),
    h('span', { class: 'grow' }),
    h('span', { class: 'spend', title: 'Chi phí của cả team trong tháng này' }, h('meter', { min: 0, max: Math.max(S.me.budget, 0.01), value: Math.min(S.me.spent, S.me.budget), high: S.me.budget * 0.8, 'aria-label': 'Ngân sách đã dùng' }), `${usd(S.me.spent)} / ${usd(S.me.budget)}`),
    h('span', { class: 'who', title: S.me.email }, S.me.email)].filter(Boolean));
  const s = $('select', top); if (s) s.setAttribute('aria-label', 'Dự án');
}
function drawRail() {
  rail.replaceChildren(...TABS.filter((t) => !t[2] || S.me.owner).map(([k, t]) => t ? h('button', { 'aria-current': S.tab === k && 'page', onclick: () => { S.tab = k; store.set('cviz-tab', k); drawRail(); draw(); } }, t) : h('h2', {}, k)));
}

// ---------- Viewport ----------
const jobsHere = () => S.jobs.filter((j) => j.mode === S.tab);
function findOutput(m) { for (const j of S.jobs) if (j.outputs.includes(m.sel)) return j; }
function drawView() {
  const tab = S.tab, m = S.modes[tab], isVid = tab === 'video';
  const info = isVid ? { title: 'Video từ ảnh', drop: 'Thả ảnh đầu của đoạn video vào đây', hint: 'Dùng ảnh render đã ưng ý để hình khối trong video đúng ngay từ đầu.' } : MODE_INFO[tab];
  const job = m.sel && findOutput(m);
  const running = jobsHere().filter((j) => j.status === 'running');
  const vp = h('div', { class: 'vp' });
  const lab = job ? `[ ${info.title} ] [ ${nameOf(job.model)} ] [ ${job.params.resolution} ]` : `[ ${info.title} ]${m.main ? ' [ Ảnh gốc ]' : ''}`;
  vp.append(h('span', { class: 'vplabel' }, lab));
  if (job) {
    const src = file(m.sel);
    if (job.kind === 'video') vp.append(h('div', { class: 'stage' }, h('video', { src, controls: true, loop: true, autoplay: true, muted: true, playsInline: true })));
    else {
      const base = job.inputs[0], img = h('img', { src, alt: 'Kết quả render' });
      const stage = h('div', { class: 'stage' }, img);
      // Chỉ bật thanh so sánh khi hai ảnh cùng tỉ lệ, nếu lệch thì so sánh sẽ gây hiểu nhầm.
      const orig = h('img', { src: file(base), alt: 'Ảnh gốc', class: 'a' });
      const setup = () => {
        if (!img.naturalWidth || !orig.naturalWidth || !stage.isConnected) return;
        const ra = img.naturalWidth / img.naturalHeight, rb = orig.naturalWidth / orig.naturalHeight;
        if (Math.abs(ra / rb - 1) < 0.03 && tab !== 'floorplan') {
          const c = h('div', { class: 'cmp', style: '--x:50%' }, h('img', { src, alt: 'Kết quả render' }), orig, h('input', { type: 'range', min: 0, max: 100, step: 0.1, value: 50, 'aria-label': 'So sánh ảnh gốc và kết quả', oninput: (e) => c.style.setProperty('--x', e.target.value + '%') }), h('hr'));
          stage.replaceChildren(c);
        }
      };
      img.onload = setup; orig.onload = setup;
      vp.append(stage);
    }
  } else if (m.main) vp.append(h('div', { class: 'stage' }, h('img', { src: file(m.main.id), alt: 'Ảnh gốc' })));
  else vp.append(h('div', { class: 'drop' }, h('h1', {}, info.drop), h('p', { class: 'note' }, info.hint), h('div', { class: 'row' },
    h('button', { class: 'btn go', onclick: act('', async () => { const f = await chooseFiles(); if (f.length) await takeMain(f); }) }, 'Chọn ảnh'),
    h('button', { class: 'btn', onclick: act('', async () => { const [a] = await pickFromLibrary(1); if (a) { m.main = a; draw(); } }) }, 'Từ thư viện'))));
  if (running.length) vp.append(h('div', { class: 'busy' }, `Đang chạy ${running.length} tác vụ. Có thể đóng trang, kết quả vẫn tự lưu vào thư viện.`));

  const tools = h('div', { class: 'tools' });
  if (job) {
    const a = S.assets.find((x) => x.id === m.sel) || { id: m.sel, name: 'ket-qua', type: job.kind === 'video' ? 'video/mp4' : 'image/png' };
    tools.append(h('a', { class: 'btn', href: file(m.sel) + '?dl' }, 'Tải về'));
    if (job.kind === 'image') tools.append(
      h('button', { class: 'btn', onclick: () => { m.main = a; m.sel = null; m.refs = []; draw(); toast('Đã đặt kết quả làm ảnh gốc. Ghi điều cần sửa ở ô Yêu cầu thêm.'); } }, 'Dùng làm ảnh gốc'),
      h('button', { class: 'btn', onclick: () => { S.modes.video.main = a; S.modes.video.sel = null; S.tab = 'video'; drawRail(); draw(); } }, 'Làm video'),
      h('button', { class: 'btn', onclick: () => { if (S.modes.board.images.length < 12) S.modes.board.images.push(a); toast('Đã thêm vào danh sách ảnh của Kịch bản video.'); } }, 'Thêm vào kịch bản'));
    tools.append(h('button', { class: 'btn', onclick: () => ask('Prompt đã dùng', h('textarea', { class: 'long', readOnly: true, value: job.params.prompt, 'aria-label': 'Prompt' }), 'Dùng lại prompt này').then((ok) => { if (ok) { m.prompt = job.params.prompt; m.dirty = true; draw(); } }) }, 'Xem prompt'));
    if (job.by === S.me.email || S.me.owner) tools.append(h('button', { class: 'btn', onclick: () => removeJob(job) }, 'Xóa'));
    tools.append(h('span', { class: 'note', style: 'align-self:center' }, `${money(job.cost ?? job.est)}${job.cost == null && job.est > 0 ? ' (ước tính)' : ''}, ${job.by.split('@')[0]}, ${when(job.at)}`));
  } else if (m.main) tools.append(h('button', { class: 'btn', onclick: () => { m.main = null; draw(); } }, 'Đổi ảnh gốc'));

  const strip = h('div', { class: 'strip' }, jobsHere().map((j) => j.status === 'done'
    ? j.outputs.map((o) => h('button', { class: 'shot', 'aria-pressed': String(m.sel === o), 'aria-label': `Mở kết quả ${nameOf(j.model)} ${when(j.at)}`, onclick: () => { m.sel = o; keepScroll(drawView); } }, h('span', { class: 'im' }, j.kind === 'video' ? h('video', { src: file(o) + '#t=0.1', preload: 'metadata', muted: true }) : h('img', { src: file(o), alt: '', loading: 'lazy' })), h('small', {}, nameOf(j.model))))
    : h('button', { class: 'shot', onclick: () => j.status === 'failed' && showFail(j) }, h('span', { class: 'im ' + (j.status === 'running' ? 'run' : 'err') }, j.status === 'running' ? 'Đang chạy' : 'Bị lỗi, xem lý do'), h('small', {}, nameOf(j.model)))));
  main.replaceChildren(vp, tools, strip);
}
const keepScroll = (fn) => { const x = $('.strip')?.scrollLeft; fn(); const s = $('.strip'); if (s) s.scrollLeft = x; };
const showFail = (j) => ask('Tác vụ bị lỗi', h('div', {}, h('p', {}, j.error), h('p', { class: 'note', style: 'margin-top:8px' }, 'Tác vụ lỗi không tính vào ngân sách trong app.')), 'Xóa khỏi danh sách').then((ok) => ok && removeJob(j, true));
async function removeJob(j, sure) {
  if (!sure && !(await ask('Xóa kết quả này?', h('p', {}, 'File ảnh hoặc video của lần chạy này sẽ bị xóa hẳn, không khôi phục được.'), 'Xóa hẳn'))) return;
  try { await api('DELETE', 'jobs/' + j.id); S.jobs = S.jobs.filter((x) => x !== j); S.assets = S.assets.filter((a) => !j.outputs.includes(a.id)); for (const m of Object.values(S.modes)) if (j.outputs.includes(m.sel)) m.sel = null; draw(); } catch (e) { toast(e.message, true); }
}

// ---------- Bảng thiết lập ảnh ----------
function drawImagePanel() {
  const tab = S.tab, m = S.modes[tab], info = MODE_INFO[tab];
  const box = h('textarea', { class: 'long', value: m.prompt, 'aria-label': 'Prompt gửi cho model', oninput: () => { m.prompt = box.value; m.dirty = true; state.hidden = false; } });
  const state = h('div', { class: 'note', hidden: !m.dirty }, 'Prompt đã sửa tay nên các lựa chọn ở trên không còn tự cập nhật vào đây. ', h('button', { class: 'link', onclick: () => { m.dirty = false; sync(); } }, 'Dựng lại từ lựa chọn'));
  const sync = () => { if (!m.dirty) box.value = m.prompt = buildPrompt(tab, m.opts, m.refs.length); state.hidden = !m.dirty; foot(); };
  const total = () => m.models.reduce((s, k) => s + (estimate('image', k, m) || 0), 0);
  const est = h('strong'), go = h('button', { class: 'btn go', onclick: act('Đang gửi…', async () => {
    const ms = m.models.filter((k) => IMAGE_MODELS[k].price[m.resolution] !== undefined);
    if (ms.some((k) => IMAGE_MODELS[k].provider === 'cf')) await smallCopies([m.main.id, ...m.refs.map((r) => r.id)], 's');
    const rs = await Promise.allSettled(ms.map((model) => api('POST', 'jobs', { project: S.pid, kind: 'image', mode: tab, model, inputs: [m.main.id, ...m.refs.map((r) => r.id)], params: { prompt: m.prompt, resolution: m.resolution, count: m.count, aspect: m.aspect } })));
    rs.forEach((r) => (r.status === 'fulfilled' ? S.jobs.unshift(r.value) : toast(r.reason.message, true)));
    await refreshMe(); if (S.tab === tab) drawView();
  }) }, 'Render');
  const foot = () => {
    est.textContent = money(total());
    const used = m.models.filter((k) => IMAGE_MODELS[k].price[m.resolution] !== undefined), none = !used.length;
    const many = used.some((k) => IMAGE_MODELS[k].maxInputs && m.refs.length + 1 > IMAGE_MODELS[k].maxInputs);
    const sz = kleinSize(m.resolution, m.aspect === 'auto' ? (m.main?.w || 1) / (m.main?.h || 1) : m.aspect.split(':').reduce((a, b) => a / b));
    const need = used.reduce((s, k) => s + (IMAGE_MODELS[k].units?.(sz.width, sz.height, 1 + m.refs.length) || 0) * m.count, 0), left = Math.max(0, FREE_UNITS - S.me.units);
    quota.hidden = !need; quota.textContent = `Lượt miễn phí hôm nay còn đủ khoảng ${Math.floor(left / (need || 1))} lần chạy như thế này.`;
    go.disabled = !m.main || none || many || !m.prompt.trim();
    why.textContent = !m.main ? 'Thêm ảnh gốc để bắt đầu.' : none ? 'Chọn ít nhất một model hỗ trợ độ phân giải này.' : many ? 'Model miễn phí nhận tối đa 3 ảnh tham khảo. Bỏ bớt ảnh hoặc bỏ chọn model đó.' : '';
    why.hidden = !why.textContent;
  };
  const why = h('div', { class: 'note' }), quota = h('div', { class: 'note' });
  const models = h('div', { style: 'display:grid;gap:10px' });
  const modelRow = ([k, x]) => {
    const p = x.price[m.resolution], ok = p !== undefined;
    return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: m.models.includes(k) && ok, disabled: !ok, onchange: async (e) => {
      if (!e.target.checked) m.models = m.models.filter((y) => y !== k);
      else if (await ensureKey(x.provider)) m.models = [...m.models, k];
      drawModels(); foot();
    } }), h('span', {}, x.name), h('small', {}, !ok ? `Không hỗ trợ ${m.resolution}.` : `${x.note}.${p ? ` Khoảng ${usd(p)} mỗi ảnh.` : ''}${PROVIDERS[x.provider] && !S.me.has[x.provider] ? ` Cần khóa ${PROVIDERS[x.provider].name}.` : ''}`));
  };
  const drawModels = () => models.replaceChildren(...[['Miễn phí', true], ['Trả phí', false]].flatMap(([t, f]) => [h('span', { class: 'lab' }, t), ...Object.entries(IMAGE_MODELS).filter(([, x]) => !!x.free === f).map(modelRow)]));
  const opt = (k) => (v) => { m.opts[k] = v; sync(); };
  const text = (k, ph) => h('textarea', { rows: 2, value: m.opts[k] || '', placeholder: ph, oninput: (e) => opt(k)(e.target.value) });
  panel.replaceChildren(
    h('div', { class: 'scroll' },
      roll('Lựa chọn', true, info.selects.map(([k, label, list]) => field(label, select(list, m.opts[k], opt(k)))),
        field('Vật liệu cụ thể', text('materials', 'Ví dụ: sàn gỗ sồi xương cá, tường vữa vôi trắng ngà')),
        field('Yêu cầu thêm', text('notes', 'Ví dụ: thêm cây bàng Đài Loan bên trái, xe hơi màu trắng'))),
      roll('Ảnh tham khảo phong cách', m.refs.length > 0, imageSlot('', m.refs, MAX_REFS, (l) => { m.refs = l; if (!m.dirty) m.prompt = buildPrompt(tab, m.opts, l.length); drawImagePanel(); }), h('p', { class: 'note' }, 'AI chỉ lấy vật liệu, màu và không khí từ các ảnh này.')),
      roll('Prompt', true, h('button', { class: 'btn', disabled: !m.main && !m.refs.length, onclick: act('AI đang đọc ảnh…', async () => {
        const o = Object.fromEntries(info.selects.map(([k, l, list]) => [k, list.find((x) => x[0] === m.opts[k])[2]]));
        const r = await analyze({ target: tab, main: m.main?.id, refs: m.refs.map((x) => x.id), options: { ...o, materials: m.opts.materials }, notes: m.opts.notes });
        m.prompt = r.prompt_en; m.dirty = true; toast(r.summary_vi || 'Đã viết xong prompt.'); refreshMe(); if (S.tab === tab) drawImagePanel();
      }) }, 'AI đọc ảnh và viết prompt'), box, state),
      roll('Model và đầu ra', true, models, h('div', { class: 'two' },
        field('Độ phân giải', select(['1K', '2K', '4K', '8K'].map((x) => [x, x]), m.resolution, (v) => { m.resolution = v; drawModels(); foot(); })),
        field('Số ảnh mỗi model', select([1, 2, 3, 4].map((x) => [String(x), String(x)]), String(m.count), (v) => { m.count = +v; foot(); }))),
        field('Tỉ lệ khung', select(ASPECTS.map((a) => [a, a === 'auto' ? 'Theo ảnh gốc' : a]), m.aspect, (v) => { m.aspect = v; })))),
    h('div', { class: 'foot' }, why, quota, h('div', { class: 'est' }, h('span', {}, 'Chi phí ước tính'), est), go));
  drawModels(); sync();
}

// ---------- Bảng thiết lập video ----------
function videoModelFields(m, redraw, foot) {
  const v = VIDEO_MODELS[m.model];
  if (v.price[m.resolution] === undefined) m.resolution = v.def;
  return [
    field('Model', select(Object.entries(VIDEO_MODELS).map(([k, x]) => [k, `${x.name} (${x.free ? 'miễn phí' : 'trả phí'})`]), m.model, async (k) => { if (!(await ensureKey(VIDEO_MODELS[k].provider))) return redraw(); m.model = k; const n = VIDEO_MODELS[k]; if (m.duration) m.duration = Math.min(n.max, Math.max(n.min, m.duration)); redraw(); })),
    h('p', { class: 'note' }, `${v.note}.${v.free ? '' : ` ${usd(v.price[m.resolution])} mỗi giây ở ${m.resolution}.`}`),
    field('Độ phân giải', select(Object.keys(v.price).map((r) => [r, r === '480p' ? '480p (bản nháp, rẻ)' : r]), m.resolution, (r) => { m.resolution = r; redraw(); })),
  ];
}
async function runVideo(tab, o, onProgress) {
  if (VIDEO_MODELS[o.model].provider === 'local') {
    const { panClip } = await import('./merge.js');
    const r = await panClip(file(o.inputs[0]), o.inputs[1] && file(o.inputs[1]), o.move, o.params.duration, o.params.resolution, onProgress);
    const a = await api('POST', `assets?project=${S.pid}&w=${r.w}&h=${r.h}&name=chuyen-dong-may`, r.blob, 'video/mp4');
    o = { ...o, output: a.id }; S.assets.unshift({ ...a, created_at: Date.now(), created_by: S.me.email });
  }
  const j = await api('POST', 'jobs', { project: S.pid, kind: 'video', mode: tab, confirmed: true, ...o });
  S.jobs.unshift(j); return j;
}
function drawVideoPanel() {
  const m = S.modes.video, v = VIDEO_MODELS[m.model];
  if (v.price[m.resolution] === undefined) m.resolution = v.def;
  const box = h('textarea', { class: 'long', value: m.prompt, 'aria-label': 'Prompt chuyển động', oninput: () => { m.prompt = box.value; m.dirty = true; state.hidden = false; } });
  const state = h('div', { class: 'note', hidden: !m.dirty }, 'Prompt đã sửa tay. ', h('button', { class: 'link', onclick: () => { m.dirty = false; sync(); } }, 'Dựng lại từ lựa chọn'));
  const est = h('strong'), cost = () => estimate('video', m.model, m) || 0;
  const sync = () => { if (!m.dirty) box.value = m.prompt = buildMotion(m.camera, m.duration, !!m.end, m.notes); state.hidden = !m.dirty; est.textContent = money(cost()); };
  panel.replaceChildren(
    h('div', { class: 'scroll' },
      roll('Chuyển động', true,
        field('Máy quay', select(CAMERAS, m.camera, (x) => { m.camera = x; sync(); })),
        field('Thời lượng (giây)', h('input', { type: 'number', min: v.min, max: v.max, step: 1, value: m.duration, onchange: (e) => { e.target.value = m.duration = Math.min(v.max, Math.max(v.min, Math.round(+e.target.value) || 5)); sync(); } })),
        field('Yêu cầu thêm', h('textarea', { rows: 2, value: m.notes, placeholder: 'Ví dụ: rèm bay nhẹ, có người đi ngang phía xa', oninput: (e) => { m.notes = e.target.value; sync(); } })),
        !v.noEnd && imageSlot('Ảnh cuối, không bắt buộc', m.end ? [m.end] : [], 1, (l) => { m.end = l[0] || null; drawVideoPanel(); })),
      roll('Prompt', v.provider !== 'local', v.provider === 'local' && h('p', { class: 'note' }, 'Chuyển động máy không dùng prompt. Prompt chỉ có tác dụng với các model AI.'), h('button', { class: 'btn', disabled: !m.main, onclick: act('AI đang đọc ảnh…', async () => {
        const r = await analyze({ target: 'video', main: m.main.id, refs: m.end ? [m.end.id] : [], options: { duration: m.duration, camera: CAMERAS.find((c) => c[0] === m.camera)[2] }, notes: m.notes });
        m.prompt = r.prompt_en; m.dirty = true; toast(r.summary_vi || 'Đã viết xong prompt.'); refreshMe(); if (S.tab === 'video') drawVideoPanel();
      }) }, 'AI đọc ảnh và viết prompt'), box, state),
      roll('Model và đầu ra', true, videoModelFields(m, drawVideoPanel),
        v.audio && h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: m.audio, onchange: (e) => { m.audio = e.target.checked; } }), h('span', {}, 'Tạo kèm âm thanh môi trường')))),
    h('div', { class: 'foot' }, !m.main && h('div', { class: 'note' }, 'Thêm ảnh đầu để bắt đầu.'), h('div', { class: 'est' }, h('span', {}, 'Chi phí ước tính'), est),
      h('button', { class: 'btn go', disabled: !m.main, onclick: act('Đang gửi…', async (btn) => {
        if (cost() > 0 && !(await confirmCost('Chạy video này?', cost(), `${v.name}, ${m.duration} giây, ${m.resolution}.`))) return;
        const j = await runVideo('video', { model: m.model, move: m.camera, inputs: [m.main.id, ...(m.end && !v.noEnd ? [m.end.id] : [])], params: { prompt: m.prompt, duration: m.duration, resolution: m.resolution, audio: m.audio } }, (p) => { btn.textContent = `Đang dựng ${Math.round(p * 100)}%`; });
        if (j.outputs[0]) m.sel = j.outputs[0];
        await refreshMe(); if (S.tab === 'video') drawView();
      }) }, 'Tạo video')));
  sync();
}

// ---------- Phân tích ảnh ----------
function drawAnalyze() {
  const m = S.modes.analyze, r = m.result;
  const fact = (k, v) => v && (Array.isArray(v) ? v.length : true) && [h('dt', {}, k), h('dd', {}, Array.isArray(v) ? h('ul', {}, v.map((x) => h('li', {}, String(x)))) : String(v))];
  const lum = (c) => { const n = parseInt(c.slice(1), 16); return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 140; };
  const pal = (r?.palette || []).filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  main.replaceChildren(h('div', { class: 'page' },
    h('h1', {}, r ? 'Kết quả phân tích' : 'Phân tích ảnh tham khảo và viết prompt'),
    !r && h('p', { class: 'note' }, 'Thêm ảnh bạn thích ở cột bên phải. AI đọc phong cách, ánh sáng, góc máy, vật liệu và bảng màu, rồi viết prompt để áp cho công trình của bạn.'),
    m.refs.length > 0 && h('div', { class: 'grid' }, m.refs.map((a) => h('div', { class: 'cell', style: 'cursor:default' }, h('span', { class: 'im' }, h('img', { src: file(a.id), alt: a.name }))))),
    r && [h('p', {}, r.summary_vi), h('dl', { class: 'facts' }, fact('Phong cách', r.style_vi), fact('Ánh sáng', r.lighting_vi), fact('Góc máy', r.camera_vi), fact('Vật liệu', r.materials_vi)),
      pal.length > 0 && h('div', { class: 'sw' }, pal.map((c) => h('span', { style: `background:${c};color:${lum(c) ? '#111' : '#fff'}` }, c))),
      field('Prompt', h('textarea', { class: 'long', style: 'max-width:80ch', value: r.prompt_en, oninput: (e) => { r.prompt_en = e.target.value; } })),
      h('div', { class: 'row' }, h('span', { class: 'lab' }, 'Dùng prompt này cho'), Object.entries(MODE_INFO).map(([k, i]) => h('button', { class: 'btn', onclick: () => {
        const t = S.modes[k]; t.refs = m.refs.slice(0, MAX_REFS); t.dirty = true;
        t.prompt = buildPrompt(k, t.opts, t.refs.length) + '\nTarget look, taken from the references:\n' + r.prompt_en;
        S.tab = k; drawRail(); draw();
      } }, i.title)))]));
  panel.replaceChildren(h('div', { class: 'scroll' }, roll('Ảnh tham khảo', true, imageSlot('', m.refs, MAX_REFS, (l) => { m.refs = l; draw(); })),
    roll('Bạn muốn lấy gì từ ảnh?', true, h('textarea', { rows: 3, value: m.notes, 'aria-label': 'Ghi chú cho AI', placeholder: 'Ví dụ: lấy ánh sáng và chất liệu, bỏ qua kiểu nhà', oninput: (e) => { m.notes = e.target.value; } }))),
  h('div', { class: 'foot' }, h('div', { class: 'est' }, h('span', {}, 'Chi phí ước tính'), h('strong', {}, llmCost())), h('button', { class: 'btn go', disabled: !m.refs.length, onclick: act('AI đang đọc ảnh…', async () => { m.result = await analyze({ target: 'general', refs: m.refs.map((x) => x.id), notes: m.notes }); refreshMe(); if (S.tab === 'analyze') drawAnalyze(); }) }, 'Phân tích')));
}

// ---------- Kịch bản ----------
let saveTimer;
function saveBoard(b) { clearTimeout(saveTimer); saveTimer = setTimeout(() => api('PUT', 'boards/' + b.id, { data: b.data }).catch((e) => toast('Chưa lưu được kịch bản: ' + e.message, true)), 700); }
const shotJobs = (b, s) => S.jobs.filter((j) => j.shot === b.id + ':' + s.id);
const shotClip = (b, s) => shotJobs(b, s).find((j) => j.status === 'done')?.outputs[0];
// Đã có đoạn đúng model và độ phân giải đang chọn hay chưa (bản nháp 480p không tính là bản 1080p).
const shotReady = (b, s) => shotJobs(b, s).some((j) => j.status !== 'failed' && j.model === b.data.model && j.params.resolution === b.data.resolution);
const shotCost = (d, s) => estimate('video', d.model, { resolution: d.resolution, duration: s.duration }) || 0;
function drawBoard() {
  const m = S.modes.board, b = S.boards.find((x) => x.id === S.boardId), d = b?.data;
  if (d && !d.resolution) d.resolution = m.resolution;
  const est = h('strong'), foot = h('div', { class: 'foot' });
  const runShots = async (shots, btn) => {
    const cost = shots.reduce((s, x) => s + shotCost(d, x), 0);
    if (cost > 0 && !(await confirmCost(shots.length > 1 ? `Chạy ${shots.length} cảnh?` : 'Chạy cảnh này?', cost, `${VIDEO_MODELS[d.model].name}, ${d.resolution}, tổng ${shots.reduce((s, x) => s + x.duration, 0)} giây.`))) return;
    for (const s of shots) {
      try { await runVideo('board', { model: d.model, move: s.move, shot: b.id + ':' + s.id, inputs: [s.image, ...(s.end && !VIDEO_MODELS[d.model].noEnd ? [s.end] : [])], params: { prompt: s.prompt, duration: s.duration, resolution: d.resolution, audio: false } }, (p) => { if (btn) btn.textContent = `Cảnh ${shots.indexOf(s) + 1}/${shots.length}: ${Math.round(p * 100)}%`; }); }
      catch (e) { toast(`Cảnh “${s.title}”: ${e.message}`, true); break; }
    }
    await refreshMe(); if (S.tab === 'board') keepPage(drawBoard);
  };
  const drawFoot = () => {
    if (!b) { est.textContent = llmCost(); return; }
    const todo = d.shots.filter((s) => !shotReady(b, s));
    const ready = d.shots.length > 0 && d.shots.every((s) => shotClip(b, s)), full = ready && !todo.length;
    const cost = todo.reduce((s, x) => s + shotCost(d, x), 0);
    foot.replaceChildren(h('div', { class: 'est' }, h('span', {}, `${d.shots.length} cảnh`), h('span', {}, d.shots.reduce((s, x) => s + x.duration, 0) + ' giây')),
      h('div', { class: 'est' }, h('span', {}, `${todo.length} cảnh chưa có bản ${d.resolution}`), h('strong', {}, money(cost))),
      h('button', { class: 'btn' + (full ? '' : ' go'), disabled: !todo.length, onclick: act('Đang gửi…', (btn) => runShots(todo, btn)) }, `Chạy ${todo.length} cảnh ở ${d.resolution}`),
      h('button', { class: 'btn' + (full ? ' go' : ''), disabled: !ready, onclick: act('Đang ghép 0%', async (btn) => {
        const { mergeClips } = await import('./merge.js');
        const r = await mergeClips(d.shots.map((s) => file(shotClip(b, s))), (p) => { btn.textContent = `Đang ghép ${Math.round(p * 100)}%`; });
        const name = d.title || 'phim', url = URL.createObjectURL(r.blob);
        h('a', { href: url, download: name.replace(/[\\/:*?"<>|]/g, '') + '.mp4' }).click(); setTimeout(() => URL.revokeObjectURL(url), 6e4);
        if (r.blob.size < S.me.maxFile) { const a = await api('POST', `assets?project=${S.pid}&w=${r.w}&h=${r.h}&name=${encodeURIComponent(name)}`, r.blob, 'video/mp4'); S.assets.unshift({ ...a, created_at: Date.now(), created_by: S.me.email }); toast('Đã ghép xong, tải về máy và lưu vào thư viện.'); }
        else toast('Đã ghép xong và tải về máy. File quá lớn nên không lưu vào thư viện.');
      }) }, 'Ghép thành phim'), h('p', { class: 'note' }, 'Phim ghép không có tiếng, để bạn chèn nhạc khi dựng.'));
  };
  const img = (id) => h('img', { src: file(id), alt: '' });
  if (b) {
    const change = () => { saveBoard(b); drawFoot(); };
    main.replaceChildren(h('div', { class: 'page' },
      h('input', { value: d.title, 'aria-label': 'Tên phim', style: 'font-size:20px;font-weight:600;max-width:680px', oninput: (e) => { d.title = b.title = e.target.value; saveBoard(b); } }),
      d.concept && h('p', {}, d.concept), d.music && h('p', { class: 'note' }, 'Nhạc nền: ' + d.music),
      h('div', {}, d.shots.map((s, i) => {
        const clip = shotClip(b, s), js = shotJobs(b, s), run = js.some((j) => j.status === 'running'), last = js[0];
        const move = (k) => () => { d.shots.splice(i, 1); d.shots.splice(i + k, 0, s); change(); keepPage(drawBoard); };
        const vm = VIDEO_MODELS[d.model];
        return h('section', { class: 'scene' },
          h('div', { class: 'media' }, clip ? h('video', { src: file(clip) + '#t=0.1', controls: true, loop: true, muted: true, playsInline: true, preload: 'metadata' }) : img(s.image),
            s.end && !clip && [h('span', { class: 'lab' }, 'Kết thúc ở ảnh'), img(s.end)],
            run && h('span', { class: 'run' }, 'Đang tạo video…'), !run && last?.status === 'failed' && h('span', { class: 'err' }, last.error),
            h('div', { class: 'row' }, h('button', { class: 'btn', onclick: act('', async () => { const [a] = await pickFromLibrary(1); if (a) { s.image = a.id; change(); keepPage(drawBoard); } }) }, 'Đổi ảnh'), clip && h('a', { class: 'btn', href: file(clip) + '?dl' }, 'Tải về'))),
          h('div', { class: 'body' },
            h('div', { class: 'meta' }, field(`Cảnh ${i + 1}`, h('input', { value: s.title, oninput: (e) => { s.title = e.target.value; saveBoard(b); } })), field('Số giây', h('input', { type: 'number', min: vm.min, max: vm.max, value: s.duration, onchange: (e) => { e.target.value = s.duration = Math.min(vm.max, Math.max(vm.min, Math.round(+e.target.value) || 5)); change(); } }))),
            d.model === 'pan' && field('Chuyển động máy', select(CAMERAS.slice(1), s.move || 'in', (v) => { s.move = v; saveBoard(b); })),
            (s.camera || s.action) && h('p', {}, h('strong', {}, s.camera), s.camera && s.action ? '. ' : '', s.action),
            field('Prompt chuyển động', h('textarea', { value: s.prompt, oninput: (e) => { s.prompt = e.target.value; saveBoard(b); } })),
            h('div', { class: 'row' }, h('button', { class: 'btn', disabled: run, onclick: act('Đang gửi…', (btn) => runShots([s], btn)) }, `${clip ? 'Chạy lại' : 'Chạy cảnh này'} (${money(shotCost(d, s)).toLowerCase()})`),
              h('button', { class: 'btn', disabled: i === 0, onclick: move(-1) }, 'Lên'), h('button', { class: 'btn', disabled: i === d.shots.length - 1, onclick: move(1) }, 'Xuống'),
              h('button', { class: 'btn', onclick: () => { d.shots.splice(i, 1); change(); keepPage(drawBoard); } }, 'Bỏ cảnh'))));
      })),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: act('', async () => { const [a] = await pickFromLibrary(1); if (!a) return; d.shots.push({ id: crypto.randomUUID(), title: 'Cảnh mới', image: a.id, end: null, duration: 5, move: 'in', camera: '', action: '', prompt: buildMotion('auto', 5, false, '') }); change(); keepPage(drawBoard); }) }, 'Thêm cảnh'),
        h('button', { class: 'btn', onclick: async () => { if (await ask('Xóa kịch bản này?', h('p', {}, 'Các đoạn video đã tạo vẫn còn trong thư viện.'), 'Xóa kịch bản')) { clearTimeout(saveTimer); try { await api('DELETE', 'boards/' + b.id); S.boards = S.boards.filter((x) => x !== b); S.boardId = null; draw(); } catch (e) { toast(e.message, true); } } } }, 'Xóa kịch bản'))));
  } else main.replaceChildren(h('div', { class: 'page' }, h('h1', {}, 'Lên kịch bản từ ảnh của dự án'),
    h('p', { class: 'note' }, 'Chọn các ảnh render ở cột bên phải và mô tả bộ phim bạn muốn. AI đọc từng ảnh, sắp thứ tự cảnh, chọn chuyển động máy, chia thời lượng và viết prompt cho từng cảnh. Bạn sửa lại rồi mới chạy video.'),
    m.images.length > 0 && h('div', { class: 'grid' }, m.images.map((a, i) => h('div', { class: 'cell', style: 'cursor:default' }, h('span', { class: 'im' }, img(a.id)), h('small', {}, `Ảnh ${i + 1}: ${a.name}`))))));

  const picker = S.boards.length > 0 && roll('Kịch bản của dự án', true, select([['', 'Viết kịch bản mới'], ...S.boards.map((x) => [x.id, x.title || 'Không tên'])], S.boardId || '', (v) => { S.boardId = v || null; draw(); }));
  if (picker) $('select', picker).setAttribute('aria-label', 'Chọn kịch bản');
  panel.replaceChildren(h('div', { class: 'scroll' }, picker,
    b ? roll('Model cho mọi cảnh', true, videoModelFields(d, () => { const n = VIDEO_MODELS[d.model]; d.shots.forEach((s) => { s.duration = Math.min(n.max, Math.max(n.min, s.duration)); }); saveBoard(b); keepPage(drawBoard); }), h('p', { class: 'note' }, 'Nên duyệt nhịp phim bằng Chuyển động máy trước, sau đó đổi sang model AI và chạy lại các cảnh.'))
      : [roll('Ảnh cho phim', true, imageSlot('', m.images, 12, (l) => { m.images = l; draw(); }, true)),
        roll('Yêu cầu', true, field('Bộ phim này để làm gì?', h('textarea', { rows: 4, value: m.brief, placeholder: 'Ví dụ: giới thiệu biệt thự ven sông, nhịp chậm, đi từ cổng vào phòng khách, kết ở hồ bơi lúc hoàng hôn', oninput: (e) => { m.brief = e.target.value; } })),
          field('Người xem', h('input', { value: m.audience, placeholder: 'Ví dụ: chủ đầu tư, khách mua nhà', oninput: (e) => { m.audience = e.target.value; } })),
          h('div', { class: 'two' }, field('Tổng số giây', h('input', { type: 'number', min: 5, max: 180, value: m.seconds, onchange: (e) => { m.seconds = +e.target.value || 30; } })), field('Khung hình', select([['16:9', '16:9 ngang'], ['9:16', '9:16 dọc'], ['1:1', '1:1 vuông'], ['21:9', '21:9 rộng']], m.aspect, (v) => { m.aspect = v; }))),
          h('p', { class: 'note' }, 'Video lấy khung hình theo ảnh gốc. Nên dùng ảnh đã render đúng tỉ lệ này.')),
        roll('Model video', true, videoModelFields(m, drawBoard))]), foot);
  if (b) drawFoot(); else {
    foot.append(h('div', { class: 'est' }, h('span', {}, 'Chi phí viết kịch bản'), est), h('button', { class: 'btn go', disabled: !m.images.length, onclick: act('AI đang viết kịch bản…', async () => {
      await llmReady(m.images.map((x) => x.id));
      const row = await api('POST', 'boards', { project: S.pid, images: m.images.map((x) => x.id), brief: m.brief, audience: m.audience, seconds: m.seconds, aspect: m.aspect, model: m.model });
      row.data.resolution = m.resolution; S.boards.unshift(row); S.boardId = row.id; refreshMe(); if (S.tab === 'board') draw();
    }) }, 'Viết kịch bản')); drawFoot();
  }
}
const keepPage = (fn) => { const y = $('.page')?.scrollTop, p = $('#panel .scroll')?.scrollTop, w = scrollY; fn(); const e = $('.page'); if (e) e.scrollTop = y; const s = $('#panel .scroll'); if (s) s.scrollTop = p; scrollTo(0, w); };

// ---------- Thư viện, thành viên ----------
let libKind = 'all';
function drawLibrary() {
  const by = Object.fromEntries(S.jobs.flatMap((j) => j.outputs.map((o) => [o, j])));
  const kinds = { all: ['Tất cả', () => true], img: ['Ảnh render', (a) => by[a.id]?.kind === 'image'], vid: ['Video', (a) => a.type.startsWith('video/')], up: ['Ảnh tải lên', (a) => !by[a.id] && a.type.startsWith('image/')] };
  const list = S.assets.filter(kinds[libKind][1]);
  main.replaceChildren(h('div', { class: 'page' }, h('h1', {}, 'Thư viện'), h('div', { class: 'row' }, Object.entries(kinds).map(([k, [t]]) => h('button', { class: 'btn' + (libKind === k ? ' go' : ''), 'aria-pressed': String(libKind === k), onclick: () => { libKind = k; drawLibrary(); } }, t))),
    list.length ? h('div', { class: 'grid' }, list.map((a) => { const j = by[a.id]; const vid = a.type.startsWith('video/'); return h('button', { class: 'cell', 'aria-label': 'Mở ' + a.name, onclick: () => {
      if (j && S.modes[j.mode] && 'sel' in S.modes[j.mode]) { S.modes[j.mode].sel = a.id; S.tab = j.mode; drawRail(); draw(); } else ask(a.name, vid ? h('video', { src: file(a.id), controls: true, style: 'width:100%;max-height:65vh' }) : h('img', { src: file(a.id), alt: a.name, style: 'width:100%;max-height:65vh;object-fit:contain' }), 'Tải về', true).then((ok) => { if (ok) h('a', { href: file(a.id) + '?dl' }).click(); });
    } }, h('span', { class: 'im' }, vid ? h('video', { src: file(a.id) + '#t=0.1', preload: 'metadata', muted: true }) : h('img', { src: file(a.id), alt: '', loading: 'lazy' })), h('small', {}, j ? `${(MODE_INFO[j.mode]?.title) || 'Video'}, ${nameOf(j.model)}` : a.name), h('small', {}, `${a.created_by.split('@')[0]}, ${when(a.created_at)}`)); }))
      : h('p', { class: 'note' }, 'Chưa có gì ở đây. Kết quả render và video của dự án sẽ tự lưu vào mục này.')));
}
async function drawMembers() {
  main.replaceChildren(h('div', { class: 'page' }, h('p', { class: 'note' }, 'Đang tải…')));
  let d; try { d = await api('GET', 'members'); } catch (e) { return toast(e.message, true); }
  if (S.tab !== 'members') return;
  const use = (e) => d.usage.find((u) => u.email === e);
  const row = (e, own) => h('tr', {}, h('td', {}, e), h('td', { class: 'n' }, String(use(e)?.n || 0)), h('td', { class: 'n' }, usd(use(e)?.usd)), h('td', { class: 'n' }, own ? 'Chủ app' : h('button', { class: 'link', 'aria-label': 'Gỡ quyền ' + e, onclick: async () => { if (await ask('Gỡ quyền của người này?', h('p', {}, `${e} sẽ không vào được app nữa. Ảnh và video họ đã tạo vẫn còn.`), 'Gỡ quyền')) try { await api('DELETE', 'members/' + encodeURIComponent(e)); drawMembers(); } catch (x) { toast(x.message, true); } } }, 'Gỡ quyền')));
  const email = h('input', { type: 'email', placeholder: 'ten@gmail.com', 'aria-label': 'Email cần cấp quyền', style: 'max-width:300px', required: true });
  const budget = h('input', { type: 'number', min: 0, step: 1, value: S.me.budget, 'aria-label': 'Trần chi phí mỗi tháng', style: 'max-width:140px' });
  const submit = (fn) => async (e) => { e.preventDefault(); try { await fn(); } catch (x) { toast(x.message, true); } };
  main.replaceChildren(h('div', { class: 'page' }, h('h1', {}, 'Thành viên'), h('p', { class: 'note' }, 'Chỉ những email trong danh sách này mới vào được app. Khi đăng nhập, họ nhận mã qua email, không cần mật khẩu.'),
    h('form', { class: 'row', onsubmit: submit(async () => { await api('POST', 'members', { email: email.value }); toast('Đã cấp quyền cho ' + email.value); drawMembers(); }) }, email, h('button', { class: 'btn go' }, 'Cấp quyền')),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Email'), h('th', { class: 'n' }, 'Lượt tháng này'), h('th', { class: 'n' }, 'Chi phí'), h('th', { class: 'n' }, ''))), h('tbody', {}, row(d.owner, true), d.members.filter((x) => x.email !== d.owner).map((x) => row(x.email)))),
    h('h1', { style: 'margin-top:14px' }, 'Trần chi phí mỗi tháng'), h('p', { class: 'note' }, 'Khi cả team dùng tới mức này, app dừng nhận lệnh mới cho tới đầu tháng sau hoặc khi bạn nâng trần.'),
    h('form', { class: 'row', onsubmit: submit(async () => { await api('PUT', 'budget', { budget: +budget.value }); await refreshMe(); toast('Đã lưu trần chi phí.'); }) }, budget, h('span', {}, 'USD'), h('button', { class: 'btn' }, 'Lưu trần'))));
}

// ---------- Model và khóa API ----------
async function drawKeys() {
  main.replaceChildren(h('div', { class: 'page' }, h('p', { class: 'note' }, 'Đang tải…')));
  let d; try { d = await api('GET', 'keys'); } catch (e) { return toast(e.message, true); }
  if (S.tab !== 'keys') return;
  const again = async () => { await refreshMe(); if (S.tab === 'keys') drawKeys(); };
  const row = (id) => {
    const p = PROVIDERS[id], k = d.keys.find((x) => x.provider === id);
    const i = h('input', { type: 'password', autocomplete: 'off', required: true, placeholder: k ? 'Dán khóa mới để thay' : 'Dán khóa vào đây', 'aria-label': 'Khóa ' + p.name, style: 'max-width:360px' }), b = h('button', { class: 'btn' + (k ? '' : ' go') }, k ? 'Thay khóa' : 'Kiểm tra và lưu');
    return h('section', { class: 'prov' }, h('h2', {}, p.name), h('p', { class: 'note' }, `Dùng cho ${p.use}. `, h('a', { href: p.url, target: '_blank', rel: 'noopener' }, 'Lấy khóa')),
      k && h('p', {}, `Đang dùng khóa kết thúc bằng ${k.last4}. `, k.added_at && h('button', { class: 'link', onclick: async () => { if (await ask(`Xóa khóa ${p.name}?`, h('p', {}, 'Các model dùng khóa này sẽ ngừng chạy cho tới khi bạn thêm khóa khác.'), 'Xóa khóa')) try { await api('DELETE', 'keys/' + id); again(); } catch (e) { toast(e.message, true); } } }, 'Xóa khóa')),
      h('form', { class: 'row', onsubmit: async (e) => { e.preventDefault(); b.disabled = true; try { await api('PUT', 'keys/' + id, { key: i.value }); toast(`Đã kiểm tra và lưu khóa ${p.name}.`); again(); } catch (x) { toast(x.message, true); b.disabled = false; } } }, i, b));
  };
  const has = (p) => p === 'cf' || d.keys.some((k) => k.provider === p);
  main.replaceChildren(h('div', { class: 'page' }, h('h1', {}, 'Model và khóa API'),
    h('p', { class: 'note' }, 'Khóa được mã hóa trước khi lưu, dùng chung cho cả team và không hiện lại với bất kỳ ai.'),
    h('div', { class: 'prov' }, h('h2', {}, 'Miễn phí, không cần khóa'), h('p', {}, 'FLUX.2 klein để render ảnh, Gemma 4 để đọc ảnh, Chuyển động máy để làm video.'), h('p', { class: 'note' }, `Hôm nay đã dùng ${Math.round(d.units / FREE_UNITS * 100)}% lượt miễn phí của Cloudflare. Lượt mới có lúc 7 giờ sáng. App tự dừng trước khi vượt mức.`),
      h('div', { class: 'row' }, h('button', { class: 'btn go', onclick: act('Đang chạy thử…', selfTest) }, 'Chạy thử mọi tính năng miễn phí')), h('div', { id: 'test', 'aria-live': 'polite' })),
    row('hf'), row('gemini'),
    h('div', { class: 'prov' }, h('h2', {}, 'Model đọc ảnh, viết prompt và kịch bản'), h('div', { style: 'display:grid;gap:10px' }, Object.entries(LLMS).map(([k, x]) => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'llm', checked: d.llm === k, disabled: !has(x.provider), onchange: async () => { try { await api('PUT', 'llm', { llm: k }); await refreshMe(); toast('Đã chọn ' + x.name + '.'); } catch (e) { toast(e.message, true); drawKeys(); } } }), h('span', {}, x.name), h('small', {}, x.note + (has(x.provider) ? '' : ` Cần khóa ${PROVIDERS[x.provider].name}.`)))))),
    h('h1', { style: 'margin-top:10px' }, 'Model trả phí'), row('google'), row('fal')));
}

// Chạy lần lượt mọi tính năng bằng model miễn phí với hình mẫu, báo từng bước đạt hay lỗi.
let testing = false;
async function selfTest() { if (testing) return toast('Đang chạy thử, chờ xong rồi bấm lại.'); testing = true; try { await runTests(); } finally { testing = false; } }
async function runTests() {
  const box = $('#test'), list = h('ol', { class: 'steps' }); box.replaceChildren(list);
  const p = S.projects.find((x) => x.name === 'Chạy thử tính năng') || await api('POST', 'projects', { name: 'Chạy thử tính năng' });
  if (!S.projects.includes(p)) S.projects.unshift(p);
  if (S.pid !== p.id) { await openProject(p.id); }
  const out = $('#test'), ol = out && out !== box ? (out.replaceChildren(list), list) : list;
  let bad = 0;
  const step = async (name, fn) => {
    const s = h('span', { class: 'note' }, 'đang chạy…'), li = h('li', {}, name + ': ', s); ol.append(li);
    if (!li.isConnected) $('#test')?.replaceChildren(ol);
    const t = Date.now();
    try { const v = await fn(); s.className = 'ok'; s.textContent = `đạt, ${Math.round((Date.now() - t) / 1000)} giây`; return v; }
    catch (e) { bad++; s.className = 'err'; s.textContent = 'lỗi. ' + e.message; }
  };
  const wait = async (j, limit = 6e5) => { const t = Date.now(); while (j.status === 'running') { if (Date.now() - t > limit) throw new Error('Quá lâu chưa xong. Xem lại trong thư viện sau.'); await new Promise((r) => setTimeout(r, 2500)); j = await api('GET', 'jobs/' + j.id); } if (j.status === 'failed') throw new Error(j.error); const i = S.jobs.findIndex((x) => x.id === j.id); if (i >= 0) S.jobs[i] = j; else S.jobs.unshift(j); return j; };
  const img = {};
  await step('Tải ảnh lên', async () => { for (const [k, blob] of Object.entries(await samples())) img[k] = await upload(new File([blob], 'mau-' + k + '.png', { type: 'image/png' })); });
  if (!img.screenshot) return;
  await step('Đọc ảnh và viết prompt', () => analyze({ target: 'screenshot', main: img.screenshot.id, refs: [], options: {}, notes: 'nhà phố nhiệt đới, nắng chiều' }));
  const done = [];
  for (const k of Object.keys(MODE_INFO)) await step('Render từ ' + MODE_INFO[k].title, async () => {
    const o = Object.fromEntries(MODE_INFO[k].selects.map((s) => [s[0], s[2][0][0]]));
    await smallCopies([img[k].id], 's');
    const j = await wait(await api('POST', 'jobs', { project: S.pid, kind: 'image', mode: k, model: 'klein4', inputs: [img[k].id], params: { prompt: buildPrompt(k, o, 0), resolution: '1K', count: 1, aspect: 'auto' } }));
    done.push(j.outputs[0]);
  });
  const src = done.length ? done.slice(0, 3) : [img.screenshot.id];
  const board = await step('Viết kịch bản video', async () => { await llmReady(src); const r = await api('POST', 'boards', { project: S.pid, images: src, brief: 'Phim giới thiệu ngắn, nhịp chậm', audience: '', seconds: 8, aspect: '16:9', model: 'pan' }); r.data.resolution = '720p'; r.data.shots = r.data.shots.slice(0, 3); r.data.shots.forEach((s) => { s.duration = 2; }); await api('PUT', 'boards/' + r.id, { data: r.data }); S.boards.unshift(r); return r; });
  const shots = board?.data.shots || src.slice(0, 2).map((id, i) => ({ id: String(i), image: id, move: i ? 'right' : 'in' })), clips = [];
  await step('Tạo video bằng Chuyển động máy', async () => { for (const s of shots) { const j = await runVideo('board', { model: 'pan', move: s.move, shot: board ? board.id + ':' + s.id : null, inputs: [s.image], params: { prompt: 'camera move', duration: 2, resolution: '720p' } }); clips.push(j.outputs[0]); } });
  if (clips.length) await step('Ghép thành phim', async () => { const { mergeClips } = await import('./merge.js'); const r = await mergeClips(clips.map(file)); const a = await api('POST', `assets?project=${S.pid}&w=${r.w}&h=${r.h}&name=phim-chay-thu`, r.blob, 'video/mp4'); S.assets.unshift({ ...a, created_at: Date.now(), created_by: S.me.email }); });
  if (S.me.has.hf) await step('Video AI bằng LTX-2.5, có thể mất vài phút', async () => wait(await runVideo('video', { model: 'ltx', inputs: [src[0]], params: { prompt: buildMotion('in', 2, false, ''), duration: 2, resolution: '512p' } }), 12e5));
  else ol.append(h('li', {}, 'Video AI bằng LTX-2.5: ', h('span', { class: 'note' }, 'bỏ qua vì chưa có khóa Hugging Face')));
  try { S.assets = await api('GET', 'assets?project=' + S.pid); await refreshMe(); } catch {}
  ol.after(h('p', { class: bad ? 'err' : 'ok' }, bad ? `Xong, có ${bad} bước lỗi. Chụp màn hình phần này để tìm nguyên nhân.` : 'Xong, mọi bước đều đạt. Xem kết quả trong Thư viện của dự án “Chạy thử tính năng”.'));
}

// ---------- Điều phối ----------
function draw() {
  document.body.classList.toggle('wide', !S.pid || ['library', 'members', 'keys'].includes(S.tab));
  if (S.tab === 'members') return drawMembers();
  if (S.tab === 'keys') return drawKeys();
  if (!S.pid) return main.replaceChildren(h('div', { class: 'page', style: 'place-content:center' }, h('h1', {}, 'Tạo dự án đầu tiên'), h('p', { class: 'note' }, 'Mỗi dự án có ảnh, video và kịch bản riêng. Cả team cùng xem và làm chung.'), h('div', {}, h('button', { class: 'btn go', onclick: act('', newProject) }, 'Dự án mới'))));
  if (S.tab === 'library') return drawLibrary();
  if (S.tab === 'analyze') return drawAnalyze();
  if (S.tab === 'board') return drawBoard();
  drawView(); S.tab === 'video' ? drawVideoPanel() : drawImagePanel();
}
async function newProject() {
  const i = h('input', { 'aria-label': 'Tên dự án', placeholder: 'Ví dụ: Biệt thự Hòa Xuân', maxLength: 80, required: true });
  if (!(await ask('Dự án mới', i, 'Tạo dự án'))) return;
  const p = await api('POST', 'projects', { name: i.value });
  S.projects.unshift(p); await openProject(p.id);
}
async function openProject(id) {
  S.pid = id; store.set('cviz-project', id);
  S.modes = freshModes(); S.boardId = null; S.jobs = S.assets = S.boards = [];
  try {
    const q = '?project=' + id;
    const [jobs, assets, boards] = await Promise.all([api('GET', 'jobs' + q), api('GET', 'assets' + q), api('GET', 'boards' + q)]);
    if (S.pid !== id) return;
    Object.assign(S, { jobs, assets, boards });
  } catch (e) { toast(e.message, true); }
  drawTop(); drawRail(); draw();
}
async function poll() {
  const pid = S.pid, run = S.jobs.filter((j) => j.status === 'running');
  if (run.length && !document.hidden) {
    let changed = false;
    await Promise.all(run.slice(0, 12).map(async (j) => {
      try {
        const n = await api('GET', 'jobs/' + j.id);
        if (S.pid !== pid || n.status === 'running') return;
        const i = S.jobs.findIndex((x) => x.id === n.id); if (i < 0) return;
        S.jobs[i] = n; changed = true;
        const m = S.modes[n.mode];
        if (n.status === 'done') { if (m && 'sel' in m) m.sel = n.outputs[0]; } else toast(`${nameOf(n.model)}: ${n.error}`, true);
      } catch {}
    }));
    if (changed && S.pid === pid) {
      try { S.assets = await api('GET', 'assets?project=' + pid); await refreshMe(); } catch {}
      // Không vẽ lại bảng bên phải để không mất chữ đang gõ.
      if (S.tab === 'board') { if (!/TEXTAREA|INPUT/.test(document.activeElement?.tagName)) keepPage(drawBoard); else document.activeElement.addEventListener('blur', () => S.tab === 'board' && setTimeout(() => keepPage(drawBoard), 150), { once: true }); }
      else if (S.tab === 'library') drawLibrary();
      else if (S.modes[S.tab] && 'sel' in S.modes[S.tab]) keepScroll(drawView);
    }
  }
  setTimeout(poll, 4000);
}
(async () => {
  try {
    await (async () => { S.me = await api('GET', 'me'); S.projects = await api('GET', 'projects'); })();
    const t = store.get('cviz-tab'); if (TABS.some((x) => x[1] && x[0] === t && (!x[2] || S.me.owner))) S.tab = t;
    S.modes = freshModes();
    const last = store.get('cviz-project'), p = S.projects.find((x) => x.id === last) || S.projects[0];
    if (p) await openProject(p.id); else { drawTop(); drawRail(); draw(); }
    poll();
  } catch (e) { main.replaceChildren(h('div', { class: 'page' }, h('h1', {}, 'Không mở được app'), h('p', {}, e.message))); }
})();

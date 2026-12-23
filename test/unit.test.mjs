import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanUi, pickSeed } from '../src/params.js';
import { wipe, forModel } from '../src/files.js';
import { MODE_INFO, multiItems, buildPrompt, buildMotion } from '../public/prompts.js';
import { packImage, readJob, multiLine } from '../public/restore.js';
import { jpegOrientation } from '../public/images.js';

const defaults = (k) => Object.fromEntries(MODE_INFO[k].selects.map((s) => [s[0], s[2].at(-1)[0]]));

test('mọi chế độ ảnh: lưu rồi đọc lại ra đúng thiết lập và prompt', () => {
  for (const [k, info] of Object.entries(MODE_INFO)) {
    const slots = Object.fromEntries((info.slots || []).map((s) => [s[0], { id: 'slot-' + s[0] }])), names = Object.keys(slots);
    const m = { main: { id: 'goc' }, refs: [{ id: 'r1' }, { id: 'r2' }], slots, opts: { ...defaults(k), notes: 'ghi chú', materials: 'gỗ sồi' }, aspect: '16:9', dirty: false };
    const x = multiItems(info)[1], base = buildPrompt(k, m.opts, 2, names);
    const ui = cleanUi(packImage(m, x?.[0]));
    const job = { kind: 'image', mode: k, model: 'klein4', inputs: ['goc', ...names.map((n) => 'slot-' + n), 'r1', 'r2'], outputs: ['a', 'b'], params: { prompt: base + (x ? multiLine(info, x) : ''), resolution: '2K', count: 2, aspect: '16:9', seed: 100, ui } };
    const { ids, set, full } = readJob(job, 'b');
    assert.equal(full, true, k); assert.equal(set.prompt, base, k); assert.equal(set.dirty, false, k);
    assert.deepEqual(set.multi, x ? [x[0]] : [], k); assert.equal(set.seed, 101, k); assert.deepEqual(set.opts, m.opts, k);
    assert.deepEqual(ids, { main: 'goc', refs: ['r1', 'r2'], slots: Object.fromEntries(names.map((n) => [n, 'slot-' + n])) }, k);
  }
});
test('vùng khoanh: khôi phục ảnh gốc chứ không phải ảnh đã cắt', () => {
  const m = { main: { id: 'goc' }, refs: [], slots: {}, opts: defaults('edit'), aspect: '1:1', dirty: true };
  const j = { kind: 'image', mode: 'edit', model: 'nano', inputs: ['cat'], outputs: ['a'], params: { prompt: 'sửa tay', resolution: '1K', count: 1, aspect: 'auto', region: { id: 'goc', c: [0, 0, 1, 1], r: [0.1, 0.1, 0.2, 0.2] }, ui: cleanUi(packImage(m)) } };
  const { ids, set } = readJob(j, 'a');
  assert.equal(ids.main, 'goc'); assert.deepEqual(set.region, [0.1, 0.1, 0.2, 0.2]); assert.equal(set.aspect, '1:1'); assert.equal(set.dirty, true); assert.equal(set.prompt, 'sửa tay'); assert.equal(set.seed, null);
});
test('lần chạy cũ chưa lưu thiết lập', () => {
  const j = { kind: 'image', mode: 'sketch', model: 'klein4', inputs: ['goc', 'r'], outputs: ['a'], params: { prompt: 'cũ', resolution: '1K', count: 1, aspect: 'auto' } };
  const { ids, set, full } = readJob(j, 'a');
  assert.equal(full, false); assert.deepEqual(ids, { main: 'goc', refs: ['r'] }); assert.equal(set.prompt, 'cũ'); assert.equal(set.dirty, true);
});
test('video: giữ chuyển động và ảnh cuối', () => {
  const p = { prompt: buildMotion('left', 6, true, 'rèm bay', 'none'), duration: 6, resolution: '1080p', ui: cleanUi({ end: 'cuoi', camera: 'left', effect: 'none', notes: 'rèm bay', dirty: false }) };
  const { ids, set } = readJob({ kind: 'video', mode: 'video', model: 'pan', inputs: ['dau', 'cuoi'], outputs: ['v'], params: p }, 'v');
  assert.deepEqual(ids, { main: 'dau', end: 'cuoi' }); assert.equal(set.camera, 'left'); assert.equal(set.dirty, false);
});
test('seed ngoài khoảng bị thay bằng seed ngẫu nhiên hợp lệ', () => {
  assert.equal(pickSeed(7), 7);
  for (const v of [undefined, 0, -1, 1.5, '7', 2147483647]) { const s = pickSeed(v); assert.ok(Number.isInteger(s) && s >= 1 && s <= 2147483640); }
});
test('cleanUi bỏ trường lạ và id sai', () => {
  assert.equal(cleanUi('x'), null); assert.equal(cleanUi([]), null);
  const u = cleanUi({ main: '../x', hack: 1, refs: ['ok', 5, '%'], opts: { a: 'b', c: {} } });
  assert.deepEqual(u, { dirty: false, refs: ['ok'], opts: { a: 'b' } });
});
test('wipe chỉ xóa bản phụ có thật, forModel ưu tiên bản .l', async () => {
  const has = new Set(['a', 'a.s', 'a.l', 'b']), gone = [], env = { FILES: { head: async (k) => (has.has(k) ? {} : null), delete: async (k) => gone.push(k) } };
  assert.equal((await forModel(env, { id: 'a', type: 'image/png' })).key, 'a.l'); assert.equal((await forModel(env, { id: 'b' })).key, undefined);
  await wipe(env, ['a', 'b']); assert.deepEqual(gone.sort(), ['a', 'a.l', 'a.s', 'b']);
});
test('đọc hướng xoay JPEG', () => {
  const exif = (le) => { const b = Buffer.alloc(40); b.writeUInt16BE(0xffd8, 0); b.writeUInt16BE(0xffe1, 2); b.writeUInt16BE(34, 4); b.write('Exif', 6); const w16 = (v, o) => (le ? b.writeUInt16LE(v, o) : b.writeUInt16BE(v, o)), w32 = (v, o) => (le ? b.writeUInt32LE(v, o) : b.writeUInt32BE(v, o)); b.write(le ? 'II' : 'MM', 12); w16(42, 14); w32(8, 16); w16(1, 20); w16(0x0112, 22); w16(3, 24); w32(1, 26); w16(6, 30); return b.buffer.slice(b.byteOffset, b.byteOffset + 40); };
  assert.equal(jpegOrientation(exif(true)), 6); assert.equal(jpegOrientation(exif(false)), 6); assert.equal(jpegOrientation(new ArrayBuffer(2)), 1); assert.equal(jpegOrientation(new Uint8Array(64).buffer), 1);
});

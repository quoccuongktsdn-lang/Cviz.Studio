import { MODE_INFO, multiItems, buildPrompt, buildMotion } from './prompts.js';

// Phần lệnh thêm vào cuối prompt cho mỗi phương án được đánh dấu.
export const multiLine = (info, x) => '\n' + info.multi.line + x[2] + '.';

// Những gì cần lưu để mở lại đúng thiết lập của một lần render.
export const packImage = (m, multi) => ({
  main: m.main.id, refs: m.refs.map((r) => r.id), slots: Object.fromEntries(Object.entries(m.slots).filter(([, a]) => a).map(([k, a]) => [k, a.id])),
  opts: m.opts, aspect: m.aspect, multi, dirty: m.dirty,
});

// Đổi một tác vụ thành thiết lập. Lần chạy cũ chưa lưu thiết lập thì suy ra từ ảnh đầu vào và prompt.
export function readJob(job, output) {
  const p = job.params, u = p.ui, at = Math.max(0, job.outputs.indexOf(output));
  if (job.kind === 'model') return { ids: { main: job.inputs[0] }, set: { model: job.model, resolution: p.resolution }, full: true };
  if (job.kind === 'video') {
    const set = { model: job.model, resolution: p.resolution, duration: p.duration, audio: !!p.audio, prompt: p.prompt, camera: u?.camera || 'auto', effect: u?.effect || 'none', notes: u?.notes || '' };
    // Prompt không còn khớp với lựa chọn thì giữ nguyên bản đã chạy.
    set.dirty = !u || u.dirty || buildMotion(set.camera, set.duration, !!(u.end || job.inputs[1]), set.notes, set.effect) !== p.prompt;
    return { ids: { main: job.inputs[0], end: u?.end || job.inputs[1] }, set, full: !!u };
  }
  const info = MODE_INFO[job.mode], opts = Object.fromEntries(info.selects.map((s) => [s[0], s[2][0][0]]));
  const set = { models: [job.model], resolution: p.resolution, count: p.count, aspect: u?.aspect || p.aspect, region: p.region?.r || null, multi: [], seed: Number.isInteger(p.seed) ? p.seed + at : null, opts, prompt: p.prompt, dirty: true };
  if (!u) {
    const n = (info.slots || []).length;
    // Không biết ảnh nào thuộc ô nào khi chế độ có ảnh riêng, nên chỉ đưa ảnh gốc và ảnh tham khảo chắc chắn.
    return { ids: { main: p.region?.id || job.inputs[0], refs: n ? [] : job.inputs.slice(1) }, set, full: false };
  }
  Object.assign(opts, u.opts);
  const hit = u.multi && multiItems(info).find((x) => x[0] === u.multi);
  if (hit) {
    set.multi = [u.multi];
    const line = multiLine(info, hit);
    if (p.prompt.endsWith(line)) set.prompt = p.prompt.slice(0, -line.length); else set.multi = [];
  }
  const slots = (info.slots || []).map((s) => s[0]).filter((k) => u.slots?.[k]);
  set.dirty = !!u.dirty || buildPrompt(job.mode, opts, (u.refs || []).length, slots) !== set.prompt;
  return { ids: { main: u.main || job.inputs[0], refs: u.refs || [], slots: u.slots || {} }, set, full: true };
}

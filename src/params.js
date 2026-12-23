// Kiểm tra seed và phần thiết lập giao diện được lưu kèm mỗi lần chạy.
const MAX_SEED = 2147483640; // chừa chỗ cho tối đa 4 ảnh có seed liền nhau
export function pickSeed(v) {
  return Number.isInteger(v) && v >= 1 && v <= MAX_SEED ? v : 1 + Math.floor(Math.random() * MAX_SEED);
}
const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : undefined);
const id = (v) => (typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : undefined);
const map = (o, fn) => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).slice(0, 30).map(([k, v]) => [k.slice(0, 40), fn(v)]).filter(([, v]) => v !== undefined));
// Chỉ giữ các trường app biết, bỏ mọi thứ khác.
export function cleanUi(u) {
  if (!u || typeof u !== 'object' || Array.isArray(u)) return null;
  const out = { main: id(u.main), end: id(u.end), aspect: text(u.aspect, 10), multi: text(u.multi, 40), camera: text(u.camera, 40), effect: text(u.effect, 40), notes: text(u.notes, 4000), dirty: !!u.dirty };
  if (u.opts) out.opts = map(u.opts, (v) => text(v, 4000));
  if (u.slots) out.slots = map(u.slots, id);
  if (Array.isArray(u.refs)) out.refs = u.refs.slice(0, 12).map(id).filter(Boolean);
  return JSON.parse(JSON.stringify(out));
}

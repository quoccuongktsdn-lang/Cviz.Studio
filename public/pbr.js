// Tạo bộ map vật liệu ngay trên trình duyệt: nối liền mạch, rồi tính độ cao, normal, độ nhám và AO từ ảnh màu.
const ROUGH = { stone: 0.35, brick: 0.85, wood: 0.6, fabric: 0.92, leather: 0.6, metal: 0.35 };
export async function pbrMaps(url, mat = 'stone') {
  const base = ROUGH[mat] ?? 0.7;
  const bmp = await createImageBitmap(await (await fetch(url)).blob()), N = Math.min(2048, Math.min(bmp.width, bmp.height)) & ~1, H = N / 2;
  const cv = new OffscreenCanvas(N, N), g = cv.getContext('2d', { willReadFrequently: true }), s = Math.min(bmp.width, bmp.height);
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, N, N); bmp.close();
  const src = g.getImageData(0, 0, N, N).data, alb = new Uint8ClampedArray(N * N * 4);
  // Trộn với chính ảnh đó dịch nửa khung: gần mép dùng bản dịch, vì tại đó bản dịch vốn liền mạch.
  const band = N * 0.12, edge = (v) => { const d = Math.min(v, N - 1 - v) / band; const t = Math.max(0, Math.min(1, 1 - d)); return t * t * (3 - 2 * t); };
  const E = Float32Array.from({ length: N }, (_, i) => edge(i));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, wx = E[x], wy = E[y];
    const a = i, b = (y * N + ((x + H) % N)) * 4, c = (((y + H) % N) * N + x) * 4, d = (((y + H) % N) * N + ((x + H) % N)) * 4;
    for (let k = 0; k < 3; k++) alb[i + k] = (src[a + k] * (1 - wx) + src[b + k] * wx) * (1 - wy) + (src[c + k] * (1 - wx) + src[d + k] * wx) * wy;
    alb[i + 3] = 255;
  }
  const lum = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) lum[i] = (alb[i * 4] * 0.3 + alb[i * 4 + 1] * 0.59 + alb[i * 4 + 2] * 0.11) / 255;
  // Làm mờ hộp có cuộn vòng để map vẫn liền mạch.
  const blur = (a, r) => { const t = new Float32Array(N * N), o = new Float32Array(N * N), w = 2 * r + 1;
    for (let y = 0; y < N; y++) { let q = 0; for (let k = -r; k <= r; k++) q += a[y * N + ((k + N) % N)]; for (let x = 0; x < N; x++) { t[y * N + x] = q / w; q += a[y * N + ((x + r + 1) % N)] - a[y * N + ((x - r + N) % N)]; } }
    for (let x = 0; x < N; x++) { let q = 0; for (let k = -r; k <= r; k++) q += t[((k + N) % N) * N + x]; for (let y = 0; y < N; y++) { o[y * N + x] = q / w; q += t[((y + r + 1) % N) * N + x] - t[((y - r + N) % N) * N + x]; } }
    return o; };
  const wide = blur(lum, Math.round(N / 10)), soft = blur(lum, Math.max(1, Math.round(N / 1024)));
  let lo = 1, hi = -1; const hgt = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { const v = soft[i] - wide[i]; hgt[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < N * N; i++) hgt[i] = (hgt[i] - lo) / (hi - lo || 1);
  const near = blur(hgt, Math.max(2, Math.round(N / 90)));
  const grey = (f) => { const o = new Uint8ClampedArray(N * N * 4); for (let i = 0; i < N * N; i++) { const v = f(i) * 255; o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = v; o[i * 4 + 3] = 255; } return o; };
  const nor = new Uint8ClampedArray(N * N * 4), K = 2.2 * N / 1024;
  const at = (x, y) => hgt[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
    const dy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
    const nx = -dx * K, ny = dy * K, l = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
    nor[i] = (nx / l * 0.5 + 0.5) * 255; nor[i + 1] = (ny / l * 0.5 + 0.5) * 255; nor[i + 2] = (1 / l * 0.5 + 0.5) * 255; nor[i + 3] = 255;
  }
  const list = [['mau', 'Màu (Base color)', alb], ['normal', 'Normal (OpenGL)', nor], ['do-nham', 'Độ nhám (Roughness)', grey((i) => Math.min(1, Math.max(0.05, base - 0.25 * (hgt[i] - 0.5))))], ['do-cao', 'Độ cao (Height)', grey((i) => hgt[i])], ['ao', 'Bóng khe (AO)', grey((i) => 1 - Math.min(0.75, Math.max(0, near[i] - hgt[i]) * 2.4))], ['kim-loai', 'Kim loại (Metallic)', grey(() => (mat === 'metal' ? 1 : 0))]];
  const out = [];
  for (const [key, label, d] of list) { g.putImageData(new ImageData(d, N, N), 0, 0); out.push({ key, label, size: N, blob: await cv.convertToBlob({ type: 'image/png' }) }); }
  return out;
}

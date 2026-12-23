// Chuẩn bị ảnh trước khi lưu: giữ nguyên file gốc, chỉ tạo thêm bản phụ khi model cần.
const KEEP = ['image/jpeg', 'image/png', 'image/webp'];
export const MODEL_EDGE = 3072, MODEL_BYTES = 6e6;

const canvasOf = (src, w, h, fill) => {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  if (fill) { g.fillStyle = fill; g.fillRect(0, 0, w, h); }
  g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
  return c;
};

// Hướng xoay ghi trong ảnh JPEG chụp từ điện thoại. Model AI thường bỏ qua thông tin này nên ảnh bị nằm ngang.
export function jpegOrientation(buf) {
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return 1;
  for (let p = 2; p + 4 <= v.byteLength;) {
    const mark = v.getUint16(p), len = v.getUint16(p + 2);
    if ((mark & 0xff00) !== 0xff00 || mark === 0xffda || len < 2) return 1;
    if (mark === 0xffe1 && p + 18 <= v.byteLength && v.getUint32(p + 4) === 0x45786966) {
      const t = p + 10, le = v.getUint16(t) === 0x4949, dir = t + v.getUint32(t + 4, le);
      if (dir + 2 > v.byteLength) return 1;
      for (let i = 0, n = v.getUint16(dir, le); i < n && dir + 14 + i * 12 <= v.byteLength; i++) if (v.getUint16(dir + 2 + i * 12, le) === 0x0112) return v.getUint16(dir + 10 + i * 12, le);
      return 1;
    }
    p += 2 + len;
  }
  return 1;
}

function hasAlpha(bmp) {
  const k = Math.min(1, 512 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const d = canvasOf(bmp, w, h).getContext('2d').getImageData(0, 0, w, h).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

// Lưu canvas không mất dữ liệu: PNG trước, WebP chất lượng tối đa nếu PNG quá nặng. Chỉ nén JPEG khi cả hai đều vượt mức của kho.
export async function encode(canvas, max) {
  for (const type of ['image/png', 'image/webp']) {
    const blob = await canvas.convertToBlob({ type, quality: 1 });
    if (blob.type === type && blob.size < max) return { blob, w: canvas.width, h: canvas.height, lossless: true };
  }
  let c = canvas;
  for (;;) {
    for (const quality of [0.97, 0.93, 0.88]) {
      const blob = await c.convertToBlob({ type: 'image/jpeg', quality });
      if (blob.size < max) return { blob, w: c.width, h: c.height, lossless: false };
    }
    c = canvasOf(c, Math.round(c.width * 0.8), Math.round(c.height * 0.8));
  }
}

// Bản gửi model: chỉ có khi ảnh quá lớn, quá nặng, trong suốt hoặc cần xoay.
export async function modelCopy(bmp, bytes, force) {
  const edge = Math.max(bmp.width, bmp.height);
  if (!force && edge <= MODEL_EDGE && bytes <= MODEL_BYTES) return null;
  const k = Math.min(1, MODEL_EDGE / edge);
  return canvasOf(bmp, Math.round(bmp.width * k), Math.round(bmp.height * k), '#fff').convertToBlob({ type: 'image/jpeg', quality: 0.94 });
}

// Trả về file để lưu, kích thước và bản gửi model nếu cần.
export async function prepare(file, max) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('Trình duyệt không mở được ảnh này. Lưu lại thành JPG hoặc PNG.'); }
  try {
    const keep = KEEP.includes(file.type) && file.size < max;
    const out = keep ? { blob: file, w: bmp.width, h: bmp.height, lossless: true } : await encode(canvasOf(bmp, bmp.width, bmp.height), max);
    const turned = file.type === 'image/jpeg' && jpegOrientation(await file.slice(0, 262144).arrayBuffer()) > 1;
    out.model = await modelCopy(bmp, out.blob.size, turned || (file.type !== 'image/jpeg' && hasAlpha(bmp)));
    return out;
  } finally { bmp.close(); }
}

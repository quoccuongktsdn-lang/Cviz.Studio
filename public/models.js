// Danh mục model và đơn giá ước tính (USD). Dùng chung cho máy chủ và giao diện.
// provider: cf = Cloudflare (miễn phí), hf = Hugging Face (miễn phí), local = chạy trên trình duyệt (miễn phí), fal = fal.ai (trả phí).
// Khi fal.ai đổi giá hoặc có model mới, chỉ cần sửa file này rồi đẩy lên GitHub.

// Model đọc ảnh, viết prompt và kịch bản
export const LLMS = {
  gemma: { name: 'Gemma 4', provider: 'cf', id: '@cf/google/gemma-4-26b-a4b-it', est: 0, units: 200, note: 'Miễn phí, không cần khóa. Chạy trên Cloudflare.' },
  gemini: { name: 'Gemini 3.8 Flash', provider: 'gemini', id: 'gemini-3.8-flash', est: 0, units: 0, note: 'Miễn phí với khóa Google, khoảng 20 lượt mỗi ngày.' },
  fal: { name: 'Gemini 3.8 Flash qua fal.ai', provider: 'fal', id: 'google/gemini-3.8-flash', est: 0.03, units: 0, note: 'Trả phí, không giới hạn lượt mỗi ngày.' },
};
// Cloudflare cho 10.000 đơn vị (neuron) miễn phí mỗi ngày. App dừng trước mức này để không bao giờ bị tính tiền.
export const FREE_UNITS = 10000;
export const MAX_REFS = 6;

// Đơn vị miễn phí cho mỗi ảnh, theo bảng giá Workers AI. mp = triệu điểm ảnh đầu ra, n = số ảnh đầu vào.
const klein4 = (w, h, n) => Math.ceil(w / 512) * Math.ceil(h / 512) * 26.05 + n * 5.37;
const klein9 = (w, h, n) => 1363.64 + Math.max(0, Math.ceil(w * h / 1048576) - 1) * 181.82 + n * 181.82;

export const IMAGE_MODELS = {
  klein4: {
    name: 'FLUX.2 klein 4B', note: 'Nhanh, đủ khoảng 60 ảnh 1K mỗi ngày', provider: 'cf', free: true, maxInputs: 4,
    endpoint: '@cf/black-forest-labs/flux-2-klein-4b', units: klein4, price: { '1K': 0, '2K': 0 },
  },
  // Google Flow không có API. App chuẩn bị ảnh và prompt, người dùng tạo trong Flow rồi đưa ảnh về.
  flow: {
    name: 'Nano Banana 3 trong Google Flow', note: 'Dùng Gmail của bạn, không cần khóa. Tạo ảnh trong Flow rồi đưa về đây', provider: 'hand', free: true,
    price: { '1K': 0, '2K': 0 },
  },
  klein9: {
    name: 'FLUX.2 klein 9B', note: 'Đẹp hơn bản 4B, chỉ khoảng 6 ảnh 1K mỗi ngày', provider: 'cf', free: true, maxInputs: 4,
    endpoint: '@cf/black-forest-labs/flux-2-klein-9b', units: klein9, price: { '1K': 0, '2K': 0 },
  },
  gnano: {
    name: 'Nano Banana 3 (Google)', note: 'Dùng khóa Google của bạn, trừ vào tín dụng gói AI Pro. Tới 4K', provider: 'google',
    endpoint: 'gemini-nano-banana-3',
    price: { '1K': 0.04, '2K': 0.06, '4K': 0.125 },
  },
  nano: {
    name: 'Nano Banana 3 (fal.ai)', note: 'Giữ hình khối tốt, xuất tới 8K', provider: 'fal',
    endpoint: 'google/nano-banana-3/edit',
    // token ảnh đầu ra theo cỡ × $35,294 / 1 triệu, cộng phần ảnh vào và suy luận
    price: { '1K': 0.05, '2K': 0.07, '4K': 0.15, '8K': 0.42 },
  },
  gpt: {
    name: 'GPT Image 2.6 Sunburst', note: 'Vật liệu và ánh sáng rất thật, tới 4K', provider: 'fal',
    endpoint: 'openai/gpt-image-2.6/sunburst/edit',
    price: { '1K': 0.08, '2K': 0.10, '4K': 0.15 },
  },
};

// Nâng độ phân giải thật, không vẽ lại nội dung. Cỡ là cạnh dài của ảnh ra.
IMAGE_MODELS.seedvr = {
  name: 'SeedVR2', note: 'Phóng to và làm nét, giữ nguyên nội dung ảnh', provider: 'fal', only: 'upscale', maxInputs: 1,
  endpoint: 'fal-ai/seedvr/upscale/image', price: { '2K': 0.005, '4K': 0.02, '8K': 0.07 },
};
export const LONG_EDGE = { '2K': 2048, '4K': 4096, '8K': 8192 };

// Ảnh thành 3D, xuất file GLB
export const MESH_MODELS = {
  trellis: { name: 'TRELLIS.2', note: 'Trang công cộng của Microsoft trên Hugging Face, có hạn mức mỗi ngày. Không dùng cho ảnh cần bảo mật', provider: 'hf', free: true, price: { '512': 0, '1024': 0 } },
  trellisfal: { name: 'TRELLIS.2 (fal.ai)', note: 'Ổn định hơn, chi tiết tới 1536', provider: 'fal', endpoint: 'fal-ai/trellis-2', price: { '512': 0.25, '1024': 0.30, '1536': 0.35 } },
};
export const TABLE = (kind) => (kind === 'video' ? VIDEO_MODELS : kind === 'model' ? MESH_MODELS : IMAGE_MODELS);

export const VIDEO_MODELS = {
  pan: {
    name: 'Chuyển động máy (không AI)', note: 'Phóng, trượt trên ảnh tĩnh ngay trên trình duyệt, không giới hạn', provider: 'local', free: true,
    min: 2, max: 30, def: '1080p', price: { '720p': 0, '1080p': 0 },
  },
  ltx: {
    name: 'LTX-2.5', note: 'AI thật, chạy trên Hugging Face, có hạn mức mỗi ngày và có lúc phải xếp hàng', provider: 'hf', free: true, noEnd: true,
    min: 2, max: 5, def: '512p', price: { '512p': 0, '832p': 0 },
  },
  kling: {
    name: 'Kling 4.5 Preview', note: 'Giá tốt ở 1080p, 3 đến 45 giây', provider: 'fal',
    endpoint: 'kling/v4.5-preview/image-to-video',
    min: 3, max: 45, def: '480p', price: { '480p': 0.066, '1080p': 0.246 },
  },
  seedance: {
    name: 'Seedance 2.5', note: 'Chuyển động ổn định, 4 đến 30 giây', provider: 'fal',
    endpoint: 'bytedance/seedance-2.5/us/image-to-video',
    min: 4, max: 30, audio: true, def: '480p', price: { '480p': 0.2205, '720p': 0.473, '1080p': 1.164 },
  },
};

export const PROVIDERS = {
  google: { name: 'Google trả phí', paid: true, url: 'https://aistudio.google.com/apikey', use: 'Nano Banana 3 gọi thẳng Google. Gói Google AI Pro có tín dụng API mỗi tháng: vào AI Studio bấm Claim monthly credits, bật thanh toán, rồi tạo khóa' },
  fal: { name: 'fal.ai', paid: true, url: 'https://fal.ai/dashboard/keys', use: 'GPT Image 2.6, Nano Banana 3, SeedVR2, TRELLIS.2, Kling 4.5 và Seedance 2.5' },
  hf: { name: 'Hugging Face', url: 'https://huggingface.co/settings/tokens', use: 'video AI LTX-2.5 và ảnh thành 3D TRELLIS.2, đều miễn phí. Tạo token loại Read' },
  gemini: { name: 'Google Gemini miễn phí', url: 'https://aistudio.google.com/apikey', use: 'đọc ảnh và viết kịch bản tốt hơn. Dùng dự án chưa bật thanh toán để không bị tính tiền' },
};

export const ASPECTS = ['auto', '16:9', '3:2', '4:3', '1:1', '4:5', '3:4', '9:16', '21:9'];

export function estimate(kind, model, p) {
  const m = TABLE(kind)[model];
  const unit = m?.price[p.resolution];
  if (unit === undefined) return null;
  return +(unit * (kind === 'video' ? p.duration : kind === 'model' ? 1 : p.count)).toFixed(4);
}

// Cỡ ảnh cho FLUX.2 klein: bội số của 16, mỗi cạnh từ 256 đến 1920.
export function kleinSize(resolution, ratio) {
  const r = Math.min(4, Math.max(1 / 4, ratio || 1)), area = resolution === '2K' ? 1920 * 1280 : 1024 * 1024;
  let w = Math.sqrt(area * r), h = w / r;
  const k = Math.min(1, 1920 / Math.max(w, h)), q = (x) => Math.max(256, Math.floor(x * k / 16) * 16);
  return { width: q(w), height: q(h) };
}
// Cỡ video cho LTX-2.5: bội số của 64, từ 512 đến 1536.
export function ltxSize(resolution, ratio) {
  const s = parseInt(resolution, 10), r = ratio || 1, q = (x) => Math.min(1536, Math.max(512, Math.round(x / 64) * 64));
  return r >= 1 ? { width: q(s * r), height: q(s) } : { width: q(s), height: q(s / r) };
}

// GPT Image cần kích thước cụ thể: bội số của 16, từ 655.360 đến 8.294.400 điểm ảnh, cạnh dài tối đa 3840.
export function gptSize(resolution, ratio) {
  const area = { '1K': 1024 * 1024, '2K': 2048 * 2048, '4K': 8294400 }[resolution];
  const r = Math.min(3, Math.max(1 / 3, ratio || 1));
  let w = Math.sqrt(area * r), h = w / r;
  const k = Math.min(1, 3840 / Math.max(w, h));
  w = Math.floor(w * k / 16) * 16; h = Math.floor(h * k / 16) * 16;
  return { width: w, height: h };
}

import { Input, Output, Mp4OutputFormat, BufferTarget, BlobSource, ALL_FORMATS, VideoSampleSink, CanvasSource, getFirstEncodableVideoCodec } from './mediabunny.min.mjs';

// Ghép các đoạn thành một MP4 ngay trên trình duyệt. Mọi đoạn được đưa về cùng khung hình.
export async function mergeClips(urls, onProgress) {
  if (!('VideoEncoder' in window)) throw new Error('Trình duyệt này không ghép được video. Hãy dùng Chrome hoặc Edge bản mới.');
  const inputs = [];
  try {
    const clips = [];
    for (const u of urls) {
      const r = await fetch(u);
      if (!r.ok) throw new Error('Không tải được một đoạn video.');
      const input = new Input({ source: new BlobSource(await r.blob()), formats: ALL_FORMATS });
      inputs.push(input);
      const track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode())) throw new Error('Trình duyệt không đọc được định dạng của một đoạn video. Thử bằng Chrome hoặc Edge.');
      clips.push({ track, w: track.displayWidth, h: track.displayHeight, start: await track.getFirstTimestamp(), end: await track.computeDuration() });
    }
    const big = clips.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
    const W = big.w & ~1, H = big.h & ~1;
    const canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d', { alpha: false });
    const bitrate = Math.round(W * H * 24 * 0.22);
    const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: W, height: H, bitrate });
    if (!codec) throw new Error('Máy này không mã hóa được video cỡ ' + W + '×' + H + '.');
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const src = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 });
    output.addVideoTrack(src);
    await output.start();
    const total = clips.reduce((s, c) => s + c.end - c.start, 0);
    let t0 = 0;
    for (const c of clips) {
      const k = Math.max(W / c.w, H / c.h), dw = c.w * k, dh = c.h * k;
      for await (const s of new VideoSampleSink(c.track).samples()) {
        const at = Math.max(0, s.timestamp - c.start);
        s.draw(g, (W - dw) / 2, (H - dh) / 2, dw, dh);
        await src.add(t0 + at, s.duration || 1 / 24);
        s.close();
        onProgress?.((t0 + at) / total);
      }
      t0 += c.end - c.start;
    }
    await output.finalize();
    return { blob: new Blob([output.target.buffer], { type: 'video/mp4' }), w: W, h: H };
  } finally { inputs.forEach((i) => i.dispose?.()); }
}

// Tạo đoạn video từ ảnh tĩnh bằng cách di chuyển khung hình. Không dùng AI nên luôn miễn phí và không làm sai hình khối.
export async function panClip(url, endUrl, move, seconds, resolution, onProgress) {
  if (!('VideoEncoder' in window)) throw new Error('Trình duyệt này không tạo được video. Hãy dùng Chrome hoặc Edge bản mới.');
  const load = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('Không tải được ảnh gốc.'); return createImageBitmap(await r.blob()); };
  const a = await load(url), b = endUrl ? await load(endUrl) : null;
  const short = resolution === '720p' ? 720 : 1080, r = Math.min(16 / 9, Math.max(9 / 16, a.width / a.height));
  const W = Math.round((r >= 1 ? short * r : short) / 2) * 2, H = Math.round((r >= 1 ? short : short / r) / 2) * 2;
  // [phóng đầu, phóng cuối, x đầu, x cuối, y đầu, y cuối]; x, y từ -1 đến 1 trong phần dư của ảnh
  const M = { in: [1, 1.2, 0, 0, 0, 0], out: [1.2, 1, 0, 0, 0, 0], left: [1.16, 1.16, 1, -1, 0, 0], right: [1.16, 1.16, -1, 1, 0, 0], orbit: [1.12, 1.24, -1, 1, 0, 0], up: [1.2, 1.2, 0, 0, 1, -1], drone: [1.3, 1.08, 0, 0, -1, 0.4], light: [1.02, 1.05, 0, 0, 0, 0], still: [1, 1, 0, 0, 0, 0] }[move] || [1, 1.2, 0, 0, 0, 0];
  const canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d', { alpha: false }), fps = 24, n = Math.round(seconds * fps), bitrate = Math.round(W * H * fps * 0.2);
  g.imageSmoothingQuality = 'high';
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: W, height: H, bitrate });
  if (!codec) throw new Error('Máy này không mã hóa được video.');
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() }), src = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 });
  out.addVideoTrack(src, { frameRate: fps }); await out.start();
  const put = (im, z, x, y) => { const k = Math.max(W / im.width, H / im.height) * z, w = im.width * k, h = im.height * k; g.drawImage(im, (W - w) / 2 - x * (w - W) / 2, (H - h) / 2 - y * (h - H) / 2, w, h); };
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0, e = 0.5 - Math.cos(Math.PI * t) / 2, mix = (p, q) => p + (q - p) * e;
    const v = [mix(M[0], M[1]), mix(M[2], M[3]), mix(M[4], M[5])];
    put(a, ...v);
    if (b) { g.globalAlpha = Math.min(1, Math.max(0, (t - 0.35) / 0.4)); put(b, ...v); g.globalAlpha = 1; }
    if (move === 'light') { g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(70,80,150,${0.55 * e})`; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
    await src.add(i / fps, 1 / fps); onProgress?.(t);
  }
  await out.finalize(); a.close(); b?.close();
  return { blob: new Blob([out.target.buffer], { type: 'video/mp4' }), w: W, h: H };
}

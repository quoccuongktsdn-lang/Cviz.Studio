// Hình mẫu tự vẽ để chạy thử tính năng, không cần ảnh thật.
export async function samples() {
  const make = async (w, h, fn) => { const c = new OffscreenCanvas(w, h), g = c.getContext('2d'); fn(g, w, h); return c.convertToBlob({ type: 'image/png' }); };
  const poly = (g, p, fill, line) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.stroke(); } };
  const house = (g, sketch) => {
    const L = sketch ? '#333' : '#555', f = (c) => (sketch ? null : c);
    g.fillStyle = sketch ? '#fbfaf6' : '#7e8890'; g.fillRect(0, 0, 1200, 800); g.lineWidth = sketch ? 3 : 1.5;
    if (!sketch) { g.fillStyle = '#6b6b6b'; g.fillRect(0, 560, 1200, 240); }
    poly(g, [[250, 420], [760, 400], [760, 600], [250, 590]], f('#cfcfcf'), L); poly(g, [[760, 400], [980, 430], [980, 585], [760, 600]], f('#a5a5a5'), L);
    poly(g, [[330, 235], [800, 200], [800, 392], [330, 412]], f('#dcdcdc'), L); poly(g, [[800, 200], [1010, 250], [1010, 422], [800, 392]], f('#b0b0b0'), L);
    poly(g, [[300, 230], [805, 188], [1035, 244], [1035, 256], [805, 202], [300, 244]], f('#777'), L);
    for (let i = 0; i < 9; i++) poly(g, [[380 + i * 22, 262 - i * 1.6], [388 + i * 22, 261 - i * 1.6], [388 + i * 22, 395 - i], [380 + i * 22, 396 - i]], f('#8d6e55'), L);
    poly(g, [[610, 250], [770, 238], [770, 380], [610, 388]], f('#8fb4c8'), L); poly(g, [[300, 450], [560, 442], [560, 592], [300, 588]], f('#8fb4c8'), L); poly(g, [[610, 445], [690, 442], [690, 597], [610, 595]], f('#8d6e55'), L);
    if (sketch) { g.lineWidth = 2; for (const [x, y] of [[140, 430], [1100, 420]]) { g.beginPath(); g.moveTo(x, 610); g.lineTo(x, y + 60); g.stroke(); for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(x + Math.cos(k * 0.7) * 48, y + Math.sin(k * 0.7) * 48, 30, 0, 7); g.stroke(); } } g.beginPath(); g.moveTo(40, 606); g.lineTo(1160, 606); g.stroke(); }
  };
  const room = (g) => {
    poly(g, [[0, 0], [1200, 0], [880, 190], [320, 190]], '#efefec'); poly(g, [[0, 800], [1200, 800], [880, 560], [320, 560]], '#b9b1a6');
    poly(g, [[0, 0], [320, 190], [320, 560], [0, 800]], '#dcdad5'); poly(g, [[1200, 0], [880, 190], [880, 560], [1200, 800]], '#cfccc6'); poly(g, [[320, 190], [880, 190], [880, 560], [320, 560]], '#e6e4df');
    poly(g, [[430, 250], [770, 250], [770, 560], [430, 560]], '#bcd8e6', '#666'); g.lineWidth = 5; g.beginPath(); g.moveTo(600, 250); g.lineTo(600, 560); g.stroke();
    poly(g, [[1010, 240], [1110, 200], [1110, 735], [1010, 658]], '#a78b70', '#666');
  };
  const plan = (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, 1200, 900); g.strokeStyle = '#111'; g.lineWidth = 14; g.lineCap = 'square';
    const l = (...p) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) (i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1])); g.stroke(); };
    l(120, 120, 1080, 120, 1080, 780, 700, 780); l(600, 780, 120, 780, 120, 120); l(640, 120, 640, 330); l(640, 430, 640, 480, 760, 480); l(860, 480, 1080, 480); l(120, 480, 330, 480); l(430, 480, 460, 480, 460, 120);
    g.lineWidth = 2; const arc = (x, y, r, a, b) => { g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a, b); g.closePath(); g.stroke(); };
    arc(600, 780, 100, -Math.PI / 2, 0); arc(640, 330, 100, 0, Math.PI / 2); arc(760, 480, 100, 0, Math.PI / 2); arc(330, 480, 100, -Math.PI / 2, 0);
    const box = (x, y, w, h) => g.strokeRect(x, y, w, h); box(780, 150, 200, 180); box(800, 160, 70, 40); box(890, 160, 70, 40); box(150, 160, 190, 180); box(165, 170, 160, 40); box(160, 560, 90, 180); box(290, 610, 110, 80); box(850, 560, 170, 100); [870, 930, 985].forEach((x) => { box(x, 520, 30, 30); box(x, 672, 30, 30); }); box(490, 140, 120, 60); box(500, 230, 60, 80);
    g.fillStyle = '#111'; g.font = '24px sans-serif'; [['Phòng ngủ 1', 740, 420], ['Phòng ngủ 2', 190, 420], ['WC', 530, 400], ['Phòng khách', 430, 720], ['Bếp, ăn', 760, 740]].forEach(([t, x, y]) => g.fillText(t, x, y));
  };
  const brick = (g, w, h) => {
    g.fillStyle = '#b9b3a8'; g.fillRect(0, 0, w, h); let n = 7; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
    for (let y = 0, r = 0; y < h; y += 75, r++) for (let x = -(r % 2) * 100; x < w; x += 200) { const k = rnd() * 40 - 20; g.fillStyle = `rgb(${158 + k},${84 + k * 0.7},${62 + k * 0.6})`; g.fillRect(x + 5, y + 5, 190, 65); }
  };
  // Panorama 2:1 đơn giản: trần, bốn mảng tường, sàn.
  const pano = (g, w, h) => {
    g.fillStyle = '#efefec'; g.fillRect(0, 0, w, h * 0.33); g.fillStyle = '#b9a58c'; g.fillRect(0, h * 0.66, w, h * 0.34);
    ['#dcdad5', '#cfccc6', '#e6e4df', '#d5d2cb'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * w / 4, h * 0.33, w / 4 + 1, h * 0.33); });
    g.fillStyle = '#bcd8e6'; g.fillRect(w * 0.42, h * 0.38, w * 0.16, h * 0.24); g.fillStyle = '#a78b70'; g.fillRect(w * 0.8, h * 0.4, w * 0.06, h * 0.26); g.fillStyle = '#8a8f98'; g.fillRect(w * 0.1, h * 0.58, w * 0.2, h * 0.14);
  };
  const master = (g, w, h) => {
    g.fillStyle = '#d8e6c8'; g.fillRect(0, 0, w, h); g.fillStyle = '#9cc7e0'; g.beginPath(); g.ellipse(600, 450, 150, 90, 0, 0, 7); g.fill();
    g.fillStyle = '#c4c4c4'; g.fillRect(0, 230, w, 50); g.fillRect(0, 630, w, 50); g.fillRect(230, 0, 50, h); g.fillRect(920, 0, 50, h);
    g.lineWidth = 3; g.strokeStyle = '#444'; for (const y of [60, 720]) for (let x = 310; x < 880; x += 95) { g.fillStyle = '#f2d9a0'; g.fillRect(x, y, 75, 120); g.strokeRect(x, y, 75, 120); }
  };
  const chair = (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.lineWidth = 3; poly(g, [[240, 120], [520, 100], [530, 400], [250, 420]], '#2f6f62', '#1d463e'); poly(g, [[250, 420], [530, 400], [620, 500], [330, 530]], '#3a8474', '#1d463e');
    for (const [x, y] of [[262, 430], [340, 530], [605, 505]]) poly(g, [[x, y], [x + 18, y], [x + 12, y + 170], [x + 4, y + 170]], '#8d6e55', '#5d4636');
  };
  return { pano: await make(1600, 800, pano), master: await make(1200, 900, master), chair: await make(800, 800, chair), texture: await make(900, 900, brick), sketch: await make(1200, 800, (g) => house(g, true)), screenshot: await make(1200, 800, (g) => house(g, false)), space: await make(1200, 800, room), floorplan: await make(1200, 900, plan) };
}

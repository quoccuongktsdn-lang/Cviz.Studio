// Lựa chọn trên giao diện và cách ghép chúng thành prompt tiếng Anh. Mỗi lựa chọn: [mã, nhãn, nội dung prompt].
const LIGHT = ['light', 'Ánh sáng', [
  ['day', 'Ban ngày, nắng dịu', 'clear late-morning daylight, soft-edged sun shadows, balanced sky light'],
  ['golden', 'Nắng chiều vàng', 'low golden-hour sun raking across the facades, long warm shadows, gentle atmospheric haze'],
  ['dusk', 'Chạng vạng, bật đèn', 'blue-hour dusk, deep blue sky, warm 2700K interior and landscape lights glowing'],
  ['overcast', 'Trời âm u', 'soft overcast light, very diffuse shadows, true material colours'],
  ['rain', 'Sau mưa', 'just after rain, wet reflective ground, moody diffuse sky'],
  ['night', 'Ban đêm', 'night scene lit by architectural and interior lighting, realistic exposure, no blown highlights'],
]];
const INLIGHT = ['light', 'Ánh sáng', [
  ['day', 'Nắng tự nhiên qua cửa', 'natural daylight entering through the existing openings, soft bounce light, realistic exposure'],
  ['golden', 'Nắng chiều vàng', 'warm low afternoon sun through the existing openings casting long soft shadows on the floor'],
  ['overcast', 'Sáng dịu, đều', 'soft overcast window light, even and calm, true material colours'],
  ['evening', 'Buổi tối, bật đèn', 'evening ambience, layered warm 2700K cove, pendant and table lighting, dusk outside the windows'],
]];
const ARCH = ['style', 'Phong cách', [
  ['keep', 'Theo đúng ảnh gốc', ''],
  ['tropical', 'Nhiệt đới hiện đại', 'contemporary tropical architecture, timber screens, lush planting, deep eaves'],
  ['minimal', 'Tối giản', 'restrained minimalist architecture, clean planes, light plaster, fine shadow gaps'],
  ['indochine', 'Đông Dương', 'refined Indochine character, encaustic cement tile, dark timber, louvred shutters, pale yellow lime plaster'],
  ['neoclassic', 'Tân cổ điển', 'neoclassical detailing with proportioned mouldings, stone cladding, wrought iron'],
  ['industrial', 'Công nghiệp', 'industrial character, exposed concrete, steel framing, brick'],
]];
const INTERIOR = ['style', 'Phong cách', [
  ['modern', 'Hiện đại', 'contemporary interior, clean lines, oak, linen, muted neutral palette'],
  ['japandi', 'Japandi', 'Japandi interior, pale timber, low furniture, linen, paper light, quiet composition'],
  ['indochine', 'Đông Dương', 'Indochine interior, rattan, dark timber, patterned cement tile, brass, tropical plants'],
  ['luxury', 'Sang trọng', 'high-end luxury interior, book-matched marble, bronze details, tailored upholstery'],
  ['wabi', 'Wabi-sabi', 'wabi-sabi interior, textured lime plaster, raw timber, handmade ceramics, earthy tones'],
  ['neoclassic', 'Tân cổ điển', 'neoclassical interior, wall panelling, elegant upholstery, crystal and brass lighting'],
]];

export const MODE_INFO = {
  sketch: {
    title: 'Sketch', drop: 'Thả bản phác thảo vào đây', refs: true,
    hint: 'Ảnh chụp bản vẽ tay hoặc sketch số. Nét càng rõ, hình khối càng đúng.',
    selects: [
      ['fidelity', 'Bám theo nét vẽ', [
        ['strict', 'Giữ sát nét vẽ', 'Follow the sketch strictly: keep every volume, opening, roofline, proportion and the exact viewpoint. Interpret loose lines as straight construction edges.'],
        ['loose', 'Cho AI hoàn thiện ý tưởng', 'Keep the main massing, composition and viewpoint of the sketch, and resolve unclear or unfinished parts with plausible architectural detailing.'],
      ]], ARCH, LIGHT],
  },
  screenshot: {
    title: 'Screenshot 3D', drop: 'Thả ảnh chụp màn hình 3ds Max hoặc SketchUp vào đây', refs: true,
    hint: 'Chụp viewport rồi bấm Ctrl+V tại đây cũng được. Nên tắt lưới, trục và khung chọn trước khi chụp.',
    selects: [
      ['geo', 'Hình khối', [
        ['lock', 'Giữ nguyên hoàn toàn', 'GEOMETRY LOCK: keep identical camera position, focal length, perspective, silhouettes, openings, mullions, furniture positions and proportions. Do not add, remove, move or restyle any modelled object. The render must overlay the source image exactly.'],
        ['detail', 'Giữ khối, thêm cây và bối cảnh', 'Keep the camera and all modelled architecture identical to the source. You may add believable context only: vegetation, ground detail, sky, distant surroundings and a few discreet people for scale.'],
      ]],
      ['space', 'Loại cảnh', [['ext', 'Ngoại thất', 'exterior architectural view'], ['int', 'Nội thất', 'interior view'], ['aerial', 'Phối cảnh chim bay', 'aerial bird\'s-eye view of the project in its context']]],
      ARCH, LIGHT],
  },
  space: {
    title: 'Không gian trống', drop: 'Thả ảnh không gian chưa có nội thất vào đây', refs: true,
    hint: 'Ảnh chụp thực tế hoặc ảnh từ model. AI giữ nguyên tường, cửa và góc máy.',
    selects: [
      ['furnish', 'Kết quả mong muốn', [
        ['furnish', 'Bố trí nội thất vào phòng', 'Furnish the empty space completely with correctly scaled furniture, rugs, lighting, curtains and restrained decor. Leave realistic circulation and never block doors or windows.'],
        ['empty', 'Giữ trống, chỉ hoàn thiện bề mặt', 'Keep the space completely EMPTY: no furniture, no decor, no people. Only finish walls, floor, ceiling, openings and light realistically.'],
      ]],
      ['room', 'Loại phòng', [['living', 'Phòng khách', 'living room'], ['bed', 'Phòng ngủ', 'bedroom'], ['kitchen', 'Bếp và phòng ăn', 'kitchen and dining room'], ['bath', 'Phòng tắm', 'bathroom'], ['office', 'Văn phòng', 'office'], ['cafe', 'Quán cà phê, nhà hàng', 'cafe or restaurant'], ['shop', 'Showroom, cửa hàng', 'retail showroom'], ['lobby', 'Sảnh', 'lobby'], ['out', 'Sân, ban công', 'outdoor terrace']]],
      INTERIOR, INLIGHT],
  },
  floorplan: {
    title: 'Mặt bằng 3D', drop: 'Thả mặt bằng 2D vào đây', refs: true,
    hint: 'Xuất từ AutoCAD thành ảnh nền trắng, bỏ bớt kích thước và hatch để AI đọc tường chính xác hơn.',
    selects: [
      ['view', 'Góc nhìn', [
        ['top', 'Nhìn thẳng từ trên', 'exact orthographic top-down view, no perspective distortion, same orientation as the plan'],
        ['iso', 'Phối cảnh nghiêng 45°', 'high isometric-style three-quarter view from about 45 degrees with the whole plan visible, same orientation as the plan'],
      ]],
      INTERIOR,
      ['labels', 'Chữ trên bản vẽ', [['none', 'Bỏ hết chữ và kích thước', 'Remove all text, dimensions, grid bubbles, hatches and title blocks.'], ['keep', 'Giữ tên phòng', 'Keep only the room names, copied exactly as written on the plan, small and legible. Remove dimensions, grids and title blocks.']]],
      ['bg', 'Nền', [['white', 'Trắng', 'pure white seamless background with a soft contact shadow'], ['grey', 'Xám nhạt', 'light neutral grey seamless background with a soft contact shadow'], ['site', 'Có sân vườn', 'simple landscaped ground with lawn, paving and trees around the footprint']]]],
  },
};

const HEAD = {
  sketch: 'Turn the sketch in image 1 into a photorealistic architectural visualization.',
  screenshot: 'Turn the raw 3D viewport screenshot in image 1 into a finished photorealistic architectural render.',
  space: 'Edit the photo of the space in image 1 into a finished photorealistic interior visualization.',
  floorplan: 'Convert the 2D floor plan in image 1 into a photorealistic 3D floor plan with the roof removed.',
};
const TAIL = {
  sketch: 'Remove all paper texture, pencil lines and annotations.',
  screenshot: 'Remove every viewport artefact: grid, axes, gizmos, edge lines, selection brackets, labels and interface elements. Replace flat viewport colours with real materials that match their evident intent.',
  space: 'Keep walls, ceiling, columns, windows, doors, the view outside, the camera position and lens exactly as in image 1.',
  floorplan: 'Read the plan exactly: every wall, door swing, window, stair and fixed fixture stays in its true position, size and count. Extrude walls to a uniform cut height of about 1.2 m with clean light cut faces. Furnish each room according to its function and the furniture symbols shown, at correct scale. Do not invent, merge or remove rooms.',
};

export function buildPrompt(mode, o, nRefs) {
  const pick = ([k, , list]) => (list.find((x) => x[0] === o[k]) || list[0])[2];
  const sel = Object.fromEntries(MODE_INFO[mode].selects.map((s) => [s[0], pick(s)]));
  const L = [HEAD[mode]];
  const empty = mode === 'space' && o.furnish === 'empty';
  if (sel.fidelity) L.push(sel.fidelity);
  if (sel.geo) L.push(sel.geo);
  if (sel.space) L.push(`Scene: ${sel.space}.`);
  if (sel.room) L.push(`Room type: ${sel.room}.`);
  if (sel.furnish) L.push(sel.furnish);
  if (sel.view) L.push(`View: ${sel.view}.`);
  L.push(TAIL[mode]);
  if (sel.style) L.push(empty ? `Finishes in the spirit of: ${sel.style}, applied to surfaces only.` : `Design language: ${sel.style}.`);
  if (sel.light) L.push(`Lighting: ${sel.light}.`);
  if (sel.labels) L.push(sel.labels);
  if (sel.bg) L.push(`Background: ${sel.bg}.`);
  if (nRefs) L.push(`${nRefs > 1 ? `Images 2 to ${nRefs + 1} are` : 'Image 2 is'} for STYLE ONLY: borrow materials, colour grading and mood, never the building, layout or camera.`);
  if (o.materials?.trim()) L.push(`Specified materials (may be in Vietnamese, follow precisely): ${o.materials.trim()}.`);
  if (o.notes?.trim()) L.push(`Additional direction (may be in Vietnamese): ${o.notes.trim()}.`);
  L.push(mode === 'floorplan'
    ? 'Physically accurate global illumination, realistic timber, stone and fabric textures, crisp clean edges, professional real-estate marketing quality.'
    : 'Physically based materials with real texture scale, accurate global illumination, straight verticals, natural photographic exposure and colour, professional architectural photography.');
  return L.join('\n');
}

export const CAMERAS = [
  ['auto', 'Để AI chọn', ''],
  ['in', 'Tiến chậm vào', 'slow, steady dolly forward along the main axis'],
  ['out', 'Lùi ra', 'slow dolly backward, gradually revealing the whole space'],
  ['left', 'Trượt ngang sang trái', 'slow lateral tracking move to the left with clear parallax'],
  ['right', 'Trượt ngang sang phải', 'slow lateral tracking move to the right with clear parallax'],
  ['orbit', 'Bay vòng quanh', 'slow smooth orbit around the building at constant distance and height'],
  ['up', 'Nâng máy lên', 'slow crane move upward revealing the upper floors and surroundings'],
  ['drone', 'Bay từ trên cao tới', 'smooth drone approach descending gently towards the building'],
  ['light', 'Máy đứng yên, ánh sáng đổi', 'locked-off static camera while daylight transitions gradually into dusk and interior lights turn on'],
];
export function buildMotion(camera, duration, hasEnd, notes) {
  const c = CAMERAS.find((x) => x[0] === camera) || CAMERAS[0];
  return [
    `One continuous ${duration}-second architectural shot. Camera: ${c[2] || 'slow, steady dolly forward along the main axis'}, constant speed, gimbal-smooth, eye level kept stable.`,
    hasEnd ? 'The move ends exactly on the provided last frame.' : '',
    'Subtle natural motion only: leaves and curtains moving lightly, soft drift of light.',
    'Architecture, furniture and materials stay perfectly rigid and unchanged, with straight lines and no warping or flicker. No cuts, no new objects, no text.',
    notes?.trim() ? `Additional direction (may be in Vietnamese): ${notes.trim()}.` : '',
  ].filter(Boolean).join('\n');
}

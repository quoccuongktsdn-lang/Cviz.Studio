import { EXTRA, LIGHTS, EFFECTS } from './tools.js';
export { EFFECTS };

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
      ['space', 'Loại cảnh', [['ext', 'Ngoại thất', 'exterior architectural view'], ['int', 'Nội thất', 'interior view'], ['aerial', 'Phối cảnh chim bay', 'aerial bird\'s-eye view of the project in its context'], ['land', 'Cảnh quan', 'landscape design view with realistic planting, paving and water'], ['plan', 'Quy hoạch tổng thể', 'masterplan aerial view, every plot, road and block footprint kept in place, realistic surroundings'], ['pano', 'Ảnh 360 (panorama 2:1)', 'full 360-degree equirectangular panorama. Keep the 2:1 equirectangular projection and its curved distortion exactly, left and right edges must join seamlessly']]],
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
      ['mood', 'Ảnh tham khảo là', [['style', 'Phong cách để lấy cảm hứng', ''], ['items', 'Moodboard, đặt đúng món đồ trong ảnh', 'Use the actual furniture pieces, fabrics and lamps shown in the moodboard images, keep their shape, colour and material, scaled correctly to the room.']]],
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
  light: {
    title: 'Đổi ánh sáng', drop: 'Thả ảnh render cần đổi ánh sáng vào đây', refs: true,
    hint: 'Đổi thời điểm, thời tiết, mùa mà giữ nguyên công trình. Đánh dấu nhiều kiểu để so sánh, hoặc thêm một ảnh mẫu để bám theo.',
    refNote: 'AI lấy ánh sáng, bầu trời và tông màu từ các ảnh này.',
    multi: { ...LIGHTS, need: false },
    selects: [['lamps', 'Đèn trong công trình', [['auto', 'Tự chọn theo thời điểm', ''], ['on', 'Bật đèn', 'All interior and landscape lights are switched on with a warm glow.'], ['off', 'Tắt đèn', 'All artificial lights are off.']]]],
    fields: [['notes', 'Yêu cầu thêm', 'Ví dụ: mây mỏng, nắng xiên từ bên trái']],
  },
  material: {
    title: 'Ốp vật liệu', drop: 'Thả ảnh công trình hoặc căn phòng vào đây', refs: true, noAI: true, region: true, must: 'materials',
    hint: 'Thêm ảnh mẫu gạch, đá, gỗ, rồi ghi rõ bề mặt cần ốp. Có thể kéo chuột trên ảnh để khoanh riêng một vùng.',
    refTitle: 'Ảnh mẫu vật liệu', refNote: 'Mỗi ảnh là một mẫu vật liệu. AI giữ đúng vân, màu và kiểu gạch.',
    selects: [['lay', 'Kiểu ốp lát', [['keep', 'Theo ảnh mẫu', ''], ['straight', 'Lát thẳng hàng', 'Lay the units in a straight stacked grid.'], ['half', 'So le 1/2', 'Lay the units in a half-offset running bond.'], ['herring', 'Xương cá', 'Lay the units in a herringbone pattern.'], ['chev', 'Chevron', 'Lay the units in a chevron pattern.'], ['hex', 'Lục giác', 'Use hexagonal units.'], ['vertical', 'Ốp dọc', 'Lay the units vertically.']]],
      ['joint', 'Ron', [['thin', 'Mảnh, cùng màu', 'Thin tone-on-tone joints.'], ['visible', 'Rõ ron', 'Clearly visible contrasting joints.'], ['none', 'Không ron', 'No visible joints, continuous slab look.']]],
      ['gloss', 'Độ bóng', [['keep', 'Theo ảnh mẫu', ''], ['matte', 'Mờ', 'Matte finish.'], ['satin', 'Bán bóng', 'Satin finish.'], ['gloss', 'Bóng', 'High-gloss finish with clear reflections.']]]],
    fields: [['materials', 'Bề mặt cần ốp', 'Ví dụ: toàn bộ tường tầng 1 bên trái, gạch khổ 60×120 cm'], ['notes', 'Yêu cầu thêm', 'Ví dụ: mặt mờ, hơi nhám']],
  },
  people: {
    title: 'Người trong cảnh', drop: 'Thả ảnh render vào đây', refs: false, noAI: true, region: true,
    hint: 'Thêm người thật, hoặc làm cho người 3D có sẵn trông thật hơn. Khoanh vùng quanh người để mặt và tay rõ hơn.',
    selects: [['act', 'Việc cần làm', [['add', 'Thêm người vào cảnh', 'Add photorealistic people who belong naturally in the scene, at correct scale and perspective, feet grounded with contact shadows, lit by the existing light.'], ['fix', 'Làm thật người 3D có sẵn', 'Replace only the existing low-quality 3D people with photorealistic people in the same position, pose, size and clothing colours. Do not add or remove anyone.']]],
      ['who', 'Kiểu người', [['family', 'Gia đình', 'a relaxed family in casual clothes'], ['office', 'Nhân viên văn phòng', 'office workers in smart casual clothes'], ['guests', 'Khách quán, khách sạn', 'well-dressed guests'], ['street', 'Người đi bộ', 'ordinary pedestrians, some with bicycles or motorbikes']]],
      ['from', 'Người vùng nào', [['vn', 'Việt Nam', 'Vietnamese'], ['asia', 'Châu Á', 'East and Southeast Asian'], ['eu', 'Châu Âu', 'European'], ['mix', 'Đa dạng', 'of diverse origins']]],
      ['wear', 'Trang phục', [['summer', 'Mùa hè', 'light summer clothes'], ['autumn', 'Mùa thu', 'light autumn layers'], ['winter', 'Mùa đông', 'winter coats']]],
      ['many', 'Số lượng', [['few', '1 đến 3 người', 'one to three people'], ['some', '4 đến 8 người', 'four to eight people'], ['crowd', 'Đông vui', 'a lively but uncrowded number of people']]],
      ['blur', 'Chuyển động', [['no', 'Rõ nét', ''], ['yes', 'Nhòe nhẹ kiểu phơi sáng', 'Slight natural motion blur on walking people.']]]],
    fields: [['notes', 'Yêu cầu thêm', 'Ví dụ: một phụ nữ đọc sách ở ghế sofa']],
  },
  kitchen: {
    title: 'Thiết kế bếp', drop: 'Thả ảnh khu bếp trống, bếp hiện trạng hoặc mặt bằng bếp vào đây', refs: true,
    hint: 'AI bố trí tủ, bàn đảo và thiết bị theo phòng thật của bạn.',
    selects: [['layout', 'Kiểu bố trí', [['auto', 'Để AI chọn theo phòng', 'the layout that suits this room best'], ['line', 'Chữ I', 'single-wall I-shaped layout'], ['l', 'Chữ L', 'L-shaped layout'], ['u', 'Chữ U', 'U-shaped layout'], ['par', 'Song song', 'galley layout with two parallel runs'], ['island', 'Có bàn đảo', 'wall run with a central island and bar stools']]],
      ['front', 'Mặt cánh tủ', [['matte', 'Sơn mờ', 'matte lacquer fronts'], ['wood', 'Vân gỗ', 'natural timber veneer fronts'], ['glass', 'Kính, acrylic bóng', 'glossy glass or acrylic fronts'], ['classic', 'Cánh pano cổ điển', 'shaker or panelled classic fronts']]],
      INTERIOR, INLIGHT],
  },
  texture: {
    title: 'Vật liệu PBR', drop: 'Thả ảnh chụp bề mặt vật liệu vào đây', refs: false, noAI: true, aspect: '1:1',
    hint: 'Ảnh gạch, đá, gỗ, vải chụp nghiêng cũng được. AI trải phẳng, app tạo thêm bộ map cho 3ds Max và SketchUp.',
    selects: [['mat', 'Loại vật liệu', [['stone', 'Đá, gạch bóng', ''], ['brick', 'Gạch thô, bê tông, vữa', ''], ['wood', 'Gỗ', ''], ['fabric', 'Vải', ''], ['leather', 'Da', ''], ['metal', 'Kim loại', '']]], ['kind', 'Cách xử lý', [['flat', 'Trải phẳng đúng mẫu', 'Reproduce exactly the same pattern, colour and scale of the material as in image 1.'], ['clean', 'Làm sạch, bớt vết bẩn', 'Keep the pattern and colour but remove stains, damage and dirt for a clean new surface.']]],
      ['span', 'Tỉ lệ', [['as', 'Như ảnh gốc', ''], ['wide', 'Rộng hơn, nhiều viên hơn', 'Show a larger area with more repeats of the pattern.'], ['close', 'Cận hơn', 'Show a closer view with more surface detail.']]]],
    fields: [['notes', 'Yêu cầu thêm', 'Ví dụ: gạch 10×20 cm, ron xám']],
  },
  upscale: {
    title: 'Nâng độ nét', drop: 'Thả ảnh cần phóng to hoặc làm nét vào đây', refs: false, noAI: true, models: ['seedvr', 'flow', 'gnano', 'nano', 'klein4', 'klein9'], resolution: '2K',
    hint: 'SeedVR2 phóng to mà không đổi nội dung. Các model còn lại vẽ lại ảnh nên có thể lệch chi tiết nhỏ.',
    selects: [['amount', 'Mức can thiệp (không áp dụng cho SeedVR2)', [['low', 'Chỉ làm nét', 'Only increase sharpness and resolution. Do not change any object, edge, colour or light.'], ['mid', 'Thêm chi tiết vật liệu', 'Increase resolution and add believable fine texture to existing materials and plants, without changing any object, layout, colour or light.']]]],
    fields: [['notes', 'Yêu cầu thêm', 'Ví dụ: làm rõ vân gỗ và lá cây']],
  },
};
Object.assign(MODE_INFO, EXTRA);
export const GROUPS = [
  ['Render', ['sketch', 'screenshot', 'concept', 'space', 'fnb', 'pano']],
  ['Mặt bằng', ['floorplan', 'roomplan', 'master', 'drawing']],
  ['Chỉnh sửa', ['edit', 'object', 'material', 'light', 'people', 'restyle', 'improve', 'redesign', 'site', 'upscale']],
  ['Bộ ảnh', ['angles', 'story', 'sync']],
  ['Thiết kế', ['kitchen', 'sample', 'texture', 'sheet', 'model3d']],
];
// Các mục của danh sách đánh dấu, gộp mọi nhóm.
export const multiItems = (info) => (info.multi ? info.multi.groups.flatMap((g) => g[1]) : []);

const HEAD = {
  light: 'Relight the architectural image in image 1. Change ONLY the time of day, sky, light and colour mood.',
  material: 'Apply new surface materials to the architectural image in image 1.',
  people: 'Edit the architectural render in image 1 so that the people in it look like a real photograph.',
  kitchen: 'Design a complete, buildable kitchen inside the space shown in image 1, as a photorealistic interior visualization.',
  texture: 'Create a flat, seamless, tileable material texture from the surface shown in image 1.',
  upscale: 'Restore and enhance image 1 at higher resolution.',
  sketch: 'Turn the sketch in image 1 into a photorealistic architectural visualization.',
  screenshot: 'Turn the raw 3D viewport screenshot in image 1 into a finished photorealistic architectural render.',
  space: 'Edit the photo of the space in image 1 into a finished photorealistic interior visualization.',
  floorplan: 'Convert the 2D floor plan in image 1 into a photorealistic 3D floor plan with the roof removed.',
};
const TAIL = {
  light: 'Every building, object, plant, material, person, the camera and the framing stay exactly as in image 1. Shadows, reflections and glass must agree with the new light.',
  material: 'Change only the surfaces named below. Follow perspective, wrap corners correctly, keep real-world unit size, keep existing light, shadows and reflections on the new material. Everything else in image 1 stays pixel-identical.',
  people: 'Architecture, furniture, plants, light, colours and camera stay exactly as in image 1. Natural faces and hands, no one looking at the camera.',
  kitchen: 'Keep walls, windows, doors, columns, ceiling height, camera position and lens from image 1. Place sink, hob and fridge in a sensible working triangle, include hood, sockets, worktop and splashback, correct 60 cm module depth and 85 to 90 cm worktop height, clear walkways of at least 90 cm. Never block doors or windows.',
  texture: 'Exact orthographic top-down view filling the whole square frame. Perfectly even flat lighting: no shadows, highlights, vignette, perspective or objects. The left edge must continue into the right edge and the top into the bottom without a visible seam.',
  upscale: 'Same composition, framing, geometry and colours. Clean straight edges, no noise, no halos, no new objects.',
  sketch: 'Remove all paper texture, pencil lines and annotations.',
  screenshot: 'Remove every viewport artefact: grid, axes, gizmos, edge lines, selection brackets, labels and interface elements. Replace flat viewport colours with real materials that match their evident intent.',
  space: 'Keep walls, ceiling, columns, windows, doors, the view outside, the camera position and lens exactly as in image 1.',
  floorplan: 'Read the plan exactly: every wall, door swing, window, stair and fixed fixture stays in its true position, size and count. Extrude walls to a uniform cut height of about 1.2 m with clean light cut faces. Furnish each room according to its function and the furniture symbols shown, at correct scale. Do not invent, merge or remove rooms.',
};

const some = (from, n) => (n > 1 ? `Images ${from} to ${from + n - 1} are` : `Image ${from} is`);
// slots: mã các ảnh có tên đang có mặt, theo đúng thứ tự gửi đi.
function buildExtra(info, o, nRefs, slots) {
  const L = [info.head];
  (info.slots || []).filter((s) => slots.includes(s[0])).forEach((s, i) => L.push(`Image ${i + 2} is ${s[2]}.`));
  for (const [k, , list] of info.selects) L.push((list.find((x) => x[0] === o[k]) || list[0])[2]);
  if (o.change?.trim()) L.push(`Requested change (may be in Vietnamese, follow precisely): ${o.change.trim()}.`);
  if (o.size?.trim()) L.push(`Unit size: ${o.size.trim()}.`);
  if (o.sign?.trim()) L.push(`Exact lettering, spelled character by character: "${o.sign.trim()}".`);
  L.push(info.tail);
  if (nRefs) L.push(`${some(2 + slots.length, nRefs)} ${info.refLine || 'for STYLE ONLY: borrow materials, colour and mood, never the layout or camera'}.`);
  if (o.notes?.trim()) L.push(`Additional direction (may be in Vietnamese): ${o.notes.trim()}.`);
  if (info.photo) L.push('Physically based materials at true scale, accurate global illumination, straight verticals, natural photographic exposure, professional architectural photography.');
  return L.filter(Boolean).join('\n');
}
export function buildPrompt(mode, o, nRefs, slots = []) {
  if (MODE_INFO[mode].head) return buildExtra(MODE_INFO[mode], o, nRefs, slots);
  const pick = ([k, , list]) => (list.find((x) => x[0] === o[k]) || list[0])[2];
  const sel = Object.fromEntries(MODE_INFO[mode].selects.map((s) => [s[0], pick(s)]));
  const L = [HEAD[mode]];
  const empty = mode === 'space' && o.furnish === 'empty';
  if (sel.fidelity) L.push(sel.fidelity);
  if (sel.geo) L.push(sel.geo);
  if (sel.space) L.push(`Scene: ${sel.space}.`);
  if (sel.act) L.push(sel.act, o.act === 'fix' ? '' : `People: ${sel.many}, ${sel.who}, ${sel.from}, in ${sel.wear}.`, sel.blur);
  if (sel.layout) L.push(`Layout: ${sel.layout}. Cabinets: ${sel.front}.`);
  for (const k of ['kind', 'span', 'amount', 'lay', 'joint', 'gloss', 'lamps']) if (sel[k]) L.push(sel[k]);
  if (sel.room) L.push(`Room type: ${sel.room}.`);
  if (sel.furnish) L.push(sel.furnish);
  if (sel.view) L.push(`View: ${sel.view}.`);
  L.push(TAIL[mode]);
  if (sel.style) L.push(empty ? `Finishes in the spirit of: ${sel.style}, applied to surfaces only.` : `Design language: ${sel.style}.`);
  if (sel.light) L.push(`Lighting: ${sel.light}.`);
  if (sel.labels) L.push(sel.labels);
  if (sel.bg) L.push(`Background: ${sel.bg}.`);
  if (nRefs && mode === 'material') L.push(`${nRefs > 1 ? `Images 2 to ${nRefs + 1} are` : 'Image 2 is'} the MATERIAL SAMPLE: copy its exact pattern, colour, finish and unit proportions onto the named surfaces.`);
  else if (nRefs && mode === 'light') L.push(`${nRefs > 1 ? `Images 2 to ${nRefs + 1} are` : 'Image 2 is'} the LIGHTING REFERENCE: match its sky, light direction, colour temperature, contrast and mood, and ignore its content. It overrides any other lighting where they differ.`);
  else if (nRefs && sel.mood) L.push(`${nRefs > 1 ? `Images 2 to ${nRefs + 1} are` : 'Image 2 is'} the MOODBOARD. ${sel.mood}`);
  else if (nRefs) L.push(`${nRefs > 1 ? `Images 2 to ${nRefs + 1} are` : 'Image 2 is'} for STYLE ONLY: borrow materials, colour grading and mood, never the building, layout or camera.`);
  if (o.materials?.trim()) L.push(`${mode === 'material' ? 'Surfaces to change' : 'Specified materials'} (may be in Vietnamese, follow precisely): ${o.materials.trim()}.`);
  if (o.notes?.trim()) L.push(`Additional direction (may be in Vietnamese): ${o.notes.trim()}.`);
  if (['texture', 'upscale', 'people', 'light', 'material'].includes(mode)) return L.filter(Boolean).join('\n');
  L.push(mode === 'floorplan'
    ? 'Physically accurate global illumination, realistic timber, stone and fabric textures, crisp clean edges, professional real-estate marketing quality.'
    : 'Physically based materials with real texture scale, accurate global illumination, straight verticals, natural photographic exposure and colour, professional architectural photography.');
  return L.filter(Boolean).join('\n');
}

// Đồng bộ nhiều ảnh theo một ảnh chuẩn.
export function buildSync(kind, notes) {
  return [
    kind === 'raw' ? 'Turn the raw 3D viewport screenshot in image 1 into a finished photorealistic architectural render that belongs to the same project set as image 2.' : 'Regrade the finished render in image 1 so that it belongs to the same photo set as image 2.',
    'Image 2 is the MASTER LOOK. Match its materials for the same building elements, sky, light direction and colour temperature, contrast, white balance, planting style and photographic treatment.',
    'Image 1 keeps its own geometry, camera, framing, objects and layout exactly. Never copy the composition or building of image 2.',
    kind === 'raw' ? 'Remove every viewport artefact: grid, axes, edge lines, labels and interface elements.' : 'Do not add or remove any object.',
    notes?.trim() ? `Additional direction (may be in Vietnamese): ${notes.trim()}.` : '',
  ].filter(Boolean).join('\n');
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
export function buildMotion(camera, duration, hasEnd, notes, effect = 'none') {
  const fx = EFFECTS.find((x) => x[0] === effect);
  if (fx?.[2]) return [`One continuous ${duration}-second architectural shot. ${fx[2]}`, hasEnd ? 'The first frame is the supplied start image and the shot ends exactly on the supplied last frame.' : '', 'The camera position, perspective and all finished architecture stay rigid with straight lines, no warping, no flicker, no cuts, no text.', notes?.trim() ? `Additional direction (may be in Vietnamese): ${notes.trim()}.` : ''].filter(Boolean).join('\n');
  const c = CAMERAS.find((x) => x[0] === camera) || CAMERAS[0];
  return [
    `One continuous ${duration}-second architectural shot. Camera: ${c[2] || 'slow, steady dolly forward along the main axis'}, constant speed, gimbal-smooth, eye level kept stable.`,
    hasEnd ? 'The move ends exactly on the provided last frame.' : '',
    'Subtle natural motion only: leaves and curtains moving lightly, soft drift of light.',
    'Architecture, furniture and materials stay perfectly rigid and unchanged, with straight lines and no warping or flicker. No cuts, no new objects, no text.',
    notes?.trim() ? `Additional direction (may be in Vietnamese): ${notes.trim()}.` : '',
  ].filter(Boolean).join('\n');
}

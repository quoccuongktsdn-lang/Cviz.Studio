// Khung xem ảnh 360 (equirectangular 2:1). Kéo để xoay, lăn chuột để phóng.
export async function panoView(url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob()), c = document.createElement('canvas'), g = c.getContext('webgl');
  if (!g) throw new Error('Trình duyệt này không hỗ trợ xem 360.');
  c.className = 'pano'; c.tabIndex = 0; c.setAttribute('aria-label', 'Khung xem 360, kéo hoặc dùng phím mũi tên để xoay');
  const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); return x; }, p = g.createProgram();
  g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}'));
  g.attachShader(p, sh(g.FRAGMENT_SHADER, `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec3 u;uniform float r;
    void main(){vec3 d=normalize(vec3(v.x*r*u.z,v.y*u.z,1.));float c=cos(u.y),s=sin(u.y);d=vec3(d.x,d.y*c+d.z*s,d.z*c-d.y*s);
    float lon=atan(d.x,d.z)+u.x;gl_FragColor=texture2D(t,vec2(fract(lon/6.2831853+.5),.5-asin(clamp(d.y,-1.,1.))/3.1415927));}`));
  g.linkProgram(p); g.useProgram(p);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.bindAttribLocation(p, 0, 'a'); g.vertexAttribPointer(g.getAttribLocation(p, 'a'), 2, g.FLOAT, false, 0, 0);
  const max = Math.min(g.getParameter(g.MAX_TEXTURE_SIZE), 8192); let src = bmp;
  if (bmp.width > max) { src = new OffscreenCanvas(max, Math.round(bmp.height * max / bmp.width)); src.getContext('2d').drawImage(bmp, 0, 0, src.width, src.height); }
  g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, src); bmp.close();
  for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, v);
  let yaw = 0, pitch = 0, z = 0.75, last;
  const draw = () => { const k = Math.min(2, devicePixelRatio || 1); c.width = c.clientWidth * k || 1; c.height = c.clientHeight * k || 1; g.viewport(0, 0, c.width, c.height); pitch = Math.max(-1.5, Math.min(1.5, pitch)); g.uniform3f(g.getUniformLocation(p, 'u'), yaw, pitch, z); g.uniform1f(g.getUniformLocation(p, 'r'), c.width / c.height); g.drawArrays(g.TRIANGLES, 0, 3); };
  c.onpointerdown = (e) => { last = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); };
  c.onpointermove = (e) => { if (!last) return; const k = 2 * z / c.clientHeight; yaw -= (e.clientX - last[0]) * k; pitch += (e.clientY - last[1]) * k; last = [e.clientX, e.clientY]; draw(); };
  c.onpointerup = c.onpointercancel = () => { last = null; };
  c.onwheel = (e) => { e.preventDefault(); z = Math.max(0.3, Math.min(1.4, z * (e.deltaY > 0 ? 1.08 : 0.93))); draw(); };
  c.onkeydown = (e) => { const m = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key]; if (m) { e.preventDefault(); yaw += m[0]; pitch += m[1]; draw(); } };
  new ResizeObserver(draw).observe(c);
  return c;
}

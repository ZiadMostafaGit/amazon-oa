/* cityscape.js: the renderer behind the city. It draws a paper architectural
 * model with WebGL2 and knows nothing about topics or problems (city.js does).
 *
 * Two ways to draw the same model:
 *   live   while anything moves: one sun with a soft edge, shade worked out in
 *          advance, multisampled.
 *   still  once it stops: the picture is exposed again and again, each time with
 *          the lamp and the sky lit from a slightly different place, and the
 *          average is what a studio photograph of the model would show. It
 *          develops over the live picture in about a second and then nothing
 *          is drawn at all until something moves.
 * Small things that move over a still picture (trams, marks under the pointer)
 * are "actors": drawn on top of the photograph, behind what is in front of them.
 *
 * Everything in the model is a box, a drum, a prism or a ball: one mesh each,
 * drawn many times, with edges bevelled in the vertex shader. */
'use strict';

const Cityscape = (() => {
const STRIDE = 24, SHOTS = 48;
const PART = { solid: 0, body: 1, board: 2, table: 3, lamp: 4, shade: 5, mark: 6 };

/* ---------------------------------------------------------------- shaders */
const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n';
const VS = depth => HEAD + (depth ? '#define DEPTH\n' : '') + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aI;
layout(location=3) in vec4 i0; layout(location=4) in vec4 i1; layout(location=5) in vec4 i2;
layout(location=6) in vec4 i3; layout(location=7) in vec4 i4; layout(location=8) in vec4 i5;
uniform mat4 uVP; uniform float uGone;
#ifndef DEPTH
out vec3 vW, vN, vL, vLN; flat out vec3 vS; flat out vec4 vC, vAo, vK;
#endif
vec3 turn(vec4 q, vec3 v){ return v + 2.*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
void main(){
  vec3 s = i1.xyz; float b = min(i1.w, .3*min(s.x, min(s.y, s.z)));
  vec3 l = aP*s + (aN - aI)*b, w = i0.xyz + turn(i2, l);
  gl_Position = uVP*vec4(w, 1.);
#ifdef DEPTH
  if (i5.z*uGone > .5) gl_Position = vec4(2., 2., 2., 1.);                /* what has faded away throws no shadow */
#endif
#ifndef DEPTH
  vW = w; vL = l; vLN = aN; vN = turn(i2, aN); vS = s; vC = i3; vAo = i4; vK = vec4(i0.w, i5.xyz);
#endif
}`;
const FS = HEAD + `
in vec3 vW, vN, vL, vLN; flat in vec3 vS; flat in vec4 vC, vAo, vK;   /* vK: part, facade, top shade, fades with the rest */
uniform sampler2DShadow tSun, tSky; uniform sampler2D tPlan, tShade;
uniform mat4 uSunM, uSkyM; uniform vec4 uBox; uniform vec2 uRes;
uniform vec3 uHere, uSun, uSunC, uSkyC, uSkyD, uBounce, uBoard, uRoad, uLine, uLo, uHi, uWarm, uDark;
uniform float uAcc, uCalm, uTexel, uTexelK, uSoft, uNight;
out vec4 o;
float sunSeen(vec3 n){
  vec3 p = (uSunM*vec4(vW + n*uTexel*1.7, 1.)).xyz; p.z -= .0004;
  if (any(lessThan(p, vec3(0.))) || any(greaterThan(p, vec3(1.)))) return 1.;
  if (uAcc > .5) return texture(tSun, p);
  float a = texture(tSun, p) + texture(tSun, p + vec3(uSoft, 0., 0.)) + texture(tSun, p - vec3(uSoft, 0., 0.)) + texture(tSun, p + vec3(0., uSoft, 0.)) + texture(tSun, p - vec3(0., uSoft, 0.));
  if (a < .01) return 0.; if (a > 4.99) return 1.;
  for (int i = 0; i < 12; i++) { float r = sqrt((float(i) + .5)/12.)*uSoft, t = float(i)*2.39996; a += texture(tSun, p + vec3(r*cos(t), r*sin(t), 0.)); }
  return a/17.;
}
float skySeen(vec3 n){
  vec3 p = (uSkyM*vec4(vW + n*uTexelK*1.7, 1.)).xyz; p.z -= .0005;
  if (any(lessThan(p, vec3(0.))) || any(greaterThan(p, vec3(1.)))) return 1.;
  return texture(tSky, p);
}
/* the glass in one floor: how much of this point is window, and which window it is */
vec2 glass(float style){
  float u, len;
  if (style >= 10.) { u = atan(vLN.z, vLN.x)*vS.x*.5; len = 3.14159*vS.x; style -= 10.; }
  else if (abs(vLN.x) > abs(vLN.z)) { u = vL.z; len = vS.z; } else { u = vL.x; len = vS.x; }
  float pitch = style < .5 ? .42 : style < 1.5 ? .24 : style < 2.5 ? .86 : style < 3.5 ? .62 : style < 4.5 ? 1.3 : .34;
  float bar = style < .5 ? .15 : style < 1.5 ? .27 : style < 2.5 ? .06 : style < 3.5 ? .1 : style < 4.5 ? .035 : .2;
  float n = max(1., floor(len/pitch)), x = (u/len + .5)*n, f = fract(x), e = max(fwidth(x), .001);
  float m = smoothstep(bar - e, bar + e, f)*(1. - smoothstep(1. - bar - e, 1. - bar + e, f));
  if (style > 2.5 && style < 3.5) m *= 1. - (1. - smoothstep(.04, .04 + e, abs(f - .36)))*.9;
  m = mix(m, 1. - 2.*bar, clamp(e*1.8 - .3, 0., 1.));
  float y = vL.y/vS.y, ey = max(fwidth(y), .001);
  m *= smoothstep(-.34 - ey, -.34 + ey, y)*(1. - smoothstep(.45 - ey, .45 + ey, y));
  return vec2(m, floor(x) + 17.*floor(vW.y*2.) + 5.*step(.5, abs(vLN.x)));
}
float hash(float n){ return fract(sin(n*12.9898)*43758.5453); }
void main(){
  int part = int(vK.x + .5);
  vec3 N = normalize(vN), back = mix(uLo, uHi, gl_FragCoord.y/uRes.y);
  if (part == 5) { float d = length(vL.xz/vS.xz)*2.; o = vec4(uDark, .5*(1. - smoothstep(.2, 1., d))); return; }
  if (part == 6) { o = vec4(vC.rgb, 1.); return; }
  if (part == 4) { o = vec4(vC.rgb, 1.); return; }
  float ao;                                                 /* shade worked out in advance; the still picture does not need it */
  if (abs(vLN.y) > .5) ao = vK.z; else { float ax = vLN.x > 0. ? vAo.x : vAo.y, az = vLN.z > 0. ? vAo.z : vAo.w; ao = mix(az, ax, vLN.x*vLN.x); }
  vec2 uv = (vW.xz - uBox.xy)/uBox.zw; bool inside = all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)));
  vec4 shade = inside ? texture(tShade, uv) : vec4(1., 0., 0., 1.);
  bool ground = part == 2 && N.y > .5;
  if (ground || part == 3) ao = part == 3 ? 1. : shade.r;
  float sun = max(dot(N, uSun), 0.); if (sun > 0.) sun *= sunSeen(N);
  float sky = uAcc > .5 ? 2.*max(dot(N, uSkyD), 0.) : (.5 + .5*N.y)*ao; if (uAcc > .5 && sky > 0.) sky *= skySeen(N);
  vec3 light = uSunC*sun + uSkyC*sky + uBounce*(.5 - .5*N.y)*mix(.55, 1., ao), c = vC.rgb, glow = vec3(0.);
  if (part == 3) { o = vec4(back*mix(uDark*1.3 + .12, vec3(1.), mix(light/max(uSunC*uSun.y + uSkyC, vec3(.001)), vec3(1.), uCalm)), 1.); return; }
  if (part == 1) {
    vec2 g = abs(vLN.y) > .5 ? vec2(0.) : glass(vK.y);
    c *= mix(vec3(1.), mix(vec3(.60, .47, .58), vec3(.34, .30, .40), uNight), g.x);
    c *= mix(1., .82, smoothstep(.1, .5, vL.y/vS.y)*(1. - uAcc));
    glow = uWarm*vC.a*(g.x*(.72 + .5*hash(g.y)) + .05);
  } else if (part == 0 && vC.a > 0.) glow = vC.rgb*uWarm*vC.a*.26*(1. - .6*abs(N.y));
  if (part == 2) {
    if (ground) {
      vec4 m = texture(tPlan, uv); float k = .055/uBox.z;
      float lip = texture(tPlan, uv + vec2(-k, k)).r - texture(tPlan, uv + vec2(k, -k)).r;
      c = mix(uBoard, uRoad, m.r); c = mix(c, uLine, m.g*.55); c = mix(c, mix(vec3(1.), uLine, uNight*.0), m.b*mix(.75, .1, uNight));
      c *= 1. + clamp(lip, -1., 1.)*.16;
      glow = uWarm*shade.g*mix(uBoard, uRoad, m.r)*2.2;
    } else {                                                /* the edge of the board: sheets of card */
      float y = vW.y/.24, e = fwidth(y), f = abs(fract(y) - .5); c = mix(uRoad, uBoard, .35)*mix(1., .86, (1. - smoothstep(.05, .05 + e, .5 - f))*clamp(1.4 - e, 0., 1.));
    }
  }
  vec3 lit = c*light + glow;
  float calm = uCalm*vK.w;
  if (calm > 0.) { vec3 flat_ = back*mix(uDark*1.3 + .12, vec3(1.), ground ? mix(light/max(uSunC*uSun.y + uSkyC, vec3(.001)), vec3(1.), smoothstep(3.5, 10., distance(vW.xz, uHere.xz))) : vec3(1.)); lit = mix(lit, flat_, calm); }
  o = vec4(lit, 1.);
}`;
const ENCODE = 'vec3 enc(vec3 c){ c = clamp(c, 0., 1.); return mix(c*12.92, 1.055*pow(c, vec3(1./2.4)) - .055, step(.0031308, c)); }\n';
const FULL = HEAD + 'out vec2 u; void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); u = p*.5 + .5; gl_Position = vec4(p, 0., 1.); }';
const BACK = HEAD + ENCODE + 'uniform vec3 uLo, uHi; uniform float uEnc; in vec2 u; out vec4 o; void main(){ vec3 c = mix(uLo, uHi, u.y); o = vec4(uEnc > .5 ? enc(c) : c, 1.); }';
const COPY = HEAD + 'uniform sampler2D tA; uniform float uK; in vec2 u; out vec4 o; void main(){ o = vec4(texture(tA, u).rgb*uK, 1.); }';
const DEVELOP = HEAD + ENCODE + 'uniform sampler2D tA, tB; uniform float uK, uMix; in vec2 u; out vec4 o; void main(){ o = vec4(mix(texture(tB, u).rgb, enc(texture(tA, u).rgb*uK), uMix), 1.); }';

/* ----------------------------------------------------------------- meshes */
function prism(ring, normals, insets) {                     /* a polygon stood up, with bevelled edges; smooth when normals follow the ring */
  const P = [], N = [], I = [], X = [], n = ring.length, v = (p, no, i) => { P.push(...p); N.push(...no); I.push(...i); return P.length / 3 - 1; };
  const side = [], cap = [[], []];
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n, q = [];
    for (const [a, y] of [[k, -1], [j, -1], [j, 1], [k, 1]]) q.push(v([ring[a][0], y / 2, ring[a][1]], normals(k, a), [insets[a][0], y, insets[a][1]]));
    side.push(q); X.push(q[0], q[2], q[1], q[0], q[3], q[2]);
  }
  for (const [c, y] of [[0, -1], [1, 1]]) {
    for (let k = 0; k < n; k++) cap[c].push(v([ring[k][0], y / 2, ring[k][1]], [0, y, 0], [insets[k][0], y, insets[k][1]]));
    for (let k = 1; k < n - 1; k++) y > 0 ? X.push(cap[c][0], cap[c][k + 1], cap[c][k]) : X.push(cap[c][0], cap[c][k], cap[c][k + 1]);
    for (let k = 0; k < n; k++) { const j = (k + 1) % n, s = side[k], a = y > 0 ? s[3] : s[0], b = y > 0 ? s[2] : s[1], p = cap[c][k], q = cap[c][j]; y > 0 ? X.push(a, p, b, b, p, q) : X.push(a, b, p, b, q, p); }
  }
  for (let k = 0; k < n; k++) { const j = (k + 1) % n, a = side[k], b = side[j]; X.push(a[1], a[2], b[0], a[2], b[3], b[0], a[2], cap[1][j], b[3], a[1], b[0], cap[0][j]); }
  return { P, N, I, X };
}
function box() {
  const r = [[-.5, .5], [.5, .5], [.5, -.5], [-.5, -.5]], no = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]];
  return prism(r, k => no[k], r.map(p => [Math.sign(p[0]), Math.sign(p[1])]));
}
function drum(n) {
  const r = Array.from({ length: n }, (_, i) => { const a = -i / n * 2 * Math.PI; return [Math.cos(a) / 2, Math.sin(a) / 2]; });
  return prism(r, (k, a) => [r[a][0] * 2, 0, r[a][1] * 2], r.map(p => [p[0] * 2, p[1] * 2]));
}
function wedge() {
  const r = [90, 330, 210].map(a => a * Math.PI / 180).map(a => [Math.cos(a) * .577, Math.sin(a) * .577]);
  const no = k => { const j = (k + 1) % 3, x = r[k][0] + r[j][0], z = r[k][1] + r[j][1], l = Math.hypot(x, z); return [x / l, 0, z / l]; };
  return prism(r, k => no(k), r.map(p => [p[0] / .2885, p[1] / .2885]));
}
function ball(depth) {
  const t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v => { const l = Math.hypot(...v); return v.map(x => x / l); });
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < depth; d++) { const seen = {}, mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (seen[k] == null) { const m = [0, 1, 2].map(i => V[a][i] + V[b][i]), l = Math.hypot(...m); V.push(m.map(x => x / l)); seen[k] = V.length - 1; } return seen[k]; }; F = F.flatMap(([a, b, c]) => { const x = mid(a, b), y = mid(b, c), z = mid(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); }
  return { P: V.flatMap(v => v.map(x => x / 2)), N: V.flat(), I: V.flat(), X: F.flatMap(([a, b, c]) => [a, c, b]) };
}

/* ------------------------------------------------------------- small maths */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
function mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
function look(eye, at, up) {
  const z = unit([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]), x = unit(cross(up, z)), y = cross(z, x);
  return { m: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]), x, y, z };
}
/* a lamp far away in direction d, lighting a circle of radius r about c */
function lamp(d, c, r, sx, sy) {
  const up = Math.abs(d[1]) > .99 ? [0, 0, 1] : [0, 1, 0], far = 90, v = look([c[0] + d[0] * far, c[1] + d[1] * far, c[2] + d[2] * far], c, up);
  const p = new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -1 / far, 0, sx || 0, sy || 0, -1, 1]), m = mul(p, v.m);
  return { m, t: mul(new Float32Array([.5, 0, 0, 0, 0, .5, 0, 0, 0, 0, .5, 0, .5, .5, .5, 1]), m) };
}

/* =================================================================== scene */
class Scene {
  constructor(canvas, opt) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL2');
    this.canvas = canvas; this.small = !!opt.small;
    this.float = !!gl.getExtension('EXT_color_buffer_float');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.frontFace(gl.CW);      /* the meshes below are wound clockwise */ gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.pMain = this.program(VS(false), FS, true); this.pDepth = this.program(VS(true), HEAD + 'out vec4 o; void main(){ o = vec4(1.); }', true);
    this.pLive = this.program(VS(false), FS.replace('out vec4 o;', 'out vec4 o_; vec4 o;' + ENCODE).replace('void main(){\n  int part', 'void run(){\n  int part') + '\nvoid main(){ run(); o_ = vec4(enc(o.rgb), o.a); }', true);
    this.pBack = this.program(FULL, BACK); this.pCopy = this.program(FULL, COPY); this.pDevelop = this.program(FULL, DEVELOP);
    this.empty = gl.createVertexArray();
    this.meshes = [box(), drum(this.small ? 36 : 56), wedge(), ball(this.small ? 1 : 2)].map(g => this.mesh(g));
    this.model = this.batches(); this.actors = this.batches();
    const size = this.small ? 1024 : 2048;
    this.sunMap = this.depthMap(size); this.skyMap = this.depthMap(this.small ? 1024 : 1536);
    this.look = {}; this.box = [0, 0, 1, 1]; this.calm = 0;
    this.focus = { c: [0, 0, 0], r: 48 };
    this.W = this.H = 0; this.scale = 1; this.shots = 0; this.weight = 0; this.sunStale = true; this.hasLive = false;
    this.maxShots = this.float ? (this.small ? 32 : SHOTS) : 0;
    this.tPlan = this.texture(); this.tShade = this.texture();
  }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = { at: gl.getUniformLocation(p, a.name), type: a.type }; }
    return { p, u };
  }
  use(q, vals) {
    const gl = this.gl; gl.useProgram(q.p); let unit_ = 0;
    for (const k in q.u) {
      const v = vals[k], a = q.u[k]; if (v === undefined) continue;
      if (a.type === gl.FLOAT) gl.uniform1f(a.at, v); else if (a.type === gl.FLOAT_VEC2) gl.uniform2fv(a.at, v); else if (a.type === gl.FLOAT_VEC3) gl.uniform3fv(a.at, v); else if (a.type === gl.FLOAT_VEC4) gl.uniform4fv(a.at, v);
      else if (a.type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(a.at, false, v); else { gl.activeTexture(gl.TEXTURE0 + unit_); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(a.at, unit_++); }
    }
  }
  texture() { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 0, 0, 255])); return t; }
  /* the drawing on the board (red: road, green: engraving, blue: paint) and its shade (red: open sky, green: light from windows) */
  picture(tex, cv, mips) {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); if (mips) { gl.generateMipmap(gl.TEXTURE_2D); if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
    this.touch();
  }
  mesh(g) {
    const gl = this.gl, m = { n: g.X.length, buf: [] };
    for (const a of [g.P, g.N, g.I]) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); m.buf.push(b); }
    m.ix = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ix); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(g.X), gl.STATIC_DRAW); return m;
  }
  batches() { return this.meshes.map(m => ({ m, n: 0, data: new Float32Array(0), vao: null, buf: null, lo: 1e9, hi: -1 })); }

  /* a new piece: returns a handle for put() */
  piece(shape, actor) { const b = (actor ? this.actors : this.model)[shape]; return { b, i: b.n++, actor: !!actor }; }
  grow(b) {
    const gl = this.gl, need = b.n * STRIDE; if (b.data.length < need) { const d = new Float32Array(Math.max(need, b.data.length * 1.5 | 0)); d.set(b.data); b.data = d; b.lo = 0; b.hi = b.n - 1; b.full = true; }
    if (!b.vao) {
      b.vao = gl.createVertexArray(); b.buf = gl.createBuffer(); gl.bindVertexArray(b.vao);
      b.m.buf.forEach((q, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0); });
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16); gl.vertexAttribDivisor(3 + i, 1); }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.m.ix); gl.bindVertexArray(null);
    }
  }
  /* o: {x y z, w h d, c:[r g b], turn (about y) or q, part, style, glow, bevel, ao:[4], top, fade} */
  put(h, o) {
    const b = h.b; if (b.data.length < b.n * STRIDE) this.grow(b); const a = b.data, k = h.i * STRIDE;
    a[k] = o.x; a[k + 1] = o.y; a[k + 2] = o.z; a[k + 3] = o.part || 0; a[k + 4] = o.w; a[k + 5] = o.h; a[k + 6] = o.d; a[k + 7] = o.bevel === undefined ? .045 : o.bevel;
    if (o.q) { a[k + 8] = o.q[0]; a[k + 9] = o.q[1]; a[k + 10] = o.q[2]; a[k + 11] = o.q[3]; } else { const t = (o.turn || 0) / 2; a[k + 8] = 0; a[k + 9] = Math.sin(t); a[k + 10] = 0; a[k + 11] = Math.cos(t); }
    a[k + 12] = o.c[0]; a[k + 13] = o.c[1]; a[k + 14] = o.c[2]; a[k + 15] = o.glow || 0;
    const s = o.ao, m = o.open || 0; for (let i = 0; i < 4; i++) a[k + 16 + i] = s ? s[i] + (1 - s[i]) * m : 1;
    a[k + 20] = o.style || 0; a[k + 21] = o.top === undefined ? 1 : o.top + (1 - o.top) * m; a[k + 22] = o.fade === undefined ? 1 : o.fade; a[k + 23] = 0;
    if (h.i < b.lo) b.lo = h.i; if (h.i > b.hi) b.hi = h.i; if (!h.actor) this.touch();
  }
  hide(h) { const b = h.b; if (b.data.length < b.n * STRIDE) this.grow(b); const k = h.i * STRIDE; if (!b.data[k + 4] && !b.data[k + 5]) return; b.data.fill(0, k + 4, k + 7); if (h.i < b.lo) b.lo = h.i; if (h.i > b.hi) b.hi = h.i; if (!h.actor) this.touch(); }
  /* anything that changes the picture: the photograph has to be taken again */
  touch() { this.sunStale = true; this.shots = 0; this.weight = 0; }
  moved() { this.shots = 0; this.weight = 0; }

  upload(set) {
    const gl = this.gl; for (const b of set) {
      if (!b.n) continue; this.grow(b); if (b.hi < 0) continue; gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
      if (b.full) { gl.bufferData(gl.ARRAY_BUFFER, b.data, gl.DYNAMIC_DRAW); b.full = false; } else gl.bufferSubData(gl.ARRAY_BUFFER, b.lo * STRIDE * 4, b.data, b.lo * STRIDE, (b.hi - b.lo + 1) * STRIDE);
      b.lo = 1e9; b.hi = -1;
    }
  }
  draw(set) { const gl = this.gl; for (const b of set) if (b.n) { gl.bindVertexArray(b.vao); gl.drawElementsInstanced(gl.TRIANGLES, b.m.n, gl.UNSIGNED_SHORT, 0, b.n); } }
  full() { const gl = this.gl; gl.bindVertexArray(this.empty); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); }

  depthMap(n) {
    const gl = this.gl, t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, n);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); return { t, f, n };
  }
  shadow(map, m) {
    const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, map.f); gl.viewport(0, 0, map.n, map.n); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); this.use(this.pDepth, { uVP: m, uGone: this.calm }); this.draw(this.model); gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  target(w, h, fmt, depth, samples) {
    const gl = this.gl, f = gl.createFramebuffer(), o = { f, w, h }; gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    if (samples) { o.c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, o.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, o.c); }
    else { o.t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, o.t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, fmt === gl.RGBA8 ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.t, 0); if (fmt !== gl.RGBA8) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); }
    if (depth) { o.d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, o.d); samples ? gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h) : gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, o.d); }
    return o;
  }
  drop(o) { const gl = this.gl; if (!o) return; gl.deleteFramebuffer(o.f); if (o.t) gl.deleteTexture(o.t); if (o.c) gl.deleteRenderbuffer(o.c); if (o.d) gl.deleteRenderbuffer(o.d); }
  size(w, h, scale) {                                       /* w, h: pixels on the screen; scale: how many of them the live picture draws */
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); const gl = this.gl, lw = Math.max(1, Math.round(w * scale)), lh = Math.max(1, Math.round(h * scale));
    if (w !== this.W || h !== this.H) {
      this.canvas.width = this.W = w; this.canvas.height = this.H = h; [this.shot, this.sum, this.photo].forEach(t => this.drop(t)); this.shot = this.sum = null;
      if (this.maxShots) { this.shot = this.target(w, h, gl.RGBA16F, true); this.sum = this.target(w, h, gl.RGBA16F, false); }
      this.photo = this.target(w, h, gl.RGBA8, false); this.lw = 0;
    }
    if (lw !== this.lw || lh !== this.lh) { this.lw = lw; this.lh = lh; this.drop(this.live); this.drop(this.flat); this.live = this.target(lw, lh, gl.RGBA8, true, Math.min(4, gl.getParameter(gl.MAX_SAMPLES))); this.flat = this.target(lw, lh, gl.RGBA8, false); }
    this.scale = scale; this.hasLive = false; this.moved();
  }

  /* eye, at, fov (tan of half), near, far, ox oy: where the target sits on the screen, -1..1 */
  camera(c) { this.cam = c; this.vp = this.project(c, 0, 0); this.moved(); }
  project(c, jx, jy) {
    const v = this.view = look(c.eye, c.at, c.up || [0, 1, 0]), a = this.W / this.H, f = 1 / c.tan;
    return mul(new Float32Array([f / a, 0, 0, 0, 0, f, 0, 0, -c.ox - jx, -c.oy - jy, (c.far + c.near) / (c.near - c.far), -1, 0, 0, 2 * c.far * c.near / (c.near - c.far), 0]), v.m);
  }
  uniforms(more) { return Object.assign({ tPlan: this.tPlan, tShade: this.tShade, uBox: this.box, uCalm: this.calm, uHere: this.here || [0, 0, 0] }, this.look, more); }

  resolve(from, to) { const gl = this.gl; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.f); gl.blitFramebuffer(0, 0, from.w, from.h, 0, 0, to.w, to.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
  show(t) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.W, this.H); this.use(this.pCopy, { tA: t, uK: 1 }); this.full(); }
  sun() { const L = this.look, r = this.focus.r; this.sunNow = lamp(L.uSun, this.focus.c, r); this.shadow(this.sunMap, this.sunNow.m); this.sunStale = false; }
  liveUniforms(w, h) { const r = this.focus.r; return this.uniforms({ uVP: this.vp, uSunM: this.sunNow.t, uSkyM: this.sunNow.t, tSun: this.sunMap.t, tSky: this.skyMap.t, uAcc: 0, uTexel: 2 * r / this.sunMap.n, uTexelK: .01, uSoft: .13 / (2 * r), uRes: [w, h] }); }

  /* one moving frame */
  frame() {
    const gl = this.gl; this.upload(this.model); this.upload(this.actors); if (this.sunStale) this.sun();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.live.f); gl.viewport(0, 0, this.lw, this.lh); gl.clear(gl.DEPTH_BUFFER_BIT);
    this.use(this.pBack, { uLo: this.look.uLo, uHi: this.look.uHi, uEnc: 1 }); this.full();
    this.use(this.pLive, this.liveUniforms(this.lw, this.lh)); this.draw(this.model); this.cast();
    this.resolve(this.live, this.flat); this.show(this.flat.t); this.hasLive = true; this.actorsShown = this.actorsOn; this.moved();
  }
  cast() { if (!this.actorsOn) return; const gl = this.gl; gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); this.draw(this.actors); gl.disable(gl.BLEND); }

  get still() { return !this.maxShots || this.shots >= this.maxShots; }
  /* one more exposure; true when the picture is finished */
  expose() {
    if (this.still) return true; const gl = this.gl, L = this.look, i = this.shots, n = this.maxShots, c = this.focus.c, r = this.focus.r;
    if (!this.hasLive || this.actorsShown) { const on = this.actorsOn; this.actorsOn = false; this.frame(); this.actorsOn = on; }
    this.upload(this.model);
    if (!i) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.sum.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    const k = (i * 19) % n, g = 2.39996, frac = x => x - Math.floor(x), jx = frac(i * .7548777 + .5) - .5, jy = frac(i * .5698403 + .5) - .5;
    const sr = .058 * Math.sqrt((k + .5) / n), s = L.uSun, sx = unit(cross([0, 1, 0], s)), sy = cross(s, sx), sa = i * g;      /* the lamp has a width */
    const sun = unit([0, 1, 2].map(j => s[j] + (sx[j] * Math.cos(sa) + sy[j] * Math.sin(sa)) * sr)), y = Math.max(.07, (k + .5) / n), q = Math.sqrt(1 - y * y), sky = [q * Math.cos(k * g + 1), y, q * Math.sin(k * g + 1)];
    const A = lamp(sun, c, r, jx * 2 / this.sunMap.n, jy * 2 / this.sunMap.n), B = lamp(sky, c, r, jy * 2 / this.skyMap.n, jx * 2 / this.skyMap.n); this.shadow(this.sunMap, A.m); this.shadow(this.skyMap, B.m); this.sunStale = true;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shot.f); gl.viewport(0, 0, this.W, this.H); gl.clear(gl.DEPTH_BUFFER_BIT); this.use(this.pBack, { uLo: L.uLo, uHi: L.uHi, uEnc: 0 }); this.full();
    this.use(this.pMain, this.uniforms({ uVP: this.project(this.cam, jx * 2 / this.W, jy * 2 / this.H), uSunM: A.t, uSkyM: B.t, tSun: this.sunMap.t, tSky: this.skyMap.t, uAcc: 1, uSun: sun, uSkyD: sky, uTexel: 2 * r / this.sunMap.n, uTexelK: 2 * r / this.skyMap.n, uSoft: 0, uRes: [this.W, this.H] })); this.draw(this.model);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sum.f); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); this.use(this.pCopy, { tA: this.shot.t, uK: 1 }); this.full(); gl.disable(gl.BLEND);
    this.shots++; this.vp = this.project(this.cam, 0, 0);
    const t = this.shots / n, m = t * t * (3 - 2 * t);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.photo.f); gl.viewport(0, 0, this.W, this.H); this.use(this.pDevelop, { tA: this.sum.t, tB: this.flat.t, uK: 1 / this.shots, uMix: m }); this.full();
    this.over(); return this.still;
  }
  /* the photograph, with whatever moves drawn into it */
  over() {
    const gl = this.gl; if (!this.photo || !this.shots) return this.frame(); if (!this.actorsOn) { this.show(this.photo.t); return; }
    this.upload(this.actors); if (this.sunStale) this.sun(); this.vp = this.project(this.cam, 0, 0);
    if (!this.top || this.top.w !== this.W || this.top.h !== this.H) { this.drop(this.top); this.drop(this.topFlat); this.top = this.target(this.W, this.H, gl.RGBA8, true, 4); this.topFlat = this.target(this.W, this.H, gl.RGBA8, false); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.top.f); gl.viewport(0, 0, this.W, this.H); gl.clear(gl.DEPTH_BUFFER_BIT); this.use(this.pCopy, { tA: this.photo.t, uK: 1 }); this.full();
    gl.colorMask(false, false, false, false); this.use(this.pDepth, { uVP: this.vp, uGone: 0 }); this.draw(this.model); gl.colorMask(true, true, true, true);
    this.use(this.pLive, this.liveUniforms(this.W, this.H)); this.cast(); this.resolve(this.top, this.topFlat); this.show(this.topFlat.t);
  }

  /* where a point of the model is on the screen, 0..1 from the top left */
  at(x, y, z) { const m = this.vp, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w * .5 + .5, .5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * .5]; }
  /* the line of sight through a point of the screen */
  ray(px, py) { const v = this.view, c = this.cam, a = this.W / this.H, x = (px * 2 - 1 - c.ox) * c.tan * a, y = (1 - py * 2 - c.oy) * c.tan; return { o: c.eye, d: unit([0, 1, 2].map(i => v.x[i] * x + v.y[i] * y - v.z[i])) }; }
}
return { Scene, PART, SHAPE: { box: 0, drum: 1, wedge: 2, ball: 3 }, unit };
})();

// Exact WebGL2 (GLSL 300 es) port of the shaders from Every Light Was Waiting For You

export const COMMON = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D sky_tex;
uniform vec3 sun_dir; uniform float dusk; uniform float time; uniform vec3 cam_pos;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for(int i=0;i<5;i++){ s += a*noise(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
// the painted sunset sky wrapped around the world
vec3 sky(vec3 d){
  float yaw = atan(d.x, -d.z);
  float el = asin(clamp(d.y, -1.0, 1.0));
  float u = 0.5 + yaw / radians(150.0);
  u = 1.0 - abs(mod(u, 2.0) - 1.0);
  float v = 1.0 - clamp((el + radians(7.5) * dusk) / radians(38.0), 0.0, 1.0);
  vec3 c = textureLod(sky_tex, vec2(u, v), 6.0 * smoothstep(radians(18.0), radians(40.0), el)).rgb;
  c = mix(c, vec3(0.42, 0.30, 0.62), smoothstep(radians(26.0), radians(60.0), el));
  float s = max(dot(d, sun_dir), 0.0);
  c += vec3(1.0, 0.62, 0.32) * (pow(s, 80.0) * 0.45 + pow(s, 8.0) * 0.1) * (1.0 - dusk);
  return c;
}
vec3 horizon(vec3 d){ return sky(normalize(vec3(d.x, 0.03, d.z))); }
vec3 apply_fog(vec3 c, vec3 wp){
  vec3 v = wp - cam_pos; float dist = max(length(v), 0.0001); vec3 d = v / dist;
  float f = 1.0 - exp(-dist * 0.0036);
  float mist = exp(-max(wp.y - 1.0, 0.0) * 0.12) * (1.0 - exp(-dist * 0.012)) * 0.55;
  vec3 hz = horizon(d);
  vec3 fc = mix(hz, vec3(dot(hz, vec3(0.33))) * vec3(1.0, 0.72, 1.05), 0.35) * 0.9 + vec3(1.0, 0.55, 0.35) * pow(max(dot(d, sun_dir), 0.0), 12.0) * 0.25;
  return mix(c, fc, clamp(f + mist, 0.0, 1.0));
}
`;

export const SKY_VS = `#version 300 es
precision highp float;
in vec2 in_pos; out vec2 ndc; void main(){ ndc = in_pos; gl_Position = vec4(in_pos, 0.9999, 1.0); }`;
export const SKY_FS = COMMON + `
in vec2 ndc; uniform mat4 inv_vp; out vec4 frag;
void main(){
  vec4 a = inv_vp * vec4(ndc, -1.0, 1.0), b = inv_vp * vec4(ndc, 1.0, 1.0);
  frag = vec4(sky(normalize(b.xyz / b.w - a.xyz / a.w)), 1.0);
}
`;

export const TERRAIN_VS = `#version 300 es
precision highp float;
in vec3 in_pos; in vec3 in_nrm; in float in_ad;
uniform mat4 vp;
out vec3 wp; out vec3 nrm; out float ad;
void main(){ wp = in_pos; nrm = in_nrm; ad = in_ad; gl_Position = vp * vec4(in_pos, 1.0); }
`;
export const TERRAIN_FS = COMMON + `
in vec3 wp; in vec3 nrm; in float ad; uniform float clip_below; out vec4 frag;
void main(){
  if (clip_below > 0.5 && wp.y < -0.05) discard;
  vec3 n = normalize(nrm);
  float slope = 1.0 - n.y;
  float nz = fbm(wp.xz * 0.15), fine = noise(wp.xz * 2.3);
  vec3 grass = mix(vec3(0.16, 0.25, 0.07), vec3(0.45, 0.46, 0.13), nz);
  float flw = smoothstep(0.62, 0.7, noise(wp.xz * 1.7) * 0.6 + nz * 0.5) * (1.0 - smoothstep(10.0, 55.0, ad));
  grass = mix(grass, mix(vec3(1.0, 0.45, 0.62), vec3(1.0, 0.78, 0.86), fine), flw * 0.8);
  vec3 rock = mix(vec3(0.28, 0.22, 0.34), vec3(0.45, 0.36, 0.46), fine);
  vec3 alb = mix(grass, rock, smoothstep(0.25, 0.5, slope + 0.15 * nz));
  alb = mix(alb, vec3(1.0, 0.9, 0.93), smoothstep(52.0, 64.0, wp.y + 8.0 * nz) * (1.0 - smoothstep(0.55, 0.8, slope)));
  float bed = 1.0 - smoothstep(-0.4, 0.2, wp.y);
  alb = mix(alb, mix(vec3(0.30, 0.27, 0.20), vec3(0.55, 0.48, 0.36), smoothstep(0.5, 0.8, noise(wp.xz * 3.0))), bed);
  float wrap = pow(clamp(dot(n, sun_dir) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  vec3 v = normalize(cam_pos - wp);
  vec3 c = alb * (vec3(0.40, 0.33, 0.52) * (0.6 + 0.4 * n.y) + vec3(1.0, 0.64, 0.45) * wrap * 0.62) * (1.0 - 0.55 * dusk);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * max(dot(-v, sun_dir), 0.0);
  c += vec3(1.0, 0.6, 0.3) * rim * 0.55;
  frag = vec4(apply_fog(c, wp), 1.0);
}
`;

export const SOLID_VS = `#version 300 es
precision highp float;
in vec3 in_pos; in vec3 in_nrm; in vec3 in_col;
uniform mat4 vp; out vec3 wp; out vec3 nrm; out vec3 col;
void main(){ wp = in_pos; nrm = in_nrm; col = in_col; gl_Position = vp * vec4(in_pos, 1.0); }
`;
export const SOLID_FS = COMMON + `
in vec3 wp; in vec3 nrm; in vec3 col; uniform float clip_below; out vec4 frag;
void main(){
  if (clip_below > 0.5 && wp.y < -0.05) discard;
  vec3 n = normalize(nrm); vec3 v = normalize(cam_pos - wp);
  float wrap = pow(clamp(dot(n, sun_dir) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  vec3 c = col * (vec3(0.42, 0.34, 0.52) * (0.6 + 0.4 * n.y) + vec3(1.0, 0.66, 0.42) * wrap * 0.6) * (1.0 - 0.5 * dusk);
  c += vec3(1.0, 0.58, 0.3) * pow(1.0 - abs(dot(n, v)), 3.0) * max(dot(-v, sun_dir), 0.0) * 0.9;
  frag = vec4(apply_fog(c, wp), 1.0);
}
`;

export const GRASS_VS = `#version 300 es
precision highp float;
in vec3 in_base; in vec4 in_blade;
uniform mat4 vp; uniform float time;
out vec3 wp; out float h01; out float shade;
void main(){
  int k = gl_VertexID;
  float side = (k == 0) ? -1.0 : (k == 1 ? 1.0 : 0.0);
  float tip = (k == 2) ? 1.0 : 0.0;
  vec3 dir = vec3(cos(in_blade.z), 0.0, sin(in_blade.z));
  float wind = sin(time * 1.9 + in_base.x * 0.35 + in_base.z * 0.22 + in_blade.w) * 0.22 + 0.12;
  vec3 p = in_base + dir * side * in_blade.y + vec3(wind * 0.6, 1.0, wind * 0.3) * tip * in_blade.x;
  wp = p; h01 = tip; shade = fract(in_blade.w * 3.7);
  gl_Position = vp * vec4(p, 1.0);
}
`;
export const GRASS_FS = COMMON + `
in vec3 wp; in float h01; in float shade; out vec4 frag;
void main(){
  vec3 base = mix(vec3(0.07, 0.13, 0.04), vec3(0.14, 0.2, 0.05), shade);
  vec3 tipc = mix(vec3(0.75, 0.62, 0.2), vec3(1.0, 0.72, 0.35), shade);
  vec3 c = mix(base, tipc, pow(clamp(h01, 0.0, 1.0), 1.6)) * 0.85 * (1.0 - 0.5 * dusk);
  frag = vec4(apply_fog(c, wp), 1.0);
}
`;

export const FLOWER_VS = `#version 300 es
precision highp float;
in vec2 in_corner;
in vec3 i_pos; in vec4 i_p;
uniform mat4 vp; uniform float time; uniform float stem;
out vec2 uv; out vec3 wp; out float hue; out float isstem;
void main(){
  float sway = sin(time * 1.7 + i_pos.x * 0.4 + i_pos.z * 0.3 + i_p.z) * 0.08 + 0.04;
  vec3 head = i_pos + vec3(sway, 0.0, sway * 0.4);
  vec3 p;
  if (stem > 0.5) {
    vec3 bottom = vec3(i_pos.x, i_pos.y - 0.9 * (0.6 + i_p.x), i_pos.z);
    p = mix(bottom, head, in_corner.y * 0.5 + 0.5) + vec3(in_corner.x * 0.012, 0.0, 0.0);
    isstem = 1.0;
  } else {
    vec3 n = normalize(vec3(0.25 * sin(i_p.y * 3.0), 1.0, 0.75 + 0.25 * cos(i_p.y * 5.0)));
    vec3 a = normalize(cross(n, vec3(0.0, 0.0, 1.0) + vec3(0.3 * sin(i_p.y), 0.0, 0.0)));
    vec3 b = cross(n, a);
    float c = cos(i_p.y), s = sin(i_p.y);
    vec2 q = vec2(c * in_corner.x - s * in_corner.y, s * in_corner.x + c * in_corner.y);
    p = head + (a * q.x + b * q.y) * i_p.x;
    isstem = 0.0;
  }
  uv = in_corner * 0.5 + 0.5; wp = p; hue = i_p.w;
  gl_Position = vp * vec4(p, 1.0);
}
`;
export const FLOWER_FS = COMMON + `
in vec2 uv; in vec3 wp; in float hue; in float isstem; uniform sampler2D tex; out vec4 frag;
vec3 tint(vec3 c, float h){
  if (h < 0.25) return c;
  if (h < 0.45) return mix(c, vec3(dot(c, vec3(0.35))) * vec3(1.15, 1.05, 1.1) + 0.25, 0.8);
  if (h < 0.65) return c * vec3(0.78, 0.75, 1.25);
  if (h < 0.85) return c * vec3(1.05, 0.55, 0.85);
  return c * vec3(1.15, 0.85, 0.7);
}
void main(){
  vec3 c; float a;
  if (isstem > 0.5) { c = vec3(0.12, 0.2, 0.06); a = 1.0; }
  else {
    vec4 t = texture(tex, uv); a = t.a; if (a < 0.4) discard;
    c = tint(t.rgb, hue) * 1.05 * 0.82 * (1.0 - 0.45 * dusk) + vec3(1.0, 0.6, 0.35) * 0.06;
  }
  frag = vec4(apply_fog(c, wp), a);
}
`;

export const SPRITE_VS = `#version 300 es
precision highp float;
precision highp int;
in vec2 in_corner;
in vec3 i_pos; in vec4 i_p;
uniform mat4 vp; uniform vec3 cam_right; uniform vec3 cam_up; uniform float time; uniform int kind;
out vec2 uv; out vec3 wp; out float glow; out float ph;
void main(){
  vec3 p = i_pos; float sz = i_p.x; float ang = i_p.y; glow = 0.0; ph = i_p.z;
  vec3 R = cam_right, U = cam_up;
  if (kind == 0) {
    U = vec3(0.0, 1.0, 0.0); R = normalize(vec3(cam_right.x, 0.0, cam_right.z)); ang = 0.0;
    p.y += 0.04 * sin(time * 1.2 + ph * 6.0);
  } else if (kind == 1) {
    p += 0.06 * vec3(sin(time * 1.1 + ph * 9.0), cos(time * 0.9 + ph * 7.0), 0.0);
    ang += sin(time + ph * 5.0) * 0.3;
  } else if (kind == 2) {
    float rise = mod(time * (0.55 + 0.5 * fract(ph * 7.3)) + ph * 40.0, 42.0);
    p.y += rise; p.x += 0.6 * sin(time * 0.4 + ph * 11.0); ang = 0.05 * sin(time + ph * 5.0);
    U = vec3(0.0, 1.0, 0.0); R = normalize(vec3(cam_right.x, 0.0, cam_right.z));
    glow = 1.0 - smoothstep(30.0, 42.0, rise);
  } else if (kind == 3) {
    float fall = mod(time * 0.9 + ph * 20.0, 20.0);
    p += vec3(sin(time * 0.7 + ph * 13.0) * 1.5 + fall * 0.4, -fall, cos(time * 0.5 + ph * 9.0) * 0.8);
    ang = time * (1.0 + ph) + ph * 6.0;
    R *= abs(sin(time * 2.0 + ph * 8.0)) * 0.7 + 0.3;
  }
  float c = cos(ang), s = sin(ang);
  vec2 q = vec2(c * in_corner.x - s * in_corner.y, s * in_corner.x + c * in_corner.y);
  vec3 w = p + (R * q.x + U * q.y) * sz;
  if (kind == 0) w = p + (R * in_corner.x + U * (in_corner.y * 0.66 + 0.5)) * sz;
  uv = in_corner * 0.5 + 0.5; uv.y = 1.0 - uv.y; wp = w;
  gl_Position = vp * vec4(w, 1.0);
}
`;
export const SPRITE_FS = COMMON + `
in vec2 uv; in vec3 wp; in float glow; in float ph; uniform sampler2D tex; uniform int kind; uniform float clip_below; out vec4 frag;
void main(){
  if (clip_below > 0.5 && wp.y < -0.02) discard;
  vec4 t = texture(tex, uv);
  if (kind == 2) {
    vec3 c = t.rgb * (1.4 + 0.15 * sin(time * 6.0 + ph * 30.0));
    vec2 d = uv - vec2(0.5, 0.62); float halo = exp(-dot(d, d) * 9.0) * 0.55 * glow;
    float a = t.a * glow;
    frag = vec4(c * a + vec3(1.0, 0.55, 0.25) * halo, a);
    return;
  }
  if (t.a < 0.35) discard;
  float gold = 0.0;
  if (kind == 0) {
    float a2 = texture(tex, uv + vec2(0.012, 0.0)).a + texture(tex, uv - vec2(0.012, 0.0)).a + texture(tex, uv + vec2(0.0, 0.012)).a + texture(tex, uv - vec2(0.0, 0.012)).a;
    float edge = clamp((t.a * 4.0 - a2) * 1.6, 0.0, 1.0);
    float sweep = pow(max(0.0, sin((uv.x + uv.y) * 6.0 - time * 1.6 + ph * 12.0)), 18.0);
    vec2 cell = floor(uv * 14.0); float sp = hash(cell + floor(time * 1.5 + ph * 9.0));
    float spark = step(0.94, sp) * smoothstep(0.35, 0.0, length(fract(uv * 14.0) - 0.5));
    gold = edge * 1.1 + sweep * 0.55 * t.a + spark * 1.6;
  }
  vec3 c = (t.rgb * (kind == 1 ? 1.0 : 0.9) + vec3(1.0, 0.55, 0.4) * 0.05) * (1.0 - 0.45 * dusk);
  if (kind == 3) c *= 1.2;
  c += vec3(1.0, 0.78, 0.38) * gold * 1.4;
  frag = vec4(apply_fog(c, wp), 1.0);
}
`;

export const PAD_VS = `#version 300 es
precision highp float;
in vec2 in_corner; in vec3 i_pos; in vec4 i_p;
uniform mat4 vp; uniform float time; out vec2 q; out vec3 wp; out float rot;
void main(){
  float a = i_p.y; vec2 c = vec2(cos(a) * in_corner.x - sin(a) * in_corner.y, sin(a) * in_corner.x + cos(a) * in_corner.y);
  vec3 p = i_pos + vec3(c.x, 0.0, c.y) * i_p.x; p.y += 0.02 * sin(time * 1.3 + i_p.z * 9.0);
  q = in_corner; wp = p; rot = i_p.z; gl_Position = vp * vec4(p, 1.0);
}
`;
export const PAD_FS = COMMON + `
in vec2 q; in vec3 wp; in float rot; out vec4 frag;
void main(){
  float r = length(q); float ang = atan(q.y, q.x);
  if (r > 1.0 || (abs(ang) < 0.18 && r > 0.05)) discard;
  float veins = 0.5 + 0.5 * cos(ang * 18.0);
  vec3 c = mix(vec3(0.12, 0.25, 0.1), vec3(0.3, 0.42, 0.15), 0.5 * veins * r + 0.3 * rot);
  c += vec3(1.0, 0.65, 0.35) * smoothstep(0.85, 1.0, r) * 0.5;
  frag = vec4(apply_fog(c, wp), 1.0);
}
`;

export const BFLY_VS = `#version 300 es
precision highp float;
in vec2 in_corner; in vec3 i_pos; in vec4 i_p;
uniform mat4 vp; uniform float time; out vec2 uv; out vec3 wp;
void main(){
  float ph = i_p.z;
  float tt = time * (0.5 + 0.3 * fract(ph * 3.1)) + ph * 30.0;
  vec3 c = i_pos + vec3(3.0 * sin(tt * 0.7), 0.6 * sin(tt * 1.3), 3.0 * cos(tt * 0.5) - time * 1.2);
  float head = atan(cos(tt * 0.7) * 0.7, -sin(tt * 0.5) * 0.5 - 1.2);
  float flap = sin(time * 13.0 + ph * 50.0) * 0.95 + 0.15;
  float side = i_p.w, wx = in_corner.x * 0.5 + 0.5;
  vec3 local = vec3(side * wx * cos(flap), wx * sin(flap), in_corner.y * 0.5) * i_p.x;
  float ch = cos(head), sh = sin(head);
  vec3 p = c + vec3(local.x * ch - local.z * sh, local.y, local.x * sh + local.z * ch);
  uv = vec2(0.5 + side * wx * 0.5, 0.5 - in_corner.y * 0.5); wp = p;
  gl_Position = vp * vec4(p, 1.0);
}
`;
export const BFLY_FS = COMMON + `
in vec2 uv; in vec3 wp; uniform sampler2D tex; out vec4 frag;
void main(){ vec4 t = texture(tex, uv); if (t.a < 0.35) discard; frag = vec4(t.rgb * 1.5, 1.0); }
`;

export const WATER_VS = `#version 300 es
precision highp float;
in vec3 in_pos; uniform mat4 vp; out vec3 wp; void main(){ wp = in_pos; gl_Position = vp * vec4(in_pos, 1.0); }
`;
export const WATER_FS = COMMON + `
in vec3 wp; uniform sampler2D refl; uniform vec2 res; out vec4 frag;
void main(){
  vec2 st = gl_FragCoord.xy / res;
  vec3 v = normalize(wp - cam_pos);
  float n1 = noise(wp.xz * vec2(0.5, 1.2) + vec2(0.0, time * 0.45)), n2 = noise(wp.xz * vec2(1.9, 3.2) - vec2(time * 0.18, time * 0.8));
  vec3 n = normalize(vec3((n1 - 0.5) * 0.07 + (n2 - 0.5) * 0.04, 1.0, (n2 - 0.5) * 0.07));
  vec3 r = texture(refl, clamp(st + n.xz * 0.6 * vec2(0.6, 1.0), 0.001, 0.999)).rgb * 0.85;
  float fres = 0.12 + 0.8 * pow(1.0 - max(-v.y, 0.0), 4.0);
  vec3 c = mix(vec3(0.16, 0.12, 0.2), r, fres);
  float spec = pow(max(dot(n, normalize(sun_dir - v)), 0.0), 900.0) * 5.0 + pow(max(dot(reflect(v, n), sun_dir), 0.0), 160.0) * 0.5;
  c += vec3(1.0, 0.78, 0.5) * spec * (1.0 - 0.6 * dusk);
  frag = vec4(apply_fog(c, wp), 0.93);
}
`;

export const GLOW_VS = `#version 300 es
precision highp float;
in vec3 i_pos; in vec3 i_col; in vec4 i_p;
uniform mat4 vp; uniform float time; uniform float px_scale;
out vec3 col; out float alpha;
void main(){
  float ph = i_p.y;
  vec3 p = i_pos + vec3(sin(time * 0.8 + ph * 17.0), 0.5 * sin(time * 1.1 + ph * 9.0), cos(time * 0.7 + ph * 13.0)) * 0.6;
  alpha = pow(0.5 + 0.5 * sin(time * 2.6 + ph * 40.0), 3.0);
  col = i_col;
  vec4 vpos = vp * vec4(p, 1.0);
  gl_Position = vpos;
  gl_PointSize = clamp(i_p.x * px_scale / max(vpos.w, 0.1), 1.0, 64.0);
}
`;
export const GLOW_FS = `#version 300 es
precision highp float;
in vec3 col; in float alpha; out vec4 frag;
void main(){ vec2 d = gl_PointCoord * 2.0 - 1.0; float r2 = dot(d, d); if (r2 > 1.0) discard;
  float g = exp(-r2 * 4.0) + 0.35 * exp(-r2 * 1.2); frag = vec4(col * g * alpha, 0.0); }
`;

export const CLOUD_VS = `#version 300 es
precision highp float;
in vec3 in_pos; uniform mat4 vp; uniform float layer_y; uniform vec3 cam_pos; out vec3 wp;
void main(){ vec3 p = in_pos + vec3(cam_pos.x, layer_y, cam_pos.z); wp = p; gl_Position = vp * vec4(p, 1.0); }
`;
export const CLOUD_FS = COMMON + `
in vec3 wp; uniform float seed; uniform float fade; out vec4 frag;
void main(){
  vec2 q = wp.xz * 0.012 + vec2(seed * 3.1, seed * 1.7) + vec2(time * 0.01, 0.0);
  float d = fbm(q) * 1.2 + 0.3 * fbm(q * 3.0);
  vec3 v = normalize(wp - cam_pos);
  float edge = 1.0 - smoothstep(420.0, 880.0, length(wp.xz - cam_pos.xz));
  float graze = smoothstep(0.03, 0.24, abs(v.y));
  float a = smoothstep(0.55, 0.9, d) * fade * edge * graze;
  vec3 lit = mix(vec3(0.68, 0.48, 0.70), vec3(1.0, 0.72, 0.62), smoothstep(0.6, 1.1, d));
  lit += vec3(1.0, 0.6, 0.35) * pow(max(dot(v, sun_dir), 0.0), 5.0) * 0.6;
  lit = mix(lit, horizon(v), 1.0 - exp(-length(wp - cam_pos) * 0.0025));
  frag = vec4(lit * a, a);
}
`;

export const QUAD_VS = `#version 300 es
precision highp float;
in vec2 in_pos; out vec2 uv; void main(){ uv = in_pos * 0.5 + 0.5; gl_Position = vec4(in_pos, 0.0, 1.0); }`;

export const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D src; uniform float thr; out vec4 frag;
void main(){ vec3 c = texture(src, uv).rgb; if (any(isnan(c))) c = vec3(0.0); frag = vec4(min(max(c - thr, 0.0), vec3(20.0)), 1.0); }
`;

export const BLUR_FS = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D src; uniform vec2 dir; out vec4 frag;
void main(){ float w[6] = float[](0.2, 0.18, 0.14, 0.1, 0.06, 0.03); vec3 s = texture(src, uv).rgb * w[0];
  for (int i = 1; i < 6; i++) { s += (texture(src, uv + dir * float(i)).rgb + texture(src, uv - dir * float(i)).rgb) * w[i]; }
  frag = vec4(s / 1.22, 1.0); }
`;

export const RAYS_FS = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D src; uniform vec2 light; out vec4 frag;
void main(){ vec2 d = (light - uv) / 40.0; vec2 p = uv; vec3 s = vec3(0.0); float w = 1.0;
  for (int i = 0; i < 40; i++) { s += texture(src, clamp(p, 0.001, 0.999)).rgb * w; w *= 0.965; p += d; }
  frag = vec4(s / 40.0, 1.0); }
`;

export const FINAL_FS = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D scene, bloom1, bloom2, rays; uniform float time, cloud_in, fade_in, ray_amt; out vec4 frag;
void main(){
  vec3 c = texture(scene, uv).rgb; if (any(isnan(c))) c = vec3(0.5, 0.3, 0.35);
  c += texture(bloom1, uv).rgb * 0.35 + texture(bloom2, uv).rgb * 0.45 + texture(rays, uv).rgb * ray_amt;
  c = mix(c, vec3(1.0, 0.8, 0.78), cloud_in);
  c = c / (1.0 + c * 0.38) * 1.12;
  c = pow(max(c, 0.0), vec3(1.05, 1.0, 0.98));
  vec2 d = uv - 0.5; c *= 1.0 - 0.42 * dot(d * vec2(1.1, 0.85), d * vec2(1.1, 0.85));
  c += (fract(sin(dot(uv * 1000.0 + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.014;
  frag = vec4(c * fade_in, 1.0);
}
`;

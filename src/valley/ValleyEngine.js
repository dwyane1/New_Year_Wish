import { createRNG, perspective, lookAt, mul4, mulMat4Vec4, invert4, smooth } from './math.js';
import { X0, X1, Z0, Z1, NX, NZ, riverX, buildHeightfield, heightAt } from './terrain.js';
import { SUN_DIR, cameraAt, duskAt } from './camera.js';
import * as S from './shaders.js';

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'Shader compile error';
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'Program link error';
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  const u = {};
  const uCount = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < uCount; i++) {
    const info = gl.getActiveUniform(prog, i);
    u[info.name] = gl.getUniformLocation(prog, info.name);
  }
  return { prog, u };
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

function createTextureFromImage(gl, img, isRGB, anisoExt) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  const fmt = isRGB ? gl.RGB : gl.RGBA;
  gl.texImage2D(gl.TEXTURE_2D, 0, fmt, fmt, gl.UNSIGNED_BYTE, img);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (anisoExt) {
    const maxA = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, maxA));
  }
  return tex;
}

export class ValleyEngine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL2 is not supported on this device or browser.');
    }
    this.gl = gl;
    this.anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');
    this.floatExt = gl.getExtension('EXT_color_buffer_float');
    this.halfFloatExt = gl.getExtension('EXT_color_buffer_half_float');
    this.useHDR = Boolean(this.floatExt || this.halfFloatExt);
    this.maxSamples = gl.getParameter(gl.MAX_SAMPLES) || 0;

    this.W = 0;
    this.H = 0;
    this.targets = null;
    this.sceneObjs = [];
    this.disposed = false;
    this.quality = null;
    this.heightData = null;
    this.proj = perspective(56.0, 16 / 9, 0.1, 1400.0);

    this._initPrograms();
    this._initSharedQuad();
  }

  _initPrograms() {
    const gl = this.gl;
    this.pSky = createProgram(gl, S.SKY_VS, S.SKY_FS);
    this.pTer = createProgram(gl, S.TERRAIN_VS, S.TERRAIN_FS);
    this.pSolid = createProgram(gl, S.SOLID_VS, S.SOLID_FS);
    this.pGrass = createProgram(gl, S.GRASS_VS, S.GRASS_FS);
    this.pFlower = createProgram(gl, S.FLOWER_VS, S.FLOWER_FS);
    this.pSprite = createProgram(gl, S.SPRITE_VS, S.SPRITE_FS);
    this.pPad = createProgram(gl, S.PAD_VS, S.PAD_FS);
    this.pBfly = createProgram(gl, S.BFLY_VS, S.BFLY_FS);
    this.pWater = createProgram(gl, S.WATER_VS, S.WATER_FS);
    this.pGlow = createProgram(gl, S.GLOW_VS, S.GLOW_FS);
    this.pCloud = createProgram(gl, S.CLOUD_VS, S.CLOUD_FS);
    this.pBright = createProgram(gl, S.QUAD_VS, S.BRIGHT_FS);
    this.pBlur = createProgram(gl, S.QUAD_VS, S.BLUR_FS);
    this.pRays = createProgram(gl, S.QUAD_VS, S.RAYS_FS);
    this.pFinal = createProgram(gl, S.QUAD_VS, S.FINAL_FS);

    this.worldProgs = [
      this.pSky, this.pTer, this.pSolid, this.pGrass, this.pFlower,
      this.pSprite, this.pPad, this.pBfly, this.pWater, this.pCloud, this.pGlow,
    ];
  }

  _initSharedQuad() {
    const gl = this.gl;
    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    this.screenQuads = new Map();
    for (const p of [this.pSky, this.pBright, this.pBlur, this.pRays, this.pFinal]) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
      const loc = gl.getAttribLocation(p.prog, 'in_pos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.screenQuads.set(p, vao);
    }
    gl.bindVertexArray(null);
  }

  _buf(data, target = this.gl.ARRAY_BUFFER) {
    const gl = this.gl;
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }

  async init(qualityPreset) {
    const names = ['sky', 'cosmos', 'cherry', 'lotus', 'lantern', 'butterfly'];
    const imgs = await Promise.all(names.map((n) => loadImage(`/assets/${n}.png`)));
    if (this.disposed) return;

    this.tex = {};
    names.forEach((n, i) => {
      this.tex[n] = createTextureFromImage(this.gl, imgs[i], n === 'sky', this.anisoExt);
    });

    this.heightData = buildHeightfield();
    this._buildStaticWorld();
    this.setQuality(qualityPreset);
  }

  _buildStaticWorld() {
    const gl = this.gl;
    const { xs, zs, H, AD } = this.heightData;
    const dx = (X1 - X0) / (NX - 1);
    const dz = (Z1 - Z0) / (NZ - 1);

    // Terrain vertices: pos(3) + nrm(3) + ad(1)
    const V = new Float32Array(NZ * NX * 7);
    for (let j = 0; j < NZ; j++) {
      const z = zs[j];
      const jp = Math.min(NZ - 1, j + 1);
      const jm = Math.max(0, j - 1);
      const dzk = (jp - jm) * dz;
      for (let i = 0; i < NX; i++) {
        const ip = Math.min(NX - 1, i + 1);
        const im = Math.max(0, i - 1);
        const dxk = (ip - im) * dx;
        const idx = j * NX + i;
        const gx = (H[j * NX + ip] - H[j * NX + im]) / dxk;
        const gz = (H[jp * NX + i] - H[jm * NX + i]) / dzk;
        let nx = -gx;
        let ny = 1.0;
        let nz = -gz;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;

        const o = idx * 7;
        V[o]     = xs[i];
        V[o + 1] = H[idx];
        V[o + 2] = z;
        V[o + 3] = nx;
        V[o + 4] = ny;
        V[o + 5] = nz;
        V[o + 6] = AD[idx];
      }
    }

    const triCount = (NZ - 1) * (NX - 1) * 2;
    const I = new Uint32Array(triCount * 3);
    let p = 0;
    for (let j = 0; j < NZ - 1; j++) {
      const r0 = j * NX;
      const r1 = (j + 1) * NX;
      for (let i = 0; i < NX - 1; i++) {
        const a = r0 + i;
        I[p++] = a;
        I[p++] = a + 1;
        I[p++] = r1 + i;
        I[p++] = a + 1;
        I[p++] = r1 + i + 1;
        I[p++] = r1 + i;
      }
    }

    this.terrainVao = gl.createVertexArray();
    gl.bindVertexArray(this.terrainVao);
    this._buf(V);
    const lPos = gl.getAttribLocation(this.pTer.prog, 'in_pos');
    const lNrm = gl.getAttribLocation(this.pTer.prog, 'in_nrm');
    const lAd = gl.getAttribLocation(this.pTer.prog, 'in_ad');
    gl.enableVertexAttribArray(lPos);
    gl.vertexAttribPointer(lPos, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(lNrm);
    gl.vertexAttribPointer(lNrm, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(lAd);
    gl.vertexAttribPointer(lAd, 1, gl.FLOAT, false, 28, 24);
    this._buf(I, gl.ELEMENT_ARRAY_BUFFER);
    this.terrainIdxCount = I.length;

    // Water plane
    this.waterVao = gl.createVertexArray();
    gl.bindVertexArray(this.waterVao);
    this._buf(new Float32Array([X0, 0, Z0, X1, 0, Z0, X0, 0, Z1, X1, 0, Z1]));
    const wl = gl.getAttribLocation(this.pWater.prog, 'in_pos');
    gl.enableVertexAttribArray(wl);
    gl.vertexAttribPointer(wl, 3, gl.FLOAT, false, 0, 0);

    // Cloud plane
    this.cloudVao = gl.createVertexArray();
    gl.bindVertexArray(this.cloudVao);
    this._buf(new Float32Array([-900, 0, -900, 900, 0, -900, -900, 0, 900, 900, 0, 900]));
    const cl = gl.getAttribLocation(this.pCloud.prog, 'in_pos');
    gl.enableVertexAttribArray(cl);
    gl.vertexAttribPointer(cl, 3, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);
  }

  _disposeQualityMeshes() {
    const gl = this.gl;
    for (const obj of this.sceneObjs) {
      if (obj.type === 'vao') gl.deleteVertexArray(obj.handle);
      else if (obj.type === 'buf') gl.deleteBuffer(obj.handle);
    }
    this.sceneObjs = [];
  }

  _track(type, handle) {
    this.sceneObjs.push({ type, handle });
    return handle;
  }

  _makeInstancedQuad(prog, instData) {
    const gl = this.gl;
    const vao = this._track('vao', gl.createVertexArray());
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const lc = gl.getAttribLocation(prog.prog, 'in_corner');
    gl.enableVertexAttribArray(lc);
    gl.vertexAttribPointer(lc, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(lc, 0);

    const ib = this._track('buf', this._buf(instData));
    gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    const lp = gl.getAttribLocation(prog.prog, 'i_pos');
    const lpr = gl.getAttribLocation(prog.prog, 'i_p');
    gl.enableVertexAttribArray(lp);
    gl.vertexAttribPointer(lp, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribDivisor(lp, 1);
    gl.enableVertexAttribArray(lpr);
    gl.vertexAttribPointer(lpr, 4, gl.FLOAT, false, 28, 12);
    gl.vertexAttribDivisor(lpr, 1);

    gl.bindVertexArray(null);
    return vao;
  }

  setQuality(q) {
    if (!this.heightData || this.disposed) return;
    if (this.quality && this.quality.name === q.name) return;
    this.quality = q;
    this._disposeQualityMeshes();

    const gl = this.gl;
    const rng = createRNG(2027);
    const { H } = this.heightData;
    const hat = (x, z) => heightAt(H, x, z);

    const bankSample = (lo, hi, z0, z1, power) => {
      const z = rng.uniform(z1, z0);
      const d = lo + (hi - lo) * Math.pow(rng.random(), power);
      const x = riverX(z) + d * rng.choiceSign();
      return [x, hat(x, z), z];
    };

    // 1. Pines (three stacked 9-sided cones per tree)
    {
      const n = q.pines;
      const keep = [];
      for (let i = 0; i < n * 3 && keep.length < n; i++) {
        const z = rng.uniform(Z1 + 40, Z0);
        const off = rng.uniform(16, 110) * rng.choiceSign();
        const x = riverX(z) + off;
        const y = hat(x, z);
        if (y > 1.5 && y < 70) keep.push([x, y, z]);
      }
      const sides = 9;
      const floatsPerTree = 3 * sides * 3 * 9;
      const verts = new Float32Array(keep.length * floatsPerTree);
      const cosA = new Float32Array(sides);
      const sinA = new Float32Array(sides);
      const nrmX = new Float32Array(sides);
      const nrmY = new Float32Array(sides);
      const nrmZ = new Float32Array(sides);
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const am = ((s + 0.5) / sides) * Math.PI * 2;
        cosA[s] = Math.cos(a);
        sinA[s] = Math.sin(a);
        const nl = Math.hypot(Math.cos(am), 0.55, Math.sin(am));
        nrmX[s] = Math.cos(am) / nl;
        nrmY[s] = 0.55 / nl;
        nrmZ[s] = Math.sin(am) / nl;
      }
      let o = 0;
      for (let t = 0; t < keep.length; t++) {
        const [xi, yi, zi] = keep[t];
        const hgt = rng.uniform(6, 14);
        const rad = hgt * rng.uniform(0.2, 0.26);
        const shade = rng.uniform(0.8, 1.25);
        const cr = 0.08 * shade;
        const cg = 0.17 * shade;
        const cb = 0.12 * shade;
        for (let lvl = 0; lvl < 3; lvl++) {
          const b = yi + hgt * (0.15 + 0.25 * lvl);
          const top = b + hgt * 0.45;
          const r = rad * (1 - 0.28 * lvl);
          for (let s = 0; s < sides; s++) {
            const s1 = (s + 1) % sides;
            const nx = nrmX[s], ny = nrmY[s], nz = nrmZ[s];
            verts[o++] = xi + r * cosA[s];  verts[o++] = b;   verts[o++] = zi + r * sinA[s];
            verts[o++] = nx; verts[o++] = ny; verts[o++] = nz; verts[o++] = cr; verts[o++] = cg; verts[o++] = cb;
            verts[o++] = xi + r * cosA[s1]; verts[o++] = b;   verts[o++] = zi + r * sinA[s1];
            verts[o++] = nx; verts[o++] = ny; verts[o++] = nz; verts[o++] = cr; verts[o++] = cg; verts[o++] = cb;
            verts[o++] = xi;                verts[o++] = top; verts[o++] = zi;
            verts[o++] = nx; verts[o++] = ny; verts[o++] = nz; verts[o++] = cr; verts[o++] = cg; verts[o++] = cb;
          }
        }
      }
      const vao = this._track('vao', gl.createVertexArray());
      gl.bindVertexArray(vao);
      this._track('buf', this._buf(verts));
      const lp = gl.getAttribLocation(this.pSolid.prog, 'in_pos');
      const ln = gl.getAttribLocation(this.pSolid.prog, 'in_nrm');
      const lc = gl.getAttribLocation(this.pSolid.prog, 'in_col');
      gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(ln); gl.vertexAttribPointer(ln, 3, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(lc); gl.vertexAttribPointer(lc, 3, gl.FLOAT, false, 36, 24);
      this.pinesVao = vao;
      this.pinesVertCount = o / 9;
    }

    // 2. Cherry trees (19 trunks + blossom clouds)
    {
      const numTrees = 19;
      const perTree = q.blossomsPerTree;
      const limbsPerTree = 6; // 1 trunk + 5 branches
      const trunkVerts = new Float32Array(numTrees * limbsPerTree * 6 * 6 * 9);
      const blossomsPerBranch = Math.floor(perTree / 5);
      const blossomData = new Float32Array(numTrees * 5 * blossomsPerBranch * 7);
      let tv = 0;
      let bv = 0;

      const addLimb = (ax, ay, az, bx, by, bz, r0, r1) => {
        let dx = bx - ax, dy = by - ay, dz = bz - az;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl; dy /= dl; dz /= dl;
        // cross(d, [0, 0, 1]) = [dy, -dx, 0]
        let sx = dy, sy = -dx, sz = 0;
        const sl = Math.hypot(sx, sy, sz) + 1e-6;
        sx /= sl; sy /= sl; sz /= sl;
        // cross(d, s)
        const ux = dy * sz - dz * sy;
        const uy = dz * sx - dx * sz;
        const uz = dx * sy - dy * sx;

        const pushV = (px, py, pz, nx, ny, nz) => {
          trunkVerts[tv++] = px; trunkVerts[tv++] = py; trunkVerts[tv++] = pz;
          trunkVerts[tv++] = nx; trunkVerts[tv++] = ny; trunkVerts[tv++] = nz;
          trunkVerts[tv++] = 0.22; trunkVerts[tv++] = 0.12; trunkVerts[tv++] = 0.1;
        };

        for (let i = 0; i < 6; i++) {
          const t0 = (i / 6) * Math.PI * 2;
          const t1 = ((i + 1) / 6) * Math.PI * 2;
          const c0 = Math.cos(t0), s0 = Math.sin(t0);
          const c1 = Math.cos(t1), s1 = Math.sin(t1);
          const n0x = sx * c0 + ux * s0, n0y = sy * c0 + uy * s0, n0z = sz * c0 + uz * s0;
          const n1x = sx * c1 + ux * s1, n1y = sy * c1 + uy * s1, n1z = sz * c1 + uz * s1;
          pushV(ax + n0x * r0, ay + n0y * r0, az + n0z * r0, n0x, n0y, n0z);
          pushV(ax + n1x * r0, ay + n1y * r0, az + n1z * r0, n1x, n1y, n1z);
          pushV(bx + n0x * r1, by + n0y * r1, bz + n0z * r1, n0x, n0y, n0z);
          pushV(ax + n1x * r0, ay + n1y * r0, az + n1z * r0, n1x, n1y, n1z);
          pushV(bx + n1x * r1, by + n1y * r1, bz + n1z * r1, n1x, n1y, n1z);
          pushV(bx + n0x * r1, by + n0y * r1, bz + n0z * r1, n0x, n0y, n0z);
        }
      };

      for (let k = 0; k < numTrees; k++) {
        const z = -20 - k * 17.0 + rng.uniform(-5, 5);
        const side = k % 2 ? 1 : -1;
        const x = riverX(z) + side * rng.uniform(11, 19);
        const y = hat(x, z);
        const hgt = rng.uniform(5.5, 7.5);
        const fx = x + rng.uniform(-0.5, 0.5);
        const fy = y + hgt * 0.45;
        const fz = z;
        addLimb(x, y - 0.3, z, fx, fy, fz, 0.38, 0.26);

        for (let j = 0; j < 5; j++) {
          const a = (j / 5) * Math.PI * 2 + rng.uniform(-0.3, 0.3);
          const ex = fx + Math.cos(a) * rng.uniform(2.2, 3.6);
          const ey = fy + rng.uniform(1.6, 3.2);
          const ez = fz + Math.sin(a) * rng.uniform(2.2, 3.6);
          addLimb(fx, fy, fz, ex, ey, ez, 0.2, 0.08);

          for (let m = 0; m < blossomsPerBranch; m++) {
            let dx = rng.normal(), dy = rng.normal(), dz = rng.normal();
            const dl = Math.hypot(dx, dy, dz) || 1;
            const rad = Math.sqrt(rng.random());
            blossomData[bv++] = ex + (dx / dl) * rad * 2.6;
            blossomData[bv++] = ey + (dy / dl) * rad * 1.6 + 0.4;
            blossomData[bv++] = ez + (dz / dl) * rad * 2.6;
            blossomData[bv++] = rng.uniform(0.16, 0.3);
            blossomData[bv++] = rng.uniform(0, 6.28);
            blossomData[bv++] = rng.random();
            blossomData[bv++] = 0.0;
          }
        }
      }

      const vao = this._track('vao', gl.createVertexArray());
      gl.bindVertexArray(vao);
      this._track('buf', this._buf(trunkVerts));
      const lp = gl.getAttribLocation(this.pSolid.prog, 'in_pos');
      const ln = gl.getAttribLocation(this.pSolid.prog, 'in_nrm');
      const lc = gl.getAttribLocation(this.pSolid.prog, 'in_col');
      gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(ln); gl.vertexAttribPointer(ln, 3, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(lc); gl.vertexAttribPointer(lc, 3, gl.FLOAT, false, 36, 24);
      this.trunksVao = vao;
      this.trunksVertCount = tv / 9;

      this.blossomsVao = this._makeInstancedQuad(this.pSprite, blossomData);
      this.blossomN = bv / 7;
    }

    // 3. Grass blades
    {
      const n = q.grass;
      const inst = new Float32Array(n * 7);
      let o = 0;
      for (let i = 0; i < n; i++) {
        const [x, y, z] = bankSample(8.0, 42.0, 40.0, -330.0, 1.5);
        inst[o++] = x;
        inst[o++] = y - 0.05;
        inst[o++] = z;
        inst[o++] = rng.uniform(0.35, 0.95);
        inst[o++] = rng.uniform(0.025, 0.05);
        inst[o++] = rng.uniform(0, 6.28);
        inst[o++] = rng.uniform(0, 100);
      }
      const vao = this._track('vao', gl.createVertexArray());
      gl.bindVertexArray(vao);
      this._track('buf', this._buf(inst));
      const lb = gl.getAttribLocation(this.pGrass.prog, 'in_base');
      const lbd = gl.getAttribLocation(this.pGrass.prog, 'in_blade');
      gl.enableVertexAttribArray(lb); gl.vertexAttribPointer(lb, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribDivisor(lb, 1);
      gl.enableVertexAttribArray(lbd); gl.vertexAttribPointer(lbd, 4, gl.FLOAT, false, 28, 12); gl.vertexAttribDivisor(lbd, 1);
      this.grassVao = vao;
      this.grassN = n;
    }

    // 4. Cosmos flowers
    {
      const n = q.flowers;
      const inst = new Float32Array(n * 7);
      let o = 0;
      for (let i = 0; i < n; i++) {
        const [x, y, z] = bankSample(8.2, 32.0, 40.0, -330.0, 2.0);
        const size = rng.uniform(0.16, 0.3) * (rng.random() < 0.15 ? 1.5 : 1.0);
        inst[o++] = x;
        inst[o++] = y + 0.35 + rng.uniform(0, 0.5);
        inst[o++] = z;
        inst[o++] = size;
        inst[o++] = rng.uniform(0, 6.28);
        inst[o++] = rng.uniform(0, 6.28);
        inst[o++] = rng.random();
      }
      this.flowersVao = this._makeInstancedQuad(this.pFlower, inst);
      this.flowerN = n;
    }

    // 5. Lily pads + golden lotus
    {
      const pn = q.pads;
      const pads = new Float32Array(pn * 7);
      let o = 0;
      for (let i = 0; i < pn; i++) {
        const z = rng.uniform(-330, 40);
        const off = rng.uniform(-7.2, 7.2);
        pads[o++] = riverX(z) + off;
        pads[o++] = 0.02;
        pads[o++] = z;
        pads[o++] = rng.uniform(0.35, 0.8);
        pads[o++] = rng.uniform(0, 6.28);
        pads[o++] = rng.random();
        pads[o++] = 0;
      }
      this.padsVao = this._makeInstancedQuad(this.pPad, pads);
      this.padN = pn;

      const ln = q.lotus;
      const lot = new Float32Array(ln * 7);
      o = 0;
      for (let i = 0; i < ln; i++) {
        const z = rng.uniform(-330, 40);
        const off = rng.uniform(-6.8, 6.8);
        lot[o++] = riverX(z) + off;
        lot[o++] = 0;
        lot[o++] = z;
        lot[o++] = rng.uniform(0.4, 0.75);
        lot[o++] = 0;
        lot[o++] = rng.random();
        lot[o++] = 0;
      }
      this.lotusVao = this._makeInstancedQuad(this.pSprite, lot);
      this.lotusN = ln;
    }

    // 6. Lanterns, petals, butterflies, fireflies
    {
      const n = q.lanterns;
      const lan = new Float32Array(n * 7);
      let o = 0;
      for (let i = 0; i < n; i++) {
        const [x, y, z] = bankSample(3.0, 60.0, 20.0, -420.0, 1.2);
        lan[o++] = x; lan[o++] = y - 4; lan[o++] = z;
        lan[o++] = rng.uniform(0.45, 0.8); lan[o++] = 0; lan[o++] = rng.random(); lan[o++] = 0;
      }
      this.lanternsVao = this._makeInstancedQuad(this.pSprite, lan);
      this.lanternN = n;
    }

    {
      const n = q.petals;
      const pet = new Float32Array(n * 7);
      let o = 0;
      for (let i = 0; i < n; i++) {
        const [x, y, z] = bankSample(0.0, 25.0, 30.0, -330.0, 1.0);
        pet[o++] = x; pet[o++] = y + 12; pet[o++] = z;
        pet[o++] = rng.uniform(0.05, 0.09); pet[o++] = 0; pet[o++] = rng.random(); pet[o++] = 0;
      }
      this.petalsVao = this._makeInstancedQuad(this.pSprite, pet);
      this.petalN = n;
    }

    {
      const n = q.butterflies;
      const inst = new Float32Array(2 * n * 7);
      for (let i = 0; i < n; i++) {
        const [x, y, z] = bankSample(0.0, 7.0, -50.0, -200.0, 1.0);
        const by = Math.max(y, 0) + rng.uniform(0.9, 2.4);
        const sz = rng.uniform(0.2, 0.34);
        const ph = rng.random();
        // left wing
        let o = i * 7;
        inst[o] = x; inst[o + 1] = by; inst[o + 2] = z; inst[o + 3] = sz; inst[o + 4] = 0; inst[o + 5] = ph; inst[o + 6] = -1;
        // right wing
        o = (n + i) * 7;
        inst[o] = x; inst[o + 1] = by; inst[o + 2] = z; inst[o + 3] = sz; inst[o + 4] = 0; inst[o + 5] = ph; inst[o + 6] = 1;
      }
      this.bfliesVao = this._makeInstancedQuad(this.pBfly, inst);
      this.bflyN = 2 * n;
    }

    {
      const n = q.fireflies;
      const ff = new Float32Array(n * 10);
      let o = 0;
      for (let i = 0; i < n; i++) {
        const [x, y, z] = bankSample(0.0, 45.0, 30.0, -360.0, 1.3);
        const br = rng.uniform(0.8, 1.6);
        ff[o++] = x; ff[o++] = y + rng.uniform(0.4, 4.0); ff[o++] = z;
        ff[o++] = 1.0 * br; ff[o++] = 0.78 * br; ff[o++] = 0.4 * br;
        ff[o++] = rng.uniform(0.05, 0.1); ff[o++] = rng.random(); ff[o++] = 0; ff[o++] = 0;
      }
      const vao = this._track('vao', gl.createVertexArray());
      gl.bindVertexArray(vao);
      this._track('buf', this._buf(ff));
      const lp = gl.getAttribLocation(this.pGlow.prog, 'i_pos');
      const lc = gl.getAttribLocation(this.pGlow.prog, 'i_col');
      const lpr = gl.getAttribLocation(this.pGlow.prog, 'i_p');
      gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 3, gl.FLOAT, false, 40, 0);
      gl.enableVertexAttribArray(lc); gl.vertexAttribPointer(lc, 3, gl.FLOAT, false, 40, 12);
      gl.enableVertexAttribArray(lpr); gl.vertexAttribPointer(lpr, 4, gl.FLOAT, false, 40, 24);
      this.firefliesVao = vao;
      this.fireflyN = n;
    }

    gl.bindVertexArray(null);
    // Rebuild MSAA target if sample count changed
    if (this.W > 0 && this.H > 0) this._rebuildTargets(this.W, this.H);
  }

  _disposeTargets() {
    if (!this.targets) return;
    const gl = this.gl;
    for (const f of this.targets.fbos) gl.deleteFramebuffer(f);
    for (const t of this.targets.texs) gl.deleteTexture(t);
    for (const r of this.targets.rbs) gl.deleteRenderbuffer(r);
    this.targets = null;
  }

  _rebuildTargets(W, H) {
    this._disposeTargets();
    const gl = this.gl;
    const fbos = [];
    const texs = [];
    const rbs = [];

    const makeTex = (w, h, useHDR) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      const internalFmt = useHDR ? gl.RGBA16F : gl.RGBA8;
      const type = useHDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      texs.push(t);
      return t;
    };

    const makeFbo = (tex, withDepth = false, w = W, h = H) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (withDepth) {
        const dr = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, dr);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dr);
        rbs.push(dr);
      }
      fbos.push(f);
      return f;
    };

    const buildSet = (useHDR) => {
      const sceneT = makeTex(W, H, useHDR);
      const sceneF = makeFbo(sceneT, false, W, H);
      const reflW = Math.max(2, W >> 1);
      const reflH = Math.max(2, H >> 1);
      const reflT = makeTex(reflW, reflH, useHDR);
      const reflF = makeFbo(reflT, true, reflW, reflH);

      const q1W = Math.max(2, W >> 2);
      const q1H = Math.max(2, H >> 2);
      const q1T = [makeTex(q1W, q1H, useHDR), makeTex(q1W, q1H, useHDR)];
      const q1F = [makeFbo(q1T[0]), makeFbo(q1T[1])];

      const q2W = Math.max(2, W >> 3);
      const q2H = Math.max(2, H >> 3);
      const q2T = [makeTex(q2W, q2H, useHDR), makeTex(q2W, q2H, useHDR)];
      const q2F = [makeFbo(q2T[0]), makeFbo(q2T[1])];

      const raysT = makeTex(q1W, q1H, useHDR);
      const raysF = makeFbo(raysT);

      const reqSamples = this.quality ? this.quality.msaa : 4;
      const samples = Math.min(reqSamples, this.maxSamples);
      let msF = null;
      if (samples > 0) {
        const mf = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, mf);
        const cr = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, cr);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, useHDR ? gl.RGBA16F : gl.RGBA8, W, H);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, cr);
        const dr = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, dr);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, W, H);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dr);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
          msF = mf;
          fbos.push(mf);
          rbs.push(cr, dr);
        } else {
          gl.deleteFramebuffer(mf);
          gl.deleteRenderbuffer(cr);
          gl.deleteRenderbuffer(dr);
        }
      }
      // Fallback non-MSAA scene FBO with depth
      let mainF = msF;
      if (!mainF) {
        const dr = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, dr);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
        gl.bindFramebuffer(gl.FRAMEBUFFER, sceneF);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dr);
        rbs.push(dr);
        mainF = sceneF;
      }

      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      return { ok, fbos, texs, rbs, msF, mainF, sceneT, sceneF, reflT, reflF, reflW, reflH, q1T, q1F, q1W, q1H, q2T, q2F, q2W, q2H, raysT, raysF };
    };

    let set = buildSet(this.useHDR);
    if (!set.ok && this.useHDR) {
      for (const f of set.fbos) gl.deleteFramebuffer(f);
      for (const t of set.texs) gl.deleteTexture(t);
      for (const r of set.rbs) gl.deleteRenderbuffer(r);
      this.useHDR = false;
      set = buildSet(false);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.targets = set;
  }

  resize(width, height, maxDpr = 1.75) {
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const W = Math.max(2, Math.floor(width * dpr));
    const H = Math.max(2, Math.floor(height * dpr));
    if (W === this.W && H === this.H) return;
    this.W = W;
    this.H = H;
    this.canvas.width = W;
    this.canvas.height = H;

    const aspect = W / H;
    // Match original 56 deg on 1080x1350 & widescreen, gently widen on ultra-tall phones
    const fovy = aspect < 0.72 ? Math.min(72, 56 + (0.72 - aspect) * 52) : 56.0;
    this.fovy = fovy;
    this.proj = perspective(fovy, aspect, 0.1, 1400.0);

    this._rebuildTargets(W, H);
  }

  _bindSharedUniforms(vp, cam, t, clip) {
    const gl = this.gl;
    const dusk = duskAt(t);
    for (const p of this.worldProgs) {
      gl.useProgram(p.prog);
      const u = p.u;
      if (u.vp != null) gl.uniformMatrix4fv(u.vp, false, vp);
      if (u.time != null) gl.uniform1f(u.time, t);
      if (u.cam_pos != null) gl.uniform3f(u.cam_pos, cam[0], cam[1], cam[2]);
      if (u.sun_dir != null) gl.uniform3f(u.sun_dir, SUN_DIR[0], SUN_DIR[1], SUN_DIR[2]);
      if (u.dusk != null) gl.uniform1f(u.dusk, dusk);
      if (u.clip_below != null) gl.uniform1f(u.clip_below, clip);
      if (u.sky_tex != null) gl.uniform1i(u.sky_tex, 7);
    }
  }

  _drawWorld(vp, view, cam, t, reflection = false) {
    const gl = this.gl;
    this._bindSharedUniforms(vp, cam, t, reflection ? 1.0 : 0.0);

    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.sky);

    // 1. Sky
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.pSky.prog);
    gl.uniformMatrix4fv(this.pSky.u.inv_vp, false, invert4(vp));
    gl.bindVertexArray(this.screenQuads.get(this.pSky));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2. Solid opaque world
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);

    // Camera right & up rows of column-major view matrix
    const R = [view[0], view[4], view[8]];
    const U = reflection ? [-view[1], -view[5], -view[9]] : [view[1], view[5], view[9]];

    gl.useProgram(this.pTer.prog);
    gl.bindVertexArray(this.terrainVao);
    gl.drawElements(gl.TRIANGLES, this.terrainIdxCount, gl.UNSIGNED_INT, 0);

    gl.useProgram(this.pSolid.prog);
    gl.bindVertexArray(this.pinesVao);
    gl.drawArrays(gl.TRIANGLES, 0, this.pinesVertCount);

    gl.bindVertexArray(this.trunksVao);
    gl.drawArrays(gl.TRIANGLES, 0, this.trunksVertCount);

    // Cherry blossoms
    gl.useProgram(this.pSprite.prog);
    gl.uniform3f(this.pSprite.u.cam_right, R[0], R[1], R[2]);
    gl.uniform3f(this.pSprite.u.cam_up, U[0], U[1], U[2]);
    gl.uniform1i(this.pSprite.u.kind, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.cherry);
    gl.uniform1i(this.pSprite.u.tex, 0);
    gl.bindVertexArray(this.blossomsVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.blossomN);

    if (!reflection) {
      // Grass
      gl.useProgram(this.pGrass.prog);
      gl.bindVertexArray(this.grassVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 3, this.grassN);

      // Cosmos flowers (stems then heads)
      gl.useProgram(this.pFlower.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex.cosmos);
      gl.uniform1i(this.pFlower.u.tex, 0);
      gl.bindVertexArray(this.flowersVao);
      gl.uniform1f(this.pFlower.u.stem, 1.0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.flowerN);
      gl.uniform1f(this.pFlower.u.stem, 0.0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.flowerN);

      // River mirroring the world above
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.pWater.prog);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.targets.reflT);
      gl.uniform1i(this.pWater.u.refl, 1);
      gl.uniform2f(this.pWater.u.res, this.W, this.H);
      gl.bindVertexArray(this.waterVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);

      // Lily pads
      gl.useProgram(this.pPad.prog);
      gl.bindVertexArray(this.padsVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.padN);

      // Golden lotus
      gl.useProgram(this.pSprite.prog);
      gl.uniform1i(this.pSprite.u.kind, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex.lotus);
      gl.bindVertexArray(this.lotusVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.lotusN);

      // Falling petals
      gl.uniform1i(this.pSprite.u.kind, 3);
      gl.bindTexture(gl.TEXTURE_2D, this.tex.cherry);
      gl.bindVertexArray(this.petalsVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.petalN);

      // Flapping butterflies
      gl.useProgram(this.pBfly.prog);
      gl.bindTexture(gl.TEXTURE_2D, this.tex.butterfly);
      gl.uniform1i(this.pBfly.u.tex, 0);
      gl.bindVertexArray(this.bfliesVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.bflyN);
    }

    // Glowing lanterns
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.pSprite.prog);
    gl.uniform1i(this.pSprite.u.kind, 2);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.lantern);
    gl.bindVertexArray(this.lanternsVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.lanternN);

    // Fireflies (additive glow points)
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.pGlow.prog);
    const pxScale = (this.H * (reflection ? 0.5 : 1.0)) / (2 * Math.tan(((this.fovy || 56) * Math.PI) / 360));
    gl.uniform1f(this.pGlow.u.px_scale, pxScale);
    gl.bindVertexArray(this.firefliesVao);
    gl.drawArrays(gl.POINTS, 0, this.fireflyN);

    // Cloud sea while descending at the start
    if (cam[1] > 40 && !reflection) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.pCloud.prog);
      gl.bindVertexArray(this.cloudVao);
      const fade = smooth(40, 70, cam[1]);
      for (const [ly, sd] of [[84.0, 0.0], [90.0, 1.0], [96.0, 2.0]]) {
        gl.uniform1f(this.pCloud.u.layer_y, ly);
        gl.uniform1f(this.pCloud.u.seed, sd);
        gl.uniform1f(this.pCloud.u.fade, fade);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    gl.disable(gl.BLEND);
  }

  render(t, lookYaw = 0, lookPitch = 0, animTime = t) {
    if (!this.targets || !this.tex || !this.quality || this.disposed) return;
    const gl = this.gl;
    const T = this.targets;
    const { pos: cam, tgt, roll } = cameraAt(t, lookYaw, lookPitch);
    const view = lookAt(cam, tgt, roll);
    const vp = mul4(this.proj, view);

    // 1. Planar reflection pass
    const flipY = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const rview = mul4(view, flipY);
    const rvp = mul4(this.proj, rview);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.reflF);
    gl.viewport(0, 0, T.reflW, T.reflH);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.frontFace(gl.CW);
    this._drawWorld(rvp, rview, [cam[0], -cam[1], cam[2]], animTime, true);
    gl.frontFace(gl.CCW);

    // 2. Main world pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.mainF);
    gl.viewport(0, 0, this.W, this.H);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this._drawWorld(vp, view, cam, animTime, false);

    if (T.msF) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.msF);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.sceneF);
      gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }

    // 3. Bloom & god rays
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.FRAMEBUFFER, T.q1F[0]);
    gl.viewport(0, 0, T.q1W, T.q1H);
    gl.useProgram(this.pBright.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, T.sceneT);
    gl.uniform1i(this.pBright.u.src, 0);
    gl.uniform1f(this.pBright.u.thr, this.useHDR ? 1.05 : 0.72);
    gl.bindVertexArray(this.screenQuads.get(this.pBright));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    const blurPass = (fbo, w, h, srcTex, dx, dy) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, w, h);
      gl.useProgram(this.pBlur.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform1i(this.pBlur.u.src, 0);
      gl.uniform2f(this.pBlur.u.dir, dx, dy);
      gl.bindVertexArray(this.screenQuads.get(this.pBlur));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    blurPass(T.q1F[1], T.q1W, T.q1H, T.q1T[0], 1.4 / T.q1W, 0);
    blurPass(T.q1F[0], T.q1W, T.q1H, T.q1T[1], 0, 1.4 / T.q1H);
    blurPass(T.q2F[0], T.q2W, T.q2H, T.q1T[0], 1.0 / T.q1W, 0);
    blurPass(T.q2F[1], T.q2W, T.q2H, T.q2T[0], 2.5 / T.q2W, 0);
    blurPass(T.q2F[0], T.q2W, T.q2H, T.q2T[1], 0, 2.5 / T.q2H);

    // Sun screen coordinates for god rays
    const sp = mulMat4Vec4(vp, [
      cam[0] + SUN_DIR[0] * 500,
      cam[1] + SUN_DIR[1] * 500,
      cam[2] + SUN_DIR[2] * 500,
      1.0,
    ]);
    let rayAmt = 0.0;
    let lightX = 0.5;
    let lightY = 1.2;
    if (sp[3] > 0) {
      lightX = (sp[0] / sp[3]) * 0.5 + 0.5;
      lightY = (sp[1] / sp[3]) * 0.5 + 0.5;
      rayAmt = 0.35 * Math.max(0.0, 1 - Math.max(Math.abs(lightX - 0.5), Math.abs(lightY - 0.5) * 0.8) * 1.1);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, T.raysF);
    gl.viewport(0, 0, T.q1W, T.q1H);
    gl.useProgram(this.pRays.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, T.q1T[0]);
    gl.uniform1i(this.pRays.u.src, 0);
    gl.uniform2f(this.pRays.u.light, lightX, lightY);
    gl.bindVertexArray(this.screenQuads.get(this.pRays));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 4. Final composite to canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.W, this.H);
    gl.useProgram(this.pFinal.prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.sceneT); gl.uniform1i(this.pFinal.u.scene, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.q1T[0]);  gl.uniform1i(this.pFinal.u.bloom1, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, T.q2T[0]);  gl.uniform1i(this.pFinal.u.bloom2, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, T.raysT);   gl.uniform1i(this.pFinal.u.rays, 3);
    gl.uniform1f(this.pFinal.u.time, animTime);
    gl.uniform1f(this.pFinal.u.ray_amt, rayAmt);
    const cloudIn = cam[1] > 78 ? 0.85 * Math.pow(Math.max(0.0, 1 - Math.abs(cam[1] - 90) / 9), 1.5) : 0.0;
    gl.uniform1f(this.pFinal.u.cloud_in, cloudIn);
    gl.uniform1f(this.pFinal.u.fade_in, Math.min(1.0, 0.72 + animTime / 0.4));
    gl.bindVertexArray(this.screenQuads.get(this.pFinal));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  dispose() {
    this.disposed = true;
    const gl = this.gl;
    this._disposeQualityMeshes();
    this._disposeTargets();
    if (this.tex) Object.values(this.tex).forEach((t) => gl.deleteTexture(t));
    if (this.terrainVao) gl.deleteVertexArray(this.terrainVao);
    if (this.waterVao) gl.deleteVertexArray(this.waterVao);
    if (this.cloudVao) gl.deleteVertexArray(this.cloudVao);
    if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
    this.worldProgs.forEach((p) => gl.deleteProgram(p.prog));
    for (const p of [this.pBright, this.pBlur, this.pRays, this.pFinal]) gl.deleteProgram(p.prog);
  }
}

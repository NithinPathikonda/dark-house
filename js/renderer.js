(function () {
  window.DarkHouse = window.DarkHouse || {};
  const { Mat4 } = window.DarkHouse.Math;

  const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec2 a_uv;

uniform mat4 u_viewProj;
uniform mat4 u_model;

out vec3 v_worldPos;
out vec3 v_worldNormal;
out vec2 v_uv;

void main() {
  vec4 worldPos = u_model * vec4(a_pos, 1.0);
  v_worldPos = worldPos.xyz;
  v_worldNormal = mat3(u_model) * a_normal;
  v_uv = a_uv;
  gl_Position = u_viewProj * worldPos;
}
`;

  const FRAG_SRC = `#version 300 es
precision highp float;

const int MAX_LIGHTS = 6;

in vec3 v_worldPos;
in vec3 v_worldNormal;
in vec2 v_uv;

uniform sampler2D u_tex;
uniform vec3 u_tint;
uniform vec3 u_emissive;
uniform float u_shininess;

uniform vec3 u_cameraPos;
uniform vec3 u_flashPos;
uniform vec3 u_flashDir;
uniform float u_flashPower;

uniform float u_brightness;
uniform float u_lightning;
uniform float u_fogDensity;

uniform vec3 u_lightPos[MAX_LIGHTS];
uniform vec3 u_lightColor[MAX_LIGHTS];
uniform float u_lightRadius[MAX_LIGHTS];

out vec4 outColor;

void main() {
  vec4 texColor = texture(u_tex, v_uv);
  vec3 albedo = texColor.rgb * u_tint;
  vec3 N = normalize(v_worldNormal);
  vec3 V = normalize(u_cameraPos - v_worldPos);

  // Faint cold ambient darkness + lightning storm wash
  vec3 ambient = vec3(0.018, 0.020, 0.029) * u_brightness;
  ambient += vec3(0.11, 0.14, 0.24) * u_lightning;
  vec3 lighting = ambient;

  // Player flashlight spotlight with soft wide peripheral spill
  if (u_flashPower > 0.001) {
    vec3 toFrag = v_worldPos - u_flashPos;
    float dist = length(toFrag);
    vec3 Ldir = toFrag / max(dist, 0.0001);
    vec3 L = -Ldir;

    float theta = dot(Ldir, normalize(u_flashDir));
    float innerCone = 0.968; // ~14.5 deg
    float outerCone = 0.855; // ~31 deg
    float spillCone = 0.650; // ~49 deg

    float mainSpot = clamp((theta - outerCone) / (innerCone - outerCone), 0.0, 1.0);
    mainSpot = mainSpot * mainSpot * (3.0 - 2.0 * mainSpot);
    float spillSpot = clamp((theta - spillCone) / (1.0 - spillCone), 0.0, 1.0) * 0.22;
    float spot = max(mainSpot, spillSpot);

    float atten = 1.0 / (1.0 + 0.055 * dist + 0.026 * dist * dist);
    float ndotl = max(dot(N, L), 0.0);

    vec3 flashCol = vec3(1.0, 0.93, 0.80) * u_flashPower * spot * atten;
    lighting += flashCol * (0.28 + 1.18 * ndotl) * 2.15;

    if (ndotl > 0.0 && u_shininess > 0.0) {
      vec3 H = normalize(L + V);
      float spec = pow(max(dot(N, H), 0.0), max(u_shininess, 1.0));
      lighting += flashCol * spec * 0.42;
    }
  }

  // Dynamic point lights (foyer bulb, fireplace embers, kitchen flicker, key glint, etc.)
  for (int i = 0; i < MAX_LIGHTS; i++) {
    float radius = u_lightRadius[i];
    if (radius <= 0.01) continue;
    vec3 lVec = u_lightPos[i] - v_worldPos;
    float d = length(lVec);
    if (d >= radius) continue;
    vec3 L = lVec / max(d, 0.0001);
    float falloff = 1.0 - clamp(d / radius, 0.0, 1.0);
    falloff = falloff * falloff;
    float ndotl = max(dot(N, L), 0.0);
    lighting += u_lightColor[i] * falloff * (0.26 + 0.92 * ndotl);

    if (ndotl > 0.0 && u_shininess > 0.0) {
      vec3 H = normalize(L + V);
      float spec = pow(max(dot(N, H), 0.0), max(u_shininess, 1.0));
      lighting += u_lightColor[i] * falloff * spec * 0.35;
    }
  }

  vec3 color = albedo * lighting + u_emissive * texColor.rgb;

  // Exponential distance fog into obsidian darkness
  float viewDist = length(v_worldPos - u_cameraPos);
  float fogFactor = 1.0 - exp(-u_fogDensity * u_fogDensity * viewDist * viewDist);
  fogFactor = clamp(fogFactor, 0.0, 1.0);
  vec3 fogColor = vec3(0.007, 0.008, 0.012) + vec3(0.025, 0.032, 0.055) * u_lightning;
  color = mix(color, fogColor, fogFactor);

  // Subtle gamma & filmic rolloff
  color = color / (vec3(1.0) + color * 0.38);
  float invGamma = 1.0 / clamp(2.05 + (u_brightness - 1.0) * 0.55, 1.5, 2.7);
  color = pow(max(color, vec3(0.0)), vec3(invGamma));

  outColor = vec4(color, 1.0);
}
`;

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error("Shader compile error: " + log);
    }
    return shader;
  }

  class MeshBuilder {
    constructor() {
      this.data = [];
      this.vertexCount = 0;
    }

    pushVertex(x, y, z, nx, ny, nz, u, v) {
      this.data.push(x, y, z, nx, ny, nz, u, v);
      this.vertexCount++;
    }

    addQuad(p0, p1, p2, p3, normal, u0, v0, u1, v1) {
      const nx = normal[0], ny = normal[1], nz = normal[2];
      // Two CCW triangles
      this.pushVertex(p0[0], p0[1], p0[2], nx, ny, nz, u0, v1);
      this.pushVertex(p1[0], p1[1], p1[2], nx, ny, nz, u1, v1);
      this.pushVertex(p2[0], p2[1], p2[2], nx, ny, nz, u1, v0);

      this.pushVertex(p0[0], p0[1], p0[2], nx, ny, nz, u0, v1);
      this.pushVertex(p2[0], p2[1], p2[2], nx, ny, nz, u1, v0);
      this.pushVertex(p3[0], p3[1], p3[2], nx, ny, nz, u0, v0);
    }

    addBox(cx, cy, cz, w, h, d, uvScaleX, uvScaleY) {
      const hx = w * 0.5;
      const hy = h * 0.5;
      const hz = d * 0.5;
      const x0 = cx - hx, x1 = cx + hx;
      const y0 = cy - hy, y1 = cy + hy;
      const z0 = cz - hz, z1 = cz + hz;
      const sx = uvScaleX !== undefined ? uvScaleX : 1.0;
      const sy = uvScaleY !== undefined ? uvScaleY : 1.0;

      // +Z (front)
      this.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], 0, 0, sx, sy);
      // -Z (back)
      this.addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], 0, 0, sx, sy);
      // +X (right)
      this.addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], 0, 0, sx, sy);
      // -X (left)
      this.addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], 0, 0, sx, sy);
      // +Y (top)
      this.addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], 0, 0, sx, sy);
      // -Y (bottom)
      this.addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], 0, 0, sx, sy);
    }

    // Smooth-shaded deformed ellipsoid (accumulated averaged vertex normals)
    addDeformedSphere(cx, cy, cz, rx, ry, rz, latSegs, lonSegs, deformFn) {
      const lat = Math.max(4, latSegs || 14);
      const lon = Math.max(6, lonSegs || 18);
      const cols = lon + 1;
      const verts = new Array((lat + 1) * cols);
      const norms = new Array((lat + 1) * cols);
      const uvs = new Array((lat + 1) * cols);

      for (let i = 0; i <= lat; i++) {
        const v = i / lat;
        const phi = v * Math.PI;
        const sp = Math.sin(phi);
        const cp = Math.cos(phi);
        for (let j = 0; j <= lon; j++) {
          const u = j / lon;
          const theta = u * Math.PI * 2.0;
          const ux = sp * Math.sin(theta);
          const uy = cp;
          const uz = sp * Math.cos(theta);
          let lx = ux * rx;
          let ly = uy * ry;
          let lz = uz * rz;
          if (deformFn) {
            const p = deformFn(ux, uy, uz, lx, ly, lz);
            lx = p[0]; ly = p[1]; lz = p[2];
          }
          const idx = i * cols + j;
          verts[idx] = [cx + lx, cy + ly, cz + lz];
          norms[idx] = [0, 0, 0];
          uvs[idx] = [u, v];
        }
      }

      const tris = [];
      const accumTri = (a, b, c) => {
        const p0 = verts[a], p1 = verts[b], p2 = verts[c];
        const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
        const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        norms[a][0] += nx; norms[a][1] += ny; norms[a][2] += nz;
        norms[b][0] += nx; norms[b][1] += ny; norms[b][2] += nz;
        norms[c][0] += nx; norms[c][1] += ny; norms[c][2] += nz;
        tris.push(a, b, c);
      };

      for (let i = 0; i < lat; i++) {
        for (let j = 0; j < lon; j++) {
          const a = i * cols + j;
          const b = (i + 1) * cols + j;
          const c = (i + 1) * cols + j + 1;
          const d = i * cols + j + 1;
          if (i > 0) accumTri(a, b, c);
          if (i < lat - 1) accumTri(a, c, d);
        }
      }

      // Weld normals across longitude seam and poles for seamless smooth shading
      for (let i = 0; i <= lat; i++) {
        const a = i * cols;
        const b = i * cols + lon;
        const sx = norms[a][0] + norms[b][0];
        const sy = norms[a][1] + norms[b][1];
        const sz = norms[a][2] + norms[b][2];
        norms[a] = [sx, sy, sz];
        norms[b] = [sx, sy, sz];
      }

      for (let k = 0; k < norms.length; k++) {
        const n = norms[k];
        const len = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
        if (len > 1e-8) {
          n[0] /= len; n[1] /= len; n[2] /= len;
        } else {
          n[0] = verts[k][0] - cx;
          n[1] = verts[k][1] - cy;
          n[2] = verts[k][2] - cz;
          const fl = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1;
          n[0] /= fl; n[1] /= fl; n[2] /= fl;
        }
      }

      for (let t = 0; t < tris.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const idx = tris[t + k];
          const p = verts[idx];
          const n = norms[idx];
          const uv = uvs[idx];
          this.pushVertex(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1]);
        }
      }
    }

    // Smooth-shaded curved & tapered organic tube using parallel-transport frames
    addTaperedTube(rings, segments, uvScaleV) {
      if (!rings || rings.length < 2) return;
      const segs = Math.max(5, segments || 10);
      const cols = segs + 1;
      const numRings = rings.length;
      const scaleV = uvScaleV !== undefined ? uvScaleV : 1.0;

      const tangents = new Array(numRings);
      for (let i = 0; i < numRings; i++) {
        const prev = rings[Math.max(0, i - 1)];
        const next = rings[Math.min(numRings - 1, i + 1)];
        let tx = next.x - prev.x;
        let ty = next.y - prev.y;
        let tz = next.z - prev.z;
        const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
        tangents[i] = [tx / tl, ty / tl, tz / tl];
      }

      const normVec = (v) => {
        const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
        return [v[0] / l, v[1] / l, v[2] / l];
      };
      const cross = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

      // Initial orthonormal frame perpendicular to tangent[0]
      const t0 = tangents[0];
      const ref = Math.abs(t0[0]) < 0.85 ? [1, 0, 0] : [0, 0, 1];
      let side = normVec(cross(t0, ref));
      let fwd = normVec(cross(side, t0));

      const verts = new Array(numRings * cols);
      const norms = new Array(numRings * cols);
      const uvs = new Array(numRings * cols);

      for (let i = 0; i < numRings; i++) {
        const rg = rings[i];
        const t = tangents[i];
        if (i > 0) {
          // Parallel-transport side vector to avoid twisting
          const d = dot(side, t);
          side = normVec([side[0] - t[0] * d, side[1] - t[1] * d, side[2] - t[2] * d]);
          fwd = normVec(cross(side, t));
        }
        const rx = rg.rx !== undefined ? rg.rx : 0.05;
        const rz = rg.rz !== undefined ? rg.rz : rx;
        const vCoord = (i / (numRings - 1)) * scaleV;

        for (let j = 0; j <= segs; j++) {
          const uCoord = j / segs;
          const a = uCoord * Math.PI * 2.0;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const ox = side[0] * ca * rx + fwd[0] * sa * rz;
          const oy = side[1] * ca * rx + fwd[1] * sa * rz;
          const oz = side[2] * ca * rx + fwd[2] * sa * rz;
          const idx = i * cols + j;
          verts[idx] = [rg.x + ox, rg.y + oy, rg.z + oz];
          norms[idx] = [0, 0, 0];
          uvs[idx] = [uCoord, vCoord];
        }
      }

      const tris = [];
      const accumTri = (a, b, c) => {
        const p0 = verts[a], p1 = verts[b], p2 = verts[c];
        const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
        const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
        const nx = e1y * e2z - e1z * e2y;
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        norms[a][0] += nx; norms[a][1] += ny; norms[a][2] += nz;
        norms[b][0] += nx; norms[b][1] += ny; norms[b][2] += nz;
        norms[c][0] += nx; norms[c][1] += ny; norms[c][2] += nz;
        tris.push(a, b, c);
      };

      for (let i = 0; i < numRings - 1; i++) {
        for (let j = 0; j < segs; j++) {
          const a = i * cols + j;
          const b = (i + 1) * cols + j;
          const c = (i + 1) * cols + j + 1;
          const d = i * cols + j + 1;
          accumTri(a, b, c);
          accumTri(a, c, d);
        }
      }

      // Weld normals across seam
      for (let i = 0; i < numRings; i++) {
        const a = i * cols;
        const b = i * cols + segs;
        const sx = norms[a][0] + norms[b][0];
        const sy = norms[a][1] + norms[b][1];
        const sz = norms[a][2] + norms[b][2];
        norms[a] = [sx, sy, sz];
        norms[b] = [sx, sy, sz];
      }

      // Ensure normals point outward from each ring center
      for (let i = 0; i < numRings; i++) {
        const rg = rings[i];
        for (let j = 0; j <= segs; j++) {
          const idx = i * cols + j;
          const n = norms[idx];
          const p = verts[idx];
          const rad = [p[0] - rg.x, p[1] - rg.y, p[2] - rg.z];
          if (dot(n, rad) < 0) {
            n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2];
          }
          const len = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1;
          n[0] /= len; n[1] /= len; n[2] /= len;
        }
      }

      for (let t = 0; t < tris.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const idx = tris[t + k];
          const p = verts[idx];
          const n = norms[idx];
          const uv = uvs[idx];
          this.pushVertex(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1]);
        }
      }

      // Start & end rounded cap fans so limbs/ribs/claws are watertight
      const addCap = (ringIdx, outwardSign) => {
        const rg = rings[ringIdx];
        const t = tangents[ringIdx];
        const capNorm = [t[0] * outwardSign, t[1] * outwardSign, t[2] * outwardSign];
        const tipDist = ((rg.rx || 0.05) + (rg.rz || rg.rx || 0.05)) * 0.25;
        const cx = rg.x + capNorm[0] * tipDist;
        const cy = rg.y + capNorm[1] * tipDist;
        const cz = rg.z + capNorm[2] * tipDist;
        for (let j = 0; j < segs; j++) {
          const p1 = verts[ringIdx * cols + j];
          const p2 = verts[ringIdx * cols + j + 1];
          this.pushVertex(cx, cy, cz, capNorm[0], capNorm[1], capNorm[2], 0.5, 0.5);
          this.pushVertex(p1[0], p1[1], p1[2], norms[ringIdx * cols + j][0], norms[ringIdx * cols + j][1], norms[ringIdx * cols + j][2], 0.5, 0.5);
          this.pushVertex(p2[0], p2[1], p2[2], norms[ringIdx * cols + j + 1][0], norms[ringIdx * cols + j + 1][1], norms[ringIdx * cols + j + 1][2], 0.5, 0.5);
        }
      };
      addCap(0, -1);
      addCap(numRings - 1, 1);
    }

    upload(gl) {
      if (this.vertexCount === 0) return null;
      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.data), gl.STATIC_DRAW);

      const stride = 8 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * 4);

      gl.bindVertexArray(null);
      return { vao, vbo, count: this.vertexCount };
    }
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
      if (!gl) {
        throw new Error("WebGL2 is unavailable in this browser.");
      }
      this.gl = gl;

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error("Shader link error: " + gl.getProgramInfoLog(prog));
      }
      this.program = prog;
      gl.useProgram(prog);

      this.uniforms = {
        viewProj: gl.getUniformLocation(prog, "u_viewProj"),
        model: gl.getUniformLocation(prog, "u_model"),
        tex: gl.getUniformLocation(prog, "u_tex"),
        tint: gl.getUniformLocation(prog, "u_tint"),
        emissive: gl.getUniformLocation(prog, "u_emissive"),
        shininess: gl.getUniformLocation(prog, "u_shininess"),
        cameraPos: gl.getUniformLocation(prog, "u_cameraPos"),
        flashPos: gl.getUniformLocation(prog, "u_flashPos"),
        flashDir: gl.getUniformLocation(prog, "u_flashDir"),
        flashPower: gl.getUniformLocation(prog, "u_flashPower"),
        brightness: gl.getUniformLocation(prog, "u_brightness"),
        lightning: gl.getUniformLocation(prog, "u_lightning"),
        fogDensity: gl.getUniformLocation(prog, "u_fogDensity"),
        lightPos: [],
        lightColor: [],
        lightRadius: [],
      };

      for (let i = 0; i < 6; i++) {
        this.uniforms.lightPos.push(gl.getUniformLocation(prog, `u_lightPos[${i}]`));
        this.uniforms.lightColor.push(gl.getUniformLocation(prog, `u_lightColor[${i}]`));
        this.uniforms.lightRadius.push(gl.getUniformLocation(prog, `u_lightRadius[${i}]`));
      }

      gl.uniform1i(this.uniforms.tex, 0);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0.008, 0.009, 0.014, 1.0);

      this.textures = window.DarkHouse.Textures.createAll(gl);
      this.identity = Mat4.identity();

      // Reusable unit box mesh for dynamic entities (monster, pickups, props)
      const ub = new MeshBuilder();
      ub.addBox(0, 0, 0, 1, 1, 1, 1, 1);
      this.unitBox = ub.upload(gl);

      this.resize();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.width = w;
      this.height = h;
      this.gl.viewport(0, 0, w, h);
    }

    createMesh(builder) {
      return builder.upload(this.gl);
    }

    beginFrame(params) {
      const gl = this.gl;
      gl.useProgram(this.program);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const u = this.uniforms;
      gl.uniformMatrix4fv(u.viewProj, false, params.viewProj);
      gl.uniform3fv(u.cameraPos, params.cameraPos);
      gl.uniform3fv(u.flashPos, params.flashPos);
      gl.uniform3fv(u.flashDir, params.flashDir);
      gl.uniform1f(u.flashPower, params.flashPower);
      gl.uniform1f(u.brightness, params.brightness);
      gl.uniform1f(u.lightning, params.lightning);
      gl.uniform1f(u.fogDensity, params.fogDensity !== undefined ? params.fogDensity : 0.088);

      const lights = params.lights || [];
      for (let i = 0; i < 6; i++) {
        const l = lights[i];
        if (l) {
          gl.uniform3fv(u.lightPos[i], l.pos);
          gl.uniform3fv(u.lightColor[i], l.color);
          gl.uniform1f(u.lightRadius[i], l.radius);
        } else {
          gl.uniform3f(u.lightPos[i], 0, -100, 0);
          gl.uniform3f(u.lightColor[i], 0, 0, 0);
          gl.uniform1f(u.lightRadius[i], 0.0);
        }
      }
    }

    drawMesh(mesh, textureKey, modelMatrix, tint, emissive, shininess) {
      if (!mesh) return;
      const gl = this.gl;
      const u = this.uniforms;
      gl.bindVertexArray(mesh.vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[textureKey] || this.textures.white);
      gl.uniformMatrix4fv(u.model, false, modelMatrix || this.identity);
      gl.uniform3fv(u.tint, tint || [1, 1, 1]);
      gl.uniform3fv(u.emissive, emissive || [0, 0, 0]);
      gl.uniform1f(u.shininess, shininess !== undefined ? shininess : 18.0);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }

    drawBox(textureKey, modelMatrix, tint, emissive, shininess) {
      this.drawMesh(this.unitBox, textureKey, modelMatrix, tint, emissive, shininess);
    }
  }

  window.DarkHouse.Renderer = { Renderer, MeshBuilder };
})();

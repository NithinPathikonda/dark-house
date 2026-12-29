(function () {
  window.DarkHouse = window.DarkHouse || {};

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function dist2D(x1, z1, x2, z2) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    return Math.sqrt(dx * dx + dz * dz);
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function lerpAngle(a, b, t) {
    return a + normalizeAngle(b - a) * t;
  }

  const Vec3 = {
    create(x, y, z) {
      return [x || 0, y || 0, z || 0];
    },
    add(a, b) {
      return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    },
    sub(a, b) {
      return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    },
    scale(a, s) {
      return [a[0] * s, a[1] * s, a[2] * s];
    },
    dot(a, b) {
      return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    },
    cross(a, b) {
      return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
    },
    length(a) {
      return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    },
    normalize(a) {
      const len = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
      if (len < 1e-8) return [0, 0, 0];
      return [a[0] / len, a[1] / len, a[2] / len];
    },
  };

  // Column-major 4x4 matrix utilities matching WebGL conventions
  const Mat4 = {
    identity(out) {
      const m = out || new Float32Array(16);
      m[0] = 1; m[1] = 0; m[2] = 0; m[3] = 0;
      m[4] = 0; m[5] = 1; m[6] = 0; m[7] = 0;
      m[8] = 0; m[9] = 0; m[10] = 1; m[11] = 0;
      m[12] = 0; m[13] = 0; m[14] = 0; m[15] = 1;
      return m;
    },

    perspective(fovRad, aspect, near, far, out) {
      const m = out || new Float32Array(16);
      const f = 1.0 / Math.tan(fovRad * 0.5);
      const nf = 1.0 / (near - far);
      m[0] = f / aspect; m[1] = 0; m[2] = 0; m[3] = 0;
      m[4] = 0; m[5] = f; m[6] = 0; m[7] = 0;
      m[8] = 0; m[9] = 0; m[10] = (far + near) * nf; m[11] = -1;
      m[12] = 0; m[13] = 0; m[14] = 2 * far * near * nf; m[15] = 0;
      return m;
    },

    lookAt(eye, center, up, out) {
      const m = out || new Float32Array(16);
      const zx = eye[0] - center[0];
      const zy = eye[1] - center[1];
      const zz = eye[2] - center[2];
      let len = Math.sqrt(zx * zx + zy * zy + zz * zz);
      if (len < 1e-8) len = 1;
      const z0 = zx / len, z1 = zy / len, z2 = zz / len;

      let xx = up[1] * z2 - up[2] * z1;
      let xy = up[2] * z0 - up[0] * z2;
      let xz = up[0] * z1 - up[1] * z0;
      len = Math.sqrt(xx * xx + xy * xy + xz * xz);
      if (len < 1e-8) {
        xx = 1; xy = 0; xz = 0;
      } else {
        xx /= len; xy /= len; xz /= len;
      }

      const y0 = z1 * xz - z2 * xy;
      const y1 = z2 * xx - z0 * xz;
      const y2 = z0 * xy - z1 * xx;

      m[0] = xx; m[1] = y0; m[2] = z0; m[3] = 0;
      m[4] = xy; m[5] = y1; m[6] = z1; m[7] = 0;
      m[8] = xz; m[9] = y2; m[10] = z2; m[11] = 0;
      m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
      m[13] = -(y0 * eye[0] + y1 * eye[1] + y2 * eye[2]);
      m[14] = -(z0 * eye[0] + z1 * eye[1] + z2 * eye[2]);
      m[15] = 1;
      return m;
    },

    multiply(a, b, out) {
      const m = out || new Float32Array(16);
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
      const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
      const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

      for (let i = 0; i < 4; i++) {
        const b0 = b[i * 4];
        const b1 = b[i * 4 + 1];
        const b2 = b[i * 4 + 2];
        const b3 = b[i * 4 + 3];
        m[i * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
        m[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
        m[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
        m[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
      }
      return m;
    },

    translate(m, x, y, z, out) {
      const r = out || new Float32Array(16);
      if (r !== m) r.set(m);
      r[12] = m[0] * x + m[4] * y + m[8] * z + m[12];
      r[13] = m[1] * x + m[5] * y + m[9] * z + m[13];
      r[14] = m[2] * x + m[6] * y + m[10] * z + m[14];
      r[15] = m[3] * x + m[7] * y + m[11] * z + m[15];
      return r;
    },

    rotateX(m, rad, out) {
      const s = Math.sin(rad);
      const c = Math.cos(rad);
      const r = Mat4.identity();
      r[5] = c; r[6] = s; r[9] = -s; r[10] = c;
      return Mat4.multiply(m, r, out);
    },

    rotateY(m, rad, out) {
      const s = Math.sin(rad);
      const c = Math.cos(rad);
      const r = Mat4.identity();
      r[0] = c; r[2] = -s; r[8] = s; r[10] = c;
      return Mat4.multiply(m, r, out);
    },

    rotateZ(m, rad, out) {
      const s = Math.sin(rad);
      const c = Math.cos(rad);
      const r = Mat4.identity();
      r[0] = c; r[1] = s; r[4] = -s; r[5] = c;
      return Mat4.multiply(m, r, out);
    },

    scale(m, x, y, z, out) {
      const r = out || new Float32Array(16);
      r[0] = m[0] * x; r[1] = m[1] * x; r[2] = m[2] * x; r[3] = m[3] * x;
      r[4] = m[4] * y; r[5] = m[5] * y; r[6] = m[6] * y; r[7] = m[7] * y;
      r[8] = m[8] * z; r[9] = m[9] * z; r[10] = m[10] * z; r[11] = m[11] * z;
      r[12] = m[12]; r[13] = m[13]; r[14] = m[14]; r[15] = m[15];
      return r;
    },

    fromTRS(pos, rot, scale, out) {
      let m = Mat4.identity(out);
      Mat4.translate(m, pos[0], pos[1], pos[2], m);
      if (rot) {
        if (rot[1]) Mat4.rotateY(m, rot[1], m);
        if (rot[0]) Mat4.rotateX(m, rot[0], m);
        if (rot[2]) Mat4.rotateZ(m, rot[2], m);
      }
      if (scale) {
        Mat4.scale(m, scale[0], scale[1], scale[2], m);
      }
      return m;
    },
  };

  // Camera convention: yaw=0 faces -Z; increasing yaw turns right (toward +X)
  function forwardFromYawPitch(yaw, pitch) {
    const cp = Math.cos(pitch);
    return [
      Math.sin(yaw) * cp,
      Math.sin(pitch),
      -Math.cos(yaw) * cp,
    ];
  }

  function rightFromYaw(yaw) {
    return [Math.cos(yaw), 0, Math.sin(yaw)];
  }

  window.DarkHouse.Math = {
    clamp,
    lerp,
    dist2D,
    normalizeAngle,
    lerpAngle,
    Vec3,
    Mat4,
    forwardFromYawPitch,
    rightFromYaw,
  };
})();

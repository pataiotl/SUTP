(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SUTSolver = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 4-point Gauss-Legendre quadrature on [-1, 1] (exact up to degree 7 polynomials)
  const GAUSS4_X = [
    -0.86113631159405257522,
    -0.33998104358485626480,
     0.33998104358485626480,
     0.86113631159405257522
  ];
  const GAUSS4_W = [
     0.34785484513745385737,
     0.65214515486254614263,
     0.65214515486254614263,
     0.34785484513745385737
  ];

  // 3-point Gauss-Legendre quadrature on [-1, 1] (exact up to degree 5 polynomials)
  const GAUSS3_X = [
    -0.77459666924148337704,
     0.0,
     0.77459666924148337704
  ];
  const GAUSS3_W = [
     0.55555555555555555556,
     0.88888888888888888889,
     0.55555555555555555556
  ];

  const LOAD_CASES = [
    { id: 'DL',       label: 'Case 1 (Dead)',         short: 'DL' },
    { id: 'LL',       label: 'Case 2 (Live)',         short: 'LL' },
    { id: 'WL',       label: 'Case 3 (Wind)',         short: 'WL' },
    { id: 'COMB1',    label: 'Comb 1: 1.2D + 1.6L',   short: '1.2D+1.6L', factors: { DL: 1.2, LL: 1.6 } },
    { id: 'ENVELOPE', label: 'Envelope (Max/Min)',    short: 'ENV',       isEnvelope: true }
  ];

  function zeros(n) {
    return new Array(n).fill(0);
  }

  function zeroMatrix(r, c) {
    const m = new Array(r);
    for (let i = 0; i < r; i++) {
      m[i] = new Array(c).fill(0);
    }
    return m;
  }

  function cloneMatrix(A) {
    return A.map(function (row) { return row.slice(); });
  }

  function matVec(A, x) {
    const r = A.length;
    const c = x.length;
    const y = new Array(r).fill(0);
    for (let i = 0; i < r; i++) {
      let s = 0;
      const row = A[i];
      for (let j = 0; j < c; j++) {
        s += row[j] * x[j];
      }
      y[i] = s;
    }
    return y;
  }

  function matMul(A, B) {
    const r = A.length;
    const inner = B.length;
    const c = B[0].length;
    const C = zeroMatrix(r, c);
    for (let i = 0; i < r; i++) {
      for (let k = 0; k < inner; k++) {
        const aik = A[i][k];
        if (aik === 0) continue;
        for (let j = 0; j < c; j++) {
          C[i][j] += aik * B[k][j];
        }
      }
    }
    return C;
  }

  function transpose(A) {
    const r = A.length;
    const c = A[0].length;
    const T = zeroMatrix(c, r);
    for (let i = 0; i < r; i++) {
      for (let j = 0; j < c; j++) {
        T[j][i] = A[i][j];
      }
    }
    return T;
  }

  /**
   * Project scalar load value from specified coordinate direction onto local (x', y') axes.
   * Global axes: +X right, +Y up. Local x' = (c, s), y' = (-s, c).
   */
  function projectLoad(val, dir, c, s) {
    switch (dir) {
      case 'Lx':
        return { lx: val, ly: 0, gx: val * c, gy: val * s };
      case 'Ly':
        return { lx: 0, ly: val, gx: -val * s, gy: val * c };
      case 'GX':
        return { lx: val * c, ly: -val * s, gx: val, gy: 0 };
      case 'GY-Proj': {
        const actual = val * Math.abs(c);
        return { lx: actual * s, ly: actual * c, gx: 0, gy: actual };
      }
      case 'GY':
      default:
        return { lx: val * s, ly: val * c, gx: 0, gy: val };
    }
  }

  function buildTransformMatrix(c, s) {
    return [
      [ c,  s, 0,  0,  0, 0],
      [-s,  c, 0,  0,  0, 0],
      [ 0,  0, 1,  0,  0, 0],
      [ 0,  0, 0,  c,  s, 0],
      [ 0,  0, 0, -s,  c, 0],
      [ 0,  0, 0,  0,  0, 1]
    ];
  }

  function buildLocalStiffness(E, A, I, L) {
    const L2 = L * L;
    const L3 = L2 * L;
    const a1 = (E * A) / L;
    const b1 = (12 * E * I) / L3;
    const b2 = (6 * E * I) / L2;
    const b3 = (4 * E * I) / L;
    const b4 = (2 * E * I) / L;
    return [
      [ a1,   0,   0, -a1,   0,   0],
      [  0,  b1,  b2,   0, -b1,  b2],
      [  0,  b2,  b3,   0, -b2,  b4],
      [-a1,   0,   0,  a1,   0,   0],
      [  0, -b1, -b2,   0,  b1, -b2],
      [  0,  b2,  b4,   0, -b2,  b3]
    ];
  }

  // Linear axial + Hermite cubic flexural shape functions at x in [0, L]
  function evalShapeFunctions(x, L) {
    const xi = x / L;
    const xi2 = xi * xi;
    const xi3 = xi2 * xi;
    return {
      Nu1: 1 - xi,
      Nu2: xi,
      Nv1: 1 - 3 * xi2 + 2 * xi3,
      Nt1: L * (xi - 2 * xi2 + xi3),
      Nv2: 3 * xi2 - 2 * xi3,
      Nt2: L * (-xi2 + xi3)
    };
  }

  // Derivatives of flexural shape functions dv/dx = theta(x)
  function evalFlexuralDerivatives(x, L) {
    const xi = x / L;
    const oneMinusXi = 1 - xi;
    return {
      dNv1: (-6 * xi * oneMinusXi) / L,
      dNt1: oneMinusXi * (1 - 3 * xi),
      dNv2: (6 * xi * oneMinusXi) / L,
      dNt2: xi * (3 * xi - 2)
    };
  }

  /**
   * Compute 6x1 local Fixed-End Force vector {f'0} using 4-point Gauss-Legendre
   * quadrature for partial/full trapezoidal loads and exact shape evaluations for point loads/moments.
   */
  function computeMemberFEF(member, geom, loads) {
    const L = geom.L;
    const c = geom.c;
    const s = geom.s;
    const x1 = geom.x1;
    const y1 = geom.y1;
    const f0 = zeros(6);
    const normalizedLoads = [];
    let appliedFx = 0;
    let appliedFy = 0;
    let appliedMzO = 0; // Moment about global origin (0,0)

    for (let idx = 0; idx < loads.length; idx++) {
      const ld = loads[idx];
      const type = ld.type || 'dist';

      if (type === 'dist') {
        let a = ld.a !== undefined ? Number(ld.a) : 0;
        let b = ld.b !== undefined ? Number(ld.b) : L;
        let w1 = Number(ld.w1 !== undefined ? ld.w1 : (ld.w || 0));
        let w2 = Number(ld.w2 !== undefined ? ld.w2 : w1);
        if (a > b) {
          const tmpX = a; a = b; b = tmpX;
          const tmpW = w1; w1 = w2; w2 = tmpW;
        }
        a = Math.max(0, Math.min(L, a));
        b = Math.max(0, Math.min(L, b));
        if (b <= a + 1e-12) continue;

        const dir = ld.direction || 'GY';
        const p1 = projectLoad(w1, dir, c, s);
        const p2 = projectLoad(w2, dir, c, s);

        const mid = 0.5 * (a + b);
        const half = 0.5 * (b - a);

        for (let g = 0; g < 4; g++) {
          const x = mid + half * GAUSS4_X[g];
          const weight = half * GAUSS4_W[g];
          const frac = (x - a) / (b - a);
          const wx = p1.lx + (p2.lx - p1.lx) * frac;
          const wy = p1.ly + (p2.ly - p1.ly) * frac;
          const gx = p1.gx + (p2.gx - p1.gx) * frac;
          const gy = p1.gy + (p2.gy - p1.gy) * frac;

          const N = evalShapeFunctions(x, L);
          f0[0] -= weight * wx * N.Nu1;
          f0[1] -= weight * wy * N.Nv1;
          f0[2] -= weight * wy * N.Nt1;
          f0[3] -= weight * wx * N.Nu2;
          f0[4] -= weight * wy * N.Nv2;
          f0[5] -= weight * wy * N.Nt2;

          const px = x1 + c * x;
          const py = y1 + s * x;
          appliedFx += weight * gx;
          appliedFy += weight * gy;
          appliedMzO += weight * (px * gy - py * gx);
        }

        normalizedLoads.push({
          type: 'dist',
          a: a,
          b: b,
          wx1: p1.lx,
          wx2: p2.lx,
          wy1: p1.ly,
          wy2: p2.ly
        });
      } else if (type === 'point') {
        let a = ld.a !== undefined ? Number(ld.a) : 0.5 * L;
        a = Math.max(0, Math.min(L, a));
        const P = Number(ld.P !== undefined ? ld.P : (ld.w1 || 0));
        const dir = ld.direction || 'GY';
        const pr = projectLoad(P, dir, c, s);
        const N = evalShapeFunctions(a, L);

        f0[0] -= pr.lx * N.Nu1;
        f0[1] -= pr.ly * N.Nv1;
        f0[2] -= pr.ly * N.Nt1;
        f0[3] -= pr.lx * N.Nu2;
        f0[4] -= pr.ly * N.Nv2;
        f0[5] -= pr.ly * N.Nt2;

        const px = x1 + c * a;
        const py = y1 + s * a;
        appliedFx += pr.gx;
        appliedFy += pr.gy;
        appliedMzO += (px * pr.gy - py * pr.gx);

        normalizedLoads.push({
          type: 'point',
          a: a,
          Px: pr.lx,
          Py: pr.ly
        });
      } else if (type === 'moment') {
        let a = ld.a !== undefined ? Number(ld.a) : 0.5 * L;
        a = Math.max(0, Math.min(L, a));
        const M0 = Number(ld.M0 !== undefined ? ld.M0 : (ld.M || 0));
        const dN = evalFlexuralDerivatives(a, L);

        f0[1] -= M0 * dN.dNv1;
        f0[2] -= M0 * dN.dNt1;
        f0[4] -= M0 * dN.dNv2;
        f0[5] -= M0 * dN.dNt2;

        appliedMzO += M0;

        normalizedLoads.push({
          type: 'moment',
          a: a,
          M0: M0
        });
      }
    }

    return {
      f0Local: f0,
      normalizedLoads: normalizedLoads,
      appliedGlobal: { fx: appliedFx, fy: appliedFy, mzO: appliedMzO }
    };
  }

  /**
   * Algebraic static condensation for released local rotational DOFs r in {2, 5}.
   */
  function condenseMember(kRaw, f0Raw, releaseStart, releaseEnd) {
    const k = cloneMatrix(kRaw);
    const f0 = f0Raw.slice();
    const releases = [];
    if (releaseStart) releases.push(2);
    if (releaseEnd) releases.push(5);

    for (let rIdx = 0; rIdx < releases.length; rIdx++) {
      const r = releases[rIdx];
      const krr = k[r][r];
      if (Math.abs(krr) <= 1e-12 * Math.abs(kRaw[r][r])) continue;
      const fr = f0[r];

      for (let a = 0; a < 6; a++) {
        if (a === r) continue;
        const factor = k[a][r] / krr;
        if (factor === 0) continue;
        f0[a] -= factor * fr;
        for (let b = 0; b < 6; b++) {
          if (b === r) continue;
          k[a][b] -= factor * k[r][b];
        }
      }

      for (let i = 0; i < 6; i++) {
        k[r][i] = 0;
        k[i][r] = 0;
      }
      f0[r] = 0;
    }

    if (releaseStart && releaseEnd) {
      const flexDofs = [1, 2, 4, 5];
      for (let i = 0; i < flexDofs.length; i++) {
        const fi = flexDofs[i];
        for (let j = 0; j < 6; j++) {
          k[fi][j] = 0;
          k[j][fi] = 0;
        }
      }
    }

    // Zero floating-point dust using per-entry reference magnitudes (dimensionally consistent)
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) {
        if (Math.abs(k[i][j]) < 1e-12 * Math.abs(kRaw[i][j])) k[i][j] = 0;
      }
    }

    return { kLocal: k, f0Local: f0 };
  }

  function getSupportRestraints(support) {
    if (!support || typeof support === 'string') {
      switch (support) {
        case 'pin':      return { rx: true,  ry: true,  rz: false, kx: 0, ky: 0, kz: 0, type: 'pin' };
        case 'roller-x': return { rx: false, ry: true,  rz: false, kx: 0, ky: 0, kz: 0, type: 'roller-x' };
        case 'roller-y': return { rx: true,  ry: false, rz: false, kx: 0, ky: 0, kz: 0, type: 'roller-y' };
        case 'fixed':    return { rx: true,  ry: true,  rz: true,  kx: 0, ky: 0, kz: 0, type: 'fixed' };
        case 'free':
        default:         return { rx: false, ry: false, rz: false, kx: 0, ky: 0, kz: 0, type: 'free' };
      }
    }
    const t = support.type || 'free';
    if (t === 'spring') {
      return {
        rx: !!support.rx,
        ry: !!support.ry,
        rz: !!support.rz,
        kx: Math.max(0, Number(support.kx) || 0),
        ky: Math.max(0, Number(support.ky) || 0),
        kz: Math.max(0, Number(support.kz) || 0),
        type: 'spring'
      };
    }
    const base = getSupportRestraints(t);
    base.kx = Math.max(0, Number(support.kx) || 0);
    base.ky = Math.max(0, Number(support.ky) || 0);
    base.kz = Math.max(0, Number(support.kz) || 0);
    return base;
  }

  /**
   * Gaussian elimination with scaled partial pivoting.
   */
  function solveLinearSystem(A_in, b_in) {
    const n = b_in.length;
    if (n === 0) return { ok: true, x: [] };

    const A = cloneMatrix(A_in);
    const b = b_in.slice();
    const scale = new Array(n);

    for (let i = 0; i < n; i++) {
      let rowMax = 0;
      for (let j = 0; j < n; j++) {
        const v = Math.abs(A[i][j]);
        if (v > rowMax) rowMax = v;
      }
      if (rowMax === 0) {
        return { ok: false, singularRow: i, reason: 'Zero stiffness row (unrestrained DOF / mechanism).' };
      }
      scale[i] = rowMax;
    }

    for (let k = 0; k < n - 1; k++) {
      let pivotRow = k;
      let maxRatio = Math.abs(A[k][k]) / scale[k];
      for (let i = k + 1; i < n; i++) {
        const ratio = Math.abs(A[i][k]) / scale[i];
        if (ratio > maxRatio) {
          maxRatio = ratio;
          pivotRow = i;
        }
      }

      if (maxRatio < 1e-11) {
        return { ok: false, singularRow: k, reason: 'Singular stiffness matrix (mechanism detected).' };
      }

      if (pivotRow !== k) {
        const tmpRow = A[k]; A[k] = A[pivotRow]; A[pivotRow] = tmpRow;
        const tmpB = b[k]; b[k] = b[pivotRow]; b[pivotRow] = tmpB;
        const tmpS = scale[k]; scale[k] = scale[pivotRow]; scale[pivotRow] = tmpS;
      }

      const akk = A[k][k];
      for (let i = k + 1; i < n; i++) {
        const factor = A[i][k] / akk;
        if (factor === 0) continue;
        A[i][k] = 0;
        for (let j = k + 1; j < n; j++) {
          A[i][j] -= factor * A[k][j];
        }
        b[i] -= factor * b[k];
      }
    }

    if (Math.abs(A[n - 1][n - 1]) / scale[n - 1] < 1e-11) {
      return { ok: false, singularRow: n - 1, reason: 'Singular stiffness matrix at last DOF (mechanism detected).' };
    }

    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = b[i];
      for (let j = i + 1; j < n; j++) {
        sum -= A[i][j] * x[j];
      }
      x[i] = sum / A[i][i];
      if (!Number.isFinite(x[i])) {
        return { ok: false, singularRow: i, reason: 'Non-finite displacement computed.' };
      }
    }

    return { ok: true, x: x };
  }

  /**
   * Build exact internal P(x), V(x), M(x) and double-integrated deflected shape
   * across N = 100 stations plus critical points (load discontinuities & zero-shear peaks).
   */
  function buildMemberStations(member, geom, fLocal, uLocal, normalizedLoads) {
    const L = geom.L;
    const c = geom.c;
    const s = geom.s;
    const E = member.section.E;
    const A = member.section.A;
    const I = member.section.I;
    const EA = E * A;
    const EI = E * I;

    // Internal forces at x = 0- (before any point load right at a = 0)
    const P_init = -fLocal[0];
    const V_init =  fLocal[1];
    const M_init = -fLocal[2];

    function evalInternal(x, includeAtX) {
      let P = P_init;
      let V = V_init;
      let M = M_init + V_init * x;

      for (let idx = 0; idx < normalizedLoads.length; idx++) {
        const ld = normalizedLoads[idx];
        if (ld.type === 'dist') {
          if (x > ld.a) {
            const xb = Math.min(x, ld.b);
            const span = ld.b - ld.a;
            const u = xb - ld.a;
            const kx = (ld.wx2 - ld.wx1) / span;
            const ky = (ld.wy2 - ld.wy1) / span;

            const ix = ld.wx1 * u + 0.5 * kx * u * u;
            const iy = ld.wy1 * u + 0.5 * ky * u * u;
            let my = 0.5 * ld.wy1 * u * u + (ky * u * u * u) / 6;
            if (x > ld.b) {
              my += iy * (x - ld.b);
            }

            P -= ix;
            V += iy;
            M += my;
          }
        } else if (ld.type === 'point') {
          const active = (x > ld.a + 1e-12) || (Math.abs(x - ld.a) <= 1e-12 && includeAtX);
          if (active) {
            P -= ld.Px;
            V += ld.Py;
            M += ld.Py * (x - ld.a);
          }
        } else if (ld.type === 'moment') {
          const active = (x > ld.a + 1e-12) || (Math.abs(x - ld.a) <= 1e-12 && includeAtX);
          if (active) {
            M -= ld.M0;
          }
        }
      }

      return { P: P, V: V, M: M };
    }

    // Collect critical x coordinates (boundaries of smooth sub-intervals)
    const critRaw = [0, L];
    const jumpSet = [];
    for (let idx = 0; idx < normalizedLoads.length; idx++) {
      const ld = normalizedLoads[idx];
      if (ld.type === 'dist') {
        critRaw.push(ld.a, ld.b);
        if (ld.wy1 * ld.wy2 < 0) {
          critRaw.push(ld.a + (ld.b - ld.a) * (-ld.wy1 / (ld.wy2 - ld.wy1)));
        }
        if (ld.wx1 * ld.wx2 < 0) {
          critRaw.push(ld.a + (ld.b - ld.a) * (-ld.wx1 / (ld.wx2 - ld.wx1)));
        }
      } else {
        critRaw.push(ld.a);
        if (ld.a > 1e-11 && ld.a < L - 1e-11) {
          jumpSet.push(ld.a);
        }
      }
    }

    // Add N = 100 uniform grid points
    const N_STATIONS = 100;
    const allRaw = critRaw.slice();
    for (let k = 0; k <= N_STATIONS; k++) {
      allRaw.push((k * L) / N_STATIONS);
    }

    function uniqueSorted(arr, clampEnds) {
      const sorted = arr.slice().sort(function (a, b) { return a - b; });
      const out = [];
      for (let i = 0; i < sorted.length; i++) {
        const val = Math.max(0, Math.min(L, sorted[i]));
        if (out.length === 0 || val - out[out.length - 1] > 1e-11 * Math.max(1, L)) {
          out.push(val);
        }
      }
      if (clampEnds && out.length > 0) {
        if (out[0] !== 0) out[0] = 0;
        out[out.length - 1] = L;
      }
      return out;
    }

    const baseXs = uniqueSorted(allRaw, true);

    // Detect zero-shear sign changes on smooth sub-intervals and bisect exact roots
    const roots = [];
    for (let i = 0; i < baseXs.length - 1; i++) {
      const xL = baseXs[i];
      const xR = baseXs[i + 1];
      const vL = evalInternal(xL, true).V;
      const vR = evalInternal(xR, false).V;
      if (vL * vR < 0) {
        let lo = xL;
        let hi = xR;
        let vlo = vL;
        for (let iter = 0; iter < 40; iter++) {
          const mid = 0.5 * (lo + hi);
          const vmid = evalInternal(mid, true).V;
          if (Math.abs(vmid) < 1e-13) {
            lo = hi = mid;
            break;
          }
          if (vlo * vmid <= 0) {
            hi = mid;
          } else {
            lo = mid;
            vlo = vmid;
          }
        }
        roots.push(0.5 * (lo + hi));
      }
    }

    const xs = uniqueSorted(baseXs.concat(roots), true);
    const uniqueJumps = uniqueSorted(jumpSet, false).filter(function (x) {
      return x > 1e-11 * L && x < L * (1 - 1e-11);
    });

    // March 3-point Gauss-Legendre double integration across each smooth sub-interval
    const nGrid = xs.length;
    const thetaRelArr = new Array(nGrid).fill(0);
    const vTildeArr = new Array(nGrid).fill(0);
    const uRelArr = new Array(nGrid).fill(0);

    let thetaRel = 0;
    let vTilde = 0;
    let uRel = 0;

    for (let i = 0; i < nGrid - 1; i++) {
      const x0 = xs[i];
      const x1 = xs[i + 1];
      const h = x1 - x0;
      const mid = 0.5 * (x0 + x1);
      const half = 0.5 * h;

      let dTheta = 0;
      let dVMoment = 0;
      let dU = 0;

      for (let g = 0; g < 3; g++) {
        const xg = mid + half * GAUSS3_X[g];
        const wg = half * GAUSS3_W[g];
        const st = evalInternal(xg, true);
        dTheta += wg * (st.M / EI);
        dVMoment += wg * ((x1 - xg) * st.M / EI);
        dU += wg * (st.P / EA);
      }

      vTilde += thetaRel * h + dVMoment;
      thetaRel += dTheta;
      uRel += dU;

      thetaRelArr[i + 1] = thetaRel;
      vTildeArr[i + 1] = vTilde;
      uRelArr[i + 1] = uRel;
    }

    // Enforce exact nodal displacement boundary conditions: v(0) = uLocal[1], v(L) = uLocal[4]
    const vTildeL = vTildeArr[nGrid - 1];
    const theta0 = (uLocal[4] - uLocal[1] - vTildeL) / L;

    function isJumpPoint(x) {
      for (let j = 0; j < uniqueJumps.length; j++) {
        if (Math.abs(x - uniqueJumps[j]) <= 1e-10 * Math.max(1, L)) return true;
      }
      return false;
    }

    const stations = [];
    for (let i = 0; i < nGrid; i++) {
      const x = xs[i];
      const uLoc = uLocal[0] + uRelArr[i];
      const vLoc = uLocal[1] + vTildeArr[i] + theta0 * x;
      const thetaLoc = theta0 + thetaRelArr[i];
      const dxGlobal = uLoc * c - vLoc * s;
      const dyGlobal = uLoc * s + vLoc * c;
      const dispMag = Math.hypot(dxGlobal, dyGlobal);

      if (i === 0) {
        // Include loads right at a = 0 so x = 0+ matches beam internal state
        const st = evalInternal(0, true);
        stations.push({
          x: 0, after: true,
          P: st.P, V: st.V, M: st.M,
          u: uLoc, v: vLoc, theta: thetaLoc,
          dxGlobal: dxGlobal, dyGlobal: dyGlobal, dispMag: dispMag
        });
      } else if (i === nGrid - 1) {
        // Exclude point loads right at a = L so x = L- satisfies M(L-) = +fLocal[5]
        const st = evalInternal(L, false);
        stations.push({
          x: L, after: false,
          P: st.P, V: st.V, M: st.M,
          u: uLoc, v: vLoc, theta: thetaLoc,
          dxGlobal: dxGlobal, dyGlobal: dyGlobal, dispMag: dispMag
        });
      } else if (isJumpPoint(x)) {
        const stBefore = evalInternal(x, false);
        const stAfter = evalInternal(x, true);
        stations.push({
          x: x, after: false,
          P: stBefore.P, V: stBefore.V, M: stBefore.M,
          u: uLoc, v: vLoc, theta: thetaLoc,
          dxGlobal: dxGlobal, dyGlobal: dyGlobal, dispMag: dispMag
        });
        stations.push({
          x: x, after: true,
          P: stAfter.P, V: stAfter.V, M: stAfter.M,
          u: uLoc, v: vLoc, theta: thetaLoc,
          dxGlobal: dxGlobal, dyGlobal: dyGlobal, dispMag: dispMag
        });
      } else {
        const st = evalInternal(x, true);
        stations.push({
          x: x, after: true,
          P: st.P, V: st.V, M: st.M,
          u: uLoc, v: vLoc, theta: thetaLoc,
          dxGlobal: dxGlobal, dyGlobal: dyGlobal, dispMag: dispMag
        });
      }
    }

    // Track extrema
    const extrema = {
      Pmax: { val: -Infinity, x: 0 }, Pmin: { val: Infinity, x: 0 },
      Vmax: { val: -Infinity, x: 0 }, Vmin: { val: Infinity, x: 0 },
      Mmax: { val: -Infinity, x: 0 }, Mmin: { val: Infinity, x: 0 },
      vMax: { val: -Infinity, x: 0 }, vMin: { val: Infinity, x: 0 },
      dispMax: { val: 0, x: 0 }
    };

    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      if (st.P > extrema.Pmax.val) { extrema.Pmax = { val: st.P, x: st.x }; }
      if (st.P < extrema.Pmin.val) { extrema.Pmin = { val: st.P, x: st.x }; }
      if (st.V > extrema.Vmax.val) { extrema.Vmax = { val: st.V, x: st.x }; }
      if (st.V < extrema.Vmin.val) { extrema.Vmin = { val: st.V, x: st.x }; }
      if (st.M > extrema.Mmax.val) { extrema.Mmax = { val: st.M, x: st.x }; }
      if (st.M < extrema.Mmin.val) { extrema.Mmin = { val: st.M, x: st.x }; }
      if (st.v > extrema.vMax.val) { extrema.vMax = { val: st.v, x: st.x }; }
      if (st.v < extrema.vMin.val) { extrema.vMin = { val: st.v, x: st.x }; }
      if (st.dispMag >= extrema.dispMax.val) { extrema.dispMax = { val: st.dispMag, x: st.x }; }
    }

    return { stations: stations, extrema: extrema };
  }

  /**
   * Core Direct Stiffness Method solver in strict SI base units.
   * Accepts { nodes, members, nodalLoads, memberLoads }.
   */
  function solve(model) {
    const nodes = model.nodes || [];
    const members = model.members || [];
    const nodalLoads = model.nodalLoads || [];
    const memberLoads = model.memberLoads || [];

    if (nodes.length === 0) {
      return { ok: false, error: 'Model has no nodes.' };
    }
    if (members.length === 0) {
      return { ok: false, error: 'Model has no members.' };
    }

    const nodeIndex = new Map();
    for (let i = 0; i < nodes.length; i++) {
      nodeIndex.set(nodes[i].id, i);
    }

    const nNodes = nodes.length;
    const nDofs = 3 * nNodes;
    const warnings = [];

    // Track incident member releases per node for truss/pin-joint auto-stabilization
    const incidentInfo = nodes.map(function () {
      return { count: 0, allReleased: true };
    });

    const memberPrep = [];
    for (let mIdx = 0; mIdx < members.length; mIdx++) {
      const m = members[mIdx];
      const iIdx = nodeIndex.get(m.startNodeId);
      const jIdx = nodeIndex.get(m.endNodeId);
      if (iIdx === undefined || jIdx === undefined) {
        return { ok: false, error: 'Member ' + m.id + ' references a missing node.' };
      }
      if (iIdx === jIdx) {
        return { ok: false, error: 'Member ' + m.id + ' has identical start and end nodes.' };
      }

      const ni = nodes[iIdx];
      const nj = nodes[jIdx];
      const dx = nj.x - ni.x;
      const dy = nj.y - ni.y;
      const L = Math.hypot(dx, dy);
      if (L < 1e-9) {
        return { ok: false, error: 'Member ' + m.id + ' has zero length.' };
      }

      const sec = m.section || {};
      const E = Number(sec.E);
      const A = Number(sec.A);
      const I = Number(sec.I);
      if (!(E > 0 && A > 0 && I > 0)) {
        return { ok: false, error: 'Member ' + m.id + ' has invalid section properties (E, A, I must be > 0).' };
      }

      const c = dx / L;
      const s = dy / L;
      const angle = Math.atan2(dy, dx);
      const geom = { L: L, c: c, s: s, angle: angle, x1: ni.x, y1: ni.y, x2: nj.x, y2: nj.y };

      const relStart = !!m.releaseStart;
      const relEnd = !!m.releaseEnd;
      incidentInfo[iIdx].count += 1;
      if (!relStart) incidentInfo[iIdx].allReleased = false;
      incidentInfo[jIdx].count += 1;
      if (!relEnd) incidentInfo[jIdx].allReleased = false;

      const T = buildTransformMatrix(c, s);
      const kLocalRaw = buildLocalStiffness(E, A, I, L);
      const mLoads = memberLoads.filter(function (ld) { return ld.memberId === m.id; });
      const fef = computeMemberFEF(m, geom, mLoads);
      const cond = condenseMember(kLocalRaw, fef.f0Local, relStart, relEnd);

      // Global element matrix [k] = [T]^T [k'_c] [T] and {f0} = [T]^T {f'_0c}
      const Tt = transpose(T);
      const kGlobal = matMul(Tt, matMul(cond.kLocal, T));
      const f0Global = matVec(Tt, cond.f0Local);

      const dofMap = [
        3 * iIdx, 3 * iIdx + 1, 3 * iIdx + 2,
        3 * jIdx, 3 * jIdx + 1, 3 * jIdx + 2
      ];

      memberPrep.push({
        member: m,
        iIdx: iIdx,
        jIdx: jIdx,
        geom: geom,
        T: T,
        kLocalRaw: kLocalRaw,
        f0LocalRaw: fef.f0Local,
        kLocal: cond.kLocal,
        f0Local: cond.f0Local,
        kGlobal: kGlobal,
        f0Global: f0Global,
        normalizedLoads: fef.normalizedLoads,
        appliedGlobal: fef.appliedGlobal,
        dofMap: dofMap
      });
    }

    // Build global DOF classification (Restrained, Spring, Auto-Stabilized, Free)
    const dofMeta = new Array(nDofs);
    const restrainedFlag = new Array(nDofs).fill(false);
    const rigidSupportFlag = new Array(nDofs).fill(false);
    const autoStabilizedFlag = new Array(nDofs).fill(false);
    const springK = new Array(nDofs).fill(0);

    for (let i = 0; i < nNodes; i++) {
      const node = nodes[i];
      const sup = getSupportRestraints(node.support);
      const inc = incidentInfo[i];
      const isOrphan = inc.count === 0;
      const autoPinRz = !isOrphan && !sup.rz && sup.kz === 0 && inc.allReleased;

      if (isOrphan) {
        warnings.push('Node ' + node.id + ' is unconnected (auto-restrained to avoid singularity).');
      }
      if (autoPinRz) {
        warnings.push('Node ' + node.id + ' is a pure pin-joint (all connected members hinged); rotational DOF stabilized.');
      }

      const flags = [sup.rx, sup.ry, sup.rz];
      const ks = [sup.kx, sup.ky, sup.kz];
      const names = ['Ux', 'Uy', 'Rz'];

      for (let d = 0; d < 3; d++) {
        const gDof = 3 * i + d;
        const isRigid = flags[d];
        const isAutoRz = (d === 2 && autoPinRz);
        const isOrphanRestraint = isOrphan && !isRigid;

        rigidSupportFlag[gDof] = isRigid;
        autoStabilizedFlag[gDof] = isAutoRz || isOrphanRestraint;
        restrainedFlag[gDof] = isRigid || isAutoRz || isOrphanRestraint;
        springK[gDof] = (!restrainedFlag[gDof]) ? ks[d] : 0;

        dofMeta[gDof] = {
          globalDof: gDof, // 0-based
          number: gDof + 1, // 1-based display
          nodeId: node.id,
          nodeIndex: i,
          localType: d,
          label: 'N' + node.id + '.' + names[d],
          restrained: restrainedFlag[gDof],
          rigidSupport: isRigid,
          autoStabilized: autoStabilizedFlag[gDof],
          springK: springK[gDof],
          freeIndex: -1
        };
      }
    }

    // Assemble global stiffness matrix [Kstruct], [Ktotal], and global FEF vector {F0}
    const Kstruct = zeroMatrix(nDofs, nDofs);
    const F0 = zeros(nDofs);
    let totalAppliedFx = 0;
    let totalAppliedFy = 0;
    let totalAppliedMzO = 0;

    for (let mIdx = 0; mIdx < memberPrep.length; mIdx++) {
      const mp = memberPrep[mIdx];
      const map = mp.dofMap;
      for (let a = 0; a < 6; a++) {
        const ga = map[a];
        F0[ga] += mp.f0Global[a];
        for (let b = 0; b < 6; b++) {
          Kstruct[ga][map[b]] += mp.kGlobal[a][b];
        }
      }
      totalAppliedFx += mp.appliedGlobal.fx;
      totalAppliedFy += mp.appliedGlobal.fy;
      totalAppliedMzO += mp.appliedGlobal.mzO;
    }

    const Ktotal = cloneMatrix(Kstruct);
    for (let d = 0; d < nDofs; d++) {
      if (springK[d] > 0) {
        Ktotal[d][d] += springK[d];
      }
    }

    // Assemble nodal loads {F}
    const F = zeros(nDofs);
    for (let lIdx = 0; lIdx < nodalLoads.length; lIdx++) {
      const nl = nodalLoads[lIdx];
      const nIdx = nodeIndex.get(nl.nodeId);
      if (nIdx === undefined) continue;
      const fx = Number(nl.fx) || 0;
      const fy = Number(nl.fy) || 0;
      const mz = Number(nl.mz) || 0;
      F[3 * nIdx] += fx;
      F[3 * nIdx + 1] += fy;
      F[3 * nIdx + 2] += mz;

      const nd = nodes[nIdx];
      totalAppliedFx += fx;
      totalAppliedFy += fy;
      totalAppliedMzO += mz + (nd.x * fy - nd.y * fx);
    }

    // Reject loads applied directly to auto-stabilized mechanism DOFs (pure pin joints / orphan nodes)
    for (let i = 0; i < nNodes; i++) {
      const inc = incidentInfo[i];
      if (inc.count === 0) {
        for (let d = 0; d < 3; d++) {
          const gd = 3 * i + d;
          if (autoStabilizedFlag[gd] && Math.abs(F[gd]) > 1e-9) {
            return {
              ok: false,
              error: 'Unstable unconnected Node N' + nodes[i].id + ': applied nodal load has no load path.',
              warnings: warnings,
              dofMeta: dofMeta
            };
          }
        }
      } else {
        const rzDof = 3 * i + 2;
        if (autoStabilizedFlag[rzDof] && Math.abs(F[rzDof]) > 1e-9) {
          return {
            ok: false,
            error: 'Unstable pin joint at Node N' + nodes[i].id + ': cannot resist applied nodal moment Mz because all connected members are moment-released.',
            warnings: warnings,
            dofMeta: dofMeta
          };
        }
      }
    }

    // Partition free DOFs
    const freeDofs = [];
    const restrainedDofs = [];
    for (let d = 0; d < nDofs; d++) {
      if (restrainedFlag[d]) {
        restrainedDofs.push(d);
      } else {
        dofMeta[d].freeIndex = freeDofs.length;
        freeDofs.push(d);
      }
    }

    const nFree = freeDofs.length;
    const Kff = zeroMatrix(nFree, nFree);
    const rhs = zeros(nFree);
    for (let i = 0; i < nFree; i++) {
      const gi = freeDofs[i];
      rhs[i] = F[gi] - F0[gi];
      for (let j = 0; j < nFree; j++) {
        Kff[i][j] = Ktotal[gi][freeDofs[j]];
      }
    }

    const linSol = solveLinearSystem(Kff, rhs);
    if (!linSol.ok) {
      let hint = '';
      if (linSol.singularRow !== undefined && freeDofs[linSol.singularRow] !== undefined) {
        const dm = dofMeta[freeDofs[linSol.singularRow]];
        hint = ' Near ' + dm.label + ' (DOF #' + dm.number + ').';
      }
      return {
        ok: false,
        error: linSol.reason + hint,
        warnings: warnings,
        dofMeta: dofMeta,
        freeDofs: freeDofs,
        restrainedDofs: restrainedDofs,
        Kff: Kff,
        Ktotal: Ktotal,
        rhs: rhs
      };
    }

    const U = zeros(nDofs);
    for (let i = 0; i < nFree; i++) {
      U[freeDofs[i]] = linSol.x[i];
    }

    // Compute support reactions: R = Kstruct * U + F0 - F
    // (Note: for spring DOFs, R_spring = -k_spring * U, which equals (Kstruct*U + F0 - F)[d] by equilibrium)
    const KstructU = matVec(Kstruct, U);
    const R = zeros(nDofs);
    let totalReactFx = 0;
    let totalReactFy = 0;
    let totalReactMzO = 0;

    const nodeResults = {};
    for (let i = 0; i < nNodes; i++) {
      const nd = nodes[i];
      const d0 = 3 * i;
      const d1 = d0 + 1;
      const d2 = d0 + 2;

      for (let k = 0; k < 3; k++) {
        const gd = d0 + k;
        if (rigidSupportFlag[gd]) {
          R[gd] = KstructU[gd] + F0[gd] - F[gd];
        } else if (springK[gd] > 0) {
          R[gd] = -springK[gd] * U[gd];
        } else {
          R[gd] = 0;
        }
      }

      totalReactFx += R[d0];
      totalReactFy += R[d1];
      totalReactMzO += R[d2] + (nd.x * R[d1] - nd.y * R[d0]);

      nodeResults[nd.id] = {
        nodeId: nd.id,
        dx: U[d0],
        dy: U[d1],
        rz: U[d2],
        rx: R[d0],
        ry: R[d1],
        mz: R[d2],
        hasReaction: rigidSupportFlag[d0] || rigidSupportFlag[d1] || rigidSupportFlag[d2] ||
                     springK[d0] > 0 || springK[d1] > 0 || springK[d2] > 0,
        autoStabilizedRz: autoStabilizedFlag[d2]
      };
    }

    // Recover member end forces and exact N=100+ internal stations & deflections
    const memberResults = {};
    const globalExtrema = {
      maxAbsP: 0, maxAbsV: 0, maxAbsM: 0, maxDisp: 0
    };

    for (let mIdx = 0; mIdx < memberPrep.length; mIdx++) {
      const mp = memberPrep[mIdx];
      const uGlobal = mp.dofMap.map(function (d) { return U[d]; });
      const uLocal = matVec(mp.T, uGlobal);
      const kU = matVec(mp.kLocal, uLocal);
      const fLocal = new Array(6);
      for (let i = 0; i < 6; i++) {
        fLocal[i] = kU[i] + mp.f0Local[i];
      }
      const fGlobal = matVec(transpose(mp.T), fLocal);

      const diag = buildMemberStations(mp.member, mp.geom, fLocal, uLocal, mp.normalizedLoads);

      globalExtrema.maxAbsP = Math.max(globalExtrema.maxAbsP, Math.abs(diag.extrema.Pmax.val), Math.abs(diag.extrema.Pmin.val));
      globalExtrema.maxAbsV = Math.max(globalExtrema.maxAbsV, Math.abs(diag.extrema.Vmax.val), Math.abs(diag.extrema.Vmin.val));
      globalExtrema.maxAbsM = Math.max(globalExtrema.maxAbsM, Math.abs(diag.extrema.Mmax.val), Math.abs(diag.extrema.Mmin.val));
      globalExtrema.maxDisp = Math.max(globalExtrema.maxDisp, diag.extrema.dispMax.val);

      memberResults[mp.member.id] = {
        memberId: mp.member.id,
        geom: mp.geom,
        dofMap: mp.dofMap,
        T: mp.T,
        kLocalRaw: mp.kLocalRaw,
        f0LocalRaw: mp.f0LocalRaw,
        kLocal: mp.kLocal,
        f0Local: mp.f0Local,
        kGlobal: mp.kGlobal,
        f0Global: mp.f0Global,
        uGlobal: uGlobal,
        uLocal: uLocal,
        fLocal: fLocal,
        fGlobal: fGlobal,
        stations: diag.stations,
        extrema: diag.extrema
      };
    }

    const equilibrium = {
      appliedFx: totalAppliedFx,
      appliedFy: totalAppliedFy,
      appliedMzO: totalAppliedMzO,
      reactFx: totalReactFx,
      reactFy: totalReactFy,
      reactMzO: totalReactMzO,
      sumFx: totalAppliedFx + totalReactFx,
      sumFy: totalAppliedFy + totalReactFy,
      sumMzO: totalAppliedMzO + totalReactMzO
    };

    return {
      ok: true,
      isEnvelope: false,
      warnings: warnings,
      dofMeta: dofMeta,
      freeDofs: freeDofs,
      restrainedDofs: restrainedDofs,
      Kstruct: Kstruct,
      Ktotal: Ktotal,
      Kff: Kff,
      F: F,
      F0: F0,
      rhs: rhs,
      U: U,
      R: R,
      nodeResults: nodeResults,
      memberResults: memberResults,
      equilibrium: equilibrium,
      globalExtrema: globalExtrema
    };
  }

  function buildCaseLoadLists(model, loadCaseId) {
    const def = LOAD_CASES.find(function (c) { return c.id === loadCaseId; }) || LOAD_CASES[0];
    const factors = def.factors || (function () {
      const o = {};
      o[def.id] = 1;
      return o;
    }());

    const nodalLoads = [];
    const memberLoads = [];

    (model.nodalLoads || []).forEach(function (nl) {
      const lc = nl.loadCase || 'DL';
      const fac = factors[lc];
      if (!fac) return;
      nodalLoads.push({
        id: nl.id,
        nodeId: nl.nodeId,
        loadCase: lc,
        fx: (Number(nl.fx) || 0) * fac,
        fy: (Number(nl.fy) || 0) * fac,
        mz: (Number(nl.mz) || 0) * fac
      });
    });

    (model.memberLoads || []).forEach(function (ml) {
      const lc = ml.loadCase || 'DL';
      const fac = factors[lc];
      if (!fac) return;
      const copy = Object.assign({}, ml);
      if (copy.type === 'point') {
        copy.P = (Number(copy.P) || 0) * fac;
      } else if (copy.type === 'moment') {
        copy.M0 = (Number(copy.M0) || 0) * fac;
      } else {
        const rawW1 = Number(ml.w1 !== undefined ? ml.w1 : ml.w) || 0;
        const rawW2 = Number(ml.w2 !== undefined ? ml.w2 : rawW1) || 0;
        copy.w1 = rawW1 * fac;
        copy.w2 = rawW2 * fac;
      }
      memberLoads.push(copy);
    });

    return { nodalLoads: nodalLoads, memberLoads: memberLoads };
  }

  function solveCase(model, loadCaseId) {
    const lists = buildCaseLoadLists(model, loadCaseId || 'DL');
    const res = solve({
      nodes: model.nodes,
      members: model.members,
      nodalLoads: lists.nodalLoads,
      memberLoads: lists.memberLoads
    });
    res.loadCaseId = loadCaseId || 'DL';
    return res;
  }

  function sampleMemberStation(stations, x, after) {
    if (!stations || stations.length === 0) return null;
    const L = stations[stations.length - 1].x;
    const tol = 1e-9 * Math.max(1, L);

    // Exact match check (respecting before/after discontinuity flag)
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      if (Math.abs(st.x - x) <= tol) {
        if (st.after === after) return st;
        // If no duplicate at x, return the single station at x
        const nextSame = (i + 1 < stations.length && Math.abs(stations[i + 1].x - x) <= tol);
        const prevSame = (i > 0 && Math.abs(stations[i - 1].x - x) <= tol);
        if (!nextSame && !prevSame) return st;
      }
    }

    // Linear interpolation within the bracketing smooth segment
    for (let i = 0; i < stations.length - 1; i++) {
      const s0 = stations[i];
      const s1 = stations[i + 1];
      if (s1.x - s0.x <= tol) continue;
      if (x >= s0.x - tol && x <= s1.x + tol) {
        const t = Math.max(0, Math.min(1, (x - s0.x) / (s1.x - s0.x)));
        const lerp = function (a, b) { return a + (b - a) * t; };
        const dxG = lerp(s0.dxGlobal, s1.dxGlobal);
        const dyG = lerp(s0.dyGlobal, s1.dyGlobal);
        const out = {
          x: x,
          after: after,
          P: lerp(s0.P, s1.P),
          V: lerp(s0.V, s1.V),
          M: lerp(s0.M, s1.M),
          u: lerp(s0.u, s1.u),
          v: lerp(s0.v, s1.v),
          theta: lerp(s0.theta, s1.theta),
          dxGlobal: dxG,
          dyGlobal: dyG,
          dispMag: Math.hypot(dxG, dyG)
        };
        if (s0.Mmax !== undefined && s1.Mmax !== undefined) {
          const ref = t < 0.5 ? s0 : s1;
          out.Pmax = lerp(s0.Pmax, s1.Pmax);
          out.Pmin = lerp(s0.Pmin, s1.Pmin);
          out.Vmax = lerp(s0.Vmax, s1.Vmax);
          out.Vmin = lerp(s0.Vmin, s1.Vmin);
          out.Mmax = lerp(s0.Mmax, s1.Mmax);
          out.Mmin = lerp(s0.Mmin, s1.Mmin);
          out.vMax = lerp(s0.vMax, s1.vMax);
          out.vMin = lerp(s0.vMin, s1.vMin);
          out.dispMax = lerp(s0.dispMax, s1.dispMax);
          out.PmaxCase = ref.PmaxCase;
          out.PminCase = ref.PminCase;
          out.VmaxCase = ref.VmaxCase;
          out.VminCase = ref.VminCase;
          out.MmaxCase = ref.MmaxCase;
          out.MminCase = ref.MminCase;
          out.dispMaxCase = ref.dispMaxCase;
        }
        return out;
      }
    }
    return stations[stations.length - 1];
  }

  function solveEnvelope(model, caseIds) {
    const ids = caseIds && caseIds.length ? caseIds : ['DL', 'LL', 'WL', 'COMB1'];
    const caseResults = {};

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const res = solveCase(model, id);
      if (!res.ok) return res;
      caseResults[id] = res;
    }

    const baseRes = caseResults[ids[0]];
    const nodeResults = {};
    const memberResults = {};
    const globalExtrema = { maxAbsP: 0, maxAbsV: 0, maxAbsM: 0, maxDisp: 0 };

    (model.nodes || []).forEach(function (nd) {
      const env = {
        nodeId: nd.id,
        dxMax: -Infinity, dxMin: Infinity,
        dyMax: -Infinity, dyMin: Infinity,
        rzMax: -Infinity, rzMin: Infinity,
        rxMax: -Infinity, rxMin: Infinity,
        ryMax: -Infinity, ryMin: Infinity,
        mzMax: -Infinity, mzMin: Infinity,
        dx: 0, dy: 0, rz: 0, rx: 0, ry: 0, mz: 0,
        hasReaction: false,
        autoStabilizedRz: false
      };
      ids.forEach(function (cid) {
        const nr = caseResults[cid].nodeResults[nd.id];
        if (!nr) return;
        env.hasReaction = env.hasReaction || nr.hasReaction;
        env.autoStabilizedRz = env.autoStabilizedRz || nr.autoStabilizedRz;
        if (nr.dx > env.dxMax) env.dxMax = nr.dx;
        if (nr.dx < env.dxMin) env.dxMin = nr.dx;
        if (nr.dy > env.dyMax) env.dyMax = nr.dy;
        if (nr.dy < env.dyMin) env.dyMin = nr.dy;
        if (nr.rz > env.rzMax) env.rzMax = nr.rz;
        if (nr.rz < env.rzMin) env.rzMin = nr.rz;
        if (nr.rx > env.rxMax) env.rxMax = nr.rx;
        if (nr.rx < env.rxMin) env.rxMin = nr.rx;
        if (nr.ry > env.ryMax) env.ryMax = nr.ry;
        if (nr.ry < env.ryMin) env.ryMin = nr.ry;
        if (nr.mz > env.mzMax) env.mzMax = nr.mz;
        if (nr.mz < env.mzMin) env.mzMin = nr.mz;
      });
      env.dx = Math.abs(env.dxMax) >= Math.abs(env.dxMin) ? env.dxMax : env.dxMin;
      env.dy = Math.abs(env.dyMax) >= Math.abs(env.dyMin) ? env.dyMax : env.dyMin;
      env.rz = Math.abs(env.rzMax) >= Math.abs(env.rzMin) ? env.rzMax : env.rzMin;
      env.rx = Math.abs(env.rxMax) >= Math.abs(env.rxMin) ? env.rxMax : env.rxMin;
      env.ry = Math.abs(env.ryMax) >= Math.abs(env.ryMin) ? env.ryMax : env.ryMin;
      env.mz = Math.abs(env.mzMax) >= Math.abs(env.mzMin) ? env.mzMax : env.mzMin;
      nodeResults[nd.id] = env;
    });

    (model.members || []).forEach(function (m) {
      const mr0 = baseRes.memberResults[m.id];
      const L = mr0.geom.L;
      const tol = 1e-9 * Math.max(1, L);

      // Union of station coordinates (x, after) across all load cases
      const keyPoints = [];
      ids.forEach(function (cid) {
        const sts = caseResults[cid].memberResults[m.id].stations;
        sts.forEach(function (st) {
          const exists = keyPoints.some(function (kp) {
            return Math.abs(kp.x - st.x) <= tol && kp.after === st.after;
          });
          if (!exists) keyPoints.push({ x: st.x, after: st.after });
        });
      });
      keyPoints.sort(function (a, b) {
        if (Math.abs(a.x - b.x) > tol) return a.x - b.x;
        return (a.after === b.after) ? 0 : (a.after ? 1 : -1);
      });

      const extrema = {
        Pmax: { val: -Infinity, x: 0, caseId: '' }, Pmin: { val: Infinity, x: 0, caseId: '' },
        Vmax: { val: -Infinity, x: 0, caseId: '' }, Vmin: { val: Infinity, x: 0, caseId: '' },
        Mmax: { val: -Infinity, x: 0, caseId: '' }, Mmin: { val: Infinity, x: 0, caseId: '' },
        vMax: { val: -Infinity, x: 0, caseId: '' }, vMin: { val: Infinity, x: 0, caseId: '' },
        dispMax: { val: 0, x: 0, caseId: '' }
      };

      const envStations = keyPoints.map(function (kp) {
        const sEnv = {
          x: kp.x, after: kp.after,
          Pmax: -Infinity, Pmin: Infinity, PmaxCase: '', PminCase: '',
          Vmax: -Infinity, Vmin: Infinity, VmaxCase: '', VminCase: '',
          Mmax: -Infinity, Mmin: Infinity, MmaxCase: '', MminCase: '',
          vMax: -Infinity, vMin: Infinity,
          dispMax: 0, dispMaxCase: '', dxGov: 0, dyGov: 0
        };

        ids.forEach(function (cid) {
          const st = sampleMemberStation(caseResults[cid].memberResults[m.id].stations, kp.x, kp.after);
          if (!st) return;
          if (st.P > sEnv.Pmax) { sEnv.Pmax = st.P; sEnv.PmaxCase = cid; }
          if (st.P < sEnv.Pmin) { sEnv.Pmin = st.P; sEnv.PminCase = cid; }
          if (st.V > sEnv.Vmax) { sEnv.Vmax = st.V; sEnv.VmaxCase = cid; }
          if (st.V < sEnv.Vmin) { sEnv.Vmin = st.V; sEnv.VminCase = cid; }
          if (st.M > sEnv.Mmax) { sEnv.Mmax = st.M; sEnv.MmaxCase = cid; }
          if (st.M < sEnv.Mmin) { sEnv.Mmin = st.M; sEnv.MminCase = cid; }
          if (st.v > sEnv.vMax) { sEnv.vMax = st.v; }
          if (st.v < sEnv.vMin) { sEnv.vMin = st.v; }
          if (st.dispMag >= sEnv.dispMax) {
            sEnv.dispMax = st.dispMag;
            sEnv.dispMaxCase = cid;
            sEnv.dxGov = st.dxGlobal;
            sEnv.dyGov = st.dyGlobal;
          }
        });

        sEnv.P = Math.abs(sEnv.Pmax) >= Math.abs(sEnv.Pmin) ? sEnv.Pmax : sEnv.Pmin;
        sEnv.V = Math.abs(sEnv.Vmax) >= Math.abs(sEnv.Vmin) ? sEnv.Vmax : sEnv.Vmin;
        sEnv.M = Math.abs(sEnv.Mmax) >= Math.abs(sEnv.Mmin) ? sEnv.Mmax : sEnv.Mmin;
        sEnv.dxGlobal = sEnv.dxGov;
        sEnv.dyGlobal = sEnv.dyGov;
        sEnv.dispMag = sEnv.dispMax;

        if (sEnv.Pmax > extrema.Pmax.val) extrema.Pmax = { val: sEnv.Pmax, x: sEnv.x, caseId: sEnv.PmaxCase };
        if (sEnv.Pmin < extrema.Pmin.val) extrema.Pmin = { val: sEnv.Pmin, x: sEnv.x, caseId: sEnv.PminCase };
        if (sEnv.Vmax > extrema.Vmax.val) extrema.Vmax = { val: sEnv.Vmax, x: sEnv.x, caseId: sEnv.VmaxCase };
        if (sEnv.Vmin < extrema.Vmin.val) extrema.Vmin = { val: sEnv.Vmin, x: sEnv.x, caseId: sEnv.VminCase };
        if (sEnv.Mmax > extrema.Mmax.val) extrema.Mmax = { val: sEnv.Mmax, x: sEnv.x, caseId: sEnv.MmaxCase };
        if (sEnv.Mmin < extrema.Mmin.val) extrema.Mmin = { val: sEnv.Mmin, x: sEnv.x, caseId: sEnv.MminCase };
        if (sEnv.vMax > extrema.vMax.val) extrema.vMax = { val: sEnv.vMax, x: sEnv.x };
        if (sEnv.vMin < extrema.vMin.val) extrema.vMin = { val: sEnv.vMin, x: sEnv.x };
        if (sEnv.dispMax >= extrema.dispMax.val) extrema.dispMax = { val: sEnv.dispMax, x: sEnv.x, caseId: sEnv.dispMaxCase };

        return sEnv;
      });

      globalExtrema.maxAbsP = Math.max(globalExtrema.maxAbsP, Math.abs(extrema.Pmax.val), Math.abs(extrema.Pmin.val));
      globalExtrema.maxAbsV = Math.max(globalExtrema.maxAbsV, Math.abs(extrema.Vmax.val), Math.abs(extrema.Vmin.val));
      globalExtrema.maxAbsM = Math.max(globalExtrema.maxAbsM, Math.abs(extrema.Mmax.val), Math.abs(extrema.Mmin.val));
      globalExtrema.maxDisp = Math.max(globalExtrema.maxDisp, extrema.dispMax.val);

      memberResults[m.id] = {
        memberId: m.id,
        geom: mr0.geom,
        dofMap: mr0.dofMap,
        T: mr0.T,
        kLocalRaw: mr0.kLocalRaw,
        f0LocalRaw: mr0.f0LocalRaw,
        kLocal: mr0.kLocal,
        f0Local: mr0.f0Local,
        kGlobal: mr0.kGlobal,
        f0Global: mr0.f0Global,
        stations: envStations,
        extrema: extrema
      };
    });

    return {
      ok: true,
      isEnvelope: true,
      loadCaseId: 'ENVELOPE',
      caseIds: ids,
      caseResults: caseResults,
      warnings: baseRes.warnings,
      dofMeta: baseRes.dofMeta,
      freeDofs: baseRes.freeDofs,
      restrainedDofs: baseRes.restrainedDofs,
      Kstruct: baseRes.Kstruct,
      Ktotal: baseRes.Ktotal,
      Kff: baseRes.Kff,
      nodeResults: nodeResults,
      memberResults: memberResults,
      globalExtrema: globalExtrema
    };
  }

  function solveView(model, loadViewId) {
    if (loadViewId === 'ENVELOPE') {
      return solveEnvelope(model, ['DL', 'LL', 'WL', 'COMB1']);
    }
    return solveCase(model, loadViewId || 'DL');
  }

  return {
    LOAD_CASES: LOAD_CASES,
    solve: solve,
    solveCase: solveCase,
    solveEnvelope: solveEnvelope,
    solveView: solveView,
    buildCaseLoadLists: buildCaseLoadLists,
    projectLoad: projectLoad,
    sampleMemberStation: sampleMemberStation
  };
}));

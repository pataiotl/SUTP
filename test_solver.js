'use strict';

const assert = require('assert');
const SUTUnits = require('./units.js');
const SUTSections = require('./sections.js');
const SUTSolver = require('./solver.js');

let passed = 0;
let failed = 0;

function checkApprox(label, actual, expected, relTolPct, absTol) {
  const relPctLimit = relTolPct === undefined ? 0.01 : relTolPct;
  const absLimit = absTol === undefined ? 1e-6 : absTol;
  const diff = Math.abs(actual - expected);
  const denom = Math.max(Math.abs(expected), 1e-12);
  const pctErr = (Math.abs(expected) < 1e-9) ? 0 : (diff / denom) * 100;
  const ok = (Math.abs(expected) < 1e-9) ? (diff <= absLimit) : (pctErr <= relPctLimit);

  if (ok) {
    passed++;
    console.log(
      '  [PASS] ' + label +
      ' | expected=' + expected.toExponential(6) +
      ' actual=' + actual.toExponential(6) +
      ' err=' + pctErr.toFixed(6) + '%'
    );
  } else {
    failed++;
    console.error(
      '  [FAIL] ' + label +
      ' | expected=' + expected.toExponential(6) +
      ' actual=' + actual.toExponential(6) +
      ' err=' + pctErr.toFixed(6) + '%'
    );
  }
}

function stationAt(stations, targetX, preferAfter) {
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const d = Math.abs(st.x - targetX);
    if (d < bestDist - 1e-10) {
      bestDist = d;
      best = st;
    } else if (Math.abs(d - bestDist) <= 1e-10 && preferAfter !== undefined && st.after === preferAfter) {
      best = st;
    }
  }
  return best;
}

const E_TEST = 200e9;
const A_TEST = 50e-4;
const I_TEST = 10000e-8; // 1e-4 m^4
const SEC_TEST = { name: 'TestSec', E: E_TEST, A: A_TEST, I: I_TEST };

console.log('=== SUTstructor 2D Solver Verification Suite ===\n');

// ---------------------------------------------------------------------------
// Benchmark 1: Fixed-Fixed Beam (L = 6 m, w = 10 kN/m downward)
// ---------------------------------------------------------------------------
console.log('1. Fixed-Fixed Beam (L=6m, w=10 kN/m downward)');
{
  const L = 6;
  const w = 10000; // N/m downward -> -w in GY
  const model = {
    nodes: [
      { id: 1, x: 0, y: 0, support: 'fixed' },
      { id: 2, x: L, y: 0, support: 'fixed' }
    ],
    members: [
      { id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST, releaseStart: false, releaseEnd: false }
    ],
    nodalLoads: [],
    memberLoads: [
      { id: 1, memberId: 1, type: 'dist', a: 0, b: L, w1: -w, w2: -w, direction: 'GY' }
    ]
  };
  const res = SUTSolver.solve(model);
  assert.strictEqual(res.ok, true, 'Fixed-fixed beam should solve');

  const mr = res.memberResults[1];
  const mid = stationAt(mr.stations, 3.0);
  const start = mr.stations[0];
  const end = mr.stations[mr.stations.length - 1];
  const deltaMidExact = -(w * Math.pow(L, 4)) / (384 * E_TEST * I_TEST);

  checkApprox('R_Y,1', res.nodeResults[1].ry, 30000);
  checkApprox('R_Y,2', res.nodeResults[2].ry, 30000);
  checkApprox('M_Z,1 (CCW reaction)', res.nodeResults[1].mz, 30000);
  checkApprox('M_Z,2 (CW reaction)', res.nodeResults[2].mz, -30000);
  checkApprox('M(0+) hogging', start.M, -30000);
  checkApprox('M(L-) hogging', end.M, -30000);
  checkApprox('Equilibrium M(L-) == +m_z,j', end.M, mr.fLocal[5]);
  checkApprox('M(3.0) sagging', mid.M, 15000);
  checkApprox('V(0+)', start.V, 30000);
  checkApprox('V(L-)', end.V, -30000);
  checkApprox('delta_mid = -wL^4/(384EI)', mid.dyGlobal, deltaMidExact);
  checkApprox('Global sumFy', res.equilibrium.sumFy, 0, 0.01, 1e-9);
  checkApprox('Global sumMzO', res.equilibrium.sumMzO, 0, 0.01, 1e-8);
}

// ---------------------------------------------------------------------------
// Benchmark 2: Propped Cantilever (Fixed at i, Hinged at j, L=6m, w=10 kN/m)
// ---------------------------------------------------------------------------
console.log('\n2. Propped Cantilever (Fixed at i, Hinged at j, L=6m, w=10 kN/m)');
{
  const L = 6;
  const w = 10000;
  // Test via Fixed-Fixed support + member end moment release (exercises static condensation!)
  const model = {
    nodes: [
      { id: 1, x: 0, y: 0, support: 'fixed' },
      { id: 2, x: L, y: 0, support: 'fixed' }
    ],
    members: [
      { id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST, releaseStart: false, releaseEnd: true }
    ],
    nodalLoads: [],
    memberLoads: [
      { id: 1, memberId: 1, type: 'dist', a: 0, b: L, w1: -w, w2: -w, direction: 'GY' }
    ]
  };
  const res = SUTSolver.solve(model);
  assert.strictEqual(res.ok, true, 'Propped cantilever should solve');

  const mr = res.memberResults[1];
  const start = mr.stations[0];
  const end = mr.stations[mr.stations.length - 1];
  const mid = stationAt(mr.stations, 3.0);
  const peak = stationAt(mr.stations, 3.75);
  const deltaMidExact = -(w * Math.pow(L, 4)) / (192 * E_TEST * I_TEST);

  checkApprox('R_Y,i', res.nodeResults[1].ry, 37500);
  checkApprox('R_Y,j', res.nodeResults[2].ry, 22500);
  checkApprox('M(0+) = -45 kN.m', start.M, -45000);
  checkApprox('M(L-) = 0', end.M, 0, 0.01, 1e-7);
  checkApprox('M_max(3.75) = +25.3125 kN.m', peak.M, 25312.5);
  checkApprox('delta(3.0) = -wL^4/(192EI)', mid.dyGlobal, deltaMidExact);
  checkApprox('Global sumFy', res.equilibrium.sumFy, 0, 0.01, 1e-9);
}

// ---------------------------------------------------------------------------
// Benchmark 3: Partial Trapezoidal Load on Simply Supported Beam
// ---------------------------------------------------------------------------
console.log('\n3. Partial Trapezoidal Load on Simply Supported Beam (L=10m, a=2, b=8, w1=-6, w2=-18 kN/m)');
{
  const L = 10;
  const model = {
    nodes: [
      { id: 1, x: 0, y: 0, support: 'pin' },
      { id: 2, x: L, y: 0, support: 'roller-x' }
    ],
    members: [
      { id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST, releaseStart: false, releaseEnd: false }
    ],
    nodalLoads: [],
    memberLoads: [
      { id: 1, memberId: 1, type: 'dist', a: 2, b: 8, w1: -6000, w2: -18000, direction: 'GY' }
    ]
  };
  const res = SUTSolver.solve(model);
  assert.strictEqual(res.ok, true, 'Partial trapezoid beam should solve');

  const mr = res.memberResults[1];
  const start = mr.stations[0];
  const end = mr.stations[mr.stations.length - 1];
  const xZeroShear = 2 + (-3 + Math.sqrt(41.4)); // 5.4342831768 m
  const uZero = xZeroShear - 2;
  const mMaxExact = 32400 * xZeroShear - (3000 * uZero * uZero + (2000 / 6) * uZero * uZero * uZero);

  checkApprox('R_Y,1 = 32.4 kN', res.nodeResults[1].ry, 32400);
  checkApprox('R_Y,2 = 39.6 kN', res.nodeResults[2].ry, 39600);
  checkApprox('Sum R_Y = 72 kN', res.nodeResults[1].ry + res.nodeResults[2].ry, 72000);
  checkApprox('M(0+) = 0', start.M, 0, 0.01, 1e-7);
  checkApprox('M(L-) = 0', end.M, 0, 0.01, 1e-7);
  checkApprox('M_max exact via zero-shear bisection', mr.extrema.Mmax.val, mMaxExact);
  checkApprox('x of M_max', mr.extrema.Mmax.x, xZeroShear);
  checkApprox('Global sumMzO', res.equilibrium.sumMzO, 0, 0.01, 1e-7);
}

// ---------------------------------------------------------------------------
// Benchmark 4: Inclined Gable Member under Global GY and GY-Proj UDL
// ---------------------------------------------------------------------------
console.log('\n4. Inclined Gable Member (0,0 -> 4,3, L=5m) under Global GY & GY-Proj');
{
  const makeGable = function (dir) {
    return {
      nodes: [
        { id: 1, x: 0, y: 0, support: 'pin' },
        { id: 2, x: 4, y: 3, support: 'roller-x' }
      ],
      members: [
        { id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST, releaseStart: false, releaseEnd: false }
      ],
      nodalLoads: [],
      memberLoads: [
        { id: 1, memberId: 1, type: 'dist', a: 0, b: 5, w1: -10000, w2: -10000, direction: dir }
      ]
    };
  };

  const resGY = SUTSolver.solve(makeGable('GY'));
  assert.strictEqual(resGY.ok, true);
  const mrGY = resGY.memberResults[1];
  const st0 = mrGY.stations[0];
  const stMid = stationAt(mrGY.stations, 2.5);
  const stEnd = mrGY.stations[mrGY.stations.length - 1];

  checkApprox('GY: R_X,1 = 0', resGY.nodeResults[1].rx, 0, 0.01, 1e-7);
  checkApprox('GY: R_Y,1 = +25 kN', resGY.nodeResults[1].ry, 25000);
  checkApprox('GY: R_Y,2 = +25 kN', resGY.nodeResults[2].ry, 25000);
  checkApprox('GY: P(0+) = -15 kN (comp)', st0.P, -15000);
  checkApprox('GY: P(2.5) = 0', stMid.P, 0, 0.01, 1e-7);
  checkApprox('GY: P(5-) = +15 kN (tens)', stEnd.P, 15000);
  checkApprox('GY: M(2.5) = +25 kN.m', stMid.M, 25000);
  checkApprox('GY: Global sumFx', resGY.equilibrium.sumFx, 0, 0.01, 1e-7);
  checkApprox('GY: Global sumFy', resGY.equilibrium.sumFy, 0, 0.01, 1e-7);
  checkApprox('GY: Global sumMzO', resGY.equilibrium.sumMzO, 0, 0.01, 1e-7);

  const resProj = SUTSolver.solve(makeGable('GY-Proj'));
  assert.strictEqual(resProj.ok, true);
  const mrProj = resProj.memberResults[1];
  const stProjMid = stationAt(mrProj.stations, 2.5);
  checkApprox('GY-Proj: R_Y,1 = +20 kN', resProj.nodeResults[1].ry, 20000);
  checkApprox('GY-Proj: R_Y,2 = +20 kN', resProj.nodeResults[2].ry, 20000);
  checkApprox('GY-Proj: M(2.5) = +20 kN.m', stProjMid.M, 20000);
  checkApprox('GY-Proj: Global sumFy', resProj.equilibrium.sumFy, 0, 0.01, 1e-7);
}

// ---------------------------------------------------------------------------
// Benchmark 5: 2D Pratt Truss (All ends hinged, auto-stabilization)
// ---------------------------------------------------------------------------
console.log('\n5. 2D Pratt Truss (4 panels @ 3m x 4m, 13 bars all hinged)');
{
  const model = {
    nodes: [
      { id: 1, x: 0,  y: 0, support: 'pin' },
      { id: 2, x: 3,  y: 0, support: 'free' },
      { id: 3, x: 6,  y: 0, support: 'free' },
      { id: 4, x: 9,  y: 0, support: 'free' },
      { id: 5, x: 12, y: 0, support: 'roller-x' },
      { id: 6, x: 3,  y: 4, support: 'free' },
      { id: 7, x: 6,  y: 4, support: 'free' },
      { id: 8, x: 9,  y: 4, support: 'free' }
    ],
    members: [
      { id: 1,  startNodeId: 1, endNodeId: 2, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 2,  startNodeId: 2, endNodeId: 3, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 3,  startNodeId: 3, endNodeId: 4, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 4,  startNodeId: 4, endNodeId: 5, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 5,  startNodeId: 6, endNodeId: 7, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 6,  startNodeId: 7, endNodeId: 8, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 7,  startNodeId: 1, endNodeId: 6, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 8,  startNodeId: 2, endNodeId: 6, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 9,  startNodeId: 6, endNodeId: 3, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 10, startNodeId: 3, endNodeId: 7, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 11, startNodeId: 8, endNodeId: 3, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 12, startNodeId: 4, endNodeId: 8, section: SEC_TEST, releaseStart: true, releaseEnd: true },
      { id: 13, startNodeId: 5, endNodeId: 8, section: SEC_TEST, releaseStart: true, releaseEnd: true }
    ],
    nodalLoads: [
      { id: 1, nodeId: 2, fx: 0, fy: -40000, mz: 0 },
      { id: 2, nodeId: 3, fx: 0, fy: -60000, mz: 0 },
      { id: 3, nodeId: 4, fx: 0, fy: -40000, mz: 0 }
    ],
    memberLoads: []
  };

  const res = SUTSolver.solve(model);
  assert.strictEqual(res.ok, true, 'Pratt truss should auto-stabilize and solve');

  for (let nid = 1; nid <= 8; nid++) {
    assert.strictEqual(res.nodeResults[nid].autoStabilizedRz, true, 'Node ' + nid + ' Rz should auto-stabilize');
  }

  checkApprox('R_Y,1 = 70 kN', res.nodeResults[1].ry, 70000);
  checkApprox('R_Y,5 = 70 kN', res.nodeResults[5].ry, 70000);
  checkApprox('Bar 1 (Bot 1-2) = +52.5 kN', res.memberResults[1].stations[0].P, 52500);
  checkApprox('Bar 2 (Bot 2-3) = +52.5 kN', res.memberResults[2].stations[0].P, 52500);
  checkApprox('Bar 5 (Top 6-7) = -75.0 kN', res.memberResults[5].stations[0].P, -75000);
  checkApprox('Bar 7 (EndPost 1-6) = -87.5 kN', res.memberResults[7].stations[0].P, -87500);
  checkApprox('Bar 8 (Vert 2-6) = +40.0 kN', res.memberResults[8].stations[0].P, 40000);
  checkApprox('Bar 9 (Diag 6-3) = +37.5 kN', res.memberResults[9].stations[0].P, 37500);
  checkApprox('Bar 10 (CenterVert 3-7) = 0', res.memberResults[10].stations[0].P, 0, 0.01, 1e-6);
  checkApprox('Bar 11 (Diag 8-3) = +37.5 kN', res.memberResults[11].stations[0].P, 37500);
  checkApprox('Bar 13 (EndPost 5-8) = -87.5 kN', res.memberResults[13].stations[0].P, -87500);
  checkApprox('Zero moment in truss bars', res.globalExtrema.maxAbsM, 0, 0.01, 1e-6);
  checkApprox('Global sumFy', res.equilibrium.sumFy, 0, 0.01, 1e-7);
}

// ---------------------------------------------------------------------------
// Bonus Checks: Point Load + Point Moment Jump, Springs, Mechanism, Units
// ---------------------------------------------------------------------------
console.log('\n6. Bonus Checks: Point Moment Jump, Spring Support, Mechanism Detection, Units');
{
  // Simply supported beam L=6m with CCW moment M0 = 12 kN.m at a=2m
  // R1 = +12/6 = +2 kN, R2 = -2 kN. M(2-) = +4 kN.m, M(2+) = +4 - 12 = -8 kN.m, M(6-) = 0
  const modelMom = {
    nodes: [
      { id: 1, x: 0, y: 0, support: 'pin' },
      { id: 2, x: 6, y: 0, support: 'roller-x' }
    ],
    members: [
      { id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST }
    ],
    nodalLoads: [],
    memberLoads: [
      { id: 1, memberId: 1, type: 'moment', a: 2, M0: 12000 }
    ]
  };
  const resMom = SUTSolver.solve(modelMom);
  assert.strictEqual(resMom.ok, true);
  const sts = resMom.memberResults[1].stations;
  checkApprox('PointMoment R_Y,1 = +2 kN', resMom.nodeResults[1].ry, 2000);
  checkApprox('PointMoment R_Y,2 = -2 kN', resMom.nodeResults[2].ry, -2000);
  checkApprox('PointMoment M(2-) = +4 kN.m', stationAt(sts, 2, false).M, 4000);
  checkApprox('PointMoment M(2+) = -8 kN.m', stationAt(sts, 2, true).M, -8000);
  checkApprox('PointMoment M(6-) = 0', sts[sts.length - 1].M, 0, 0.01, 1e-7);

  // Spring support check: Cantilever L=4m with vertical spring ky=500 kN/m at tip under P=-10 kN
  const ky = 500000;
  const L = 4;
  const P = 10000;
  const kBeam = (3 * E_TEST * I_TEST) / Math.pow(L, 3);
  const deltaTipExact = -P / (kBeam + ky);
  const modelSpring = {
    nodes: [
      { id: 1, x: 0, y: 0, support: 'fixed' },
      { id: 2, x: L, y: 0, support: { type: 'spring', rx: false, ry: false, rz: false, kx: 0, ky: ky, kz: 0 } }
    ],
    members: [
      { id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST }
    ],
    nodalLoads: [{ id: 1, nodeId: 2, fx: 0, fy: -P, mz: 0 }],
    memberLoads: []
  };
  const resSp = SUTSolver.solve(modelSpring);
  assert.strictEqual(resSp.ok, true);
  checkApprox('Spring tip dy', resSp.nodeResults[2].dy, deltaTipExact);
  checkApprox('Spring reaction Ry', resSp.nodeResults[2].ry, -ky * deltaTipExact);
  checkApprox('Spring global sumFy', resSp.equilibrium.sumFy, 0, 0.01, 1e-8);

  // Mechanism detection check (two rollers on horizontal beam)
  const modelMech = {
    nodes: [
      { id: 1, x: 0, y: 0, support: 'roller-x' },
      { id: 2, x: 4, y: 0, support: 'roller-x' }
    ],
    members: [{ id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST }],
    nodalLoads: [{ id: 1, nodeId: 2, fx: 1000, fy: 0, mz: 0 }],
    memberLoads: []
  };
  const resMech = SUTSolver.solve(modelMech);
  assert.strictEqual(resMech.ok, false, 'Unstable mechanism must fail cleanly');
  console.log('  [PASS] Mechanism rejected cleanly: ' + resMech.error);
  passed++;

  // Units round-trip & stiffness scaling symmetry across all 4 unit systems
  const systems = ['kN_m', 'tonf_m', 'kgf_cm', 'kip_ft'];
  systems.forEach(function (sysId) {
    const valSI = 12345.6789;
    const round = SUTUnits.fromDisplay(SUTUnits.toDisplay(valSI, 'moment', sysId), 'moment', sysId);
    checkApprox('Units round-trip (' + sysId + ')', round, valSI, 1e-9);
    const k02 = SUTUnits.scaleStiffnessEntry(1.5e7, 0, 2, sysId);
    const k20 = SUTUnits.scaleStiffnessEntry(1.5e7, 2, 0, sysId);
    checkApprox('Stiffness scaling symmetry (' + sysId + ')', k02, k20, 1e-12);
  });

  // RC Calculator check
  const rc = SUTSections.calcRectangularRC(0.3, 0.6, 28e6);
  checkApprox('RC Ec = 4700*sqrt(28) MPa', rc.E, 4700 * Math.sqrt(28) * 1e6);
  checkApprox('RC I = bh^3/12', rc.I, 0.3 * Math.pow(0.6, 3) / 12);
}

// ---------------------------------------------------------------------------
// 7. All 4 Templates Across All 5 Load Views (DL, LL, WL, COMB1, ENVELOPE)
// ---------------------------------------------------------------------------
console.log('\n7. Templates Verification (portal, continuous, gable, pratt x 5 views)');
{
  const SUTApp = require('./app.js');
  const templates = ['portal', 'continuous', 'gable', 'pratt'];
  const views = ['DL', 'LL', 'WL', 'COMB1', 'ENVELOPE'];
  templates.forEach(function (tpl) {
    const model = SUTApp.buildTemplate(tpl);
    views.forEach(function (vw) {
      const res = SUTSolver.solveView(model, vw);
      assert.strictEqual(res.ok, true, tpl + ' / ' + vw + ' must solve cleanly');
      if (res.equilibrium) {
        checkApprox(tpl + ' [' + vw + '] sumFx', res.equilibrium.sumFx, 0, 0.01, 1e-6);
        checkApprox(tpl + ' [' + vw + '] sumFy', res.equilibrium.sumFy, 0, 0.01, 1e-6);
        checkApprox(tpl + ' [' + vw + '] sumMzO', res.equilibrium.sumMzO, 0, 0.01, 1e-6);
      } else {
        passed++;
        console.log('  [PASS] ' + tpl + ' [' + vw + '] envelope solved cleanly');
      }
    });
  });
}

// ---------------------------------------------------------------------------
// 8. T-Junction Auto-Split Equivalence (Partial Trapezoid + Point Load)
// ---------------------------------------------------------------------------
console.log('\n8. T-Junction Auto-Split Equivalence (Exact Load Remapping)');
{
  const SUTApp = require('./app.js');
  const model = {
    nodes: [
      { id: 1, x: 0, y: 0, support: 'fixed' },
      { id: 2, x: 10, y: 0, support: 'pin' }
    ],
    members: [
      { id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST, releaseStart: false, releaseEnd: false }
    ],
    nodalLoads: [],
    memberLoads: [
      { id: 1, memberId: 1, type: 'dist', direction: 'GY', a: 2, b: 8, w1: -6000, w2: -18000 },
      { id: 2, memberId: 1, type: 'point', direction: 'GY', a: 6.5, P: -25000 }
    ]
  };
  const before = SUTSolver.solve(model);
  assert.strictEqual(before.ok, true);

  // Split at x = 4.0 (inside partial trapezoid, before point load) and again at x = 7.5
  const split1 = SUTApp.splitMemberInModel(model, 1, 4.0, 0);
  assert.ok(split1 && split1.node, 'First split should succeed');
  const split2 = SUTApp.splitMemberInModel(model, 1, 7.5, 0); // tests fallback member lookup!
  assert.ok(split2 && split2.node, 'Second split via fallback should succeed');
  assert.strictEqual(model.members.length, 3, 'Should have 3 connected segments');

  const after = SUTSolver.solve(model);
  assert.strictEqual(after.ok, true);

  checkApprox('Split R_Y,1', after.nodeResults[1].ry, before.nodeResults[1].ry, 1e-4);
  checkApprox('Split M_Z,1', after.nodeResults[1].mz, before.nodeResults[1].mz, 1e-4);
  checkApprox('Split R_Y,2', after.nodeResults[2].ry, before.nodeResults[2].ry, 1e-4);
  checkApprox('Split maxDisp (finer sub-station peak)', after.globalExtrema.maxDisp, before.globalExtrema.maxDisp, 0.001);
  checkApprox('Split maxAbsM', after.globalExtrema.maxAbsM, before.globalExtrema.maxAbsM, 1e-4);
  checkApprox('Split dy(4.0) continuity', after.nodeResults[split1.node.id].dy, stationAt(before.memberResults[1].stations, 4.0).dyGlobal, 1e-4);
  checkApprox('Split dy(7.5) continuity', after.nodeResults[split2.node.id].dy, stationAt(before.memberResults[1].stations, 7.5).dyGlobal, 1e-4);
  checkApprox('Split equilibrium sumFy', after.equilibrium.sumFy, 0, 0.01, 1e-7);
}

// ---------------------------------------------------------------------------
// 9. Engine Audit Regression Suite
// ---------------------------------------------------------------------------
console.log('\n9. Engine Audit Regression Suite');
{
  // 9.1 COMB1 with omitted w2
  const mComb = {
    nodes: [{ id: 1, x: 0, y: 0, support: 'pin' }, { id: 2, x: 6, y: 0, support: 'roller-x' }],
    members: [{ id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST }],
    nodalLoads: [],
    memberLoads: [{ id: 1, memberId: 1, loadCase: 'DL', type: 'dist', direction: 'GY', a: 0, b: 6, w1: -10000 }]
  };
  const rComb = SUTSolver.solveCase(mComb, 'COMB1');
  assert.strictEqual(rComb.ok, true);
  checkApprox('COMB1 w2-omitted R_Y,1', rComb.nodeResults[1].ry, 36000);
  checkApprox('COMB1 w2-omitted R_Y,2', rComb.nodeResults[2].ry, 36000);
  checkApprox('COMB1 w2-omitted M(3.0)', stationAt(rComb.memberResults[1].stations, 3.0).M, 54000);

  // 9.2 ENVELOPE sampleMemberStation at non-grid coordinate x = 2.333 m
  const rEnv = SUTSolver.solveView(mComb, 'ENVELOPE');
  assert.strictEqual(rEnv.ok, true);
  const sEnv = SUTSolver.sampleMemberStation(rEnv.memberResults[1].stations, 2.333, true);
  const exactMmaxEnv = 36000 * 2.333 - 0.5 * 12000 * 2.333 * 2.333;
  assert.strictEqual(Number.isFinite(sEnv.Mmax), true, 'Envelope interpolated Mmax should be finite');
  assert.strictEqual(Number.isFinite(sEnv.Mmin), true, 'Envelope interpolated Mmin should be finite');
  checkApprox('Envelope sample Mmax @ 2.333', sEnv.Mmax, exactMmaxEnv, 0.01);
  checkApprox('Envelope sample Mmin @ 2.333', sEnv.Mmin, 0, 0.01, 1e-6);

  // 9.3 Extreme slender propped cantilever (I=1e-14, A=0.1, L=20, releaseEnd=true)
  const mSlender = {
    nodes: [{ id: 1, x: 0, y: 0, support: 'fixed' }, { id: 2, x: 20, y: 0, support: 'fixed' }],
    members: [{ id: 1, startNodeId: 1, endNodeId: 2, section: { E: 200e9, A: 0.1, I: 1e-14 }, releaseStart: false, releaseEnd: true }],
    nodalLoads: [],
    memberLoads: [{ id: 1, memberId: 1, type: 'dist', direction: 'GY', a: 0, b: 20, w1: -100, w2: -100 }]
  };
  const rSlender = SUTSolver.solve(mSlender);
  assert.strictEqual(rSlender.ok, true);
  checkApprox('Slender propped R_Y,1', rSlender.nodeResults[1].ry, 1250);
  checkApprox('Slender propped R_Y,2', rSlender.nodeResults[2].ry, 750);
  checkApprox('Slender propped M(0+)', rSlender.memberResults[1].stations[0].M, -5000);
  checkApprox('Slender propped M(L-)', rSlender.memberResults[1].stations[rSlender.memberResults[1].stations.length - 1].M, 0, 0.01, 1e-6);

  // 9.4 Pure pin joint with applied nodal moment Mz rejected cleanly
  const mPinMz = {
    nodes: [{ id: 1, x: 0, y: 0, support: 'pin' }, { id: 2, x: 4, y: 0, support: 'roller-x' }],
    members: [{ id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST, releaseStart: true, releaseEnd: true }],
    nodalLoads: [{ id: 1, nodeId: 1, fx: 0, fy: 0, mz: 10000 }],
    memberLoads: []
  };
  const rPinMz = SUTSolver.solve(mPinMz);
  assert.strictEqual(rPinMz.ok, false, 'Pure pin joint with external Mz must be rejected');
  console.log('  [PASS] Pure pin joint Mz rejected cleanly: ' + rPinMz.error);
  passed++;

  // 9.5 Swapped a > b trapezoidal load
  const mSwap = {
    nodes: [{ id: 1, x: 0, y: 0, support: 'pin' }, { id: 2, x: 6, y: 0, support: 'roller-x' }],
    members: [{ id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST }],
    nodalLoads: [],
    memberLoads: [{ id: 1, memberId: 1, type: 'dist', direction: 'GY', a: 5, b: 2, w1: -6000, w2: -12000 }]
  };
  const mNorm = {
    nodes: [{ id: 1, x: 0, y: 0, support: 'pin' }, { id: 2, x: 6, y: 0, support: 'roller-x' }],
    members: [{ id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST }],
    nodalLoads: [],
    memberLoads: [{ id: 1, memberId: 1, type: 'dist', direction: 'GY', a: 2, b: 5, w1: -12000, w2: -6000 }]
  };
  const rSwap = SUTSolver.solve(mSwap);
  const rNorm = SUTSolver.solve(mNorm);
  assert.strictEqual(rSwap.ok, true);
  checkApprox('Swapped a>b R_Y,1', rSwap.nodeResults[1].ry, rNorm.nodeResults[1].ry);
  checkApprox('Swapped a>b R_Y,2', rSwap.nodeResults[2].ry, rNorm.nodeResults[2].ry);

  // 9.6 Sign-changing trapezoidal load (w1=+10 kN/m, w2=-10 kN/m on [0,6])
  const mSign = {
    nodes: [{ id: 1, x: 0, y: 0, support: 'pin' }, { id: 2, x: 6, y: 0, support: 'roller-x' }],
    members: [{ id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST }],
    nodalLoads: [],
    memberLoads: [{ id: 1, memberId: 1, type: 'dist', direction: 'GY', a: 0, b: 6, w1: 10000, w2: -10000 }]
  };
  const rSign = SUTSolver.solve(mSign);
  assert.strictEqual(rSign.ok, true);
  const mrSign = rSign.memberResults[1];
  const mPeakExact = (10000 / 3) * Math.sqrt(3);
  checkApprox('Sign-changing trap R_Y,1', rSign.nodeResults[1].ry, -10000);
  checkApprox('Sign-changing trap R_Y,2', rSign.nodeResults[2].ry, 10000);
  checkApprox('Sign-changing trap V(3.0) peak', stationAt(mrSign.stations, 3.0).V, 5000);
  checkApprox('Sign-changing trap M_max', mrSign.extrema.Mmax.val, mPeakExact);
  checkApprox('Sign-changing trap M_min', mrSign.extrema.Mmin.val, -mPeakExact);

  // 9.7 Reversed member direction & 3-hinged arch
  const mRev = {
    nodes: [{ id: 1, x: 6, y: 0, support: 'fixed' }, { id: 2, x: 0, y: 0, support: 'fixed' }],
    members: [{ id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST }],
    nodalLoads: [],
    memberLoads: [{ id: 1, memberId: 1, type: 'dist', direction: 'GY', a: 0, b: 6, w1: -10000, w2: -10000 }]
  };
  const rRev = SUTSolver.solve(mRev);
  checkApprox('Reversed fixed-fixed dy(3.0)', stationAt(rRev.memberResults[1].stations, 3.0).dyGlobal, -(10000 * Math.pow(6, 4)) / (384 * E_TEST * I_TEST));

  const mArch = {
    nodes: [{ id: 1, x: 0, y: 0, support: 'pin' }, { id: 2, x: 4, y: 3, support: 'free' }, { id: 3, x: 8, y: 0, support: 'pin' }],
    members: [
      { id: 1, startNodeId: 1, endNodeId: 2, section: SEC_TEST, releaseStart: false, releaseEnd: true },
      { id: 2, startNodeId: 2, endNodeId: 3, section: SEC_TEST, releaseStart: true, releaseEnd: false }
    ],
    nodalLoads: [{ id: 1, nodeId: 2, fx: 0, fy: -60000, mz: 0 }],
    memberLoads: []
  };
  const rArch = SUTSolver.solve(mArch);
  assert.strictEqual(rArch.ok, true);
  checkApprox('3-hinged arch Rx,1', rArch.nodeResults[1].rx, 40000);
  checkApprox('3-hinged arch Ry,1', rArch.nodeResults[1].ry, 30000);
  checkApprox('3-hinged arch Rx,3', rArch.nodeResults[3].rx, -40000);
  checkApprox('3-hinged arch Ry,3', rArch.nodeResults[3].ry, 30000);
}

console.log('\nSummary: ' + passed + ' passed, ' + failed + ' failed.');
process.exit(failed === 0 ? 0 : 1);

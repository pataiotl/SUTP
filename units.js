(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SUTUnits = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const G0 = 9.80665;
  const FT_TO_M = 0.3048;
  const IN_TO_M = 0.0254;
  const KIP_TO_N = 1000 * 0.45359237 * G0; // 4448.2216152605 N
  const KIPFT_TO_NM = KIP_TO_N * FT_TO_M;   // 1355.8179483314004 N·m
  const KIP_PER_FT_TO_NPM = KIP_TO_N / FT_TO_M; // 14593.902937206365 N/m
  const KSI_TO_PA = KIP_TO_N / (IN_TO_M * IN_TO_M); // 6894757.293168361 Pa
  const IN2_TO_M2 = IN_TO_M * IN_TO_M;    // 6.4516e-4 m²
  const IN4_TO_M4 = IN2_TO_M2 * IN2_TO_M2; // 4.162314256e-7 m⁴

  const SYSTEMS = {
    kN_m: {
      id: 'kN_m',
      label: 'kN, m',
      units: {
        length:      { label: 'm',        toSI: 1 },
        disp:        { label: 'mm',       toSI: 1e-3 },
        rot:         { label: 'rad',      toSI: 1 },
        force:       { label: 'kN',       toSI: 1e3 },
        moment:      { label: 'kN·m',     toSI: 1e3 },
        distLoad:    { label: 'kN/m',     toSI: 1e3 },
        stress:      { label: 'MPa',      toSI: 1e6 },
        area:        { label: 'cm²',      toSI: 1e-4 },
        inertia:     { label: 'cm⁴',      toSI: 1e-8 },
        secDim:      { label: 'mm',       toSI: 1e-3 },
        springTrans: { label: 'kN/m',     toSI: 1e3 },
        springRot:   { label: 'kN·m/rad', toSI: 1e3 }
      },
      decimals: {
        length: 3, disp: 3, rot: 5, force: 2, moment: 2, distLoad: 2,
        stress: 1, area: 2, inertia: 1, secDim: 1, springTrans: 1, springRot: 1
      }
    },
    tonf_m: {
      id: 'tonf_m',
      label: 'tonf, m',
      units: {
        length:      { label: 'm',          toSI: 1 },
        disp:        { label: 'mm',         toSI: 1e-3 },
        rot:         { label: 'rad',        toSI: 1 },
        force:       { label: 'tonf',       toSI: 1000 * G0 },
        moment:      { label: 'tonf·m',     toSI: 1000 * G0 },
        distLoad:    { label: 'tonf/m',     toSI: 1000 * G0 },
        stress:      { label: 'kgf/cm²',    toSI: 1e4 * G0 },
        area:        { label: 'cm²',        toSI: 1e-4 },
        inertia:     { label: 'cm⁴',        toSI: 1e-8 },
        secDim:      { label: 'cm',         toSI: 0.01 },
        springTrans: { label: 'tonf/m',     toSI: 1000 * G0 },
        springRot:   { label: 'tonf·m/rad', toSI: 1000 * G0 }
      },
      decimals: {
        length: 3, disp: 3, rot: 5, force: 3, moment: 3, distLoad: 3,
        stress: 1, area: 2, inertia: 1, secDim: 1, springTrans: 2, springRot: 2
      }
    },
    kgf_cm: {
      id: 'kgf_cm',
      label: 'kgf, cm',
      units: {
        length:      { label: 'cm',         toSI: 0.01 },
        disp:        { label: 'cm',         toSI: 0.01 },
        rot:         { label: 'rad',        toSI: 1 },
        force:       { label: 'kgf',        toSI: G0 },
        moment:      { label: 'kgf·cm',     toSI: 0.01 * G0 },
        distLoad:    { label: 'kgf/cm',     toSI: 100 * G0 },
        stress:      { label: 'kgf/cm²',    toSI: 1e4 * G0 },
        area:        { label: 'cm²',        toSI: 1e-4 },
        inertia:     { label: 'cm⁴',        toSI: 1e-8 },
        secDim:      { label: 'cm',         toSI: 0.01 },
        springTrans: { label: 'kgf/cm',     toSI: 100 * G0 },
        springRot:   { label: 'kgf·cm/rad', toSI: 0.01 * G0 }
      },
      decimals: {
        length: 1, disp: 4, rot: 5, force: 1, moment: 1, distLoad: 2,
        stress: 1, area: 2, inertia: 1, secDim: 1, springTrans: 1, springRot: 1
      }
    },
    kip_ft: {
      id: 'kip_ft',
      label: 'kip, ft',
      units: {
        length:      { label: 'ft',         toSI: FT_TO_M },
        disp:        { label: 'in',         toSI: IN_TO_M },
        rot:         { label: 'rad',        toSI: 1 },
        force:       { label: 'kip',        toSI: KIP_TO_N },
        moment:      { label: 'kip·ft',     toSI: KIPFT_TO_NM },
        distLoad:    { label: 'kip/ft',     toSI: KIP_PER_FT_TO_NPM },
        stress:      { label: 'ksi',        toSI: KSI_TO_PA },
        area:        { label: 'in²',        toSI: IN2_TO_M2 },
        inertia:     { label: 'in⁴',        toSI: IN4_TO_M4 },
        secDim:      { label: 'in',         toSI: IN_TO_M },
        springTrans: { label: 'kip/ft',     toSI: KIP_PER_FT_TO_NPM },
        springRot:   { label: 'kip·ft/rad', toSI: KIPFT_TO_NM }
      },
      decimals: {
        length: 3, disp: 4, rot: 5, force: 2, moment: 2, distLoad: 3,
        stress: 1, area: 2, inertia: 1, secDim: 2, springTrans: 2, springRot: 2
      }
    }
  };

  function getSystem(systemId) {
    return SYSTEMS[systemId] || SYSTEMS.kN_m;
  }

  function getUnitSpec(quantity, systemId) {
    const sys = getSystem(systemId);
    return sys.units[quantity] || { label: '', toSI: 1 };
  }

  function toDisplay(valSI, quantity, systemId) {
    if (!Number.isFinite(valSI)) return 0;
    const spec = getUnitSpec(quantity, systemId);
    return valSI / spec.toSI;
  }

  function fromDisplay(valDisp, quantity, systemId) {
    if (!Number.isFinite(valDisp)) return 0;
    const spec = getUnitSpec(quantity, systemId);
    return valDisp * spec.toSI;
  }

  function unitLabel(quantity, systemId) {
    return getUnitSpec(quantity, systemId).label;
  }

  function defaultDecimals(quantity, systemId) {
    const sys = getSystem(systemId);
    return (sys.decimals && sys.decimals[quantity] !== undefined) ? sys.decimals[quantity] : 3;
  }

  function formatNumber(val, decimals) {
    if (!Number.isFinite(val)) return '—';
    const d = decimals === undefined ? 3 : decimals;
    const tol = Math.pow(10, -(d + 2));
    const clean = Math.abs(val) < tol ? 0 : val;
    const fixed = clean.toFixed(d);
    return fixed === ('-' + (0).toFixed(d)) ? (0).toFixed(d) : fixed;
  }

  function format(valSI, quantity, systemId, decimals) {
    const disp = toDisplay(valSI, quantity, systemId);
    const d = decimals === undefined ? defaultDecimals(quantity, systemId) : decimals;
    return formatNumber(disp, d);
  }

  function formatWithUnit(valSI, quantity, systemId, decimals) {
    const lbl = unitLabel(quantity, systemId);
    return format(valSI, quantity, systemId, decimals) + (lbl ? ' ' + lbl : '');
  }

  function formatSmart(num, sigFigs) {
    if (!Number.isFinite(num)) return '—';
    if (Math.abs(num) < 1e-12) return '0';
    const sf = sigFigs || 4;
    const abs = Math.abs(num);
    if (abs >= 1e5 || abs < 1e-3) {
      return num.toExponential(sf - 1);
    }
    const str = Number(num.toPrecision(sf)).toString();
    return str === '-0' ? '0' : str;
  }

  /**
   * Convert a canonical SI stiffness matrix entry K_SI (N, m, rad) into
   * the active display system (F_u, L_u, rad) while strictly preserving symmetry.
   * dofType: 0 = X translation, 1 = Y translation, 2 = Z rotation
   */
  function scaleStiffnessEntry(kSI, rowDofType, colDofType, systemId) {
    const sys = getSystem(systemId);
    const Fu = sys.units.force.toSI;
    const Lu = sys.units.length.toSI;
    const sRow = (rowDofType === 2) ? (Fu * Lu) : Fu;
    const sCol = (colDofType === 2) ? 1 : Lu;
    return kSI * (sCol / sRow);
  }

  function scaleForceEntry(fSI, dofType, systemId) {
    const sys = getSystem(systemId);
    const Fu = sys.units.force.toSI;
    const Lu = sys.units.length.toSI;
    const sRow = (dofType === 2) ? (Fu * Lu) : Fu;
    return fSI / sRow;
  }

  function stiffnessMatrixLabel(systemId) {
    const sys = getSystem(systemId);
    return sys.units.force.label + ', ' + sys.units.length.label + ', rad';
  }

  function listSystems() {
    return Object.keys(SYSTEMS).map(function (id) {
      return { id: id, label: SYSTEMS[id].label };
    });
  }

  return {
    CONSTANTS: {
      G0: G0,
      FT_TO_M: FT_TO_M,
      IN_TO_M: IN_TO_M,
      KIP_TO_N: KIP_TO_N,
      KIPFT_TO_NM: KIPFT_TO_NM,
      KSI_TO_PA: KSI_TO_PA
    },
    SYSTEMS: SYSTEMS,
    getSystem: getSystem,
    getUnitSpec: getUnitSpec,
    toDisplay: toDisplay,
    fromDisplay: fromDisplay,
    unitLabel: unitLabel,
    defaultDecimals: defaultDecimals,
    formatNumber: formatNumber,
    format: format,
    formatWithUnit: formatWithUnit,
    formatSmart: formatSmart,
    scaleStiffnessEntry: scaleStiffnessEntry,
    scaleForceEntry: scaleForceEntry,
    stiffnessMatrixLabel: stiffnessMatrixLabel,
    listSystems: listSystems
  };
}));

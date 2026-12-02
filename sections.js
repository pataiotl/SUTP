(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SUTSections = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STEEL_E = 200e9; // 200 GPa in Pa

  // Standard JIS / Thai Structural Steel Profiles (stored in canonical SI: Pa, m², m⁴)
  const STEEL_H_BEAMS = [
    { id: 'H-150x150x7x10',   name: 'H-150x150x7x10',   type: 'steel', E: STEEL_E, A: 40.14e-4,  I: 1640e-8,  H: 0.150, B: 0.150, tw: 0.007,  tf: 0.010 },
    { id: 'H-200x100x5.5x8',  name: 'H-200x100x5.5x8',  type: 'steel', E: STEEL_E, A: 27.16e-4,  I: 1840e-8,  H: 0.200, B: 0.100, tw: 0.0055, tf: 0.008 },
    { id: 'H-200x200x8x12',   name: 'H-200x200x8x12',   type: 'steel', E: STEEL_E, A: 63.53e-4,  I: 4720e-8,  H: 0.200, B: 0.200, tw: 0.008,  tf: 0.012 },
    { id: 'H-250x125x6x9',    name: 'H-250x125x6x9',    type: 'steel', E: STEEL_E, A: 37.66e-4,  I: 4050e-8,  H: 0.250, B: 0.125, tw: 0.006,  tf: 0.009 },
    { id: 'H-250x250x9x14',   name: 'H-250x250x9x14',   type: 'steel', E: STEEL_E, A: 92.18e-4,  I: 10800e-8, H: 0.250, B: 0.250, tw: 0.009,  tf: 0.014 },
    { id: 'H-300x150x6.5x9',  name: 'H-300x150x6.5x9',  type: 'steel', E: STEEL_E, A: 46.78e-4,  I: 7210e-8,  H: 0.300, B: 0.150, tw: 0.0065, tf: 0.009 },
    { id: 'H-300x300x10x15',  name: 'H-300x300x10x15',  type: 'steel', E: STEEL_E, A: 119.8e-4,  I: 20400e-8, H: 0.300, B: 0.300, tw: 0.010,  tf: 0.015 },
    { id: 'H-350x175x7x11',   name: 'H-350x175x7x11',   type: 'steel', E: STEEL_E, A: 63.14e-4,  I: 13600e-8, H: 0.350, B: 0.175, tw: 0.007,  tf: 0.011 },
    { id: 'H-400x200x8x13',   name: 'H-400x200x8x13',   type: 'steel', E: STEEL_E, A: 84.12e-4,  I: 23700e-8, H: 0.400, B: 0.200, tw: 0.008,  tf: 0.013 },
    { id: 'H-500x200x10x16',  name: 'H-500x200x10x16',  type: 'steel', E: STEEL_E, A: 114.2e-4,  I: 47800e-8, H: 0.500, B: 0.200, tw: 0.010,  tf: 0.016 },
    { id: 'SHS-100x100x6',    name: 'SHS-100x100x6',    type: 'steel', E: STEEL_E, A: 22.56e-4,  I: 334e-8,   H: 0.100, B: 0.100, tw: 0.006,  tf: 0.006 },
    { id: '2L-75x75x6',       name: '2L-75x75x6',       type: 'steel', E: STEEL_E, A: 17.45e-4,  I: 92.2e-8,  H: 0.075, B: 0.150, tw: 0.006,  tf: 0.006 }
  ];

  /**
   * Compute ACI 318 rectangular RC gross section properties in canonical SI units.
   * Ec = 4700 * sqrt(fc' in MPa) MPa
   */
  function calcRectangularRC(b_m, h_m, fc_Pa, customName) {
    const b = Math.max(Number(b_m) || 0.25, 0.01);
    const h = Math.max(Number(h_m) || 0.50, 0.01);
    const fc = Math.max(Number(fc_Pa) || 28e6, 1e6);
    const fcMPa = fc / 1e6;
    const E = 4700 * Math.sqrt(fcMPa) * 1e6;
    const A = b * h;
    const I = (b * Math.pow(h, 3)) / 12;
    const bCm = Math.round(b * 100);
    const hCm = Math.round(h * 100);
    return {
      name: customName || ('RC ' + bCm + 'x' + hCm + ' (' + Math.round(fcMPa) + ' MPa)'),
      type: 'rc',
      E: E,
      A: A,
      I: I,
      b: b,
      h: h,
      fc: fc
    };
  }

  const RC_PRESETS = [
    calcRectangularRC(0.25, 0.50, 28e6, 'RC 25x50 (28 MPa)'),
    calcRectangularRC(0.30, 0.60, 28e6, 'RC 30x60 (28 MPa)'),
    calcRectangularRC(0.35, 0.35, 28e6, 'RC 35x35 Col (28 MPa)'),
    calcRectangularRC(0.40, 0.40, 28e6, 'RC 40x40 Col (28 MPa)')
  ];

  function getSteelPreset(idOrName) {
    const found = STEEL_H_BEAMS.find(function (s) {
      return s.id === idOrName || s.name === idOrName;
    });
    return found ? Object.assign({}, found) : Object.assign({}, STEEL_H_BEAMS[5]);
  }

  function createCustomSection(E, A, I, name) {
    return {
      name: name || 'Custom Section',
      type: 'custom',
      E: Math.max(Number(E) || 200e9, 1e3),
      A: Math.max(Number(A) || 1e-3, 1e-9),
      I: Math.max(Number(I) || 1e-5, 1e-12)
    };
  }

  function cloneSection(sec) {
    if (!sec) return getSteelPreset('H-300x150x6.5x9');
    return Object.assign({}, sec);
  }

  return {
    STEEL_E: STEEL_E,
    STEEL_H_BEAMS: STEEL_H_BEAMS,
    RC_PRESETS: RC_PRESETS,
    calcRectangularRC: calcRectangularRC,
    getSteelPreset: getSteelPreset,
    createCustomSection: createCustomSection,
    cloneSection: cloneSection
  };
}));

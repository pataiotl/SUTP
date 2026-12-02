(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      root,
      require('./units.js'),
      require('./sections.js'),
      require('./solver.js')
    );
  } else {
    root.SUTApp = factory(root, root.SUTUnits, root.SUTSections, root.SUTSolver);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', root.SUTApp.init);
    } else {
      root.SUTApp.init();
    }
  }
}(typeof self !== 'undefined' ? self : this, function (root, Units, Sections, Solver) {
  'use strict';

  function cloneModel(m) {
    return JSON.parse(JSON.stringify(m));
  }

  function nextEntityId(arr) {
    let max = 0;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i].id > max) max = arr[i].id;
    }
    return max + 1;
  }

  function findMemberContainingPoint(model, wx, wy) {
    let bestIdx = -1;
    let bestDist = 1e-3;
    for (let i = 0; i < model.members.length; i++) {
      const mm = model.members[i];
      const n1 = model.nodes.find(function (n) { return n.id === mm.startNodeId; });
      const n2 = model.nodes.find(function (n) { return n.id === mm.endNodeId; });
      if (!n1 || !n2) continue;
      const dx = n2.x - n1.x;
      const dy = n2.y - n1.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-12) continue;
      const t = ((wx - n1.x) * dx + (wy - n1.y) * dy) / lenSq;
      if (t <= 0.005 || t >= 0.995) continue;
      const d = Math.hypot(wx - (n1.x + t * dx), wy - (n1.y + t * dy));
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  /**
   * T-Junction Auto-Split: Splits an existing member at world (wx, wy)
   * into two connected segments preserving section, outer releases, and exact loads.
   */
  function splitMemberInModel(model, memberId, wx, wy) {
    let mIdx = model.members.findIndex(function (m) { return m.id === memberId; });
    if (mIdx !== -1) {
      const mCheck = model.members[mIdx];
      const c1 = model.nodes.find(function (n) { return n.id === mCheck.startNodeId; });
      const c2 = model.nodes.find(function (n) { return n.id === mCheck.endNodeId; });
      if (c1 && c2) {
        const dx = c2.x - c1.x;
        const dy = c2.y - c1.y;
        const lenSq = dx * dx + dy * dy;
        const t = lenSq > 1e-12 ? ((wx - c1.x) * dx + (wy - c1.y) * dy) / lenSq : -1;
        const dist = lenSq > 1e-12 ? Math.hypot(wx - (c1.x + t * dx), wy - (c1.y + t * dy)) : Infinity;
        if (t <= 0.005 || t >= 0.995 || dist > 1e-3) {
          const fallbackIdx = findMemberContainingPoint(model, wx, wy);
          if (fallbackIdx !== -1) mIdx = fallbackIdx;
        }
      }
    } else {
      mIdx = findMemberContainingPoint(model, wx, wy);
    }
    if (mIdx === -1) return null;

    const m = model.members[mIdx];
    const n1 = model.nodes.find(function (n) { return n.id === m.startNodeId; });
    const n2 = model.nodes.find(function (n) { return n.id === m.endNodeId; });
    if (!n1 || !n2) return null;

    const dx = n2.x - n1.x;
    const dy = n2.y - n1.y;
    const L = Math.hypot(dx, dy);
    if (L < 1e-9) return null;

    let t = ((wx - n1.x) * dx + (wy - n1.y) * dy) / (L * L);
    t = Math.max(0.01, Math.min(0.99, t));
    const newX = n1.x + t * dx;
    const newY = n1.y + t * dy;
    const xSplit = t * L;

    const newNode = { id: nextEntityId(model.nodes), x: newX, y: newY, support: 'free' };
    model.nodes.push(newNode);

    const m1Id = m.id;
    const m2Id = nextEntityId(model.members);
    const m1 = {
      id: m1Id,
      startNodeId: m.startNodeId,
      endNodeId: newNode.id,
      section: Sections.cloneSection(m.section),
      releaseStart: !!m.releaseStart,
      releaseEnd: false
    };
    const m2 = {
      id: m2Id,
      startNodeId: newNode.id,
      endNodeId: m.endNodeId,
      section: Sections.cloneSection(m.section),
      releaseStart: false,
      releaseEnd: !!m.releaseEnd
    };
    model.members.splice(mIdx, 1, m1, m2);

    const updatedLoads = [];
    let loadNextId = nextEntityId(model.memberLoads);
    model.memberLoads.forEach(function (ld) {
      if (ld.memberId !== m.id) {
        updatedLoads.push(ld);
        return;
      }
      if (ld.type === 'point' || ld.type === 'moment') {
        if (ld.a <= xSplit + 1e-9) {
          updatedLoads.push(Object.assign({}, ld, { memberId: m1Id }));
        } else {
          updatedLoads.push(Object.assign({}, ld, { memberId: m2Id, a: ld.a - xSplit }));
        }
      } else {
        const a = ld.a !== undefined ? ld.a : 0;
        const b = ld.b !== undefined ? ld.b : L;
        const w1 = ld.w1 !== undefined ? ld.w1 : (ld.w || 0);
        const w2 = ld.w2 !== undefined ? ld.w2 : w1;
        const span = Math.max(b - a, 1e-12);
        const wAt = function (x) { return w1 + (w2 - w1) * ((x - a) / span); };

        if (a < xSplit - 1e-9) {
          const b1 = Math.min(b, xSplit);
          updatedLoads.push(Object.assign({}, ld, {
            memberId: m1Id, a: a, b: b1, w1: w1, w2: wAt(b1)
          }));
        }
        if (b > xSplit + 1e-9) {
          const a2 = Math.max(a, xSplit);
          const isFirst = a < xSplit - 1e-9;
          updatedLoads.push(Object.assign({}, ld, {
            id: isFirst ? (loadNextId++) : ld.id,
            memberId: m2Id,
            a: a2 - xSplit,
            b: b - xSplit,
            w1: wAt(a2),
            w2: w2
          }));
        }
      }
    });
    model.memberLoads = updatedLoads;

    return { node: newNode, oldMemberId: m.id, m1Id: m1Id, m2Id: m2Id };
  }

  function buildTemplate(name) {
    if (name === 'blank') {
      return { nodes: [], members: [], nodalLoads: [], memberLoads: [] };
    }

    if (name === 'continuous') {
      const rc = Sections.calcRectangularRC(0.30, 0.60, 28e6);
      return {
        nodes: [
          { id: 1, x: 0,  y: 0, support: 'pin' },
          { id: 2, x: 5,  y: 0, support: 'roller-x' },
          { id: 3, x: 11, y: 0, support: 'roller-x' },
          { id: 4, x: 16, y: 0, support: 'roller-x' }
        ],
        members: [
          { id: 1, startNodeId: 1, endNodeId: 2, section: Sections.cloneSection(rc), releaseStart: false, releaseEnd: false },
          { id: 2, startNodeId: 2, endNodeId: 3, section: Sections.cloneSection(rc), releaseStart: true,  releaseEnd: false },
          { id: 3, startNodeId: 3, endNodeId: 4, section: Sections.cloneSection(rc), releaseStart: false, releaseEnd: false }
        ],
        nodalLoads: [],
        memberLoads: [
          { id: 1, memberId: 1, loadCase: 'DL', type: 'dist', direction: 'GY', a: 0, b: 5, w1: -18000, w2: -18000 },
          { id: 2, memberId: 2, loadCase: 'DL', type: 'dist', direction: 'GY', a: 0, b: 6, w1: -18000, w2: -18000 },
          { id: 3, memberId: 3, loadCase: 'DL', type: 'dist', direction: 'GY', a: 0, b: 5, w1: -18000, w2: -18000 },
          { id: 4, memberId: 2, loadCase: 'LL', type: 'dist', direction: 'GY', a: 1, b: 5, w1: -12000, w2: -24000 },
          { id: 5, memberId: 3, loadCase: 'LL', type: 'point', direction: 'GY', a: 2.5, P: -30000 }
        ]
      };
    }

    if (name === 'gable') {
      const colSec = Sections.getSteelPreset('H-250x125x6x9');
      const rafSec = Sections.getSteelPreset('H-300x150x6.5x9');
      return {
        nodes: [
          { id: 1, x: 0,  y: 0,   support: 'pin' },
          { id: 2, x: 0,  y: 4,   support: 'free' },
          { id: 3, x: 5,  y: 6.5, support: 'free' },
          { id: 4, x: 10, y: 4,   support: 'free' },
          { id: 5, x: 10, y: 0,   support: 'pin' }
        ],
        members: [
          { id: 1, startNodeId: 1, endNodeId: 2, section: Sections.cloneSection(colSec), releaseStart: false, releaseEnd: false },
          { id: 2, startNodeId: 2, endNodeId: 3, section: Sections.cloneSection(rafSec), releaseStart: false, releaseEnd: false },
          { id: 3, startNodeId: 3, endNodeId: 4, section: Sections.cloneSection(rafSec), releaseStart: false, releaseEnd: false },
          { id: 4, startNodeId: 5, endNodeId: 4, section: Sections.cloneSection(colSec), releaseStart: false, releaseEnd: false }
        ],
        nodalLoads: [
          { id: 1, nodeId: 2, loadCase: 'WL', fx: 12000, fy: 0, mz: 0 }
        ],
        memberLoads: [
          { id: 1, memberId: 2, loadCase: 'DL', type: 'dist', direction: 'GY',      a: 0, b: Math.hypot(5, 2.5), w1: -10000, w2: -10000 },
          { id: 2, memberId: 3, loadCase: 'DL', type: 'dist', direction: 'GY',      a: 0, b: Math.hypot(5, 2.5), w1: -10000, w2: -10000 },
          { id: 3, memberId: 2, loadCase: 'LL', type: 'dist', direction: 'GY-Proj', a: 0, b: Math.hypot(5, 2.5), w1: -12000, w2: -12000 },
          { id: 4, memberId: 3, loadCase: 'LL', type: 'dist', direction: 'GY-Proj', a: 0, b: Math.hypot(5, 2.5), w1: -12000, w2: -12000 },
          { id: 5, memberId: 1, loadCase: 'WL', type: 'dist', direction: 'GX',      a: 0, b: 4,                   w1: 6000,   w2: 6000 }
        ]
      };
    }

    if (name === 'pratt') {
      const chordSec = Sections.getSteelPreset('SHS-100x100x6');
      return {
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
          { id: 1,  startNodeId: 1, endNodeId: 2, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 2,  startNodeId: 2, endNodeId: 3, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 3,  startNodeId: 3, endNodeId: 4, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 4,  startNodeId: 4, endNodeId: 5, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 5,  startNodeId: 6, endNodeId: 7, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 6,  startNodeId: 7, endNodeId: 8, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 7,  startNodeId: 1, endNodeId: 6, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 8,  startNodeId: 2, endNodeId: 6, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 9,  startNodeId: 6, endNodeId: 3, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 10, startNodeId: 3, endNodeId: 7, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 11, startNodeId: 8, endNodeId: 3, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 12, startNodeId: 4, endNodeId: 8, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true },
          { id: 13, startNodeId: 5, endNodeId: 8, section: Sections.cloneSection(chordSec), releaseStart: true, releaseEnd: true }
        ],
        nodalLoads: [
          { id: 1, nodeId: 2, loadCase: 'DL', fx: 0, fy: -40000, mz: 0 },
          { id: 2, nodeId: 3, loadCase: 'DL', fx: 0, fy: -60000, mz: 0 },
          { id: 3, nodeId: 4, loadCase: 'DL', fx: 0, fy: -40000, mz: 0 },
          { id: 4, nodeId: 2, loadCase: 'LL', fx: 0, fy: -25000, mz: 0 },
          { id: 5, nodeId: 3, loadCase: 'LL', fx: 0, fy: -35000, mz: 0 },
          { id: 6, nodeId: 4, loadCase: 'LL', fx: 0, fy: -25000, mz: 0 },
          { id: 7, nodeId: 6, loadCase: 'WL', fx: 18000, fy: 0, mz: 0 }
        ],
        memberLoads: []
      };
    }

    // Default: Classic 2D Portal Frame
    const col = Sections.getSteelPreset('H-250x250x9x14');
    const beam = Sections.getSteelPreset('H-300x150x6.5x9');
    return {
      nodes: [
        { id: 1, x: 0, y: 0, support: 'fixed' },
        { id: 2, x: 0, y: 4, support: 'free' },
        { id: 3, x: 6, y: 4, support: 'free' },
        { id: 4, x: 6, y: 0, support: 'pin' }
      ],
      members: [
        { id: 1, startNodeId: 1, endNodeId: 2, section: Sections.cloneSection(col),  releaseStart: false, releaseEnd: false },
        { id: 2, startNodeId: 2, endNodeId: 3, section: Sections.cloneSection(beam), releaseStart: false, releaseEnd: false },
        { id: 3, startNodeId: 4, endNodeId: 3, section: Sections.cloneSection(col),  releaseStart: false, releaseEnd: false }
      ],
      nodalLoads: [
        { id: 1, nodeId: 2, loadCase: 'WL', fx: 25000, fy: 0, mz: 0 }
      ],
      memberLoads: [
        { id: 1, memberId: 2, loadCase: 'DL', type: 'dist', direction: 'GY', a: 0, b: 6, w1: -15000, w2: -15000 },
        { id: 2, memberId: 2, loadCase: 'LL', type: 'dist', direction: 'GY', a: 0, b: 6, w1: -10000, w2: -10000 },
        { id: 3, memberId: 2, loadCase: 'LL', type: 'point', direction: 'GY', a: 3, P: -20000 },
        { id: 4, memberId: 1, loadCase: 'WL', type: 'dist', direction: 'GX', a: 0, b: 4, w1: 5000, w2: 5000 }
      ]
    };
  }

  // Browser App Controller
  function init() {
    const canvas = document.getElementById('cad-canvas');
    const canvasWrap = document.getElementById('canvas-wrap');
    if (!canvas || !canvasWrap) return;

    const vp = root.SUTCanvas.createViewport();
    const state = {
      model: buildTemplate('portal'),
      result: null,
      unitSystem: 'kN_m',
      theme: 'light',
      tool: 'select',
      supportPreset: 'pin',
      quickLoadType: 'dist',
      quickLoadValDisp: -10,
      quickLoadDir: 'GY',
      diagramMode: 'M',
      momentConvention: 'tension',
      dispScaleMult: 1.0,
      loadView: 'DL',
      showLoads: true,
      showReactions: true,
      showDofs: false,
      showLabels: true,
      snapGrid: true,
      selectedNodes: new Set(),
      selectedMembers: new Set(),
      hoverNodeId: null,
      hoverMemberId: null,
      snapPoint: null,
      draftStart: null,
      selectBox: null,
      diagramHover: null,
      drawerOpen: false,
      drawerTab: 'matrices',
      drawerMemberId: null,
      matrixKind: 'kLocal',
      matrixUnitMode: 'active',
      secTab: null,
      mlFormType: 'dist',
      lastSection: Sections.getSteelPreset('H-300x150x6.5x9'),
      undoStack: [],
      redoStack: []
    };

    const dom = {
      templateSelect: document.getElementById('template-select'),
      loadcaseSelect: document.getElementById('loadcase-select'),
      unitSelect: document.getElementById('unit-select'),
      btnSaveJson: document.getElementById('btn-save-json'),
      btnLoadJson: document.getElementById('btn-load-json'),
      fileLoadInput: document.getElementById('file-load-input'),
      btnExportCsv: document.getElementById('btn-export-csv'),
      btnMomentConv: document.getElementById('btn-moment-conv'),
      togLoads: document.getElementById('tog-loads'),
      togReactions: document.getElementById('tog-reactions'),
      togDofs: document.getElementById('tog-dofs'),
      togLabels: document.getElementById('tog-labels'),
      btnUndo: document.getElementById('btn-undo'),
      btnRedo: document.getElementById('btn-redo'),
      btnTheme: document.getElementById('btn-theme'),
      btnZoomFit: document.getElementById('btn-zoom-fit'),
      btnDeleteSel: document.getElementById('btn-delete-sel'),
      btnSnapToggle: document.getElementById('btn-snap-toggle'),
      toolOptions: document.getElementById('tool-options'),
      solverBanner: document.getElementById('solver-banner'),
      tooltip: document.getElementById('diagram-tooltip'),
      legend: document.getElementById('canvas-legend'),
      inspectorPanel: document.getElementById('inspector-panel'),
      btnToggleInspector: document.getElementById('btn-toggle-inspector'),
      inspectorContent: document.getElementById('inspector-content'),
      drawer: document.getElementById('results-drawer'),
      drawerToggleBtn: document.getElementById('drawer-toggle-btn'),
      drawerResizer: document.getElementById('drawer-resizer'),
      drawerContent: document.getElementById('drawer-content'),
      drawerMeta: document.getElementById('drawer-meta'),
      stDx: document.getElementById('st-dx'),
      stDy: document.getElementById('st-dy'),
      stLen: document.getElementById('st-len'),
      stAng: document.getElementById('st-ang'),
      stCursor: document.getElementById('st-cursor'),
      stSnapInfo: document.getElementById('st-snap-info'),
      stGridStep: document.getElementById('st-grid-step')
    };

    function nextId(arr) {
      return nextEntityId(arr);
    }

    function pushUndo() {
      state.undoStack.push(cloneModel(state.model));
      if (state.undoStack.length > 40) state.undoStack.shift();
      state.redoStack.length = 0;
      updateUndoButtons();
    }

    function updateUndoButtons() {
      dom.btnUndo.disabled = state.undoStack.length === 0;
      dom.btnRedo.disabled = state.redoStack.length === 0;
    }

    function splitMemberAtPoint(memberId, wx, wy) {
      const res = splitMemberInModel(state.model, memberId, wx, wy);
      if (!res) return null;
      if (state.selectedMembers.has(res.oldMemberId)) {
        state.selectedMembers.delete(res.oldMemberId);
        state.selectedMembers.add(res.m1Id);
        state.selectedMembers.add(res.m2Id);
      }
      return res.node;
    }

    function resolveSnapNode(snap) {
      if (!snap) return null;
      if (snap.type === 'node') {
        return state.model.nodes.find(function (n) { return n.id === snap.nodeId; }) || null;
      }
      if (snap.type === 'split' || snap.type === 'midpoint') {
        return splitMemberAtPoint(snap.memberId, snap.x, snap.y);
      }
      const nd = { id: nextId(state.model.nodes), x: snap.x, y: snap.y, support: 'free' };
      state.model.nodes.push(nd);
      return nd;
    }

    const actions = {
      setMomentConvention: function (conv) {
        state.momentConvention = conv;
        dom.btnMomentConv.textContent = conv === 'tension' ? 'M: Tension Side' : 'M: Positive Up';
        refreshAll(false);
      },
      setDispScale: function (mult) {
        state.dispScaleMult = mult;
        renderCanvas();
        updateToolOptions();
      },
      selectNode: function (nodeId) {
        state.selectedNodes.clear();
        state.selectedMembers.clear();
        state.selectedNodes.add(nodeId);
        refreshUI();
        renderCanvas();
      },
      selectMember: function (memberId) {
        state.selectedNodes.clear();
        state.selectedMembers.clear();
        state.selectedMembers.add(memberId);
        state.drawerMemberId = memberId;
        refreshUI();
        renderCanvas();
      },
      updateNodeCoords: function (nodeId, x, y) {
        const nd = state.model.nodes.find(function (n) { return n.id === nodeId; });
        if (!nd) return;
        pushUndo();
        nd.x = x;
        nd.y = y;
        refreshAll(true);
      },
      setNodeSupport: function (nodeId, sup) {
        const nd = state.model.nodes.find(function (n) { return n.id === nodeId; });
        if (!nd) return;
        pushUndo();
        nd.support = sup;
        refreshAll(true);
      },
      batchSetSupport: function (nodeIds, sup) {
        pushUndo();
        nodeIds.forEach(function (id) {
          const nd = state.model.nodes.find(function (n) { return n.id === id; });
          if (nd) nd.support = sup;
        });
        refreshAll(true);
      },
      addNodalLoad: function (nodeId, load) {
        pushUndo();
        state.model.nodalLoads.push(Object.assign({ id: nextId(state.model.nodalLoads), nodeId: nodeId }, load));
        refreshAll(true);
      },
      deleteNodalLoad: function (loadId) {
        pushUndo();
        state.model.nodalLoads = state.model.nodalLoads.filter(function (l) { return l.id !== loadId; });
        refreshAll(true);
      },
      setMemberReleases: function (memberId, relStart, relEnd) {
        const m = state.model.members.find(function (mm) { return mm.id === memberId; });
        if (!m) return;
        pushUndo();
        m.releaseStart = !!relStart;
        m.releaseEnd = !!relEnd;
        refreshAll(true);
      },
      batchSetReleases: function (memberIds, relStart, relEnd) {
        pushUndo();
        memberIds.forEach(function (id) {
          const m = state.model.members.find(function (mm) { return mm.id === id; });
          if (m) { m.releaseStart = !!relStart; m.releaseEnd = !!relEnd; }
        });
        refreshAll(true);
      },
      setSectionTab: function (tab) {
        state.secTab = tab;
        refreshUI();
      },
      applySection: function (memberId, sec, applyAll) {
        pushUndo();
        state.lastSection = Sections.cloneSection(sec);
        state.model.members.forEach(function (m) {
          if (applyAll || m.id === memberId) {
            m.section = Sections.cloneSection(sec);
          }
        });
        refreshAll(true);
      },
      batchSetSection: function (memberIds, sec) {
        pushUndo();
        state.lastSection = Sections.cloneSection(sec);
        memberIds.forEach(function (id) {
          const m = state.model.members.find(function (mm) { return mm.id === id; });
          if (m) m.section = Sections.cloneSection(sec);
        });
        refreshAll(true);
      },
      setMlFormType: function (t) {
        state.mlFormType = t;
        refreshUI();
      },
      addMemberLoad: function (memberId, load) {
        pushUndo();
        state.model.memberLoads.push(Object.assign({ id: nextId(state.model.memberLoads), memberId: memberId }, load));
        refreshAll(true);
      },
      deleteMemberLoad: function (loadId) {
        pushUndo();
        state.model.memberLoads = state.model.memberLoads.filter(function (l) { return l.id !== loadId; });
        refreshAll(true);
      },
      deleteSelected: function () {
        if (state.selectedNodes.size === 0 && state.selectedMembers.size === 0) return;
        pushUndo();
        const delNodes = new Set(state.selectedNodes);
        const delMembers = new Set(state.selectedMembers);

        // Cascade node deletion to connected members
        state.model.members.forEach(function (m) {
          if (delNodes.has(m.startNodeId) || delNodes.has(m.endNodeId)) {
            delMembers.add(m.id);
          }
        });

        state.model.nodes = state.model.nodes.filter(function (n) { return !delNodes.has(n.id); });
        state.model.members = state.model.members.filter(function (m) { return !delMembers.has(m.id); });
        state.model.nodalLoads = state.model.nodalLoads.filter(function (l) { return !delNodes.has(l.nodeId); });
        state.model.memberLoads = state.model.memberLoads.filter(function (l) { return !delMembers.has(l.memberId); });

        state.selectedNodes.clear();
        state.selectedMembers.clear();
        refreshAll(true);
      },
      setShowDofs: function (v) {
        state.showDofs = !!v;
        dom.togDofs.classList.toggle('active', state.showDofs);
        refreshUI();
        renderCanvas();
      },
      setDrawerMember: function (id) {
        state.drawerMemberId = id;
        refreshUI();
      },
      setMatrixKind: function (kind) {
        state.matrixKind = kind;
        refreshUI();
      },
      toggleMatrixUnitMode: function () {
        state.matrixUnitMode = state.matrixUnitMode === 'active' ? 'SI' : 'active';
        refreshUI();
      },
      exportCSV: function () {
        root.SUTUI.exportCSV(state.model, state.result, state.unitSystem);
      }
    };

    function runSolver() {
      if (state.model.nodes.length === 0 || state.model.members.length === 0) {
        state.result = { ok: false, error: 'Add nodes and members to run structural analysis.' };
      } else {
        state.result = Solver.solveView(state.model, state.loadView);
      }
      updateBanner();
      updateLegend();
    }

    function updateBanner() {
      const res = state.result;
      if (!res) {
        dom.solverBanner.classList.add('hidden');
        return;
      }
      if (!res.ok) {
        dom.solverBanner.className = 'solver-banner error';
        dom.solverBanner.textContent = res.error;
        dom.solverBanner.classList.remove('hidden');
      } else {
        // Show warning only for orphan unconnected nodes; pin-joint auto-stabilization is clean
        const orphanWarns = (res.warnings || []).filter(function (w) { return w.indexOf('unconnected') !== -1; });
        if (orphanWarns.length > 0) {
          dom.solverBanner.className = 'solver-banner warn';
          dom.solverBanner.textContent = orphanWarns[0];
          dom.solverBanner.classList.remove('hidden');
        } else {
          dom.solverBanner.classList.add('hidden');
        }
      }
    }

    function updateLegend() {
      const uSys = state.unitSystem;
      const mode = state.diagramMode;
      const lcObj = Solver.LOAD_CASES.find(function (c) { return c.id === state.loadView; }) || Solver.LOAD_CASES[0];
      let html = '<span><b>' + lcObj.short + '</b></span>';
      if (mode === 'M') {
        html += '<span><i class="leg-dot" style="background:var(--pos-color)"></i>+ Sagging</span>';
        html += '<span><i class="leg-dot" style="background:var(--neg-color)"></i>- Hogging</span>';
        html += '<span>(' + Units.unitLabel('moment', uSys) + ')</span>';
      } else if (mode === 'V') {
        html += '<span><i class="leg-dot" style="background:var(--pos-color)"></i>+ Shear</span>';
        html += '<span><i class="leg-dot" style="background:var(--neg-color)"></i>- Shear</span>';
        html += '<span>(' + Units.unitLabel('force', uSys) + ')</span>';
      } else if (mode === 'P') {
        html += '<span><i class="leg-dot" style="background:var(--pos-color)"></i>+ Tension</span>';
        html += '<span><i class="leg-dot" style="background:var(--neg-color)"></i>- Compression</span>';
        html += '<span>(' + Units.unitLabel('force', uSys) + ')</span>';
      } else if (mode === 'disp') {
        html += '<span><i class="leg-dot" style="background:#0284c7"></i>Deflected (' + Units.unitLabel('disp', uSys) + ')</span>';
      } else {
        html += '<span>Model Geometry &amp; Loads</span>';
      }
      dom.legend.innerHTML = html;
    }

    function updateToolOptions() {
      const strip = dom.toolOptions;
      let html = '';

      if (state.tool === 'support') {
        html += '<span style="font-weight:700; color:var(--text-main);">Click Node to Assign:</span>';
        ['pin', 'roller-x', 'roller-y', 'fixed', 'spring', 'free'].forEach(function (s) {
          html += '<button class="btn-sm ' + (state.supportPreset === s ? 'active' : '') + '" data-sup-preset="' + s + '">' + s + '</button>';
        });
      } else if (state.tool === 'load') {
        const uSys = state.unitSystem;
        const unitLbl = state.quickLoadType === 'dist' ? Units.unitLabel('distLoad', uSys) : Units.unitLabel('force', uSys);
        html += '<span style="font-weight:700;">Quick Load:</span>';
        html += '<select id="ql-type"><option value="dist"' + (state.quickLoadType === 'dist' ? ' selected' : '') + '>Member UDL</option>' +
          '<option value="point"' + (state.quickLoadType === 'point' ? ' selected' : '') + '>Member Mid-Point</option>' +
          '<option value="nodal"' + (state.quickLoadType === 'nodal' ? ' selected' : '') + '>Nodal Force Y</option></select>';
        html += '<label>Value (' + unitLbl + ') <input id="ql-val" type="number" step="any" style="width:68px;" value="' + state.quickLoadValDisp + '"></label>';
        if (state.quickLoadType !== 'nodal') {
          html += '<select id="ql-dir">' +
            '<option value="GY"' + (state.quickLoadDir === 'GY' ? ' selected' : '') + '>GY</option>' +
            '<option value="GX"' + (state.quickLoadDir === 'GX' ? ' selected' : '') + '>GX</option>' +
            '<option value="GY-Proj"' + (state.quickLoadDir === 'GY-Proj' ? ' selected' : '') + '>GY-Proj</option>' +
            '<option value="Ly"' + (state.quickLoadDir === 'Ly' ? ' selected' : '') + '>Ly</option></select>';
        }
      } else if (state.diagramMode === 'disp') {
        html += '<label style="font-weight:600;">&#x3B4; Scale <input id="strip-disp-scale" type="range" min="0.2" max="4.0" step="0.2" value="' + state.dispScaleMult + '"> <span class="mono">' + state.dispScaleMult.toFixed(1) + 'x</span></label>';
      }

      if (!html) {
        strip.classList.add('hidden');
        strip.innerHTML = '';
        return;
      }

      strip.innerHTML = html;
      strip.classList.remove('hidden');

      strip.querySelectorAll('[data-sup-preset]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.supportPreset = btn.getAttribute('data-sup-preset');
          updateToolOptions();
        });
      });

      const qlType = strip.querySelector('#ql-type');
      const qlVal = strip.querySelector('#ql-val');
      const qlDir = strip.querySelector('#ql-dir');
      if (qlType) qlType.addEventListener('change', function (e) { state.quickLoadType = e.target.value; updateToolOptions(); });
      if (qlVal) qlVal.addEventListener('input', function (e) { state.quickLoadValDisp = Number(e.target.value) || 0; });
      if (qlDir) qlDir.addEventListener('change', function (e) { state.quickLoadDir = e.target.value; });

      const sDisp = strip.querySelector('#strip-disp-scale');
      if (sDisp) sDisp.addEventListener('input', function (e) { actions.setDispScale(Number(e.target.value)); });
    }

    function updateStatusBar(cursorWorld) {
      const uSys = state.unitSystem;
      const lenU = Units.unitLabel('length', uSys);
      const step = root.SUTCanvas.getGridStepSI(vp, uSys);
      dom.stGridStep.textContent = 'Grid: ' + step.disp + ' ' + lenU;

      const pt = state.snapPoint || cursorWorld || { x: 0, y: 0 };
      dom.stCursor.textContent = '(' + Units.format(pt.x, 'length', uSys, 3) + ', ' + Units.format(pt.y, 'length', uSys, 3) + ') ' + lenU;
      if (state.snapPoint && state.snapPoint.label) {
        dom.stSnapInfo.textContent = state.snapPoint.label;
      } else {
        dom.stSnapInfo.textContent = 'Tool: ' + state.tool.toUpperCase();
      }

      let dx = 0, dy = 0;
      if (state.tool === 'member' && state.draftStart && state.snapPoint) {
        dx = state.snapPoint.x - state.draftStart.x;
        dy = state.snapPoint.y - state.draftStart.y;
      } else if (state.selectedMembers.size === 1) {
        const mid = Array.from(state.selectedMembers)[0];
        const m = state.model.members.find(function (mm) { return mm.id === mid; });
        if (m) {
          const n1 = state.model.nodes.find(function (n) { return n.id === m.startNodeId; });
          const n2 = state.model.nodes.find(function (n) { return n.id === m.endNodeId; });
          if (n1 && n2) { dx = n2.x - n1.x; dy = n2.y - n1.y; }
        }
      } else {
        dx = pt.x;
        dy = pt.y;
      }

      const len = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx) * 180 / Math.PI;
      dom.stDx.textContent = Units.format(dx, 'length', uSys, 3);
      dom.stDy.textContent = Units.format(dy, 'length', uSys, 3);
      dom.stLen.textContent = Units.format(len, 'length', uSys, 3) + ' ' + lenU;
      dom.stAng.textContent = ang.toFixed(1) + '°';
    }

    function refreshUI() {
      root.SUTUI.renderInspector(dom.inspectorContent, state, actions);
      root.SUTUI.renderDrawer(dom.drawerContent, dom.drawerMeta, state, actions);
      updateToolOptions();
      updateStatusBar();
    }

    function renderCanvas() {
      root.SUTCanvas.render(canvas, vp, state);
    }

    function refreshAll(reSolve) {
      if (reSolve) runSolver();
      refreshUI();
      renderCanvas();
    }

    function setTool(tool) {
      state.tool = tool;
      state.draftStart = null;
      state.selectBox = null;
      document.querySelectorAll('#tool-rail [data-tool]').forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-tool') === tool);
      });
      canvas.style.cursor = (tool === 'select') ? 'default' : 'crosshair';
      updateToolOptions();
      updateStatusBar();
      renderCanvas();
    }

    function setDiagramMode(mode) {
      state.diagramMode = mode;
      state.diagramHover = null;
      dom.tooltip.classList.add('hidden');
      document.querySelectorAll('#diagram-mode-group [data-diag]').forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-diag') === mode);
      });
      updateLegend();
      updateToolOptions();
      renderCanvas();
    }

    function loadTemplate(name) {
      pushUndo();
      state.model = buildTemplate(name);
      state.selectedNodes.clear();
      state.selectedMembers.clear();
      state.draftStart = null;
      state.diagramHover = null;
      state.drawerMemberId = state.model.members[0] ? state.model.members[0].id : null;
      runSolver();
      root.SUTCanvas.zoomExtents(vp, state.model.nodes);
      refreshUI();
      renderCanvas();
    }

    // Canvas Pointer & Wheel Events
    let isPanning = false;
    let isBoxSelecting = false;
    let panLast = { x: 0, y: 0 };
    let boxStart = { x: 0, y: 0 };
    let spaceHeld = false;

    function getCanvasCoords(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top, rect: rect };
    }

    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    canvas.addEventListener('mousedown', function (e) {
      const pt = getCanvasCoords(e);

      // Middle click or Space+Left click -> Pan
      if (e.button === 1 || (e.button === 0 && spaceHeld)) {
        isPanning = true;
        panLast = { x: pt.x, y: pt.y };
        canvas.style.cursor = 'grabbing';
        return;
      }

      // Right-click cancels active member chain
      if (e.button === 2) {
        if (state.draftStart) {
          state.draftStart = null;
          renderCanvas();
        } else {
          setTool('select');
        }
        return;
      }

      if (e.button !== 0) return;

      if (state.tool === 'select') {
        const hitN = root.SUTCanvas.hitTestNode(pt.x, pt.y, vp, state.model, 13);
        const hitM = !hitN ? root.SUTCanvas.hitTestMember(pt.x, pt.y, vp, state.model, 10) : null;

        if (hitN) {
          if (!e.shiftKey) {
            state.selectedNodes.clear();
            state.selectedMembers.clear();
          }
          if (state.selectedNodes.has(hitN.id) && e.shiftKey) state.selectedNodes.delete(hitN.id);
          else state.selectedNodes.add(hitN.id);
          state.secTab = null;
          refreshUI();
          renderCanvas();
          return;
        }
        if (hitM) {
          if (!e.shiftKey) {
            state.selectedNodes.clear();
            state.selectedMembers.clear();
          }
          if (state.selectedMembers.has(hitM.member.id) && e.shiftKey) state.selectedMembers.delete(hitM.member.id);
          else state.selectedMembers.add(hitM.member.id);
          state.drawerMemberId = hitM.member.id;
          state.secTab = null;
          refreshUI();
          renderCanvas();
          return;
        }

        // Start window/crossing box selection
        isBoxSelecting = true;
        boxStart = { x: pt.x, y: pt.y };
        state.selectBox = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
        if (!e.shiftKey) {
          state.selectedNodes.clear();
          state.selectedMembers.clear();
          refreshUI();
        }
        return;
      }

      if (state.tool === 'node') {
        const snap = root.SUTCanvas.findSnapPoint(pt.x, pt.y, vp, state);
        if (snap.type === 'node') {
          actions.selectNode(snap.nodeId);
          return;
        }
        pushUndo();
        const nd = resolveSnapNode(snap);
        if (nd) actions.selectNode(nd.id);
        refreshAll(true);
        return;
      }

      if (state.tool === 'member') {
        const snap = root.SUTCanvas.findSnapPoint(pt.x, pt.y, vp, state);
        if (!state.draftStart) {
          state.draftStart = { x: snap.x, y: snap.y, snap: snap };
          renderCanvas();
          return;
        }
        if (Math.hypot(snap.x - state.draftStart.x, snap.y - state.draftStart.y) < 1e-6) return;

        pushUndo();
        const nStart = state.draftStart.nodeId
          ? state.model.nodes.find(function (n) { return n.id === state.draftStart.nodeId; })
          : resolveSnapNode(state.draftStart.snap);
        const nEnd = resolveSnapNode(snap);

        if (nStart && nEnd && nStart.id !== nEnd.id) {
          const dup = state.model.members.some(function (m) {
            return (m.startNodeId === nStart.id && m.endNodeId === nEnd.id) ||
                   (m.startNodeId === nEnd.id && m.endNodeId === nStart.id);
          });
          if (!dup) {
            const newM = {
              id: nextId(state.model.members),
              startNodeId: nStart.id,
              endNodeId: nEnd.id,
              section: Sections.cloneSection(state.lastSection),
              releaseStart: false,
              releaseEnd: false
            };
            state.model.members.push(newM);
            state.selectedNodes.clear();
            state.selectedMembers.clear();
            state.selectedMembers.add(newM.id);
            state.drawerMemberId = newM.id;
          }
          // Chain seamlessly from nEnd
          state.draftStart = {
            x: nEnd.x, y: nEnd.y, nodeId: nEnd.id,
            snap: { type: 'node', nodeId: nEnd.id, x: nEnd.x, y: nEnd.y }
          };
        }
        refreshAll(true);
        return;
      }

      if (state.tool === 'support') {
        const hitN = root.SUTCanvas.hitTestNode(pt.x, pt.y, vp, state.model, 16);
        if (hitN) {
          const sup = state.supportPreset === 'spring'
            ? { type: 'spring', rx: false, ry: false, rz: false, kx: 0, ky: 1e6, kz: 0 }
            : state.supportPreset;
          actions.setNodeSupport(hitN.id, sup);
          actions.selectNode(hitN.id);
        }
        return;
      }

      if (state.tool === 'hinge') {
        const hitM = root.SUTCanvas.hitTestMember(pt.x, pt.y, vp, state.model, 14);
        if (hitM) {
          const m = hitM.member;
          if (hitM.t < 0.5) actions.setMemberReleases(m.id, !m.releaseStart, m.releaseEnd);
          else actions.setMemberReleases(m.id, m.releaseStart, !m.releaseEnd);
          actions.selectMember(m.id);
        }
        return;
      }

      if (state.tool === 'load') {
        const uSys = state.unitSystem;
        const lc = (state.loadView === 'DL' || state.loadView === 'LL' || state.loadView === 'WL') ? state.loadView : 'DL';
        if (state.quickLoadType === 'nodal') {
          const hitN = root.SUTCanvas.hitTestNode(pt.x, pt.y, vp, state.model, 16);
          if (hitN) {
            const fy = Units.fromDisplay(state.quickLoadValDisp, 'force', uSys);
            actions.addNodalLoad(hitN.id, { loadCase: lc, fx: 0, fy: fy, mz: 0 });
            actions.selectNode(hitN.id);
          }
        } else {
          const hitM = root.SUTCanvas.hitTestMember(pt.x, pt.y, vp, state.model, 14);
          if (hitM) {
            const m = hitM.member;
            const n1 = state.model.nodes.find(function (n) { return n.id === m.startNodeId; });
            const n2 = state.model.nodes.find(function (n) { return n.id === m.endNodeId; });
            const L = Math.hypot(n2.x - n1.x, n2.y - n1.y);
            if (state.quickLoadType === 'point') {
              const P = Units.fromDisplay(state.quickLoadValDisp, 'force', uSys);
              actions.addMemberLoad(m.id, { loadCase: lc, type: 'point', direction: state.quickLoadDir, P: P, a: 0.5 * L });
            } else {
              const w = Units.fromDisplay(state.quickLoadValDisp, 'distLoad', uSys);
              actions.addMemberLoad(m.id, { loadCase: lc, type: 'dist', direction: state.quickLoadDir, w1: w, w2: w, a: 0, b: L });
            }
            actions.selectMember(m.id);
          }
        }
      }
    });

    canvas.addEventListener('mousemove', function (e) {
      const pt = getCanvasCoords(e);

      if (isPanning) {
        vp.originX += pt.x - panLast.x;
        vp.originY += pt.y - panLast.y;
        panLast = { x: pt.x, y: pt.y };
        renderCanvas();
        return;
      }

      if (isBoxSelecting && state.selectBox) {
        state.selectBox.x2 = pt.x;
        state.selectBox.y2 = pt.y;
        renderCanvas();
        return;
      }

      const hitN = root.SUTCanvas.hitTestNode(pt.x, pt.y, vp, state.model, 13);
      const hitM = !hitN ? root.SUTCanvas.hitTestMember(pt.x, pt.y, vp, state.model, 10) : null;
      state.hoverNodeId = hitN ? hitN.id : null;
      state.hoverMemberId = hitM ? hitM.member.id : null;

      state.snapPoint = root.SUTCanvas.findSnapPoint(pt.x, pt.y, vp, state);

      // Interactive Diagram Crosshair Tooltip
      if (state.tool === 'select' && state.diagramMode !== 'model') {
        state.diagramHover = root.SUTCanvas.findDiagramHover(pt.x, pt.y, vp, state);
        root.SUTUI.renderTooltip(dom.tooltip, state.diagramHover, state, pt.rect);
      } else {
        state.diagramHover = null;
        dom.tooltip.classList.add('hidden');
      }

      updateStatusBar(root.SUTCanvas.screenToWorld(vp, pt.x, pt.y));
      renderCanvas();
    });

    window.addEventListener('mouseup', function (e) {
      if (isPanning) {
        isPanning = false;
        canvas.style.cursor = (state.tool === 'select') ? 'default' : 'crosshair';
      }
      if (isBoxSelecting && state.selectBox) {
        isBoxSelecting = false;
        const b = state.selectBox;
        if (Math.hypot(b.x2 - b.x1, b.y2 - b.y1) > 4) {
          const picked = root.SUTCanvas.boxSelect({ x: b.x1, y: b.y1 }, { x: b.x2, y: b.y2 }, vp, state.model);
          picked.nodeIds.forEach(function (id) { state.selectedNodes.add(id); });
          picked.memberIds.forEach(function (id) { state.selectedMembers.add(id); });
          refreshUI();
        }
        state.selectBox = null;
        renderCanvas();
      }
    });

    canvas.addEventListener('mouseleave', function () {
      state.diagramHover = null;
      dom.tooltip.classList.add('hidden');
      renderCanvas();
    });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      const pt = getCanvasCoords(e);
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      root.SUTCanvas.zoomAt(vp, pt.x, pt.y, factor);
      updateStatusBar();
      renderCanvas();
    }, { passive: false });

    // Toolbar & Panel Wiring
    dom.templateSelect.addEventListener('change', function (e) { loadTemplate(e.target.value); });
    dom.loadcaseSelect.addEventListener('change', function (e) {
      state.loadView = e.target.value;
      refreshAll(true);
    });
    dom.unitSelect.addEventListener('change', function (e) {
      state.unitSystem = e.target.value;
      refreshUI();
      updateLegend();
      renderCanvas();
    });

    dom.btnMomentConv.addEventListener('click', function () {
      actions.setMomentConvention(state.momentConvention === 'tension' ? 'posup' : 'tension');
    });

    document.querySelectorAll('#diagram-mode-group [data-diag]').forEach(function (btn) {
      btn.addEventListener('click', function () { setDiagramMode(btn.getAttribute('data-diag')); });
    });

    document.querySelectorAll('#tool-rail [data-tool]').forEach(function (btn) {
      btn.addEventListener('click', function () { setTool(btn.getAttribute('data-tool')); });
    });

    dom.togLoads.addEventListener('click', function () {
      state.showLoads = !state.showLoads;
      dom.togLoads.classList.toggle('active', state.showLoads);
      renderCanvas();
    });
    dom.togReactions.addEventListener('click', function () {
      state.showReactions = !state.showReactions;
      dom.togReactions.classList.toggle('active', state.showReactions);
      renderCanvas();
    });
    dom.togDofs.addEventListener('click', function () { actions.setShowDofs(!state.showDofs); });
    dom.togLabels.addEventListener('click', function () {
      state.showLabels = !state.showLabels;
      dom.togLabels.classList.toggle('active', state.showLabels);
      renderCanvas();
    });

    dom.btnSnapToggle.addEventListener('click', function () {
      state.snapGrid = !state.snapGrid;
      dom.btnSnapToggle.classList.toggle('active', state.snapGrid);
      dom.btnSnapToggle.textContent = 'Snap: ' + (state.snapGrid ? 'ON' : 'OFF');
    });

    dom.btnZoomFit.addEventListener('click', function () {
      root.SUTCanvas.zoomExtents(vp, state.model.nodes);
      renderCanvas();
      updateStatusBar();
    });

    dom.btnDeleteSel.addEventListener('click', function () { actions.deleteSelected(); });

    dom.btnUndo.addEventListener('click', function () {
      if (state.undoStack.length === 0) return;
      state.redoStack.push(cloneModel(state.model));
      state.model = state.undoStack.pop();
      state.selectedNodes.clear();
      state.selectedMembers.clear();
      updateUndoButtons();
      refreshAll(true);
    });

    dom.btnRedo.addEventListener('click', function () {
      if (state.redoStack.length === 0) return;
      state.undoStack.push(cloneModel(state.model));
      state.model = state.redoStack.pop();
      state.selectedNodes.clear();
      state.selectedMembers.clear();
      updateUndoButtons();
      refreshAll(true);
    });

    dom.btnTheme.addEventListener('click', function () {
      state.theme = state.theme === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', state.theme);
      dom.btnTheme.textContent = state.theme === 'light' ? 'Dark' : 'Light';
      renderCanvas();
    });

    // JSON Save/Load & CSV Export
    dom.btnSaveJson.addEventListener('click', function () { root.SUTUI.exportJSON(state.model); });
    dom.btnLoadJson.addEventListener('click', function () { dom.fileLoadInput.click(); });
    dom.fileLoadInput.addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function (ev) {
        try {
          const parsed = JSON.parse(ev.target.result);
          const m = parsed.model || parsed;
          if (!Array.isArray(m.nodes) || !Array.isArray(m.members)) throw new Error('Invalid model JSON');
          pushUndo();
          state.model = m;
          state.selectedNodes.clear();
          state.selectedMembers.clear();
          runSolver();
          root.SUTCanvas.zoomExtents(vp, state.model.nodes);
          refreshUI();
          renderCanvas();
        } catch (err) {
          alert('Failed to load JSON file: ' + err.message);
        }
      };
      reader.readAsText(file);
      dom.fileLoadInput.value = '';
    });
    dom.btnExportCsv.addEventListener('click', function () { actions.exportCSV(); });

    // Inspector Collapse
    dom.btnToggleInspector.addEventListener('click', function () {
      dom.inspectorPanel.classList.toggle('collapsed');
      dom.btnToggleInspector.innerHTML = dom.inspectorPanel.classList.contains('collapsed') ? '&#x276E;' : '&#x276F;';
    });

    // Bottom Drawer Collapse, Tabs & Resizer
    dom.drawerToggleBtn.addEventListener('click', function () {
      state.drawerOpen = !state.drawerOpen;
      dom.drawer.classList.toggle('collapsed', !state.drawerOpen);
      if (state.drawerOpen) refreshUI();
    });

    document.querySelectorAll('.drawer-tab').forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        state.drawerTab = tabBtn.getAttribute('data-tab');
        document.querySelectorAll('.drawer-tab').forEach(function (b) { b.classList.toggle('active', b === tabBtn); });
        if (!state.drawerOpen) {
          state.drawerOpen = true;
          dom.drawer.classList.remove('collapsed');
        }
        refreshUI();
      });
    });

    let resizingDrawer = false;
    dom.drawerResizer.addEventListener('mousedown', function (e) {
      resizingDrawer = true;
      e.preventDefault();
    });
    window.addEventListener('mousemove', function (e) {
      if (!resizingDrawer) return;
      const totalH = window.innerHeight;
      const statusH = 28;
      const newH = Math.max(120, Math.min(totalH * 0.65, totalH - statusH - e.clientY));
      dom.drawer.style.height = newH + 'px';
    });
    window.addEventListener('mouseup', function () { resizingDrawer = false; });

    // Keyboard Shortcuts
    window.addEventListener('keydown', function (e) {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        spaceHeld = true;
        canvas.style.cursor = 'grab';
        e.preventDefault();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dom.btnUndo.click();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dom.btnRedo.click();
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'v': setTool('select'); break;
        case 'n': setTool('node'); break;
        case 'm': setTool('member'); break;
        case 's': setTool('support'); break;
        case 'h': setTool('hinge'); break;
        case 'l': setTool('load'); break;
        case 'f': dom.btnZoomFit.click(); break;
        case '1': setDiagramMode('model'); break;
        case '2': setDiagramMode('disp'); break;
        case '3': setDiagramMode('M'); break;
        case '4': setDiagramMode('V'); break;
        case '5': setDiagramMode('P'); break;
        case 'escape':
          if (state.draftStart) { state.draftStart = null; renderCanvas(); }
          else setTool('select');
          break;
        case 'delete':
        case 'backspace':
          actions.deleteSelected();
          break;
      }
    });

    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space') {
        spaceHeld = false;
        canvas.style.cursor = (state.tool === 'select') ? 'default' : 'crosshair';
      }
    });

    // ResizeObserver for crisp canvas sizing
    const ro = new ResizeObserver(function () {
      const rect = canvasWrap.getBoundingClientRect();
      const firstInit = (vp.width === 800 && vp.height === 600 && rect.width > 0);
      vp.width = Math.max(100, rect.width);
      vp.height = Math.max(100, rect.height);
      if (firstInit) {
        root.SUTCanvas.zoomExtents(vp, state.model.nodes);
      }
      renderCanvas();
    });
    ro.observe(canvasWrap);

    // Initial solve & render
    const rect0 = canvasWrap.getBoundingClientRect();
    if (rect0.width > 0 && rect0.height > 0) {
      vp.width = rect0.width;
      vp.height = rect0.height;
    }
    state.drawerMemberId = state.model.members[0] ? state.model.members[0].id : null;
    runSolver();
    root.SUTCanvas.zoomExtents(vp, state.model.nodes);
    refreshUI();
    renderCanvas();
  }

  return {
    init: init,
    buildTemplate: buildTemplate,
    splitMemberInModel: splitMemberInModel
  };
}));

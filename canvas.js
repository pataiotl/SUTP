(function (root) {
  'use strict';

  const FONT_MONO = 'Consolas, "Cascadia Mono", "Courier New", monospace';
  const FONT_SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

  function getThemeColors() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return isDark ? {
      bg: '#0b1120',
      gridMinor: 'rgba(148, 163, 184, 0.08)',
      gridMajor: 'rgba(148, 163, 184, 0.18)',
      axisX: 'rgba(239, 68, 68, 0.45)',
      axisY: 'rgba(34, 197, 94, 0.45)',
      text: '#e2e8f0',
      textMuted: '#94a3b8',
      member: '#cbd5e1',
      memberSelected: '#60a5fa',
      memberHover: '#93c5fd',
      ghostMember: 'rgba(148, 163, 184, 0.35)',
      nodeFill: '#1e293b',
      nodeStroke: '#e2e8f0',
      nodeSelected: '#3b82f6',
      support: '#94a3b8',
      pos: '#2dd4bf',
      posFill: 'rgba(45, 212, 191, 0.22)',
      neg: '#fb7185',
      negFill: 'rgba(251, 113, 133, 0.22)',
      disp: '#38bdf8',
      load: '#fb923c',
      loadFill: 'rgba(251, 146, 60, 0.16)',
      react: '#34d399',
      hingeFill: '#0b1120',
      dofFreeBg: 'rgba(59, 130, 246, 0.22)',
      dofRestBg: 'rgba(244, 63, 94, 0.22)',
      dofAutoBg: 'rgba(245, 158, 11, 0.22)'
    } : {
      bg: '#f8fafc',
      gridMinor: 'rgba(15, 23, 42, 0.045)',
      gridMajor: 'rgba(15, 23, 42, 0.10)',
      axisX: 'rgba(220, 38, 38, 0.35)',
      axisY: 'rgba(22, 163, 74, 0.35)',
      text: '#0f172a',
      textMuted: '#475569',
      member: '#334155',
      memberSelected: '#2563eb',
      memberHover: '#3b82f6',
      ghostMember: 'rgba(100, 116, 139, 0.38)',
      nodeFill: '#ffffff',
      nodeStroke: '#0f172a',
      nodeSelected: '#2563eb',
      support: '#475569',
      pos: '#0d9488',
      posFill: 'rgba(13, 148, 136, 0.18)',
      neg: '#e11d48',
      negFill: 'rgba(225, 29, 72, 0.18)',
      disp: '#0284c7',
      load: '#ea580c',
      loadFill: 'rgba(234, 88, 12, 0.13)',
      react: '#059669',
      hingeFill: '#ffffff',
      dofFreeBg: 'rgba(37, 99, 235, 0.14)',
      dofRestBg: 'rgba(225, 29, 72, 0.14)',
      dofAutoBg: 'rgba(217, 119, 6, 0.16)'
    };
  }

  function niceStep(rawStep) {
    if (rawStep <= 0 || !Number.isFinite(rawStep)) return 1;
    const exp = Math.floor(Math.log10(rawStep));
    const base = Math.pow(10, exp);
    const frac = rawStep / base;
    if (frac <= 1.2) return 1 * base;
    if (frac <= 2.5) return 2 * base;
    if (frac <= 5.5) return 5 * base;
    return 10 * base;
  }

  function createViewport() {
    return {
      originX: 200,
      originY: 420,
      scale: 70, // pixels per meter
      width: 800,
      height: 600
    };
  }

  function worldToScreen(vp, wx, wy) {
    return {
      x: vp.originX + wx * vp.scale,
      y: vp.originY - wy * vp.scale
    };
  }

  function screenToWorld(vp, sx, sy) {
    return {
      x: (sx - vp.originX) / vp.scale,
      y: (vp.originY - sy) / vp.scale
    };
  }

  function zoomAt(vp, sx, sy, factor) {
    const before = screenToWorld(vp, sx, sy);
    const nextScale = Math.max(4, Math.min(4000, vp.scale * factor));
    vp.scale = nextScale;
    vp.originX = sx - before.x * vp.scale;
    vp.originY = sy + before.y * vp.scale;
  }

  function zoomExtents(vp, nodes, padPx) {
    const pad = padPx || 95;
    if (!nodes || nodes.length === 0) {
      vp.scale = 70;
      vp.originX = vp.width * 0.35;
      vp.originY = vp.height * 0.7;
      return;
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].x < minX) minX = nodes[i].x;
      if (nodes[i].x > maxX) maxX = nodes[i].x;
      if (nodes[i].y < minY) minY = nodes[i].y;
      if (nodes[i].y > maxY) maxY = nodes[i].y;
    }
    const spanX = Math.max(maxX - minX, 2);
    const spanY = Math.max(maxY - minY, 2);
    const availW = Math.max(120, vp.width - 2 * pad);
    const availH = Math.max(120, vp.height - 2 * pad);
    vp.scale = Math.max(8, Math.min(400, Math.min(availW / spanX, availH / spanY)));
    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    vp.originX = vp.width * 0.5 - cx * vp.scale;
    vp.originY = vp.height * 0.5 + cy * vp.scale;
  }

  function getGridStepSI(vp, unitSystem) {
    const targetPx = 75;
    const rawMeters = targetPx / vp.scale;
    const rawDisp = SUTUnits.toDisplay(rawMeters, 'length', unitSystem);
    const niceDisp = niceStep(rawDisp);
    return {
      disp: niceDisp,
      si: SUTUnits.fromDisplay(niceDisp, 'length', unitSystem)
    };
  }

  function distPointToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-12) {
      return { dist: Math.hypot(px - x1, py - y1), t: 0, x: x1, y: y1 };
    }
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    return { dist: Math.hypot(px - cx, py - cy), t: t, x: cx, y: cy };
  }

  // Exact parametric segment-AABB intersection check for crossing selection
  function segmentIntersectsRect(x1, y1, x2, y2, rxMin, ryMin, rxMax, ryMax) {
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const p = [-dx, dx, -dy, dy];
    const q = [x1 - rxMin, rxMax - x1, y1 - ryMin, ryMax - y1];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-12) {
        if (q[i] < 0) return false;
      } else {
        const r = q[i] / p[i];
        if (p[i] < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  }

  function boxSelect(p1Screen, p2Screen, vp, model) {
    const rxMin = Math.min(p1Screen.x, p2Screen.x);
    const rxMax = Math.max(p1Screen.x, p2Screen.x);
    const ryMin = Math.min(p1Screen.y, p2Screen.y);
    const ryMax = Math.max(p1Screen.y, p2Screen.y);
    const isWindow = p2Screen.x >= p1Screen.x; // L->R = Window, R->L = Crossing

    const nodeMap = new Map();
    const nodesHit = [];
    model.nodes.forEach(function (n) {
      nodeMap.set(n.id, n);
      const sp = worldToScreen(vp, n.x, n.y);
      if (sp.x >= rxMin && sp.x <= rxMax && sp.y >= ryMin && sp.y <= ryMax) {
        nodesHit.push(n.id);
      }
    });

    const membersHit = [];
    model.members.forEach(function (m) {
      const n1 = nodeMap.get(m.startNodeId);
      const n2 = nodeMap.get(m.endNodeId);
      if (!n1 || !n2) return;
      const p1 = worldToScreen(vp, n1.x, n1.y);
      const p2 = worldToScreen(vp, n2.x, n2.y);
      if (isWindow) {
        const in1 = p1.x >= rxMin && p1.x <= rxMax && p1.y >= ryMin && p1.y <= ryMax;
        const in2 = p2.x >= rxMin && p2.x <= rxMax && p2.y >= ryMin && p2.y <= ryMax;
        if (in1 && in2) membersHit.push(m.id);
      } else {
        if (segmentIntersectsRect(p1.x, p1.y, p2.x, p2.y, rxMin, ryMin, rxMax, ryMax)) {
          membersHit.push(m.id);
        }
      }
    });

    return { isWindow: isWindow, nodeIds: nodesHit, memberIds: membersHit };
  }

  function hitTestNode(sx, sy, vp, model, maxPx) {
    const tol = maxPx || 13;
    let best = null;
    let bestD = tol;
    for (let i = 0; i < model.nodes.length; i++) {
      const n = model.nodes[i];
      const sp = worldToScreen(vp, n.x, n.y);
      const d = Math.hypot(sx - sp.x, sy - sp.y);
      if (d <= bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  function hitTestMember(sx, sy, vp, model, maxPx) {
    const tol = maxPx || 10;
    const nodeMap = new Map();
    model.nodes.forEach(function (n) { nodeMap.set(n.id, n); });
    let best = null;
    let bestD = tol;
    for (let i = 0; i < model.members.length; i++) {
      const m = model.members[i];
      const n1 = nodeMap.get(m.startNodeId);
      const n2 = nodeMap.get(m.endNodeId);
      if (!n1 || !n2) continue;
      const p1 = worldToScreen(vp, n1.x, n1.y);
      const p2 = worldToScreen(vp, n2.x, n2.y);
      const res = distPointToSegment(sx, sy, p1.x, p1.y, p2.x, p2.y);
      if (res.dist <= bestD) {
        bestD = res.dist;
        best = {
          member: m,
          t: res.t,
          distPx: res.dist,
          wx: n1.x + res.t * (n2.x - n1.x),
          wy: n1.y + res.t * (n2.y - n1.y)
        };
      }
    }
    return best;
  }

  function findSnapPoint(sx, sy, vp, state) {
    const model = state.model;
    const nodeHit = hitTestNode(sx, sy, vp, model, 14);
    if (nodeHit) {
      return {
        type: 'node',
        nodeId: nodeHit.id,
        x: nodeHit.x,
        y: nodeHit.y,
        label: 'Snap: Node N' + nodeHit.id
      };
    }

    // Check member midpoint & interior T-junction split
    const nodeMap = new Map();
    model.nodes.forEach(function (n) { nodeMap.set(n.id, n); });

    let bestMid = null;
    let bestMidDist = 13;
    let bestInt = null;
    let bestIntDist = 10;

    for (let i = 0; i < model.members.length; i++) {
      const m = model.members[i];
      const n1 = nodeMap.get(m.startNodeId);
      const n2 = nodeMap.get(m.endNodeId);
      if (!n1 || !n2) continue;
      const p1 = worldToScreen(vp, n1.x, n1.y);
      const p2 = worldToScreen(vp, n2.x, n2.y);
      const midS = { x: 0.5 * (p1.x + p2.x), y: 0.5 * (p1.y + p2.y) };
      const dMid = Math.hypot(sx - midS.x, sy - midS.y);
      if (dMid <= bestMidDist) {
        bestMidDist = dMid;
        bestMid = {
          type: 'midpoint',
          memberId: m.id,
          t: 0.5,
          x: 0.5 * (n1.x + n2.x),
          y: 0.5 * (n1.y + n2.y),
          label: 'Snap: Midpoint M' + m.id + ' (Auto-Split)'
        };
      }

      const seg = distPointToSegment(sx, sy, p1.x, p1.y, p2.x, p2.y);
      if (seg.dist <= bestIntDist && seg.t > 0.01 && seg.t < 0.99) {
        bestIntDist = seg.dist;
        bestInt = {
          type: 'split',
          memberId: m.id,
          t: seg.t,
          x: n1.x + seg.t * (n2.x - n1.x),
          y: n1.y + seg.t * (n2.y - n1.y),
          label: 'T-Junction Split M' + m.id
        };
      }
    }

    if (bestMid) return bestMid;
    if (bestInt) return bestInt;

    const w = screenToWorld(vp, sx, sy);
    if (state.snapGrid) {
      const step = getGridStepSI(vp, state.unitSystem).si * 0.5; // half-major minor grid snap
      const gx = Math.round(w.x / step) * step;
      const gy = Math.round(w.y / step) * step;
      return {
        type: 'grid',
        x: Math.abs(gx) < 1e-12 ? 0 : gx,
        y: Math.abs(gy) < 1e-12 ? 0 : gy,
        label: 'Snap: Grid'
      };
    }

    return { type: 'free', x: w.x, y: w.y, label: 'Free' };
  }

  function computeDiagramScales(vp, state) {
    const res = state.result;
    if (!res || !res.ok) return { valPerPx: 1, dispFactor: 1 };
    const ex = res.globalExtrema;
    const minDim = Math.min(vp.width, vp.height);
    const targetPx = Math.max(36, Math.min(72, minDim * 0.12));

    let maxVal = 1e-9;
    if (state.diagramMode === 'M') maxVal = Math.max(ex.maxAbsM, 1e-9);
    else if (state.diagramMode === 'V') maxVal = Math.max(ex.maxAbsV, 1e-9);
    else if (state.diagramMode === 'P') maxVal = Math.max(ex.maxAbsP, 1e-9);

    const pxPerUnit = targetPx / maxVal;
    const dispTargetPx = Math.max(28, Math.min(58, minDim * 0.09)) * (state.dispScaleMult || 1);
    const dispPxPerMeter = ex.maxDisp > 1e-12 ? (dispTargetPx / ex.maxDisp) : vp.scale;

    return {
      pxPerUnit: pxPerUnit,
      dispWorldScale: dispPxPerMeter / vp.scale
    };
  }

  /**
   * Find closest member station for interactive diagram crosshair tooltip.
   */
  function findDiagramHover(sx, sy, vp, state) {
    const res = state.result;
    if (!res || !res.ok || state.diagramMode === 'model') return null;

    const hit = hitTestMember(sx, sy, vp, state.model, 28);
    if (!hit) return null;

    const mr = res.memberResults[hit.member.id];
    if (!mr || !mr.stations || mr.stations.length === 0) return null;

    const L = mr.geom.L;
    const x = Math.max(0, Math.min(L, hit.t * L));
    const st = SUTSolver.sampleMemberStation(mr.stations, x, true);
    if (!st) return null;

    const nodeMap = new Map();
    state.model.nodes.forEach(function (n) { nodeMap.set(n.id, n); });
    const n1 = nodeMap.get(hit.member.startNodeId);
    const n2 = nodeMap.get(hit.member.endNodeId);
    const p1 = worldToScreen(vp, n1.x, n1.y);
    const p2 = worldToScreen(vp, n2.x, n2.y);

    const baseScrX = p1.x + hit.t * (p2.x - p1.x);
    const baseScrY = p1.y + hit.t * (p2.y - p1.y);
    const scales = computeDiagramScales(vp, state);

    let curveScrX = baseScrX;
    let curveScrY = baseScrY;
    const nxScr = -mr.geom.s;
    const nyScr = -mr.geom.c;

    if (state.diagramMode === 'disp') {
      const wx = n1.x + hit.t * (n2.x - n1.x) + st.dxGlobal * scales.dispWorldScale;
      const wy = n1.y + hit.t * (n2.y - n1.y) + st.dyGlobal * scales.dispWorldScale;
      const sp = worldToScreen(vp, wx, wy);
      curveScrX = sp.x;
      curveScrY = sp.y;
    } else {
      let val = 0;
      if (state.diagramMode === 'M') {
        const sign = state.momentConvention === 'tension' ? -1 : 1;
        val = sign * st.M;
      } else if (state.diagramMode === 'V') {
        val = st.V;
      } else if (state.diagramMode === 'P') {
        val = st.P;
      }
      const off = val * scales.pxPerUnit;
      curveScrX = baseScrX + nxScr * off;
      curveScrY = baseScrY + nyScr * off;
    }

    return {
      member: hit.member,
      mr: mr,
      x: x,
      t: hit.t,
      station: st,
      baseScr: { x: baseScrX, y: baseScrY },
      curveScr: { x: curveScrX, y: curveScrY }
    };
  }

  function drawArrow(ctx, x1, y1, x2, y2, headLen) {
    const hl = headLen || 8;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const ang = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - hl * Math.cos(ang - 0.42), y2 - hl * Math.sin(ang - 0.42));
    ctx.lineTo(x2 - hl * Math.cos(ang + 0.42), y2 - hl * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
  }

  function drawMomentArc(ctx, cx, cy, r, val, color, labelText) {
    const ccw = val >= 0; // global +Z is CCW (screen Y inverted -> sweep flips)
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.8;
    const startA = ccw ? 0.35 : -0.35;
    const endA = ccw ? -Math.PI * 1.15 : Math.PI * 1.15;
    ctx.beginPath();
    ctx.arc(cx, cy, r, startA, endA, ccw);
    ctx.stroke();

    const tipX = cx + r * Math.cos(endA);
    const tipY = cy + r * Math.sin(endA);
    const tangent = endA + (ccw ? -Math.PI / 2 : Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - 7 * Math.cos(tangent - 0.45), tipY - 7 * Math.sin(tangent - 0.45));
    ctx.lineTo(tipX - 7 * Math.cos(tangent + 0.45), tipY - 7 * Math.sin(tangent + 0.45));
    ctx.closePath();
    ctx.fill();

    if (labelText) {
      ctx.font = '600 10.5px ' + FONT_MONO;
      ctx.fillText(labelText, cx + r + 5, cy - r + 2);
    }
    ctx.restore();
  }

  function drawSupport(ctx, vp, node, col) {
    const p = worldToScreen(vp, node.x, node.y);
    const sup = node.support;
    const type = typeof sup === 'string' ? sup : (sup && sup.type) || 'free';
    if (type === 'free') return;

    ctx.save();
    ctx.strokeStyle = col.support;
    ctx.fillStyle = col.support;
    ctx.lineWidth = 1.6;

    if (type === 'fixed') {
      ctx.beginPath();
      ctx.moveTo(p.x - 14, p.y + 4);
      ctx.lineTo(p.x + 14, p.y + 4);
      ctx.stroke();
      for (let dx = -12; dx <= 12; dx += 5) {
        ctx.beginPath();
        ctx.moveTo(p.x + dx, p.y + 4);
        ctx.lineTo(p.x + dx - 5, p.y + 11);
        ctx.stroke();
      }
    } else if (type === 'pin') {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + 3);
      ctx.lineTo(p.x - 9, p.y + 17);
      ctx.lineTo(p.x + 9, p.y + 17);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x - 13, p.y + 17);
      ctx.lineTo(p.x + 13, p.y + 17);
      ctx.stroke();
      for (let dx = -10; dx <= 10; dx += 5) {
        ctx.beginPath();
        ctx.moveTo(p.x + dx, p.y + 17);
        ctx.lineTo(p.x + dx - 4, p.y + 22);
        ctx.stroke();
      }
    } else if (type === 'roller-x') {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + 3);
      ctx.lineTo(p.x - 8, p.y + 14);
      ctx.lineTo(p.x + 8, p.y + 14);
      ctx.closePath();
      ctx.stroke();
      [-5, 5].forEach(function (ox) {
        ctx.beginPath();
        ctx.arc(p.x + ox, p.y + 17.5, 2.8, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.moveTo(p.x - 12, p.y + 21);
      ctx.lineTo(p.x + 12, p.y + 21);
      ctx.stroke();
    } else if (type === 'roller-y') {
      ctx.beginPath();
      ctx.moveTo(p.x - 3, p.y);
      ctx.lineTo(p.x - 14, p.y - 8);
      ctx.lineTo(p.x - 14, p.y + 8);
      ctx.closePath();
      ctx.stroke();
      [-5, 5].forEach(function (oy) {
        ctx.beginPath();
        ctx.arc(p.x - 17.5, p.y + oy, 2.8, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.moveTo(p.x - 21, p.y - 12);
      ctx.lineTo(p.x - 21, p.y + 12);
      ctx.stroke();
    } else if (type === 'spring') {
      const kx = (sup && sup.kx) || 0;
      const ky = (sup && sup.ky) || 0;
      const kz = (sup && sup.kz) || 0;
      ctx.strokeStyle = col.accent || '#2563eb';
      if (ky > 0 || (kx === 0 && kz === 0)) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y + 3);
        ctx.lineTo(p.x, p.y + 7);
        for (let k = 0; k < 4; k++) {
          ctx.lineTo(p.x + (k % 2 === 0 ? -5 : 5), p.y + 9 + k * 3);
        }
        ctx.lineTo(p.x, p.y + 21);
        ctx.lineTo(p.x, p.y + 24);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(p.x - 9, p.y + 24);
        ctx.lineTo(p.x + 9, p.y + 24);
        ctx.stroke();
      }
      if (kx > 0) {
        ctx.beginPath();
        ctx.moveTo(p.x - 3, p.y);
        ctx.lineTo(p.x - 7, p.y);
        for (let k = 0; k < 4; k++) {
          ctx.lineTo(p.x - 9 - k * 3, p.y + (k % 2 === 0 ? -5 : 5));
        }
        ctx.lineTo(p.x - 21, p.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(p.x - 21, p.y - 9);
        ctx.lineTo(p.x - 21, p.y + 9);
        ctx.stroke();
      }
      if (kz > 0) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 11, 0.2, Math.PI * 1.7);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawGrid(ctx, vp, state, col) {
    const step = getGridStepSI(vp, state.unitSystem);
    const majorSI = step.si;
    const minorSI = majorSI * 0.5;

    const tl = screenToWorld(vp, 0, 0);
    const br = screenToWorld(vp, vp.width, vp.height);
    const minX = Math.floor(tl.x / minorSI) * minorSI;
    const maxX = Math.ceil(br.x / minorSI) * minorSI;
    const minY = Math.floor(br.y / minorSI) * minorSI;
    const maxY = Math.ceil(tl.y / minorSI) * minorSI;

    ctx.save();
    // Minor grid
    ctx.strokeStyle = col.gridMinor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = minX; x <= maxX; x += minorSI) {
      const sx = Math.round(vp.originX + x * vp.scale) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, vp.height);
    }
    for (let y = minY; y <= maxY; y += minorSI) {
      const sy = Math.round(vp.originY - y * vp.scale) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(vp.width, sy);
    }
    ctx.stroke();

    // Major grid
    ctx.strokeStyle = col.gridMajor;
    ctx.beginPath();
    const minXMaj = Math.floor(tl.x / majorSI) * majorSI;
    const minYMaj = Math.floor(br.y / majorSI) * majorSI;
    for (let x = minXMaj; x <= maxX; x += majorSI) {
      const sx = Math.round(vp.originX + x * vp.scale) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, vp.height);
    }
    for (let y = minYMaj; y <= maxY; y += majorSI) {
      const sy = Math.round(vp.originY - y * vp.scale) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(vp.width, sy);
    }
    ctx.stroke();

    // Global X / Y axes
    const orig = worldToScreen(vp, 0, 0);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = col.axisX;
    ctx.beginPath();
    ctx.moveTo(0, orig.y);
    ctx.lineTo(vp.width, orig.y);
    ctx.stroke();

    ctx.strokeStyle = col.axisY;
    ctx.beginPath();
    ctx.moveTo(orig.x, 0);
    ctx.lineTo(orig.x, vp.height);
    ctx.stroke();

    // Axis ticks
    ctx.fillStyle = col.textMuted;
    ctx.font = '10px ' + FONT_MONO;
    for (let x = minXMaj; x <= maxX; x += majorSI) {
      if (Math.abs(x) < majorSI * 0.1) continue;
      const sp = worldToScreen(vp, x, 0);
      const lbl = SUTUnits.format(x, 'length', state.unitSystem, step.disp < 1 ? 2 : 1);
      ctx.fillText(lbl, sp.x + 3, Math.min(vp.height - 14, Math.max(14, orig.y + 12)));
    }
    for (let y = minYMaj; y <= maxY; y += majorSI) {
      if (Math.abs(y) < majorSI * 0.1) continue;
      const sp = worldToScreen(vp, 0, y);
      const lbl = SUTUnits.format(y, 'length', state.unitSystem, step.disp < 1 ? 2 : 1);
      ctx.fillText(lbl, Math.min(vp.width - 42, Math.max(8, orig.x + 5)), sp.y - 3);
    }

    ctx.restore();
  }

  function drawAppliedLoads(ctx, vp, state, nodeMap, memberMap, col) {
    const viewLists = (state.loadView === 'ENVELOPE')
      ? { nodalLoads: state.model.nodalLoads, memberLoads: state.model.memberLoads }
      : SUTSolver.buildCaseLoadLists(state.model, state.loadView);

    ctx.save();
    ctx.font = '600 10.5px ' + FONT_MONO;

    // Nodal loads
    viewLists.nodalLoads.forEach(function (nl) {
      const nd = nodeMap.get(nl.nodeId);
      if (!nd) return;
      const p = worldToScreen(vp, nd.x, nd.y);
      const fx = Number(nl.fx) || 0;
      const fy = Number(nl.fy) || 0;
      const mz = Number(nl.mz) || 0;

      ctx.strokeStyle = col.load;
      ctx.fillStyle = col.load;
      ctx.lineWidth = 2;

      if (Math.abs(fx) > 1e-6) {
        const dir = fx > 0 ? 1 : -1;
        drawArrow(ctx, p.x - dir * 42, p.y, p.x - dir * 8, p.y, 7);
        const lbl = SUTUnits.formatWithUnit(Math.abs(fx), 'force', state.unitSystem, 1);
        ctx.fillText((fx > 0 ? '+' : '-') + lbl, p.x - dir * 56 - (dir > 0 ? 30 : 0), p.y - 6);
      }
      if (Math.abs(fy) > 1e-6) {
        const dir = fy > 0 ? -1 : 1; // screen Y down when fy < 0
        drawArrow(ctx, p.x, p.y - dir * 44, p.x, p.y - dir * 9, 7);
        const lbl = SUTUnits.formatWithUnit(Math.abs(fy), 'force', state.unitSystem, 1);
        ctx.fillText((fy > 0 ? '+' : '-') + lbl, p.x + 6, p.y - dir * 38);
      }
      if (Math.abs(mz) > 1e-6) {
        const lbl = SUTUnits.formatWithUnit(mz, 'moment', state.unitSystem, 1);
        drawMomentArc(ctx, p.x, p.y, 16, mz, col.load, lbl);
      }
    });

    // Member loads
    let maxW = 0;
    viewLists.memberLoads.forEach(function (ml) {
      if (ml.type === 'dist' || !ml.type) {
        maxW = Math.max(maxW, Math.abs(Number(ml.w1) || 0), Math.abs(Number(ml.w2 !== undefined ? ml.w2 : ml.w1) || 0));
      }
    });
    if (maxW < 1e-6) maxW = 1;

    viewLists.memberLoads.forEach(function (ml) {
      const m = memberMap.get(ml.memberId);
      if (!m) return;
      const n1 = nodeMap.get(m.startNodeId);
      const n2 = nodeMap.get(m.endNodeId);
      if (!n1 || !n2) return;
      const dx = n2.x - n1.x;
      const dy = n2.y - n1.y;
      const L = Math.hypot(dx, dy);
      if (L < 1e-9) return;
      const c = dx / L;
      const s = dy / L;

      const p1 = worldToScreen(vp, n1.x, n1.y);
      const p2 = worldToScreen(vp, n2.x, n2.y);

      ctx.strokeStyle = col.load;
      ctx.fillStyle = col.load;
      ctx.lineWidth = 1.6;

      if (ml.type === 'point') {
        const a = Math.max(0, Math.min(L, Number(ml.a) || 0));
        const t = a / L;
        const P = Number(ml.P) || 0;
        const pr = SUTSolver.projectLoad(P, ml.direction || 'GY', c, s);
        const ax = p1.x + t * (p2.x - p1.x);
        const ay = p1.y + t * (p2.y - p1.y);
        const mag = Math.hypot(pr.gx, pr.gy);
        if (mag > 1e-6) {
          const ux = pr.gx / mag;
          const uy = -pr.gy / mag; // screen Y flipped
          drawArrow(ctx, ax - ux * 42, ay - uy * 42, ax - ux * 5, ay - uy * 5, 7);
          const lbl = SUTUnits.formatWithUnit(Math.abs(P), 'force', state.unitSystem, 1);
          ctx.fillText(lbl, ax - ux * 46 + 4, ay - uy * 46);
        }
      } else if (ml.type === 'moment') {
        const a = Math.max(0, Math.min(L, Number(ml.a) || 0));
        const t = a / L;
        const M0 = Number(ml.M0) || 0;
        const ax = p1.x + t * (p2.x - p1.x);
        const ay = p1.y + t * (p2.y - p1.y);
        const lbl = SUTUnits.formatWithUnit(M0, 'moment', state.unitSystem, 1);
        drawMomentArc(ctx, ax, ay, 14, M0, col.load, lbl);
      } else {
        // Trapezoidal / UDL
        const a = Math.max(0, Math.min(L, ml.a !== undefined ? Number(ml.a) : 0));
        const b = Math.max(a, Math.min(L, ml.b !== undefined ? Number(ml.b) : L));
        if (b <= a + 1e-9) return;
        const w1 = Number(ml.w1 !== undefined ? ml.w1 : ml.w) || 0;
        const w2 = Number(ml.w2 !== undefined ? ml.w2 : w1) || 0;
        const dir = ml.direction || 'GY';
        const pr1 = SUTSolver.projectLoad(w1, dir, c, s);
        const pr2 = SUTSolver.projectLoad(w2, dir, c, s);

        const ta = a / L;
        const tb = b / L;
        const ax = p1.x + ta * (p2.x - p1.x);
        const ay = p1.y + ta * (p2.y - p1.y);
        const bx = p1.x + tb * (p2.x - p1.x);
        const by = p1.y + tb * (p2.y - p1.y);

        // Compute arrow offset direction (opposite of applied vector so arrows point onto beam)
        const refGx = Math.abs(pr1.gx) >= Math.abs(pr2.gx) ? pr1.gx : pr2.gx;
        const refGy = Math.abs(pr1.gy) >= Math.abs(pr2.gy) ? pr1.gy : pr2.gy;
        const refMag = Math.hypot(refGx, refGy);
        if (refMag < 1e-6) return;
        const ux = refGx / refMag;
        const uy = -refGy / refMag;

        const maxH = 34;
        const rawH1 = (Math.hypot(pr1.gx, pr1.gy) / maxW) * maxH;
        const rawH2 = (Math.hypot(pr2.gx, pr2.gy) / maxW) * maxH;
        const h1 = Math.hypot(pr1.gx, pr1.gy) < 1e-6 ? 0 : Math.max(8, rawH1);
        const h2 = Math.hypot(pr2.gx, pr2.gy) < 1e-6 ? 0 : Math.max(8, rawH2);
        const sign1 = (pr1.gx * refGx + pr1.gy * refGy) >= 0 ? 1 : -1;
        const sign2 = (pr2.gx * refGx + pr2.gy * refGy) >= 0 ? 1 : -1;

        const top1x = ax - sign1 * ux * h1;
        const top1y = ay - sign1 * uy * h1;
        const top2x = bx - sign2 * ux * h2;
        const top2y = by - sign2 * uy * h2;

        ctx.save();
        if (dir === 'GY-Proj') ctx.setLineDash([4, 3]);
        ctx.fillStyle = col.loadFill;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(top1x, top1y);
        ctx.lineTo(top2x, top2y);
        ctx.lineTo(bx, by);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        const spanPx = Math.hypot(bx - ax, by - ay);
        const nArrows = Math.max(3, Math.min(9, Math.round(spanPx / 28)));
        for (let k = 0; k <= nArrows; k++) {
          const f = k / nArrows;
          const bxk = ax + f * (bx - ax);
          const byk = ay + f * (by - ay);
          const txk = top1x + f * (top2x - top1x);
          const tyk = top1y + f * (top2y - top1y);
          drawArrow(ctx, txk, tyk, bxk, byk, 5);
        }

        const lbl1 = SUTUnits.format(Math.abs(w1), 'distLoad', state.unitSystem, 1);
        const lbl2 = SUTUnits.format(Math.abs(w2), 'distLoad', state.unitSystem, 1);
        const uLbl = SUTUnits.unitLabel('distLoad', state.unitSystem);
        const text = (Math.abs(w1 - w2) < 1e-6)
          ? (lbl1 + ' ' + uLbl + (dir === 'GY-Proj' ? ' (Proj)' : ''))
          : (lbl1 + ' .. ' + lbl2 + ' ' + uLbl);
        ctx.fillText(text, 0.5 * (top1x + top2x) - 20, 0.5 * (top1y + top2y) - 6);
      }
    });

    ctx.restore();
  }

  function drawDiagrams(ctx, vp, state, nodeMap, memberMap, col) {
    const res = state.result;
    if (!res || !res.ok || state.diagramMode === 'model') return;

    const scales = computeDiagramScales(vp, state);
    const mode = state.diagramMode;
    const isEnv = !!res.isEnvelope;

    ctx.save();
    ctx.font = '600 10.5px ' + FONT_MONO;

    if (mode === 'disp') {
      // Deflected shape across all members
      state.model.members.forEach(function (m) {
        const mr = res.memberResults[m.id];
        const n1 = nodeMap.get(m.startNodeId);
        const n2 = nodeMap.get(m.endNodeId);
        if (!mr || !n1 || !n2) return;
        const L = mr.geom.L;

        ctx.strokeStyle = col.disp;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i < mr.stations.length; i++) {
          const st = mr.stations[i];
          const t = st.x / L;
          const wx = n1.x + t * (n2.x - n1.x) + st.dxGlobal * scales.dispWorldScale;
          const wy = n1.y + t * (n2.y - n1.y) + st.dyGlobal * scales.dispWorldScale;
          const sp = worldToScreen(vp, wx, wy);
          if (i === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        }
        ctx.stroke();

        // Peak displacement label per span
        const dm = mr.extrema.dispMax;
        if (dm.val > 1e-7) {
          const stPeak = SUTSolver.sampleMemberStation(mr.stations, dm.x, true);
          if (stPeak) {
            const t = dm.x / L;
            const wx = n1.x + t * (n2.x - n1.x) + stPeak.dxGlobal * scales.dispWorldScale;
            const wy = n1.y + t * (n2.y - n1.y) + stPeak.dyGlobal * scales.dispWorldScale;
            const sp = worldToScreen(vp, wx, wy);
            ctx.fillStyle = col.disp;
            ctx.fillText(
              'δ=' + SUTUnits.formatWithUnit(dm.val, 'disp', state.unitSystem, 2),
              sp.x + 5, sp.y - 5
            );
          }
        }
      });
      ctx.restore();
      return;
    }

    // M, V, or P diagram
    const momentSign = state.momentConvention === 'tension' ? -1 : 1;
    const unitQty = (mode === 'M') ? 'moment' : 'force';

    function drawSplitPoly(ptsBase, ptsVal, fillColor, strokeColor) {
      // Split at zero-crossings to color positive and negative lobes cleanly
      if (ptsBase.length < 2) return;
      ctx.save();
      for (let i = 0; i < ptsBase.length - 1; i++) {
        const b0 = ptsBase[i], b1 = ptsBase[i + 1];
        const v0 = ptsVal[i], v1 = ptsVal[i + 1];
        if (Math.abs(v0.raw) < 1e-9 && Math.abs(v1.raw) < 1e-9) continue;

        if (v0.raw * v1.raw < 0) {
          const f = Math.abs(v0.raw) / (Math.abs(v0.raw) + Math.abs(v1.raw));
          const bm = { x: b0.x + f * (b1.x - b0.x), y: b0.y + f * (b1.y - b0.y) };
          drawQuad(b0, bm, v0, bm, fillColor || (v0.raw >= 0 ? col.posFill : col.negFill));
          drawQuad(bm, b1, bm, v1, fillColor || (v1.raw >= 0 ? col.posFill : col.negFill));
        } else {
          const rawRef = Math.abs(v0.raw) >= Math.abs(v1.raw) ? v0.raw : v1.raw;
          drawQuad(b0, b1, v0, v1, fillColor || (rawRef >= 0 ? col.posFill : col.negFill));
        }
      }

      // Stroke colored segments and closing end caps
      ctx.lineWidth = 2;
      const drawCap = function (idx) {
        const v = ptsVal[idx];
        const b = ptsBase[idx];
        if (Math.abs(v.raw) < 1e-9) return;
        ctx.strokeStyle = strokeColor || (v.raw >= 0 ? col.pos : col.neg);
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(v.x, v.y);
        ctx.stroke();
      };
      drawCap(0);
      for (let i = 0; i < ptsBase.length - 1; i++) {
        const v0 = ptsVal[i], v1 = ptsVal[i + 1];
        if (v0.raw * v1.raw < 0) {
          const b0 = ptsBase[i], b1 = ptsBase[i + 1];
          const f = Math.abs(v0.raw) / (Math.abs(v0.raw) + Math.abs(v1.raw));
          const bm = { x: b0.x + f * (b1.x - b0.x), y: b0.y + f * (b1.y - b0.y) };
          ctx.strokeStyle = strokeColor || (v0.raw >= 0 ? col.pos : col.neg);
          ctx.beginPath(); ctx.moveTo(v0.x, v0.y); ctx.lineTo(bm.x, bm.y); ctx.stroke();
          ctx.strokeStyle = strokeColor || (v1.raw >= 0 ? col.pos : col.neg);
          ctx.beginPath(); ctx.moveTo(bm.x, bm.y); ctx.lineTo(v1.x, v1.y); ctx.stroke();
        } else {
          const rawRef = Math.abs(v0.raw) >= Math.abs(v1.raw) ? v0.raw : v1.raw;
          ctx.strokeStyle = strokeColor || (rawRef >= 0 ? col.pos : col.neg);
          ctx.beginPath(); ctx.moveTo(v0.x, v0.y); ctx.lineTo(v1.x, v1.y); ctx.stroke();
        }
      }
      drawCap(ptsBase.length - 1);
      ctx.restore();

      function drawQuad(a0, a1, p0, p1, fill) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(a0.x, a0.y);
        ctx.lineTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(a1.x, a1.y);
        ctx.closePath();
        ctx.fill();
      }
    }

    state.model.members.forEach(function (m) {
      const mr = res.memberResults[m.id];
      const n1 = nodeMap.get(m.startNodeId);
      const n2 = nodeMap.get(m.endNodeId);
      if (!mr || !n1 || !n2) return;

      const L = mr.geom.L;
      const p1 = worldToScreen(vp, n1.x, n1.y);
      const p2 = worldToScreen(vp, n2.x, n2.y);
      const nxScr = -mr.geom.s;
      const nyScr = -mr.geom.c;

      const ptsBase = [];
      const ptsPrimary = [];
      const ptsMinEnv = [];

      for (let i = 0; i < mr.stations.length; i++) {
        const st = mr.stations[i];
        const t = st.x / L;
        const bx = p1.x + t * (p2.x - p1.x);
        const by = p1.y + t * (p2.y - p1.y);
        ptsBase.push({ x: bx, y: by });

        if (!isEnv) {
          const raw = st[mode];
          const off = (mode === 'M' ? momentSign * raw : raw) * scales.pxPerUnit;
          ptsPrimary.push({ x: bx + nxScr * off, y: by + nyScr * off, raw: raw });
        } else {
          const maxRaw = st[mode + 'max'];
          const minRaw = st[mode + 'min'];
          const offMax = (mode === 'M' ? momentSign * maxRaw : maxRaw) * scales.pxPerUnit;
          const offMin = (mode === 'M' ? momentSign * minRaw : minRaw) * scales.pxPerUnit;
          ptsPrimary.push({ x: bx + nxScr * offMax, y: by + nyScr * offMax, raw: maxRaw });
          ptsMinEnv.push({ x: bx + nxScr * offMin, y: by + nyScr * offMin, raw: minRaw });
        }
      }

      if (!isEnv) {
        drawSplitPoly(ptsBase, ptsPrimary);
      } else {
        drawSplitPoly(ptsBase, ptsPrimary, col.posFill, col.pos);
        drawSplitPoly(ptsBase, ptsMinEnv, col.negFill, col.neg);
      }

      // Max / Min Peak Labels per span
      const maxEx = mr.extrema[mode + 'max'];
      const minEx = mr.extrema[mode + 'min'];
      const peaks = [];
      if (Math.abs(maxEx.val) > 1e-5) peaks.push({ ex: maxEx, isMax: true });
      if (Math.abs(minEx.val) > 1e-5 && (Math.abs(minEx.x - maxEx.x) > 0.05 * L || Math.abs(minEx.val - maxEx.val) > 1e-3)) {
        peaks.push({ ex: minEx, isMax: false });
      }

      peaks.forEach(function (pk) {
        const t = pk.ex.x / L;
        const bx = p1.x + t * (p2.x - p1.x);
        const by = p1.y + t * (p2.y - p1.y);
        const off = (mode === 'M' ? momentSign * pk.ex.val : pk.ex.val) * scales.pxPerUnit;
        const px = bx + nxScr * (off + (off >= 0 ? 12 : -12));
        const py = by + nyScr * (off + (off >= 0 ? 12 : -12));
        ctx.fillStyle = pk.ex.val >= 0 ? col.pos : col.neg;
        const txt = SUTUnits.format(pk.ex.val, unitQty, state.unitSystem, 2);
        ctx.fillText(txt, px - 14, py + 3);
      });
    });

    ctx.restore();
  }

  function drawReactions(ctx, vp, state, nodeMap, col) {
    const res = state.result;
    if (!res || !res.ok || !state.showReactions) return;

    ctx.save();
    ctx.font = '600 10.5px ' + FONT_MONO;
    ctx.strokeStyle = col.react;
    ctx.fillStyle = col.react;
    ctx.lineWidth = 2;

    state.model.nodes.forEach(function (nd) {
      const nr = res.nodeResults[nd.id];
      if (!nr || !nr.hasReaction) return;
      const p = worldToScreen(vp, nd.x, nd.y);

      if (Math.abs(nr.rx) > 1e-4) {
        const dir = nr.rx > 0 ? 1 : -1;
        drawArrow(ctx, p.x - dir * 38, p.y, p.x - dir * 6, p.y, 6);
        const lbl = 'Rx=' + SUTUnits.format(nr.rx, 'force', state.unitSystem, 1);
        ctx.fillText(lbl, p.x - dir * 42 - (dir > 0 ? 38 : -4), p.y + 13);
      }
      if (Math.abs(nr.ry) > 1e-4) {
        const dir = nr.ry > 0 ? -1 : 1; // positive upward -> arrow points UP (screen -Y)
        drawArrow(ctx, p.x, p.y - dir * 48, p.x, p.y - dir * 16, 6);
        const lbl = 'Ry=' + SUTUnits.format(nr.ry, 'force', state.unitSystem, 1);
        ctx.fillText(lbl, p.x + 8, p.y - dir * 42);
      }
      if (Math.abs(nr.mz) > 1e-4) {
        const lbl = 'Mz=' + SUTUnits.format(nr.mz, 'moment', state.unitSystem, 1);
        drawMomentArc(ctx, p.x, p.y, 19, nr.mz, col.react, lbl);
      }
    });

    ctx.restore();
  }

  function drawDofOverlay(ctx, vp, state, nodeMap, col) {
    const res = state.result;
    if (!state.showDofs || !res || !res.dofMeta) return;

    ctx.save();
    ctx.font = '600 10px ' + FONT_MONO;

    state.model.nodes.forEach(function (nd, idx) {
      const p = worldToScreen(vp, nd.x, nd.y);
      const d0 = res.dofMeta[3 * idx];
      const d1 = res.dofMeta[3 * idx + 1];
      const d2 = res.dofMeta[3 * idx + 2];
      if (!d0 || !d1 || !d2) return;

      const items = [d0, d1, d2];
      let xCur = p.x + 10;
      const yCur = p.y - 16;

      items.forEach(function (dm) {
        const txt = String(dm.number) + (dm.autoStabilized ? '*' : '');
        const w = ctx.measureText(txt).width + 8;
        ctx.fillStyle = dm.autoStabilized ? col.dofAutoBg : (dm.restrained ? col.dofRestBg : col.dofFreeBg);
        ctx.strokeStyle = col.textMuted;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(xCur, yCur - 10, w, 14, 3) : ctx.rect(xCur, yCur - 10, w, 14);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = col.text;
        ctx.fillText(txt, xCur + 4, yCur);
        xCur += w + 2;
      });
    });

    ctx.restore();
  }

  function render(canvas, vp, state) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = vp.width;
    const h = vp.height;

    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    const col = getThemeColors();
    ctx.fillStyle = col.bg;
    ctx.fillRect(0, 0, w, h);

    drawGrid(ctx, vp, state, col);

    const nodeMap = new Map();
    state.model.nodes.forEach(function (n) { nodeMap.set(n.id, n); });
    const memberMap = new Map();
    state.model.members.forEach(function (m) { memberMap.set(m.id, m); });

    // Supports
    state.model.nodes.forEach(function (n) {
      drawSupport(ctx, vp, n, col);
    });

    // Applied loads
    if (state.showLoads || state.diagramMode === 'model') {
      drawAppliedLoads(ctx, vp, state, nodeMap, memberMap, col);
    }

    // Internal diagrams or deflected shape
    drawDiagrams(ctx, vp, state, nodeMap, memberMap, col);

    // Members
    state.model.members.forEach(function (m) {
      const n1 = nodeMap.get(m.startNodeId);
      const n2 = nodeMap.get(m.endNodeId);
      if (!n1 || !n2) return;
      const p1 = worldToScreen(vp, n1.x, n1.y);
      const p2 = worldToScreen(vp, n2.x, n2.y);
      const isSel = state.selectedMembers.has(m.id);
      const isHov = state.hoverMemberId === m.id;

      ctx.save();
      if (state.diagramMode === 'disp') {
        ctx.strokeStyle = isSel ? col.memberSelected : col.ghostMember;
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = isSel ? 2.5 : 1.5;
      } else {
        ctx.strokeStyle = isSel ? col.memberSelected : (isHov ? col.memberHover : col.member);
        ctx.lineWidth = isSel ? 4.2 : (isHov ? 3.5 : 2.6);
      }
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();

      // End Moment Releases (hollow hinge circles inset along member)
      const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (segLen > 16) {
        const ux = (p2.x - p1.x) / segLen;
        const uy = (p2.y - p1.y) / segLen;
        const inset = Math.min(11, segLen * 0.18);
        if (m.releaseStart) {
          ctx.save();
          ctx.fillStyle = col.hingeFill;
          ctx.strokeStyle = isSel ? col.memberSelected : col.member;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p1.x + ux * inset, p1.y + uy * inset, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        if (m.releaseEnd) {
          ctx.save();
          ctx.fillStyle = col.hingeFill;
          ctx.strokeStyle = isSel ? col.memberSelected : col.member;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p2.x - ux * inset, p2.y - uy * inset, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Member ID label
      if (state.showLabels) {
        ctx.save();
        ctx.font = '600 10px ' + FONT_SANS;
        const mx = 0.5 * (p1.x + p2.x);
        const my = 0.5 * (p1.y + p2.y);
        ctx.fillStyle = isSel ? col.memberSelected : col.textMuted;
        ctx.fillText('M' + m.id, mx + 4, my - 5);
        ctx.restore();
      }
    });

    // Nodes
    state.model.nodes.forEach(function (n) {
      const p = worldToScreen(vp, n.x, n.y);
      const isSel = state.selectedNodes.has(n.id);
      const isHov = state.hoverNodeId === n.id;

      ctx.save();
      ctx.fillStyle = isSel ? col.nodeSelected : col.nodeFill;
      ctx.strokeStyle = isSel ? col.nodeSelected : (isHov ? col.memberHover : col.nodeStroke);
      ctx.lineWidth = isSel ? 2.6 : 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isSel ? 5.8 : (isHov ? 5.2 : 4.2), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (state.showLabels) {
        ctx.font = '700 10.5px ' + FONT_SANS;
        ctx.fillStyle = isSel ? col.nodeSelected : col.text;
        ctx.fillText('N' + n.id, p.x + 7, p.y - 6);
      }
      ctx.restore();
    });

    // Reactions & DOF Overlay
    drawReactions(ctx, vp, state, nodeMap, col);
    drawDofOverlay(ctx, vp, state, nodeMap, col);

    // Rubber-band line when drawing member
    if (state.tool === 'member' && state.draftStart && state.snapPoint) {
      const p1 = worldToScreen(vp, state.draftStart.x, state.draftStart.y);
      const p2 = worldToScreen(vp, state.snapPoint.x, state.snapPoint.y);
      ctx.save();
      ctx.strokeStyle = col.memberSelected;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
    }

    // Snap indicator
    if (state.snapPoint && ['node', 'member', 'load'].indexOf(state.tool) !== -1) {
      const sp = worldToScreen(vp, state.snapPoint.x, state.snapPoint.y);
      ctx.save();
      ctx.strokeStyle = (state.snapPoint.type === 'split' || state.snapPoint.type === 'midpoint') ? col.load : col.memberSelected;
      ctx.lineWidth = 1.8;
      if (state.snapPoint.type === 'node') {
        ctx.strokeRect(sp.x - 7, sp.y - 7, 14, 14);
      } else if (state.snapPoint.type === 'midpoint') {
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - 8);
        ctx.lineTo(sp.x - 7, sp.y + 6);
        ctx.lineTo(sp.x + 7, sp.y + 6);
        ctx.closePath();
        ctx.stroke();
      } else if (state.snapPoint.type === 'split') {
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - 8);
        ctx.lineTo(sp.x + 8, sp.y);
        ctx.lineTo(sp.x, sp.y + 8);
        ctx.lineTo(sp.x - 8, sp.y);
        ctx.closePath();
        ctx.stroke();
      } else if (state.snapPoint.type === 'grid') {
        ctx.beginPath();
        ctx.moveTo(sp.x - 5, sp.y); ctx.lineTo(sp.x + 5, sp.y);
        ctx.moveTo(sp.x, sp.y - 5); ctx.lineTo(sp.x, sp.y + 5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Window vs Crossing Selection Box
    if (state.selectBox) {
      const b = state.selectBox;
      const isWin = b.x2 >= b.x1;
      const rx = Math.min(b.x1, b.x2);
      const ry = Math.min(b.y1, b.y2);
      const rw = Math.abs(b.x2 - b.x1);
      const rh = Math.abs(b.y2 - b.y1);
      ctx.save();
      if (isWin) {
        ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
        ctx.strokeStyle = '#2563eb';
      } else {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
        ctx.strokeStyle = '#10b981';
        ctx.setLineDash([5, 4]);
      }
      ctx.lineWidth = 1.4;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }

    // Interactive Diagram Crosshair
    if (state.diagramHover) {
      const dh = state.diagramHover;
      ctx.save();
      ctx.strokeStyle = col.text;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(dh.baseScr.x, dh.baseScr.y);
      ctx.lineTo(dh.curveScr.x, dh.curveScr.y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = col.memberSelected;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(dh.curveScr.x, dh.curveScr.y, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  root.SUTCanvas = {
    createViewport: createViewport,
    worldToScreen: worldToScreen,
    screenToWorld: screenToWorld,
    zoomAt: zoomAt,
    zoomExtents: zoomExtents,
    getGridStepSI: getGridStepSI,
    boxSelect: boxSelect,
    hitTestNode: hitTestNode,
    hitTestMember: hitTestMember,
    findSnapPoint: findSnapPoint,
    findDiagramHover: findDiagramHover,
    render: render
  };
}(typeof self !== 'undefined' ? self : this));

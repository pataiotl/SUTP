(function (root) {
  'use strict';

  function esc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function supportLabel(sup) {
    if (!sup || typeof sup === 'string') {
      switch (sup) {
        case 'pin': return 'Pin';
        case 'roller-x': return 'Roller-X';
        case 'roller-y': return 'Roller-Y';
        case 'fixed': return 'Fixed';
        default: return 'Free';
      }
    }
    return sup.type === 'spring' ? 'Spring' : supportLabel(sup.type);
  }

  function renderInspector(container, state, actions) {
    const uSys = state.unitSystem;
    const model = state.model;
    const res = state.result;
    const selNodes = Array.from(state.selectedNodes);
    const selMembers = Array.from(state.selectedMembers);

    if (selNodes.length === 1 && selMembers.length === 0) {
      const node = model.nodes.find(function (n) { return n.id === selNodes[0]; });
      if (node) {
        renderSingleNodeInspector(container, node, state, actions);
        return;
      }
    }

    if (selMembers.length === 1 && selNodes.length === 0) {
      const member = model.members.find(function (m) { return m.id === selMembers[0]; });
      if (member) {
        renderSingleMemberInspector(container, member, state, actions);
        return;
      }
    }

    if (selNodes.length > 0 || selMembers.length > 0) {
      renderMultiInspector(container, selNodes, selMembers, state, actions);
      return;
    }

    // Empty selection: Model Overview + Diagram Controls
    const lenU = SUTUnits.unitLabel('length', uSys);
    const dispU = SUTUnits.unitLabel('disp', uSys);
    const momU = SUTUnits.unitLabel('moment', uSys);
    const forceU = SUTUnits.unitLabel('force', uSys);

    let html = '';
    html += '<div class="insp-card">';
    html += '<div class="insp-card-title"><span>Model Summary</span>';
    if (res && res.ok) {
      html += '<span class="badge ok">Solved</span>';
    } else {
      html += '<span class="badge err">Error</span>';
    }
    html += '</div>';
    html += '<table class="kv-table">';
    html += '<tr><td>Nodes</td><td>' + model.nodes.length + '</td></tr>';
    html += '<tr><td>Members</td><td>' + model.members.length + '</td></tr>';
    html += '<tr><td>Total DOFs</td><td>' + (model.nodes.length * 3) + '</td></tr>';
    if (res && res.ok) {
      html += '<tr><td>Free DOFs</td><td>' + res.freeDofs.length + '</td></tr>';
      html += '<tr><td>Max |M|</td><td>' + SUTUnits.format(res.globalExtrema.maxAbsM, 'moment', uSys, 2) + ' ' + esc(momU) + '</td></tr>';
      html += '<tr><td>Max |V|</td><td>' + SUTUnits.format(res.globalExtrema.maxAbsV, 'force', uSys, 2) + ' ' + esc(forceU) + '</td></tr>';
      html += '<tr><td>Max |P|</td><td>' + SUTUnits.format(res.globalExtrema.maxAbsP, 'force', uSys, 2) + ' ' + esc(forceU) + '</td></tr>';
      html += '<tr><td>Max δ</td><td>' + SUTUnits.format(res.globalExtrema.maxDisp, 'disp', uSys, 3) + ' ' + esc(dispU) + '</td></tr>';
    }
    html += '</table></div>';

    html += '<div class="insp-card">';
    html += '<div class="insp-card-title"><span>Diagram Options</span></div>';
    html += '<div class="field" style="margin-bottom:8px;"><label>Bending Moment Plotting</label>';
    html += '<div class="sub-tabs">';
    html += '<button class="sub-tab ' + (state.momentConvention === 'tension' ? 'active' : '') + '" id="insp-m-tension">Tension Side</button>';
    html += '<button class="sub-tab ' + (state.momentConvention === 'posup' ? 'active' : '') + '" id="insp-m-posup">Positive Up</button>';
    html += '</div></div>';
    html += '<div class="field"><label>Deflection Scale: <span class="mono">' + (state.dispScaleMult || 1).toFixed(1) + 'x</span></label>';
    html += '<input type="range" id="insp-disp-scale" min="0.2" max="4.0" step="0.2" value="' + (state.dispScaleMult || 1) + '">';
    html += '</div></div>';

    html += '<div class="insp-card">';
    html += '<div class="insp-card-title"><span>CAD Shortcuts</span></div>';
    html += '<div style="font-size:11.5px; color:var(--text-muted); line-height:1.55;">';
    html += '<div><b>Click</b> node/member to inspect &amp; edit</div>';
    html += '<div><b>Drag L&#x2192;R</b> Window select (blue) | <b>R&#x2192;L</b> Crossing (green)</div>';
    html += '<div><b>Middle-drag / Space+drag</b> Pan | <b>Wheel</b> Zoom</div>';
    html += '<div><b>V</b> Select &middot; <b>N</b> Node &middot; <b>M</b> Member &middot; <b>S</b> Support &middot; <b>H</b> Hinge</div>';
    html += '<div><b>T-Junction:</b> Placing a node or member end onto an existing member auto-splits it.</div>';
    html += '<div style="margin-top:4px;">Grid Unit: <b>' + esc(lenU) + '</b></div>';
    html += '</div></div>';

    container.innerHTML = html;

    const btnTen = container.querySelector('#insp-m-tension');
    const btnPos = container.querySelector('#insp-m-posup');
    const rngDisp = container.querySelector('#insp-disp-scale');
    if (btnTen) btnTen.addEventListener('click', function () { actions.setMomentConvention('tension'); });
    if (btnPos) btnPos.addEventListener('click', function () { actions.setMomentConvention('posup'); });
    if (rngDisp) rngDisp.addEventListener('input', function (e) { actions.setDispScale(Number(e.target.value)); });
  }

  function renderSingleNodeInspector(container, node, state, actions) {
    const uSys = state.unitSystem;
    const lenU = SUTUnits.unitLabel('length', uSys);
    const forceU = SUTUnits.unitLabel('force', uSys);
    const momU = SUTUnits.unitLabel('moment', uSys);
    const spTrU = SUTUnits.unitLabel('springTrans', uSys);
    const spRotU = SUTUnits.unitLabel('springRot', uSys);

    const supType = typeof node.support === 'string' ? node.support : (node.support && node.support.type) || 'free';
    const supObj = typeof node.support === 'object' && node.support ? node.support : {};

    let html = '';
    html += '<div class="insp-card">';
    html += '<div class="insp-card-title"><span>Node N' + node.id + ' Coordinates</span>';
    html += '<button class="btn-danger-sm" id="insp-del-node">Delete</button></div>';
    html += '<div class="form-grid">';
    html += '<div class="field"><label>X (' + esc(lenU) + ')</label><input type="number" step="any" id="insp-nx" value="' + SUTUnits.toDisplay(node.x, 'length', uSys).toFixed(4) + '"></div>';
    html += '<div class="field"><label>Y (' + esc(lenU) + ')</label><input type="number" step="any" id="insp-ny" value="' + SUTUnits.toDisplay(node.y, 'length', uSys).toFixed(4) + '"></div>';
    html += '</div>';
    html += '<button class="btn-primary" id="insp-apply-coords" style="width:100%; margin-top:7px;">Update Coordinates</button>';
    html += '</div>';

    // Support card
    html += '<div class="insp-card">';
    html += '<div class="insp-card-title"><span>Support Boundary</span><span class="badge">' + esc(supportLabel(node.support)) + '</span></div>';
    html += '<div class="btn-grid">';
    ['free', 'pin', 'roller-x', 'roller-y', 'fixed', 'spring'].forEach(function (st) {
      html += '<button class="btn-sm ' + (supType === st ? 'active' : '') + '" data-sup="' + st + '">' + esc(supportLabel(st)) + '</button>';
    });
    html += '</div>';

    if (supType === 'spring') {
      html += '<div class="form-grid-3" style="margin-top:8px;">';
      html += '<div class="field"><label>kx (' + esc(spTrU) + ')</label><input type="number" step="any" min="0" id="insp-kx" value="' + SUTUnits.toDisplay(supObj.kx || 0, 'springTrans', uSys) + '"></div>';
      html += '<div class="field"><label>ky (' + esc(spTrU) + ')</label><input type="number" step="any" min="0" id="insp-ky" value="' + SUTUnits.toDisplay(supObj.ky || 0, 'springTrans', uSys) + '"></div>';
      html += '<div class="field"><label>k&#x3B8; (' + esc(spRotU) + ')</label><input type="number" step="any" min="0" id="insp-kz" value="' + SUTUnits.toDisplay(supObj.kz || 0, 'springRot', uSys) + '"></div>';
      html += '</div>';
      html += '<button class="btn-primary" id="insp-apply-spring" style="width:100%; margin-top:7px;">Apply Spring Stiffness</button>';
    }
    html += '</div>';

    // Nodal loads card
    const nodeLoads = state.model.nodalLoads.filter(function (nl) { return nl.nodeId === node.id; });
    html += '<div class="insp-card">';
    html += '<div class="insp-card-title"><span>Nodal Loads</span><span>' + nodeLoads.length + '</span></div>';
    if (nodeLoads.length > 0) {
      html += '<div class="item-list">';
      nodeLoads.forEach(function (nl) {
        const parts = [];
        if (Math.abs(nl.fx) > 1e-6) parts.push('Fx=' + SUTUnits.format(nl.fx, 'force', uSys, 2));
        if (Math.abs(nl.fy) > 1e-6) parts.push('Fy=' + SUTUnits.format(nl.fy, 'force', uSys, 2));
        if (Math.abs(nl.mz) > 1e-6) parts.push('Mz=' + SUTUnits.format(nl.mz, 'moment', uSys, 2));
        html += '<div class="item-row">';
        html += '<div><span class="badge">' + esc(nl.loadCase || 'DL') + '</span> <span class="mono">' + esc(parts.join(', ') || '0') + '</span></div>';
        html += '<button class="btn-danger-sm" data-del-nload="' + nl.id + '">&#x2715;</button>';
        html += '</div>';
      });
      html += '</div>';
    }

    const defLC = (state.loadView === 'DL' || state.loadView === 'LL' || state.loadView === 'WL') ? state.loadView : 'DL';
    html += '<div class="form-grid" style="margin-bottom:6px;">';
    html += '<div class="field full"><label>Load Case</label><select id="nl-case">';
    ['DL', 'LL', 'WL'].forEach(function (c) {
      html += '<option value="' + c + '"' + (c === defLC ? ' selected' : '') + '>' + c + '</option>';
    });
    html += '</select></div>';
    html += '<div class="field"><label>FX (' + esc(forceU) + ')</label><input type="number" step="any" id="nl-fx" value="0"></div>';
    html += '<div class="field"><label>FY (' + esc(forceU) + ')</label><input type="number" step="any" id="nl-fy" value="-10"></div>';
    html += '<div class="field full"><label>MZ CCW (' + esc(momU) + ')</label><input type="number" step="any" id="nl-mz" value="0"></div>';
    html += '</div>';
    html += '<button class="btn-primary" id="insp-add-nload" style="width:100%;">Add Nodal Load</button>';
    html += '</div>';

    // Solved nodal results
    if (state.result && state.result.ok && state.result.nodeResults[node.id]) {
      const nr = state.result.nodeResults[node.id];
      const dispU = SUTUnits.unitLabel('disp', uSys);
      html += '<div class="insp-card">';
      html += '<div class="insp-card-title"><span>Solved Response</span></div>';
      html += '<table class="kv-table">';
      html += '<tr><td>&#x394;X</td><td>' + SUTUnits.format(nr.dx, 'disp', uSys, 3) + ' ' + esc(dispU) + '</td></tr>';
      html += '<tr><td>&#x394;Y</td><td>' + SUTUnits.format(nr.dy, 'disp', uSys, 3) + ' ' + esc(dispU) + '</td></tr>';
      html += '<tr><td>&#x3B8;Z</td><td>' + SUTUnits.formatSmart(nr.rz, 4) + ' rad</td></tr>';
      if (nr.hasReaction) {
        html += '<tr><td>RX</td><td>' + SUTUnits.format(nr.rx, 'force', uSys, 2) + ' ' + esc(forceU) + '</td></tr>';
        html += '<tr><td>RY</td><td>' + SUTUnits.format(nr.ry, 'force', uSys, 2) + ' ' + esc(forceU) + '</td></tr>';
        html += '<tr><td>MZ</td><td>' + SUTUnits.format(nr.mz, 'moment', uSys, 2) + ' ' + esc(momU) + '</td></tr>';
      }
      html += '</table></div>';
    }

    container.innerHTML = html;

    container.querySelector('#insp-del-node').addEventListener('click', function () { actions.deleteSelected(); });
    container.querySelector('#insp-apply-coords').addEventListener('click', function () {
      const x = SUTUnits.fromDisplay(Number(container.querySelector('#insp-nx').value), 'length', uSys);
      const y = SUTUnits.fromDisplay(Number(container.querySelector('#insp-ny').value), 'length', uSys);
      if (Number.isFinite(x) && Number.isFinite(y)) actions.updateNodeCoords(node.id, x, y);
    });

    container.querySelectorAll('[data-sup]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const st = btn.getAttribute('data-sup');
        if (st === 'spring') {
          actions.setNodeSupport(node.id, {
            type: 'spring',
            rx: false, ry: false, rz: false,
            kx: supObj.kx || 0,
            ky: supObj.ky || SUTUnits.fromDisplay(1000, 'springTrans', 'kN_m'),
            kz: supObj.kz || 0
          });
        } else {
          actions.setNodeSupport(node.id, st);
        }
      });
    });

    const btnSpring = container.querySelector('#insp-apply-spring');
    if (btnSpring) {
      btnSpring.addEventListener('click', function () {
        const kx = SUTUnits.fromDisplay(Math.max(0, Number(container.querySelector('#insp-kx').value) || 0), 'springTrans', uSys);
        const ky = SUTUnits.fromDisplay(Math.max(0, Number(container.querySelector('#insp-ky').value) || 0), 'springTrans', uSys);
        const kz = SUTUnits.fromDisplay(Math.max(0, Number(container.querySelector('#insp-kz').value) || 0), 'springRot', uSys);
        actions.setNodeSupport(node.id, { type: 'spring', rx: false, ry: false, rz: false, kx: kx, ky: ky, kz: kz });
      });
    }

    container.querySelectorAll('[data-del-nload]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        actions.deleteNodalLoad(Number(btn.getAttribute('data-del-nload')));
      });
    });

    container.querySelector('#insp-add-nload').addEventListener('click', function () {
      const lc = container.querySelector('#nl-case').value;
      const fx = SUTUnits.fromDisplay(Number(container.querySelector('#nl-fx').value) || 0, 'force', uSys);
      const fy = SUTUnits.fromDisplay(Number(container.querySelector('#nl-fy').value) || 0, 'force', uSys);
      const mz = SUTUnits.fromDisplay(Number(container.querySelector('#nl-mz').value) || 0, 'moment', uSys);
      actions.addNodalLoad(node.id, { loadCase: lc, fx: fx, fy: fy, mz: mz });
    });
  }

  function renderSingleMemberInspector(container, member, state, actions) {
    const uSys = state.unitSystem;
    const lenU = SUTUnits.unitLabel('length', uSys);
    const stressU = SUTUnits.unitLabel('stress', uSys);
    const areaU = SUTUnits.unitLabel('area', uSys);
    const inerU = SUTUnits.unitLabel('inertia', uSys);
    const secDimU = SUTUnits.unitLabel('secDim', uSys);
    const forceU = SUTUnits.unitLabel('force', uSys);
    const momU = SUTUnits.unitLabel('moment', uSys);
    const distU = SUTUnits.unitLabel('distLoad', uSys);

    const n1 = state.model.nodes.find(function (n) { return n.id === member.startNodeId; });
    const n2 = state.model.nodes.find(function (n) { return n.id === member.endNodeId; });
    const L = (n1 && n2) ? Math.hypot(n2.x - n1.x, n2.y - n1.y) : 1;
    const angDeg = (n1 && n2) ? (Math.atan2(n2.y - n1.y, n2.x - n1.x) * 180 / Math.PI) : 0;
    const sec = member.section || {};
    const secTab = state.secTab || (sec.type === 'rc' ? 'rc' : (sec.type === 'steel' ? 'steel' : 'direct'));

    let html = '';
    html += '<div class="insp-card">';
    html += '<div class="insp-card-title"><span>Member M' + member.id + ' (N' + member.startNodeId + ' &#x2192; N' + member.endNodeId + ')</span>';
    html += '<button class="btn-danger-sm" id="insp-del-mem">Delete</button></div>';
    html += '<table class="kv-table" style="margin-bottom:7px;">';
    html += '<tr><td>Length L</td><td>' + SUTUnits.format(L, 'length', uSys, 3) + ' ' + esc(lenU) + '</td></tr>';
    html += '<tr><td>Angle</td><td>' + angDeg.toFixed(2) + '&deg;</td></tr>';
    html += '<tr><td>Active Section</td><td>' + esc(sec.name || 'Custom') + '</td></tr>';
    html += '</table>';
    html += '<div style="border-top:1px solid var(--border-subtle); padding-top:6px;">';
    html += '<label class="check-row"><input type="checkbox" id="insp-rel-start"' + (member.releaseStart ? ' checked' : '') + '> Start Moment Release (Hinge at N' + member.startNodeId + ')</label>';
    html += '<label class="check-row"><input type="checkbox" id="insp-rel-end"' + (member.releaseEnd ? ' checked' : '') + '> End Moment Release (Hinge at N' + member.endNodeId + ')</label>';
    html += '</div></div>';

    // Section Editor Card
    html += '<div class="insp-card">';
    html += '<div class="insp-card-title"><span>Section &amp; Material</span></div>';
    html += '<div class="sub-tabs">';
    html += '<button class="sub-tab ' + (secTab === 'direct' ? 'active' : '') + '" data-sectab="direct">Direct E,A,I</button>';
    html += '<button class="sub-tab ' + (secTab === 'rc' ? 'active' : '') + '" data-sectab="rc">RC Rect</button>';
    html += '<button class="sub-tab ' + (secTab === 'steel' ? 'active' : '') + '" data-sectab="steel">Steel H</button>';
    html += '</div>';

    if (secTab === 'direct') {
      html += '<div class="form-grid-3">';
      html += '<div class="field"><label>E (' + esc(stressU) + ')</label><input type="number" step="any" id="sec-e" value="' + SUTUnits.toDisplay(sec.E, 'stress', uSys).toFixed(1) + '"></div>';
      html += '<div class="field"><label>A (' + esc(areaU) + ')</label><input type="number" step="any" id="sec-a" value="' + SUTUnits.toDisplay(sec.A, 'area', uSys).toFixed(2) + '"></div>';
      html += '<div class="field"><label>I (' + esc(inerU) + ')</label><input type="number" step="any" id="sec-i" value="' + SUTUnits.toDisplay(sec.I, 'inertia', uSys).toFixed(1) + '"></div>';
      html += '</div>';
      html += '<div class="form-grid" style="margin-top:7px;">';
      html += '<button class="btn-primary" id="sec-apply-direct">Apply Section</button>';
      html += '<button class="btn-sm" id="sec-apply-all-direct">Apply to All</button>';
      html += '</div>';
    } else if (secTab === 'rc') {
      const bVal = SUTUnits.toDisplay(sec.b || 0.30, 'secDim', uSys);
      const hVal = SUTUnits.toDisplay(sec.h || 0.60, 'secDim', uSys);
      const fcVal = SUTUnits.toDisplay(sec.fc || 28e6, 'stress', uSys);
      html += '<div class="form-grid-3">';
      html += '<div class="field"><label>b (' + esc(secDimU) + ')</label><input type="number" step="any" id="rc-b" value="' + bVal.toFixed(1) + '"></div>';
      html += '<div class="field"><label>h (' + esc(secDimU) + ')</label><input type="number" step="any" id="rc-h" value="' + hVal.toFixed(1) + '"></div>';
      html += '<div class="field"><label>f\'c (' + esc(stressU) + ')</label><input type="number" step="any" id="rc-fc" value="' + fcVal.toFixed(1) + '"></div>';
      html += '</div>';
      html += '<div class="form-grid" style="margin-top:7px;">';
      html += '<button class="btn-primary" id="sec-apply-rc">Calc &amp; Apply</button>';
      html += '<button class="btn-sm" id="sec-apply-all-rc">Apply to All</button>';
      html += '</div>';
    } else {
      html += '<div class="field" style="margin-bottom:7px;"><label>Steel H-Beam / Profile (E = 200 GPa)</label><select id="steel-preset">';
      SUTSections.STEEL_H_BEAMS.forEach(function (st) {
        const selected = (sec.name === st.name || sec.id === st.id) ? ' selected' : '';
        html += '<option value="' + esc(st.id) + '"' + selected + '>' + esc(st.name) + ' (I=' + SUTUnits.format(st.I, 'inertia', uSys, 0) + ' ' + esc(inerU) + ')</option>';
      });
      html += '</select></div>';
      html += '<div class="form-grid">';
      html += '<button class="btn-primary" id="sec-apply-steel">Apply Profile</button>';
      html += '<button class="btn-sm" id="sec-apply-all-steel">Apply to All</button>';
      html += '</div>';
    }
    html += '</div>';

    // Member Loads Card
    const mLoads = state.model.memberLoads.filter(function (ml) { return ml.memberId === member.id; });
    html += '<div class="insp-card">';
    html += '<div class="insp-card-title"><span>Member Loads</span><span>' + mLoads.length + '</span></div>';
    if (mLoads.length > 0) {
      html += '<div class="item-list">';
      mLoads.forEach(function (ml) {
        let desc = '';
        if (ml.type === 'point') {
          desc = 'P=' + SUTUnits.format(ml.P, 'force', uSys, 1) + ' ' + forceU + ' @ a=' + SUTUnits.format(ml.a, 'length', uSys, 2) + ' ' + lenU + ' (' + (ml.direction || 'GY') + ')';
        } else if (ml.type === 'moment') {
          desc = 'M0=' + SUTUnits.format(ml.M0, 'moment', uSys, 1) + ' ' + momU + ' @ a=' + SUTUnits.format(ml.a, 'length', uSys, 2) + ' ' + lenU;
        } else {
          const w1 = SUTUnits.format(ml.w1, 'distLoad', uSys, 1);
          const w2 = SUTUnits.format(ml.w2 !== undefined ? ml.w2 : ml.w1, 'distLoad', uSys, 1);
          const a = SUTUnits.format(ml.a !== undefined ? ml.a : 0, 'length', uSys, 2);
          const b = SUTUnits.format(ml.b !== undefined ? ml.b : L, 'length', uSys, 2);
          desc = 'w=[' + w1 + '..' + w2 + '] ' + distU + ' [' + a + '..' + b + '] (' + (ml.direction || 'GY') + ')';
        }
        html += '<div class="item-row">';
        html += '<div><span class="badge">' + esc(ml.loadCase || 'DL') + '</span> <span class="mono">' + esc(desc) + '</span></div>';
        html += '<button class="btn-danger-sm" data-del-mload="' + ml.id + '">&#x2715;</button>';
        html += '</div>';
      });
      html += '</div>';
    }

    const mlType = state.mlFormType || 'dist';
    const defLC = (state.loadView === 'DL' || state.loadView === 'LL' || state.loadView === 'WL') ? state.loadView : 'DL';
    const dispL = SUTUnits.toDisplay(L, 'length', uSys);

    html += '<div class="form-grid" style="margin-bottom:6px;">';
    html += '<div class="field"><label>Load Type</label><select id="ml-type">';
    html += '<option value="dist"' + (mlType === 'dist' ? ' selected' : '') + '>Distributed (Trap.)</option>';
    html += '<option value="point"' + (mlType === 'point' ? ' selected' : '') + '>Point Load</option>';
    html += '<option value="moment"' + (mlType === 'moment' ? ' selected' : '') + '>Point Moment</option>';
    html += '</select></div>';
    html += '<div class="field"><label>Load Case</label><select id="ml-case">';
    ['DL', 'LL', 'WL'].forEach(function (c) {
      html += '<option value="' + c + '"' + (c === defLC ? ' selected' : '') + '>' + c + '</option>';
    });
    html += '</select></div>';
    html += '</div>';

    if (mlType !== 'moment') {
      html += '<div class="field" style="margin-bottom:6px;"><label>Direction</label><select id="ml-dir">';
      html += '<option value="GY">Global Y (GY)</option>';
      html += '<option value="GX">Global X (GX)</option>';
      html += '<option value="GY-Proj">Projected Gravity (GY-Proj)</option>';
      html += '<option value="Ly">Local y\' (Ly)</option>';
      html += '<option value="Lx">Local x\' (Lx)</option>';
      html += '</select></div>';
    }

    if (mlType === 'dist') {
      html += '<div class="form-grid">';
      html += '<div class="field"><label>w1 @ a (' + esc(distU) + ')</label><input type="number" step="any" id="ml-w1" value="-10"></div>';
      html += '<div class="field"><label>w2 @ b (' + esc(distU) + ')</label><input type="number" step="any" id="ml-w2" value="-10"></div>';
      html += '<div class="field"><label>a (' + esc(lenU) + ')</label><input type="number" step="any" id="ml-a" value="0"></div>';
      html += '<div class="field"><label>b (' + esc(lenU) + ')</label><input type="number" step="any" id="ml-b" value="' + dispL.toFixed(3) + '"></div>';
      html += '</div>';
    } else if (mlType === 'point') {
      html += '<div class="form-grid">';
      html += '<div class="field"><label>P (' + esc(forceU) + ')</label><input type="number" step="any" id="ml-p" value="-20"></div>';
      html += '<div class="field"><label>a (' + esc(lenU) + ')</label><input type="number" step="any" id="ml-a" value="' + (dispL * 0.5).toFixed(3) + '"></div>';
      html += '</div>';
    } else {
      html += '<div class="form-grid">';
      html += '<div class="field"><label>M0 CCW (' + esc(momU) + ')</label><input type="number" step="any" id="ml-m0" value="15"></div>';
      html += '<div class="field"><label>a (' + esc(lenU) + ')</label><input type="number" step="any" id="ml-a" value="' + (dispL * 0.5).toFixed(3) + '"></div>';
      html += '</div>';
    }

    html += '<button class="btn-primary" id="insp-add-mload" style="width:100%; margin-top:7px;">Add Member Load</button>';
    html += '</div>';

    // Solved member peaks
    if (state.result && state.result.ok && state.result.memberResults[member.id]) {
      const ex = state.result.memberResults[member.id].extrema;
      const dispU = SUTUnits.unitLabel('disp', uSys);
      html += '<div class="insp-card">';
      html += '<div class="insp-card-title"><span>Solved Peak Forces</span></div>';
      html += '<table class="kv-table">';
      html += '<tr><td>M max / min</td><td>' + SUTUnits.format(ex.Mmax.val, 'moment', uSys, 2) + ' / ' + SUTUnits.format(ex.Mmin.val, 'moment', uSys, 2) + ' ' + esc(momU) + '</td></tr>';
      html += '<tr><td>V max / min</td><td>' + SUTUnits.format(ex.Vmax.val, 'force', uSys, 2) + ' / ' + SUTUnits.format(ex.Vmin.val, 'force', uSys, 2) + ' ' + esc(forceU) + '</td></tr>';
      html += '<tr><td>P max / min</td><td>' + SUTUnits.format(ex.Pmax.val, 'force', uSys, 2) + ' / ' + SUTUnits.format(ex.Pmin.val, 'force', uSys, 2) + ' ' + esc(forceU) + '</td></tr>';
      html += '<tr><td>Max &#x3B4;</td><td>' + SUTUnits.format(ex.dispMax.val, 'disp', uSys, 3) + ' ' + esc(dispU) + '</td></tr>';
      html += '</table></div>';
    }

    container.innerHTML = html;

    container.querySelector('#insp-del-mem').addEventListener('click', function () { actions.deleteSelected(); });
    container.querySelector('#insp-rel-start').addEventListener('change', function (e) {
      actions.setMemberReleases(member.id, e.target.checked, member.releaseEnd);
    });
    container.querySelector('#insp-rel-end').addEventListener('change', function (e) {
      actions.setMemberReleases(member.id, member.releaseStart, e.target.checked);
    });

    container.querySelectorAll('[data-sectab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        actions.setSectionTab(btn.getAttribute('data-sectab'));
      });
    });

    if (secTab === 'direct') {
      const applyDir = function (applyAll) {
        const E = SUTUnits.fromDisplay(Number(container.querySelector('#sec-e').value), 'stress', uSys);
        const A = SUTUnits.fromDisplay(Number(container.querySelector('#sec-a').value), 'area', uSys);
        const I = SUTUnits.fromDisplay(Number(container.querySelector('#sec-i').value), 'inertia', uSys);
        const newSec = SUTSections.createCustomSection(E, A, I, 'Custom');
        actions.applySection(member.id, newSec, applyAll);
      };
      container.querySelector('#sec-apply-direct').addEventListener('click', function () { applyDir(false); });
      container.querySelector('#sec-apply-all-direct').addEventListener('click', function () { applyDir(true); });
    } else if (secTab === 'rc') {
      const applyRC = function (applyAll) {
        const b = SUTUnits.fromDisplay(Number(container.querySelector('#rc-b').value), 'secDim', uSys);
        const h = SUTUnits.fromDisplay(Number(container.querySelector('#rc-h').value), 'secDim', uSys);
        const fc = SUTUnits.fromDisplay(Number(container.querySelector('#rc-fc').value), 'stress', uSys);
        const newSec = SUTSections.calcRectangularRC(b, h, fc);
        actions.applySection(member.id, newSec, applyAll);
      };
      container.querySelector('#sec-apply-rc').addEventListener('click', function () { applyRC(false); });
      container.querySelector('#sec-apply-all-rc').addEventListener('click', function () { applyRC(true); });
    } else {
      const applySteel = function (applyAll) {
        const id = container.querySelector('#steel-preset').value;
        const newSec = SUTSections.getSteelPreset(id);
        actions.applySection(member.id, newSec, applyAll);
      };
      container.querySelector('#sec-apply-steel').addEventListener('click', function () { applySteel(false); });
      container.querySelector('#sec-apply-all-steel').addEventListener('click', function () { applySteel(true); });
    }

    container.querySelectorAll('[data-del-mload]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        actions.deleteMemberLoad(Number(btn.getAttribute('data-del-mload')));
      });
    });

    container.querySelector('#ml-type').addEventListener('change', function (e) {
      actions.setMlFormType(e.target.value);
    });

    container.querySelector('#insp-add-mload').addEventListener('click', function () {
      const lc = container.querySelector('#ml-case').value;
      const type = container.querySelector('#ml-type').value;
      if (type === 'dist') {
        const dir = container.querySelector('#ml-dir').value;
        const w1 = SUTUnits.fromDisplay(Number(container.querySelector('#ml-w1').value) || 0, 'distLoad', uSys);
        const w2 = SUTUnits.fromDisplay(Number(container.querySelector('#ml-w2').value) || 0, 'distLoad', uSys);
        const a = SUTUnits.fromDisplay(Number(container.querySelector('#ml-a').value) || 0, 'length', uSys);
        const b = SUTUnits.fromDisplay(Number(container.querySelector('#ml-b').value) || dispL, 'length', uSys);
        actions.addMemberLoad(member.id, { loadCase: lc, type: 'dist', direction: dir, w1: w1, w2: w2, a: a, b: b });
      } else if (type === 'point') {
        const dir = container.querySelector('#ml-dir').value;
        const P = SUTUnits.fromDisplay(Number(container.querySelector('#ml-p').value) || 0, 'force', uSys);
        const a = SUTUnits.fromDisplay(Number(container.querySelector('#ml-a').value) || 0, 'length', uSys);
        actions.addMemberLoad(member.id, { loadCase: lc, type: 'point', direction: dir, P: P, a: a });
      } else {
        const M0 = SUTUnits.fromDisplay(Number(container.querySelector('#ml-m0').value) || 0, 'moment', uSys);
        const a = SUTUnits.fromDisplay(Number(container.querySelector('#ml-a').value) || 0, 'length', uSys);
        actions.addMemberLoad(member.id, { loadCase: lc, type: 'moment', M0: M0, a: a });
      }
    });
  }

  function renderMultiInspector(container, selNodes, selMembers, state, actions) {
    let html = '<div class="insp-card">';
    html += '<div class="insp-card-title"><span>Multi-Selection</span><button class="btn-danger-sm" id="insp-del-multi">Delete All</button></div>';
    html += '<div style="font-size:12px; margin-bottom:6px;">Selected: <b>' + selNodes.length + '</b> node(s), <b>' + selMembers.length + '</b> member(s).</div>';
    html += '</div>';

    if (selNodes.length > 0) {
      html += '<div class="insp-card"><div class="insp-card-title"><span>Batch Support</span></div><div class="btn-grid">';
      ['free', 'pin', 'roller-x', 'roller-y', 'fixed'].forEach(function (st) {
        html += '<button class="btn-sm" data-batch-sup="' + st + '">' + esc(supportLabel(st)) + '</button>';
      });
      html += '</div></div>';
    }

    if (selMembers.length > 0) {
      html += '<div class="insp-card"><div class="insp-card-title"><span>Batch Members</span></div>';
      html += '<div class="field" style="margin-bottom:7px;"><label>Assign Steel Profile</label><select id="batch-steel">';
      SUTSections.STEEL_H_BEAMS.forEach(function (st) {
        html += '<option value="' + esc(st.id) + '">' + esc(st.name) + '</option>';
      });
      html += '</select></div>';
      html += '<button class="btn-primary" id="batch-apply-steel" style="width:100%; margin-bottom:6px;">Apply Profile to Selected</button>';
      html += '<div class="form-grid">';
      html += '<button class="btn-sm" id="batch-hinge-both">Hinge Both Ends</button>';
      html += '<button class="btn-sm" id="batch-fix-both">Fix Both Ends</button>';
      html += '</div></div>';
    }

    container.innerHTML = html;

    container.querySelector('#insp-del-multi').addEventListener('click', function () { actions.deleteSelected(); });
    container.querySelectorAll('[data-batch-sup]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        actions.batchSetSupport(selNodes, btn.getAttribute('data-batch-sup'));
      });
    });
    const btnBatchSteel = container.querySelector('#batch-apply-steel');
    if (btnBatchSteel) {
      btnBatchSteel.addEventListener('click', function () {
        const sec = SUTSections.getSteelPreset(container.querySelector('#batch-steel').value);
        actions.batchSetSection(selMembers, sec);
      });
    }
    const btnHB = container.querySelector('#batch-hinge-both');
    if (btnHB) btnHB.addEventListener('click', function () { actions.batchSetReleases(selMembers, true, true); });
    const btnFB = container.querySelector('#batch-fix-both');
    if (btnFB) btnFB.addEventListener('click', function () { actions.batchSetReleases(selMembers, false, false); });
  }

  // -------------------------------------------------------------------------
  // Intermediate Results & Matrix Inspector Drawer
  // -------------------------------------------------------------------------
  function renderMatrixTable(mat, rowLabels, colLabels, rowDofTypes, colDofTypes, unitSys, matrixUnitMode, highlightRows) {
    const useSI = (matrixUnitMode === 'SI');
    let html = '<table class="data-table matrix-table"><thead><tr><th class="left">DOF</th>';
    colLabels.forEach(function (cl, j) {
      const hl = highlightRows && highlightRows.indexOf(j) !== -1 ? ' released' : '';
      html += '<th class="' + hl + '">' + esc(cl) + '</th>';
    });
    html += '</tr></thead><tbody>';

    for (let i = 0; i < mat.length; i++) {
      const hlRow = highlightRows && highlightRows.indexOf(i) !== -1;
      html += '<tr><th class="left' + (hlRow ? ' released' : '') + '">' + esc(rowLabels[i]) + '</th>';
      for (let j = 0; j < mat[i].length; j++) {
        let v = mat[i][j];
        if (!useSI && rowDofTypes && colDofTypes) {
          v = SUTUnits.scaleStiffnessEntry(v, rowDofTypes[i], colDofTypes[j], unitSys);
        }
        const isZero = Math.abs(v) < 1e-12;
        const cls = (isZero ? 'zero ' : '') + ((hlRow || (highlightRows && highlightRows.indexOf(j) !== -1)) ? 'released' : '');
        html += '<td class="' + cls + '">' + (isZero ? '0' : SUTUnits.formatSmart(v, 4)) + '</td>';
      }
      html += '</tr>';
    }
    html += '</tbody></table>';
    return html;
  }

  function renderDrawer(container, metaEl, state, actions) {
    const res = state.result;
    const uSys = state.unitSystem;
    const model = state.model;

    if (metaEl) {
      if (res && res.ok) {
        metaEl.textContent = (res.isEnvelope ? 'Envelope (Max/Min)' : state.loadView) + ' · ' +
          res.freeDofs.length + ' Free / ' + res.restrainedDofs.length + ' Restrained DOFs';
      } else {
        metaEl.textContent = res ? ('Error: ' + res.error) : 'Not solved';
      }
    }

    if (!res) {
      container.innerHTML = '<div style="color:var(--text-muted)">No analysis results.</div>';
      return;
    }

    const tab = state.drawerTab || 'matrices';

    if (tab === 'matrices') {
      renderMatricesTab(container, state, actions);
      return;
    }

    if (!res.ok) {
      container.innerHTML = '<div class="solver-banner error" style="position:static; max-width:none;">' + esc(res.error) + '</div>';
      return;
    }

    if (tab === 'displacements') {
      const dispU = SUTUnits.unitLabel('disp', uSys);
      let html = '<table class="data-table"><thead><tr>';
      html += '<th class="left">Node</th><th class="left">Support</th>';
      html += '<th>&#x394;X (' + esc(dispU) + ')</th><th>&#x394;Y (' + esc(dispU) + ')</th><th>&#x3B8;Z (rad)</th><th class="left">Notes</th>';
      html += '</tr></thead><tbody>';

      model.nodes.forEach(function (n) {
        const nr = res.nodeResults[n.id];
        const sel = state.selectedNodes.has(n.id) ? ' selected-row' : '';
        html += '<tr class="clickable' + sel + '" data-pick-node="' + n.id + '">';
        html += '<td class="left">N' + n.id + '</td>';
        html += '<td class="left">' + esc(supportLabel(n.support)) + '</td>';
        html += '<td>' + SUTUnits.format(nr.dx, 'disp', uSys, 4) + '</td>';
        html += '<td>' + SUTUnits.format(nr.dy, 'disp', uSys, 4) + '</td>';
        html += '<td>' + SUTUnits.formatSmart(nr.rz, 4) + '</td>';
        html += '<td class="left">' + (nr.autoStabilizedRz ? '<span class="badge">Pin-Joint Auto-Rz</span>' : '') + '</td>';
        html += '</tr>';
      });
      html += '</tbody></table>';
      container.innerHTML = html;

      container.querySelectorAll('[data-pick-node]').forEach(function (tr) {
        tr.addEventListener('click', function () { actions.selectNode(Number(tr.getAttribute('data-pick-node'))); });
      });
      return;
    }

    if (tab === 'reactions') {
      const forceU = SUTUnits.unitLabel('force', uSys);
      const momU = SUTUnits.unitLabel('moment', uSys);
      let html = '';
      if (!res.isEnvelope && res.equilibrium) {
        const eq = res.equilibrium;
        const maxErr = Math.max(Math.abs(eq.sumFx), Math.abs(eq.sumFy), Math.abs(eq.sumMzO));
        const okEq = maxErr < 1e-4;
        html += '<div class="drawer-toolbar">';
        html += '<span class="badge ' + (okEq ? 'ok' : 'err') + '">Global Equilibrium ' + (okEq ? 'VERIFIED' : 'CHECK') + '</span>';
        html += '<span class="mono" style="font-size:11.5px;">&#x3A3;Fx = ' + SUTUnits.format(eq.sumFx, 'force', uSys, 4) + ' ' + esc(forceU) +
          ' &nbsp;|&nbsp; &#x3A3;Fy = ' + SUTUnits.format(eq.sumFy, 'force', uSys, 4) + ' ' + esc(forceU) +
          ' &nbsp;|&nbsp; &#x3A3;Mz = ' + SUTUnits.format(eq.sumMzO, 'moment', uSys, 4) + ' ' + esc(momU) + '</span>';
        html += '</div>';
      }

      html += '<table class="data-table"><thead><tr>';
      html += '<th class="left">Node</th><th class="left">Support</th>';
      html += '<th>RX (' + esc(forceU) + ')</th><th>RY (' + esc(forceU) + ')</th><th>MZ (' + esc(momU) + ')</th>';
      html += '</tr></thead><tbody>';

      model.nodes.forEach(function (n) {
        const nr = res.nodeResults[n.id];
        if (!nr.hasReaction) return;
        const sel = state.selectedNodes.has(n.id) ? ' selected-row' : '';
        html += '<tr class="clickable' + sel + '" data-pick-node="' + n.id + '">';
        html += '<td class="left">N' + n.id + '</td>';
        html += '<td class="left">' + esc(supportLabel(n.support)) + '</td>';
        html += '<td>' + SUTUnits.format(nr.rx, 'force', uSys, 3) + '</td>';
        html += '<td>' + SUTUnits.format(nr.ry, 'force', uSys, 3) + '</td>';
        html += '<td>' + SUTUnits.format(nr.mz, 'moment', uSys, 3) + '</td>';
        html += '</tr>';
      });
      html += '</tbody></table>';
      container.innerHTML = html;

      container.querySelectorAll('[data-pick-node]').forEach(function (tr) {
        tr.addEventListener('click', function () { actions.selectNode(Number(tr.getAttribute('data-pick-node'))); });
      });
      return;
    }

    if (tab === 'forces') {
      const forceU = SUTUnits.unitLabel('force', uSys);
      const momU = SUTUnits.unitLabel('moment', uSys);
      const lenU = SUTUnits.unitLabel('length', uSys);
      const dispU = SUTUnits.unitLabel('disp', uSys);

      const selMemId = state.selectedMembers.size === 1
        ? Array.from(state.selectedMembers)[0]
        : (state.drawerMemberId || (model.members[0] && model.members[0].id));

      let html = '<div class="drawer-toolbar">';
      html += '<label style="font-size:12px;">Inspect Stations for Member: <select id="drawer-member-pick" class="st-select">';
      model.members.forEach(function (m) {
        html += '<option value="' + m.id + '"' + (m.id === selMemId ? ' selected' : '') + '>M' + m.id + ' (N' + m.startNodeId + '&#x2192;N' + m.endNodeId + ')</option>';
      });
      html += '</select></label>';
      html += '<button class="btn-sm" id="drawer-export-csv">Export CSV</button>';
      html += '</div>';

      // Summary table
      html += '<table class="data-table" style="margin-bottom:10px;"><thead><tr>';
      html += '<th class="left">Member</th>';
      if (!res.isEnvelope) {
        html += '<th>f\'xi (' + esc(forceU) + ')</th><th>f\'yi (' + esc(forceU) + ')</th><th>m\'zi (' + esc(momU) + ')</th>';
        html += '<th>f\'xj (' + esc(forceU) + ')</th><th>f\'yj (' + esc(forceU) + ')</th><th>m\'zj (' + esc(momU) + ')</th>';
      }
      html += '<th>M max</th><th>M min</th><th>V max</th><th>P max</th><th>P min</th>';
      html += '</tr></thead><tbody>';

      model.members.forEach(function (m) {
        const mr = res.memberResults[m.id];
        if (!mr) return;
        const ex = mr.extrema;
        const sel = m.id === selMemId ? ' selected-row' : '';
        html += '<tr class="clickable' + sel + '" data-pick-mem="' + m.id + '">';
        html += '<td class="left">M' + m.id + '</td>';
        if (!res.isEnvelope && mr.fLocal) {
          html += '<td>' + SUTUnits.format(mr.fLocal[0], 'force', uSys, 2) + '</td>';
          html += '<td>' + SUTUnits.format(mr.fLocal[1], 'force', uSys, 2) + '</td>';
          html += '<td>' + SUTUnits.format(mr.fLocal[2], 'moment', uSys, 2) + '</td>';
          html += '<td>' + SUTUnits.format(mr.fLocal[3], 'force', uSys, 2) + '</td>';
          html += '<td>' + SUTUnits.format(mr.fLocal[4], 'force', uSys, 2) + '</td>';
          html += '<td>' + SUTUnits.format(mr.fLocal[5], 'moment', uSys, 2) + '</td>';
        }
        html += '<td>' + SUTUnits.format(ex.Mmax.val, 'moment', uSys, 2) + '</td>';
        html += '<td>' + SUTUnits.format(ex.Mmin.val, 'moment', uSys, 2) + '</td>';
        const vPeak = Math.abs(ex.Vmax.val) >= Math.abs(ex.Vmin.val) ? ex.Vmax.val : ex.Vmin.val;
        html += '<td>' + SUTUnits.format(vPeak, 'force', uSys, 2) + '</td>';
        html += '<td>' + SUTUnits.format(ex.Pmax.val, 'force', uSys, 2) + '</td>';
        html += '<td>' + SUTUnits.format(ex.Pmin.val, 'force', uSys, 2) + '</td>';
        html += '</tr>';
      });
      html += '</tbody></table>';

      // Station values for selected member (sampled cleanly)
      const mrSel = res.memberResults[selMemId];
      if (mrSel && mrSel.stations) {
        html += '<div style="font-weight:700; font-size:11.5px; margin-bottom:4px;">Station Values for M' + selMemId + ' (' + mrSel.stations.length + ' stations)</div>';
        html += '<table class="data-table"><thead><tr>';
        html += '<th>x (' + esc(lenU) + ')</th><th>P (' + esc(forceU) + ')</th><th>V (' + esc(forceU) + ')</th><th>M (' + esc(momU) + ')</th>';
        if (!res.isEnvelope) {
          html += '<th>v_local (' + esc(dispU) + ')</th>';
        }
        html += '<th>&#x3B4;_total (' + esc(dispU) + ')</th>';
        html += '</tr></thead><tbody>';

        mrSel.stations.forEach(function (st, idx) {
          // Show every station if <= 40, or every 5th + discontinuities/endpoints
          const isEnd = idx === 0 || idx === mrSel.stations.length - 1;
          const isStep = idx > 0 && Math.abs(st.x - mrSel.stations[idx - 1].x) < 1e-8;
          if (mrSel.stations.length > 45 && !isEnd && !isStep && idx % 5 !== 0) return;
          html += '<tr>';
          html += '<td>' + SUTUnits.format(st.x, 'length', uSys, 3) + '</td>';
          html += '<td>' + SUTUnits.format(st.P, 'force', uSys, 2) + '</td>';
          html += '<td>' + SUTUnits.format(st.V, 'force', uSys, 2) + '</td>';
          html += '<td>' + SUTUnits.format(st.M, 'moment', uSys, 2) + '</td>';
          if (!res.isEnvelope) {
            html += '<td>' + SUTUnits.format(st.v, 'disp', uSys, 3) + '</td>';
          }
          html += '<td>' + SUTUnits.format(st.dispMag, 'disp', uSys, 3) + '</td>';
          html += '</tr>';
        });
        html += '</tbody></table>';
      }

      container.innerHTML = html;
      container.querySelector('#drawer-member-pick').addEventListener('change', function (e) {
        actions.setDrawerMember(Number(e.target.value));
      });
      container.querySelector('#drawer-export-csv').addEventListener('click', function () {
        actions.exportCSV();
      });
      container.querySelectorAll('[data-pick-mem]').forEach(function (tr) {
        tr.addEventListener('click', function () { actions.selectMember(Number(tr.getAttribute('data-pick-mem'))); });
      });
    }
  }

  function renderMatricesTab(container, state, actions) {
    const res = state.result;
    const uSys = state.unitSystem;
    const model = state.model;
    const matKind = state.matrixKind || 'kLocal';
    const unitMode = state.matrixUnitMode || 'active';

    const selMemId = state.selectedMembers.size === 1
      ? Array.from(state.selectedMembers)[0]
      : (state.drawerMemberId || (model.members[0] && model.members[0].id));

    let html = '<div class="drawer-toolbar">';
    html += '<label class="check-row" style="margin-right:6px;"><input type="checkbox" id="mat-show-dofs"' + (state.showDofs ? ' checked' : '') + '> Show Global DOFs on Canvas</label>';
    html += '<select id="mat-member-pick" class="st-select">';
    model.members.forEach(function (m) {
      html += '<option value="' + m.id + '"' + (m.id === selMemId ? ' selected' : '') + '>M' + m.id + ' (N' + m.startNodeId + '&#x2192;N' + m.endNodeId + ')</option>';
    });
    html += '</select>';

    const kinds = [
      { id: 'kLocal',    label: "[k'] Condensed" },
      { id: 'kLocalRaw', label: "[k'] Raw" },
      { id: 'T',         label: '[T] Transform' },
      { id: 'kGlobal',   label: '[k] Global' },
      { id: 'f0Local',   label: "{f'0} FEF" },
      { id: 'Kff',       label: '[Kff] Free' },
      { id: 'dofMap',    label: 'DOF Table' }
    ];
    html += '<div class="seg-group">';
    kinds.forEach(function (k) {
      html += '<button class="seg-btn ' + (matKind === k.id ? 'active' : '') + '" data-matkind="' + k.id + '">' + esc(k.label) + '</button>';
    });
    html += '</div>';

    html += '<button class="btn-sm" id="mat-unit-toggle">Matrix Units: ' + (unitMode === 'SI' ? 'SI (N, m, rad)' : SUTUnits.stiffnessMatrixLabel(uSys)) + '</button>';
    html += '</div>';

    const mr = res.memberResults && res.memberResults[selMemId];
    const mem = model.members.find(function (m) { return m.id === selMemId; });

    if (matKind === 'dofMap') {
      html += '<table class="data-table"><thead><tr>';
      html += '<th>Global DOF #</th><th class="left">Label</th><th class="left">Node</th><th class="left">Type</th><th class="left">Status</th><th>Free Index</th>';
      html += '</tr></thead><tbody>';
      (res.dofMeta || []).forEach(function (dm) {
        const status = dm.autoStabilized
          ? '<span class="badge">Auto-Stabilized Pin</span>'
          : (dm.restrained ? '<span class="badge err">Restrained</span>' : (dm.springK > 0 ? '<span class="badge">Spring</span>' : '<span class="badge ok">Free</span>'));
        html += '<tr>';
        html += '<td>' + dm.number + '</td>';
        html += '<td class="left">' + esc(dm.label) + '</td>';
        html += '<td class="left">N' + dm.nodeId + '</td>';
        html += '<td class="left">' + ['Trans X', 'Trans Y', 'Rot Z'][dm.localType] + '</td>';
        html += '<td class="left">' + status + '</td>';
        html += '<td>' + (dm.freeIndex >= 0 ? (dm.freeIndex + 1) : '—') + '</td>';
        html += '</tr>';
      });
      html += '</tbody></table>';
    } else if (matKind === 'Kff') {
      if (!res.Kff || res.Kff.length === 0) {
        html += '<div style="color:var(--text-muted)">No free DOFs in model.</div>';
      } else if (res.Kff.length > 36) {
        html += '<div style="color:var(--text-muted)">[Kff] is ' + res.Kff.length + '&times;' + res.Kff.length + ' (display capped at 36&times;36 for readability).</div>';
      } else {
        const labels = res.freeDofs.map(function (gd) { return '#' + (gd + 1) + ' (' + res.dofMeta[gd].label + ')'; });
        const dTypes = res.freeDofs.map(function (gd) { return res.dofMeta[gd].localType; });
        html += renderMatrixTable(res.Kff, labels, labels, dTypes, dTypes, uSys, unitMode, null);
      }
    } else if (mr && mem) {
      const localLabels = ["u'xi", "v'yi", "θ'zi", "u'xj", "v'yj", "θ'zj"];
      const globalLabels = mr.dofMap.map(function (gd) { return '#' + (gd + 1) + ' ' + res.dofMeta[gd].label; });
      const dTypes = [0, 1, 2, 0, 1, 2];
      const hl = [];
      if (mem.releaseStart) hl.push(2);
      if (mem.releaseEnd) hl.push(5);

      if (matKind === 'kLocal') {
        html += renderMatrixTable(mr.kLocal, localLabels, localLabels, dTypes, dTypes, uSys, unitMode, hl);
      } else if (matKind === 'kLocalRaw') {
        html += renderMatrixTable(mr.kLocalRaw, localLabels, localLabels, dTypes, dTypes, uSys, unitMode, hl);
      } else if (matKind === 'T') {
        html += renderMatrixTable(mr.T, localLabels, globalLabels, null, null, uSys, 'SI', null);
      } else if (matKind === 'kGlobal') {
        html += renderMatrixTable(mr.kGlobal, globalLabels, globalLabels, dTypes, dTypes, uSys, unitMode, null);
      } else if (matKind === 'f0Local') {
        html += '<table class="data-table matrix-table"><thead><tr><th class="left">Local DOF</th><th>{f\'0} Raw</th><th>{f\'0} Condensed</th><th>{f\'} Final End Force</th></tr></thead><tbody>';
        for (let i = 0; i < 6; i++) {
          const rRaw = unitMode === 'SI' ? mr.f0LocalRaw[i] : SUTUnits.scaleForceEntry(mr.f0LocalRaw[i], dTypes[i], uSys);
          const rCond = unitMode === 'SI' ? mr.f0Local[i] : SUTUnits.scaleForceEntry(mr.f0Local[i], dTypes[i], uSys);
          const rFin = mr.fLocal ? (unitMode === 'SI' ? mr.fLocal[i] : SUTUnits.scaleForceEntry(mr.fLocal[i], dTypes[i], uSys)) : 0;
          const hlCls = hl.indexOf(i) !== -1 ? ' released' : '';
          html += '<tr><th class="left' + hlCls + '">' + localLabels[i] + '</th>';
          html += '<td class="' + hlCls + '">' + SUTUnits.formatSmart(rRaw, 5) + '</td>';
          html += '<td class="' + hlCls + '">' + SUTUnits.formatSmart(rCond, 5) + '</td>';
          html += '<td class="' + hlCls + '">' + (mr.fLocal ? SUTUnits.formatSmart(rFin, 5) : '—') + '</td></tr>';
        }
        html += '</tbody></table>';
      }
    } else {
      html += '<div style="color:var(--text-muted)">Select or create a member to inspect its element matrices.</div>';
    }

    container.innerHTML = html;

    container.querySelector('#mat-show-dofs').addEventListener('change', function (e) {
      actions.setShowDofs(e.target.checked);
    });
    const mPick = container.querySelector('#mat-member-pick');
    if (mPick) {
      mPick.addEventListener('change', function (e) { actions.setDrawerMember(Number(e.target.value)); });
    }
    container.querySelectorAll('[data-matkind]').forEach(function (btn) {
      btn.addEventListener('click', function () { actions.setMatrixKind(btn.getAttribute('data-matkind')); });
    });
    container.querySelector('#mat-unit-toggle').addEventListener('click', function () {
      actions.toggleMatrixUnitMode();
    });
  }

  function renderTooltip(tooltipEl, hover, state, canvasWrapRect) {
    if (!hover) {
      tooltipEl.classList.add('hidden');
      return;
    }
    const uSys = state.unitSystem;
    const st = hover.station;
    const lenU = SUTUnits.unitLabel('length', uSys);
    const forceU = SUTUnits.unitLabel('force', uSys);
    const momU = SUTUnits.unitLabel('moment', uSys);
    const dispU = SUTUnits.unitLabel('disp', uSys);
    const isEnv = !!(state.result && state.result.isEnvelope);

    let html = '<div class="tt-head">M' + hover.member.id + ' @ x = ' + SUTUnits.format(hover.x, 'length', uSys, 3) + ' ' + esc(lenU) + '</div>';
    if (!isEnv) {
      html += '<div class="tt-row"><span class="tt-k">P (Axial):</span><span class="tt-v">' + SUTUnits.format(st.P, 'force', uSys, 2) + ' ' + esc(forceU) + '</span></div>';
      html += '<div class="tt-row"><span class="tt-k">V (Shear):</span><span class="tt-v">' + SUTUnits.format(st.V, 'force', uSys, 2) + ' ' + esc(forceU) + '</span></div>';
      html += '<div class="tt-row"><span class="tt-k">M (Moment):</span><span class="tt-v">' + SUTUnits.format(st.M, 'moment', uSys, 2) + ' ' + esc(momU) + '</span></div>';
      html += '<div class="tt-row"><span class="tt-k">&#x3B4; (Defl.):</span><span class="tt-v">' + SUTUnits.format(st.dispMag, 'disp', uSys, 3) + ' ' + esc(dispU) + '</span></div>';
    } else {
      html += '<div class="tt-row"><span class="tt-k">M max/min:</span><span class="tt-v">' + SUTUnits.format(st.Mmax, 'moment', uSys, 1) + ' / ' + SUTUnits.format(st.Mmin, 'moment', uSys, 1) + ' ' + esc(momU) + '</span></div>';
      html += '<div class="tt-row"><span class="tt-k">V max/min:</span><span class="tt-v">' + SUTUnits.format(st.Vmax, 'force', uSys, 1) + ' / ' + SUTUnits.format(st.Vmin, 'force', uSys, 1) + ' ' + esc(forceU) + '</span></div>';
      html += '<div class="tt-row"><span class="tt-k">P max/min:</span><span class="tt-v">' + SUTUnits.format(st.Pmax, 'force', uSys, 1) + ' / ' + SUTUnits.format(st.Pmin, 'force', uSys, 1) + ' ' + esc(forceU) + '</span></div>';
      html += '<div class="tt-row"><span class="tt-k">Max &#x3B4;:</span><span class="tt-v">' + SUTUnits.format(st.dispMax, 'disp', uSys, 3) + ' ' + esc(dispU) + ' (' + esc(st.dispMaxCase) + ')</span></div>';
    }

    tooltipEl.innerHTML = html;
    tooltipEl.classList.remove('hidden');

    const pad = 14;
    const tw = tooltipEl.offsetWidth || 190;
    const th = tooltipEl.offsetHeight || 100;
    let left = hover.curveScr.x + 16;
    let top = hover.curveScr.y - th * 0.5;
    if (left + tw > canvasWrapRect.width - pad) left = hover.curveScr.x - tw - 16;
    if (left < pad) left = pad;
    if (top < pad) top = pad;
    if (top + th > canvasWrapRect.height - pad) top = canvasWrapRect.height - th - pad;
    tooltipEl.style.left = left + 'px';
    tooltipEl.style.top = top + 'px';
  }

  function downloadText(filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportJSON(model) {
    const payload = {
      app: 'SUTstructor2D',
      version: 1,
      units: 'SI',
      model: model
    };
    downloadText('sutstructor_model.sut.json', JSON.stringify(payload, null, 2), 'application/json');
  }

  function exportCSV(model, res, uSys) {
    if (!res || !res.ok) return;
    const forceU = SUTUnits.unitLabel('force', uSys);
    const momU = SUTUnits.unitLabel('moment', uSys);
    const dispU = SUTUnits.unitLabel('disp', uSys);
    const lenU = SUTUnits.unitLabel('length', uSys);

    const lines = [];
    lines.push('NODAL DISPLACEMENTS & REACTIONS');
    lines.push(['Node', 'X(' + lenU + ')', 'Y(' + lenU + ')', 'Support', 'dX(' + dispU + ')', 'dY(' + dispU + ')', 'Rz(rad)', 'RX(' + forceU + ')', 'RY(' + forceU + ')', 'MZ(' + momU + ')'].join(','));
    model.nodes.forEach(function (n) {
      const nr = res.nodeResults[n.id];
      lines.push([
        'N' + n.id,
        SUTUnits.format(n.x, 'length', uSys, 4),
        SUTUnits.format(n.y, 'length', uSys, 4),
        supportLabel(n.support),
        SUTUnits.format(nr.dx, 'disp', uSys, 5),
        SUTUnits.format(nr.dy, 'disp', uSys, 5),
        nr.rz.toExponential(5),
        SUTUnits.format(nr.rx, 'force', uSys, 3),
        SUTUnits.format(nr.ry, 'force', uSys, 3),
        SUTUnits.format(nr.mz, 'moment', uSys, 3)
      ].join(','));
    });

    lines.push('');
    lines.push('MEMBER STATION VALUES');
    lines.push(['Member', 'x(' + lenU + ')', 'P(' + forceU + ')', 'V(' + forceU + ')', 'M(' + momU + ')', 'Disp(' + dispU + ')'].join(','));
    model.members.forEach(function (m) {
      const mr = res.memberResults[m.id];
      if (!mr) return;
      mr.stations.forEach(function (st) {
        lines.push([
          'M' + m.id,
          SUTUnits.format(st.x, 'length', uSys, 4),
          SUTUnits.format(st.P, 'force', uSys, 3),
          SUTUnits.format(st.V, 'force', uSys, 3),
          SUTUnits.format(st.M, 'moment', uSys, 3),
          SUTUnits.format(st.dispMag, 'disp', uSys, 4)
        ].join(','));
      });
    });

    downloadText('sutstructor_results.csv', lines.join('\n'), 'text/csv');
  }

  root.SUTUI = {
    renderInspector: renderInspector,
    renderDrawer: renderDrawer,
    renderTooltip: renderTooltip,
    exportJSON: exportJSON,
    exportCSV: exportCSV
  };
}(typeof self !== 'undefined' ? self : this));

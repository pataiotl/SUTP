# SUTstructor 2D — Structural Analysis & Modeling

A high-precision, zero-dependency, browser-based **2D Structural Analysis & Modeling** application inspired by **SUTstructor (Suranaree University of Technology Structural Mentor)**.

Built with modular HTML5, CSS3, and ES6+ Vanilla JavaScript using clean UMD/global scripts—double-click `index.html` directly over `file://` or host as static files with **zero build step, zero server, and zero CORS friction**.

---

## Key Features

### 1. Exact 2D Direct Stiffness Method Engine (`solver.js`)
- **2D Euler–Bernoulli Frame & Truss Analysis:** Solves arbitrary planar frames, continuous beams, gable frames, arches, and pin-jointed trusses in canonical SI base units (`m`, `N`, `N·m`, `Pa`, `m²`, `m⁴`, `rad`).
- **4-Point Gauss–Legendre Fixed-End Forces `{f'₀}`:** Integrates partial or full trapezoidal distributed loads against exact linear axial and Hermite cubic flexural shape functions, plus exact nodal evaluations for member point loads and concentrated moments.
- **Load Directions:** Supports **Global (`GX`, `GY`)**, **Local (`Lx`, `Ly`)**, and **Projected Gravity (`GY-Proj`)** ($w_{\text{actual}} = w_{\text{proj}} |\cos\alpha|$) plus global nodal loads $(F_X, F_Y, M_Z)$.
- **End Releases & Pin-Joint Stabilization:** Algebraic static condensation eliminates released start/end rotational DOFs ($r \in \{2, 5\}$) from both $[k']$ and $\{f'_0\}$. Automatically detects pure pin joints in trusses to stabilize free rotational DOFs while rejecting invalid nodal moments applied directly to pin mechanisms.
- **Supports & Elastic Springs:** `Free`, `Pin`, `Roller-X`, `Roller-Y`, `Fixed`, and elastic `Spring` supports $(k_x, k_y, k_\theta)$. Solves $[K_{ff}]\{U_f\} = \{F_f\} - \{F_{0,f}\}$ via Gaussian elimination with scaled partial pivoting and clean mechanism detection.
- **Exact Internal Diagrams & Deflected Shape:** Computes $P(x), V(x), M(x)$ by exact equilibrium integration across $N = 100$ uniform stations plus discontinuity pairs ($a^-/a^+$) and bisected zero-shear roots, and integrates $\int M/EI$ and $\int P/EA$ via 3-point Gauss–Legendre quadrature with exact nodal boundary enforcement.

### 2. Interactive CAD Canvas (`canvas.js`, `app.js`)
- **Engineering Grid & Theme:** Adaptive metric/imperial grid with Light (default) and Dark CAD themes, cursor-centered wheel zoom, middle-drag / `Space`+drag pan, and Zoom Extents (`F`).
- **Smart Snapping & T-Junction Auto-Split:** Snaps to nodes, member midpoints, member interiors, and grid intersections. Placing a node or drawing a member onto an existing member's interior automatically splits the target member into two connected segments while preserving sections, outer hinges, and exact partial/point loads.
- **Window vs. Crossing Selection:** Dragging left-to-right selects elements wholly inside (solid blue box); dragging right-to-left selects anything intersected (dashed green box).
- **Interactive Diagram Crosshair:** Hovering along any member in `δ`, `M`, `V`, or `P` mode displays a live crosshair tooltip with exact $(x, P, V, M, \delta)$ values, per-span `Max / Min` peak labels, and a **Tension Side** vs. **Positive Up** bending moment plotting toggle.

### 3. Engineering Workflow, Matrix Inspector & File I/O (`ui.js`, `sections.js`, `units.js`)
- **Live Unit Conversion:** Switch seamlessly between `kN, m`, `tonf, m`, `kgf, cm`, and `kip, ft` with strict SI internal storage and symmetric stiffness-matrix scaling.
- **Section Library & Calculators:**
  - **Direct $(E, A, I)$** custom input
  - **Rectangular RC** quick calculator ($b, h, f'_c \implies E_c = 4700\sqrt{f'_c}\text{ MPa}$, $A = bh$, $I = bh^3/12$)
  - **Standard Steel H-Beams & Truss Profiles** (`H-150x150x7x10` through `H-500x200x10x16`, `SHS-100x100x6`, `2L-75x75x6`)
- **Load Cases & Combinations:** `Case 1 (Dead)`, `Case 2 (Live)`, `Case 3 (Wind)`, `Comb 1: 1.2D + 1.6L`, and `Envelope (Max/Min)`.
- **Collapsible Intermediate Results & Matrix Inspector Drawer:**
  - **DOF Map & Matrices:** Toggle global DOF numbers on the canvas and inspect $[k']_{\text{raw}}$, $[k']_{\text{condensed}}$, $[T]$, $[k]_{\text{global}}$, $\{f'_0\}$, $[K_{ff}]$, and the DOF table in active or SI units.
  - **Nodal Displacements** ($\Delta_X, \Delta_Y, \theta_Z$)
  - **Support Reactions** ($R_X, R_Y, M_Z$ with global equilibrium residual check $\sum F_X, \sum F_Y, \sum M_Z$)
  - **Member End Forces & Station Tables**
- **Templates & Export:** Preloaded **2D Portal Frame** on startup, plus **Continuous Beam**, **Inclined Gable Frame**, **2D Pratt Truss**, and **Blank Canvas** templates; JSON Save/Open (`.sut.json`) and CSV results export.

---

## Quick Start

### Option 1: Open Directly (Zero Server)
Double-click `index.html` to open it directly in any modern browser (`file://` protocol).

### Option 2: Serve Locally
```bash
python -m http.server 8000
```
Then navigate to `http://localhost:8000/index.html`.

---

## Verification & Automated Tests

Run the automated verification suite with Node.js (zero external packages required):

```bash
node test_solver.js
```

`test_solver.js` verifies **156 assertions (`0` failed)** within `< 0.01%` error against analytical benchmarks and edge cases:
1. **Fixed-Fixed Beam** ($L = 6\text{ m}$, $w = 10\text{ kN/m}$): Reactions, hogging/sagging moments, midspan deflection $\frac{wL^4}{384EI}$, and equilibrium.
2. **Propped Cantilever** (via static condensation of end hinge): $M(0^+) = -45\text{ kN}\cdot\text{m}$, $M(L^-) = 0$, $M_{\max}(3.75) = +25.3125\text{ kN}\cdot\text{m}$, and $\delta(3.0) = -\frac{wL^4}{192EI}$.
3. **Partial Trapezoidal Load on Simply Supported Beam:** 4-point Gauss quadrature FEFs and zero-shear bisection for $M_{\max}$.
4. **Inclined Gable Member** under Global `GY` and `GY-Proj` distributed loads.
5. **2D Pratt Truss** (all ends hinged): Auto-stabilization of free rotational DOFs and exact axial bar forces.
6. **Point Moment Jumps, Elastic Springs, Mechanism Detection & Unit Scaling Symmetry** across all 4 unit systems.
7. **All 4 Templates** (`portal`, `continuous`, `gable`, `pratt`) across all 5 load views (`DL`, `LL`, `WL`, `COMB1`, `ENVELOPE`).
8. **T-Junction Auto-Split Equivalence:** Confirms identical reactions, moments, and deflections before and after splitting loaded members.
9. **Engine Audit Regression Suite:** Slender propped cantilever condensation ($I = 10^{-14}\text{ m}^4$), omitted `w2` under `COMB1`, envelope station interpolation, pin-joint $M_Z$ rejection, swapped $a > b$ intervals, sign-changing trapezoids, reversed member orientation, and 3-hinged arch equilibrium.

---

## Coordinate Systems & Sign Conventions

| Quantity | Convention |
| :--- | :--- |
| **Global Axes** | $+X$ right, $+Y$ up, $+\theta_Z$ counter-clockwise (CCW) |
| **Local Member Axes** | $x'$ from Start Node $i$ to End Node $j$; $y'$ is $90^\circ$ CCW from $x'$ |
| **Axial Force $P(x)$** | $P(0^-) = -f'_{x,i}$ — **Tension positive**, Compression negative |
| **Shear Force $V(x)$** | $V(0^-) = +f'_{y,i}$ — Upward force on left face positive |
| **Bending Moment $M(x)$** | $M(0^-) = -m'_{z,i}$, $M(L^-) = +m'_{z,j}$ — **Sagging (bottom-fiber tension) positive** |

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `V` | Select / Window & Crossing Box |
| `N` | Place Node (auto-splits members on interior snap) |
| `M` | Draw Member (continuous chaining; right-click or `Esc` to finish) |
| `S` | Assign Support |
| `H` | Toggle Member End Hinge |
| `L` | Quick Apply Load |
| `F` | Zoom Extents |
| `1` – `5` | Switch Diagram Mode (`Model`, `δ`, `M`, `V`, `P`) |
| `Space` + Drag | Pan Canvas |
| `Delete` / `Backspace` | Delete Selected Nodes / Members |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |

---

## Project Structure

```text
.
├── index.html       # Application shell & zero-CORS UMD script loader
├── styles.css       # Light/Dark CAD theme & responsive workspace layout
├── units.js         # Canonical SI <-> (kN,m | tonf,m | kgf,cm | kip,ft) conversions
├── sections.js      # Steel H-beam/truss catalog & ACI rectangular RC calculator
├── solver.js        # 2D DSM solver, Gauss quadrature, condensation & integration
├── canvas.js        # High-DPI CAD renderer, smart snapping & interactive diagrams
├── ui.js            # Properties Inspector, Matrix Inspector Drawer & JSON/CSV I/O
├── app.js           # State store, T-junction auto-split, templates & interactions
└── test_solver.js   # Automated analytical benchmark & regression suite
```

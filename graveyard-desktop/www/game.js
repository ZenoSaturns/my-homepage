(() => {
  "use strict";

  const TILE = 16;
  const COLS = 24;
  const ROWS = 16;
  const SCALE = 2;
  const W = COLS * TILE * SCALE;
  const H = ROWS * TILE * SCALE;

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  canvas.width = W;
  canvas.height = H;
  ctx.imageSmoothingEnabled = false;

  const overlay = document.getElementById("overlay");
  const panel = document.getElementById("panel");
  const objectivesEl = document.getElementById("objectives");
  const inventoryEl = document.getElementById("inventory");

  const COLORS = {
    grassA: "#1f3a2c",
    grassB: "#234433",
    path: "#3a3428",
    pathEdge: "#2c271e",
    dirt: "#4a3a2c",
    dirtDark: "#32261c",
    stone: "#6e7668",
    stoneDark: "#4a5248",
    stoneLite: "#9aa394",
    wood: "#5a4030",
    woodDark: "#3a2a20",
    moss: "#3f6b4a",
    herb: "#5d9a4a",
    herbDark: "#3a6a32",
    bone: "#d8cdb4",
    shroud: "#c8c0a8",
    lantern: "#e8a84a",
    lanternGlow: "rgba(232,168,74,0.22)",
    fog: "rgba(155,181,168,0.08)",
    player: "#c4a35a",
    cloak: "#2a3a48",
    skin: "#c9a07a",
    corpse: "#7a8a7a",
    blood: "#6a3030",
    night: "rgba(8,16,14,0.18)",
    ui: "#e6efe8",
  };

  // Tile codes: 0 grass, 1 path, 2 fence, 3 tree, 4 stone
  const map = [
    "222222222222222222222222",
    "2......................2",
    "2..TTT......P..........2",
    "2..T..G.G...P....H.H...2",
    "2.......G...P..........2",
    "2...........P....WWW...2",
    "2..G.G......PPPPPPPPP..2",
    "2...........P....W.....2",
    "2.....PPP...P..........2",
    "2.....P.B...P.....C....2",
    "2.....P.....P..........2",
    "2.....PPPPPPP....TTT...2",
    "2...............T.T....2",
    "2..H...................2",
    "2......................2",
    "222222222222222222222222",
  ];

  const keys = Object.create(null);
  let interactPressed = false;
  let interactLatch = false;

  const state = {
    phase: "title", // title | play | win | message
    time: 0,
    message: null,
    player: { x: 11.5, y: 12.5, facing: 0, digProgress: 0 },
    inventory: { bones: 0, herbs: 0, coins: 0, shroud: 0 },
    dugCount: 0,
    buried: false,
    crafted: false,
    herbsPicked: 0,
    particles: [],
    floatTexts: [],
    fogSeeds: [],
    lanterns: [
      { x: 4.5, y: 4.5 },
      { x: 18.5, y: 5.5 },
      { x: 12.5, y: 10.5 },
      { x: 7.5, y: 13.5 },
    ],
    graves: [],
    herbs: [],
    workshop: null,
    plot: null,
    corpse: null,
  };

  function parseMap() {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const ch = map[y][x];
        if (ch === "G") {
          state.graves.push({
            x: x + 0.5,
            y: y + 0.5,
            dug: false,
            looted: false,
            digging: 0,
          });
        } else if (ch === "H") {
          state.herbs.push({ x: x + 0.5, y: y + 0.5, taken: false });
        } else if (ch === "W" && !state.workshop) {
          state.workshop = { x: x + 1, y: y + 0.5 };
        } else if (ch === "B") {
          state.plot = { x: x + 0.5, y: y + 0.5, filled: false };
        } else if (ch === "C") {
          state.corpse = { x: x + 0.5, y: y + 0.5, taken: false };
        }
      }
    }
    for (let i = 0; i < 28; i++) {
      state.fogSeeds.push({
        x: Math.random() * COLS,
        y: Math.random() * ROWS,
        r: 1.2 + Math.random() * 2.4,
        sp: 0.08 + Math.random() * 0.15,
        ph: Math.random() * Math.PI * 2,
      });
    }
  }

  function tileAt(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return "2";
    return map[ty][tx];
  }

  function isSolid(tx, ty) {
    const t = tileAt(tx, ty);
    return t === "2" || t === "T" || t === "W";
  }

  function near(a, b, r = 1.25) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return dx * dx + dy * dy <= r * r;
  }

  function addFloat(x, y, text, color = COLORS.ui) {
    state.floatTexts.push({ x, y, text, color, life: 1.2 });
  }

  function burst(x, y, color, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.4 + Math.random() * 1.2;
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 0.5,
        life: 0.5 + Math.random() * 0.5,
        color,
        size: 1 + Math.random() * 2,
      });
    }
  }

  function showMessage(title, body, actions) {
    state.phase = "message";
    overlay.hidden = false;
    panel.innerHTML = "";
    const h = document.createElement("h2");
    h.textContent = title;
    panel.appendChild(h);
    const p = document.createElement("p");
    p.textContent = body;
    panel.appendChild(p);
    const row = document.createElement("div");
    row.className = "actions";
    for (const act of actions) {
      const btn = document.createElement("button");
      btn.textContent = act.label;
      if (act.ghost) btn.className = "ghost";
      btn.addEventListener("click", () => {
        overlay.hidden = true;
        state.phase = act.next || "play";
        if (act.fn) act.fn();
      });
      row.appendChild(btn);
    }
    panel.appendChild(row);
  }

  function showTitle() {
    state.phase = "title";
    overlay.hidden = false;
    panel.innerHTML = `
      <h2>安息之夜</h2>
      <p>教堂钟声前，你要把一具遗体妥善入土。</p>
      <p>挖开旧坟取得骸骨，采些墓地药草，在工作台缝制殓布，再把遗体葬入空坟坑。</p>
      <div class="actions">
        <button id="startBtn">开始守夜</button>
      </div>
    `;
    document.getElementById("startBtn").addEventListener("click", () => {
      overlay.hidden = true;
      state.phase = "play";
    });
  }

  function showWin() {
    state.phase = "win";
    overlay.hidden = false;
    panel.innerHTML = `
      <h2>入土为安</h2>
      <p>你完成了今夜的职责。旧坟翻新，药草入殓，亡者安息。</p>
      <p>骸骨 ${state.inventory.bones} · 药草 ${state.inventory.herbs} · 硬币 ${state.inventory.coins}</p>
      <div class="actions">
        <button id="replayBtn">再守一夜</button>
        <button class="ghost" id="homeBtn">退出</button>
      </div>
    `;
    document.getElementById("replayBtn").addEventListener("click", resetGame);
    document.getElementById("homeBtn").addEventListener("click", () => {
      // Desktop build: close the window; browser build falls back to restart.
      if (typeof window.close === "function") window.close();
      resetGame();
    });
  }

  function resetGame() {
    state.time = 0;
    state.player = { x: 11.5, y: 12.5, facing: 0, digProgress: 0 };
    state.inventory = { bones: 0, herbs: 0, coins: 0, shroud: 0 };
    state.dugCount = 0;
    state.buried = false;
    state.crafted = false;
    state.herbsPicked = 0;
    state.particles = [];
    state.floatTexts = [];
    state.graves = [];
    state.herbs = [];
    state.workshop = null;
    state.plot = null;
    state.corpse = null;
    parseMap();
    updateHud();
    showTitle();
  }

  function updateHud() {
    const steps = [
      {
        id: "dig",
        text: `挖开旧坟 (${Math.min(state.dugCount, 2)}/2)`,
        done: state.dugCount >= 2,
      },
      {
        id: "herb",
        text: `采集药草 (${Math.min(state.herbsPicked, 2)}/2)`,
        done: state.herbsPicked >= 2,
      },
      {
        id: "craft",
        text: "工作台缝制殓布",
        done: state.crafted || state.inventory.shroud > 0,
      },
      {
        id: "body",
        text: "取走推车上的遗体",
        done: state.corpse && state.corpse.taken,
      },
      {
        id: "bury",
        text: "用殓布安葬遗体",
        done: state.buried,
      },
    ];

    let foundCurrent = false;
    objectivesEl.innerHTML = "";
    for (const s of steps) {
      const li = document.createElement("li");
      li.textContent = s.text;
      if (s.done) li.className = "done";
      else if (!foundCurrent) {
        li.className = "current";
        foundCurrent = true;
      }
      objectivesEl.appendChild(li);
    }

    const items = [
      ["骸骨", state.inventory.bones],
      ["药草", state.inventory.herbs],
      ["硬币", state.inventory.coins],
      ["殓布", state.inventory.shroud],
    ];
    inventoryEl.innerHTML = "";
    for (const [name, qty] of items) {
      const li = document.createElement("li");
      li.innerHTML = `<span>${name}</span><span class="qty">×${qty}</span>`;
      inventoryEl.appendChild(li);
    }
  }

  function tryInteract() {
    const p = state.player;

    for (const g of state.graves) {
      if (near(p, g, 1.35)) {
        if (!g.dug) {
          g.digging += 1;
          burst(g.x, g.y - 0.2, COLORS.dirt, 5);
          addFloat(g.x, g.y - 0.6, "挖掘…", COLORS.bone);
          if (g.digging >= 3) {
            g.dug = true;
            g.looted = true;
            state.dugCount += 1;
            state.inventory.bones += 1;
            state.inventory.coins += 1 + (Math.random() > 0.5 ? 1 : 0);
            burst(g.x, g.y, COLORS.bone, 12);
            addFloat(g.x, g.y - 0.8, "+骸骨 +硬币", COLORS.lantern);
            updateHud();
          }
        } else {
          addFloat(g.x, g.y - 0.6, "已经挖过了", COLORS.muted || "#9bb5a8");
        }
        return;
      }
    }

    for (const h of state.herbs) {
      if (!h.taken && near(p, h, 1.2)) {
        h.taken = true;
        state.inventory.herbs += 1;
        state.herbsPicked += 1;
        burst(h.x, h.y, COLORS.herb, 10);
        addFloat(h.x, h.y - 0.6, "+药草", COLORS.herb);
        updateHud();
        return;
      }
    }

    if (state.workshop && near(p, state.workshop, 1.55)) {
      if (state.inventory.shroud > 0 || state.crafted) {
        showMessage("工作台", "殓布已经缝好了。去推车取遗体，再送到空坟坑安葬。", [
          { label: "好", next: "play" },
        ]);
        return;
      }
      if (state.inventory.bones >= 1 && state.inventory.herbs >= 2) {
        state.inventory.bones -= 1;
        state.inventory.herbs -= 2;
        state.inventory.shroud += 1;
        state.crafted = true;
        burst(state.workshop.x, state.workshop.y, COLORS.shroud, 14);
        addFloat(state.workshop.x, state.workshop.y - 0.8, "制成殓布！", COLORS.lantern);
        updateHud();
        showMessage("缝制完成", "你用骸骨与药草缝好了殓布。去推车旁抬起遗体吧。", [
          { label: "继续", next: "play" },
        ]);
      } else {
        showMessage(
          "工作台",
          `缝制殓布需要：骸骨×1、药草×2。当前：骸骨 ${state.inventory.bones}，药草 ${state.inventory.herbs}。`,
          [{ label: "回去收集", next: "play" }]
        );
      }
      return;
    }

    if (state.corpse && !state.corpse.taken && near(p, state.corpse, 1.3)) {
      if (state.inventory.shroud < 1) {
        showMessage("遗体推车", "还没有殓布。先去工作台缝制殓布。", [
          { label: "明白", next: "play" },
        ]);
        return;
      }
      state.corpse.taken = true;
      addFloat(state.corpse.x, state.corpse.y - 0.6, "抬起遗体", COLORS.bone);
      updateHud();
      return;
    }

    if (state.plot && near(p, state.plot, 1.35)) {
      if (state.plot.filled) {
        addFloat(state.plot.x, state.plot.y - 0.5, "安息于此", COLORS.lantern);
        return;
      }
      if (!state.corpse.taken) {
        showMessage("空坟坑", "这里等着安葬。先准备殓布并抬来遗体。", [
          { label: "好", next: "play" },
        ]);
        return;
      }
      if (state.inventory.shroud < 1) {
        showMessage("空坟坑", "需要殓布才能体面下葬。", [{ label: "好", next: "play" }]);
        return;
      }
      state.inventory.shroud -= 1;
      state.plot.filled = true;
      state.buried = true;
      burst(state.plot.x, state.plot.y, COLORS.dirt, 16);
      burst(state.plot.x, state.plot.y - 0.3, COLORS.lantern, 10);
      updateHud();
      setTimeout(showWin, 500);
      return;
    }

    addFloat(p.x, p.y - 0.7, "……", "#9bb5a8");
  }

  function update(dt) {
    if (state.phase !== "play") {
      // still animate atmosphere lightly
      state.time += dt;
      for (const f of state.fogSeeds) f.ph += dt * f.sp;
      return;
    }

    state.time += dt;

    const p = state.player;
    let mx = 0;
    let my = 0;
    if (keys["ArrowLeft"] || keys["a"] || keys["A"]) mx -= 1;
    if (keys["ArrowRight"] || keys["d"] || keys["D"]) mx += 1;
    if (keys["ArrowUp"] || keys["w"] || keys["W"]) my -= 1;
    if (keys["ArrowDown"] || keys["s"] || keys["S"]) my += 1;

    if (mx || my) {
      const len = Math.hypot(mx, my) || 1;
      const speed = 2.6;
      const nx = p.x + (mx / len) * speed * dt;
      const ny = p.y + (my / len) * speed * dt;
      if (!collides(nx, p.y)) p.x = nx;
      if (!collides(p.x, ny)) p.y = ny;
      if (Math.abs(mx) > Math.abs(my)) p.facing = mx > 0 ? 1 : 3;
      else p.facing = my > 0 ? 2 : 0;
    }

    if (interactPressed && !interactLatch) {
      interactLatch = true;
      tryInteract();
    }
    if (!interactPressed) interactLatch = false;

    for (const part of state.particles) {
      part.life -= dt;
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vy += 2.5 * dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);

    for (const ft of state.floatTexts) {
      ft.life -= dt;
      ft.y -= dt * 0.6;
    }
    state.floatTexts = state.floatTexts.filter((f) => f.life > 0);

    for (const f of state.fogSeeds) {
      f.ph += dt * f.sp;
      f.x += Math.sin(f.ph) * 0.15 * dt;
      if (f.x < -2) f.x = COLS + 1;
      if (f.x > COLS + 2) f.x = -1;
    }
  }

  function collides(x, y) {
    const r = 0.28;
    const points = [
      [x - r, y - r],
      [x + r, y - r],
      [x - r, y + r],
      [x + r, y + r],
    ];
    for (const [px, py] of points) {
      if (isSolid(Math.floor(px), Math.floor(py))) return true;
    }
    return false;
  }

  function px(x) {
    return Math.floor(x * TILE * SCALE);
  }
  function py(y) {
    return Math.floor(y * TILE * SCALE);
  }
  function fill(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(px(x), py(y), Math.ceil(w * TILE * SCALE), Math.ceil(h * TILE * SCALE));
  }
  function pixel(x, y, color) {
    ctx.fillStyle = color;
    ctx.fillRect(px(x), py(y), SCALE, SCALE);
  }

  function drawTile(tx, ty, ch) {
    const checker = (tx + ty) % 2 === 0;
    fill(tx, ty, 1, 1, checker ? COLORS.grassA : COLORS.grassB);

    if (ch === "P") {
      fill(tx + 0.1, ty + 0.1, 0.8, 0.8, COLORS.path);
      fill(tx + 0.15, ty + 0.15, 0.2, 0.15, COLORS.pathEdge);
    }
    if (ch === "2") {
      fill(tx, ty, 1, 1, COLORS.stoneDark);
      fill(tx + 0.1, ty + 0.15, 0.8, 0.55, COLORS.stone);
      fill(tx + 0.2, ty + 0.25, 0.15, 0.15, COLORS.stoneLite);
      fill(tx + 0.55, ty + 0.35, 0.2, 0.1, COLORS.moss);
    }
  }

  function drawTree(x, y) {
    fill(x - 0.12, y - 0.05, 0.24, 0.45, COLORS.woodDark);
    fill(x - 0.45, y - 0.75, 0.9, 0.7, "#1e3a28");
    fill(x - 0.3, y - 0.95, 0.6, 0.45, "#2a5138");
    fill(x - 0.15, y - 0.7, 0.2, 0.15, "#4a7a55");
  }

  function drawGrave(g) {
    const x = g.x;
    const y = g.y;
    if (g.dug) {
      fill(x - 0.4, y - 0.15, 0.8, 0.55, COLORS.dirtDark);
      fill(x - 0.35, y - 0.1, 0.7, 0.4, COLORS.dirt);
      fill(x - 0.15, y + 0.05, 0.12, 0.08, COLORS.bone);
      fill(x + 0.05, y, 0.1, 0.08, COLORS.bone);
    } else {
      fill(x - 0.35, y - 0.05, 0.7, 0.35, COLORS.dirtDark);
      fill(x - 0.22, y - 0.55, 0.44, 0.55, COLORS.stone);
      fill(x - 0.15, y - 0.7, 0.3, 0.2, COLORS.stoneLite);
      fill(x - 0.08, y - 0.4, 0.16, 0.18, COLORS.stoneDark);
      if (g.digging > 0) {
        fill(x - 0.3, y + 0.1, 0.2 * g.digging, 0.08, COLORS.dirt);
      }
    }
  }

  function drawHerb(h) {
    if (h.taken) return;
    fill(h.x - 0.18, h.y - 0.05, 0.12, 0.25, COLORS.herbDark);
    fill(h.x + 0.05, h.y - 0.08, 0.12, 0.28, COLORS.herb);
    fill(h.x - 0.22, h.y - 0.2, 0.18, 0.12, COLORS.herb);
    fill(h.x + 0.02, h.y - 0.25, 0.2, 0.12, "#7cbc55");
  }

  function drawWorkshop(w) {
    fill(w.x - 0.9, w.y - 0.55, 1.8, 1.1, COLORS.woodDark);
    fill(w.x - 0.8, w.y - 0.45, 1.6, 0.85, COLORS.wood);
    fill(w.x - 0.55, w.y - 0.25, 1.1, 0.35, COLORS.pathEdge);
    fill(w.x - 0.2, w.y - 0.7, 0.15, 0.25, COLORS.stone);
    // hanging lantern
    const flicker = 0.85 + Math.sin(state.time * 7) * 0.15;
    ctx.fillStyle = `rgba(232,168,74,${0.2 * flicker})`;
    ctx.beginPath();
    ctx.arc(px(w.x + 0.55), py(w.y - 0.35), 18 * SCALE * 0.35, 0, Math.PI * 2);
    ctx.fill();
    fill(w.x + 0.48, w.y - 0.45, 0.14, 0.18, COLORS.lantern);
  }

  function drawPlot(plot) {
    fill(plot.x - 0.45, plot.y - 0.2, 0.9, 0.6, COLORS.dirtDark);
    if (plot.filled) {
      fill(plot.x - 0.4, plot.y - 0.15, 0.8, 0.45, COLORS.dirt);
      fill(plot.x - 0.2, plot.y - 0.55, 0.4, 0.5, COLORS.stone);
      fill(plot.x - 0.12, plot.y - 0.68, 0.24, 0.18, COLORS.stoneLite);
      fill(plot.x - 0.25, plot.y - 0.1, 0.5, 0.08, COLORS.moss);
    } else {
      fill(plot.x - 0.35, plot.y - 0.1, 0.7, 0.4, "#2a2018");
      // dashed edge hint
      ctx.strokeStyle = "rgba(196,163,90,0.45)";
      ctx.lineWidth = SCALE;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(px(plot.x - 0.4), py(plot.y - 0.15), 0.8 * TILE * SCALE, 0.45 * TILE * SCALE);
      ctx.setLineDash([]);
    }
  }

  function drawCorpse(c) {
    if (c.taken) {
      // empty cart
      fill(c.x - 0.45, c.y - 0.1, 0.9, 0.35, COLORS.woodDark);
      fill(c.x - 0.4, c.y - 0.05, 0.8, 0.22, COLORS.wood);
      return;
    }
    fill(c.x - 0.5, c.y - 0.15, 1.0, 0.4, COLORS.woodDark);
    fill(c.x - 0.45, c.y - 0.08, 0.9, 0.25, COLORS.wood);
    fill(c.x - 0.35, c.y - 0.28, 0.7, 0.28, COLORS.corpse);
    fill(c.x - 0.28, c.y - 0.35, 0.22, 0.16, COLORS.skin);
    fill(c.x + 0.05, c.y - 0.22, 0.28, 0.12, COLORS.shroud);
  }

  function drawPlayer(p) {
    const bob = Math.sin(state.time * 8) * 0.03;
    const x = p.x;
    const y = p.y + bob;
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(px(p.x), py(p.y + 0.28), 5 * SCALE, 2.2 * SCALE, 0, 0, Math.PI * 2);
    ctx.fill();
    // cloak
    fill(x - 0.22, y - 0.15, 0.44, 0.4, COLORS.cloak);
    // body
    fill(x - 0.16, y - 0.1, 0.32, 0.32, COLORS.player);
    // head
    fill(x - 0.12, y - 0.32, 0.24, 0.22, COLORS.skin);
    // hat
    fill(x - 0.16, y - 0.4, 0.32, 0.12, COLORS.woodDark);
    fill(x - 0.2, y - 0.32, 0.4, 0.06, COLORS.wood);
    // shovel hint when facing
    if (p.facing === 1) fill(x + 0.18, y - 0.05, 0.28, 0.06, COLORS.stoneLite);
    if (p.facing === 3) fill(x - 0.46, y - 0.05, 0.28, 0.06, COLORS.stoneLite);
    if (p.facing === 0) fill(x - 0.03, y - 0.5, 0.06, 0.2, COLORS.stoneLite);
    if (p.facing === 2) fill(x - 0.03, y + 0.2, 0.06, 0.18, COLORS.stoneLite);

    // carrying corpse outline
    if (state.corpse && state.corpse.taken && !state.buried) {
      fill(x - 0.28, y - 0.55, 0.56, 0.18, COLORS.corpse);
      fill(x - 0.1, y - 0.62, 0.16, 0.1, COLORS.skin);
    }
  }

  function drawLantern(L) {
    const flicker = 0.75 + Math.sin(state.time * 6 + L.x) * 0.25;
    ctx.fillStyle = `rgba(232,168,74,${0.16 * flicker})`;
    ctx.beginPath();
    ctx.arc(px(L.x), py(L.y), 28 * flicker, 0, Math.PI * 2);
    ctx.fill();
    fill(L.x - 0.08, L.y - 0.25, 0.16, 0.22, COLORS.lantern);
    fill(L.x - 0.04, L.y - 0.32, 0.08, 0.08, COLORS.wood);
  }

  function drawFog() {
    for (const f of state.fogSeeds) {
      const a = 0.04 + Math.sin(f.ph) * 0.03;
      ctx.fillStyle = `rgba(170,190,175,${a})`;
      ctx.beginPath();
      ctx.ellipse(px(f.x), py(f.y), f.r * TILE * SCALE * 0.55, f.r * TILE * SCALE * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPrompt() {
    if (state.phase !== "play") return;
    const p = state.player;
    let label = null;
    for (const g of state.graves) {
      if (near(p, g, 1.35)) {
        label = g.dug ? "已挖开" : `按 E 挖掘 (${g.digging}/3)`;
        break;
      }
    }
    if (!label) {
      for (const h of state.herbs) {
        if (!h.taken && near(p, h, 1.2)) {
          label = "按 E 采药";
          break;
        }
      }
    }
    if (!label && state.workshop && near(p, state.workshop, 1.55)) label = "按 E 使用工作台";
    if (!label && state.corpse && !state.corpse.taken && near(p, state.corpse, 1.3))
      label = "按 E 抬起遗体";
    if (!label && state.plot && near(p, state.plot, 1.35))
      label = state.plot.filled ? "安息" : "按 E 安葬";

    if (!label) return;
    ctx.font = `${10 * SCALE}px "Press Start 2P", monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    const tw = ctx.measureText(label).width;
    ctx.fillRect(px(p.x) - tw / 2 - 8, py(p.y - 1.15) - 12, tw + 16, 22);
    ctx.fillStyle = COLORS.lantern;
    ctx.fillText(label, px(p.x), py(p.y - 1.05));
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        drawTile(x, y, map[y][x]);
      }
    }

    // decorative path grit
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (map[y][x] === "P" && (x * 17 + y * 31) % 7 === 0) {
          pixel(x + 0.4, y + 0.55, COLORS.pathEdge);
        }
      }
    }

    for (const L of state.lanterns) drawLantern(L);
    for (const g of state.graves) drawGrave(g);
    for (const h of state.herbs) drawHerb(h);
    if (state.plot) drawPlot(state.plot);
    if (state.corpse) drawCorpse(state.corpse);
    if (state.workshop) drawWorkshop(state.workshop);

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (map[y][x] === "T") drawTree(x + 0.5, y + 0.7);
      }
    }

    drawPlayer(state.player);

    for (const part of state.particles) {
      ctx.globalAlpha = Math.max(0, part.life);
      ctx.fillStyle = part.color;
      ctx.fillRect(px(part.x), py(part.y), part.size * SCALE, part.size * SCALE);
      ctx.globalAlpha = 1;
    }

    for (const ft of state.floatTexts) {
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.font = `${8 * SCALE}px "Press Start 2P", monospace`;
      ctx.textAlign = "center";
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, px(ft.x), py(ft.y));
      ctx.globalAlpha = 1;
    }

    drawFog();

    // night vignette
    const g = ctx.createRadialGradient(W * 0.5, H * 0.45, H * 0.2, W * 0.5, H * 0.5, H * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(4,10,8,0.45)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    drawPrompt();

    // soft moon wash
    ctx.fillStyle = "rgba(180,200,190,0.03)";
    ctx.fillRect(0, 0, W, H);
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  window.addEventListener("keydown", (e) => {
    keys[e.key] = true;
    if (e.key === "e" || e.key === "E" || e.key === " " || e.key === "Enter") {
      if (e.key === " ") e.preventDefault();
      interactPressed = true;
    }
  });
  window.addEventListener("keyup", (e) => {
    keys[e.key] = false;
    if (e.key === "e" || e.key === "E" || e.key === " " || e.key === "Enter") {
      interactPressed = false;
    }
  });

  // Simple mobile touch pad: tap near edges to move, center to interact
  let touchId = null;
  let touchOrigin = null;
  canvas.addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      touchId = t.identifier;
      touchOrigin = { x: t.clientX, y: t.clientY };
    },
    { passive: false }
  );
  canvas.addEventListener(
    "touchmove",
    (e) => {
      e.preventDefault();
      const t = [...e.changedTouches].find((x) => x.identifier === touchId);
      if (!t || !touchOrigin) return;
      const dx = t.clientX - touchOrigin.x;
      const dy = t.clientY - touchOrigin.y;
      keys["a"] = keys["d"] = keys["w"] = keys["s"] = false;
      if (Math.hypot(dx, dy) > 18) {
        if (Math.abs(dx) > Math.abs(dy)) {
          if (dx < 0) keys["a"] = true;
          else keys["d"] = true;
        } else {
          if (dy < 0) keys["w"] = true;
          else keys["s"] = true;
        }
      }
    },
    { passive: false }
  );
  function endTouch(e) {
    const t = [...e.changedTouches].find((x) => x.identifier === touchId);
    if (!t || !touchOrigin) return;
    const dx = t.clientX - touchOrigin.x;
    const dy = t.clientY - touchOrigin.y;
    if (Math.hypot(dx, dy) < 12) {
      interactPressed = true;
      setTimeout(() => {
        interactPressed = false;
      }, 80);
    }
    keys["a"] = keys["d"] = keys["w"] = keys["s"] = false;
    touchId = null;
    touchOrigin = null;
  }
  canvas.addEventListener("touchend", endTouch, { passive: false });
  canvas.addEventListener("touchcancel", endTouch, { passive: false });

  parseMap();
  updateHud();
  showTitle();
  requestAnimationFrame(frame);
})();

(function () {
  window.DarkHouse = window.DarkHouse || {};
  const { clamp, lerp, lerpAngle, dist2D, Mat4, forwardFromYawPitch, rightFromYaw } = window.DarkHouse.Math;
  const { Renderer } = window.DarkHouse.Renderer;
  const { createHouseMap } = window.DarkHouse.Map;
  const { SoundEngine } = window.DarkHouse.Audio;
  const { Monster } = window.DarkHouse.Monster;

  const STATE = {
    TITLE: "TITLE",
    PLAYING: "PLAYING",
    NOTE: "NOTE",
    PAUSED: "PAUSED",
    JUMPSCARE: "JUMPSCARE",
    GAMEOVER: "GAMEOVER",
    ESCAPED: "ESCAPED",
  };

  const els = {
    glCanvas: document.getElementById("glCanvas"),
    fxCanvas: document.getElementById("fxCanvas"),
    screenTitle: document.getElementById("screen-title"),
    screenPause: document.getElementById("screen-pause"),
    screenNote: document.getElementById("screen-note"),
    screenGameover: document.getElementById("screen-gameover"),
    screenEscape: document.getElementById("screen-escape"),
    screenError: document.getElementById("screen-error"),
    hud: document.getElementById("hud"),
    hudBattery: document.getElementById("hud-battery"),
    batteryFill: document.getElementById("battery-fill"),
    batteryPct: document.getElementById("battery-pct"),
    hudStamina: document.getElementById("hud-stamina"),
    staminaFill: document.getElementById("stamina-fill"),
    hudKey: document.getElementById("hud-key"),
    hudCrouch: document.getElementById("hud-crouch"),
    hudHidden: document.getElementById("hud-hidden"),
    hudObjective: document.getElementById("hud-objective"),
    hudPrompt: document.getElementById("hud-prompt"),
    hudToast: document.getElementById("hud-toast"),
    hudLockHint: document.getElementById("hud-lock-hint"),
    noteMeta: document.getElementById("note-meta"),
    noteTitle: document.getElementById("note-title"),
    noteBody: document.getElementById("note-body"),
    btnStart: document.getElementById("btn-start"),
    btnResume: document.getElementById("btn-resume"),
    btnRestartPause: document.getElementById("btn-restart-pause"),
    btnRetry: document.getElementById("btn-retry"),
    btnPlayAgain: document.getElementById("btn-play-again"),
    optSensTitle: document.getElementById("opt-sens-title"),
    valSensTitle: document.getElementById("val-sens-title"),
    optBrightTitle: document.getElementById("opt-bright-title"),
    valBrightTitle: document.getElementById("val-bright-title"),
    optSensPause: document.getElementById("opt-sens-pause"),
    valSensPause: document.getElementById("val-sens-pause"),
    optBrightPause: document.getElementById("opt-bright-pause"),
    valBrightPause: document.getElementById("val-bright-pause"),
    statGoTime: document.getElementById("stat-go-time"),
    statGoKey: document.getElementById("stat-go-key"),
    statGoHidden: document.getElementById("stat-go-hidden"),
    statEscTime: document.getElementById("stat-esc-time"),
    statEscBatt: document.getElementById("stat-esc-batt"),
    statEscHidden: document.getElementById("stat-esc-hidden"),
    errorMessage: document.getElementById("error-message"),
  };

  let renderer;
  try {
    renderer = new Renderer(els.glCanvas);
  } catch (err) {
    els.screenTitle.classList.add("hidden");
    els.screenError.classList.remove("hidden");
    els.errorMessage.textContent = err.message;
    return;
  }

  const fxCtx = els.fxCanvas.getContext("2d");
  const audio = new SoundEngine();

  let gameState = STATE.TITLE;
  let map = null;
  let meshes = null;
  let monster = null;

  const settings = {
    sensitivity: 1.0,
    brightness: 1.0,
  };

  const keys = {};
  let pointerLocked = false;
  let draggingLook = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  let player = null;
  let elapsed = 0;
  let runTime = 0;
  let timesHidden = 0;
  let activePrompt = null;
  let toastTimer = 0;
  let lightning = 0;
  let lightningCooldown = 9 + Math.random() * 11;
  let heartbeatPulse = 0;
  let jumpscareTimer = 0;
  let jumpscareElapsed = 0;
  let jumpscareStart = null;
  let jumpscareGoal = null;
  let escapeTimer = 0;

  // Prebuilt grain pattern canvas for lightweight film grain overlay
  const grainCanvas = document.createElement("canvas");
  grainCanvas.width = 128;
  grainCanvas.height = 128;
  const grainCtx = grainCanvas.getContext("2d");
  function refreshGrain() {
    const img = grainCtx.createImageData(128, 128);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() * 255;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 20;
    }
    grainCtx.putImageData(img, 0, 0);
  }
  refreshGrain();
  let grainTick = 0;

  function resizeAll() {
    renderer.resize();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    els.fxCanvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
    els.fxCanvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
  }
  window.addEventListener("resize", resizeAll);
  resizeAll();

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  function showToast(msg, duration) {
    els.hudToast.textContent = msg;
    els.hudToast.classList.remove("hidden");
    toastTimer = duration || 3.4;
  }

  function syncSliders() {
    els.optSensTitle.value = settings.sensitivity;
    els.optSensPause.value = settings.sensitivity;
    els.valSensTitle.textContent = settings.sensitivity.toFixed(1);
    els.valSensPause.textContent = settings.sensitivity.toFixed(1);

    els.optBrightTitle.value = settings.brightness;
    els.optBrightPause.value = settings.brightness;
    els.valBrightTitle.textContent = settings.brightness.toFixed(2);
    els.valBrightPause.textContent = settings.brightness.toFixed(2);
  }

  els.optSensTitle.addEventListener("input", (e) => { settings.sensitivity = parseFloat(e.target.value); syncSliders(); });
  els.optSensPause.addEventListener("input", (e) => { settings.sensitivity = parseFloat(e.target.value); syncSliders(); });
  els.optBrightTitle.addEventListener("input", (e) => { settings.brightness = parseFloat(e.target.value); syncSliders(); });
  els.optBrightPause.addEventListener("input", (e) => { settings.brightness = parseFloat(e.target.value); syncSliders(); });

  function resetWorld() {
    map = createHouseMap(Math.random);
    meshes = map.buildStaticMeshes(renderer);
    monster = new Monster(map);

    player = {
      x: map.playerSpawn.x,
      z: map.playerSpawn.z,
      eyeY: 1.68,
      yaw: map.playerSpawn.yaw,
      pitch: -0.02,
      radius: 0.36,
      stamina: 100,
      staminaDelay: 0,
      crouching: false,
      sprinting: false,
      flashlightOn: true,
      battery: 100,
      flashPower: 1.0,
      hasKey: false,
      hiddenIn: null,
      hidePeekYaw: 0,
      bobPhase: 0,
      stepDist: 0,
      rightVec: rightFromYaw(map.playerSpawn.yaw),
    };

    runTime = 0;
    timesHidden = 0;
    activePrompt = null;
    toastTimer = 0;
    jumpscareTimer = 0;
    jumpscareElapsed = 0;
    jumpscareStart = null;
    jumpscareGoal = null;
    escapeTimer = 0;
    heartbeatPulse = 0;
    document.body.classList.remove("jumpscare");

    els.hudKey.classList.add("hidden");
    els.hudHidden.classList.add("hidden");
    els.hudCrouch.classList.add("hidden");
    els.hudObjective.textContent = "Find the front door key";
    els.hudObjective.classList.remove("urgent");
    els.hudToast.classList.add("hidden");
  }

  function showScreen(state) {
    gameState = state;
    els.screenTitle.classList.toggle("hidden", state !== STATE.TITLE);
    els.screenPause.classList.toggle("hidden", state !== STATE.PAUSED);
    els.screenNote.classList.toggle("hidden", state !== STATE.NOTE);
    els.screenGameover.classList.toggle("hidden", state !== STATE.GAMEOVER);
    els.screenEscape.classList.toggle("hidden", state !== STATE.ESCAPED);
    els.hud.classList.toggle("hidden", state !== STATE.PLAYING && state !== STATE.JUMPSCARE);

    if (state === STATE.PLAYING) {
      audio.setAmbienceActive(true, 0);
    } else if (state === STATE.PAUSED || state === STATE.TITLE) {
      audio.setAmbienceActive(false, 0);
    }
  }

  function requestLock() {
    try {
      if (els.glCanvas.requestPointerLock) {
        els.glCanvas.requestPointerLock();
      }
    } catch (_) {
      // Fallback drag-look handles browsers/sandboxes that deny pointer lock
    }
  }

  function startGame() {
    audio.init();
    resetWorld();
    showScreen(STATE.PLAYING);
    showToast("The front door is bolted. Find the brass key.", 4.2);
    requestLock();
  }

  function pauseGame() {
    if (gameState !== STATE.PLAYING) return;
    showScreen(STATE.PAUSED);
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
  }

  function resumeGame() {
    if (gameState !== STATE.PAUSED) return;
    showScreen(STATE.PLAYING);
    requestLock();
  }

  function openNote(note) {
    note.read = true;
    audio.playPaperRustle();
    els.noteMeta.textContent = note.meta;
    els.noteTitle.textContent = note.title;
    els.noteBody.textContent = note.body;
    showScreen(STATE.NOTE);
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
  }

  function closeNote() {
    if (gameState !== STATE.NOTE) return;
    showScreen(STATE.PLAYING);
    requestLock();
  }

  els.btnStart.addEventListener("click", startGame);
  els.btnResume.addEventListener("click", resumeGame);
  els.btnRestartPause.addEventListener("click", startGame);
  els.btnRetry.addEventListener("click", startGame);
  els.btnPlayAgain.addEventListener("click", startGame);
  els.screenNote.addEventListener("click", closeNote);

  document.addEventListener("pointerlockchange", () => {
    pointerLocked = document.pointerLockElement === els.glCanvas;
    els.hudLockHint.classList.toggle("hidden", pointerLocked || gameState !== STATE.PLAYING);
  });

  window.addEventListener("mousemove", (e) => {
    if (gameState !== STATE.PLAYING) return;
    let dx = 0;
    let dy = 0;
    if (pointerLocked) {
      dx = e.movementX || 0;
      dy = e.movementY || 0;
    } else if (draggingLook) {
      dx = e.clientX - lastMouseX;
      dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    } else {
      return;
    }

    const scale = 0.0022 * settings.sensitivity;
    if (player.hiddenIn) {
      player.hidePeekYaw = clamp(player.hidePeekYaw + dx * scale * 0.75, -0.45, 0.45);
      player.pitch = clamp(player.pitch - dy * scale * 0.5, -0.35, 0.35);
    } else {
      player.yaw += dx * scale;
      player.pitch = clamp(player.pitch - dy * scale, -1.32, 1.32);
    }
  });

  els.glCanvas.addEventListener("mousedown", (e) => {
    if (gameState !== STATE.PLAYING) return;
    if (!pointerLocked) {
      requestLock();
      draggingLook = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    } else if (e.button === 0) {
      tryInteract();
    }
  });

  window.addEventListener("mouseup", () => {
    draggingLook = false;
  });

  window.addEventListener("keydown", (e) => {
    const code = e.code;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
      e.preventDefault();
    }
    keys[code] = true;

    if (code === "Escape") {
      if (gameState === STATE.PLAYING) pauseGame();
      else if (gameState === STATE.PAUSED) resumeGame();
      else if (gameState === STATE.NOTE) closeNote();
      return;
    }

    if (gameState === STATE.NOTE && (code === "KeyE" || code === "Space" || code === "Enter")) {
      closeNote();
      return;
    }

    if (gameState !== STATE.PLAYING) return;

    if (code === "KeyF") {
      player.flashlightOn = !player.flashlightOn;
      audio.playFlashlightClick(player.flashlightOn);
    } else if (code === "KeyC" || code === "ControlLeft" || code === "ControlRight") {
      if (!player.hiddenIn) {
        player.crouching = !player.crouching;
      }
    } else if (code === "KeyE") {
      tryInteract();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  function findBestInteractable() {
    if (player.hiddenIn) {
      return { type: "wardrobe_exit", target: player.hiddenIn, label: "[E] Exit Wardrobe" };
    }

    const fwd = forwardFromYawPitch(player.yaw, player.pitch);
    const maxDist = 2.9;
    let best = null;
    let bestScore = -1;

    function consider(type, target, wx, wy, wz, distLimit, dotLimit, label) {
      const dx = wx - player.x;
      const dy = wy - player.eyeY;
      const dz = wz - player.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > distLimit) return;
      const inv = 1 / Math.max(d, 0.0001);
      const dot = (dx * fwd[0] + dy * fwd[1] + dz * fwd[2]) * inv;
      if (dot < dotLimit) return;
      const score = dot * 2.0 - d * 0.45;
      if (score > bestScore) {
        bestScore = score;
        best = { type, target, label };
      }
    }

    // Brass key
    if (!map.keyItem.collected) {
      consider("key", map.keyItem, map.keyItem.x, map.keyItem.y, map.keyItem.z, 2.75, 0.72, "[E] Take Brass Key");
    }

    // Spare batteries
    for (const b of map.batteries) {
      if (!b.collected) {
        consider("battery", b, b.x, b.y, b.z, 2.6, 0.74, "[E] Take Battery");
      }
    }

    // Notes
    for (const n of map.notes) {
      consider("note", n, n.x, n.y, n.z, 2.7, 0.7, `[E] Read "${n.title}"`);
    }

    // Wardrobes
    for (const w of map.wardrobes) {
      consider("wardrobe_enter", w, w.x + w.nx * 0.35, 1.35, w.z + w.nz * 0.35, 2.7, 0.62, "[E] Hide in Wardrobe");
    }

    // Doors (interior & exit)
    for (const d of map.doors) {
      const label = d.isExit
        ? (player.hasKey ? "[E] Unlock Front Door & Escape" : "[E] Try Front Door (Locked)")
        : (d.targetOpen > 0.5 ? "[E] Close Door" : "[E] Open Door");
      consider(d.isExit ? "exit" : "door", d, d.x, 1.35, d.z, maxDist, 0.58, label);
    }

    return best;
  }

  function tryInteract() {
    const it = activePrompt || findBestInteractable();
    if (!it) return;

    if (it.type === "wardrobe_exit") {
      const w = it.target;
      player.hiddenIn = null;
      player.x = w.standPos.x;
      player.z = w.standPos.z;
      player.yaw = w.facingYaw;
      player.hidePeekYaw = 0;
      audio.playWardrobeToggle(false);
      els.hudHidden.classList.add("hidden");
      return;
    }

    if (it.type === "wardrobe_enter") {
      const w = it.target;
      // If monster currently has clear LOS to player, it KNOWS which wardrobe they slipped into
      const monsterSeesEntry = monster.state === "CHASE" && map.hasLineOfSight(monster.x, monster.z, player.x, player.z);
      monster.sawWardrobeId = monsterSeesEntry ? w.id : null;
      player.hiddenIn = w;
      player.x = w.hidePos.x;
      player.z = w.hidePos.z;
      player.yaw = w.facingYaw;
      player.pitch = 0;
      player.hidePeekYaw = 0;
      player.crouching = false;
      timesHidden++;
      audio.playWardrobeToggle(true);
      els.hudHidden.classList.remove("hidden");
      showToast(monsterSeesEntry ? "Wait... did it see you go in?" : "Stay still. Keep your light off.", 2.6);
      return;
    }

    if (it.type === "key") {
      map.keyItem.collected = true;
      player.hasKey = true;
      audio.playPickupKey();
      els.hudKey.classList.remove("hidden");
      els.hudObjective.textContent = "Key found — escape through the front door";
      els.hudObjective.classList.add("urgent");
      showToast("You found the brass key. Something heard the metal clink.", 4.2);
      monster.escalateAfterKey(player.x, player.z, audio, player.rightVec);
      return;
    }

    if (it.type === "battery") {
      it.target.collected = true;
      player.battery = Math.min(100, player.battery + 48);
      audio.playPickupBattery();
      showToast("Fresh battery loaded (+48%).", 2.4);
      return;
    }

    if (it.type === "note") {
      openNote(it.target);
      return;
    }

    if (it.type === "door") {
      const d = it.target;
      const closing = d.targetOpen > 0.5;
      // Avoid trapping player inside a closing door
      if (closing && dist2D(player.x, player.z, d.x, d.z) < 0.72) {
        showToast("Step out of the doorway first.", 1.8);
        return;
      }
      d.targetOpen = closing ? 0 : 1;
      audio.playDoorCreak(!closing);
      monster.hearNoise(d.x, d.z, 11.5);
      return;
    }

    if (it.type === "exit") {
      const d = it.target;
      if (!player.hasKey) {
        audio.playLockedRattle();
        showToast("It's locked tight. I need the front door key.", 2.8);
        monster.hearNoise(d.x, d.z, 9.0);
        return;
      }
      // Escape!
      d.locked = false;
      d.targetOpen = 1;
      audio.playDoorCreak(true);
      audio.playEscapeChord();
      escapeTimer = 1.6;
      gameState = STATE.ESCAPED;
      if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch (_) {}
      }
      els.statEscTime.textContent = formatTime(runTime);
      els.statEscBatt.textContent = `${Math.round(player.battery)}%`;
      els.statEscHidden.textContent = String(timesHidden);
      showScreen(STATE.ESCAPED);
      return;
    }
  }

  function isPointClearOfWallAndFurniture(px, pz, pad) {
    const res = map.resolveCircleCollision(px, pz, pad, false);
    return dist2D(px, pz, res.x, res.z) < 0.025;
  }

  function isPointInDoorFrameZone(px, pz, pad) {
    for (const d of map.doors) {
      if (Math.abs(px - d.x) > map.CELL * 0.7 && Math.abs(pz - d.z) > map.CELL * 0.7) continue;
      if (d.orientation === "ew") {
        const inSpan = px >= d.x - map.CELL * 0.5 - pad && px <= d.x + map.CELL * 0.5 + pad;
        if (inSpan && Math.abs(pz - d.z) < 0.14 + pad) return d;
      } else {
        const inSpan = pz >= d.z - map.CELL * 0.5 - pad && pz <= d.z + map.CELL * 0.5 + pad;
        if (inSpan && Math.abs(px - d.x) < 0.14 + pad) return d;
      }
    }
    return null;
  }

  function isJumpscarePairClear(cx, cz, mx, mz) {
    // Endpoints must sit cleanly in walkable space (clear of walls, closed doors, furniture, lintels, jambs)
    if (!isPointClearOfWallAndFurniture(cx, cz, 0.30)) return false;
    if (!isPointClearOfWallAndFurniture(mx, mz, 0.30)) return false;
    if (isPointInDoorFrameZone(cx, cz, 0.24)) return false;
    if (isPointInDoorFrameZone(mx, mz, 0.24)) return false;

    // Sample the entire camera->monster segment so nothing (wall, door, jamb, lintel, furniture) can block the face
    const segDist = dist2D(cx, cz, mx, mz);
    const steps = Math.max(8, Math.ceil(segDist / 0.06));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sx = cx + (mx - cx) * t;
      const sz = cz + (mz - cz) * t;
      const r = Math.floor(sz / map.CELL);
      const c = Math.floor(sx / map.CELL);
      const ch = map.getCell(r, c);
      if (ch === "#" || ch === "W" || ch === "E" || ch === "D") return false;
      if (!isPointClearOfWallAndFurniture(sx, sz, 0.16)) return false;
      if (isPointInDoorFrameZone(sx, sz, 0.12)) return false;
    }
    return true;
  }

  function triggerJumpscare() {
    gameState = STATE.JUMPSCARE;
    jumpscareTimer = 1.25;
    jumpscareElapsed = 0;
    player.hiddenIn = null;
    audio.playJumpscare();
    document.body.classList.add("jumpscare");
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }

    const origMX = monster.x;
    const origMZ = monster.z;

    jumpscareStart = {
      x: player.x,
      y: player.eyeY,
      z: player.z,
      yaw: player.yaw,
      pitch: player.pitch,
    };

    // Build anchor candidates: player position first, then gentle nudges away from any nearby doorway lintel/jamb
    const anchors = [{ x: player.x, z: player.z }];
    const nearDoor = isPointInDoorFrameZone(player.x, player.z, 0.6);
    if (nearDoor) {
      const offs = [0.68, -0.68, 1.05, -1.05, 1.45, -1.45];
      for (const o of offs) {
        if (nearDoor.orientation === "ew") {
          anchors.push({ x: player.x, z: nearDoor.z + o });
        } else {
          anchors.push({ x: nearDoor.x + o, z: player.z });
        }
      }
    }
    // Small radial fallback nudges for tight corners / furniture edges
    const fallbackOffsets = [
      [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45],
      [0.45, 0.45], [-0.45, 0.45], [0.45, -0.45], [-0.45, -0.45],
      [0.85, 0], [-0.85, 0], [0, 0.85], [0, -0.85],
      [0.9, 0.9], [-0.9, 0.9], [0.9, -0.9], [-0.9, -0.9],
    ];
    for (const [ox, oz] of fallbackOffsets) {
      anchors.push({ x: player.x + ox, z: player.z + oz });
    }

    // Build angle candidates preferring player's facing direction, then closest open sightline
    const angleToMonster = Math.atan2(origMX - player.x, -(origMZ - player.z));
    const sortedRing = [];
    for (let i = 0; i < 16; i++) {
      const a = player.yaw + (i / 16) * Math.PI * 2;
      const diff = Math.abs(Math.atan2(Math.sin(a - player.yaw), Math.cos(a - player.yaw)));
      sortedRing.push({ a, diff });
    }
    sortedRing.sort((u, v) => u.diff - v.diff);
    const yaws = [player.yaw, angleToMonster, ...sortedRing.map((x) => x.a)];

    const desiredDist = 1.26;
    const pullbacks = [0, 0.28, 0.56, 0.84, 1.12];
    let best = null;

    for (let ai = 0; ai < anchors.length && !best; ai++) {
      const anc = anchors[ai];
      // For nudged anchors, make sure the anchor is on the player's side of walls (never jump rooms!)
      if (ai > 0) {
        if (!isPointClearOfWallAndFurniture(anc.x, anc.z, 0.28)) continue;
        if (!map.hasLineOfSight(player.x, player.z, anc.x, anc.z)) continue;
      }
      for (const yaw of yaws) {
        const fx = Math.sin(yaw);
        const fz = -Math.cos(yaw);
        for (const pb of pullbacks) {
          const cx = anc.x - fx * pb;
          const cz = anc.z - fz * pb;
          const mx = cx + fx * desiredDist;
          const mz = cz + fz * desiredDist;
          if (!isJumpscarePairClear(cx, cz, mx, mz)) continue;
          if (pb > 0 && !map.hasLineOfSight(anc.x, anc.z, cx, cz)) continue;
          best = { cx, cz, mx, mz, yaw };
          break;
        }
        if (best) break;
      }
    }

    if (!best) {
      // Absolute last-resort: place monster facing player slightly closer in validated room center
      const cell = map.worldToCell(player.x, player.z);
      const center = map.cellCenter(cell.r, cell.c);
      best = { cx: center.x, cz: center.z + 0.55, mx: center.x, mz: center.z - 0.55, yaw: 0 };
    }

    monster.x = best.mx;
    monster.z = best.mz;
    monster.yaw = best.yaw + Math.PI;
    monster.state = "CHASE";
    monster.telegraphTimer = 0;
    monster.keyGraceTimer = 0;

    // Frame vertically around the eyes/brow using the monster's real head bounds
    const metrics = monster.getHeadFrameMetrics();
    const distToFace = Math.max(0.75, dist2D(best.cx, best.cz, monster.x, monster.z) - metrics.headForwardOffset);
    const camGoalY = 2.10;
    const aimY = metrics.headCenterY + 0.02;
    const camGoalPitch = Math.atan2(aimY - camGoalY, distToFace);

    jumpscareGoal = {
      x: best.cx,
      y: camGoalY,
      z: best.cz,
      yaw: best.yaw,
      pitch: camGoalPitch,
    };
  }

  function updatePlaying(dt) {
    runTime += dt;

    // Update doors smoothly
    for (const d of map.doors) {
      const speed = 2.4;
      d.openAmount = clamp(d.openAmount + (d.targetOpen - d.openAmount) * clamp(dt * speed * 2.5, 0, 1), 0, 1);
      if (Math.abs(d.targetOpen - d.openAmount) < 0.01) d.openAmount = d.targetOpen;
    }

    // Player movement
    const right = rightFromYaw(player.yaw);
    const fwdXZ = [Math.sin(player.yaw), 0, -Math.cos(player.yaw)];
    player.rightVec = right;

    if (!player.hiddenIn) {
      let mx = 0;
      let mz = 0;
      if (keys["KeyW"] || keys["ArrowUp"]) { mx += fwdXZ[0]; mz += fwdXZ[2]; }
      if (keys["KeyS"] || keys["ArrowDown"]) { mx -= fwdXZ[0]; mz -= fwdXZ[2]; }
      if (keys["KeyD"] || keys["ArrowRight"]) { mx += right[0]; mz += right[2]; }
      if (keys["KeyA"] || keys["ArrowLeft"]) { mx -= right[0]; mz -= right[2]; }

      const moving = mx !== 0 || mz !== 0;
      if (moving) {
        const len = Math.sqrt(mx * mx + mz * mz);
        mx /= len;
        mz /= len;
      }

      const wantSprint = (keys["ShiftLeft"] || keys["ShiftRight"]) && moving && !player.crouching && player.stamina > 2;
      player.sprinting = wantSprint;

      if (wantSprint) {
        player.stamina = Math.max(0, player.stamina - dt * 19.0);
        player.staminaDelay = 1.15;
      } else {
        if (player.staminaDelay > 0) player.staminaDelay -= dt;
        else player.stamina = Math.min(100, player.stamina + dt * 22.0);
      }

      const speed = player.sprinting ? 5.0 : player.crouching ? 1.65 : 2.9;
      if (moving) {
        const stepX = mx * speed * dt;
        const stepZ = mz * speed * dt;
        const res = map.resolveCircleCollision(player.x + stepX, player.z + stepZ, player.radius, false);
        const movedDist = dist2D(player.x, player.z, res.x, res.z);
        player.x = res.x;
        player.z = res.z;

        // Head-bob & footsteps
        player.bobPhase += dt * (player.sprinting ? 13.0 : player.crouching ? 5.5 : 8.5);
        player.stepDist += movedDist;
        const stride = player.sprinting ? 1.48 : player.crouching ? 0.92 : 1.18;
        if (player.stepDist >= stride) {
          player.stepDist = 0;
          audio.playPlayerStep(player.sprinting, player.crouching, map.isCellKitchen(player.x, player.z));
          if (player.sprinting) {
            monster.hearNoise(player.x, player.z, 13.0);
          } else if (!player.crouching) {
            monster.hearNoise(player.x, player.z, 5.5);
          }
        }
      } else {
        player.bobPhase += dt * 1.4;
      }

      const targetEyeY = player.crouching ? 1.12 : 1.68;
      player.eyeY = lerp(player.eyeY, targetEyeY, clamp(dt * 9.0, 0, 1));
    } else {
      player.sprinting = false;
      player.bobPhase += dt * 1.2;
      player.eyeY = lerp(player.eyeY, player.hiddenIn.hidePos.y, clamp(dt * 10.0, 0, 1));
    }

    // Flashlight battery drain & monster proximity flicker
    const mDist = dist2D(player.x, player.z, monster.x, monster.z);
    if (player.flashlightOn) {
      player.battery = Math.max(0, player.battery - dt * 0.36); // ~4.6 minutes full charge
      let basePower = player.battery > 0 ? (player.battery < 18 ? 0.45 + 0.55 * (player.battery / 18) : 1.0) : 0.14;
      if (player.battery <= 0.1) {
        basePower *= Math.random() < 0.25 ? 0.25 : 1.0;
      } else if (player.battery < 15 && Math.random() < dt * 5.0) {
        basePower *= 0.2;
      }
      // Proximity interference flicker when The Hollow is within 10.5m
      if (mDist < 10.5) {
        const threat = clamp(1 - mDist / 10.5, 0, 1);
        if (Math.random() < threat * threat * 0.42) {
          basePower *= Math.random() < 0.5 ? 0.08 : 0.4;
        }
      }
      player.flashPower = lerp(player.flashPower, basePower, clamp(dt * 18.0, 0, 1));
    } else {
      player.flashPower = lerp(player.flashPower, 0.0, clamp(dt * 24.0, 0, 1));
    }

    // Update Monster AI
    monster.update(dt, player, audio, {
      onCatch: triggerJumpscare,
    });

    // Update Spatial Audio
    audio.update(dt, {
      active: true,
      monsterDist: mDist,
      chasing: monster.state === "CHASE",
      monsterX: monster.x,
      monsterZ: monster.z,
      monsterLOS: map.hasLineOfSight(monster.x, monster.z, player.x, player.z),
      playerPos: [player.x, player.eyeY, player.z],
      playerRight: player.rightVec,
      onHeartbeat: (stress) => {
        heartbeatPulse = Math.max(heartbeatPulse, stress);
      },
    });

    // Interaction prompt
    activePrompt = findBestInteractable();
    if (activePrompt) {
      els.hudPrompt.textContent = activePrompt.label;
      els.hudPrompt.classList.remove("hidden");
    } else {
      els.hudPrompt.classList.add("hidden");
    }

    // Toast fade
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) els.hudToast.classList.add("hidden");
    }

    // HUD status updates
    const pct = Math.round(player.battery);
    els.batteryFill.style.width = `${pct}%`;
    els.batteryPct.textContent = `${pct}%`;
    els.hudBattery.querySelector(".light-dot").classList.toggle("off", !player.flashlightOn);

    els.hudStamina.classList.toggle("hidden", player.stamina >= 99.5);
    els.staminaFill.style.width = `${Math.round(player.stamina)}%`;
    els.hudCrouch.classList.toggle("hidden", !player.crouching || !!player.hiddenIn);
  }

  function updateStorm(dt) {
    lightningCooldown -= dt;
    if (lightningCooldown <= 0) {
      lightningCooldown = 14 + Math.random() * 18;
      lightning = 1.0;
      if (gameState === STATE.PLAYING || gameState === STATE.TITLE) {
        audio.playThunder();
      }
    }
    if (lightning > 0) {
      lightning = Math.max(0, lightning - dt * 2.1);
    }
    heartbeatPulse = Math.max(0, heartbeatPulse - dt * 2.4);
  }

  function buildSceneLights() {
    // Flickering foyer bulb
    const foyerFlicker = Math.sin(elapsed * 19.0) * Math.sin(elapsed * 7.3) > 0.78 ? 0.2 : 1.0;
    // Warm parlor fireplace embers
    const fireFlicker = 0.85 + Math.sin(elapsed * 9.5) * 0.14 + Math.sin(elapsed * 21.0) * 0.08;
    // Kitchen failing fluorescent
    const kFlicker = Math.sin(elapsed * 27.0) * Math.sin(elapsed * 3.9) > 0.68 ? 0.15 : 0.88;
    // Key glint hint (subtle warm aura when player gets reasonably close so it feels discoverable)
    const keyRadius = map.keyItem.collected ? 0.0 : 2.6;
    // Exit moonlight spills through once opened
    const moonIntensity = map.exitDoor.openAmount > 0.05 ? 2.4 * map.exitDoor.openAmount : 0.0;

    return [
      { pos: [map.foyerBulb.x, map.foyerBulb.y, map.foyerBulb.z], color: [0.95 * foyerFlicker, 0.74 * foyerFlicker, 0.45 * foyerFlicker], radius: 9.5 },
      { pos: [map.fireplaceLight.x, map.fireplaceLight.y, map.fireplaceLight.z], color: [1.15 * fireFlicker, 0.42 * fireFlicker, 0.14 * fireFlicker], radius: 8.5 },
      { pos: [map.kitchenBulb.x, map.kitchenBulb.y, map.kitchenBulb.z], color: [0.72 * kFlicker, 0.84 * kFlicker, 0.78 * kFlicker], radius: 9.2 },
      { pos: [map.hallSconce.x, map.hallSconce.y, map.hallSconce.z], color: [0.58, 0.46, 0.34], radius: 8.0 },
      { pos: [map.keyItem.x, map.keyItem.y + 0.18, map.keyItem.z], color: [1.0, 0.82, 0.36], radius: keyRadius },
      { pos: [map.exitMoonlight.x, map.exitMoonlight.y, map.exitMoonlight.z], color: [0.65 * moonIntensity, 0.8 * moonIntensity, 1.0 * moonIntensity], radius: moonIntensity > 0 ? 14.0 : 0.0 },
    ];
  }

  function renderScene() {
    let camX = player.x;
    let camY = player.eyeY;
    let camZ = player.z;
    let camYaw = player.hiddenIn ? player.hiddenIn.facingYaw + player.hidePeekYaw : player.yaw;
    let camPitch = player.pitch;

    // Subtle idle camera drift on Title Screen
    if (gameState === STATE.TITLE) {
      camYaw = Math.sin(elapsed * 0.22) * 0.34;
      camPitch = Math.sin(elapsed * 0.35) * 0.04 - 0.02;
      camY = 1.66 + Math.sin(elapsed * 0.8) * 0.02;
    } else if (gameState === STATE.PLAYING) {
      const bobAmp = player.hiddenIn ? 0.008 : player.sprinting ? 0.075 : player.crouching ? 0.024 : 0.04;
      camY += Math.sin(player.bobPhase) * bobAmp;
    } else if (gameState === STATE.JUMPSCARE) {
      // Ease-out snap from initial pose to properly framed portrait with positive headroom
      const t = clamp(jumpscareElapsed / 0.12, 0, 1);
      const e = 1 - Math.pow(1 - t, 3);
      const shakePos = 0.025;
      const shakeRot = 0.018;
      if (jumpscareStart && jumpscareGoal) {
        camX = lerp(jumpscareStart.x, jumpscareGoal.x, e) + (Math.random() - 0.5) * 2 * shakePos;
        camY = lerp(jumpscareStart.y, jumpscareGoal.y, e) + (Math.random() - 0.5) * 2 * shakePos;
        camZ = lerp(jumpscareStart.z, jumpscareGoal.z, e) + (Math.random() - 0.5) * 2 * shakePos;
        camYaw = lerpAngle(jumpscareStart.yaw, jumpscareGoal.yaw, e) + (Math.random() - 0.5) * 2 * shakeRot;
        camPitch = lerp(jumpscareStart.pitch, jumpscareGoal.pitch, e) + (Math.random() - 0.5) * 2 * shakeRot;
      }
    }

    const fwd = forwardFromYawPitch(camYaw, camPitch);
    const eye = [camX, camY, camZ];
    const center = [camX + fwd[0], camY + fwd[1], camZ + fwd[2]];
    const aspect = renderer.width / Math.max(1, renderer.height);
    const fov = (gameState === STATE.JUMPSCARE ? 68 : player.sprinting ? 72 : 66) * (Math.PI / 180);
    const proj = Mat4.perspective(fov, aspect, 0.08, 48.0);
    const view = Mat4.lookAt(eye, center, [0, 1, 0]);
    const viewProj = Mat4.multiply(proj, view);

    // Slight right/down offset for handheld flashlight feel
    const right = rightFromYaw(camYaw);
    const flashPos = [
      camX + right[0] * 0.14,
      camY - 0.12,
      camZ + right[2] * 0.14,
    ];
    const flashPower = gameState === STATE.TITLE
      ? 0.85 + (Math.sin(elapsed * 13.0) * Math.sin(elapsed * 4.7) > 0.86 ? -0.35 : 0)
      : gameState === STATE.JUMPSCARE
        ? 0.58
        : player.flashPower;

    renderer.beginFrame({
      viewProj,
      cameraPos: eye,
      flashPos,
      flashDir: fwd,
      flashPower,
      brightness: settings.brightness,
      lightning,
      fogDensity: gameState === STATE.ESCAPED ? 0.04 : 0.086,
      lights: buildSceneLights(),
    });

    // Draw static house geometry
    const sm = map.staticMeshes || meshes.staticMeshes;
    renderer.drawMesh(sm.wall, "wall", null, [1, 1, 1], [0, 0, 0], 10);
    renderer.drawMesh(sm.wallHall, "wallHall", null, [1, 1, 1], [0, 0, 0], 12);
    renderer.drawMesh(sm.floor, "floor", null, [1, 1, 1], [0, 0, 0], 24);
    renderer.drawMesh(sm.tile, "tile", null, [1, 1, 1], [0, 0, 0], 38);
    renderer.drawMesh(sm.ceiling, "ceiling", null, [1, 1, 1], [0, 0, 0], 6);
    renderer.drawMesh(sm.wood, "wood", null, [1, 1, 1], [0, 0, 0], 20);
    renderer.drawMesh(sm.wardrobeFront, "wardrobeFront", null, [1, 1, 1], [0, 0, 0], 18);
    renderer.drawMesh(sm.window, "window", null, [1, 1, 1], [0.06 + lightning * 0.72, 0.08 + lightning * 0.82, 0.13 + lightning * 1.1], 60);
    renderer.drawMesh(sm.portrait, "portrait", null, [1, 1, 1], [0, 0, 0], 14);
    renderer.drawMesh(sm.rug, "rug", null, [1, 1, 1], [0, 0, 0], 4);
    renderer.drawMesh(sm.metal, "metal", null, [1, 1, 1], [0, 0, 0], 50);

    // Emissive fireplace embers & bare bulbs
    renderer.drawMesh(meshes.embersMesh, "metal", null, [1, 0.4, 0.15], [0.95, 0.28, 0.05], 4);
    renderer.drawMesh(meshes.bulbMesh, "white", null, [1, 0.9, 0.65], [0.92, 0.72, 0.36], 10);

    // Moonlit exterior behind front exit door
    renderer.drawMesh(meshes.extMesh, "window", null, [0.85, 0.95, 1.1], [0.22 + lightning * 0.45, 0.3 + lightning * 0.55, 0.48 + lightning * 0.75], 12);

    // Interactive Doors
    for (const d of map.doors) {
      const m = map.getDoorMatrix(d);
      renderer.drawMesh(meshes.doorMesh, d.isExit ? "exitDoor" : "door", m, [1, 1, 1], d.isExit && player.hasKey ? [0.06, 0.05, 0.02] : [0, 0, 0], d.isExit ? 30 : 18);
    }

    // Collectible Brass Key (gentle hover + glint)
    if (!map.keyItem.collected) {
      const k = map.keyItem;
      const ky = k.y + Math.sin(elapsed * 2.6) * 0.025;
      const km = Mat4.fromTRS([k.x, ky, k.z], [0, elapsed * 1.1, 0], [0.26, 0.06, 0.12]);
      renderer.drawBox("metal", km, [1.0, 0.88, 0.46], [0.35 + Math.sin(elapsed * 4.5) * 0.14, 0.27, 0.09], 80);
      const bow = Mat4.fromTRS([k.x + Math.cos(elapsed * 1.1) * 0.11, ky, k.z - Math.sin(elapsed * 1.1) * 0.11], [0, elapsed * 1.1, 0], [0.11, 0.07, 0.13]);
      renderer.drawBox("metal", bow, [1.0, 0.88, 0.46], [0.42, 0.32, 0.1], 90);
    }

    // Spare Batteries
    for (const b of map.batteries) {
      if (b.collected) continue;
      const bm = Mat4.fromTRS([b.x, b.y, b.z], [0, 0.4, 0], [0.09, 0.16, 0.09]);
      renderer.drawBox("metal", bm, [0.95, 0.72, 0.24], [0.14, 0.1, 0.03], 64);
    }

    // Readable Notes
    for (const n of map.notes) {
      const nm = Mat4.fromTRS([n.x, n.y, n.z], [0, 0.28, 0], [0.28, 0.015, 0.34]);
      renderer.drawBox("paper", nm, [0.96, 0.92, 0.84], n.read ? [0.02, 0.02, 0.01] : [0.12, 0.1, 0.06], 8);
    }

    // The Hollow (Monster)
    monster.draw(renderer, elapsed, gameState === STATE.JUMPSCARE);
  }

  function renderFX() {
    const w = els.fxCanvas.width;
    const h = els.fxCanvas.height;
    fxCtx.clearRect(0, 0, w, h);

    // Subtle animated film grain
    grainTick++;
    if (grainTick % 3 === 0) refreshGrain();
    const pattern = fxCtx.createPattern(grainCanvas, "repeat");
    if (pattern) {
      fxCtx.fillStyle = pattern;
      fxCtx.fillRect(0, 0, w, h);
    }

    // Wardrobe louver slats mask when hiding
    if (gameState === STATE.PLAYING && player.hiddenIn) {
      fxCtx.fillStyle = "rgba(6, 4, 3, 0.95)";
      const slatCount = 11;
      const step = h / slatCount;
      for (let i = 0; i < slatCount; i++) {
        fxCtx.fillRect(0, i * step, w, step * 0.62);
      }
      // Side framing wood
      fxCtx.fillRect(0, 0, w * 0.14, h);
      fxCtx.fillRect(w * 0.86, 0, w * 0.14, h);
      // Center door seam
      fxCtx.fillRect(w * 0.488, 0, w * 0.024, h);
    }

    // Dynamic vignette & heartbeat crimson pulse
    const vigR = Math.max(w, h) * 0.68;
    const vig = fxCtx.createRadialGradient(w * 0.5, h * 0.5, vigR * 0.24, w * 0.5, h * 0.5, vigR);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    const redAlpha = gameState === STATE.PLAYING ? clamp(heartbeatPulse * 0.42, 0, 0.45) : 0;
    vig.addColorStop(0.75, `rgba(${Math.round(redAlpha * 170)}, 0, 0, ${0.42 + redAlpha * 0.4})`);
    vig.addColorStop(1, `rgba(${Math.round(redAlpha * 120)}, 0, 0, ${0.86 + redAlpha * 0.12})`);
    fxCtx.fillStyle = vig;
    fxCtx.fillRect(0, 0, w, h);

    // Cold blue lightning screen flash
    if (lightning > 0.05) {
      fxCtx.fillStyle = `rgba(195, 215, 255, ${lightning * 0.16})`;
      fxCtx.fillRect(0, 0, w, h);
    }

    // Minimal center reticle during gameplay
    if (gameState === STATE.PLAYING) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      fxCtx.beginPath();
      fxCtx.arc(cx, cy, activePrompt ? 4.5 : 2.6, 0, Math.PI * 2);
      fxCtx.fillStyle = activePrompt ? "rgba(245, 224, 168, 0.92)" : "rgba(220, 215, 204, 0.45)";
      fxCtx.fill();
    }
  }

  // Initialize house immediately behind the Title Screen
  resetWorld();
  showScreen(STATE.TITLE);

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    updateStorm(dt);

    if (gameState === STATE.PLAYING) {
      updatePlaying(dt);
    } else if (gameState === STATE.JUMPSCARE) {
      jumpscareElapsed += dt;
      jumpscareTimer -= dt;
      if (jumpscareTimer <= 0) {
        document.body.classList.remove("jumpscare");
        els.statGoTime.textContent = formatTime(runTime);
        els.statGoKey.textContent = player.hasKey ? "Found" : "Not Found";
        els.statGoHidden.textContent = String(timesHidden);
        showScreen(STATE.GAMEOVER);
      }
    }

    renderScene();
    renderFX();
    requestAnimationFrame(loop);
  }
  window.DarkHouse.Game = {
    startGame,
    triggerJumpscare,
    getPlayer: () => player,
    getMonster: () => monster,
    getMap: () => map,
    getJumpscareGoal: () => jumpscareGoal,
  };

  requestAnimationFrame(loop);
})();

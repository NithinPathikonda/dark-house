(function () {
  window.DarkHouse = window.DarkHouse || {};
  const { clamp, dist2D, lerpAngle, Mat4, normalizeAngle } = window.DarkHouse.Math;

  const HEAD_METRICS = {
    headCenterY: 2.20,
    headTopY: 2.46,
    chinY: 1.98,
    eyesY: 2.24,
    headForwardOffset: 0.22,
  };

  function buildMonsterMeshes(renderer) {
    const { MeshBuilder } = window.DarkHouse.Renderer;

    // 1. Hunched emaciated torso with curved spine, ribs, and dorsal vertebrae
    const torsoB = new MeshBuilder();
    torsoB.addTaperedTube([
      { x: 0, y: -0.34, z: 0.04, rx: 0.17, rz: 0.12 },
      { x: 0, y: -0.18, z: 0.02, rx: 0.15, rz: 0.11 },
      { x: 0, y: 0.0, z: -0.01, rx: 0.21, rz: 0.14 },
      { x: 0, y: 0.18, z: -0.04, rx: 0.26, rz: 0.15 },
      { x: 0, y: 0.31, z: -0.07, rx: 0.28, rz: 0.13 },
      { x: 0, y: 0.39, z: -0.09, rx: 0.17, rz: 0.09 },
    ], 14, 1.0);

    // Curved ribcage arcs wrapping tightly around the gaunt chest
    const ribHeights = [0.22, 0.11, 0.0, -0.10];
    for (let i = 0; i < ribHeights.length; i++) {
      const ry = ribHeights[i];
      const span = 0.195 - i * 0.018;
      const fwd = -0.135 + i * 0.01;
      for (const side of [-1, 1]) {
        torsoB.addTaperedTube([
          { x: side * 0.03, y: ry + 0.025, z: 0.085, rx: 0.022, rz: 0.02 },
          { x: side * (span * 0.85), y: ry + 0.01, z: 0.03, rx: 0.024, rz: 0.022 },
          { x: side * (span * 1.05), y: ry - 0.012, z: fwd * 0.45, rx: 0.022, rz: 0.02 },
          { x: side * (span * 0.62), y: ry - 0.03, z: fwd - 0.02, rx: 0.019, rz: 0.018 },
          { x: side * 0.02, y: ry - 0.036, z: fwd - 0.032, rx: 0.016, rz: 0.015 },
        ], 8, 1.0);
      }
    }

    // Protruding dorsal vertebrae ridge along hunched back
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      torsoB.addDeformedSphere(0, -0.25 + t * 0.62, 0.13 - t * 0.06, 0.042, 0.036, 0.052, 7, 9);
    }

    // Collarbones
    for (const side of [-1, 1]) {
      torsoB.addTaperedTube([
        { x: side * 0.02, y: 0.30, z: -0.14, rx: 0.022, rz: 0.02 },
        { x: side * 0.16, y: 0.33, z: -0.12, rx: 0.024, rz: 0.022 },
        { x: side * 0.29, y: 0.31, z: -0.07, rx: 0.032, rz: 0.028 },
      ], 7, 1.0);
    }

    // 2. Narrow skeletal pelvis
    const pelvisB = new MeshBuilder();
    pelvisB.addDeformedSphere(0, 0, 0, 0.22, 0.15, 0.14, 12, 16, (ux, uy, uz, lx, ly, lz) => {
      // Pinched hip crest with slightly hollow front
      const hipFlare = 1.0 + (uy > 0 ? 0.16 * Math.abs(ux) : -0.18 * (1 - uy));
      const indent = uz < -0.5 ? 0.85 : 1.0;
      return [lx * hipFlare, ly, lz * indent];
    });

    // 3. Curved forward-leaning emaciated neck with tendons
    const neckB = new MeshBuilder();
    neckB.addTaperedTube([
      { x: 0, y: -0.16, z: 0.05, rx: 0.085, rz: 0.078 },
      { x: 0, y: -0.05, z: 0.01, rx: 0.068, rz: 0.068 },
      { x: 0, y: 0.07, z: -0.03, rx: 0.062, rz: 0.064 },
      { x: 0, y: 0.17, z: -0.05, rx: 0.072, rz: 0.072 },
    ], 12, 1.0);
    for (const side of [-1, 1]) {
      neckB.addTaperedTube([
        { x: side * 0.06, y: -0.15, z: -0.01, rx: 0.016, rz: 0.016 },
        { x: side * 0.048, y: 0.01, z: -0.05, rx: 0.014, rz: 0.014 },
        { x: side * 0.055, y: 0.15, z: -0.07, rx: 0.015, rz: 0.015 },
      ], 6, 1.0);
    }

    // 4. Sculpted gaunt cranium with rounded brow, angry ridge, deep sunken sockets, gaunt cheeks
    const skullB = new MeshBuilder();
    skullB.addDeformedSphere(0, 0, 0, 0.185, 0.215, 0.195, 24, 28, (ux, uy, uz, lx, ly, lz) => {
      let x = lx;
      let y = ly;
      let z = lz;

      // Broaden upper temples slightly so the skull reads human/gaunt rather than a pointy egg
      if (uy > 0.25) {
        y = Math.min(y, 0.195 + (uy - 0.25) * 0.035);
        x *= 1.0 + (1 - Math.abs(uy - 0.55)) * 0.06;
      }

      // Narrow gaunt lower face & cheekbones
      if (uy < 0) {
        const taper = 1.0 + uy * 0.30;
        x *= taper;
        if (uz < 0) z *= 0.94 + uy * 0.16;
      }

      // Front face (-Z) sculpting
      if (uz < -0.1) {
        const front = clamp((-uz - 0.1) / 0.9, 0, 1);

        // Heavy overhanging angry brow ridge dipping slightly toward center nose bridge
        const browY = 0.28 + Math.min(0.08, Math.abs(ux) * 0.16);
        const brow = Math.exp(-Math.pow((uy - browY) / 0.11, 2)) * front;
        z -= brow * 0.056;

        // Deep concave eye sockets beneath the brow
        const lEye = Math.exp(-(Math.pow((ux + 0.38) / 0.24, 2) + Math.pow((uy - 0.09) / 0.19, 2))) * front;
        const rEye = Math.exp(-(Math.pow((ux - 0.38) / 0.24, 2) + Math.pow((uy - 0.09) / 0.19, 2))) * front;
        z += (lEye + rEye) * 0.095;

        // Sharp cheekbones framing hollow gaunt cheeks
        const lCheek = Math.exp(-(Math.pow((ux + 0.56) / 0.18, 2) + Math.pow((uy + 0.10) / 0.12, 2))) * front;
        const rCheek = Math.exp(-(Math.pow((ux - 0.56) / 0.18, 2) + Math.pow((uy + 0.10) / 0.12, 2))) * front;
        x += (rCheek - lCheek) * 0.028;
        z -= (lCheek + rCheek) * 0.026;

        const lHollow = Math.exp(-(Math.pow((ux + 0.44) / 0.20, 2) + Math.pow((uy + 0.36) / 0.20, 2))) * front;
        const rHollow = Math.exp(-(Math.pow((ux - 0.44) / 0.20, 2) + Math.pow((uy + 0.36) / 0.20, 2))) * front;
        z += (lHollow + rHollow) * 0.052;
        x -= (rHollow - lHollow) * 0.024;

        // Recessed hollow nasal cleft between the eyes
        const nose = Math.exp(-(Math.pow(ux / 0.13, 2) + Math.pow((uy + 0.15) / 0.17, 2))) * front;
        z += nose * 0.068;

        // Recess lower mouth interior so the open screaming maw reads deeply hollow
        const mouthRecess = Math.exp(-(Math.pow(ux / 0.42, 2) + Math.pow((uy + 0.55) / 0.26, 2))) * front;
        z += mouthRecess * 0.08;
      }

      return [x, y, z];
    });

    // Dark recessed orbital socket bowls (stay pitch-dark even under close flashlight)
    const socketB = new MeshBuilder();
    socketB.addDeformedSphere(0, 0, 0, 0.048, 0.041, 0.028, 12, 14);

    // Dark hollow nasal cleft
    const noseB = new MeshBuilder();
    noseB.addDeformedSphere(0, 0, 0, 0.021, 0.032, 0.020, 9, 10, (ux, uy, uz, lx, ly, lz) => {
      const flare = uy < 0 ? 1.0 - uy * 0.48 : 1.0 - uy * 0.35;
      return [lx * flare, ly, lz];
    });

    // Pitch-black hollow mouth interior void
    const mouthVoidB = new MeshBuilder();
    mouthVoidB.addDeformedSphere(0, 0, 0, 0.090, 0.072, 0.058, 12, 14);

    // Upper teeth hanging clearly from upper gumline arch in front of the dark mouth void
    const upperTeethB = new MeshBuilder();
    const toothXs = [-0.062, -0.038, -0.013, 0.013, 0.038, 0.062];
    for (let i = 0; i < toothXs.length; i++) {
      const tx = toothXs[i];
      const tz = -0.172 + Math.abs(tx) * 0.40;
      const th = i === 1 || i === 4 ? 0.044 : 0.034 + (i % 2) * 0.006;
      upperTeethB.addTaperedTube([
        { x: tx, y: -0.072, z: tz, rx: 0.0105, rz: 0.009 },
        { x: tx * 0.96, y: -0.072 - th, z: tz + 0.003, rx: 0.0022, rz: 0.0022 },
      ], 6, 1.0);
    }

    // 5. Clean U-shaped lower mandible (hinged downward with negative rotateX — no beak!)
    const jawB = new MeshBuilder();
    jawB.addTaperedTube([
      { x: -0.100, y: 0.005, z: 0.015, rx: 0.026, rz: 0.028 },
      { x: -0.084, y: -0.054, z: -0.064, rx: 0.026, rz: 0.028 },
      { x: -0.052, y: -0.092, z: -0.130, rx: 0.028, rz: 0.030 },
      { x: 0.0, y: -0.102, z: -0.150, rx: 0.034, rz: 0.032 },
      { x: 0.052, y: -0.092, z: -0.130, rx: 0.028, rz: 0.030 },
      { x: 0.084, y: -0.054, z: -0.064, rx: 0.026, rz: 0.028 },
      { x: 0.100, y: 0.005, z: 0.015, rx: 0.026, rz: 0.028 },
    ], 10, 1.0);

    // Lower teeth rising clearly along the mandible arch in front of the mouth void
    const teethB = new MeshBuilder();
    for (let i = 0; i < toothXs.length; i++) {
      const tx = toothXs[i];
      const tz = -0.154 + Math.abs(tx) * 0.40;
      const th = i === 0 || i === 5 ? 0.042 : 0.032 + ((i + 1) % 2) * 0.008;
      teethB.addTaperedTube([
        { x: tx, y: -0.082, z: tz, rx: 0.010, rz: 0.0085 },
        { x: tx * 0.96, y: -0.082 + th, z: tz - 0.002, rx: 0.0022, rz: 0.0022 },
      ], 6, 1.0);
    }

    // 6. Small glowing pinprick eyeball staring out of deep dark orbital socket
    const eyeB = new MeshBuilder();
    eyeB.addDeformedSphere(0, 0, 0, 0.012, 0.010, 0.012, 10, 12);

    // 7. Upper limb (start tube tucked inside closed shoulder sphere so no flat cap pokes out)
    const upperLimbB = new MeshBuilder();
    upperLimbB.addDeformedSphere(0, 0, 0, 0.082, 0.082, 0.082, 12, 14);
    upperLimbB.addTaperedTube([
      { x: 0, y: -0.04, z: 0, rx: 0.062, rz: 0.062 },
      { x: 0.010, y: -0.19, z: -0.012, rx: 0.050, rz: 0.052 },
      { x: 0.006, y: -0.36, z: -0.014, rx: 0.045, rz: 0.047 },
      { x: 0, y: -0.52, z: 0, rx: 0.054, rz: 0.054 },
    ], 10, 1.0);
    upperLimbB.addDeformedSphere(0, -0.54, 0, 0.064, 0.062, 0.064, 10, 12);

    // 8. Lower limb (gaunt curved forearm / shin tapering toward ankle/wrist)
    const lowerLimbB = new MeshBuilder();
    lowerLimbB.addTaperedTube([
      { x: 0, y: 0.0, z: 0, rx: 0.056, rz: 0.056 },
      { x: 0, y: -0.18, z: 0.015, rx: 0.044, rz: 0.048 },
      { x: 0, y: -0.38, z: 0.01, rx: 0.036, rz: 0.038 },
      { x: 0, y: -0.56, z: -0.005, rx: 0.038, rz: 0.042 },
    ], 10, 1.0);
    lowerLimbB.addDeformedSphere(0, -0.56, 0, 0.048, 0.044, 0.052, 8, 10);

    // 9. Gaunt hand + 4 long curved splayed claws
    const handB = new MeshBuilder();
    handB.addDeformedSphere(0, -0.06, 0, 0.054, 0.078, 0.032, 9, 11);
    const clawSpecs = [
      { ox: -0.044, curl: -0.065, len: 0.22, splay: -0.045 },
      { ox: -0.016, curl: -0.082, len: 0.26, splay: -0.015 },
      { ox: 0.016, curl: -0.080, len: 0.25, splay: 0.015 },
      { ox: 0.042, curl: -0.060, len: 0.20, splay: 0.048 },
    ];
    for (const c of clawSpecs) {
      handB.addTaperedTube([
        { x: c.ox, y: -0.11, z: -0.006, rx: 0.013, rz: 0.012 },
        { x: c.ox + c.splay * 0.6, y: -0.11 - c.len * 0.45, z: -0.016 + c.curl * 0.25, rx: 0.0095, rz: 0.009 },
        { x: c.ox + c.splay, y: -0.11 - c.len * 0.85, z: -0.010 + c.curl * 0.72, rx: 0.006, rz: 0.006 },
        { x: c.ox + c.splay * 1.15, y: -0.11 - c.len * 1.05, z: c.curl * 1.05, rx: 0.0018, rz: 0.0018 },
      ], 6, 1.0);
    }

    // 10. Gaunt clawed feet
    const footB = new MeshBuilder();
    footB.addTaperedTube([
      { x: 0, y: 0.02, z: 0.05, rx: 0.05, rz: 0.045 },
      { x: 0, y: 0.01, z: -0.07, rx: 0.062, rz: 0.040 },
      { x: 0, y: 0.0, z: -0.20, rx: 0.045, rz: 0.024 },
    ], 8, 1.0);

    return {
      torso: renderer.createMesh(torsoB),
      pelvis: renderer.createMesh(pelvisB),
      neck: renderer.createMesh(neckB),
      skull: renderer.createMesh(skullB),
      socket: renderer.createMesh(socketB),
      nose: renderer.createMesh(noseB),
      mouthVoid: renderer.createMesh(mouthVoidB),
      upperTeeth: renderer.createMesh(upperTeethB),
      jaw: renderer.createMesh(jawB),
      teeth: renderer.createMesh(teethB),
      eye: renderer.createMesh(eyeB),
      upperLimb: renderer.createMesh(upperLimbB),
      lowerLimb: renderer.createMesh(lowerLimbB),
      hand: renderer.createMesh(handB),
      foot: renderer.createMesh(footB),
    };
  }

  class Monster {
    constructor(map) {
      this.map = map;
      this.meshes = null;
      this.reset();
    }

    getHeadFrameMetrics() {
      return HEAD_METRICS;
    }

    ensureMeshes(renderer) {
      if (!this.meshes) {
        this.meshes = buildMonsterMeshes(renderer);
      }
      return this.meshes;
    }

    reset() {
      this.x = this.map.monsterSpawn.x;
      this.z = this.map.monsterSpawn.z;
      this.yaw = Math.PI; // facing South into the kitchen
      this.state = "PATROL"; // PATROL | INVESTIGATE | CHASE | SEARCH
      this.path = [];
      this.repathTimer = 0;
      this.searchTimer = 0;
      this.doorPauseTimer = 0;
      this.activeDoor = null;
      this.targetPos = null;
      this.lastSeenPlayer = null;
      this.stridePhase = 0;
      this.lastStrideStep = 0;
      this.graceTimer = 7.0;
      this.keyGraceTimer = 0;
      this.telegraphTimer = 0;
      this.awareness = 0;
      this.warnedThisSight = false;
      this.escalated = false;
      this.sawWardrobeId = null;
      this.spottedCooldown = 0;
      this.alertFlash = 0;
      this.pickNextPatrolWaypoint(null);
    }

    escalateAfterKey(playerX, playerZ, audio, playerRight) {
      this.escalated = true;
      this.keyGraceTimer = 2.6;
      this.telegraphTimer = 1.6;
      this.awareness = 0;
      this.warnedThisSight = false;

      // Ensure fair reaction distance if monster happened to be lurking out of sight nearby
      const d = dist2D(this.x, this.z, playerX, playerZ);
      const los = this.map.hasLineOfSight(this.x, this.z, playerX, playerZ);
      if (!los && d < 13.5) {
        let bestBand = null;
        let bestBandDist = Infinity;
        let farthest = null;
        let farthestDist = -1;
        for (const wp of this.map.waypoints) {
          const wd = dist2D(wp.x, wp.z, playerX, playerZ);
          const wpLos = this.map.hasLineOfSight(wp.x, wp.z, playerX, playerZ);
          if (wpLos) continue;
          if (wd >= 14.0 && wd <= 24.0 && wd < bestBandDist) {
            bestBandDist = wd;
            bestBand = wp;
          }
          if (wd > farthestDist) {
            farthestDist = wd;
            farthest = wp;
          }
        }
        const chosen = bestBand || farthest;
        if (chosen) {
          this.x = chosen.x;
          this.z = chosen.z;
          this.activeDoor = null;
          this.doorPauseTimer = 0;
        }
      }

      if (audio && audio.playKeyEscalationTelegraph) {
        audio.playKeyEscalationTelegraph([playerX, 1.6, playerZ], playerRight || [1, 0, 0], this.x, this.z);
      }

      if (this.state !== "CHASE") {
        this.state = "INVESTIGATE";
        this.targetPos = { x: playerX, z: playerZ };
        this.searchTimer = 2.6;
        this.path = this.map.findPath(this.x, this.z, playerX, playerZ);
        this.repathTimer = 1.2;
      }
    }

    investigate(x, z) {
      if (this.state === "CHASE") return;
      this.state = "INVESTIGATE";
      this.targetPos = { x, z };
      this.searchTimer = 2.6;
      this.path = this.map.findPath(this.x, this.z, x, z);
      this.repathTimer = 1.2;
    }

    hearNoise(x, z, radius) {
      if (this.graceTimer > 0) return;
      const mult = this.escalated ? 1.28 : 1.0;
      if (dist2D(this.x, this.z, x, z) <= radius * mult) {
        this.investigate(x, z);
      }
    }

    pickNextPatrolWaypoint(playerPos) {
      const wps = this.map.waypoints;
      // Dread director: slightly bias patrol choices toward player's side of the house after grace period
      let best = wps[Math.floor(Math.random() * wps.length)];
      if (playerPos && this.graceTimer <= 0 && Math.random() < (this.escalated ? 0.65 : 0.42)) {
        let bestScore = Infinity;
        for (let i = 0; i < 4; i++) {
          const cand = wps[Math.floor(Math.random() * wps.length)];
          const dMonster = dist2D(this.x, this.z, cand.x, cand.z);
          if (dMonster < 4.5) continue;
          const dPlayer = dist2D(playerPos[0], playerPos[2], cand.x, cand.z);
          if (dPlayer < bestScore) {
            bestScore = dPlayer;
            best = cand;
          }
        }
      }
      this.targetPos = { x: best.x, z: best.z };
      this.path = this.map.findPath(this.x, this.z, best.x, best.z);
      this.repathTimer = 3.0;
    }

    canSeePlayer(player) {
      if (this.graceTimer > 0) return false;
      const d = dist2D(this.x, this.z, player.x, player.z);

      // If safely hidden inside a wardrobe (and monster didn't see player enter it)
      if (player.hiddenIn) {
        if (this.sawWardrobeId && this.sawWardrobeId === player.hiddenIn.id) {
          return d < 12.0;
        }
        return false;
      }

      // Close sixth-sense awareness regardless of facing
      if (d < 2.2 && this.map.hasLineOfSight(this.x, this.z, player.x, player.z)) {
        return true;
      }

      let sightRange = 6.0;
      if (player.flashlightOn && player.flashPower > 0.08) {
        sightRange = 13.5;
      } else if (player.crouching) {
        sightRange = 4.0;
      }

      if (d > sightRange) return false;

      // Vision cone (~124 deg FOV)
      const angleToPlayer = Math.atan2(player.x - this.x, -(player.z - this.z));
      const diff = Math.abs(normalizeAngle(angleToPlayer - this.yaw));
      if (diff > 1.08 && d > 3.2) return false;

      return this.map.hasLineOfSight(this.x, this.z, player.x, player.z);
    }

    update(dt, player, audio, callbacks) {
      if (this.graceTimer > 0) this.graceTimer = Math.max(0, this.graceTimer - dt);
      if (this.keyGraceTimer > 0) this.keyGraceTimer = Math.max(0, this.keyGraceTimer - dt);
      if (this.spottedCooldown > 0) this.spottedCooldown = Math.max(0, this.spottedCooldown - dt);
      if (this.alertFlash > 0) this.alertFlash = Math.max(0, this.alertFlash - dt);

      // Telegraph wind-up pause (monster visibly rears/twitches before rushing)
      if (this.telegraphTimer > 0) {
        this.telegraphTimer = Math.max(0, this.telegraphTimer - dt);
        if (this.map.hasLineOfSight(this.x, this.z, player.x, player.z)) {
          const desiredYaw = Math.atan2(player.x - this.x, -(player.z - this.z));
          this.yaw = lerpAngle(this.yaw, desiredYaw, clamp(dt * 8.0, 0, 1));
        }
        this.stridePhase += dt * 3.0;
        return;
      }

      const dToPlayer = dist2D(this.x, this.z, player.x, player.z);
      const seesPlayer = this.canSeePlayer(player);

      if (seesPlayer) {
        const wasChasing = this.state === "CHASE";
        if (this.keyGraceTimer > 0) {
          // Slower progressive awareness ramp applies ONLY during the post-key grace period
          if (this.state !== "CHASE") {
            const rate = dToPlayer < 2.8 ? 3.5 : 1.8;
            this.awareness = Math.min(1.0, this.awareness + dt * rate);
            this.alertFlash = Math.max(this.alertFlash, this.awareness);
            if (!this.warnedThisSight && this.awareness > 0.1) {
              if (this.spottedCooldown <= 0) {
                audio.playChaseSting();
                this.spottedCooldown = 4.0;
              }
              this.warnedThisSight = true;
            }
            if (this.awareness >= 1.0) {
              this.state = "CHASE";
              this.lastSeenPlayer = { x: player.x, z: player.z };
              this.searchTimer = 4.5;
            }
          } else {
            this.awareness = 1.0;
            this.lastSeenPlayer = { x: player.x, z: player.z };
            this.searchTimer = 4.5;
            this.alertFlash = 1.0;
          }
        } else {
          // Outside key grace period: immediate detection matching dark-house-plain
          this.state = "CHASE";
          this.awareness = 1.0;
          this.lastSeenPlayer = { x: player.x, z: player.z };
          this.searchTimer = 4.5;
          this.alertFlash = 1.0;
          if (!wasChasing && this.spottedCooldown <= 0) {
            audio.playChaseSting();
            this.spottedCooldown = 4.0;
          }
          // Check catch condition
          const catchDist = player.hiddenIn && this.sawWardrobeId === player.hiddenIn.id ? 1.85 : 1.15;
          if (dToPlayer < catchDist && this.map.hasLineOfSight(this.x, this.z, player.x, player.z)) {
            callbacks.onCatch();
            return;
          }
          // Catch compromised wardrobe player standing right in front of it
          if (player.hiddenIn && this.sawWardrobeId === player.hiddenIn.id && dist2D(this.x, this.z, player.hiddenIn.standPos.x, player.hiddenIn.standPos.z) < 1.35) {
            callbacks.onCatch();
            return;
          }
        }
      } else {
        this.awareness = Math.max(0, this.awareness - dt * 0.9);
        if (this.awareness < 0.05) {
          this.warnedThisSight = false;
        }
        if (this.state === "CHASE") {
          // Broke LOS: switch to searching around last seen position
          this.state = "SEARCH";
          this.targetPos = this.lastSeenPlayer ? { ...this.lastSeenPlayer } : { x: this.x, z: this.z };
          this.path = this.map.findPath(this.x, this.z, this.targetPos.x, this.targetPos.z);
          this.searchTimer = 4.8;
        }
      }

      // If banging on a closed door, pause and then burst it open
      if (this.doorPauseTimer > 0) {
        this.doorPauseTimer -= dt;
        if (this.doorPauseTimer <= 0 && this.activeDoor) {
          this.activeDoor.targetOpen = 1;
          this.activeDoor.openAmount = Math.max(this.activeDoor.openAmount, 0.25);
          audio.playDoorBash([player.x, 1.6, player.z], player.rightVec, this.activeDoor.x, this.activeDoor.z);
          this.activeDoor = null;
        }
        return;
      }

      // Repath logic
      this.repathTimer -= dt;
      if (this.state === "CHASE" && this.lastSeenPlayer && this.repathTimer <= 0) {
        const goal = player.hiddenIn && this.sawWardrobeId === player.hiddenIn.id ? player.hiddenIn.standPos : this.lastSeenPlayer;
        this.path = this.map.findPath(this.x, this.z, goal.x, goal.z);
        this.repathTimer = 0.35;
      }

      // Determine movement speed
      let speed = this.escalated ? 2.65 : 2.18;
      if (this.state === "INVESTIGATE") speed = this.escalated ? 2.9 : 2.5;
      if (this.state === "SEARCH") speed = this.escalated ? 3.1 : 2.85;
      if (this.state === "CHASE") speed = this.escalated ? 3.72 : 3.55;

      // Advance along path
      let moved = false;
      if (this.path.length > 0) {
        const next = this.path[0];
        // Handle closed doors in path
        if (next.door && next.door.openAmount < 0.55) {
          const dToDoor = dist2D(this.x, this.z, next.door.x, next.door.z);
          if (dToDoor < 1.65) {
            this.activeDoor = next.door;
            this.doorPauseTimer = 0.95;
            audio.playDoorBash([player.x, 1.6, player.z], player.rightVec, next.door.x, next.door.z);
            return;
          }
        }

        const dx = next.x - this.x;
        const dz = next.z - this.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d < 0.32) {
          this.path.shift();
        } else {
          const step = Math.min(d, speed * dt);
          const nx = this.x + (dx / d) * step;
          const nz = this.z + (dz / d) * step;
          this.x = nx;
          this.z = nz;
          const desiredYaw = Math.atan2(dx, -dz);
          this.yaw = lerpAngle(this.yaw, desiredYaw, clamp(dt * (this.state === "CHASE" ? 10 : 6), 0, 1));
          moved = true;
        }
      } else {
        // Reached destination
        if (this.state === "INVESTIGATE" || this.state === "SEARCH") {
          this.searchTimer -= dt;
          // Eerie slow head sweep left and right
          this.yaw += Math.sin(performance.now() * 0.0022) * dt * 1.4;
          if (this.searchTimer <= 0) {
            this.state = "PATROL";
            this.sawWardrobeId = null;
            this.pickNextPatrolWaypoint([player.x, 1.6, player.z]);
          }
        } else if (this.state === "PATROL") {
          this.pickNextPatrolWaypoint([player.x, 1.6, player.z]);
        }
      }

      // Synced heavy stalking footsteps
      if (moved) {
        const rate = this.state === "CHASE" ? 9.6 : 5.4;
        this.stridePhase += dt * rate;
        const stepIndex = Math.floor(this.stridePhase / Math.PI);
        if (stepIndex !== this.lastStrideStep) {
          this.lastStrideStep = stepIndex;
          const los = this.map.hasLineOfSight(this.x, this.z, player.x, player.z);
          audio.playMonsterStep([player.x, 1.6, player.z], player.rightVec, this.x, this.z, los);
        }
      } else {
        this.stridePhase += dt * 1.4;
      }
    }

    draw(renderer, time, isJumpscare) {
      const m = this.ensureMeshes(renderer);
      const telegraphing = this.telegraphTimer > 0;
      const chasing = this.state === "CHASE" || isJumpscare;
      const sway = Math.sin(this.stridePhase);
      const bob = isJumpscare
        ? Math.sin(time * 36.0) * 0.015
        : Math.abs(Math.cos(this.stridePhase)) * (chasing ? 0.085 : 0.04);
      const twitch = (chasing || telegraphing)
        ? Math.sin(time * (telegraphing ? 34.0 : 28.0)) * 0.085
        : Math.sin(time * 2.1) * 0.032;

      const root = Mat4.identity();
      Mat4.translate(root, this.x, bob, this.z, root);
      // Negate yaw so local -Z (face) matches forwardFromYawPitch(yaw) = (+sin(yaw), 0, -cos(yaw))
      Mat4.rotateY(root, -this.yaw, root);

      const skinTint = [0.42, 0.37, 0.35];
      const darkTint = [0.16, 0.13, 0.14];
      const headTint = [0.58, 0.51, 0.47];
      const teethTint = [0.88, 0.80, 0.64];
      const eyeEmissive = (chasing || telegraphing) ? [2.1, 0.42, 0.25] : [1.1, 0.88, 0.52];

      const drawLocal = (mesh, parent, pos, rot, scale, tex, tint, emissive, shine) => {
        const local = Mat4.fromTRS(pos, rot, scale);
        const world = Mat4.multiply(parent, local);
        renderer.drawMesh(mesh, tex || "monster", world, tint || skinTint, emissive || [0, 0, 0], shine !== undefined ? shine : 14);
        return world;
      };

      // Pelvis
      const pelvisW = drawLocal(m.pelvis, root, [0, 1.09, 0.01], [0.06, 0, 0], [1, 1, 1], "monster", darkTint, [0, 0, 0], 10);

      // Articulated legs (upper -> knee -> lower -> foot)
      const legSwing = isJumpscare ? 0.08 : sway * (chasing ? 0.42 : 0.24);
      for (const side of [-1, 1]) {
        const swing = side * legSwing;
        const hipM = drawLocal(m.upperLimb, pelvisW, [side * 0.16, -0.02, 0], [swing, 0, side * 0.03], [1.02, 1.02, 1.05], "monster", darkTint, [0, 0, 0], 10);
        const kneeBend = Math.max(0.08, -swing * 0.65 + 0.12);
        const shinM = drawLocal(m.lowerLimb, hipM, [0, -0.54, 0], [kneeBend, 0, 0], [0.92, 1.0, 0.94], "monster", darkTint, [0, 0, 0], 10);
        drawLocal(m.foot, shinM, [0, -0.56, 0], [-kneeBend * 0.6 - swing * 0.4, side * 0.08, 0], [1, 1, 1], "monster", darkTint, [0, 0, 0], 8);
      }

      // Hunched organic torso (rears slightly back while telegraphing)
      const hunch = telegraphing ? -0.06 : (isJumpscare ? 0.18 : chasing ? 0.24 : 0.15);
      const torsoW = drawLocal(m.torso, pelvisW, [0, 0.42, -0.02], [hunch, twitch * 0.25, twitch * 0.3], [1, 1, 1], "monster", skinTint, [0, 0, 0], 16);

      // Curved neck
      const neckW = drawLocal(m.neck, torsoW, [0, 0.42, -0.09], [hunch * 0.45, twitch * 0.8, twitch * 0.6], [1, 1, 1], "monster", skinTint, [0, 0, 0], 14);

      // Sculpted gaunt skull (consistent world top around y=2.46 for jumpscare headroom)
      const headPitch = isJumpscare ? -0.04 : (telegraphing ? -0.18 : 0.04);
      const headTilt = isJumpscare ? twitch * 0.55 : twitch * 1.45;
      const headW = drawLocal(m.skull, neckW, [0, 0.23, -0.07], [headPitch, twitch * 0.7, headTilt], [1, 1, 1], "monster", headTint, [0.02, 0.015, 0.015], 18);

      // Deep dark sunken eye sockets (unlit matte pitch-black hollows)
      drawLocal(m.socket, headW, [-0.070, 0.022, -0.148], [0.06, -0.12, -0.14], [1, 1, 1], "white", [0.010, 0.006, 0.008], [0, 0, 0], 1);
      drawLocal(m.socket, headW, [0.070, 0.022, -0.148], [0.06, 0.12, 0.14], [1, 1, 1], "white", [0.010, 0.006, 0.008], [0, 0, 0], 1);

      // Pinprick glowing eyes seated deep inside the dark recessed eye sockets
      drawLocal(m.eye, headW, [-0.070, 0.021, -0.172], [0, 0, 0], [1, 1, 1], "white", [1, 1, 1], eyeEmissive, 48);
      drawLocal(m.eye, headW, [0.070, 0.021, -0.172], [0, 0, 0], [1, 1, 1], "white", [1, 1, 1], eyeEmissive, 48);

      // Hollow nasal cleft
      drawLocal(m.nose, headW, [0, -0.032, -0.174], [0.1, 0, 0], [1, 1, 1], "white", [0.016, 0.011, 0.012], [0, 0, 0], 1);

      // Deep dark screaming mouth void + upper teeth
      drawLocal(m.mouthVoid, headW, [0, -0.126, -0.124], [0, 0, 0], [1, 1, 1], "white", [0.010, 0.003, 0.005], [0, 0, 0], 1);
      drawLocal(m.upperTeeth, headW, [0, 0, 0], [0, 0, 0], [1, 1, 1], "white", teethTint, [0.12, 0.10, 0.07], 24);

      // Hinged lower jaw swung DOWNWARD (negative X rotation) + lower bone teeth
      const jawOpen = isJumpscare ? -0.58 : (telegraphing ? -0.44 : chasing ? -0.38 : -0.14);
      const jawW = drawLocal(m.jaw, headW, [0, -0.092, -0.025], [jawOpen, 0, 0], [1, 1, 1], "monster", headTint, [0.0, 0.0, 0.0], 12);
      drawLocal(m.teeth, jawW, [0, 0, 0], [0, 0, 0], [1, 1, 1], "white", teethTint, [0.12, 0.10, 0.07], 24);

      // Long grasping arms + curled claw hands
      const armPitch = isJumpscare
        ? -1.18
        : telegraphing
          ? -0.78
          : chasing
            ? -1.08
            : -0.22;
      const armOut = isJumpscare ? 0.26 : (telegraphing ? 0.44 : 0.14);
      for (const side of [-1, 1]) {
        const swing = isJumpscare ? Math.sin(time * 24 + side) * 0.05 : -side * sway * (chasing ? 0.14 : 0.2);
        const upperM = drawLocal(
          m.upperLimb,
          torsoW,
          [side * 0.29, 0.30, -0.07],
          [armPitch + swing, side * 0.12, side * armOut],
          [0.82, 1.05, 0.82],
          "monster",
          skinTint,
          [0, 0, 0],
          14
        );
        const elbowBend = isJumpscare ? -0.35 : (telegraphing ? -0.55 : -0.28);
        const foreM = drawLocal(
          m.lowerLimb,
          upperM,
          [0, -0.54, 0],
          [elbowBend, 0, -side * 0.08],
          [0.78, 1.0, 0.78],
          "monster",
          darkTint,
          [0, 0, 0],
          14
        );
        drawLocal(
          m.hand,
          foreM,
          [0, -0.55, 0],
          [0.12, side * 0.18, 0],
          [1, 1, 1],
          "monster",
          headTint,
          [0.01, 0.01, 0.01],
          16
        );
      }
    }
  }

  window.DarkHouse.Monster = { Monster };
})();

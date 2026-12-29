(function () {
  window.DarkHouse = window.DarkHouse || {};
  const { clamp, Vec3 } = window.DarkHouse.Math;

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noiseBuffer = null;
      this.droneGain = null;
      this.dreadGain = null;
      this.rainGain = null;
      this.started = false;
      this.heartbeatTimer = 0.6;
      this.creakTimer = 14 + Math.random() * 14;
      this.breathTimer = 1.8;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;

      const ctx = new AC();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(ctx.destination);
      this.master = master;

      // Prebuild 2.5s brown/pink-ish noise buffer
      const sr = ctx.sampleRate;
      const len = Math.floor(sr * 2.5);
      const buf = ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.045 * white) / 1.045;
        data[i] = lastOut * 2.8;
      }
      this.noiseBuffer = buf;

      // Ambient storm rain/wind loop
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = "bandpass";
      rainFilter.frequency.value = 620;
      rainFilter.Q.value = 0.55;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.0;
      rainSrc.connect(rainFilter).connect(rainGain).connect(master);
      rainSrc.start();
      this.rainGain = rainGain;

      // Dark detuned sub-bass ambient drone
      const droneGain = ctx.createGain();
      droneGain.gain.value = 0.0;
      const droneFilter = ctx.createBiquadFilter();
      droneFilter.type = "lowpass";
      droneFilter.frequency.value = 140;
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = "sawtooth";
      oscB.type = "triangle";
      oscA.frequency.value = 41.2;
      oscB.frequency.value = 42.35;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 35;
      lfo.connect(lfoGain).connect(droneFilter.frequency);
      oscA.connect(droneFilter);
      oscB.connect(droneFilter);
      droneFilter.connect(droneGain).connect(master);
      oscA.start();
      oscB.start();
      lfo.start();
      this.droneGain = droneGain;

      // Proximity dread swell oscillator
      const dreadGain = ctx.createGain();
      dreadGain.gain.value = 0.0;
      const dreadOsc = ctx.createOscillator();
      const dreadOsc2 = ctx.createOscillator();
      dreadOsc.type = "sawtooth";
      dreadOsc2.type = "sine";
      dreadOsc.frequency.value = 54.5;
      dreadOsc2.frequency.value = 58.1; // dissonant beat
      const dreadFilter = ctx.createBiquadFilter();
      dreadFilter.type = "lowpass";
      dreadFilter.frequency.value = 210;
      dreadOsc.connect(dreadFilter);
      dreadOsc2.connect(dreadFilter);
      dreadFilter.connect(dreadGain).connect(master);
      dreadOsc.start();
      dreadOsc2.start();
      this.dreadGain = dreadGain;

      this.started = true;
    }

    setAmbienceActive(active, intensity) {
      if (!this.ctx || !this.started) return;
      const now = this.ctx.currentTime;
      const rainTarget = active ? 0.12 : 0.06;
      const droneTarget = active ? 0.085 + (intensity || 0) * 0.05 : 0.04;
      this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.8);
      this.droneGain.gain.setTargetAtTime(droneTarget, now, 0.9);
    }

    computePan(playerPos, playerRight, worldX, worldZ) {
      const dx = worldX - playerPos[0];
      const dz = worldZ - playerPos[2];
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < 0.05) return { pan: 0, dist: 0 };
      const dot = (dx * playerRight[0] + dz * playerRight[2]) / dist;
      return { pan: clamp(dot, -0.95, 0.95), dist };
    }

    makePanner(panVal) {
      if (!this.ctx.createStereoPanner) {
        return this.master;
      }
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamp(panVal, -1, 1);
      p.connect(this.master);
      return p;
    }

    update(dt, state) {
      if (!this.ctx || !this.started || !state.active) return;
      const now = this.ctx.currentTime;

      const dist = state.monsterDist;
      const chasing = state.chasing;
      const nearFactor = clamp(1 - dist / 15.0, 0, 1);
      const dreadLevel = chasing ? 0.24 : nearFactor * nearFactor * 0.18;
      this.dreadGain.gain.setTargetAtTime(dreadLevel, now, 0.25);

      // Heartbeat pulse scaled by proximity / chase
      const stress = chasing ? 1.0 : clamp(1 - dist / 11.5, 0, 1);
      this.heartbeatTimer -= dt;
      if (stress > 0.12 && this.heartbeatTimer <= 0) {
        const bpm = 64 + stress * 84;
        this.heartbeatTimer = 60 / bpm;
        this.playHeartbeat(0.08 + stress * 0.34);
        if (state.onHeartbeat) state.onHeartbeat(stress);
      }

      // Monster raspy breathing when nearby
      this.breathTimer -= dt;
      if (dist < 11.5 && this.breathTimer <= 0) {
        this.breathTimer = chasing ? 0.9 + Math.random() * 0.3 : 1.7 + Math.random() * 0.7;
        const { pan } = this.computePan(state.playerPos, state.playerRight, state.monsterX, state.monsterZ);
        const att = clamp(1 - dist / 11.5, 0, 1);
        this.playMonsterBreath(pan, att * (state.monsterLOS ? 0.22 : 0.13));
      }

      // Random distant house creaks
      this.creakTimer -= dt;
      if (this.creakTimer <= 0) {
        this.creakTimer = 13 + Math.random() * 17;
        this.playHouseCreak();
      }
    }

    playHeartbeat(vol) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const beat = (offset, fStart, fEnd, g) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(fStart, now + offset);
        osc.frequency.exponentialRampToValueAtTime(fEnd, now + offset + 0.14);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.linearRampToValueAtTime(g, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.18);
        osc.connect(gain).connect(this.master);
        osc.start(now + offset);
        osc.stop(now + offset + 0.2);
      };
      beat(0, 62, 36, vol);
      beat(0.21, 52, 32, vol * 0.65);
    }

    playPlayerStep(isSprint, isCrouch, isTile) {
      if (!this.ctx || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const vol = isSprint ? 0.18 : isCrouch ? 0.045 : 0.1;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = isTile ? 1400 + Math.random() * 450 : 280 + Math.random() * 120;
      filter.Q.value = isTile ? 2.2 : 1.2;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (isTile ? 0.08 : 0.13));

      src.connect(filter).connect(gain).connect(this.master);
      src.start(now, Math.random() * 1.2, 0.16);
    }

    playMonsterStep(playerPos, playerRight, mx, mz, hasLOS) {
      if (!this.ctx || !this.noiseBuffer) return;
      const { pan, dist } = this.computePan(playerPos, playerRight, mx, mz);
      if (dist > 22) return;
      const att = Math.pow(clamp(1 - dist / 22, 0, 1), 1.45);
      const vol = att * (hasLOS ? 0.5 : 0.34);
      const now = this.ctx.currentTime;
      const dest = this.makePanner(pan);

      // Heavy thud
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(92 + Math.random() * 16, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(g).connect(dest);
      osc.start(now);
      osc.stop(now + 0.24);

      // Subtle scrape
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = hasLOS ? 520 : 280;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.0001, now);
      sg.gain.linearRampToValueAtTime(vol * 0.45, now + 0.02);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      src.connect(f).connect(sg).connect(dest);
      src.start(now, Math.random() * 1.0, 0.2);
    }

    playMonsterBreath(pan, vol) {
      if (!this.ctx || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const dest = this.makePanner(pan);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.setValueAtTime(520, now);
      f.frequency.linearRampToValueAtTime(290, now + 0.65);
      f.Q.value = 3.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.16);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
      src.connect(f).connect(g).connect(dest);
      src.start(now, Math.random() * 0.8, 0.76);
    }

    playHouseCreak() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const pan = (Math.random() - 0.5) * 1.6;
      const dest = this.makePanner(pan);
      const osc = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = "sawtooth";
      const base = 68 + Math.random() * 44;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.linearRampToValueAtTime(base * 0.66, now + 0.85);
      f.type = "bandpass";
      f.frequency.value = 260 + Math.random() * 180;
      f.Q.value = 5.0;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.045, now + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
      osc.connect(f).connect(g).connect(dest);
      osc.start(now);
      osc.stop(now + 1.0);
    }

    playThunder() {
      if (!this.ctx || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(420, now);
      f.frequency.exponentialRampToValueAtTime(75, now + 2.3);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
      src.connect(f).connect(g).connect(this.master);
      src.start(now, 0, 2.45);
    }

    playFlashlightClick(on) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(on ? 1600 : 1100, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.032);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
      osc.connect(g).connect(this.master);
      osc.start(now);
      osc.stop(now + 0.045);
    }

    playDoorCreak(opening) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(opening ? 130 : 185, now);
      osc.frequency.exponentialRampToValueAtTime(opening ? 225 : 102, now + 0.36);
      f.type = "bandpass";
      f.frequency.value = 380;
      f.Q.value = 6.0;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.09, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
      osc.connect(f).connect(g).connect(this.master);
      osc.start(now);
      osc.stop(now + 0.44);
    }

    playDoorBash(playerPos, playerRight, dx, dz) {
      if (!this.ctx || !this.noiseBuffer) return;
      const { pan, dist } = this.computePan(playerPos, playerRight, dx, dz);
      const att = clamp(1 - dist / 24, 0.12, 1);
      const dest = this.makePanner(pan);
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.25);
      g.gain.setValueAtTime(0.38 * att, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(g).connect(dest);
      osc.start(now);
      osc.stop(now + 0.3);
    }

    playLockedRattle() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      for (const offset of [0, 0.09]) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(220, now + offset);
        osc.frequency.exponentialRampToValueAtTime(88, now + offset + 0.06);
        g.gain.setValueAtTime(0.08, now + offset);
        g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.07);
        osc.connect(g).connect(this.master);
        osc.start(now + offset);
        osc.stop(now + offset + 0.08);
      }
    }

    playPickupKey() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = [880, 1174, 1568];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.065);
        g.gain.setValueAtTime(0.0001, now + idx * 0.065);
        g.gain.linearRampToValueAtTime(0.11, now + idx * 0.065 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.065 + 0.65);
        osc.connect(g).connect(this.master);
        osc.start(now + idx * 0.065);
        osc.stop(now + idx * 0.065 + 0.7);
      });
    }

    playPickupBattery() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.14);
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(g).connect(this.master);
      osc.start(now);
      osc.stop(now + 0.25);
    }

    playPaperRustle() {
      if (!this.ctx || !this.noiseBuffer) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = "highpass";
      f.frequency.value = 1800;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      src.connect(f).connect(g).connect(this.master);
      src.start(now, Math.random() * 0.5, 0.25);
    }

    playWardrobeToggle(entering) {
      if (!this.ctx) return;
      this.playDoorCreak(entering);
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(entering ? 120 : 160, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.28);
      g.gain.setValueAtTime(0.08, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      osc.connect(g).connect(this.master);
      osc.start(now + 0.12);
      osc.stop(now + 0.32);
    }

    playChaseSting() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const freqs = [220, 233.1, 466.2]; // minor 2nd + tritone tension
      freqs.forEach((f) => {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 0.88, now + 1.15);
        filt.type = "bandpass";
        filt.frequency.value = 950;
        filt.Q.value = 2.0;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.11, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
        osc.connect(filt).connect(g).connect(this.master);
        osc.start(now);
        osc.stop(now + 1.3);
      });
    }

    // Distinct spatialized warning shriek/groan when the key triggers escalation
    playKeyEscalationTelegraph(playerPos, playerRight, mx, mz) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const { pan, dist } = this.computePan(playerPos, playerRight, mx, mz);
      const att = clamp(1 - dist / 34, 0.35, 1.0);
      const dest = this.makePanner(pan);

      // Rising hollow metallic groan + distant roar telegraphing it heard the key
      const freqs = [96, 102.5, 198, 289];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = idx < 2 ? "sawtooth" : "triangle";
        osc.frequency.setValueAtTime(f * 0.85, now);
        osc.frequency.linearRampToValueAtTime(f * 1.42, now + 0.55);
        osc.frequency.exponentialRampToValueAtTime(f * 0.62, now + 1.55);
        filt.type = "bandpass";
        filt.frequency.value = idx < 2 ? 360 : 780;
        filt.Q.value = 3.2;
        const peak = (idx < 2 ? 0.14 : 0.08) * att;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
        osc.connect(filt).connect(g).connect(dest);
        osc.start(now);
        osc.stop(now + 1.65);
      });
    }

    playJumpscare() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      // Distorted piercing dissonant shriek + sub impact
      const freqs = [310, 329, 645, 912];
      freqs.forEach((f) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.linearRampToValueAtTime(f * 1.18, now + 0.18);
        osc.frequency.exponentialRampToValueAtTime(f * 0.45, now + 1.05);
        g.gain.setValueAtTime(0.18, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
        osc.connect(g).connect(this.master);
        osc.start(now);
        osc.stop(now + 1.2);
      });
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.55, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        src.connect(g).connect(this.master);
        src.start(now, 0, 0.9);
      }
    }

    playEscapeChord() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      this.dreadGain.gain.setTargetAtTime(0, now, 0.2);
      this.droneGain.gain.setTargetAtTime(0, now, 0.8);
      // Relief bolt slide + warm major chord
      const notes = [261.6, 329.6, 392.0, 523.3];
      notes.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f, now + idx * 0.08);
        g.gain.setValueAtTime(0.0001, now + idx * 0.08);
        g.gain.linearRampToValueAtTime(0.08, now + idx * 0.08 + 0.35);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
        osc.connect(g).connect(this.master);
        osc.start(now + idx * 0.08);
        osc.stop(now + 3.3);
      });
    }
  }

  window.DarkHouse.Audio = { SoundEngine };
})();

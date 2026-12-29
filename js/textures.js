(function () {
  window.DarkHouse = window.DarkHouse || {};

  function seededRandom(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function makeCanvas(size) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    return { canvas: c, ctx: c.getContext("2d") };
  }

  function addNoise(ctx, size, rand, amount, warm) {
    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rand() - 0.5) * amount;
      d[i] = Math.max(0, Math.min(255, d[i] + n + (warm ? 2 : 0)));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n - (warm ? 2 : 0)));
    }
    ctx.putImageData(img, 0, 0);
  }

  function createWallTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(101);
    ctx.fillStyle = "#3a352c";
    ctx.fillRect(0, 0, size, size);

    // Victorian faded vertical stripes
    for (let x = 0; x < size; x += 16) {
      ctx.fillStyle = x % 32 === 0 ? "rgba(22, 18, 15, 0.36)" : "rgba(92, 82, 66, 0.16)";
      ctx.fillRect(x, 0, 8, size);
    }

    // Subtle diamond motif
    ctx.fillStyle = "rgba(18, 15, 13, 0.22)";
    for (let y = 24; y < size - 48; y += 32) {
      for (let x = 8; x < size; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 4, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 4, y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Damp water stains from ceiling and floor
    for (let i = 0; i < 14; i++) {
      const gx = rand() * size;
      const top = rand() < 0.55;
      const gy = top ? 0 : size;
      const r = 24 + rand() * 58;
      const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, r);
      g.addColorStop(0, "rgba(16, 15, 12, 0.62)");
      g.addColorStop(1, "rgba(16, 15, 12, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }

    // Peeling wallpaper seams
    ctx.strokeStyle = "rgba(20, 17, 14, 0.48)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const sx = rand() * size;
      const sy = rand() * (size * 0.6);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rand() - 0.5) * 18, sy + 20 + rand() * 44);
      ctx.stroke();
    }

    // Crown molding top
    ctx.fillStyle = "#221b16";
    ctx.fillRect(0, 0, size, 12);
    ctx.fillStyle = "rgba(255, 240, 210, 0.08)";
    ctx.fillRect(0, 12, size, 3);

    // Dark wooden baseboard bottom
    ctx.fillStyle = "#211913";
    ctx.fillRect(0, size - 28, size, 28);
    ctx.fillStyle = "rgba(255, 235, 200, 0.09)";
    ctx.fillRect(0, size - 28, size, 3);
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillRect(0, size - 22, size, 2);

    addNoise(ctx, size, rand, 18, true);
    return canvas;
  }

  function createWallHallTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(202);
    ctx.fillStyle = "#312925";
    ctx.fillRect(0, 0, size, size);

    // Upper aged burgundy-umber damask stripes
    for (let x = 0; x < size; x += 24) {
      ctx.fillStyle = "rgba(56, 28, 28, 0.35)";
      ctx.fillRect(x, 0, 11, size * 0.58);
      ctx.fillStyle = "rgba(18, 13, 12, 0.25)";
      ctx.fillRect(x + 11, 0, 13, size * 0.58);
    }

    // Lower dark wooden wainscoting
    const wy = Math.floor(size * 0.56);
    ctx.fillStyle = "#241b15";
    ctx.fillRect(0, wy, size, size - wy);
    ctx.fillStyle = "#34271d";
    ctx.fillRect(0, wy, size, 7);

    // Recessed panels
    for (let x = 8; x < size; x += 62) {
      ctx.strokeStyle = "#120c08";
      ctx.lineWidth = 4;
      ctx.strokeRect(x, wy + 16, 46, size - wy - 38);
      ctx.strokeStyle = "rgba(185, 150, 115, 0.14)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 3, wy + 19, 40, size - wy - 44);
    }

    // Baseboard
    ctx.fillStyle = "#18110c";
    ctx.fillRect(0, size - 18, size, 18);

    // Water/shadow streaks
    for (let i = 0; i < 10; i++) {
      const gx = rand() * size;
      const g = ctx.createRadialGradient(gx, 0, 2, gx, 0, 35 + rand() * 45);
      g.addColorStop(0, "rgba(10, 8, 8, 0.55)");
      g.addColorStop(1, "rgba(10, 8, 8, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size * 0.6);
    }

    addNoise(ctx, size, rand, 16, true);
    return canvas;
  }

  function createFloorTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(303);
    ctx.fillStyle = "#2b1f16";
    ctx.fillRect(0, 0, size, size);

    const planks = 8;
    const ph = size / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      const shade = Math.floor((rand() - 0.5) * 18);
      ctx.fillStyle = `rgb(${54 + shade}, ${38 + Math.floor(shade * 0.7)}, ${26 + Math.floor(shade * 0.5)})`;
      ctx.fillRect(0, y, size, ph - 2);

      // Wood grain lines
      for (let g = 0; g < 16; g++) {
        const gy = y + rand() * (ph - 3);
        ctx.fillStyle = rand() < 0.5 ? "rgba(18, 12, 8, 0.25)" : "rgba(105, 76, 52, 0.14)";
        ctx.fillRect(0, gy, size, 1);
      }

      // Plank vertical joint + nail heads
      const joint = Math.floor(rand() * (size - 32)) + 16;
      ctx.fillStyle = "#120c08";
      ctx.fillRect(joint, y, 2, ph);
      ctx.fillRect(0, y + ph - 2, size, 2);

      ctx.fillStyle = "#191512";
      ctx.fillRect(joint - 6, y + 6, 3, 3);
      ctx.fillRect(joint - 6, y + ph - 9, 3, 3);
      ctx.fillRect(joint + 6, y + 6, 3, 3);
      ctx.fillRect(joint + 6, y + ph - 9, 3, 3);
    }

    // Scuffs and grime
    for (let i = 0; i < 8; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      const g = ctx.createRadialGradient(gx, gy, 4, gx, gy, 45);
      g.addColorStop(0, "rgba(10, 8, 6, 0.35)");
      g.addColorStop(1, "rgba(10, 8, 6, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }

    addNoise(ctx, size, rand, 16, true);
    return canvas;
  }

  function createTileTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(404);
    const cells = 4;
    const cs = size / cells;

    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const light = (r + c) % 2 === 0;
        const jitter = Math.floor((rand() - 0.5) * 14);
        ctx.fillStyle = light
          ? `rgb(${112 + jitter}, ${108 + jitter}, ${98 + jitter})`
          : `rgb(${40 + jitter}, ${42 + jitter}, ${40 + jitter})`;
        ctx.fillRect(c * cs + 2, r * cs + 2, cs - 4, cs - 4);
      }
    }

    // Grout
    ctx.strokeStyle = "#1a1a16";
    ctx.lineWidth = 4;
    for (let i = 0; i <= cells; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cs, 0);
      ctx.lineTo(i * cs, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * cs);
      ctx.lineTo(size, i * cs);
      ctx.stroke();
    }

    // Hairline cracks
    ctx.strokeStyle = "rgba(18, 16, 14, 0.55)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      let cx = rand() * size;
      let cy = rand() * size;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 4; s++) {
        cx += (rand() - 0.5) * 26;
        cy += (rand() - 0.5) * 26;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    addNoise(ctx, size, rand, 22, false);
    return canvas;
  }

  function createCeilingTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(505);
    ctx.fillStyle = "#34312d";
    ctx.fillRect(0, 0, size, size);

    // Subtle plaster patches
    for (let i = 0; i < 16; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      const rad = 20 + rand() * 55;
      const g = ctx.createRadialGradient(gx, gy, 3, gx, gy, rad);
      const dark = rand() < 0.7;
      g.addColorStop(0, dark ? "rgba(15, 13, 12, 0.42)" : "rgba(95, 90, 82, 0.18)");
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }

    // Cracks
    ctx.strokeStyle = "rgba(12, 10, 10, 0.65)";
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) {
      let x = rand() * size;
      let y = rand() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += (rand() - 0.5) * 32;
        y += (rand() - 0.5) * 32;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    addNoise(ctx, size, rand, 20, false);
    return canvas;
  }

  function createDoorTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(606);
    ctx.fillStyle = "#3d281b";
    ctx.fillRect(0, 0, size, size);

    // Vertical wood grain
    for (let x = 0; x < size; x += 2) {
      ctx.fillStyle = rand() < 0.5 ? "rgba(18, 10, 6, 0.22)" : "rgba(96, 62, 38, 0.14)";
      ctx.fillRect(x, 0, 2, size);
    }

    // Outer frame bevel
    ctx.strokeStyle = "#1c110a";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, size - 10, size - 10);

    // Four recessed panels
    const panels = [
      [28, 22, 86, 98],
      [142, 22, 86, 98],
      [28, 140, 86, 94],
      [142, 140, 86, 94],
    ];
    for (const [x, y, w, h] of panels) {
      ctx.fillStyle = "#2b1c12";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "#170e09";
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, w, h);
      ctx.strokeStyle = "rgba(165, 118, 82, 0.22)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
    }

    // Tarnished brass handle plate on right side
    ctx.fillStyle = "#9b7b3f";
    ctx.fillRect(size - 38, size * 0.48, 14, 34);
    ctx.beginPath();
    ctx.arc(size - 31, size * 0.52, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#c8a359";
    ctx.fill();

    addNoise(ctx, size, rand, 14, true);
    return canvas;
  }

  function createExitDoorTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(707);
    ctx.fillStyle = "#2b1c14";
    ctx.fillRect(0, 0, size, size);

    // Heavy oak planks
    for (let x = 0; x < size; x += 32) {
      const sh = Math.floor((rand() - 0.5) * 14);
      ctx.fillStyle = `rgb(${48 + sh}, ${30 + sh}, ${20 + sh})`;
      ctx.fillRect(x + 1, 0, 30, size);
      ctx.fillStyle = "#120a07";
      ctx.fillRect(x, 0, 2, size);
    }

    // Heavy iron cross-straps
    ctx.fillStyle = "#1f2226";
    ctx.fillRect(0, 36, size, 18);
    ctx.fillRect(0, size * 0.52, size, 18);
    ctx.fillRect(0, size - 48, size, 18);

    // Rivets
    ctx.fillStyle = "#525860";
    for (const ry of [45, size * 0.52 + 9, size - 39]) {
      for (let rx = 18; rx < size; rx += 36) {
        ctx.beginPath();
        ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Diagonal security chain hint
    ctx.strokeStyle = "#4b5158";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.42);
    ctx.lineTo(size, size * 0.62);
    ctx.stroke();

    // Brass deadbolt lockplate
    ctx.fillStyle = "#c9a14a";
    ctx.fillRect(size - 56, size * 0.45, 28, 56);
    ctx.fillStyle = "#15120d";
    ctx.beginPath();
    ctx.arc(size - 42, size * 0.49, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(size - 44, size * 0.49, 4, 14);

    // Outer deep frame
    ctx.strokeStyle = "#0e0805";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, size - 10, size - 10);

    addNoise(ctx, size, rand, 15, true);
    return canvas;
  }

  function createWoodTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(808);
    ctx.fillStyle = "#3a2518";
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
      const wave = Math.sin(y * 0.08) * 10;
      ctx.fillStyle = rand() < 0.5 ? "rgba(22, 12, 7, 0.25)" : "rgba(92, 60, 36, 0.16)";
      ctx.fillRect(0, y, size, 2);
      if (y % 18 === 0) {
        ctx.fillStyle = "rgba(18, 10, 5, 0.22)";
        ctx.fillRect(0, y + (wave > 0 ? 1 : -1), size, 1);
      }
    }

    addNoise(ctx, size, rand, 12, true);
    return canvas;
  }

  function createWardrobeFrontTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(909);
    ctx.fillStyle = "#301e14";
    ctx.fillRect(0, 0, size, size);

    // Frame and center seam between double doors
    ctx.strokeStyle = "#160d08";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, size - 10, size - 10);
    ctx.fillStyle = "#0f0905";
    ctx.fillRect(size / 2 - 2, 0, 4, size);

    // Louver slats on both doors (left & right)
    for (const dx of [20, size / 2 + 12]) {
      const dw = size / 2 - 32;
      ctx.fillStyle = "#120c08";
      ctx.fillRect(dx, 26, dw, size - 68);
      for (let y = 30; y < size - 48; y += 9) {
        ctx.fillStyle = "#3e2719";
        ctx.fillRect(dx + 2, y, dw - 4, 5);
        ctx.fillStyle = "#060404";
        ctx.fillRect(dx + 2, y + 5, dw - 4, 3);
      }
    }

    // Two tiny brass knobs
    ctx.fillStyle = "#be9850";
    ctx.beginPath();
    ctx.arc(size / 2 - 14, size * 0.56, 5, 0, Math.PI * 2);
    ctx.arc(size / 2 + 14, size * 0.56, 5, 0, Math.PI * 2);
    ctx.fill();

    addNoise(ctx, size, rand, 12, true);
    return canvas;
  }

  function createWindowTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(1010);

    // Dark stormy sky gradient
    const g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, "#1c2838");
    g.addColorStop(0.55, "#2b3d54");
    g.addColorStop(1, "#121a24");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Diagonal rain streaks
    ctx.strokeStyle = "rgba(185, 210, 235, 0.25)";
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 65; i++) {
      const rx = rand() * size;
      const ry = rand() * size;
      const len = 14 + rand() * 26;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 5, ry + len);
      ctx.stroke();
    }

    // Dark tree branch silhouette outside
    ctx.strokeStyle = "rgba(8, 12, 18, 0.72)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.78);
    ctx.quadraticCurveTo(size * 0.35, size * 0.55, size * 0.72, size * 0.25);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(size * 0.38, size * 0.52);
    ctx.lineTo(size * 0.52, size * 0.72);
    ctx.moveTo(size * 0.48, size * 0.45);
    ctx.lineTo(size * 0.28, size * 0.28);
    ctx.stroke();

    // Heavy wooden mullions and frame
    ctx.strokeStyle = "#17110d";
    ctx.lineWidth = 18;
    ctx.strokeRect(0, 0, size, size);
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size * 0.5, size);
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.stroke();

    addNoise(ctx, size, rand, 10, false);
    return canvas;
  }

  function createPortraitTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(1111);

    // Ornate tarnished bronze frame
    ctx.fillStyle = "#524126";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "#261d10";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, size - 8, size - 8);
    ctx.strokeStyle = "#8a6f3f";
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, size - 28, size - 28);

    // Dark oil painting backdrop
    const bg = ctx.createRadialGradient(size * 0.5, size * 0.42, 16, size * 0.5, size * 0.5, size * 0.48);
    bg.addColorStop(0, "#3d352a");
    bg.addColorStop(1, "#0d0b0a");
    ctx.fillStyle = bg;
    ctx.fillRect(22, 22, size - 44, size - 44);

    // Unsettling Victorian silhouette
    ctx.fillStyle = "#0e0c0d";
    ctx.beginPath();
    ctx.ellipse(size * 0.5, size * 0.88, 66, 78, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pale faded face
    const fg = ctx.createRadialGradient(size * 0.5, size * 0.42, 6, size * 0.5, size * 0.43, 42);
    fg.addColorStop(0, "#8f8371");
    fg.addColorStop(1, "#2a241e");
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.ellipse(size * 0.5, size * 0.43, 30, 40, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hollow dark eyes with faint unsettling highlight
    ctx.fillStyle = "#080606";
    ctx.beginPath();
    ctx.ellipse(size * 0.42, size * 0.4, 7, 5, -0.1, 0, Math.PI * 2);
    ctx.ellipse(size * 0.58, size * 0.4, 7, 5, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(220, 210, 190, 0.5)";
    ctx.fillRect(size * 0.42, size * 0.39, 2, 2);
    ctx.fillRect(size * 0.58, size * 0.39, 2, 2);

    addNoise(ctx, size, rand, 18, true);
    return canvas;
  }

  function createRugTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(1212);

    ctx.fillStyle = "#4d1b1b";
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = "#8a6d3f";
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, size - 28, size - 28);
    ctx.strokeStyle = "#220c0c";
    ctx.lineWidth = 6;
    ctx.strokeRect(28, 28, size - 56, size - 56);

    // Center diamond medallion
    ctx.fillStyle = "#2a0e0e";
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.2);
    ctx.lineTo(size * 0.78, size * 0.5);
    ctx.lineTo(size * 0.5, size * 0.8);
    ctx.lineTo(size * 0.22, size * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#8a6d3f";
    ctx.lineWidth = 3;
    ctx.stroke();

    addNoise(ctx, size, rand, 24, true);
    return canvas;
  }

  function createMetalTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(1313);
    ctx.fillStyle = "#b59656";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = rand() < 0.5 ? "rgba(255, 240, 195, 0.14)" : "rgba(50, 38, 18, 0.22)";
      ctx.fillRect(0, rand() * size, size, 1 + rand() * 3);
    }
    addNoise(ctx, size, rand, 18, true);
    return canvas;
  }

  function createPaperTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(1414);
    ctx.fillStyle = "#ccbda0";
    ctx.fillRect(0, 0, size, size);

    // Stained edges
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.72);
    g.addColorStop(0, "rgba(0, 0, 0, 0)");
    g.addColorStop(1, "rgba(58, 42, 24, 0.65)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Scribbled handwritten lines
    ctx.strokeStyle = "rgba(26, 18, 14, 0.72)";
    ctx.lineWidth = 2.5;
    for (let y = 36; y < size - 32; y += 22) {
      ctx.beginPath();
      ctx.moveTo(28, y);
      const endX = size - 32 - rand() * 48;
      for (let x = 28; x < endX; x += 12) {
        ctx.lineTo(x, y + (rand() - 0.5) * 6);
      }
      ctx.stroke();
    }

    addNoise(ctx, size, rand, 16, true);
    return canvas;
  }

  function createMonsterTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    const rand = seededRandom(1515);
    ctx.fillStyle = "#5d5652";
    ctx.fillRect(0, 0, size, size);

    // Organic irregular corpse-ashen mottling (no repeating stripes or bands)
    for (let i = 0; i < 85; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 10 + rand() * 34;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      const roll = rand();
      if (roll < 0.42) {
        g.addColorStop(0, "rgba(138, 128, 120, 0.24)");
      } else if (roll < 0.78) {
        g.addColorStop(0, "rgba(38, 30, 32, 0.34)");
      } else {
        g.addColorStop(0, "rgba(62, 34, 34, 0.22)");
      }
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }

    // Fine scattered irregular skin creases and veins (random angles & lengths)
    ctx.lineCap = "round";
    for (let i = 0; i < 28; i++) {
      let x = rand() * size;
      let y = rand() * size;
      let angle = rand() * Math.PI * 2;
      ctx.strokeStyle = rand() < 0.65 ? "rgba(28, 22, 24, 0.28)" : "rgba(74, 38, 38, 0.22)";
      ctx.lineWidth = 0.8 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const segs = 3 + Math.floor(rand() * 4);
      for (let s = 0; s < segs; s++) {
        angle += (rand() - 0.5) * 0.9;
        const step = 6 + rand() * 12;
        x += Math.cos(angle) * step;
        y += Math.sin(angle) * step;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Subtle pore/speckle patina
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rand() < 0.5 ? "rgba(25, 20, 20, 0.20)" : "rgba(165, 155, 145, 0.14)";
      const pr = 0.7 + rand() * 1.8;
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, pr, 0, Math.PI * 2);
      ctx.fill();
    }

    addNoise(ctx, size, rand, 18, false);
    return canvas;
  }

  function createWhiteTex(size) {
    const { canvas, ctx } = makeCanvas(size);
    ctx.fillStyle = "#e6e6e6";
    ctx.fillRect(0, 0, size, size);
    return canvas;
  }

  function uploadTexture(gl, canvas) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  function createAll(gl) {
    const size = 256;
    const sources = {
      wall: createWallTex(size),
      wallHall: createWallHallTex(size),
      floor: createFloorTex(size),
      tile: createTileTex(size),
      ceiling: createCeilingTex(size),
      door: createDoorTex(size),
      exitDoor: createExitDoorTex(size),
      wood: createWoodTex(size),
      wardrobeFront: createWardrobeFrontTex(size),
      window: createWindowTex(size),
      portrait: createPortraitTex(size),
      rug: createRugTex(size),
      metal: createMetalTex(size),
      paper: createPaperTex(size),
      monster: createMonsterTex(size),
      white: createWhiteTex(16),
    };

    const textures = {};
    for (const key of Object.keys(sources)) {
      textures[key] = uploadTexture(gl, sources[key]);
    }
    return textures;
  }

  window.DarkHouse.Textures = { createAll };
})();

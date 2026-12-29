(function () {
  window.DarkHouse = window.DarkHouse || {};
  const { clamp, dist2D, Mat4 } = window.DarkHouse.Math;

  const CELL = 2.4;
  const WALL_H = 3.2;
  const DOOR_H = 2.4;
  const WALL_T = 0.22;

  // 21 columns x 19 rows (each string strictly 21 chars)
  // # = wall, W = window wall, . = wood floor, , = kitchen tile, D = interior door, E = front exit door
  const GRID = [
    "###W######W######W###", // 0  North exterior wall
    "#......#.....#,,,,,,#", // 1  Study | Master Bed | Kitchen
    "#......#.....#,,,,,,#", // 2
    "#......D.....D,,,,,,#", // 3  Upper loop doors connecting rooms
    "#......#.....#,,,,,,#", // 4
    "#......#.....#,,,,,,#", // 5
    "#......#.....#,,,,,,#", // 6
    "####D#####D#####D####", // 7  Doors into North Cross-Hall
    "#...................#", // 8  North Cross-Hall (West to East)
    "#...................#", // 9
    "###D#####...#####D###", // 10 Parlor door | Wide foyer arch | Dining door
    "#......#.....#......#", // 11 Parlor | Foyer | Dining Room
    "#......#.....#......#", // 12
    "#......#.....#......#", // 13
    "#......D.....D......#", // 14 Direct side loop doors to Foyer
    "#......#.....#......#", // 15
    "#......#.....#......#", // 16
    "#......#.....#......#", // 17
    "###W######E######W###", // 18 South exterior wall with locked Exit Door E
  ];

  const ROWS = GRID.length;
  const COLS = GRID[0].length;

  function cellCenter(r, c) {
    return {
      x: (c + 0.5) * CELL,
      z: (r + 0.5) * CELL,
    };
  }

  function worldToCell(x, z) {
    return {
      r: Math.floor(z / CELL),
      c: Math.floor(x / CELL),
    };
  }

  function createHouseMap(seedRandom) {
    const rand = seedRandom || Math.random;
    const doors = [];
    const doorByCell = {};
    let exitDoor = null;

    function getCell(r, c) {
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return "#";
      return GRID[r][c];
    }

    function isWallChar(ch) {
      return ch === "#" || ch === "W";
    }

    // Build interactive doors from D and E cells
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = GRID[r][c];
        if (ch === "D" || ch === "E") {
          const leftWall = isWallChar(getCell(r, c - 1));
          const rightWall = isWallChar(getCell(r, c + 1));
          const orientation = leftWall && rightWall ? "ew" : "ns"; // door spans along X if ew, along Z if ns
          const center = cellCenter(r, c);
          const door = {
            id: `${r}_${c}`,
            r,
            c,
            x: center.x,
            z: center.z,
            isExit: ch === "E",
            orientation,
            openAmount: 0,
            targetOpen: 0,
            locked: ch === "E",
            swingDir: ch === "E" ? 1 : (r + c) % 2 === 0 ? 1 : -1,
            width: CELL,
          };
          // Hinge position
          if (orientation === "ew") {
            door.hingeX = center.x - CELL * 0.5 + 0.08;
            door.hingeZ = center.z + (ch === "E" ? -CELL * 0.36 : 0);
          } else {
            door.hingeX = center.x;
            door.hingeZ = center.z - CELL * 0.5 + 0.08;
          }
          doors.push(door);
          doorByCell[`${r},${c}`] = door;
          if (ch === "E") exitDoor = door;
        }
      }
    }

    // Solid furniture collider list (AABB in world space)
    const colliders = [];
    const furnitureSpecs = [];

    function addBoxProp(x, y, z, w, h, d, tex, tint, solid, shininess, emissive) {
      furnitureSpecs.push({ x, y, z, w, h, d, tex: tex || "wood", tint: tint || [1, 1, 1], shininess: shininess || 16, emissive: emissive || [0, 0, 0] });
      if (solid) {
        colliders.push({
          minX: x - w * 0.5,
          maxX: x + w * 0.5,
          minZ: z - d * 0.5,
          maxZ: z + d * 0.5,
        });
      }
    }

    // --- Foyer (c=8..12, r=11..17) ---
    const foyerEastTable = cellCenter(16, 12);
    addBoxProp(foyerEastTable.x + 0.45, 0.42, foyerEastTable.z, 0.72, 0.84, 1.35, "wood", [0.85, 0.78, 0.72], true, 22);
    // Small hallway console on west side of foyer arch
    const foyerWestTable = cellCenter(12, 8);
    addBoxProp(foyerWestTable.x - 0.5, 0.42, foyerWestTable.z, 0.65, 0.84, 1.3, "wood", [0.85, 0.78, 0.72], true, 22);

    // --- Parlor (SW: c=1..6, r=11..17) ---
    // Fireplace on West wall
    const fpPos = cellCenter(13, 1);
    addBoxProp(fpPos.x - 0.78, 0.8, fpPos.z, 0.78, 1.6, 2.2, "wallHall", [0.65, 0.58, 0.55], true, 10);
    addBoxProp(fpPos.x - 0.72, 1.64, fpPos.z, 0.92, 0.14, 2.45, "wood", [0.8, 0.7, 0.62], false, 24);
    // Glowing embers inside fireplace recess
    addBoxProp(fpPos.x - 0.46, 0.2, fpPos.z, 0.28, 0.24, 1.1, "metal", [1.0, 0.35, 0.12], false, 4, [0.95, 0.28, 0.06]);
    // Sofa facing fireplace
    const sofaPos = cellCenter(13, 4);
    addBoxProp(sofaPos.x, 0.28, sofaPos.z, 0.95, 0.56, 2.5, "rug", [0.72, 0.62, 0.62], true, 8);
    addBoxProp(sofaPos.x + 0.34, 0.65, sofaPos.z, 0.26, 0.65, 2.5, "rug", [0.6, 0.52, 0.52], false, 8);
    // Coffee table
    const ctPos = cellCenter(13, 3);
    addBoxProp(ctPos.x - 0.25, 0.24, ctPos.z, 0.85, 0.48, 1.6, "wood", [0.82, 0.74, 0.65], true, 24);
    // Armchair near window
    const pChair = cellCenter(16, 4);
    addBoxProp(pChair.x + 0.4, 0.32, pChair.z, 0.9, 0.64, 0.9, "rug", [0.68, 0.58, 0.56], true, 8);

    // --- Study (NW: c=1..6, r=1..6) ---
    // Desk along north-center of Study
    const deskPos = cellCenter(2, 4);
    addBoxProp(deskPos.x, 0.38, deskPos.z - 0.2, 1.95, 0.76, 0.95, "wood", [0.9, 0.8, 0.7], true, 24);
    // Tall bookshelves along west and east-south walls
    const bs1 = cellCenter(5, 1);
    addBoxProp(bs1.x - 0.78, 1.25, bs1.z, 0.62, 2.5, 2.2, "wood", [0.72, 0.62, 0.55], true, 12);
    const bs2 = cellCenter(5, 2);
    addBoxProp(bs2.x, 1.25, bs2.z + 0.78, 2.0, 2.5, 0.62, "wood", [0.68, 0.58, 0.52], true, 12);
    // Book accent strip on shelves
    addBoxProp(bs1.x - 0.44, 1.35, bs1.z, 0.1, 1.2, 1.85, "rug", [0.75, 0.68, 0.58], false, 8);
    // Small reading stool near desk
    const stoolPos = cellCenter(3, 4);
    addBoxProp(stoolPos.x, 0.24, stoolPos.z - 0.45, 0.55, 0.48, 0.55, "wood", [0.8, 0.7, 0.62], true, 14);

    // --- Master Bedroom (N-Center: c=8..12, r=1..6) ---
    const bedPos = cellCenter(2, 9);
    addBoxProp(bedPos.x, 0.32, bedPos.z - 0.2, 2.05, 0.64, 2.6, "rug", [0.75, 0.65, 0.65], true, 6);
    // Headboard & pillows
    addBoxProp(bedPos.x, 0.85, bedPos.z - 1.46, 2.15, 1.1, 0.16, "wood", [0.75, 0.66, 0.58], false, 18);
    addBoxProp(bedPos.x - 0.45, 0.71, bedPos.z - 1.1, 0.72, 0.18, 0.46, "paper", [0.88, 0.86, 0.82], false, 6);
    addBoxProp(bedPos.x + 0.45, 0.71, bedPos.z - 1.1, 0.72, 0.18, 0.46, "paper", [0.88, 0.86, 0.82], false, 6);
    // Nightstand
    const nsPos = cellCenter(1, 11);
    addBoxProp(nsPos.x - 0.35, 0.36, nsPos.z - 0.4, 0.72, 0.72, 0.68, "wood", [0.86, 0.76, 0.66], true, 20);
    // Foot bench / trunk
    const trunkPos = cellCenter(5, 9);
    addBoxProp(trunkPos.x, 0.28, trunkPos.z + 0.2, 1.5, 0.56, 0.68, "wood", [0.7, 0.6, 0.52], true, 16);

    // --- Kitchen (NE: c=14..19, r=1..6) ---
    // North counter run
    const kNorth1 = cellCenter(1, 15);
    addBoxProp(kNorth1.x, 0.46, kNorth1.z - 0.72, 2.3, 0.92, 0.82, "wood", [0.75, 0.78, 0.76], true, 26);
    const kNorth2 = cellCenter(1, 16);
    addBoxProp(kNorth2.x, 0.46, kNorth2.z - 0.72, 2.3, 0.92, 0.82, "wood", [0.75, 0.78, 0.76], true, 26);
    // East counter run
    const kEast1 = cellCenter(3, 19);
    addBoxProp(kEast1.x + 0.72, 0.46, kEast1.z, 0.82, 0.92, 2.3, "wood", [0.75, 0.78, 0.76], true, 26);
    const kEast2 = cellCenter(4, 19);
    addBoxProp(kEast2.x + 0.72, 0.46, kEast2.z, 0.82, 0.92, 2.3, "wood", [0.75, 0.78, 0.76], true, 26);
    // Kitchen island table
    const kIsland = cellCenter(4, 16);
    addBoxProp(kIsland.x, 0.43, kIsland.z, 1.9, 0.86, 1.05, "wood", [0.82, 0.76, 0.7], true, 22);
    // Tall old pantry cabinet
    const fridgePos = cellCenter(1, 19);
    addBoxProp(fridgePos.x + 0.55, 1.15, fridgePos.z - 0.5, 0.98, 2.3, 1.05, "metal", [0.68, 0.72, 0.72], true, 48);

    // --- Dining Room (SE: c=14..19, r=11..17) ---
    const dTable = cellCenter(14, 16);
    addBoxProp(dTable.x + 0.5, 0.4, dTable.z, 1.75, 0.8, 3.6, "wood", [0.86, 0.74, 0.64], true, 28);
    // Sideboard hutch on south wall
    const hutch = cellCenter(17, 15);
    addBoxProp(hutch.x, 0.5, hutch.z + 0.75, 2.1, 1.0, 0.68, "wood", [0.78, 0.68, 0.58], true, 22);
    // Storage crates in NE corner of Dining Room
    const cratePos = cellCenter(12, 19);
    addBoxProp(cratePos.x + 0.48, 0.42, cratePos.z - 0.3, 0.88, 0.84, 0.88, "wood", [0.8, 0.72, 0.6], true, 10);
    addBoxProp(cratePos.x + 0.42, 1.14, cratePos.z - 0.28, 0.64, 0.6, 0.64, "wood", [0.74, 0.65, 0.55], false, 10);

    // --- Hiding Wardrobes (4 total across the house) ---
    // facing: direction player looks out of wardrobe (radians yaw)
    const wardrobes = [
      {
        id: "wardrobe_parlor",
        room: "Parlor",
        x: cellCenter(16, 1).x - 0.66,
        z: cellCenter(16, 1).z,
        facingYaw: Math.PI * 0.5, // faces East (+X)
        nx: 1,
        nz: 0,
      },
      {
        id: "wardrobe_study",
        room: "Study",
        x: cellCenter(2, 1).x - 0.66,
        z: cellCenter(2, 1).z,
        facingYaw: Math.PI * 0.5, // faces East (+X)
        nx: 1,
        nz: 0,
      },
      {
        id: "wardrobe_bedroom",
        room: "Master Bedroom",
        x: cellCenter(1, 12).x,
        z: cellCenter(1, 12).z - 0.66,
        facingYaw: Math.PI, // faces South (+Z)
        nx: 0,
        nz: 1,
      },
      {
        id: "wardrobe_dining",
        room: "Dining Room",
        x: cellCenter(16, 19).x + 0.66,
        z: cellCenter(16, 19).z,
        facingYaw: -Math.PI * 0.5, // faces West (-X)
        nx: -1,
        nz: 0,
      },
    ];

    for (const w of wardrobes) {
      w.width = 1.15;
      w.depth = 0.72;
      w.height = 2.25;
      w.hidePos = { x: w.x + w.nx * 0.08, y: 1.56, z: w.z + w.nz * 0.08 };
      w.standPos = { x: w.x + w.nx * 1.15, z: w.z + w.nz * 1.15 };
      const halfW = w.nx !== 0 ? w.depth * 0.5 : w.width * 0.5;
      const halfD = w.nx !== 0 ? w.width * 0.5 : w.depth * 0.5;
      colliders.push({
        minX: w.x - halfW,
        maxX: w.x + halfW,
        minZ: w.z - halfD,
        maxZ: w.z + halfD,
      });
    }

    // --- Decorative Rugs (floor level) ---
    const rugs = [
      { x: cellCenter(14, 10).x, z: cellCenter(14, 10).z, w: 3.2, d: 7.4 }, // Foyer runner
      { x: cellCenter(8, 10).x + 0.0, z: cellCenter(8, 10).z + CELL * 0.5, w: 30.0, d: 1.9 }, // Grand cross-hall runner
      { x: cellCenter(13, 3).x, z: cellCenter(13, 3).z, w: 4.0, d: 4.6 }, // Parlor rug
      { x: cellCenter(3, 4).x, z: cellCenter(3, 4).z, w: 4.2, d: 3.4 }, // Study rug
      { x: cellCenter(3, 10).x, z: cellCenter(3, 10).z, w: 4.0, d: 4.0 }, // Bedroom rug
    ];

    // --- Hanging Portraits on walls ---
    const portraits = [
      { x: cellCenter(7, 1).x + 0.6, y: 1.75, z: 7 * CELL + WALL_T * 0.5 + 0.04, nx: 0, nz: 1 },
      { x: cellCenter(7, 19).x - 0.6, y: 1.75, z: 7 * CELL + WALL_T * 0.5 + 0.04, nx: 0, nz: 1 },
      { x: 7 * CELL + WALL_T * 0.5 + 0.04, y: 1.75, z: cellCenter(12, 7).z, nx: 1, nz: 0 },
      { x: 13 * CELL - WALL_T * 0.5 - 0.04, y: 1.75, z: cellCenter(12, 13).z, nx: -1, nz: 0 },
      { x: cellCenter(10, 5).x, y: 1.75, z: 10 * CELL - WALL_T * 0.5 - 0.04, nx: 0, nz: -1 },
    ];

    // --- Randomized Key Spawn Locations (6 curated logical spots) ---
    const keyCandidates = [
      { label: "Study Desk", x: deskPos.x + 0.45, y: 0.86, z: deskPos.z - 0.15, standR: 2, standC: 3 },
      { label: "Master Bedroom Nightstand", x: nsPos.x - 0.32, y: 0.82, z: nsPos.z - 0.35, standR: 2, standC: 11 },
      { label: "Kitchen Island", x: kIsland.x - 0.3, y: 0.96, z: kIsland.z + 0.1, standR: 4, standC: 15 },
      { label: "Dining Table", x: dTable.x + 0.45, y: 0.90, z: dTable.z - 0.8, standR: 13, standC: 15 },
      { label: "Parlor Mantle", x: fpPos.x - 0.48, y: 1.81, z: fpPos.z + 0.55, standR: 13, standC: 2 },
      { label: "Dining Crate", x: cratePos.x + 0.42, y: 1.54, z: cratePos.z - 0.25, standR: 12, standC: 18 },
    ];
    const chosenKey = keyCandidates[Math.floor(rand() * keyCandidates.length)];
    const keyItem = {
      id: "front_door_key",
      name: "Brass Key",
      x: chosenKey.x,
      y: chosenKey.y,
      z: chosenKey.z,
      label: chosenKey.label,
      collected: false,
    };

    // --- Spare Batteries (2) ---
    const batteries = [
      {
        id: "battery_1",
        x: foyerWestTable.x - 0.45,
        y: 0.91,
        z: foyerWestTable.z + 0.28,
        collected: false,
      },
      {
        id: "battery_2",
        x: kNorth1.x + 0.2,
        y: 0.99,
        z: kNorth1.z - 0.6,
        collected: false,
      },
    ];

    // --- Atmospheric Notes (3) ---
    const notes = [
      {
        id: "note_foyer",
        title: "Keep It Quiet",
        meta: "FOYER — SCRIBBLED ON AN ENVELOPE",
        body: "The bolt on the front door snapped shut with the spare brass key still upstairs.\n\nIf you hear heavy footsteps dragging across the oak, kill your flashlight (F) and slip inside a wardrobe. It hunts by light and sound.",
        x: foyerEastTable.x + 0.35,
        y: 0.87,
        z: foyerEastTable.z + 0.1,
        read: false,
      },
      {
        id: "note_study",
        title: "Old Ledger Entry",
        meta: "STUDY — TORN JOURNAL PAGE",
        body: "Nov 14 — It doesn't sleep anymore. When the rain hits the parlor glass it just walks the upper loop between the study and the kitchen.\n\nNever trust a dead end. Both wings connect back through the hall.",
        x: deskPos.x - 0.45,
        y: 0.79,
        z: deskPos.z - 0.18,
        read: false,
      },
      {
        id: "note_bedroom",
        title: "Last Warning",
        meta: "MASTER BEDROOM — SHAKY HANDWRITING",
        body: "I hid the brass key so it wouldn't watch me leave. Check the mantle, the study desk, the bedroom stand, or the kitchen.\n\nDon't run inside a wardrobe if it already sees you.",
        x: trunkPos.x + 0.2,
        y: 0.59,
        z: trunkPos.z + 0.15,
        read: false,
      },
    ];

    // --- Static Point Light Positions ---
    const foyerBulb = { x: cellCenter(14, 10).x, y: 2.65, z: cellCenter(14, 10).z };
    const fireplaceLight = { x: fpPos.x - 0.12, y: 0.75, z: fpPos.z };
    const kitchenBulb = { x: cellCenter(3, 16).x, y: 2.68, z: cellCenter(3, 16).z };
    const hallSconce = { x: cellCenter(8, 10).x, y: 2.62, z: cellCenter(8, 10).z + CELL * 0.5 };
    const exitMoonlight = { x: exitDoor.x, y: 1.8, z: exitDoor.z + 1.4 };

    // --- Monster Patrol Waypoints ---
    const waypoints = [
      cellCenter(2, 16), // Kitchen
      cellCenter(5, 16), // Kitchen door side
      cellCenter(8, 16), // East cross hall
      cellCenter(8, 10), // Center cross hall
      cellCenter(8, 4),  // West cross hall
      cellCenter(4, 3),  // Study
      cellCenter(2, 2),  // Study deep
      cellCenter(4, 10), // Master Bedroom
      cellCenter(13, 16), // Dining Room
      cellCenter(16, 17), // Dining South
      cellCenter(14, 5), // Parlor
      cellCenter(16, 2), // Parlor SW
      cellCenter(12, 10), // Foyer North
    ];

    const playerSpawn = {
      x: cellCenter(15, 10).x,
      z: cellCenter(15, 10).z,
      yaw: 0, // facing North toward the grand hallway
    };

    const monsterSpawn = {
      x: cellCenter(2, 17).x,
      z: cellCenter(2, 17).z,
    };

    // --- Queries ---
    function isCellBlockedForWalk(r, c, ignoreDoors) {
      const ch = getCell(r, c);
      if (ch === "#" || ch === "W") return true;
      if (ch === "E") {
        return !exitDoor || exitDoor.openAmount < 0.6;
      }
      if (ch === "D" && !ignoreDoors) {
        const d = doorByCell[`${r},${c}`];
        if (d && d.openAmount < 0.55) return true;
      }
      return false;
    }

    function isCellKitchen(x, z) {
      const { r, c } = worldToCell(x, z);
      return getCell(r, c) === ",";
    }

    function resolveCircleCollision(x, z, radius, ignoreDoors) {
      let px = x;
      let pz = z;

      const minR = Math.floor((pz - radius - 0.5) / CELL);
      const maxR = Math.floor((pz + radius + 0.5) / CELL);
      const minC = Math.floor((px - radius - 0.5) / CELL);
      const maxC = Math.floor((px + radius + 0.5) / CELL);

      function pushBox(bMinX, bMaxX, bMinZ, bMaxZ) {
        const nearX = clamp(px, bMinX, bMaxX);
        const nearZ = clamp(pz, bMinZ, bMaxZ);
        const dx = px - nearX;
        const dz = pz - nearZ;
        const d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            const push = radius - d;
            px += (dx / d) * push;
            pz += (dz / d) * push;
          } else {
            // Inside box: push along shallowest axis
            const left = Math.abs(px - bMinX);
            const right = Math.abs(bMaxX - px);
            const top = Math.abs(pz - bMinZ);
            const bot = Math.abs(bMaxZ - pz);
            const m = Math.min(left, right, top, bot);
            if (m === left) px = bMinX - radius;
            else if (m === right) px = bMaxX + radius;
            else if (m === top) pz = bMinZ - radius;
            else pz = bMaxZ + radius;
          }
        }
      }

      // Wall & closed door cells
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const ch = getCell(r, c);
          if (ch === "#" || ch === "W") {
            pushBox(c * CELL, (c + 1) * CELL, r * CELL, (r + 1) * CELL);
          } else if (ch === "E") {
            if (!exitDoor || exitDoor.openAmount < 0.65) {
              pushBox(c * CELL, (c + 1) * CELL, r * CELL, (r + 1) * CELL);
            }
          } else if (ch === "D" && !ignoreDoors) {
            const d = doorByCell[`${r},${c}`];
            if (d && d.openAmount < 0.55) {
              if (d.orientation === "ew") {
                pushBox(c * CELL, (c + 1) * CELL, d.z - 0.12, d.z + 0.12);
              } else {
                pushBox(d.x - 0.12, d.x + 0.12, r * CELL, (r + 1) * CELL);
              }
            }
          }
        }
      }

      // Furniture & wardrobe colliders (only for player or non-door-ignoring checks)
      if (!ignoreDoors) {
        for (let i = 0; i < colliders.length; i++) {
          const b = colliders[i];
          pushBox(b.minX, b.maxX, b.minZ, b.maxZ);
        }
      }

      return { x: px, z: pz };
    }

    function hasLineOfSight(x1, z1, x2, z2) {
      const dist = dist2D(x1, z1, x2, z2);
      if (dist < 0.05) return true;
      const steps = Math.ceil(dist / 0.22);
      const dx = (x2 - x1) / steps;
      const dz = (z2 - z1) / steps;
      for (let i = 1; i < steps; i++) {
        const px = x1 + dx * i;
        const pz = z1 + dz * i;
        const r = Math.floor(pz / CELL);
        const c = Math.floor(px / CELL);
        if (isCellBlockedForWalk(r, c, false)) {
          return false;
        }
      }
      return true;
    }

    // A* pathfinder on grid cells
    function findPath(startX, startZ, goalX, goalZ) {
      const s = worldToCell(startX, startZ);
      const g = worldToCell(goalX, goalZ);
      if (s.r < 0 || s.r >= ROWS || s.c < 0 || s.c >= COLS) return [];
      if (g.r < 0 || g.r >= ROWS || g.c < 0 || g.c >= COLS) return [];
      if (s.r === g.r && s.c === g.c) return [{ x: goalX, z: goalZ }];

      const key = (r, c) => r * COLS + c;
      const open = [key(s.r, s.c)];
      const inOpen = new Set(open);
      const closed = new Set();
      const cameFrom = {};
      const gScore = {};
      const fScore = {};
      gScore[key(s.r, s.c)] = 0;
      fScore[key(s.r, s.c)] = Math.abs(g.r - s.r) + Math.abs(g.c - s.c);

      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];

      let best = null;
      let iter = 0;
      while (open.length > 0 && iter < 600) {
        iter++;
        let bestIdx = 0;
        let lowest = fScore[open[0]];
        for (let i = 1; i < open.length; i++) {
          const fv = fScore[open[i]];
          if (fv < lowest) {
            lowest = fv;
            bestIdx = i;
          }
        }
        const curr = open.splice(bestIdx, 1)[0];
        inOpen.delete(curr);

        const cr = Math.floor(curr / COLS);
        const cc = curr % COLS;
        if (cr === g.r && cc === g.c) {
          best = curr;
          break;
        }
        closed.add(curr);

        for (let i = 0; i < 4; i++) {
          const nr = cr + dirs[i][0];
          const nc = cc + dirs[i][1];
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          const ch = GRID[nr][nc];
          if (ch === "#" || ch === "W" || ch === "E") continue;
          const nk = key(nr, nc);
          if (closed.has(nk)) continue;

          let stepCost = 1.0;
          if (ch === "D") {
            const d = doorByCell[`${nr},${nc}`];
            if (d && d.openAmount < 0.55) stepCost = 1.8;
          }

          const tentative = gScore[curr] + stepCost;
          if (gScore[nk] === undefined || tentative < gScore[nk]) {
            cameFrom[nk] = curr;
            gScore[nk] = tentative;
            fScore[nk] = tentative + Math.abs(g.r - nr) + Math.abs(g.c - nc);
            if (!inOpen.has(nk)) {
              open.push(nk);
              inOpen.add(nk);
            }
          }
        }
      }

      if (best === null) return [];
      const path = [];
      let cur = best;
      while (cur !== undefined && cur !== key(s.r, s.c)) {
        const cr = Math.floor(cur / COLS);
        const cc = cur % COLS;
        const pt = cellCenter(cr, cc);
        const d = doorByCell[`${cr},${cc}`];
        path.push({ x: pt.x, z: pt.z, r: cr, c: cc, door: d || null });
        cur = cameFrom[cur];
      }
      path.reverse();
      return path;
    }

    function buildStaticMeshes(renderer) {
      const { MeshBuilder } = window.DarkHouse.Renderer;
      const builders = {
        wall: new MeshBuilder(),
        wallHall: new MeshBuilder(),
        floor: new MeshBuilder(),
        tile: new MeshBuilder(),
        ceiling: new MeshBuilder(),
        wood: new MeshBuilder(),
        wardrobeFront: new MeshBuilder(),
        window: new MeshBuilder(),
        portrait: new MeshBuilder(),
        rug: new MeshBuilder(),
        metal: new MeshBuilder(),
        paper: new MeshBuilder(),
      };

      const embersBuilder = new MeshBuilder();
      const bulbBuilder = new MeshBuilder();

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const ch = GRID[r][c];
          const x0 = c * CELL;
          const x1 = (c + 1) * CELL;
          const z0 = r * CELL;
          const z1 = (r + 1) * CELL;
          const cx = x0 + CELL * 0.5;
          const cz = z0 + CELL * 0.5;

          const isHall = r >= 8 && r <= 10 || (r >= 11 && c >= 8 && c <= 12);

          if (ch === "#" || ch === "W") {
            const wallTex = isHall ? "wallHall" : "wall";
            builders[wallTex].addBox(cx, WALL_H * 0.5, cz, CELL, WALL_H, CELL, 1.0, 1.0);

            // Overlay window panels on room-facing interior sides of W cells
            if (ch === "W") {
              const winW = CELL * 0.68;
              const winH = 1.65;
              const wy0 = 0.85;
              const wy1 = wy0 + winH;
              if (getCell(r + 1, c) !== "#" && getCell(r + 1, c) !== "W") {
                builders.window.addQuad(
                  [cx - winW * 0.5, wy0, z1 + 0.025],
                  [cx + winW * 0.5, wy0, z1 + 0.025],
                  [cx + winW * 0.5, wy1, z1 + 0.025],
                  [cx - winW * 0.5, wy1, z1 + 0.025],
                  [0, 0, 1],
                  0, 0, 1, 1
                );
              }
              if (getCell(r - 1, c) !== "#" && getCell(r - 1, c) !== "W") {
                builders.window.addQuad(
                  [cx + winW * 0.5, wy0, z0 - 0.025],
                  [cx - winW * 0.5, wy0, z0 - 0.025],
                  [cx - winW * 0.5, wy1, z0 - 0.025],
                  [cx + winW * 0.5, wy1, z0 - 0.025],
                  [0, 0, -1],
                  0, 0, 1, 1
                );
              }
            }
          } else {
            // Walkable floor & ceiling
            const floorTex = ch === "," ? "tile" : "floor";
            builders[floorTex].addQuad(
              [x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0],
              [0, 1, 0], 0, 0, 1, 1
            );
            builders.ceiling.addQuad(
              [x0, WALL_H, z0], [x1, WALL_H, z0], [x1, WALL_H, z1], [x0, WALL_H, z1],
              [0, -1, 0], 0, 0, 1, 1
            );

            // Doorframe lintel and side jambs for D and E cells
            if (ch === "D" || ch === "E") {
              const d = doorByCell[`${r},${c}`];
              const lintelH = WALL_H - DOOR_H;
              const lintelY = DOOR_H + lintelH * 0.5;
              const tex = isHall ? "wallHall" : "wall";
              if (d.orientation === "ew") {
                builders[tex].addBox(cx, lintelY, cz, CELL, lintelH, WALL_T, 1.0, 0.35);
                builders.wood.addBox(x0 + 0.06, DOOR_H * 0.5, cz, 0.12, DOOR_H, WALL_T + 0.06, 0.2, 1.0);
                builders.wood.addBox(x1 - 0.06, DOOR_H * 0.5, cz, 0.12, DOOR_H, WALL_T + 0.06, 0.2, 1.0);
              } else {
                builders[tex].addBox(cx, lintelY, cz, WALL_T, lintelH, CELL, 1.0, 0.35);
                builders.wood.addBox(cx, DOOR_H * 0.5, z0 + 0.06, WALL_T + 0.06, DOOR_H, 0.12, 0.2, 1.0);
                builders.wood.addBox(cx, DOOR_H * 0.5, z1 - 0.06, WALL_T + 0.06, DOOR_H, 0.12, 0.2, 1.0);
              }
            }
          }
        }
      }

      // Moonlit exterior porch backdrop right outside the South Exit Door E
      const extBuilder = new MeshBuilder();
      extBuilder.addQuad(
        [exitDoor.x - 4.0, 0, exitDoor.z + 3.2],
        [exitDoor.x + 4.0, 0, exitDoor.z + 3.2],
        [exitDoor.x + 4.0, WALL_H + 1.0, exitDoor.z + 3.2],
        [exitDoor.x - 4.0, WALL_H + 1.0, exitDoor.z + 3.2],
        [0, 0, -1], 0, 0, 1, 1
      );
      extBuilder.addQuad(
        [exitDoor.x - 4.0, 0, exitDoor.z + 3.2],
        [exitDoor.x + 4.0, 0, exitDoor.z + 3.2],
        [exitDoor.x + 4.0, 0, exitDoor.z + 0.2],
        [exitDoor.x - 4.0, 0, exitDoor.z + 0.2],
        [0, 1, 0], 0, 0, 2, 1
      );

      // Static furniture
      for (const f of furnitureSpecs) {
        if (f.emissive && (f.emissive[0] > 0 || f.emissive[1] > 0 || f.emissive[2] > 0)) {
          embersBuilder.addBox(f.x, f.y, f.z, f.w, f.h, f.d, 1, 1);
        } else {
          const b = builders[f.tex] || builders.wood;
          b.addBox(f.x, f.y, f.z, f.w, f.h, f.d, Math.max(0.5, f.w * 0.5), Math.max(0.5, f.h * 0.5));
        }
      }

      // Wardrobes: wood shell + louver front face
      for (const w of wardrobes) {
        const isEW = w.nx !== 0; // front faces East (+X) or West (-X)
        const bw = isEW ? w.depth : w.width;
        const bd = isEW ? w.width : w.depth;
        builders.wood.addBox(w.x, w.height * 0.5, w.z, bw, w.height, bd, 1, 1);
        // Louver double door texture slightly proud of front face
        const eps = 0.018;
        if (w.nx === 1) {
          builders.wardrobeFront.addQuad(
            [w.x + bw * 0.5 + eps, 0.05, w.z + bd * 0.5 - 0.04],
            [w.x + bw * 0.5 + eps, 0.05, w.z - bd * 0.5 + 0.04],
            [w.x + bw * 0.5 + eps, w.height - 0.08, w.z - bd * 0.5 + 0.04],
            [w.x + bw * 0.5 + eps, w.height - 0.08, w.z + bd * 0.5 - 0.04],
            [1, 0, 0], 0, 0, 1, 1
          );
        } else if (w.nx === -1) {
          builders.wardrobeFront.addQuad(
            [w.x - bw * 0.5 - eps, 0.05, w.z - bd * 0.5 + 0.04],
            [w.x - bw * 0.5 - eps, 0.05, w.z + bd * 0.5 - 0.04],
            [w.x - bw * 0.5 - eps, w.height - 0.08, w.z + bd * 0.5 - 0.04],
            [w.x - bw * 0.5 - eps, w.height - 0.08, w.z - bd * 0.5 + 0.04],
            [-1, 0, 0], 0, 0, 1, 1
          );
        } else if (w.nz === 1) {
          builders.wardrobeFront.addQuad(
            [w.x - bw * 0.5 + 0.04, 0.05, w.z + bd * 0.5 + eps],
            [w.x + bw * 0.5 - 0.04, 0.05, w.z + bd * 0.5 + eps],
            [w.x + bw * 0.5 - 0.04, w.height - 0.08, w.z + bd * 0.5 + eps],
            [w.x - bw * 0.5 + 0.04, w.height - 0.08, w.z + bd * 0.5 + eps],
            [0, 0, 1], 0, 0, 1, 1
          );
        }
      }

      // Rugs slightly above floor (y=0.014) to prevent z-fighting
      for (const rg of rugs) {
        builders.rug.addQuad(
          [rg.x - rg.w * 0.5, 0.014, rg.z + rg.d * 0.5],
          [rg.x + rg.w * 0.5, 0.014, rg.z + rg.d * 0.5],
          [rg.x + rg.w * 0.5, 0.014, rg.z - rg.d * 0.5],
          [rg.x - rg.w * 0.5, 0.014, rg.z - rg.d * 0.5],
          [0, 1, 0], 0, 0, 1, 1
        );
      }

      // Portraits
      for (const p of portraits) {
        const pw = 0.72, ph = 0.92;
        if (p.nz === 1) {
          builders.portrait.addQuad(
            [p.x - pw * 0.5, p.y - ph * 0.5, p.z],
            [p.x + pw * 0.5, p.y - ph * 0.5, p.z],
            [p.x + pw * 0.5, p.y + ph * 0.5, p.z],
            [p.x - pw * 0.5, p.y + ph * 0.5, p.z],
            [0, 0, 1], 0, 0, 1, 1
          );
        } else if (p.nz === -1) {
          builders.portrait.addQuad(
            [p.x + pw * 0.5, p.y - ph * 0.5, p.z],
            [p.x - pw * 0.5, p.y - ph * 0.5, p.z],
            [p.x - pw * 0.5, p.y + ph * 0.5, p.z],
            [p.x + pw * 0.5, p.y + ph * 0.5, p.z],
            [0, 0, -1], 0, 0, 1, 1
          );
        } else if (p.nx === 1) {
          builders.portrait.addQuad(
            [p.x, p.y - ph * 0.5, p.z + pw * 0.5],
            [p.x, p.y - ph * 0.5, p.z - pw * 0.5],
            [p.x, p.y + ph * 0.5, p.z - pw * 0.5],
            [p.x, p.y + ph * 0.5, p.z + pw * 0.5],
            [1, 0, 0], 0, 0, 1, 1
          );
        } else if (p.nx === -1) {
          builders.portrait.addQuad(
            [p.x, p.y - ph * 0.5, p.z - pw * 0.5],
            [p.x, p.y - ph * 0.5, p.z + pw * 0.5],
            [p.x, p.y + ph * 0.5, p.z + pw * 0.5],
            [p.x, p.y + ph * 0.5, p.z - pw * 0.5],
            [-1, 0, 0], 0, 0, 1, 1
          );
        }
      }

      // Hanging bare light bulb fixtures
      for (const bp of [foyerBulb, kitchenBulb, hallSconce]) {
        builders.metal.addBox(bp.x, (WALL_H + bp.y) * 0.5, bp.z, 0.04, WALL_H - bp.y, 0.04, 0.2, 0.8);
        bulbBuilder.addBox(bp.x, bp.y - 0.06, bp.z, 0.14, 0.18, 0.14, 1, 1);
      }

      // Door panel mesh centered at hinge along +X
      const doorBuilder = new MeshBuilder();
      doorBuilder.addBox(CELL * 0.5 - 0.08, DOOR_H * 0.5, 0, CELL - 0.16, DOOR_H, 0.11, 1, 1);

      const staticMeshes = {};
      for (const k of Object.keys(builders)) {
        staticMeshes[k] = renderer.createMesh(builders[k]);
      }

      return {
        staticMeshes,
        doorMesh: renderer.createMesh(doorBuilder),
        embersMesh: renderer.createMesh(embersBuilder),
        bulbMesh: renderer.createMesh(bulbBuilder),
        extMesh: renderer.createMesh(extBuilder),
      };
    }

    function getDoorMatrix(door) {
      const baseAngle = door.orientation === "ew" ? 0 : -Math.PI * 0.5;
      const openAngle = door.openAmount * (Math.PI * 0.52) * door.swingDir;
      const m = Mat4.identity();
      Mat4.translate(m, door.hingeX, 0, door.hingeZ, m);
      Mat4.rotateY(m, baseAngle + openAngle, m);
      return m;
    }

    return {
      CELL,
      WALL_H,
      DOOR_H,
      ROWS,
      COLS,
      GRID,
      doors,
      doorByCell,
      exitDoor,
      wardrobes,
      keyCandidates,
      keyItem,
      batteries,
      notes,
      waypoints,
      playerSpawn,
      monsterSpawn,
      foyerBulb,
      fireplaceLight,
      kitchenBulb,
      hallSconce,
      exitMoonlight,
      getCell,
      cellCenter,
      worldToCell,
      isCellKitchen,
      resolveCircleCollision,
      hasLineOfSight,
      findPath,
      buildStaticMeshes,
      getDoorMatrix,
    };
  }

  window.DarkHouse.Map = { createHouseMap, CELL, WALL_H, DOOR_H, GRID, ROWS, COLS };
})();

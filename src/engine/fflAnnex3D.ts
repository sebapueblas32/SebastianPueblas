import * as THREE from 'three';
import {
  FFL_COLD_ROOM_DOOR,
  FFL_EAST_ATTACH_X,
  FFL_P05_CIRCLE,
  FFL_PLAN_H,
  FFL_PLAN_W,
  FFL_PROCESS_LINES_U,
  FFL_SANITIZATION_TRONERA,
  FFL_SCALE,
  FFL_SECTORS,
  FFL_UNIFIED_RACK_ROOM,
  FFL_WALL_SEGMENTS,
  FFL_WEST_BUMP_X,
  FFL_WEST_MAIN_X,
  FFL_Z_NORTH,
  FFL_Z_SOUTH,
  FflFacilityZone,
  FflSectorSpec,
  fflPlanToWorld,
  fflRectToWorldBounds,
  resolveFflSectorZone,
} from './fflAnnexLayout';

/**
 * Renders the FFL architectural annex footprint, room color zones, and CAD markings
 * directly onto the warehouse floor CanvasTexture.
 */
export function drawFflAnnexOnFloorCanvas(
  ctx: CanvasRenderingContext2D,
  toPxX: (wx: number) => number,
  toPxZ: (wz: number) => number
) {
  // Base architectural slab under main FFL body
  const slabLeft = toPxX(FFL_WEST_MAIN_X);
  const slabRight = toPxX(FFL_EAST_ATTACH_X);
  const slabTop = toPxZ(FFL_Z_NORTH);
  const slabBottom = toPxZ(FFL_Z_SOUTH);

  ctx.fillStyle = '#edf2f7';
  ctx.fillRect(slabLeft, slabTop, slabRight - slabLeft, slabBottom - slabTop);

  // Subtle architectural grid inside FFL annex
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 8]);
  for (let u = 4; u < FFL_PLAN_W; u += 4) {
    const pt = fflPlanToWorld(u, 0);
    const py = toPxZ(pt.z);
    ctx.beginPath();
    ctx.moveTo(slabLeft, py);
    ctx.lineTo(slabRight, py);
    ctx.stroke();
  }
  ctx.restore();

  // Room tint fills & outlines for all 17 sectors
  for (const sector of FFL_SECTORS) {
    for (const r of sector.rects) {
      const b = fflRectToWorldBounds(r);
      const x0 = toPxX(b.xMin);
      const x1 = toPxX(b.xMax);
      const z0 = toPxZ(b.zMin);
      const z1 = toPxZ(b.zMax);

      ctx.fillStyle = sector.fillColor;
      ctx.fillRect(x0, z0, x1 - x0, z1 - z0);

      ctx.strokeStyle = sector.borderColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(x0, z0, x1 - x0, z1 - z0);
    }
  }

  // 3 parallel Weber S4000 slicer & packaging line floor corridors (P15 -> P16)
  FFL_PROCESS_LINES_U.forEach((lineU, idx) => {
    const trackStart = fflPlanToWorld(lineU, 4.4);
    const trackEnd = fflPlanToWorld(lineU, 23.6);
    const x0 = toPxX(trackStart.x);
    const x1 = toPxX(trackEnd.x);
    const cy = toPxZ(trackStart.z);
    const trackHalfH = Math.abs(toPxZ(trackStart.z - 0.72) - cy);

    ctx.fillStyle = 'rgba(2, 132, 199, 0.08)';
    ctx.fillRect(x0, cy - trackHalfH, x1 - x0, trackHalfH * 2);
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.38)';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(x0, cy - trackHalfH, x1 - x0, trackHalfH * 2);

    // Subtle line label on floor next to each Weber S4000 slicer
    ctx.fillStyle = '#0369a1';
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`WEBER S4000 · L${idx + 1}`, x0 + 6, cy - trackHalfH - 4);

    // Cross-marked rectangular outfeed pad inside P16 near the Calle 5 portal
    const padBounds = fflRectToWorldBounds({
      u0: lineU - 1.35,
      v0: 21.3,
      u1: lineU + 1.35,
      v1: 22.8,
    });
    const px0 = toPxX(padBounds.xMin);
    const px1 = toPxX(padBounds.xMax);
    const pz0 = toPxZ(padBounds.zMin);
    const pz1 = toPxZ(padBounds.zMax);
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px0, pz0, px1 - px0, pz1 - pz0);
    ctx.beginPath();
    ctx.moveTo(px0, pz0);
    ctx.lineTo(px1, pz1);
    ctx.moveTo(px1, pz0);
    ctx.lineTo(px0, pz1);
    ctx.stroke();
  });

  // Safety zone floor marking around the Rotary Stretch-Wrapper (Encintadora) in P05
  const cPos = fflPlanToWorld(FFL_P05_CIRCLE.u, FFL_P05_CIRCLE.v);
  const cPxX = toPxX(cPos.x);
  const cPxZ = toPxZ(cPos.z);
  const cRadPx = Math.abs(
    toPxX(cPos.x + FFL_P05_CIRCLE.radiusPlan * FFL_SCALE) - cPxX
  );

  // Outer yellow safety perimeter circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(cPxX, cPxZ, cRadPx + 14, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(234, 179, 8, 0.14)';
  ctx.fill();
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 8]);
  ctx.stroke();
  ctx.restore();

  // Inner dark ring outline matching CAD circle
  ctx.beginPath();
  ctx.arc(cPxX, cPxZ, cRadPx, 0, Math.PI * 2);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 13px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('ENCINTADORA', cPxX, cPxZ + cRadPx + 18);

  // Unified Sala Racks (P01-P03): 2 rack rows oriented West-East (perpendicular to CDR)
  const rackRoom = fflRectToWorldBounds(FFL_UNIFIED_RACK_ROOM);
  const rackDepthZ = 2.04;
  const rackBayCount = 6;
  const rackBayPitchX = 2.72;
  const rackStartX = rackRoom.xMin + 1.05;
  const rackEndX = rackStartX + rackBayCount * rackBayPitchX;
  const rackRowCentersZ = [rackRoom.zMin + 1.48, rackRoom.zMax - 1.48];

  for (const rowZ of rackRowCentersZ) {
    const rx0 = toPxX(rackStartX);
    const rx1 = toPxX(rackEndX);
    const rz0 = toPxZ(rowZ - rackDepthZ / 2);
    const rz1 = toPxZ(rowZ + rackDepthZ / 2);

    ctx.fillStyle = 'rgba(2, 132, 199, 0.14)';
    ctx.fillRect(rx0, rz0, rx1 - rx0, rz1 - rz0);
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(rx0, rz0, rx1 - rx0, rz1 - rz0);

    // Individual bay dividers along X
    ctx.strokeStyle = 'rgba(3, 105, 161, 0.55)';
    ctx.lineWidth = 1.4;
    for (let b = 1; b < rackBayCount; b++) {
      const bx = toPxX(rackStartX + b * rackBayPitchX);
      ctx.beginPath();
      ctx.moveTo(bx, rz0);
      ctx.lineTo(bx, rz1);
      ctx.stroke();
    }
  }

  // Yellow safety forklift aisle stripes running West-East between the 2 rack rows
  ctx.save();
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 8]);
  for (const aisleEdgeZ of [rackRowCentersZ[0] + rackDepthZ / 2 + 0.65, rackRowCentersZ[1] - rackDepthZ / 2 - 0.65]) {
    const py = toPxZ(aisleEdgeZ);
    ctx.beginPath();
    ctx.moveTo(toPxX(rackStartX - 0.3), py);
    ctx.lineTo(toPxX(rackRoom.xMax + 0.6), py);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = '#0369a1';
  ctx.font = 'bold 14px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    'PASILLO RACKS · PERPENDICULAR CDR',
    toPxX((rackStartX + rackEndX) / 2),
    toPxZ(rackRoom.cz)
  );

  // Túnel de Sanitizado (P08) -> Tronera -> Pelado (P14) floor corridor marking
  const saniFloorB = fflRectToWorldBounds({
    u0: 13.3,
    v0: FFL_SANITIZATION_TRONERA.v0,
    u1: 18.9,
    v1: FFL_SANITIZATION_TRONERA.v1,
  });
  const sx0 = toPxX(saniFloorB.xMin);
  const sx1 = toPxX(saniFloorB.xMax);
  const sz0 = toPxZ(saniFloorB.zMin);
  const sz1 = toPxZ(saniFloorB.zMax);
  ctx.fillStyle = 'rgba(6, 182, 212, 0.14)';
  ctx.fillRect(sx0, sz0, sx1 - sx0, sz1 - sz0);
  ctx.strokeStyle = '#0891b2';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(sx0, sz0, sx1 - sx0, sz1 - sz0);

  // Highlighted Tronera pass-through threshold on the P08/P14 wall
  const troneraW = fflPlanToWorld(
    FFL_SANITIZATION_TRONERA.u,
    (FFL_SANITIZATION_TRONERA.v0 + FFL_SANITIZATION_TRONERA.v1) / 2
  );
  const ty = toPxZ(troneraW.z);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(sx0 - 4, ty);
  ctx.lineTo(sx1 + 4, ty);
  ctx.stroke();

  ctx.fillStyle = '#0e7490';
  ctx.font = 'bold 11px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('TRONERA → PELADO', sx1 + 8, ty);

  // Refrigerated Cold-Room Door threshold marking between Recepción (P06) and Cámara de Enfriado (P10) beside tunnel wall
  const doorP0 = fflPlanToWorld(FFL_COLD_ROOM_DOOR.u, FFL_COLD_ROOM_DOOR.v0);
  const doorP1 = fflPlanToWorld(FFL_COLD_ROOM_DOOR.u, FFL_COLD_ROOM_DOOR.v1);
  const dxLeft = Math.min(toPxX(doorP0.x), toPxX(doorP1.x));
  const dxRight = Math.max(toPxX(doorP0.x), toPxX(doorP1.x));
  const dzDoor = toPxZ(doorP0.z);
  ctx.fillStyle = 'rgba(13, 148, 136, 0.25)';
  ctx.fillRect(dxLeft, dzDoor - 8, dxRight - dxLeft, 16);
  ctx.strokeStyle = '#0f766e';
  ctx.lineWidth = 3;
  ctx.strokeRect(dxLeft, dzDoor - 8, dxRight - dxLeft, 16);

  ctx.fillStyle = '#0f766e';
  ctx.font = 'bold 11px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('PUERTA CÁMARA', (dxLeft + dxRight) / 2, dzDoor - 11);

  // Architectural title along far-west edge of FFL
  ctx.save();
  ctx.translate(toPxX(FFL_WEST_BUMP_X - 1.4), toPxZ(0));
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 26px ui-sans-serif, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FFL · SECTORES (FRENTE CALLE 5)', 0, 0);
  ctx.restore();
}

function wrapLabelLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(' ');
        current = rest;
        break;
      }
    }
  }
  lines.push(current);

  // Trim final line cleanly with ellipsis if still wider than maxWidth
  const lastIdx = lines.length - 1;
  let last = lines[lastIdx];
  if (ctx.measureText(last).width > maxWidth) {
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lastIdx] = `${last.trimEnd()}…`;
  }

  return lines.slice(0, maxLines);
}

function createSectorNameSpriteTexture(
  sector: FflSectorSpec,
  customName: string | undefined,
  isSelected: boolean,
  zone: FflFacilityZone
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 216;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const displayName = (customName && customName.trim()) || sector.defaultLabel;
  const accentColor = isSelected ? '#d97706' : zone === 'cdr' ? '#0284c7' : sector.badgeColor;

  const x = 14;
  const y = 16;
  const w = 532;
  const h = 184;
  const r = 22;

  // Soft elevation shadow behind nameplate
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.34)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = isSelected ? '#fef3c7' : 'rgba(255, 255, 255, 0.98)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.restore();

  // Left vertical color stripe clipped cleanly inside plaque
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = accentColor;
  ctx.fillRect(x, y, 22, h);
  ctx.restore();

  // Crisp outer border
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.lineWidth = isSelected ? 8 : 6;
  ctx.strokeStyle = accentColor;
  ctx.stroke();

  // Subtle sector code tag at top-left inside plaque
  const textLeft = x + 40;
  const textMaxW = w - 62;

  ctx.fillStyle = isSelected ? '#b45309' : '#64748b';
  ctx.font = 'bold 26px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(sector.code, textLeft, y + 16);

  // Subtle CDR / FFL zone badge at top-right when assigned to CDR
  if (zone === 'cdr') {
    const bw = 92;
    const bh = 34;
    const bx = x + w - bw - 18;
    const by = y + 14;
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 21px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CDR', bx + bw / 2, by + bh / 2 + 1);
  }

  // Main sector name (enlarged, auto-sized & wrapped up to 2 crisp lines)
  let fontSize = 54;
  ctx.font = `800 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  let lines = wrapLabelLines(ctx, displayName, textMaxW, 2);

  if (lines.length === 1 && ctx.measureText(lines[0]).width > textMaxW * 0.96) {
    fontSize = 46;
    ctx.font = `800 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    lines = wrapLabelLines(ctx, displayName, textMaxW, 2);
  } else if (lines.length > 1) {
    fontSize = 42;
    ctx.font = `800 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    lines = wrapLabelLines(ctx, displayName, textMaxW, 2);
  }

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  if (lines.length === 1) {
    ctx.fillText(lines[0], textLeft, y + 114, textMaxW);
  } else {
    ctx.fillText(lines[0], textLeft, y + 88, textMaxW);
    ctx.fillText(lines[1], textLeft, y + 140, textMaxW);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWeberHmiTexture(lineNumber: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 192);

  // Weber signature blue header bar
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, 256, 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px ui-sans-serif, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`WEBER S4000 · L${lineNumber}`, 12, 20);

  // Live metrics tiles
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(12, 52, 110, 56);
  ctx.fillRect(134, 52, 110, 56);
  ctx.fillRect(12, 120, 232, 58);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 12px ui-monospace, monospace';
  ctx.fillText('VELOCIDAD', 20, 68);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 22px ui-monospace, monospace';
  ctx.fillText('1200 RPM', 20, 92);

  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 12px ui-monospace, monospace';
  ctx.fillText('TEMP. SALA', 142, 68);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 22px ui-monospace, monospace';
  ctx.fillText('+2.0 °C', 142, 92);

  ctx.fillStyle = '#22c55e';
  ctx.fillRect(22, 134, 14, 14);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 16px ui-monospace, monospace';
  ctx.fillText('FETEADO ACTIVO', 46, 142);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px ui-monospace, monospace';
  ctx.fillText('ESPESOR 1.4mm · 200g/PACK', 22, 165);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWrapperHmiTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 192);

  ctx.fillStyle = '#d97706';
  ctx.fillRect(0, 0, 256, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px ui-sans-serif, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ENCINTADORA · P05', 12, 19);

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(14, 52, 228, 62);
  ctx.fillStyle = '#22c55e';
  ctx.font = 'bold 14px ui-monospace, monospace';
  ctx.fillText('CICLO AUTOMÁTICO', 24, 72);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 22px ui-monospace, monospace';
  ctx.fillText('PRE-ESTIRO 250%', 24, 98);

  // Progress bar
  ctx.fillStyle = '#334155';
  ctx.fillRect(14, 132, 228, 22);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(14, 132, 178, 22);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 13px ui-monospace, monospace';
  ctx.fillText('VUELTAS: 9 / 12 · TENSIÓN OK', 16, 172);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Composite 3D Industrial Cold-Cut Slicer (Weber S4000 / weSLICE 4000 style)
 * plus hygienic portioning conveyor, thermoformer bridge, and outfeed line into P16.
 */
function buildWeberS4000LineGroup(
  lineU: number,
  lineNumber: number,
  enableShadows: boolean,
  sharedMats: {
    stainless: THREE.MeshStandardMaterial;
    stainlessDark: THREE.MeshStandardMaterial;
    weberBlue: THREE.MeshStandardMaterial;
    beltBlue: THREE.MeshStandardMaterial;
    darkRubber: THREE.MeshStandardMaterial;
    safetyGlass: THREE.MeshPhysicalMaterial;
    greenLight: THREE.MeshStandardMaterial;
    amberLight: THREE.MeshStandardMaterial;
    redLight: THREE.MeshStandardMaterial;
    hamLog: THREE.MeshStandardMaterial;
    cheeseLog: THREE.MeshStandardMaterial;
    salamiLog: THREE.MeshStandardMaterial;
    cardboardBox: THREE.MeshStandardMaterial;
    woodPallet: THREE.MeshStandardMaterial;
    whiteFilm: THREE.MeshStandardMaterial;
  }
): { group: THREE.Group; textures: THREE.Texture[] } {
  const group = new THREE.Group();
  const hmiTex = createWeberHmiTexture(lineNumber);
  const hmiScreenMat = new THREE.MeshStandardMaterial({
    map: hmiTex,
    emissive: '#0ea5e9',
    emissiveIntensity: 0.2,
    roughness: 0.22,
    metalness: 0.1,
  });

  // Anchor coordinates along this line (West in P15 -> East into P16)
  const headWorld = fflPlanToWorld(lineU, 8.2);
  const outfeedEndWorld = fflPlanToWorld(lineU, 22.1);
  const slicerLocalGroup = new THREE.Group();
  slicerLocalGroup.position.set(headWorld.x, 0, headWorld.z);
  group.add(slicerLocalGroup);

  // --- A. Sanitary Open-Frame Stainless Chassis & Leveling Feet (local X = -4.6 .. +1.2) ---
  const footGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.08, 12);
  const legGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.96, 12);
  const legPositions: Array<[number, number]> = [
    [-4.35, -0.78],
    [-4.35, 0.78],
    [-2.2, -0.78],
    [-2.2, 0.78],
    [-0.15, -0.84],
    [-0.15, 0.84],
    [0.95, -0.84],
    [0.95, 0.84],
  ];
  for (const [lx, lz] of legPositions) {
    const foot = new THREE.Mesh(footGeo, sharedMats.darkRubber);
    foot.position.set(lx, 0.04, lz);
    const leg = new THREE.Mesh(legGeo, sharedMats.stainless);
    leg.position.set(lx, 0.56, lz);
    slicerLocalGroup.add(foot, leg);
  }

  // Longitudinal & cross stainless frame rails
  const sideRailGeo = new THREE.BoxGeometry(5.55, 0.16, 0.1);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(sideRailGeo, sharedMats.stainless);
    rail.position.set(-1.7, 0.96, side * 0.8);
    rail.castShadow = enableShadows;
    slicerLocalGroup.add(rail);
  }
  const lowerCabinet = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.82, 1.54),
    sharedMats.stainlessDark
  );
  lowerCabinet.position.set(-3.35, 0.54, 0);
  lowerCabinet.castShadow = enableShadows;
  slicerLocalGroup.add(lowerCabinet);

  // --- B. Inclined Multi-Lane Product Infeed Bed & Cold-Cut Fiambre Logs (-4.5 .. -0.55) ---
  const infeedAssembly = new THREE.Group();
  infeedAssembly.position.set(-2.55, 1.48, 0);
  infeedAssembly.rotation.z = -0.22; // Sloped downward toward slicing throat (+X)

  const feedTray = new THREE.Mesh(
    new THREE.BoxGeometry(3.85, 0.14, 1.56),
    sharedMats.stainless
  );
  feedTray.castShadow = enableShadows;
  infeedAssembly.add(feedTray);

  // 4 stainless lane dividers for 3 parallel cold-cut logs
  const dividerGeo = new THREE.BoxGeometry(3.7, 0.18, 0.04);
  for (const dz of [-0.66, -0.22, 0.22, 0.66]) {
    const div = new THREE.Mesh(dividerGeo, sharedMats.stainlessDark);
    div.position.set(0, 0.16, dz);
    infeedAssembly.add(div);
  }

  // 3 realistic cold-cut fiambre logs feeding into the Weber blade
  const hamGeo = new THREE.CylinderGeometry(0.14, 0.14, 2.35, 16);
  hamGeo.rotateZ(Math.PI / 2);
  const hamLog = new THREE.Mesh(hamGeo, sharedMats.hamLog);
  hamLog.position.set(0.25, 0.22, -0.44);

  const cheeseLog = new THREE.Mesh(
    new THREE.BoxGeometry(2.25, 0.22, 0.28),
    sharedMats.cheeseLog
  );
  cheeseLog.position.set(0.3, 0.2, 0);

  const salamiGeo = new THREE.CylinderGeometry(0.115, 0.115, 2.4, 16);
  salamiGeo.rotateZ(Math.PI / 2);
  const salamiLog = new THREE.Mesh(salamiGeo, sharedMats.salamiLog);
  salamiLog.position.set(0.2, 0.19, 0.44);

  infeedAssembly.add(hamLog, cheeseLog, salamiLog);

  // Rear pneumatic product gripper bridge clamping the logs
  const gripperBridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.44, 1.62),
    sharedMats.weberBlue
  );
  gripperBridge.position.set(-1.15, 0.36, 0);
  infeedAssembly.add(gripperBridge);

  // Transparent hygienic safety guard hood over infeed bed
  const infeedHood = new THREE.Mesh(
    new THREE.BoxGeometry(3.65, 0.62, 1.58),
    sharedMats.safetyGlass
  );
  infeedHood.position.set(-0.05, 0.46, 0);
  infeedAssembly.add(infeedHood);

  slicerLocalGroup.add(infeedAssembly);

  // --- C. Signature Weber S4000 Sculpted Slanted Cutting Head (-0.65 .. +1.05, Y = 0.85 .. 2.55) ---
  const headProfile = new THREE.Shape();
  headProfile.moveTo(-0.75, 0.86);
  headProfile.lineTo(1.05, 0.86);
  headProfile.lineTo(1.12, 1.48);
  headProfile.lineTo(0.68, 2.48); // Signature sloped front blade housing
  headProfile.lineTo(-0.58, 2.52);
  headProfile.lineTo(-0.82, 2.15);
  headProfile.closePath();

  const headWidth = 1.74;
  const headGeo = new THREE.ExtrudeGeometry(headProfile, {
    depth: headWidth,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  headGeo.translate(0, 0, -headWidth / 2);
  const headHousing = new THREE.Mesh(headGeo, sharedMats.stainless);
  headHousing.castShadow = enableShadows;
  headHousing.receiveShadow = enableShadows;
  slicerLocalGroup.add(headHousing);

  // Signature Weber blue corporate accent band across the slanted slicing head
  const weberStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.22, headWidth + 0.14),
    sharedMats.weberBlue
  );
  weberStripe.position.set(0.86, 2.02, 0);
  weberStripe.rotation.z = 0.42;
  slicerLocalGroup.add(weberStripe);

  // Translucent front inspection guard window showing the involute rotor blade inside
  const bladeWindow = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.72, 1.38),
    sharedMats.safetyGlass
  );
  bladeWindow.position.set(1.02, 1.68, 0);
  bladeWindow.rotation.z = 0.42;
  slicerLocalGroup.add(bladeWindow);

  // Internal circular stainless involute blade disc (visible behind safety window)
  const bladeDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.38, 0.04, 24),
    sharedMats.stainlessDark
  );
  bladeDisc.rotation.z = Math.PI / 2;
  bladeDisc.position.set(0.84, 1.56, 0);
  slicerLocalGroup.add(bladeDisc);

  // Top heavy stainless servo drive motor housing
  const servoMotor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.92, 16),
    sharedMats.stainlessDark
  );
  servoMotor.rotation.z = Math.PI / 2;
  servoMotor.position.set(-0.18, 2.74, 0);
  slicerLocalGroup.add(servoMotor);

  // --- D. Articulated Operator Swing-Arm HMI Touchscreen + Tri-Color Andon Light Stack ---
  const armBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.75, 10),
    sharedMats.stainlessDark
  );
  armBase.position.set(0.2, 2.32, -0.94);
  const armHoriz = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 0.65, 10),
    sharedMats.stainlessDark
  );
  armHoriz.rotation.x = Math.PI / 2;
  armHoriz.position.set(0.2, 2.02, -1.24);
  slicerLocalGroup.add(armBase, armHoriz);

  const hmiBezel = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.56, 0.72),
    sharedMats.stainless
  );
  hmiBezel.position.set(0.32, 1.88, -1.52);
  hmiBezel.rotation.y = -0.35;
  const hmiScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.46),
    hmiScreenMat
  );
  hmiScreen.position.set(0.066, 0, 0);
  hmiScreen.rotation.y = Math.PI / 2;
  hmiBezel.add(hmiScreen);
  slicerLocalGroup.add(hmiBezel);

  // Tri-color Andon status tower on top of the Weber head
  const andonPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.58, 10),
    sharedMats.stainlessDark
  );
  andonPole.position.set(-0.42, 2.82, 0.66);
  const tierGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.11, 14);
  const greenTier = new THREE.Mesh(tierGeo, sharedMats.greenLight);
  greenTier.position.set(-0.42, 3.12, 0.66);
  const amberTier = new THREE.Mesh(tierGeo, sharedMats.amberLight);
  amberTier.position.set(-0.42, 3.24, 0.66);
  const redTier = new THREE.Mesh(tierGeo, sharedMats.redLight);
  redTier.position.set(-0.42, 3.36, 0.66);
  slicerLocalGroup.add(andonPole, greenTier, amberTier, redTier);

  // --- E. Hygienic Blue Portioning Belt, Shingled Fiambres & Thermoformer Line (P15 -> P16) ---
  const beltStartLocalX = 1.05;
  const beltEndLocalX = outfeedEndWorld.x - headWorld.x;
  const beltTotalLen = Math.max(4, beltEndLocalX - beltStartLocalX);
  const beltMidX = beltStartLocalX + beltTotalLen / 2;

  // Blue polyurethane hygienic conveyor belt
  const beltMesh = new THREE.Mesh(
    new THREE.BoxGeometry(beltTotalLen, 0.07, 1.08),
    sharedMats.beltBlue
  );
  beltMesh.position.set(beltMidX, 0.94, 0);
  beltMesh.receiveShadow = enableShadows;
  slicerLocalGroup.add(beltMesh);

  // Brushed stainless conveyor side channels
  const convRailGeo = new THREE.BoxGeometry(beltTotalLen, 0.15, 0.08);
  for (const side of [-1, 1]) {
    const cr = new THREE.Mesh(convRailGeo, sharedMats.stainless);
    cr.position.set(beltMidX, 0.96, side * 0.58);
    slicerLocalGroup.add(cr);
  }

  // Sanitary tubular support legs along the entire conveyor run
  const convLegGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.9, 10);
  const supportCount = 8;
  for (let i = 0; i <= supportCount; i++) {
    const sx = beltStartLocalX + 0.6 + (i / supportCount) * (beltTotalLen - 1.2);
    for (const side of [-1, 1]) {
      const cl = new THREE.Mesh(convLegGeo, sharedMats.stainless);
      cl.position.set(sx, 0.45, side * 0.56);
      slicerLocalGroup.add(cl);
    }
  }

  // Shingled cold-cut portions riding on the blue belt exiting the Weber S4000
  const portionGeo = new THREE.BoxGeometry(0.24, 0.045, 0.22);
  const portionMats = [sharedMats.hamLog, sharedMats.cheeseLog, sharedMats.salamiLog];
  for (let p = 0; p < 8; p++) {
    const px = 1.45 + p * 0.68;
    for (let lane = 0; lane < 3; lane++) {
      const pz = (lane - 1) * 0.34;
      const portion = new THREE.Mesh(portionGeo, portionMats[lane]);
      portion.position.set(px, 1.0, pz);
      slicerLocalGroup.add(portion);
    }
  }

  // Mid-line Hygienic Thermoformer / Checkweigher Arch Station inside P15
  const thermoX = 7.4;
  const thermoBase = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.92, 1.48),
    sharedMats.stainlessDark
  );
  thermoBase.position.set(thermoX, 0.46, 0);
  thermoBase.castShadow = enableShadows;
  const thermoHood = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.78, 1.42),
    sharedMats.safetyGlass
  );
  thermoHood.position.set(thermoX, 1.38, 0);
  const thermoArch = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.92, 1.54),
    sharedMats.weberBlue
  );
  thermoArch.position.set(thermoX + 1.15, 1.44, 0);
  const filmSpindle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 1.26, 16),
    sharedMats.whiteFilm
  );
  filmSpindle.rotation.x = Math.PI / 2;
  filmSpindle.position.set(thermoX - 0.95, 1.98, 0);
  slicerLocalGroup.add(thermoBase, thermoHood, thermoArch, filmSpindle);

  // Finished packed cold-cut cartons moving into P16 toward Calle 5
  const cartonGeo = new THREE.BoxGeometry(0.54, 0.34, 0.42);
  for (let c = 0; c < 5; c++) {
    const cx = 10.6 + c * 2.15;
    if (cx < beltEndLocalX - 1.2) {
      const box = new THREE.Mesh(cartonGeo, sharedMats.cardboardBox);
      box.position.set(cx, 1.15, 0);
      box.castShadow = enableShadows;
      slicerLocalGroup.add(box);
    }
  }

  // End-of-line accumulation pallet staged on P16 pad facing Calle 5
  const endPallet = new THREE.Mesh(
    new THREE.BoxGeometry(1.22, 0.14, 1.04),
    sharedMats.woodPallet
  );
  endPallet.position.set(beltEndLocalX + 0.9, 0.07, 0);
  const endStack = new THREE.Mesh(
    new THREE.BoxGeometry(1.12, 0.96, 0.96),
    sharedMats.cardboardBox
  );
  endStack.position.set(beltEndLocalX + 0.9, 0.62, 0);
  endStack.castShadow = enableShadows;
  slicerLocalGroup.add(endPallet, endStack);

  return { group, textures: [hmiTex] };
}

/**
 * Composite 3D Automatic Rotary Turntable Pallet Stretch-Wrapper ("Encintadora")
 * anchored precisely inside the circular marking of Sector P05.
 */
function buildRotaryStretchWrapperGroup(
  enableShadows: boolean,
  sharedMats: {
    stainless: THREE.MeshStandardMaterial;
    stainlessDark: THREE.MeshStandardMaterial;
    weberBlue: THREE.MeshStandardMaterial;
    darkRubber: THREE.MeshStandardMaterial;
    safetyYellow: THREE.MeshStandardMaterial;
    greenLight: THREE.MeshStandardMaterial;
    amberLight: THREE.MeshStandardMaterial;
    redLight: THREE.MeshStandardMaterial;
    cardboardBox: THREE.MeshStandardMaterial;
    woodPallet: THREE.MeshStandardMaterial;
    whiteFilm: THREE.MeshStandardMaterial;
  }
): { group: THREE.Group; textures: THREE.Texture[] } {
  const group = new THREE.Group();
  const centerWorld = fflPlanToWorld(FFL_P05_CIRCLE.u, FFL_P05_CIRCLE.v);
  group.position.set(centerWorld.x, 0, centerWorld.z);

  const circleR = FFL_P05_CIRCLE.radiusPlan * FFL_SCALE; // ~2.22m
  const wrapperHmiTex = createWrapperHmiTexture();

  const hmiMat = new THREE.MeshStandardMaterial({
    map: wrapperHmiTex,
    emissive: '#f59e0b',
    emissiveIntensity: 0.18,
    roughness: 0.25,
  });
  const turntableMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.36,
    metalness: 0.74,
  });
  const mastFrameMat = new THREE.MeshStandardMaterial({
    color: '#0369a1',
    roughness: 0.34,
    metalness: 0.42,
  });
  const stretchWrapMat = new THREE.MeshPhysicalMaterial({
    color: '#e0f2fe',
    transparent: true,
    opacity: 0.38,
    roughness: 0.12,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  // 1. Low-profile circular steel base ring + safety yellow perimeter bumper
  const outerRing = new THREE.Mesh(
    new THREE.CylinderGeometry(circleR * 0.94, circleR * 0.98, 0.1, 36),
    sharedMats.safetyYellow
  );
  outerRing.position.set(0, 0.05, 0);
  outerRing.receiveShadow = enableShadows;
  group.add(outerRing);

  // Rotary diamond-plate steel turntable platform
  const turntable = new THREE.Mesh(
    new THREE.CylinderGeometry(circleR * 0.85, circleR * 0.85, 0.12, 36),
    turntableMat
  );
  turntable.position.set(0, 0.09, 0);
  turntable.castShadow = enableShadows;
  turntable.receiveShadow = enableShadows;
  group.add(turntable);

  // Center alignment ring on turntable
  const centerDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 0.02, 24),
    sharedMats.stainlessDark
  );
  centerDisc.position.set(0, 0.155, 0);
  group.add(centerDisc);

  // Tapered forklift/pallet-jack loading ramp extending toward +X (Calle 5 side)
  const rampShape = new THREE.Shape();
  rampShape.moveTo(0, 0);
  rampShape.lineTo(1.15, 0);
  rampShape.lineTo(0, 0.15);
  rampShape.closePath();
  const rampGeo = new THREE.ExtrudeGeometry(rampShape, {
    depth: 1.56,
    bevelEnabled: false,
  });
  rampGeo.translate(0, 0, -0.78);
  const ramp = new THREE.Mesh(rampGeo, turntableMat);
  ramp.position.set(circleR * 0.82, 0.005, 0);
  ramp.receiveShadow = enableShadows;
  group.add(ramp);

  // 2. Palletized Refrigerated Cargo Being Actively Wrapped on the Turntable
  const palletGroup = new THREE.Group();
  palletGroup.position.set(0, 0.15, 0);
  palletGroup.rotation.y = 0.28; // Mid-rotation dynamic pose

  const woodBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.24, 0.14, 1.04),
    sharedMats.woodPallet
  );
  woodBase.position.set(0, 0.07, 0);
  woodBase.castShadow = enableShadows;
  palletGroup.add(woodBase);

  // Stacked cartons (3 layers of refrigerated product boxes)
  const cargoCore = new THREE.Mesh(
    new THREE.BoxGeometry(1.14, 1.46, 0.96),
    sharedMats.cardboardBox
  );
  cargoCore.position.set(0, 0.87, 0);
  cargoCore.castShadow = enableShadows;
  palletGroup.add(cargoCore);

  // Glossy translucent stretch-film cocoon tightly wrapped around the pallet load
  const wrapSheath = new THREE.Mesh(
    new THREE.BoxGeometry(1.19, 1.4, 1.01),
    stretchWrapMat
  );
  wrapSheath.position.set(0, 0.85, 0);
  palletGroup.add(wrapSheath);

  group.add(palletGroup);

  // 3. Heavy Vertical Mast Tower + Pre-Stretch Film Roll Carriage (West edge of turntable)
  const mastX = -(circleR * 0.96 + 0.36);

  const mastBasePlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.16, 1.12),
    turntableMat
  );
  mastBasePlate.position.set(mastX, 0.08, 0);
  mastBasePlate.castShadow = enableShadows;
  group.add(mastBasePlate);

  const mastColumn = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 3.05, 0.56),
    mastFrameMat
  );
  mastColumn.position.set(mastX, 1.62, 0);
  mastColumn.castShadow = enableShadows;
  group.add(mastColumn);

  // Dual vertical stainless guide tracks along front of mast
  const trackGeo = new THREE.BoxGeometry(0.06, 2.85, 0.07);
  for (const tz of [-0.2, 0.2]) {
    const tr = new THREE.Mesh(trackGeo, sharedMats.stainless);
    tr.position.set(mastX + 0.24, 1.62, tz);
    group.add(tr);
  }

  // Mast top motor crown & beacon stack
  const mastCrown = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.28, 0.68),
    turntableMat
  );
  mastCrown.position.set(mastX, 3.22, 0);
  group.add(mastCrown);

  const beaconPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 0.45, 10),
    sharedMats.stainlessDark
  );
  beaconPole.position.set(mastX, 3.55, 0);
  const bGreen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 0.12, 14),
    sharedMats.greenLight
  );
  bGreen.position.set(mastX, 3.8, 0);
  const bAmber = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 0.12, 14),
    sharedMats.amberLight
  );
  bAmber.position.set(mastX, 3.93, 0);
  group.add(beaconPole, bGreen, bAmber);

  // Overhead pneumatic top-press stabilizer arm extending above the pallet
  const topArmLen = Math.abs(mastX);
  const topArm = new THREE.Mesh(
    new THREE.BoxGeometry(topArmLen, 0.18, 0.22),
    mastFrameMat
  );
  topArm.position.set(mastX / 2, 2.94, 0);
  topArm.castShadow = enableShadows;
  const pressRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.92, 12),
    sharedMats.stainless
  );
  pressRod.position.set(0, 2.42, 0);
  const pressPlaten = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 0.08, 24),
    sharedMats.safetyYellow
  );
  pressPlaten.position.set(0, 1.96, 0);
  group.add(topArm, pressRod, pressPlaten);

  // Pre-stretch film carriage mounted at mid-height on the mast (Y = 1.25m)
  const carriage = new THREE.Group();
  carriage.position.set(mastX + 0.46, 1.22, 0);

  const carriageBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.84, 0.72),
    turntableMat
  );
  carriageBody.castShadow = enableShadows;
  const carriageGuard = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.12, 0.74),
    sharedMats.safetyYellow
  );
  carriageGuard.position.set(0, -0.38, 0);
  carriage.add(carriageBody, carriageGuard);

  // Jumbo vertical stretch-film bobina (roll) + twin stainless pre-stretch rollers
  const filmRoll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.15, 0.62, 20),
    sharedMats.whiteFilm
  );
  filmRoll.position.set(0.16, 0.04, 0.22);
  const filmCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.74, 12),
    sharedMats.stainlessDark
  );
  filmCore.position.set(0.16, 0.04, 0.22);
  const roller1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.64, 12),
    sharedMats.stainless
  );
  roller1.position.set(0.24, 0.04, -0.14);
  const roller2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.64, 12),
    sharedMats.stainless
  );
  roller2.position.set(0.26, 0.04, -0.28);
  carriage.add(filmRoll, filmCore, roller1, roller2);
  group.add(carriage);

  // Live taut stretch-film web sheet spanning from the carriage roller onto the pallet
  const webLen = Math.hypot(Math.abs(mastX + 0.7) - 0.56, 0.42);
  const filmWeb = new THREE.Mesh(
    new THREE.PlaneGeometry(webLen, 0.56),
    stretchWrapMat
  );
  filmWeb.position.set((mastX + 0.72 - 0.52) / 2, 1.24, -0.36);
  filmWeb.rotation.y = 0.22;
  group.add(filmWeb);

  // 4. Operator HMI Control Pedestal & Yellow Safety Light-Curtain Posts
  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(mastX + 0.15, 0, 1.48);

  const pedBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1.18, 0.48),
    turntableMat
  );
  pedBase.position.set(0, 0.59, 0);
  pedBase.castShadow = enableShadows;
  const pedTop = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.46, 0.52),
    mastFrameMat
  );
  pedTop.position.set(0, 1.38, 0);
  const pedScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.32), hmiMat);
  pedScreen.position.set(0.296, 1.4, 0);
  pedScreen.rotation.y = Math.PI / 2;
  const eStop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.05, 12),
    sharedMats.redLight
  );
  eStop.rotation.z = Math.PI / 2;
  eStop.position.set(0.31, 1.18, 0.16);
  consoleGroup.add(pedBase, pedTop, pedScreen, eStop);
  group.add(consoleGroup);

  // 2 yellow safety light-curtain posts framing the loading side
  const postGeo = new THREE.BoxGeometry(0.14, 1.85, 0.14);
  const sensorGeo = new THREE.BoxGeometry(0.05, 1.55, 0.06);
  for (const sz of [-1.85, 1.85]) {
    const post = new THREE.Mesh(postGeo, sharedMats.safetyYellow);
    post.position.set(circleR * 0.85, 0.925, sz);
    post.castShadow = enableShadows;
    const sensor = new THREE.Mesh(sensorGeo, sharedMats.darkRubber);
    sensor.position.set(circleR * 0.85, 0.98, sz > 0 ? sz - 0.07 : sz + 0.07);
    group.add(post, sensor);
  }

  return { group, textures: [wrapperHmiTex] };
}

/**
 * Builds the 2 industrial selective pallet rack rows inside the unified P01-P03 room,
 * oriented West-East (along X), strictly perpendicular to the North-South CDR racks.
 */
function buildPerpendicularRackHallGroup(
  enableShadows: boolean,
  sharedMats: {
    safetyYellow: THREE.MeshStandardMaterial;
    cardboardBox: THREE.MeshStandardMaterial;
    woodPallet: THREE.MeshStandardMaterial;
    whiteFilm: THREE.MeshStandardMaterial;
  },
  portalAccentMat: THREE.MeshStandardMaterial
): THREE.Group {
  const group = new THREE.Group();
  const room = fflRectToWorldBounds(FFL_UNIFIED_RACK_ROOM);

  const rackDepthZ = 2.04;
  const bayCount = 6;
  const bayPitchX = 2.72;
  const xStart = room.xMin + 1.05;
  const postH = 4.45;
  const beamLevels = [
    { y: 1.48, color: '#0284c7' }, // Level 2 sky-blue picking header beam (matches CDR)
    { y: 2.94, color: '#ea580c' }, // Level 3 safety-orange reserve beam (matches CDR)
  ];

  // Two single-faced rack rows running along X (North wall row & South wall row)
  const rows = [
    { zCenter: room.zMin + 1.48, aisleDirZ: 1 },  // Faces South (+Z) into central aisle
    { zCenter: room.zMax - 1.48, aisleDirZ: -1 }, // Faces North (-Z) into central aisle
  ];

  const uprightMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.45,
    metalness: 0.65,
  });
  const pickingBeamMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    roughness: 0.48,
    metalness: 0.35,
  });
  const reserveBeamMat = new THREE.MeshStandardMaterial({
    color: '#ea580c',
    roughness: 0.48,
    metalness: 0.35,
  });
  const whiteCartonMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.72,
    metalness: 0.04,
  });
  const blueCartonMat = new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    roughness: 0.68,
    metalness: 0.05,
  });
  const shrinkWrapMat = new THREE.MeshPhysicalMaterial({
    color: '#f0f9ff',
    transparent: true,
    opacity: 0.24,
    roughness: 0.14,
    metalness: 0.05,
  });

  // Shared geometries for both rows
  const postGeo = new THREE.BoxGeometry(0.11, postH, 0.11);
  const footPlateGeo = new THREE.BoxGeometry(0.24, 0.04, 0.24);
  const guardGeo = new THREE.BoxGeometry(0.18, 0.52, 0.18);
  const horizBraceGeo = new THREE.BoxGeometry(0.05, 0.05, rackDepthZ - 0.1);
  const diagLen = Math.hypot(rackDepthZ - 0.14, 0.95);
  const diagBraceGeo = new THREE.BoxGeometry(0.045, 0.045, diagLen);
  const diagAngle = Math.atan2(0.95, rackDepthZ - 0.14);

  const beamGeo = new THREE.BoxGeometry(bayPitchX - 0.11, 0.12, 0.08);
  const crossBarGeo = new THREE.BoxGeometry(0.07, 0.05, rackDepthZ - 0.12);
  const palletGeo = new THREE.BoxGeometry(1.12, 0.14, 1.84);

  const cargoMats = [sharedMats.cardboardBox, whiteCartonMat, blueCartonMat];

  rows.forEach((row, rowIdx) => {
    const halfD = rackDepthZ / 2;

    // 1. Upright End Frames (7 frames per row along X)
    for (let i = 0; i <= bayCount; i++) {
      const fx = xStart + i * bayPitchX;

      for (const side of [-1, 1]) {
        const fz = row.zCenter + side * halfD;

        const post = new THREE.Mesh(postGeo, uprightMat);
        post.position.set(fx, postH / 2, fz);
        post.castShadow = enableShadows;
        post.receiveShadow = enableShadows;
        group.add(post);

        const foot = new THREE.Mesh(footPlateGeo, uprightMat);
        foot.position.set(fx, 0.02, fz);
        group.add(foot);

        // Yellow impact protector on aisle-facing upright posts
        if (side === row.aisleDirZ) {
          const guard = new THREE.Mesh(guardGeo, sharedMats.safetyYellow);
          guard.position.set(fx, 0.26, fz + side * 0.04);
          group.add(guard);
        }
      }

      // Horizontal & diagonal Z-bracing struts across rack depth
      for (const by of [0.55, 1.75, 2.95, 4.15]) {
        const hb = new THREE.Mesh(horizBraceGeo, uprightMat);
        hb.position.set(fx, by, row.zCenter);
        group.add(hb);
      }
      for (let d = 0; d < 3; d++) {
        const db = new THREE.Mesh(diagBraceGeo, uprightMat);
        db.position.set(fx, 1.15 + d * 1.2, row.zCenter);
        db.rotation.x = d % 2 === 0 ? diagAngle : -diagAngle;
        group.add(db);
      }
    }

    // 2. Longitudinal Load Beams (along X) + Pallet Cross-Bars + Pallets across all 6 bays
    for (let bay = 0; bay < bayCount; bay++) {
      const bxCenter = xStart + (bay + 0.5) * bayPitchX;

      // Beams on elevated levels (N2 sky-blue, N3 safety-orange)
      beamLevels.forEach((lvl, lvlIdx) => {
        const bMat = lvlIdx === 0 ? pickingBeamMat : reserveBeamMat;
        for (const side of [-1, 1]) {
          const beam = new THREE.Mesh(beamGeo, bMat);
          beam.position.set(bxCenter, lvl.y, row.zCenter + side * (halfD - 0.04));
          beam.castShadow = enableShadows;
          group.add(beam);
        }
        // Two pallet support cross-bars per bay per level
        for (const ox of [-0.64, 0.64]) {
          const cb = new THREE.Mesh(crossBarGeo, uprightMat);
          cb.position.set(bxCenter + ox, lvl.y + 0.03, row.zCenter);
          group.add(cb);
        }
      });

      // Populate 2 pallet slots per bay × 3 levels (N1 floor, N2, N3)
      const levelBaseYs = [0.0, 1.54, 3.0];
      levelBaseYs.forEach((baseY, lvlIdx) => {
        for (let slot = 0; slot < 2; slot++) {
          const hash = (rowIdx * 37 + bay * 13 + lvlIdx * 7 + slot * 5) % 11;
          // ~78% realistic occupancy so empty bays clearly expose the perpendicular beams
          if (hash === 0 || hash === 4) continue;

          const px = bxCenter + (slot === 0 ? -0.64 : 0.64);
          const cargoH = 0.88 + ((hash % 3) * 0.11);

          const pallet = new THREE.Mesh(palletGeo, sharedMats.woodPallet);
          pallet.position.set(px, baseY + 0.07, row.zCenter);
          pallet.castShadow = enableShadows;
          pallet.receiveShadow = enableShadows;
          group.add(pallet);

          const cMat = cargoMats[(rowIdx + bay + lvlIdx + slot) % cargoMats.length];
          const cargo = new THREE.Mesh(
            new THREE.BoxGeometry(1.04, cargoH, 1.72),
            cMat
          );
          cargo.position.set(px, baseY + 0.14 + cargoH / 2, row.zCenter);
          cargo.castShadow = enableShadows;
          cargo.receiveShadow = enableShadows;
          group.add(cargo);

          // Glossy stretch-film wrap layer around upper pallets
          if (hash % 2 === 1) {
            const wrap = new THREE.Mesh(
              new THREE.BoxGeometry(1.07, cargoH - 0.06, 1.75),
              shrinkWrapMat
            );
            wrap.position.set(px, baseY + 0.14 + cargoH / 2, row.zCenter);
            group.add(wrap);
          }
        }
      });
    }
  });

  // 3. Portal Lintel & Yellow Protective Bollards framing forklift entry from P05 into central aisle
  const portalCenter = fflPlanToWorld(32.35, 12.2);
  const portalSpanZ = 3.1 * FFL_SCALE;
  const portalLintel = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.42, portalSpanZ + 0.36),
    portalAccentMat
  );
  portalLintel.position.set(portalCenter.x, 2.86, portalCenter.z);
  group.add(portalLintel);

  for (const side of [-1, 1]) {
    const bollard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 1.0, 10),
      sharedMats.safetyYellow
    );
    bollard.position.set(
      portalCenter.x + 0.36,
      0.5,
      portalCenter.z + side * (portalSpanZ / 2 + 0.14)
    );
    group.add(bollard);
  }

  return group;
}

function createSanitizerHmiTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 192);

  ctx.fillStyle = '#0891b2';
  ctx.fillRect(0, 0, 256, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px ui-sans-serif, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('TÚNEL SANITIZADO · P08', 12, 19);

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(12, 50, 112, 58);
  ctx.fillRect(132, 50, 112, 58);
  ctx.fillRect(12, 120, 232, 58);

  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 11px ui-monospace, monospace';
  ctx.fillText('PERACÉTICO', 20, 66);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px ui-monospace, monospace';
  ctx.fillText('150 PPM', 20, 92);

  ctx.fillStyle = '#a78bfa';
  ctx.font = 'bold 11px ui-monospace, monospace';
  ctx.fillText('LÁMP. UV-C', 140, 66);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px ui-monospace, monospace';
  ctx.fillText('100% ON', 140, 92);

  ctx.fillStyle = '#22c55e';
  ctx.fillRect(22, 134, 14, 14);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 15px ui-monospace, monospace';
  ctx.fillText('TRONERA → PELADO OK', 44, 142);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px ui-monospace, monospace';
  ctx.fillText('PRESIÓN POSITIVA · CICLO ACTIVO', 22, 165);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Composite 3D Industrial Food-Grade Sanitization Tunnel ("Equipo de Sanitización")
 * inside P08 connected through a physical wall Tronera (pass-through hatch with PVC
 * strip curtains & sanitary collar) directly into Pelado (P14).
 */
function buildSanitizationTunnelGroup(
  enableShadows: boolean,
  sharedMats: {
    stainless: THREE.MeshStandardMaterial;
    stainlessDark: THREE.MeshStandardMaterial;
    weberBlue: THREE.MeshStandardMaterial;
    beltBlue: THREE.MeshStandardMaterial;
    darkRubber: THREE.MeshStandardMaterial;
    safetyGlass: THREE.MeshPhysicalMaterial;
    greenLight: THREE.MeshStandardMaterial;
    amberLight: THREE.MeshStandardMaterial;
    hamLog: THREE.MeshStandardMaterial;
    cheeseLog: THREE.MeshStandardMaterial;
    salamiLog: THREE.MeshStandardMaterial;
  },
  wallMats: {
    intWall: THREE.MeshStandardMaterial;
    curb: THREE.MeshStandardMaterial;
    cap: THREE.MeshStandardMaterial;
  }
): { group: THREE.Group; textures: THREE.Texture[] } {
  const group = new THREE.Group();
  const hmiTex = createSanitizerHmiTexture();

  const vCenter =
    (FFL_SANITIZATION_TRONERA.v0 + FFL_SANITIZATION_TRONERA.v1) / 2;
  const troneraPos = fflPlanToWorld(FFL_SANITIZATION_TRONERA.u, vCenter);
  const troneraSpanX =
    (FFL_SANITIZATION_TRONERA.v1 - FFL_SANITIZATION_TRONERA.v0) * FFL_SCALE;

  const infeedEnd = fflPlanToWorld(18.9, vCenter); // North end inside P08
  const outfeedEnd = fflPlanToWorld(13.3, vCenter); // Receiving end inside Pelado (P14)
  const chamberStart = fflPlanToWorld(18.15, vCenter);
  const chamberEnd = fflPlanToWorld(15.15, vCenter);

  const cx = troneraPos.x;
  const totalBeltLenZ = outfeedEnd.z - infeedEnd.z;
  const beltMidZ = (infeedEnd.z + outfeedEnd.z) / 2;
  const chamberLenZ = chamberEnd.z - chamberStart.z;
  const chamberMidZ = (chamberStart.z + chamberEnd.z) / 2;

  const hmiScreenMat = new THREE.MeshStandardMaterial({
    map: hmiTex,
    emissive: '#06b6d4',
    emissiveIntensity: 0.22,
    roughness: 0.22,
    metalness: 0.1,
  });
  const uvGlowMat = new THREE.MeshStandardMaterial({
    color: '#818cf8',
    emissive: '#6366f1',
    emissiveIntensity: 1.15,
    roughness: 0.2,
  });
  const pvcCurtainMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: 0.48,
    roughness: 0.16,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const chemicalDrumMat = new THREE.MeshStandardMaterial({
    color: '#0369a1',
    roughness: 0.42,
    metalness: 0.1,
  });
  const cyanAccentMat = new THREE.MeshStandardMaterial({
    color: '#0891b2',
    roughness: 0.36,
    metalness: 0.28,
  });

  // --- 1. Continuous Hygienic Stainless Conveyor Running from P08 -> Through Tronera -> Pelado (P14) ---
  const beltMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.94, 0.07, totalBeltLenZ),
    sharedMats.beltBlue
  );
  beltMesh.position.set(cx, 0.94, beltMidZ);
  beltMesh.receiveShadow = enableShadows;
  group.add(beltMesh);

  const railGeo = new THREE.BoxGeometry(0.08, 0.15, totalBeltLenZ);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(railGeo, sharedMats.stainless);
    rail.position.set(cx + side * 0.51, 0.96, beltMidZ);
    rail.castShadow = enableShadows;
    group.add(rail);
  }

  // Sanitary tubular legs + rubber feet supporting infeed (P08) and outfeed table (Pelado P14)
  const legGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.9, 10);
  const footGeo = new THREE.CylinderGeometry(0.065, 0.08, 0.06, 10);
  const legZs = [
    infeedEnd.z + 0.25,
    chamberStart.z + 0.15,
    chamberEnd.z - 0.15,
    troneraPos.z + 0.45,
    outfeedEnd.z - 0.25,
  ];
  for (const lz of legZs) {
    for (const side of [-1, 1]) {
      const lx = cx + side * 0.5;
      const leg = new THREE.Mesh(legGeo, sharedMats.stainless);
      leg.position.set(lx, 0.48, lz);
      const foot = new THREE.Mesh(footGeo, sharedMats.darkRubber);
      foot.position.set(lx, 0.03, lz);
      group.add(leg, foot);
    }
  }

  // Cold-cut fiambre logs entering the tunnel (P08) and exiting sanitized into Pelado (P14)
  const logGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.62, 14);
  logGeo.rotateX(Math.PI / 2);
  const logMats = [sharedMats.hamLog, sharedMats.cheeseLog, sharedMats.salamiLog];
  const productZs = [infeedEnd.z + 0.55, troneraPos.z + 0.72, outfeedEnd.z - 0.72];
  productZs.forEach((pz, pIdx) => {
    for (let lane = -1; lane <= 1; lane++) {
      const item = new THREE.Mesh(logGeo, logMats[(pIdx + lane + 3) % 3]);
      item.position.set(cx + lane * 0.27, 1.07, pz);
      group.add(item);
    }
  });

  // --- 2. Main Enclosed Stainless-Steel Sanitization Tunnel Chamber inside P08 ---
  // Lower recirculating sanitizer sump tank (Y = 0.18 .. 0.86)
  const sumpTank = new THREE.Mesh(
    new THREE.BoxGeometry(1.26, 0.68, chamberLenZ - 0.18),
    sharedMats.stainlessDark
  );
  sumpTank.position.set(cx, 0.52, chamberMidZ);
  sumpTank.castShadow = enableShadows;
  group.add(sumpTank);

  // Upper insulated stainless sanitization chamber (roof + side panels leaving viewing windows)
  const chamberTop = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.24, chamberLenZ),
    sharedMats.stainless
  );
  chamberTop.position.set(cx, 1.94, chamberMidZ);
  chamberTop.castShadow = enableShadows;
  group.add(chamberTop);

  // Cyan hygiene accent band along both upper sides of the tunnel
  const bandGeo = new THREE.BoxGeometry(0.06, 0.16, chamberLenZ + 0.04);
  for (const side of [-1, 1]) {
    const band = new THREE.Mesh(bandGeo, cyanAccentMat);
    band.position.set(cx + side * 0.69, 1.94, chamberMidZ);
    group.add(band);
  }

  // Front/rear/center stainless vertical structural pillars of chamber walls
  const pillarZs = [
    chamberStart.z + 0.24,
    chamberMidZ,
    chamberEnd.z - 0.24,
  ];
  for (const pz of pillarZs) {
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 1.06, 0.44),
        sharedMats.stainless
      );
      pillar.position.set(cx + side * 0.61, 1.38, pz);
      pillar.castShadow = enableShadows;
      group.add(pillar);
    }
  }

  // Translucent hygienic inspection windows along both sides of the tunnel
  const winLenZ = chamberLenZ / 2 - 0.68;
  const winGeo = new THREE.BoxGeometry(0.06, 0.82, Math.max(0.6, winLenZ));
  for (const wz of [chamberMidZ - chamberLenZ * 0.24, chamberMidZ + chamberLenZ * 0.24]) {
    for (const side of [-1, 1]) {
      const win = new THREE.Mesh(winGeo, sharedMats.safetyGlass);
      win.position.set(cx + side * 0.62, 1.38, wz);
      group.add(win);
    }
  }

  // Internal UV-C sanitizing lamp tubes + spray nozzle manifold arches visible through windows
  const uvBarGeo = new THREE.CylinderGeometry(0.032, 0.032, chamberLenZ - 0.45, 10);
  uvBarGeo.rotateX(Math.PI / 2);
  for (const ux of [-0.28, 0.28]) {
    const uvTube = new THREE.Mesh(uvBarGeo, uvGlowMat);
    uvTube.position.set(cx + ux, 1.74, chamberMidZ);
    group.add(uvTube);
  }
  const archGeo = new THREE.BoxGeometry(1.06, 0.055, 0.055);
  for (const az of [-1.25, -0.42, 0.42, 1.25]) {
    const arch = new THREE.Mesh(archGeo, sharedMats.stainlessDark);
    arch.position.set(cx, 1.64, chamberMidZ + az);
    group.add(arch);
  }

  // Overhead stainless vapor extraction plenum & vertical exhaust duct
  const exhaustPlenum = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.28, 1.1),
    sharedMats.stainless
  );
  exhaustPlenum.position.set(cx, 2.2, chamberMidZ);
  const exhaustDuct = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.95, 16),
    sharedMats.stainlessDark
  );
  exhaustDuct.position.set(cx, 2.78, chamberMidZ);
  exhaustDuct.castShadow = enableShadows;
  group.add(exhaustPlenum, exhaustDuct);

  // Side centrifugal booster pump & stainless piping + 2 blue chemical sanitizer drums
  const pumpMotor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.17, 0.48, 14),
    sharedMats.weberBlue
  );
  pumpMotor.rotation.x = Math.PI / 2;
  pumpMotor.position.set(cx + 0.88, 0.44, chamberMidZ - 0.85);
  group.add(pumpMotor);

  const drumTray = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.08, 1.15),
    sharedMats.stainlessDark
  );
  drumTray.position.set(cx + 1.18, 0.04, chamberMidZ + 0.95);
  group.add(drumTray);
  for (const dz of [-0.26, 0.26]) {
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.19, 0.66, 16),
      chemicalDrumMat
    );
    drum.position.set(cx + 1.18, 0.41, chamberMidZ + 0.95 + dz);
    drum.castShadow = enableShadows;
    group.add(drum);
  }

  // Stainless IP65 Operator HMI Control Cabinet & Status Beacon on east side of tunnel
  const hmiBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 1.48, 0.64),
    sharedMats.stainless
  );
  hmiBox.position.set(cx + 1.16, 0.74, chamberMidZ - 0.2);
  hmiBox.castShadow = enableShadows;
  const hmiScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), hmiScreenMat);
  hmiScreen.position.set(cx + 1.376, 1.18, chamberMidZ - 0.2);
  hmiScreen.rotation.y = Math.PI / 2;
  const beaconPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.42, 10),
    sharedMats.stainlessDark
  );
  beaconPole.position.set(cx + 1.16, 1.69, chamberMidZ - 0.2);
  const beaconGreen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.11, 14),
    sharedMats.greenLight
  );
  beaconGreen.position.set(cx + 1.16, 1.95, chamberMidZ - 0.2);
  const beaconAmber = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.11, 14),
    sharedMats.amberLight
  );
  beaconAmber.position.set(cx + 1.16, 2.07, chamberMidZ - 0.2);
  group.add(hmiBox, hmiScreen, beaconPole, beaconGreen, beaconAmber);

  // --- 3. Physical Sanitary Tronera Wall Aperture Connecting P08 -> Pelado (P14) ---
  const wallT = 0.24;
  const sillH = 0.86;
  const headerBottomY = 1.84;
  const wallTopBodyY = 2.53;

  // Lower wall curb & sill below the tronera opening
  const sillCurb = new THREE.Mesh(
    new THREE.BoxGeometry(troneraSpanX + 0.08, 0.28, wallT + 0.1),
    wallMats.curb
  );
  sillCurb.position.set(cx, 0.14, troneraPos.z);
  const sillWall = new THREE.Mesh(
    new THREE.BoxGeometry(troneraSpanX + 0.04, sillH - 0.28, wallT),
    wallMats.intWall
  );
  sillWall.position.set(cx, 0.28 + (sillH - 0.28) / 2, troneraPos.z);
  group.add(sillCurb, sillWall);

  // Upper wall header & top coping cap above the tronera opening
  const headerH = wallTopBodyY - headerBottomY;
  const headerWall = new THREE.Mesh(
    new THREE.BoxGeometry(troneraSpanX + 0.04, headerH, wallT),
    wallMats.intWall
  );
  headerWall.position.set(cx, headerBottomY + headerH / 2, troneraPos.z);
  headerWall.castShadow = enableShadows;
  const headerCap = new THREE.Mesh(
    new THREE.BoxGeometry(troneraSpanX + 0.08, 0.12, wallT + 0.08),
    wallMats.cap
  );
  headerCap.position.set(cx, wallTopBodyY + 0.06, troneraPos.z);
  group.add(headerWall, headerCap);

  // Brushed stainless-steel sanitary collar framing all 4 sides of the tronera hatch
  const collarDepthZ = wallT + 0.18;
  const openW = troneraSpanX - 0.14;
  const openH = headerBottomY - sillH;
  const topFrame = new THREE.Mesh(
    new THREE.BoxGeometry(openW + 0.16, 0.08, collarDepthZ),
    sharedMats.stainless
  );
  topFrame.position.set(cx, headerBottomY - 0.02, troneraPos.z);
  const botFrame = new THREE.Mesh(
    new THREE.BoxGeometry(openW + 0.16, 0.06, collarDepthZ),
    sharedMats.stainless
  );
  botFrame.position.set(cx, sillH + 0.02, troneraPos.z);
  const sideFrameGeo = new THREE.BoxGeometry(0.08, openH, collarDepthZ);
  for (const side of [-1, 1]) {
    const sf = new THREE.Mesh(sideFrameGeo, sharedMats.stainless);
    sf.position.set(cx + side * (openW / 2 + 0.04), sillH + openH / 2, troneraPos.z);
    group.add(sf);
  }
  group.add(topFrame, botFrame);

  // Hanging translucent hygienic PVC strip curtains inside the tronera opening
  const stripCount = 6;
  const stripW = (openW - 0.08) / stripCount;
  const stripGeo = new THREE.PlaneGeometry(stripW - 0.015, openH - 0.16);
  for (let s = 0; s < stripCount; s++) {
    const sx = cx - openW / 2 + 0.04 + (s + 0.5) * stripW;
    const strip = new THREE.Mesh(stripGeo, pvcCurtainMat);
    strip.position.set(sx, sillH + openH / 2 + 0.04, troneraPos.z);
    group.add(strip);
  }

  // Green sanitary interlock status bars above both sides of the tronera
  for (const side of [-1, 1]) {
    const ledBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.06, 0.04),
      sharedMats.greenLight
    );
    ledBar.position.set(cx, headerBottomY + 0.14, troneraPos.z + side * (wallT / 2 + 0.04));
    group.add(ledBar);
  }

  // Stainless end-stop bumper on Pelado (P14) receiving table
  const endStop = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.18, 0.07),
    sharedMats.stainless
  );
  endStop.position.set(cx, 1.03, outfeedEnd.z);
  group.add(endStop);

  return { group, textures: [hmiTex] };
}

function createColdRoomDoorDisplayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#0d9488';
  ctx.fillRect(0, 0, 256, 36);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px ui-sans-serif, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CÁMARA DE ENFRIADO', 128, 18);

  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 42px ui-monospace, monospace';
  ctx.fillText('+1.5 °C', 128, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Composite 3D Industrial Refrigerated Sliding Entrance Door between Recepción (P06)
 * and Sala/Cámara de Enfriado (P10), mounted along u = 19.6 right beside the Túnel de Sanitizado (P08) wall.
 * Exterior side (-Z) faces Recepción (P06); interior side (+Z) enters Sala de Enfriado (P10);
 * the insulated door leaf slides westward (-X) flush along the P08 tunnel wall.
 */
function buildColdRoomDoorGroup(
  enableShadows: boolean,
  sharedMats: {
    stainless: THREE.MeshStandardMaterial;
    stainlessDark: THREE.MeshStandardMaterial;
    weberBlue: THREE.MeshStandardMaterial;
    darkRubber: THREE.MeshStandardMaterial;
    safetyGlass: THREE.MeshPhysicalMaterial;
    safetyYellow: THREE.MeshStandardMaterial;
    greenLight: THREE.MeshStandardMaterial;
    whiteFilm: THREE.MeshStandardMaterial;
  },
  wallMats: {
    intWall: THREE.MeshStandardMaterial;
    cap: THREE.MeshStandardMaterial;
  }
): { group: THREE.Group; textures: THREE.Texture[] } {
  const group = new THREE.Group();
  const displayTex = createColdRoomDoorDisplayTexture();

  const p0 = fflPlanToWorld(FFL_COLD_ROOM_DOOR.u, FFL_COLD_ROOM_DOOR.v0);
  const p1 = fflPlanToWorld(FFL_COLD_ROOM_DOOR.u, FFL_COLD_ROOM_DOOR.v1);
  const doorZ = p0.z;
  const doorCenterX = (p0.x + p1.x) / 2;
  const openingSpanX = Math.abs(p1.x - p0.x); // ~2.09m
  const clearH = 2.22;
  const wallT = 0.24;
  const wallTopBodyY = 2.53;

  const doorLeafMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.34,
    metalness: 0.16,
  });
  const tealAccentMat = new THREE.MeshStandardMaterial({
    color: '#0d9488',
    roughness: 0.36,
    metalness: 0.25,
  });
  const displayMat = new THREE.MeshStandardMaterial({
    map: displayTex,
    emissive: '#06b6d4',
    emissiveIntensity: 0.28,
    roughness: 0.2,
  });
  const pvcCurtainMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: 0.44,
    roughness: 0.16,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  // 1. Overhead wall transom above door opening + top steel cap
  const headerH = Math.max(0.24, wallTopBodyY - clearH);
  const headerWall = new THREE.Mesh(
    new THREE.BoxGeometry(openingSpanX + 0.06, headerH, wallT),
    wallMats.intWall
  );
  headerWall.position.set(doorCenterX, clearH + headerH / 2, doorZ);
  headerWall.castShadow = enableShadows;
  const headerCap = new THREE.Mesh(
    new THREE.BoxGeometry(openingSpanX + 0.1, 0.12, wallT + 0.08),
    wallMats.cap
  );
  headerCap.position.set(doorCenterX, wallTopBodyY + 0.06, doorZ);
  group.add(headerWall, headerCap);

  // 2. Brushed stainless-steel insulated door jambs, header casing & floor thermal threshold
  const jambDepthZ = wallT + 0.14;
  const jambGeo = new THREE.BoxGeometry(0.11, clearH, jambDepthZ);
  for (const side of [-1, 1]) {
    const jamb = new THREE.Mesh(jambGeo, sharedMats.stainless);
    jamb.position.set(doorCenterX + side * (openingSpanX / 2 - 0.02), clearH / 2, doorZ);
    group.add(jamb);
  }
  const topCasing = new THREE.Mesh(
    new THREE.BoxGeometry(openingSpanX + 0.12, 0.11, jambDepthZ),
    sharedMats.stainless
  );
  topCasing.position.set(doorCenterX, clearH, doorZ);
  const threshold = new THREE.Mesh(
    new THREE.BoxGeometry(openingSpanX, 0.03, jambDepthZ + 0.16),
    sharedMats.stainlessDark
  );
  threshold.position.set(doorCenterX, 0.015, doorZ);
  group.add(topCasing, threshold);

  // 3. Heavy-Duty Overhead Stainless Sliding Track Rail (mounted on Recepción P06 side: -Z)
  // Extends westward (-X) flush along the solid Túnel de Sanitizado (P08) exterior wall
  const railZ = doorZ - (wallT / 2 + 0.12);
  const railLenX = openingSpanX * 1.95;
  const railCenterX = doorCenterX - openingSpanX * 0.38;
  const trackRail = new THREE.Mesh(
    new THREE.BoxGeometry(railLenX, 0.12, 0.11),
    sharedMats.stainlessDark
  );
  trackRail.position.set(railCenterX, clearH + 0.14, railZ);
  const trackCover = new THREE.Mesh(
    new THREE.BoxGeometry(railLenX + 0.06, 0.18, 0.16),
    sharedMats.stainless
  );
  trackCover.position.set(railCenterX, clearH + 0.19, railZ - 0.02);
  group.add(trackRail, trackCover);

  // 4. Insulated Refrigerated Sliding Door Leaf (partially open ~42% slid westward along P08 wall)
  const leafWidthX = openingSpanX + 0.14;
  const leafHeight = clearH + 0.04;
  const leafThickZ = 0.14;
  const leafX = doorCenterX - openingSpanX * 0.42;
  const leafZ = railZ;

  const doorLeafGroup = new THREE.Group();
  doorLeafGroup.position.set(leafX, 0, leafZ);

  // Main thermal insulated panel
  const leafBody = new THREE.Mesh(
    new THREE.BoxGeometry(leafWidthX, leafHeight, leafThickZ),
    doorLeafMat
  );
  leafBody.position.set(0, leafHeight / 2 + 0.02, 0);
  leafBody.castShadow = enableShadows;
  leafBody.receiveShadow = enableShadows;
  doorLeafGroup.add(leafBody);

  // Black EPDM thermal perimeter seal frame on inner face (+Z facing Sala de Enfriado)
  const gasket = new THREE.Mesh(
    new THREE.BoxGeometry(leafWidthX + 0.04, leafHeight + 0.04, 0.04),
    sharedMats.darkRubber
  );
  gasket.position.set(0, leafHeight / 2 + 0.02, leafThickZ / 2 + 0.01);
  doorLeafGroup.add(gasket);

  // Hygiene teal horizontal stripe across cold-room door
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(leafWidthX + 0.02, 0.2, leafThickZ + 0.02),
    tealAccentMat
  );
  stripe.position.set(0, 1.05, 0);
  doorLeafGroup.add(stripe);

  // Double-glazed thermal vision window inset in upper door leaf
  const winBezel = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.52, leafThickZ + 0.03),
    sharedMats.darkRubber
  );
  winBezel.position.set(0.26, 1.62, 0);
  const winPane = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.42, leafThickZ + 0.05),
    sharedMats.safetyGlass
  );
  winPane.position.set(0.26, 1.62, 0);
  doorLeafGroup.add(winBezel, winPane);

  // Heavy stainless exterior lever handle (-Z Recepción) & glow-green interior emergency push-bar (+Z Enfriado)
  const extHandle = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.48, 0.09),
    sharedMats.stainless
  );
  extHandle.position.set(leafWidthX / 2 - 0.24, 1.12, -leafThickZ / 2 - 0.05);
  const intEmergency = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.14, 0.07),
    sharedMats.greenLight
  );
  intEmergency.position.set(leafWidthX / 2 - 0.35, 1.08, leafThickZ / 2 + 0.04);
  doorLeafGroup.add(extHandle, intEmergency);

  // Twin overhead stainless roller hanger carriages connecting door leaf to track rail
  for (const hx of [-leafWidthX * 0.34, leafWidthX * 0.34]) {
    const hanger = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.24, 0.09),
      sharedMats.stainlessDark
    );
    hanger.position.set(hx, clearH + 0.08, 0);
    doorLeafGroup.add(hanger);
  }
  group.add(doorLeafGroup);

  // 5. Cold-Retention Translucent PVC Strip Curtains Hanging Inside the Clear Opening
  const stripCount = 7;
  const stripW = (openingSpanX - 0.14) / stripCount;
  const stripGeo = new THREE.PlaneGeometry(stripW - 0.02, clearH - 0.12);
  for (let i = 0; i < stripCount; i++) {
    const sx = doorCenterX - (openingSpanX - 0.14) / 2 + (i + 0.5) * stripW;
    const strip = new THREE.Mesh(stripGeo, pvcCurtainMat);
    strip.position.set(sx, clearH / 2 + 0.03, doorZ + 0.04);
    group.add(strip);
  }

  // 6. Digital Cold-Room Temperature Display & Status Light Above Entrance (facing Recepción P06: -Z)
  const displayHousing = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.32, 0.12),
    sharedMats.stainlessDark
  );
  displayHousing.position.set(doorCenterX + 0.12, clearH + 0.36, doorZ - wallT / 2 - 0.06);
  const displayFace = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.26), displayMat);
  displayFace.rotation.y = Math.PI;
  displayFace.position.set(doorCenterX + 0.12, clearH + 0.36, doorZ - wallT / 2 - 0.126);
  const doorBeacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.12, 12),
    sharedMats.greenLight
  );
  doorBeacon.position.set(doorCenterX + 0.12, clearH + 0.58, doorZ - wallT / 2 - 0.06);
  group.add(displayHousing, displayFace, doorBeacon);

  // 7. Yellow safety guard bollards inside Sala de Enfriado (+Z) & east jamb of Recepción (-Z)
  const bollardGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.88, 10);
  for (const side of [-1, 1]) {
    const bollardIn = new THREE.Mesh(bollardGeo, sharedMats.safetyYellow);
    bollardIn.position.set(
      doorCenterX + side * (openingSpanX / 2 + 0.14),
      0.44,
      doorZ + 0.34
    );
    group.add(bollardIn);
  }
  const bollardOutEast = new THREE.Mesh(bollardGeo, sharedMats.safetyYellow);
  bollardOutEast.position.set(doorCenterX + openingSpanX / 2 + 0.16, 0.44, doorZ - 0.36);
  group.add(bollardOutEast);

  return { group, textures: [displayTex] };
}

export interface FflAnnex3DHandle {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  updateVisuals: (
    customNames: Record<string, string>,
    selectedCode: string | null,
    showFfl: boolean,
    showCdr: boolean,
    zoneOverrides?: Record<string, FflFacilityZone>
  ) => void;
  dispose: () => void;
}

/**
 * Builds the 3D cutaway architectural structure for FFL + Control de Armado (CDR)
 * along the west front of Calle 5, with UV-mapped per-sector floor slabs, tagged walls,
 * 3 Weber S4000 slicer lines (P15->P16), rotary stretch-wrapper (P05 Control de Armado),
 * perpendicular rack hall (P01-P03), sanitization tunnel + tronera (P08->P14),
 * refrigerated sliding cold-room entrance door (P10), and floating sector name plaques.
 */
export function buildFflAnnexGroup(
  panelTexture: THREE.CanvasTexture,
  fflFloorTexture: THREE.CanvasTexture,
  floorBounds: { xMin: number; xMax: number; zMin: number; zMax: number },
  enableShadows: boolean,
  initialCustomNames: Record<string, string>,
  initialZoneOverrides?: Record<string, FflFacilityZone>
): FflAnnex3DHandle {
  const group = new THREE.Group();
  const hitMeshes: THREE.Object3D[] = [];
  const spriteMap = new Map<string, { sprite: THREE.Sprite; sector: FflSectorSpec }>();
  const activeTextures = new Map<string, THREE.CanvasTexture>();
  const staticTextures: THREE.Texture[] = [];
  const renderedKeys = new Map<string, string>();

  // Per-sector container groups & sector-tagged shared groups for exact CDR vs FFL filtering
  const sectorGroups = new Map<string, THREE.Group>();
  for (const sector of FFL_SECTORS) {
    const sg = new THREE.Group();
    group.add(sg);
    sectorGroups.set(sector.code, sg);
  }
  const taggedGroups: Array<{ obj: THREE.Object3D; sectors: string[] }> = [];

  // PBR architectural materials (varied roughness/metalness contrast)
  const floorTileMat = new THREE.MeshStandardMaterial({
    map: fflFloorTexture,
    roughness: 0.78,
    metalness: 0.06,
  });
  const extWallMat = new THREE.MeshStandardMaterial({
    map: panelTexture,
    color: '#e2e8f0',
    roughness: 0.52,
    metalness: 0.14,
  });
  const intWallMat = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.56,
    metalness: 0.1,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    roughness: 0.72,
    metalness: 0.22,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.36,
    metalness: 0.68,
  });
  const portalAccentMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    roughness: 0.4,
    metalness: 0.35,
  });
  const safetyYellowMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.45,
    metalness: 0.15,
  });

  // Shared industrial machinery PBR palette
  const machineryMats = {
    stainless: new THREE.MeshStandardMaterial({
      color: '#dce4ee',
      roughness: 0.22,
      metalness: 0.88,
    }),
    stainlessDark: new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.32,
      metalness: 0.78,
    }),
    weberBlue: new THREE.MeshStandardMaterial({
      color: '#0284c7',
      roughness: 0.34,
      metalness: 0.3,
    }),
    beltBlue: new THREE.MeshStandardMaterial({
      color: '#0ea5e9',
      roughness: 0.52,
      metalness: 0.05,
    }),
    darkRubber: new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.9,
      metalness: 0.04,
    }),
    safetyGlass: new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.34,
      roughness: 0.1,
      metalness: 0.12,
    }),
    safetyYellow: safetyYellowMat,
    greenLight: new THREE.MeshStandardMaterial({
      color: '#22c55e',
      emissive: '#16a34a',
      emissiveIntensity: 0.9,
      roughness: 0.25,
    }),
    amberLight: new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 0.3,
      roughness: 0.3,
    }),
    redLight: new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#991b1b',
      emissiveIntensity: 0.4,
      roughness: 0.3,
    }),
    hamLog: new THREE.MeshStandardMaterial({
      color: '#d97777',
      roughness: 0.68,
      metalness: 0.02,
    }),
    cheeseLog: new THREE.MeshStandardMaterial({
      color: '#f3d27a',
      roughness: 0.62,
      metalness: 0.02,
    }),
    salamiLog: new THREE.MeshStandardMaterial({
      color: '#9f3b40',
      roughness: 0.7,
      metalness: 0.02,
    }),
    cardboardBox: new THREE.MeshStandardMaterial({
      color: '#d6b48c',
      roughness: 0.84,
      metalness: 0.02,
    }),
    woodPallet: new THREE.MeshStandardMaterial({
      color: '#b4834c',
      roughness: 0.88,
      metalness: 0.02,
    }),
    whiteFilm: new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.24,
      metalness: 0.06,
    }),
  };

  const hitMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
  });
  const selectionPlaneMat = new THREE.MeshBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // 1. Cutaway Architectural Walls (each wall tagged by its bordering sectors)
  for (const seg of FFL_WALL_SEGMENTS) {
    const p0 = fflPlanToWorld(seg.u0, seg.v0);
    const p1 = fflPlanToWorld(seg.u1, seg.v1);
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const length = Math.hypot(dx, dz);
    if (length < 0.05) continue;

    const wallGroup = new THREE.Group();
    const wallH = seg.height ?? (seg.exterior ? 3.2 : 2.65);
    const wallT = seg.thickness ?? (seg.exterior ? 0.38 : 0.24);
    const midX = (p0.x + p1.x) / 2;
    const midZ = (p0.z + p1.z) / 2;
    const rotY = Math.atan2(dx, dz);

    // Base impact curb grounded at Y = 0
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(wallT + 0.1, 0.28, length + wallT * 0.5),
      curbMat
    );
    curb.position.set(midX, 0.14, midZ);
    curb.rotation.y = rotY;
    wallGroup.add(curb);

    // Main insulated wall body
    const bodyH = Math.max(0.3, wallH - 0.4);
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(wallT, bodyH, length + wallT * 0.4),
      seg.exterior ? extWallMat : intWallMat
    );
    wall.position.set(midX, 0.28 + bodyH / 2, midZ);
    wall.rotation.y = rotY;
    wall.castShadow = enableShadows;
    wall.receiveShadow = enableShadows;
    wallGroup.add(wall);

    // Dark steel top coping cap
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(wallT + 0.08, 0.12, length + wallT * 0.52),
      capMat
    );
    cap.position.set(midX, 0.28 + bodyH + 0.06, midZ);
    cap.rotation.y = rotY;
    wallGroup.add(cap);

    group.add(wallGroup);
    taggedGroups.push({ obj: wallGroup, sectors: seg.sectors });
  }

  // 2. Three Portal Lintels & Yellow Bollards along P16 facing Calle 5
  const p16PortalsGroup = new THREE.Group();
  const portalCentersU = [2.5, 6.9, 11.3];
  const portalSpanWorld = 2.2 * FFL_SCALE;
  for (const pu of portalCentersU) {
    const p = fflPlanToWorld(pu, FFL_PLAN_H);
    const lintel = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.45, portalSpanWorld + 0.4),
      portalAccentMat
    );
    lintel.position.set(p.x, 3.05, p.z);
    p16PortalsGroup.add(lintel);

    for (const side of [-1, 1]) {
      const bollard = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 1.0, 10),
        safetyYellowMat
      );
      bollard.position.set(p.x + 0.38, 0.5, p.z + side * (portalSpanWorld / 2 + 0.16));
      p16PortalsGroup.add(bollard);
    }
  }
  group.add(p16PortalsGroup);
  taggedGroups.push({ obj: p16PortalsGroup, sectors: ['P16'] });

  // 3. Three Industrial Cold-Cut Slicer Lines (Weber S4000) in P15 extending into P16
  const weberAllGroup = new THREE.Group();
  FFL_PROCESS_LINES_U.forEach((lineU, idx) => {
    const weberLine = buildWeberS4000LineGroup(
      lineU,
      idx + 1,
      enableShadows,
      machineryMats
    );
    weberAllGroup.add(weberLine.group);
    staticTextures.push(...weberLine.textures);
  });
  group.add(weberAllGroup);
  taggedGroups.push({ obj: weberAllGroup, sectors: ['P15', 'P16'] });

  // 4. Automatic Rotary Turntable Pallet Stretch-Wrapper ("Encintadora") inside P05 (Control de Armado)
  const wrapper = buildRotaryStretchWrapperGroup(enableShadows, machineryMats);
  sectorGroups.get('P05')!.add(wrapper.group);
  staticTextures.push(...wrapper.textures);

  // 5. Unified Sala Racks (P01-P03) with 2 rack rows perpendicular to CDR
  const rackHallGroup = buildPerpendicularRackHallGroup(
    enableShadows,
    machineryMats,
    portalAccentMat
  );
  sectorGroups.get('P01-P03')!.add(rackHallGroup);

  // 6. Industrial Sanitization Tunnel in P08 connected via wall Tronera to Pelado (P14)
  const sanitizationTunnel = buildSanitizationTunnelGroup(
    enableShadows,
    machineryMats,
    { intWall: intWallMat, curb: curbMat, cap: capMat }
  );
  group.add(sanitizationTunnel.group);
  taggedGroups.push({ obj: sanitizationTunnel.group, sectors: ['P08', 'P14'] });
  staticTextures.push(...sanitizationTunnel.textures);

  // 7. Refrigerated Sliding Entrance Door between Recepción (P06) and Cámara de Enfriado (P10) beside tunnel wall
  const coldRoomDoor = buildColdRoomDoorGroup(
    enableShadows,
    machineryMats,
    { intWall: intWallMat, cap: capMat }
  );
  group.add(coldRoomDoor.group);
  taggedGroups.push({ obj: coldRoomDoor.group, sectors: ['P10', 'P06'] });
  staticTextures.push(...coldRoomDoor.textures);

  // 8. Per-Sector UV-Mapped Floor Tiles, Interactive Hit Meshes, Highlights & Enlarged Name Plaques
  const sectorHighlightMeshes = new Map<string, THREE.Mesh[]>();
  const floorSpanX = floorBounds.xMax - floorBounds.xMin;
  const floorSpanZ = floorBounds.zMax - floorBounds.zMin;

  for (const sector of FFL_SECTORS) {
    const sg = sectorGroups.get(sector.code)!;
    const hlList: THREE.Mesh[] = [];

    for (const rect of sector.rects) {
      const b = fflRectToWorldBounds(rect);

      // Exact UV-mapped floor slab tile so each sector's floor toggles cleanly between CDR & FFL
      const tileGeo = new THREE.PlaneGeometry(b.wX, b.wZ);
      tileGeo.rotateX(-Math.PI / 2);
      const u0 = (b.xMin - floorBounds.xMin) / floorSpanX;
      const u1 = (b.xMax - floorBounds.xMin) / floorSpanX;
      const vTop = 1 - (b.zMin - floorBounds.zMin) / floorSpanZ;
      const vBot = 1 - (b.zMax - floorBounds.zMin) / floorSpanZ;
      const uvAttr = tileGeo.attributes.uv as THREE.BufferAttribute;
      uvAttr.setXY(0, u0, vTop);
      uvAttr.setXY(1, u1, vTop);
      uvAttr.setXY(2, u0, vBot);
      uvAttr.setXY(3, u1, vBot);
      uvAttr.needsUpdate = true;

      const tileMesh = new THREE.Mesh(tileGeo, floorTileMat);
      tileMesh.position.set(b.cx, 0.002, b.cz);
      tileMesh.receiveShadow = enableShadows;
      sg.add(tileMesh);

      // Invisible clickable floor/volume proxy
      const hitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.8, b.wX - 0.2), 0.6, Math.max(0.8, b.wZ - 0.2)),
        hitMat
      );
      hitMesh.position.set(b.cx, 0.3, b.cz);
      hitMesh.userData = { fflSectorCode: sector.code };
      sg.add(hitMesh);
      hitMeshes.push(hitMesh);

      // Selection highlight floor overlay (visible only when this sector is selected)
      const hlGeo = new THREE.PlaneGeometry(Math.max(0.5, b.wX - 0.15), Math.max(0.5, b.wZ - 0.15));
      hlGeo.rotateX(-Math.PI / 2);
      const hlMesh = new THREE.Mesh(hlGeo, selectionPlaneMat);
      hlMesh.position.set(b.cx, 0.045, b.cz);
      hlMesh.visible = false;
      sg.add(hlMesh);
      hlList.push(hlMesh);
    }
    sectorHighlightMeshes.set(sector.code, hlList);

    // Floating camera-facing 3D Sector Name Plaque Sprite
    const hPos = fflPlanToWorld(sector.hexCenter.u, sector.hexCenter.v);
    const initialName = initialCustomNames[sector.code];
    const initialZone = resolveFflSectorZone(sector.code, initialCustomNames, initialZoneOverrides);
    const tex = createSectorNameSpriteTexture(sector, initialName, false, initialZone);
    activeTextures.set(sector.code, tex);
    renderedKeys.set(sector.code, `${initialName || ''}|0|${initialZone}`);

    const spriteMat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    const isSmall =
      sector.code === 'P21' || sector.code === 'P09' || sector.code === 'P07';
    const isLarge =
      sector.code === 'P05' ||
      sector.code === 'P15' ||
      sector.code === 'P16' ||
      sector.code === 'P01-P03';
    const widthScale = isSmall ? 4.9 : isLarge ? 8.4 : 6.5;
    const heightScale = widthScale * (216 / 560);
    sprite.scale.set(widthScale, heightScale, 1);
    const spriteY =
      sector.code === 'P01-P03' ? 5.65 : isSmall ? 3.85 : isLarge ? 5.05 : 4.55;
    sprite.position.set(hPos.x, spriteY, hPos.z);
    sprite.userData = { fflSectorCode: sector.code };
    sg.add(sprite);
    hitMeshes.push(sprite);
    spriteMap.set(sector.code, { sprite, sector });
  }

  const updateVisuals = (
    customNames: Record<string, string>,
    selectedCode: string | null,
    showFfl: boolean,
    showCdr: boolean,
    zoneOverrides?: Record<string, FflFacilityZone>
  ) => {
    const visibleBySector = new Map<string, boolean>();

    for (const [code, entry] of spriteMap.entries()) {
      const customName = customNames[code] || '';
      const zone = resolveFflSectorZone(code, customNames, zoneOverrides);
      const sectorVisible = zone === 'cdr' ? showCdr : showFfl;
      visibleBySector.set(code, sectorVisible);

      const sg = sectorGroups.get(code);
      if (sg) sg.visible = sectorVisible;

      const isSelected = sectorVisible && selectedCode === code;
      const key = `${customName}|${isSelected ? '1' : '0'}|${zone}`;

      const hlList = sectorHighlightMeshes.get(code);
      if (hlList) {
        hlList.forEach((m) => {
          m.visible = isSelected;
        });
      }

      if (renderedKeys.get(code) !== key) {
        const prevTex = activeTextures.get(code);
        const nextTex = createSectorNameSpriteTexture(
          entry.sector,
          customName || undefined,
          isSelected,
          zone
        );
        const mat = entry.sprite.material as THREE.SpriteMaterial;
        mat.map = nextTex;
        mat.needsUpdate = true;
        if (prevTex) prevTex.dispose();
        activeTextures.set(code, nextTex);
        renderedKeys.set(code, key);
      }
    }

    for (const item of taggedGroups) {
      item.obj.visible = item.sectors.some((code) => visibleBySector.get(code) === true);
    }
  };

  const dispose = () => {
    activeTextures.forEach((tex) => tex.dispose());
    activeTextures.clear();
    staticTextures.forEach((tex) => tex.dispose());
    staticTextures.length = 0;
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      } else if (obj instanceof THREE.Sprite) {
        obj.material.dispose();
      }
    });
  };

  return { group, hitMeshes, updateVisuals, dispose };
}

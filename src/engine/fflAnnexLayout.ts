export interface FflRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export type FflFacilityZone = 'ffl' | 'cdr';

export interface FflSectorSpec {
  code: string;
  defaultLabel: string;
  defaultZone: FflFacilityZone;
  dimensionsLabel: string;
  fillColor: string;
  borderColor: string;
  badgeColor: string;
  /** Primary & optional secondary rectangles in blueprint meters (u: 0..36.5, v: -1.45..24.0) */
  rects: FflRect[];
  /** Marker center in blueprint meters */
  hexCenter: { u: number; v: number };
  notes: string;
}

export interface FflWallSegment {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  exterior?: boolean;
  height?: number;
  thickness?: number;
  /** Sector codes bordering this wall (wall stays visible while any bordering sector is visible) */
  sectors: string[];
}

// Blueprint physical dimensions (meters) read directly from Plano_FFL
export const FFL_PLAN_W = 36.5;
export const FFL_PLAN_H = 24.0;
export const FFL_BUMP_OUT_V = -1.45;

// Attachment along the entire west front of Calle 5 (Z = -29.4 .. +29.4, X = -16.8 extending west)
export const FFL_EAST_ATTACH_X = -16.8;
export const FFL_Z_NORTH = -29.4;
export const FFL_Z_SOUTH = 29.4;
export const FFL_WORLD_SPAN_Z = FFL_Z_SOUTH - FFL_Z_NORTH; // 58.8m (full length of Calle 5)

// Uniform scale so bottom edge spans full Calle 5 without distorting architectural proportions
export const FFL_SCALE = FFL_WORLD_SPAN_Z / FFL_PLAN_W; // ~1.611
export const FFL_WORLD_DEPTH_X = FFL_PLAN_H * FFL_SCALE; // ~38.66m
export const FFL_WEST_MAIN_X = FFL_EAST_ATTACH_X - FFL_WORLD_DEPTH_X; // ~-55.46m
export const FFL_WEST_BUMP_X =
  FFL_EAST_ATTACH_X - (FFL_PLAN_H - FFL_BUMP_OUT_V) * FFL_SCALE; // ~-57.80m

/**
 * Rigid 90° counter-clockwise mapping (zero mirroring):
 * - Bottom of image (v = 24.0) -> X = -16.8 (entire front of Calle 5)
 * - Top of image (v = 0.0) -> X = -55.46 (far west facade)
 * - Left of image (u = 0.0, P14/P15/P16) -> Z = +29.4 (South / Calle 5 Pos. 1)
 * - Right of image (u = 36.5, P01-P03/P05) -> Z = -29.4 (North / Calle 5 Pos. 47)
 */
export function fflPlanToWorld(u: number, v: number): { x: number; z: number } {
  return {
    x: FFL_EAST_ATTACH_X - (FFL_PLAN_H - v) * FFL_SCALE,
    z: FFL_Z_SOUTH - u * FFL_SCALE,
  };
}

export function fflRectToWorldBounds(rect: FflRect): {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  cx: number;
  cz: number;
  wX: number;
  wZ: number;
} {
  const xMin = FFL_EAST_ATTACH_X - (FFL_PLAN_H - rect.v0) * FFL_SCALE;
  const xMax = FFL_EAST_ATTACH_X - (FFL_PLAN_H - rect.v1) * FFL_SCALE;
  const zMin = FFL_Z_SOUTH - rect.u1 * FFL_SCALE;
  const zMax = FFL_Z_SOUTH - rect.u0 * FFL_SCALE;
  return {
    xMin,
    xMax,
    zMin,
    zMax,
    cx: (xMin + xMax) / 2,
    cz: (zMin + zMax) / 2,
    wX: xMax - xMin,
    wZ: zMax - zMin,
  };
}

export const FFL_UNIFIED_RACK_ROOM: FflRect = {
  u0: 28.2,
  v0: 0.0,
  u1: 36.5,
  v1: 12.2,
};

export const FFL_SECTORS: FflSectorSpec[] = [
  {
    code: 'P01-P03',
    defaultLabel: 'Sala Racks (P01–P03)',
    defaultZone: 'ffl',
    dimensionsLabel: '8,30 × 12,20 m',
    fillColor: 'rgba(14, 165, 233, 0.14)',
    borderColor: '#0284c7',
    badgeColor: '#0369a1',
    rects: [FFL_UNIFIED_RACK_ROOM],
    hexCenter: { u: 32.35, v: 6.1 },
    notes: 'Sala unificada (ex P01, P02 y P03) con 2 filas de racks selectivos dispuestos perpendicularmente al sector CDR.',
  },
  {
    code: 'P04',
    defaultLabel: 'Sector P04',
    defaultZone: 'ffl',
    dimensionsLabel: '3,50 × 10,00 m',
    fillColor: 'rgba(139, 92, 246, 0.15)',
    borderColor: '#7c3aed',
    badgeColor: '#6d28d9',
    rects: [{ u0: 24.4, v0: 0.0, u1: 28.2, v1: 10.2 }],
    hexCenter: { u: 26.3, v: 3.1 },
    notes: 'Recinto paralelo a la Sala Racks (P01–P03) con antecámara inferior hacia Control de Armado.',
  },
  {
    code: 'P05',
    defaultLabel: 'Control de Armado',
    defaultZone: 'cdr',
    dimensionsLabel: '15,50 × 11,41 m',
    fillColor: 'rgba(16, 185, 129, 0.15)',
    borderColor: '#059669',
    badgeColor: '#047857',
    rects: [{ u0: 20.6, v0: 12.2, u1: 36.5, v1: 24.0 }],
    hexCenter: { u: 30.8, v: 19.2 },
    notes: 'Sector de Control de Armado perteneciente al CDR sobre el frente norte de Calle 5, con encintadora automática de pallets.',
  },
  {
    code: 'P06',
    defaultLabel: 'Recepción',
    defaultZone: 'ffl',
    dimensionsLabel: '4,82 × 11,78 m',
    fillColor: 'rgba(59, 130, 246, 0.14)',
    borderColor: '#2563eb',
    badgeColor: '#1d4ed8',
    rects: [
      { u0: 19.6, v0: 0.0, u1: 24.4, v1: 12.2 },
      { u0: 24.4, v0: 10.2, u1: 28.2, v1: 12.2 },
      { u0: 18.8, v0: 5.4, u1: 20.6, v1: 17.9 },
    ],
    hexCenter: { u: 21.8, v: 2.8 },
    notes: 'Sector de Recepción distribuidor central con acceso directo a la Cámara de Enfriado (P10) junto a la pared del Túnel de Sanitizado.',
  },
  {
    code: 'P07',
    defaultLabel: 'Sector P07',
    defaultZone: 'ffl',
    dimensionsLabel: '2,60 × 1,25 m',
    fillColor: 'rgba(245, 158, 11, 0.2)',
    borderColor: '#d97706',
    badgeColor: '#b45309',
    rects: [{ u0: 18.5, v0: FFL_BUMP_OUT_V, u1: 21.1, v1: 0.0 }],
    hexCenter: { u: 19.8, v: -0.72 },
    notes: 'Módulo saliente superior sobre P08/P06 (fachada oeste).',
  },
  {
    code: 'P08',
    defaultLabel: 'Túnel de Sanitizado',
    defaultZone: 'ffl',
    dimensionsLabel: '4,49 × 2,93 m',
    fillColor: 'rgba(6, 182, 212, 0.16)',
    borderColor: '#0891b2',
    badgeColor: '#0e7490',
    rects: [{ u0: 14.8, v0: 0.0, u1: 19.6, v1: 3.2 }],
    hexCenter: { u: 17.4, v: 1.95 },
    notes: 'Túnel de sanitización industrial en acero inoxidable conectado mediante tronera sanitaria con el sector de Pelado (P14).',
  },
  {
    code: 'P09',
    defaultLabel: 'Sector P09',
    defaultZone: 'ffl',
    dimensionsLabel: '2,30 × 1,25 m',
    fillColor: 'rgba(245, 158, 11, 0.2)',
    borderColor: '#d97706',
    badgeColor: '#b45309',
    rects: [{ u0: 10.3, v0: FFL_BUMP_OUT_V, u1: 12.6, v1: 0.0 }],
    hexCenter: { u: 11.45, v: -0.72 },
    notes: 'Módulo saliente superior central sobre Pelado (fachada oeste).',
  },
  {
    code: 'P10',
    defaultLabel: 'Cámara de Enfriado',
    defaultZone: 'ffl',
    dimensionsLabel: '4,42 × 11,23 m',
    fillColor: 'rgba(20, 184, 166, 0.16)',
    borderColor: '#0d9488',
    badgeColor: '#0f766e',
    rects: [
      { u0: 14.0, v0: 3.2, u1: 18.8, v1: 14.9 },
      { u0: 18.8, v0: 3.2, u1: 19.6, v1: 5.4 },
    ],
    hexCenter: { u: 16.4, v: 10.4 },
    notes: 'Cámara / Sala de Enfriado con puerta frigorífica corrediza entre Recepción (P06) y la sala, junto a la pared del Túnel de Sanitizado (P08).',
  },
  {
    code: 'P11',
    defaultLabel: 'Sector P11',
    defaultZone: 'ffl',
    dimensionsLabel: '4,42 × 2,70 m',
    fillColor: 'rgba(132, 204, 22, 0.17)',
    borderColor: '#65a30d',
    badgeColor: '#4d7c0f',
    rects: [{ u0: 14.0, v0: 14.9, u1: 18.8, v1: 17.9 }],
    hexCenter: { u: 17.4, v: 16.4 },
    notes: 'Recinto intermedio debajo de Cámara de Enfriado y arriba de P12.',
  },
  {
    code: 'P12',
    defaultLabel: 'Sector P12',
    defaultZone: 'ffl',
    dimensionsLabel: '6,22 × 2,62 m',
    fillColor: 'rgba(234, 179, 8, 0.17)',
    borderColor: '#ca8a04',
    badgeColor: '#a16207',
    rects: [{ u0: 14.0, v0: 17.9, u1: 20.6, v1: 20.85 }],
    hexCenter: { u: 17.6, v: 19.35 },
    notes: 'Recinto de 6,22 m de ancho entre P11 y P13.',
  },
  {
    code: 'P13',
    defaultLabel: 'Sector P13',
    defaultZone: 'ffl',
    dimensionsLabel: '6,22 × 2,82 m',
    fillColor: 'rgba(239, 68, 68, 0.15)',
    borderColor: '#dc2626',
    badgeColor: '#b91c1c',
    rects: [{ u0: 14.0, v0: 20.85, u1: 20.6, v1: 24.0 }],
    hexCenter: { u: 17.6, v: 22.4 },
    notes: 'Recinto lindero al frente central de Calle 5 entre P16 y Control de Armado.',
  },
  {
    code: 'P14',
    defaultLabel: 'Pelado',
    defaultZone: 'ffl',
    dimensionsLabel: '14,78 × 2,93 m',
    fillColor: 'rgba(168, 85, 247, 0.15)',
    borderColor: '#9333ea',
    badgeColor: '#7e22ce',
    rects: [{ u0: 0.0, v0: 0.0, u1: 14.8, v1: 3.2 }],
    hexCenter: { u: 5.7, v: 1.55 },
    notes: 'Sector de Pelado: recibe mercadería sanitizada desde la tronera de P08 y alimenta las 3 líneas Weber S4000 de P15.',
  },
  {
    code: 'P15',
    defaultLabel: 'Feteadoras Weber S4000',
    defaultZone: 'ffl',
    dimensionsLabel: '13,49 × 13,17 m',
    fillColor: 'rgba(14, 165, 233, 0.13)',
    borderColor: '#0284c7',
    badgeColor: '#0369a1',
    rects: [{ u0: 0.0, v0: 3.2, u1: 14.0, v1: 16.65 }],
    hexCenter: { u: 5.5, v: 10.6 },
    notes: 'Nave principal con 3 líneas paralelas de feteadoras de fiambres tipo Weber S4000.',
  },
  {
    code: 'P16',
    defaultLabel: 'Sector P16',
    defaultZone: 'ffl',
    dimensionsLabel: '13,49 × 7,09 m',
    fillColor: 'rgba(2, 132, 199, 0.17)',
    borderColor: '#0369a1',
    badgeColor: '#075985',
    rects: [{ u0: 0.0, v0: 16.65, u1: 14.0, v1: 24.0 }],
    hexCenter: { u: 5.2, v: 20.2 },
    notes: 'Nave sobre el frente sur de Calle 5 con 3 portones y continuidad de líneas.',
  },
  {
    code: 'P21',
    defaultLabel: 'Sector P21',
    defaultZone: 'ffl',
    dimensionsLabel: '2,30 × 1,25 m',
    fillColor: 'rgba(245, 158, 11, 0.2)',
    borderColor: '#d97706',
    badgeColor: '#b45309',
    rects: [{ u0: 5.5, v0: FFL_BUMP_OUT_V, u1: 7.8, v1: 0.0 }],
    hexCenter: { u: 6.65, v: -0.72 },
    notes: 'Módulo saliente superior izquierdo sobre Pelado (fachada oeste).',
  },
];

export const FFL_SECTOR_BY_CODE = new Map<string, FflSectorSpec>(
  FFL_SECTORS.map((s) => [s.code, s])
);

const CONTROL_ARMADO_RE = /control\s*(de\s*)?armado/i;

/**
 * Determines whether a blueprint sector belongs to CDR or FFL.
 * - Explicit user override always wins.
 * - Any sector named "Control de Armado" automatically belongs to CDR.
 * - Defaults to sector.defaultZone (P05 = 'cdr', all other sectors = 'ffl').
 */
export function resolveFflSectorZone(
  code: string,
  customNames?: Record<string, string>,
  zoneOverrides?: Record<string, FflFacilityZone>
): FflFacilityZone {
  if (zoneOverrides && zoneOverrides[code]) {
    return zoneOverrides[code];
  }
  const ownName = customNames?.[code]?.trim() || '';
  if (ownName && CONTROL_ARMADO_RE.test(ownName)) {
    return 'cdr';
  }
  // If user explicitly named a different sector "Control de Armado" AND gave P05 another name, keep P05 in FFL
  if (code === 'P05' && ownName && !CONTROL_ARMADO_RE.test(ownName) && customNames) {
    const otherControlArmado = Object.entries(customNames).some(
      ([c, name]) => c !== 'P05' && CONTROL_ARMADO_RE.test(name.trim())
    );
    if (otherControlArmado) return 'ffl';
  }
  return FFL_SECTOR_BY_CODE.get(code)?.defaultZone ?? 'ffl';
}

/**
 * Architectural wall segments in blueprint meters (with authentic doorway openings & sector tags).
 */
export const FFL_WALL_SEGMENTS: FflWallSegment[] = [
  // --- Outer Perimeter ---
  // Left wall (u = 0, South end of FFL)
  { u0: 0.0, v0: 0.0, u1: 0.0, v1: 3.2, exterior: true, sectors: ['P14'] },
  { u0: 0.0, v0: 3.2, u1: 0.0, v1: 16.65, exterior: true, sectors: ['P15'] },
  { u0: 0.0, v0: 16.65, u1: 0.0, v1: 24.0, exterior: true, sectors: ['P16'] },
  // Right wall (u = 36.5, North end split between Sala Racks P01-P03 and Control de Armado P05)
  { u0: 36.5, v0: 0.0, u1: 36.5, v1: 12.2, exterior: true, sectors: ['P01-P03'] },
  { u0: 36.5, v0: 12.2, u1: 36.5, v1: 24.0, exterior: true, sectors: ['P05'] },
  // Top main wall (v = 0, Far West facade)
  { u0: 0.0, v0: 0.0, u1: 1.0, v1: 0.0, exterior: true, sectors: ['P14'] },
  { u0: 2.0, v0: 0.0, u1: 14.8, v1: 0.0, exterior: true, sectors: ['P14'] },
  { u0: 14.8, v0: 0.0, u1: 19.6, v1: 0.0, exterior: true, sectors: ['P08'] },
  { u0: 19.6, v0: 0.0, u1: 21.8, v1: 0.0, exterior: true, sectors: ['P06'] },
  { u0: 23.1, v0: 0.0, u1: 24.4, v1: 0.0, exterior: true, sectors: ['P06'] },
  { u0: 24.4, v0: 0.0, u1: 28.2, v1: 0.0, exterior: true, sectors: ['P04'] },
  { u0: 28.2, v0: 0.0, u1: 29.0, v1: 0.0, exterior: true, sectors: ['P01-P03'] },
  { u0: 30.8, v0: 0.0, u1: 36.5, v1: 0.0, exterior: true, sectors: ['P01-P03'] },
  // Bottom wall (v = 24.0, Facing Calle 5)
  { u0: 0.0, v0: 24.0, u1: 1.4, v1: 24.0, exterior: true, sectors: ['P16'] },
  { u0: 3.6, v0: 24.0, u1: 5.8, v1: 24.0, exterior: true, sectors: ['P16'] },
  { u0: 8.0, v0: 24.0, u1: 10.2, v1: 24.0, exterior: true, sectors: ['P16'] },
  { u0: 12.4, v0: 24.0, u1: 14.0, v1: 24.0, exterior: true, sectors: ['P16'] },
  { u0: 14.0, v0: 24.0, u1: 20.6, v1: 24.0, exterior: true, sectors: ['P13'] },
  // Control de Armado (P05) bottom curb segments with wide open access toward Calle 5
  { u0: 20.6, v0: 24.0, u1: 23.0, v1: 24.0, exterior: true, height: 1.1, sectors: ['P05'] },
  { u0: 34.0, v0: 24.0, u1: 36.5, v1: 24.0, exterior: true, height: 1.1, sectors: ['P05'] },

  // --- Top Protruding Modules (P21, P09, P07) ---
  { u0: 5.5, v0: FFL_BUMP_OUT_V, u1: 7.8, v1: FFL_BUMP_OUT_V, exterior: true, height: 2.8, sectors: ['P21'] },
  { u0: 5.5, v0: FFL_BUMP_OUT_V, u1: 5.5, v1: 0.0, exterior: true, height: 2.8, sectors: ['P21'] },
  { u0: 7.8, v0: FFL_BUMP_OUT_V, u1: 7.8, v1: 0.0, exterior: true, height: 2.8, sectors: ['P21'] },

  { u0: 10.3, v0: FFL_BUMP_OUT_V, u1: 12.6, v1: FFL_BUMP_OUT_V, exterior: true, height: 2.8, sectors: ['P09'] },
  { u0: 10.3, v0: FFL_BUMP_OUT_V, u1: 10.3, v1: 0.0, exterior: true, height: 2.8, sectors: ['P09'] },
  { u0: 12.6, v0: FFL_BUMP_OUT_V, u1: 12.6, v1: 0.0, exterior: true, height: 2.8, sectors: ['P09'] },

  { u0: 18.5, v0: FFL_BUMP_OUT_V, u1: 21.1, v1: FFL_BUMP_OUT_V, exterior: true, height: 2.8, sectors: ['P07'] },
  { u0: 18.5, v0: FFL_BUMP_OUT_V, u1: 18.5, v1: 0.0, exterior: true, height: 2.8, sectors: ['P07'] },
  { u0: 21.1, v0: FFL_BUMP_OUT_V, u1: 21.1, v1: 0.0, exterior: true, height: 2.8, sectors: ['P07'] },

  // --- Interior Partitions ---
  // Partition between Pelado (P14) and Feteadoras (P15)
  { u0: 1.8, v0: 3.2, u1: 5.1, v1: 3.2, sectors: ['P14', 'P15'] },
  { u0: 6.4, v0: 3.2, u1: 9.7, v1: 3.2, sectors: ['P14', 'P15'] },
  { u0: 10.9, v0: 3.2, u1: 14.8, v1: 3.2, sectors: ['P14', 'P15'] },
  // Partition between P15 and P16
  { u0: 0.0, v0: 16.65, u1: 9.8, v1: 16.65, sectors: ['P15', 'P16'] },
  { u0: 11.4, v0: 16.65, u1: 14.0, v1: 16.65, sectors: ['P15', 'P16'] },
  // Main vertical spine separating P15/P16 from P10/P11/P12/P13
  { u0: 14.0, v0: 3.2, u1: 14.0, v1: 14.9, sectors: ['P15', 'P10'] },
  { u0: 14.0, v0: 14.9, u1: 14.0, v1: 16.65, sectors: ['P15', 'P11'] },
  { u0: 14.0, v0: 16.65, u1: 14.0, v1: 17.9, sectors: ['P16', 'P11'] },
  { u0: 14.0, v0: 17.9, u1: 14.0, v1: 20.85, sectors: ['P16', 'P12'] },
  { u0: 14.0, v0: 20.85, u1: 14.0, v1: 24.0, sectors: ['P16', 'P13'] },
  // Partition between Pelado (P14) and Túnel de Sanitizado (P08) with pass-through tronera opening (v = 0.65..1.55)
  { u0: 14.8, v0: 0.0, u1: 14.8, v1: 0.65, sectors: ['P14', 'P08'] },
  { u0: 14.8, v0: 1.55, u1: 14.8, v1: 3.2, sectors: ['P14', 'P08'] },
  // Solid insulated partition between Túnel de Sanitizado (P08) and Cámara de Enfriado (P10)
  { u0: 14.8, v0: 3.2, u1: 19.6, v1: 3.2, sectors: ['P08', 'P10'] },
  // Wall between Recepción (P06) and Túnel de Sanitizado (P08)
  { u0: 19.6, v0: 0.0, u1: 19.6, v1: 3.2, sectors: ['P08', 'P06'] },
  // Wall between Recepción (P06) and Cámara de Enfriado (P10) with refrigerated entrance door opening (v = 3.45..4.75) right beside the tunnel wall
  { u0: 19.6, v0: 3.2, u1: 19.6, v1: 3.45, sectors: ['P10', 'P06'] },
  { u0: 19.6, v0: 4.75, u1: 19.6, v1: 5.4, sectors: ['P10', 'P06'] },
  { u0: 18.8, v0: 5.4, u1: 19.6, v1: 5.4, sectors: ['P10', 'P06'] },
  // East wall of Cámara de Enfriado (P10) & P11
  { u0: 18.8, v0: 5.4, u1: 18.8, v1: 14.9, sectors: ['P10', 'P06'] },
  { u0: 18.8, v0: 14.9, u1: 18.8, v1: 17.9, sectors: ['P11', 'P06'] },
  // Horizontal dividers between P10, P11, P12, P13
  { u0: 14.0, v0: 14.9, u1: 18.8, v1: 14.9, sectors: ['P10', 'P11'] },
  { u0: 14.0, v0: 17.9, u1: 18.8, v1: 17.9, sectors: ['P11', 'P12'] },
  { u0: 18.8, v0: 17.9, u1: 20.6, v1: 17.9, sectors: ['P06', 'P12'] },
  { u0: 14.0, v0: 20.85, u1: 20.6, v1: 20.85, sectors: ['P12', 'P13'] },
  // Main vertical wall separating P06/P12/P13 from Control de Armado (P05)
  { u0: 20.6, v0: 12.2, u1: 20.6, v1: 17.9, sectors: ['P06', 'P05'] },
  { u0: 20.6, v0: 17.9, u1: 20.6, v1: 20.85, sectors: ['P12', 'P05'] },
  { u0: 20.6, v0: 20.85, u1: 20.6, v1: 21.6, sectors: ['P13', 'P05'] },
  { u0: 20.6, v0: 22.9, u1: 20.6, v1: 24.0, sectors: ['P13', 'P05'] },
  // Horizontal wall separating P06/P04/Sala Racks (P01-P03) from Control de Armado (P05)
  { u0: 20.6, v0: 12.2, u1: 21.4, v1: 12.2, sectors: ['P06', 'P05'] },
  { u0: 23.4, v0: 12.2, u1: 26.2, v1: 12.2, sectors: ['P06', 'P05'] },
  { u0: 27.6, v0: 12.2, u1: 28.2, v1: 12.2, sectors: ['P06', 'P05'] },
  { u0: 28.2, v0: 12.2, u1: 30.8, v1: 12.2, sectors: ['P01-P03', 'P05'] },
  { u0: 33.9, v0: 12.2, u1: 36.5, v1: 12.2, sectors: ['P01-P03', 'P05'] },
  // Vertical wall between P06 and P04
  { u0: 24.4, v0: 0.0, u1: 24.4, v1: 10.2, sectors: ['P06', 'P04'] },
  // Horizontal wall at bottom of P04
  { u0: 24.4, v0: 10.2, u1: 26.2, v1: 10.2, sectors: ['P04', 'P06'] },
  { u0: 27.4, v0: 10.2, u1: 28.2, v1: 10.2, sectors: ['P04', 'P06'] },
  // Vertical wall between P04 and unified Sala Racks (P01-P03)
  { u0: 28.2, v0: 0.0, u1: 28.2, v1: 10.2, sectors: ['P04', 'P01-P03'] },
  { u0: 28.2, v0: 10.2, u1: 28.2, v1: 12.2, sectors: ['P06', 'P01-P03'] },
];

// The 3 parallel conveyor/process lines spanning P16 -> P15 (blueprint u centers)
export const FFL_PROCESS_LINES_U = [2.55, 7.05, 11.55];

// The prominent circular feature inside P05 (Control de Armado — blueprint meters)
export const FFL_P05_CIRCLE = { u: 26.8, v: 16.6, radiusPlan: 1.38 };

// Pass-through sanitary tronera connecting Túnel de Sanitizado (P08) -> Pelado (P14)
export const FFL_SANITIZATION_TRONERA = { u: 14.8, v0: 0.65, v1: 1.55 };

// Refrigerated entrance door between Recepción (P06) and Cámara de Enfriado (P10), right beside Túnel de Sanitizado (P08) wall
export const FFL_COLD_ROOM_DOOR = { u: 19.6, v0: 3.45, v1: 4.75 };

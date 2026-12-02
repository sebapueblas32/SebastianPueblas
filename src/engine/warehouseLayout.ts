import { WarehouseSlotSpec, WarehouseZoneRole } from '../types/logistics';

export const WAREHOUSE_AISLES = [1, 2, 3, 4, 5] as const;
export const POSITIONS_PER_AISLE = 48;

export interface AisleSideTopology {
  aisle: number;
  side: 'impar' | 'par';
  rackBlock: number; // 1..5 left-to-right (Block 1 between C5&C4, ..., Block 5 right of C1)
  sideInBlock: 'left' | 'right';
  topToBottom: 'asc' | 'desc'; // asc: 1..47 / 2..48 top->bottom; desc: 47..1 / 48..2 top->bottom
  maxLevel: number;
}

/**
 * Topología física real del depósito (de izquierda a derecha según plano):
 * - Calle 5: 1 solo lateral (lado impar 47→1, bloque 1 cara izquierda)
 * - Calle 4: impar 1→47 (bloque 1 cara derecha) | par 2→48 (bloque 2 cara izquierda)
 * - Calle 3: par 48→2 (bloque 2 cara derecha) | impar 47→1 (bloque 3 cara izquierda)
 * - Calle 2: impar 1→47 (bloque 3 cara derecha) | par 2→48 (bloque 4 cara izquierda)
 * - Calle 1: par 48→2 (bloque 4 cara derecha) | impar 47→1 con Nivel 6 (bloque 5 cara única)
 */
export const AISLE_SIDE_TOPOLOGY: AisleSideTopology[] = [
  { aisle: 5, side: 'impar', rackBlock: 1, sideInBlock: 'left', topToBottom: 'desc', maxLevel: 5 },
  { aisle: 4, side: 'impar', rackBlock: 1, sideInBlock: 'right', topToBottom: 'asc', maxLevel: 5 },
  { aisle: 4, side: 'par', rackBlock: 2, sideInBlock: 'left', topToBottom: 'asc', maxLevel: 5 },
  { aisle: 3, side: 'par', rackBlock: 2, sideInBlock: 'right', topToBottom: 'desc', maxLevel: 5 },
  { aisle: 3, side: 'impar', rackBlock: 3, sideInBlock: 'left', topToBottom: 'desc', maxLevel: 5 },
  { aisle: 2, side: 'impar', rackBlock: 3, sideInBlock: 'right', topToBottom: 'asc', maxLevel: 5 },
  { aisle: 2, side: 'par', rackBlock: 4, sideInBlock: 'left', topToBottom: 'asc', maxLevel: 5 },
  { aisle: 1, side: 'par', rackBlock: 4, sideInBlock: 'right', topToBottom: 'desc', maxLevel: 5 },
  { aisle: 1, side: 'impar', rackBlock: 5, sideInBlock: 'left', topToBottom: 'desc', maxLevel: 6 },
];

export function getSlotBayIndex(aisle: number, position: number): number {
  const side: 'impar' | 'par' = position % 2 === 1 ? 'impar' : 'par';
  const topo = AISLE_SIDE_TOPOLOGY.find((t) => t.aisle === aisle && t.side === side);
  const rankAsc =
    side === 'impar'
      ? Math.floor((position - 1) / 2)
      : Math.floor((position - 2) / 2); // 0..23
  const clamped = Math.max(0, Math.min(23, rankAsc));
  if (!topo || topo.topToBottom === 'asc') return clamped;
  return 23 - clamped;
}

/**
 * Clasifica una posición física según las reglas exactas del depósito:
 * - Picking:
 *   · Calle PAN completa
 *   · Calle 0 completa
 *   · Calle 1: niveles 1 y 2 del lado impar + nivel 1 completo del lado par
 *   · Calle 2: todo el nivel 1 (ambos lados)
 *   · Calle 3: todo el nivel 1 del lado impar
 * - Almacenamiento (Pulmón):
 *   · Resto de las 5 calles (1 a 4 con 48 posiciones x 5 niveles, Calle 5 con 1 lateral de 24 posiciones x 5 niveles)
 *   · Excepción: Calle 1 lado impar tiene nivel 6
 */
export function classifySlotRole(
  aisle: string | number,
  position: number,
  level: number
): WarehouseZoneRole {
  const aisleStr = String(aisle).trim().toUpperCase();
  if (aisleStr === 'PAN' || aisleStr === '0') {
    return 'picking';
  }
  const aisleNum = Number(aisleStr);
  const isOdd = position % 2 === 1;

  if (aisleNum === 1) {
    if (isOdd) return level === 1 || level === 2 ? 'picking' : 'storage';
    return level === 1 ? 'picking' : 'storage';
  }
  if (aisleNum === 2) {
    return level === 1 ? 'picking' : 'storage';
  }
  if (aisleNum === 3) {
    return isOdd && level === 1 ? 'picking' : 'storage';
  }
  return 'storage';
}

export function formatSlotCode(
  aisle: number | string,
  position: number,
  level: number
): string {
  const p = String(position).padStart(2, '0');
  return `${aisle}-${p}-N${level}`;
}

export interface ParsedWarehousePosition {
  aisleKey: string; // 'PAN' | '0' | '1'..'5'
  aisleNum: number | null; // 1..5 or 0 or null for PAN
  position: number;
  side: 'impar' | 'par';
  level: number;
  role: WarehouseZoneRole;
  canonicalCode: string;
  isExceptionLevel6: boolean;
}

/**
 * Interpreta formatos variados de WMS:
 * - "PAN-01-01", "PAN-12-N1", "CALLE PAN 05"
 * - "0-04-01", "C0-12-N1", "CALLE 0 POS 4"
 * - "1-05-1", "1-05-N2", "C1-05-N6", "P-1-05-02", "R-1-05-06", "5-07-N3"
 */
export function parseWarehousePosition(rawPos: string): ParsedWarehousePosition | null {
  const raw = rawPos.trim().toUpperCase();
  if (!raw) return null;

  if (
    raw.startsWith('BUFFER') ||
    raw.startsWith('ZV') ||
    raw.startsWith('PATRIMONIO') ||
    raw.startsWith('DOCK')
  ) {
    return null;
  }

  // Calle PAN
  if (/\bPAN\b/.test(raw) || raw.startsWith('PAN-') || raw.startsWith('PAN_') || raw.includes('-PAN-')) {
    const nums = raw.match(/\d+/g)?.map(Number) || [];
    const position = nums.length > 0 ? Math.max(0, Math.min(999, nums[0])) : 1;
    const level = nums.length > 1 ? Math.max(1, Math.min(6, nums[1])) : 1;
    return {
      aisleKey: 'PAN',
      aisleNum: null,
      position,
      side: position % 2 === 1 ? 'impar' : 'par',
      level,
      role: 'picking',
      canonicalCode: `PAN-${String(position).padStart(2, '0')}-N${level}`,
      isExceptionLevel6: false,
    };
  }

  // Strip optional P- / R- / C prefix markers, then grab numbers
  const cleaned = raw
    .replace(/^P[-_]/, '')
    .replace(/^R[-_]/, '')
    .replace(/CALLE\s*/g, '')
    .replace(/POS(?:ICION)?\s*/g, '')
    .replace(/NIV(?:EL)?\s*/g, '')
    .replace(/C(\d)/g, '$1')
    .replace(/N(\d)/g, '$1');

  const nums = cleaned.match(/\d+/g)?.map(Number) || [];
  if (nums.length >= 2) {
    const aisleNum = nums[0];
    if (aisleNum === 0) {
      const position = Math.max(0, Math.min(999, nums[1] ?? 1));
      const level = Math.max(1, Math.min(6, nums[2] || 1));
      return {
        aisleKey: '0',
        aisleNum: 0,
        position,
        side: position % 2 === 1 ? 'impar' : 'par',
        level,
        role: 'picking',
        canonicalCode: `0-${String(position).padStart(2, '0')}-N${level}`,
        isExceptionLevel6: false,
      };
    }

    if (aisleNum >= 1 && aisleNum <= 5) {
      let position = Math.max(1, Math.min(POSITIONS_PER_AISLE, nums[1] || 1));
      // Calle 5 solo tiene 1 lateral (posiciones impares 1..47)
      if (aisleNum === 5 && position % 2 === 0) {
        position = Math.max(1, position - 1);
      }
      const side: 'impar' | 'par' = position % 2 === 1 ? 'impar' : 'par';
      const maxLevel = aisleNum === 1 && side === 'impar' ? 6 : 5;
      const level = Math.max(1, Math.min(maxLevel, nums[2] || 1));
      const role = classifySlotRole(aisleNum, position, level);
      return {
        aisleKey: String(aisleNum),
        aisleNum,
        position,
        side,
        level,
        role,
        canonicalCode: formatSlotCode(aisleNum, position, level),
        isExceptionLevel6: aisleNum === 1 && side === 'impar' && level === 6,
      };
    }
  }

  return null;
}

/**
 * Devuelve true si la posición corresponde a Calle 1, lado impar (01, 03, ..., 47)
 * en los niveles 1 o 2 (sector de picking del lateral impar de Calle 1).
 */
export function isAisle1OddPickingLevel1Or2(rawSlot: string): boolean {
  if (!rawSlot) return false;
  const parsed = parseWarehousePosition(rawSlot);
  if (!parsed) return false;
  return (
    parsed.aisleNum === 1 &&
    parsed.side === 'impar' &&
    (parsed.level === 1 || parsed.level === 2)
  );
}

export function parseWarehousePositionFromParts(
  rawCalle: string,
  rawPosition?: string,
  rawLevel?: string
): ParsedWarehousePosition | null {
  const calle = rawCalle.trim().toUpperCase();
  if (!calle) return null;

  const posNumRaw = Number(String(rawPosition ?? '').replace(/[^\d]/g, ''));
  const hasPosNum = String(rawPosition ?? '').trim() !== '' && Number.isFinite(posNumRaw);
  const lvlNumRaw = Number(String(rawLevel ?? '').replace(/[^\d]/g, ''));
  const levelNum = Number.isFinite(lvlNumRaw) && lvlNumRaw >= 1 ? lvlNumRaw : 1;

  if (calle === 'PAN' || /^CALLE\s+PAN$/.test(calle)) {
    const position = hasPosNum ? Math.max(0, Math.min(999, posNumRaw)) : 1;
    const level = Math.max(1, Math.min(6, levelNum));
    return {
      aisleKey: 'PAN',
      aisleNum: null,
      position,
      side: position % 2 === 1 ? 'impar' : 'par',
      level,
      role: 'picking',
      canonicalCode: `PAN-${String(position).padStart(2, '0')}-N${level}`,
      isExceptionLevel6: false,
    };
  }

  if (calle === '0' || /^CALLE\s+0$/.test(calle)) {
    const position = hasPosNum ? Math.max(0, Math.min(999, posNumRaw)) : 1;
    const level = Math.max(1, Math.min(6, levelNum));
    return {
      aisleKey: '0',
      aisleNum: 0,
      position,
      side: position % 2 === 1 ? 'impar' : 'par',
      level,
      role: 'picking',
      canonicalCode: `0-${String(position).padStart(2, '0')}-N${level}`,
      isExceptionLevel6: false,
    };
  }

  const aisleMatch = /^(?:CALLE\s+|C)?([1-5])$/.exec(calle);
  if (aisleMatch) {
    const aisleNum = Number(aisleMatch[1]);
    let position = Math.max(1, Math.min(POSITIONS_PER_AISLE, hasPosNum && posNumRaw > 0 ? posNumRaw : 1));
    if (aisleNum === 5 && position % 2 === 0) {
      position = Math.max(1, position - 1);
    }
    const side: 'impar' | 'par' = position % 2 === 1 ? 'impar' : 'par';
    const maxLevel = aisleNum === 1 && side === 'impar' ? 6 : 5;
    const level = Math.max(1, Math.min(maxLevel, levelNum));
    const role = classifySlotRole(aisleNum, position, level);
    return {
      aisleKey: String(aisleNum),
      aisleNum,
      position,
      side,
      level,
      role,
      canonicalCode: formatSlotCode(aisleNum, position, level),
      isExceptionLevel6: aisleNum === 1 && side === 'impar' && level === 6,
    };
  }

  return null;
}

export interface CustomPickingSlotPlacement {
  position: number;
  x: number;
  z: number;
  rotY: number; // 0 = long axis along Z, Math.PI/2 = long axis along X
  scaleX?: number;
  scaleZ?: number;
}

/**
 * Plano exacto de Calle 0 (posiciones 0..76, todas Nivel 1 Picking en piso):
 * - Separada de Calle 1 por pared divisoria en X = 19.05 con el MISMO largo que el rack de Calle 1 (Z = -29.40 .. +29.40 = 58.80m)
 * - Calle 0 ocupa exactamente ese mismo largo (Z = -29.40 .. +29.40)
 * - Todos los pallets van ubicados A LO LARGO, de punta hacia la pared:
 *   · Columna oeste contra la pared divisoria (X = 20.50, rotY = Math.PI/2 → largo 2.08m en X hacia la pared):
 *     27 (fila 0) + pares 28, 30, 32 .. 76 (filas 1..25) — 26 posiciones en 58.80m
 *   · Cabecera superior norte (Z = -28.30, rotY = 0 → de punta hacia la pared norte): 26, 25, 24
 *   · Bloque doble este (filas 2..25, rotY = Math.PI/2 → pallets a lo largo espalda con espalda):
 *     - Cara izquierda (hacia Calle 0, X = 27.44): impares 29, 31, 33 .. 75
 *     - Cara derecha (hacia Docks, X = 29.80): descendente 23, 22, 21 .. 0
 */
export const CALLE_1_RACK_Z_MIN = -29.4;
export const CALLE_1_RACK_Z_MAX = 29.4;
const CALLE_0_TOTAL_LENGTH_Z = CALLE_1_RACK_Z_MAX - CALLE_1_RACK_Z_MIN; // 58.80m
const CALLE_0_ROW_COUNT = 26;
const CALLE_0_PITCH_Z = CALLE_0_TOTAL_LENGTH_Z / CALLE_0_ROW_COUNT; // 2.2615m

export const CALLE_0_LAYOUT: CustomPickingSlotPlacement[] = (() => {
  const list: CustomPickingSlotPlacement[] = [];
  const zForRow = (rowIdx: number) =>
    CALLE_1_RACK_Z_MIN + (rowIdx + 0.5) * CALLE_0_PITCH_Z;

  // Cabecera superior norte: 26, 25, 24 (de punta hacia la pared norte, dentro de Z = -29.40)
  const topCapZ = CALLE_1_RACK_Z_MIN + 1.1; // -28.30 (borde norte -29.34, al ras de -29.40)
  list.push({ position: 26, x: 24.0, z: topCapZ, rotY: 0, scaleX: 1.2, scaleZ: 1 });
  list.push({ position: 25, x: 26.35, z: topCapZ, rotY: 0, scaleX: 1.2, scaleZ: 1 });
  list.push({ position: 24, x: 28.7, z: topCapZ, rotY: 0, scaleX: 1.2, scaleZ: 1 });

  // Columna oeste contra la pared divisoria: 27 (fila 0) + pares 28..76 (filas 1..25)
  // Pallets de punta hacia la pared (largo en X = 2.08m, ancho en Z = 1.42m)
  list.push({
    position: 27,
    x: 20.5,
    z: zForRow(0),
    rotY: Math.PI / 2,
    scaleX: 1.2,
    scaleZ: 1,
  });
  for (let row = 1; row <= 25; row++) {
    const pos = 26 + row * 2; // 28, 30, ..., 76
    list.push({
      position: pos,
      x: 20.5,
      z: zForRow(row),
      rotY: Math.PI / 2,
      scaleX: 1.2,
      scaleZ: 1,
    });
  }

  // Bloque doble este (filas 2..25): izq. 29..75 impares | der. 23..0 descendente
  // Pallets a lo largo (largo en X = 2.08m, ancho en Z = 1.42m), al ras de Z = +29.40 en fila 25
  for (let row = 2; row <= 25; row++) {
    const offset = row - 2; // 0..23
    const z = zForRow(row);
    list.push({
      position: 29 + offset * 2,
      x: 27.44,
      z,
      rotY: Math.PI / 2,
      scaleX: 1.2,
      scaleZ: 1,
    });
    list.push({
      position: 23 - offset,
      x: 29.8,
      z,
      rotY: Math.PI / 2,
      scaleX: 1.2,
      scaleZ: 1,
    });
  }

  return list.sort((a, b) => a.position - b.position);
})();

/**
 * Plano exacto de Calle PAN (posiciones 1..31, todas Nivel 1 Picking en piso):
 * Ubicada debajo de Docks, a la derecha de Calle 0, al ras del borde sur (Z = +29.40).
 * Todos los pallets van ubicados A LO LARGO (perpendiculares al pasillo, rotY = 0:
 * largo 2.08m en Z, ancho 1.42m en X):
 * - Bloque superior doble: [26..31] (arriba) / [25..20] (abajo)
 * - Pasillo superior Calle Pan (Z = 17.88)
 * - Bloque medio doble: [14..19] (arriba) / [13..8] (abajo)
 * - Pasillo inferior Calle Pan (Z = 25.56)
 * - Fila inferior simple (7 pos.): [1..7]
 */
const CALLE_PAN_X0 = 35.55;
const CALLE_PAN_PITCH_X = 2.1;
export const CALLE_PAN_LAYOUT: CustomPickingSlotPlacement[] = (() => {
  const rows: Array<{ z: number; positions: number[] }> = [
    { z: 12.92, positions: [26, 27, 28, 29, 30, 31] },
    { z: 15.16, positions: [25, 24, 23, 22, 21, 20] },
    { z: 20.6, positions: [14, 15, 16, 17, 18, 19] },
    { z: 22.84, positions: [13, 12, 11, 10, 9, 8] },
    { z: 28.28, positions: [1, 2, 3, 4, 5, 6, 7] },
  ];

  const list: CustomPickingSlotPlacement[] = [];
  for (const row of rows) {
    row.positions.forEach((pos, colIdx) => {
      list.push({
        position: pos,
        x: CALLE_PAN_X0 + colIdx * CALLE_PAN_PITCH_X,
        z: row.z,
        rotY: 0,
        scaleX: 1.2,
        scaleZ: 1,
      });
    });
  }
  return list.sort((a, b) => a.position - b.position);
})();

export const CALLE_0_PLACEMENT_MAP = new Map(
  CALLE_0_LAYOUT.map((p) => [p.position, p])
);
export const CALLE_PAN_PLACEMENT_MAP = new Map(
  CALLE_PAN_LAYOUT.map((p) => [p.position, p])
);

export function buildWarehouseSlots(): WarehouseSlotSpec[] {
  const slots: WarehouseSlotSpec[] = [];

  for (const aisle of WAREHOUSE_AISLES) {
    for (let position = 1; position <= POSITIONS_PER_AISLE; position++) {
      // Calle 5 solo tiene un lateral (posiciones impares 1..47)
      if (aisle === 5 && position % 2 === 0) continue;

      const side: 'impar' | 'par' = position % 2 === 1 ? 'impar' : 'par';
      const maxLevel = aisle === 1 && side === 'impar' ? 6 : 5;

      for (let level = 1; level <= maxLevel; level++) {
        const role = classifySlotRole(aisle, position, level);
        slots.push({
          id: formatSlotCode(aisle, position, level),
          aisle,
          position,
          side,
          level,
          role,
          isExceptionLevel6: aisle === 1 && side === 'impar' && level === 6,
        });
      }
    }
  }

  // Calle 0 (posiciones 0..76, Nivel 1 Picking)
  for (const cell of CALLE_0_LAYOUT) {
    slots.push({
      id: formatSlotCode(0, cell.position, 1),
      aisle: 0,
      position: cell.position,
      side: cell.position % 2 === 1 ? 'impar' : 'par',
      level: 1,
      role: 'picking',
      isExceptionLevel6: false,
    });
  }

  // Calle PAN (posiciones 1..31, Nivel 1 Picking)
  for (const cell of CALLE_PAN_LAYOUT) {
    slots.push({
      id: formatSlotCode('PAN', cell.position, 1),
      aisle: 'PAN',
      position: cell.position,
      side: cell.position % 2 === 1 ? 'impar' : 'par',
      level: 1,
      role: 'picking',
      isExceptionLevel6: false,
    });
  }

  return slots;
}

export function getWarehouseLayoutStats() {
  const slots = buildWarehouseSlots();
  const pickingCount = slots.filter((s) => s.role === 'picking').length;
  const storageCount = slots.filter((s) => s.role === 'storage').length;
  const level6Count = slots.filter((s) => s.isExceptionLevel6).length;
  return {
    totalSlots: slots.length,
    pickingCount,
    storageCount,
    level6Count,
  };
}

/**
 * Secuencia exacta del recorrido del layout de picking:
 * 1. Calle 3: inicia en pos. 47 (lado impar, N1) en forma descendente (47 → 1)
 * 2. Calle 2: continúa en forma descendente (48/47 → 2/1, N1 ambos lados)
 * 3. Calle 1: continúa en forma descendente (48/47 → 2/1, N1 par + N1/N2 impar)
 * 4. Calle 0: continúa en forma descendente (76 → 75 → ... → 27 → 26 → 25 → 24 → 23 → ... → 0)
 * 5. Calle PAN: desde PAN 1/1 (PAN-01-N1) en forma ascendente hasta el final (PAN-31-N1)
 */
export const PICKING_ROUTE_SEQUENCE: string[] = (() => {
  const seq: string[] = [];

  // 1. Calle 3 impar N1 descendente: 47 → 1
  for (let pos = 47; pos >= 1; pos -= 2) {
    seq.push(formatSlotCode(3, pos, 1));
  }

  // 2. Calle 2 ambos lados N1 descendente: 48 → 1
  for (let pos = 48; pos >= 1; pos--) {
    seq.push(formatSlotCode(2, pos, 1));
  }

  // 3. Calle 1 descendente: 48 → 1 (par N1, impar N1 y N2)
  for (let pos = 48; pos >= 1; pos--) {
    seq.push(formatSlotCode(1, pos, 1));
    if (pos % 2 === 1) {
      seq.push(formatSlotCode(1, pos, 2));
    }
  }

  // 4. Calle 0 N1 descendente: 76 → 0
  for (let pos = 76; pos >= 0; pos--) {
    seq.push(formatSlotCode(0, pos, 1));
  }

  // 5. Calle PAN N1 ascendente: 1 → 31
  for (let pos = 1; pos <= 31; pos++) {
    seq.push(formatSlotCode('PAN', pos, 1));
  }

  return seq;
})();

export const PICKING_ROUTE_INDEX_MAP = new Map<string, number>(
  PICKING_ROUTE_SEQUENCE.map((slotId, idx) => [slotId, idx + 1])
);

/**
 * Devuelve una clave numérica ordenable según el recorrido del layout de picking:
 * Calle 3 (47↓) → Calle 2 (48↓) → Calle 1 (48↓) → Calle 0 (76↓) → Calle PAN (1↑).
 * Posiciones fuera de picking (almacenamiento o sin asignar) quedan al final.
 */
export function getPickingLayoutSortKey(rawSlot: string): number {
  const parsed = parseWarehousePosition(rawSlot);
  if (!parsed) return 999_999;

  const exactIdx = PICKING_ROUTE_INDEX_MAP.get(parsed.canonicalCode);
  if (exactIdx !== undefined) return exactIdx;

  // Fallback coherente para posiciones en picking no listadas exactamente (ej. 0-78-N1) o niveles altos
  if (parsed.aisleKey === '3') {
    return 1000 + (100 - parsed.position) * 10 + parsed.level;
  }
  if (parsed.aisleKey === '2') {
    return 2000 + (100 - parsed.position) * 10 + parsed.level;
  }
  if (parsed.aisleKey === '1') {
    return 3000 + (100 - parsed.position) * 10 + parsed.level;
  }
  if (parsed.aisleKey === '0') {
    return 4000 + (100 - parsed.position) * 10 + parsed.level;
  }
  if (parsed.aisleKey === 'PAN') {
    return 5000 + parsed.position * 10 + parsed.level;
  }
  // Calles 4 y 5 (solo almacenamiento) al final
  return 10_000 + (parsed.aisleNum ?? 9) * 1000 + parsed.position * 10 + parsed.level;
}

export interface PickingRouteWaypoint {
  x: number;
  z: number;
}

/**
 * Polilínea continua en coordenadas del mundo 3D que traza el recorrido real de picking:
 * C3 (pos 47 → 1) → C2 (pos 48/47 → 2/1) → C1 (pos 48/47 → 2/1)
 * → rodeo sur pared divisoria → C0 (76/75 → 27 → 26..24 → 23..0)
 * → Calle PAN (1/1 → 7 → 8..13 → 14..19 → 20..25 → 26..31 junto a Docks).
 */
export const PICKING_ROUTE_WAYPOINTS: PickingRouteWaypoint[] = [
  // Inicio: Calle 3 pos 47 (-Z) descendiendo hacia pos 1 (+Z)
  { x: 0.0, z: -28.6 },
  { x: 0.0, z: 31.2 },
  // Giro a Calle 2 (+Z, pos 48/47) ascendiendo en mapa (-Z, pos 2/1)
  { x: 7.4, z: 31.2 },
  { x: 7.4, z: -30.8 },
  // Giro a Calle 1 (-Z, pos 48/47) descendiendo hacia pos 2/1 (+Z)
  { x: 14.8, z: -30.8 },
  { x: 14.8, z: 31.2 },
  // Rodeo del extremo sur de la pared divisoria (Z = +29.40) hacia Calle 0 (pos 76/75)
  { x: 24.0, z: 31.2 },
  // Subida por Calle 0 (76/75 → 28/27) hasta cabecera norte 26→25→24
  { x: 24.0, z: -26.0 },
  { x: 32.65, z: -26.0 },
  // Bajada por cara este de Calle 0 (pos 23 → 0, frente a Docks)
  { x: 32.65, z: 26.05 },
  // Entrada a Calle PAN en pos. PAN 1/1 (pasillo inferior 1 → 7)
  { x: 35.55, z: 26.05 },
  { x: 49.4, z: 26.05 },
  // Giro para recorrer 8 → 13 por el mismo pasillo inferior (hacia la izquierda)
  { x: 49.4, z: 25.05 },
  { x: 33.8, z: 25.05 },
  // Subida al pasillo superior Calle Pan para recorrer 14 → 19 (hacia la derecha)
  { x: 33.8, z: 18.38 },
  { x: 47.4, z: 18.38 },
  // Giro para recorrer 20 → 25 (hacia la izquierda)
  { x: 47.4, z: 17.38 },
  { x: 33.8, z: 17.38 },
  // Subida a la cara superior (26 → 31, lindera a Docks)
  { x: 33.8, z: 11.2 },
  { x: 46.8, z: 11.2 },
];


import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Focus,
  Layers,
  MapPin,
  AlertTriangle,
  ExternalLink,
  X,
  Maximize2,
  Minimize2,
  Lock,
  Unlock,
  Truck,
  Route,
  RotateCcw,
  Footprints,
  Compass,
} from 'lucide-react';
import {
  PreparedDispatchSlot,
  PrioritizedTask,
  SkuItem,
  StorageBufferUc,
  WarehouseSlotSpec,
} from '../types/logistics';
import {
  AISLE_SIDE_TOPOLOGY,
  CALLE_0_LAYOUT,
  CALLE_0_PLACEMENT_MAP,
  CALLE_1_RACK_Z_MAX,
  CALLE_1_RACK_Z_MIN,
  CALLE_PAN_LAYOUT,
  CALLE_PAN_PLACEMENT_MAP,
  PICKING_ROUTE_INDEX_MAP,
  PICKING_ROUTE_SEQUENCE,
  PICKING_ROUTE_WAYPOINTS,
  buildWarehouseSlots,
  classifySlotRole,
  getSlotBayIndex,
  getWarehouseLayoutStats,
  parseWarehousePosition,
} from '../engine/warehouseLayout';
import { summarizeStorageBufferUcs } from '../utils/csvHelper';
import {
  FFL_EAST_ATTACH_X,
  FFL_SECTORS,
  FFL_SECTOR_BY_CODE,
  FflFacilityZone,
  fflRectToWorldBounds,
  resolveFflSectorZone,
} from '../engine/fflAnnexLayout';
import {
  buildFflAnnexGroup,
  drawFflAnnexOnFloorCanvas,
} from '../engine/fflAnnex3D';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface Warehouse3DViewProps {
  skus?: SkuItem[];
  tasks?: PrioritizedTask[];
  blockedSlotIds?: string[];
  preparedDispatchSlots?: PreparedDispatchSlot[];
  storageBufferUcs?: StorageBufferUc[];
  focusDockBufferNonce?: number;
  onToggleBlockedSlot?: (slotId: string) => void;
  onSelectSku?: (skuId: string) => void;
  onOpenSkuList?: (payload: SkuDrilldownPayload) => void;
  standalone?: boolean;
}

type ColorMode = 'sectors' | 'stock';
type DockTab = 'parts' | 'racks' | 'views';
type WarehousePartId = 'ffl_annex' | 'racks' | 'calle0_pan' | 'docks_east' | 'dividing_wall';
type CameraPreset =
  | 'overview'
  | 'top'
  | 'ffl_annex'
  | 'calle0pan'
  | 'docks_east'
  | 'dock6_truck'
  | 'docks_buffer'
  | 'picking'
  | 'exception6'
  | 'calle5';

interface PartSpec {
  id: WarehousePartId;
  label: string;
  accentColor: string;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
}

const WAREHOUSE_PARTS: PartSpec[] = [
  {
    id: 'ffl_annex',
    label: 'FFL',
    accentColor: '#7c3aed',
    cameraPos: [-36, 52, 46],
    cameraTarget: [-35, 1.5, 0],
  },
  {
    id: 'racks',
    label: 'Nave Racks (C5–C1)',
    accentColor: '#0284c7',
    cameraPos: [0, 44, 62],
    cameraTarget: [0, 3, 0],
  },
  {
    id: 'calle0_pan',
    label: 'Calle 0 y PAN',
    accentColor: '#10b981',
    cameraPos: [38, 34, 48],
    cameraTarget: [34, 1, 4],
  },
  {
    id: 'docks_east',
    label: 'Docks (Lado PAN)',
    accentColor: '#f59e0b',
    cameraPos: [84, 28, 34],
    cameraTarget: [52, 2.5, 0],
  },
  {
    id: 'dividing_wall',
    label: 'Pared Divisoria',
    accentColor: '#64748b',
    cameraPos: [25, 22, 44],
    cameraTarget: [19.05, 2.8, 0],
  },
];

// Physical aisle-to-aisle pitch from left (Calle 5) to right (Calle 1)
const AISLE_PITCH_X = 7.4;
const BLOCK_FACE_OFFSET_X = 1.13; // Back-to-back double rack face offset for lengthwise pallets (2.08m deep)
const BAY_PITCH_Z = 2.45;
const LEVEL_HEIGHT_Y = 1.85;

// Dividing wall between Calle 1 (X2) and Calle 0 — exact same length as Calle 1 rack (-29.40 .. +29.40)
const DIVIDING_WALL_X = 19.05;
const DIVIDING_WALL_Z_MIN = CALLE_1_RACK_Z_MIN;
const DIVIDING_WALL_Z_MAX = CALLE_1_RACK_Z_MAX;

// Interior Docks staging zone (east of Calle 0, north of Calle PAN)
const DOCKS_X_MIN = 34.5;
const DOCKS_X_MAX = 51.0;
const DOCKS_Z_MIN = CALLE_1_RACK_Z_MIN;
const DOCKS_Z_MAX = 10.6;

// Staging grid inside Interior Docks for simulated Buffer de Almacenamiento UCs
const DOCK_BUFFER_ROWS_Z = [
  -27.2, -25.2, -23.2,
  -18.8, -16.8, -14.8,
  -10.4, -8.4, -6.4,
  -2.0, 0.0, 2.0,
  6.3, 8.5,
];
const DOCK_BUFFER_COLS_PER_ROW = 9;
const DOCK_BUFFER_FLOOR_CAPACITY = DOCK_BUFFER_ROWS_Z.length * DOCK_BUFFER_COLS_PER_ROW; // 126 per tier

function getDockBufferUcPlacement(index: number): {
  x: number;
  yBase: number;
  z: number;
  rotY: number;
} {
  const tier = Math.floor(index / DOCK_BUFFER_FLOOR_CAPACITY);
  const slotInTier = index % DOCK_BUFFER_FLOOR_CAPACITY;
  const rowIdx = Math.floor(slotInTier / DOCK_BUFFER_COLS_PER_ROW);
  const colIdx = slotInTier % DOCK_BUFFER_COLS_PER_ROW;
  // Arrange starting near the East Dock doors moving inward toward Calle 0
  const x = 48.9 - colIdx * 1.62;
  const z = DOCK_BUFFER_ROWS_Z[rowIdx] ?? 0;
  const yBase = tier * 1.46;
  const rotY = (((index * 37) % 11) - 5) * 0.008;
  return { x, yBase, z, rotY };
}

function getBufferUcColorHex(uc: StorageBufferUc, isSelected: boolean): string {
  if (isSelected) return '#facc15';
  if (uc.ageDays > 4) return '#dc2626';
  if (uc.ageDays >= 3) return '#d97706';
  return '#4f46e5';
}

function buildBufferAlarmBeaconGroup(x: number, yBase: number, z: number): THREE.Group {
  const beacon = new THREE.Group();
  beacon.position.set(x, yBase + 1.4, z);

  const poleMat = new THREE.MeshStandardMaterial({
    color: '#991b1b',
    roughness: 0.4,
    metalness: 0.65,
  });
  const signMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    emissive: '#991b1b',
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.12,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#facc15',
    emissive: '#ca8a04',
    emissiveIntensity: 0.3,
    roughness: 0.35,
    metalness: 0.15,
  });

  const baseCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.24, 0.12, 12),
    poleMat
  );
  baseCollar.position.set(0, 0.06, 0);
  beacon.add(baseCollar);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 1.55, 10),
    poleMat
  );
  pole.position.set(0, 0.84, 0);
  beacon.add(pole);

  // Red diamond warning board
  const diamond = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.1), signMat);
  diamond.position.set(0, 1.95, 0);
  diamond.rotation.z = Math.PI / 4;
  beacon.add(diamond);

  // Yellow inner exclamation mark
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.14), trimMat);
  bar.position.set(0, 2.04, 0);
  beacon.add(bar);

  const dot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), trimMat);
  dot.position.set(0, 1.71, 0);
  beacon.add(dot);

  return beacon;
}

// East loading dock facade (right on the Calle PAN & Docks side!) + exterior truck apron
const EAST_DOCK_WALL_X = 52.6;
const EAST_DOCK_Z_MIN = -31.5;
const EAST_DOCK_Z_MAX = 31.5;
const EAST_DOCK_BAYS_Z = [-25.2, -16.8, -8.4, 0.0, 8.4, 16.8, 25.2];
const DOCK_6_Z = EAST_DOCK_BAYS_Z[1]; // Enumeración inversa: idx 1 => DOCK 6 (-16.8)

// Separate floor slabs meeting seamlessly along Calle 5 front (X = -16.8):
// FFL slab [-60.5 .. -16.8] + CDR slab (racks/PAN/docks) [-16.8 .. +72.0]
const FFL_FLOOR_X_MIN = -60.5;
const FFL_FLOOR_X_MAX = FFL_EAST_ATTACH_X; // -16.8m
const FFL_FLOOR_WIDTH = FFL_FLOOR_X_MAX - FFL_FLOOR_X_MIN; // 43.7m
const FFL_FLOOR_CENTER_X = (FFL_FLOOR_X_MIN + FFL_FLOOR_X_MAX) / 2; // -38.65m

const CDR_FLOOR_X_MIN = FFL_EAST_ATTACH_X; // -16.8m
const CDR_FLOOR_X_MAX = 72.0;
const CDR_FLOOR_WIDTH = CDR_FLOOR_X_MAX - CDR_FLOOR_X_MIN; // 88.8m
const CDR_FLOOR_CENTER_X = (CDR_FLOOR_X_MIN + CDR_FLOOR_X_MAX) / 2; // 27.6m

const FLOOR_X_MIN = FFL_FLOOR_X_MIN;
const FLOOR_X_MAX = CDR_FLOOR_X_MAX;
const FLOOR_DEPTH = 70.0;
const FLOOR_CENTER_Z = 0;

const FFL_SECTOR_NAMES_STORAGE_KEY = 'frioflow_wms_ffl_sector_names_v1';
const FFL_SECTOR_ZONES_STORAGE_KEY = 'frioflow_wms_ffl_sector_zones_v1';

// First-person floor walkthrough & keyboard camera constants
const WALK_EYE_HEIGHT = 1.72;
const ORBIT_FOV = 44;
const WALK_FOV = 62;
const WALK_MIN_FOV = 24;
const WALK_MAX_FOV = 76;
const WALK_ZOOM_SPEED = 36; // deg/s for + / - optical zoom in walk mode
const ORBIT_ROTATE_SPEED = 1.35; // rad/s for ASDW orbital rotation
const ORBIT_ZOOM_SPEED = 1.25; // exponential zoom rate/s for + / - in orbital mode
const WALK_SPEED = 5.4;
const WALK_FAST_SPEED = 9.4;
const WALK_TURN_KEY_SPEED = 1.8;
const WALK_PITCH_KEY_SPEED = 1.25;
const WALK_PLAYER_RADIUS = 0.42;
const WALK_MIN_PITCH = -1.08;
const WALK_MAX_PITCH = 1.24;

type WalkStartPointId = 'FFL' | 'C5' | 'C4' | 'C3' | 'C2' | 'C1' | 'C0' | 'PAN' | 'DOCKS';

interface WalkStartPoint {
  id: WalkStartPointId;
  label: string;
  shortLabel: string;
  x: number;
  z: number;
  yaw: number;
  pitch: number;
}

const WALK_START_POINTS: WalkStartPoint[] = [
  { id: 'FFL', label: 'FFL (Frente C5)', shortLabel: 'FFL', x: -15.6, z: 22.0, yaw: Math.PI / 2, pitch: -0.04 },
  { id: 'C5', label: 'Calle 5', shortLabel: 'C5', x: -14.8, z: 27.5, yaw: 0, pitch: 0.04 },
  { id: 'C4', label: 'Calle 4', shortLabel: 'C4', x: -7.4, z: 27.5, yaw: 0, pitch: 0.04 },
  { id: 'C3', label: 'Calle 3', shortLabel: 'C3', x: 0.0, z: 27.5, yaw: 0, pitch: 0.04 },
  { id: 'C2', label: 'Calle 2', shortLabel: 'C2', x: 7.4, z: 27.5, yaw: 0, pitch: 0.04 },
  { id: 'C1', label: 'Calle 1', shortLabel: 'C1', x: 14.8, z: 27.5, yaw: 0, pitch: 0.04 },
  { id: 'C0', label: 'Calle 0', shortLabel: 'C0', x: 23.95, z: 27.5, yaw: 0, pitch: -0.04 },
  { id: 'PAN', label: 'Calle PAN', shortLabel: 'PAN', x: 32.8, z: 25.56, yaw: -Math.PI / 2, pitch: -0.06 },
  { id: 'DOCKS', label: 'Docks / Buffer', shortLabel: 'Docks', x: 32.8, z: -4.0, yaw: -Math.PI / 2, pitch: -0.05 },
];

const WALK_START_POINT_MAP = new Map<WalkStartPointId, WalkStartPoint>(
  WALK_START_POINTS.map((p) => [p.id, p])
);

interface WalkObstacleBox {
  part: WarehousePartId;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
}

const WALK_OBSTACLES: WalkObstacleBox[] = [
  // Double rack blocks (Calles 5–1) and single rack block on east side of Calle 1
  { part: 'racks', xMin: -13.27, xMax: -8.93, zMin: -29.45, zMax: 29.45 },
  { part: 'racks', xMin: -5.87, xMax: -1.53, zMin: -29.45, zMax: 29.45 },
  { part: 'racks', xMin: 1.53, xMax: 5.87, zMin: -29.45, zMax: 29.45 },
  { part: 'racks', xMin: 8.93, xMax: 13.27, zMin: -29.45, zMax: 29.45 },
  { part: 'racks', xMin: 16.33, xMax: 18.45, zMin: -29.45, zMax: 29.45 },
  // Dividing wall between Calle 1 and Calle 0 (open cross-aisles at Z < -29.40 and Z > +29.40)
  { part: 'dividing_wall', xMin: 18.7, xMax: 19.4, zMin: -29.4, zMax: 29.4 },
  // East docks exterior wall
  { part: 'docks_east', xMin: 52.2, xMax: 53.05, zMin: -31.5, zMax: 31.5 },
  // Refrigerated semi-truck docked at Dock 6 (Z = -16.8)
  { part: 'docks_east', xMin: 53.0, xMax: 67.6, zMin: DOCK_6_Z - 1.45, zMax: DOCK_6_Z + 1.45 },
];

function hitsWalkObstacle(
  x: number,
  z: number,
  visibleParts: Record<WarehousePartId, boolean>
): boolean {
  for (let i = 0; i < WALK_OBSTACLES.length; i++) {
    const box = WALK_OBSTACLES[i];
    if (!visibleParts[box.part]) continue;
    if (
      x > box.xMin - WALK_PLAYER_RADIUS &&
      x < box.xMax + WALK_PLAYER_RADIUS &&
      z > box.zMin - WALK_PLAYER_RADIUS &&
      z < box.zMax + WALK_PLAYER_RADIUS
    ) {
      return true;
    }
  }
  return false;
}

function resolveWalkPosition(
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  visibleParts: Record<WarehousePartId, boolean>
): { x: number; z: number } {
  const clampedX = Math.max(FLOOR_X_MIN + 1.0, Math.min(FLOOR_X_MAX - 1.5, nextX));
  const clampedZ = Math.max(-FLOOR_DEPTH / 2 + 1.2, Math.min(FLOOR_DEPTH / 2 - 1.2, nextZ));

  let resolvedX = prevX;
  let resolvedZ = prevZ;

  if (!hitsWalkObstacle(clampedX, resolvedZ, visibleParts)) {
    resolvedX = clampedX;
  }
  if (!hitsWalkObstacle(resolvedX, clampedZ, visibleParts)) {
    resolvedZ = clampedZ;
  }

  return { x: resolvedX, z: resolvedZ };
}

function describeWalkLocation(
  x: number,
  z: number,
  fflNames?: Record<string, string>,
  fflZoneOverrides?: Record<string, FflFacilityZone>
): string {
  if (x < -16.8 && z >= -29.8 && z <= 29.8) {
    for (const sector of FFL_SECTORS) {
      for (const rect of sector.rects) {
        const b = fflRectToWorldBounds(rect);
        if (x >= b.xMin && x <= b.xMax && z >= b.zMin && z <= b.zMax) {
          const displayName = fflNames?.[sector.code]?.trim() || sector.defaultLabel;
          const zone = resolveFflSectorZone(sector.code, fflNames, fflZoneOverrides);
          const prefix = zone === 'cdr' ? 'CDR' : 'FFL';
          return `${prefix} · ${displayName} (${sector.code})`;
        }
      }
    }
    return 'FFL (Frente Calle 5)';
  }
  if (x > EAST_DOCK_WALL_X) {
    return 'Playa Exterior de Docks';
  }
  if (z > 29.5) {
    return 'Pasillo Transversal Sur';
  }
  if (z < -29.5) {
    return 'Pasillo Transversal Norte';
  }
  if (x >= 32.0 && z >= 11.2) {
    return z >= 21.5 ? 'Calle PAN · Pasillo Inferior' : 'Calle PAN · Pasillo Superior';
  }
  if (x >= 32.0 && z < 11.2) {
    return 'Sector Docks / Buffer';
  }
  if (x >= 19.3 && x < 32.0) {
    return x < 26.8 ? 'Calle 0 · Pasillo Principal' : 'Calle 0 · Lateral Este';
  }
  // Nave de Racks (Calles 5 a 1)
  const aisles = [5, 4, 3, 2, 1];
  let nearestAisle = 1;
  let nearestDist = Infinity;
  for (const a of aisles) {
    const d = Math.abs(x - getAisleLaneCenterX(a));
    if (d < nearestDist) {
      nearestDist = d;
      nearestAisle = a;
    }
  }
  const topo = AISLE_SIDE_TOPOLOGY.find((t) => t.aisle === nearestAisle);
  const bayIdx = Math.max(0, Math.min(23, Math.round(z / BAY_PITCH_Z + 11.5)));
  const rank = topo?.topToBottom === 'asc' ? bayIdx : 23 - bayIdx;
  const approxPos = String(rank * 2 + 1).padStart(2, '0');
  return `Calle ${nearestAisle} · Pos. ~${approxPos}`;
}

// Pre-allocated math helpers (zero allocations inside loops)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _upAxis = new THREE.Vector3(0, 1, 0);

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return true;
  try {
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const renderer = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
      if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer)) {
        return true;
      }
    }
  } catch {
    // Ignore extension query errors
  }
  return false;
}

// Left-to-right aisle lane X centers: Calle 5 (-14.8), Calle 4 (-7.4), Calle 3 (0), Calle 2 (+7.4), Calle 1 (+14.8)
function getAisleLaneCenterX(aisle: number): number {
  return (3 - aisle) * AISLE_PITCH_X;
}

// Rack face X coordinate based on exact back-to-back block topology
function getRackFaceWorldX(aisle: number, side: 'impar' | 'par'): number {
  const topo = AISLE_SIDE_TOPOLOGY.find((t) => t.aisle === aisle && t.side === side);
  if (!topo) return getAisleLaneCenterX(aisle);
  const blockCenterX = (topo.rackBlock - 3) * AISLE_PITCH_X + AISLE_PITCH_X / 2;
  return topo.sideInBlock === 'left'
    ? blockCenterX - BLOCK_FACE_OFFSET_X
    : blockCenterX + BLOCK_FACE_OFFSET_X;
}

function isFloorPalletSlot(
  aisle: number | 'PAN',
  side: 'impar' | 'par',
  level: number
): boolean {
  if (level !== 1) return false;
  if (aisle === 0 || aisle === 'PAN') return true;
  return aisle === 2 || (aisle === 1 && side === 'par');
}

function isReducedHeightSlot(
  aisle: number | 'PAN',
  side: 'impar' | 'par',
  level: number
): boolean {
  return aisle === 1 && side === 'impar' && (level === 1 || level === 2);
}

function getLevelVerticalSpan(
  aisle: number | 'PAN',
  side: 'impar' | 'par',
  level: number
): { yCenter: number; scaleY: number; beamY: number | null } {
  // Calle 1 lado impar: N1 y N2 tienen altura reducida (ambos equivalen a 1 nivel estándar)
  // y N3..N6 coinciden en cota con N2..N5 del resto del depósito (misma altura total del rack)
  if (aisle === 1 && side === 'impar') {
    if (level === 1) {
      return { yCenter: 0.48, scaleY: 0.52, beamY: 0.08 };
    }
    if (level === 2) {
      return { yCenter: 1.4, scaleY: 0.52, beamY: 0.5 * LEVEL_HEIGHT_Y + 0.06 };
    }
    const stdLevel = level - 1;
    const base = (stdLevel - 1) * LEVEL_HEIGHT_Y;
    return { yCenter: base + 0.92, scaleY: 1, beamY: base + 0.14 };
  }

  // Calle 2 completo N1, Calle 1 lado par N1, Calle 0 y Calle PAN: pallets en piso (sin larguero inferior)
  if (isFloorPalletSlot(aisle, side, level)) {
    return { yCenter: 0.65, scaleY: 1, beamY: null };
  }

  const base = (level - 1) * LEVEL_HEIGHT_Y;
  return { yCenter: base + 0.92, scaleY: 1, beamY: base + 0.14 };
}

function getSlotWorldPosition(slot: WarehouseSlotSpec): {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotY: number;
} {
  if (slot.aisle === 0) {
    const placement = CALLE_0_PLACEMENT_MAP.get(slot.position);
    if (placement) {
      return {
        x: placement.x,
        y: 0.65,
        z: placement.z,
        scaleX: placement.scaleX ?? 1,
        scaleY: 1,
        scaleZ: placement.scaleZ ?? 1,
        rotY: placement.rotY,
      };
    }
    return { x: 24.0, y: 0.65, z: 0, scaleX: 1.2, scaleY: 1, scaleZ: 1, rotY: Math.PI / 2 };
  }

  if (slot.aisle === 'PAN') {
    const placement = CALLE_PAN_PLACEMENT_MAP.get(slot.position);
    if (placement) {
      return {
        x: placement.x,
        y: 0.65,
        z: placement.z,
        scaleX: placement.scaleX ?? 1,
        scaleY: 1,
        scaleZ: placement.scaleZ ?? 1,
        rotY: placement.rotY,
      };
    }
    return { x: 40, y: 0.65, z: 22, scaleX: 1, scaleY: 1, scaleZ: 1, rotY: Math.PI / 2 };
  }

  const x = getRackFaceWorldX(slot.aisle, slot.side);
  const bayIdx = getSlotBayIndex(slot.aisle, slot.position);
  const z = (bayIdx - 11.5) * BAY_PITCH_Z;
  const { yCenter, scaleY } = getLevelVerticalSpan(slot.aisle, slot.side, slot.level);
  // Todos los pallets en racks van ubicados a lo largo (profundidad 2.08m en X, frente 1.42m en Z)
  return { x, y: yCenter, z, scaleX: 1.2, scaleY, scaleZ: 1, rotY: Math.PI / 2 };
}

function createFflFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;

  const toPxX = (wx: number) => ((wx - FFL_FLOOR_X_MIN) / FFL_FLOOR_WIDTH) * canvas.width;
  const toPxZ = (wz: number) =>
    ((wz - (FLOOR_CENTER_Z - FLOOR_DEPTH / 2)) / FLOOR_DEPTH) * canvas.height;

  ctx.fillStyle = '#dce3ec';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawFflAnnexOnFloorCanvas(ctx, toPxX, toPxZ);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createWarehouseFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2560;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;

  const toPxX = (wx: number) => ((wx - CDR_FLOOR_X_MIN) / CDR_FLOOR_WIDTH) * canvas.width;
  const toPxZ = (wz: number) =>
    ((wz - (FLOOR_CENTER_Z - FLOOR_DEPTH / 2)) / FLOOR_DEPTH) * canvas.height;

  // Interior epoxy concrete base (west side up to east dock wall)
  ctx.fillStyle = '#dce3ec';
  ctx.fillRect(0, 0, toPxX(EAST_DOCK_WALL_X), canvas.height);

  // Exterior heavy-duty concrete truck apron on the EAST side (Calle PAN / Docks side)
  const apronLeftPx = toPxX(EAST_DOCK_WALL_X);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(apronLeftPx, 0, canvas.width - apronLeftPx, canvas.height);

  // Subtle concrete joint grid inside hall
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let i = 0; i <= canvas.width; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, canvas.height);
    ctx.stroke();
  }
  for (let j = 0; j <= canvas.height; j += step) {
    ctx.beginPath();
    ctx.moveTo(0, j);
    ctx.lineTo(canvas.width, j);
    ctx.stroke();
  }

  // Driving aisles Calle 5 -> Calle 1 (left to right)
  for (const aisle of [5, 4, 3, 2, 1]) {
    const cx = getAisleLaneCenterX(aisle);
    const laneLeft = toPxX(cx - 1.45);
    const laneRight = toPxX(cx + 1.45);
    const laneTop = toPxZ(-30.5);
    const laneBottom = toPxZ(30.5);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(laneLeft, laneTop, laneRight - laneLeft, laneBottom - laneTop);

    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(laneLeft, laneTop, laneRight - laneLeft, laneBottom - laneTop);

    ctx.save();
    ctx.translate((laneLeft + laneRight) / 2, toPxZ(0));
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 30px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`Calle ${aisle}`, 0, 9);
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`C${aisle}`, (laneLeft + laneRight) / 2, toPxZ(33.2));
    ctx.fillText(`C${aisle}`, (laneLeft + laneRight) / 2, toPxZ(-32.2));
  }

  // Exact start/end position numbers under every rack face (Calles 1..5)
  for (const topo of AISLE_SIDE_TOPOLOGY) {
    const fx = getRackFaceWorldX(topo.aisle, topo.side);
    const px = toPxX(fx);
    const topNum =
      topo.side === 'impar'
        ? topo.topToBottom === 'asc'
          ? '1'
          : '47'
        : topo.topToBottom === 'asc'
          ? '2'
          : '48';
    const botNum =
      topo.side === 'impar'
        ? topo.topToBottom === 'asc'
          ? '47'
          : '1'
        : topo.topToBottom === 'asc'
          ? '48'
          : '2';

    ctx.fillStyle = '#0369a1';
    ctx.font = 'bold 16px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(topNum, px, toPxZ(-30.8));
    ctx.fillText(botNum, px, toPxZ(31.8));
  }

  // Dividing wall footprint line between Calle 1 and Calle 0
  const divWallLeft = toPxX(DIVIDING_WALL_X - 0.34);
  const divWallRight = toPxX(DIVIDING_WALL_X + 0.34);
  ctx.fillStyle = '#334155';
  ctx.fillRect(
    divWallLeft,
    toPxZ(DIVIDING_WALL_Z_MIN),
    divWallRight - divWallLeft,
    toPxZ(DIVIDING_WALL_Z_MAX) - toPxZ(DIVIDING_WALL_Z_MIN)
  );

  // Calle 0 driving aisle (aligned to exact Calle 1 length: Z = -29.40 .. +29.40)
  const c0LaneLeft = toPxX(21.75);
  const c0LaneRight = toPxX(26.25);
  const c0LaneTop = toPxZ(-26.8);
  const c0LaneBottom = toPxZ(29.4);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(c0LaneLeft, c0LaneTop, c0LaneRight - c0LaneLeft, c0LaneBottom - c0LaneTop);
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(c0LaneLeft, c0LaneTop, c0LaneRight - c0LaneLeft, c0LaneBottom - c0LaneTop);

  ctx.save();
  ctx.translate((c0LaneLeft + c0LaneRight) / 2, toPxZ(1.3));
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Calle 0', 0, 10);
  ctx.restore();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('C0', (c0LaneLeft + c0LaneRight) / 2, toPxZ(32.8));
  ctx.fillText('C0', (c0LaneLeft + c0LaneRight) / 2, toPxZ(-32.2));

  // Floor-level picking bay cells matching exact pallet orientation & footprint
  const drawPickingBayCell = (
    cx: number,
    cz: number,
    rotY: number,
    posNumber: number,
    scaleX = 1,
    scaleZ = 1
  ) => {
    const isLongAlongX = Math.abs(rotY) > 0.1;
    const worldW = (isLongAlongX ? 2.08 * scaleZ : 1.18 * scaleX) + 0.16;
    const worldD = (isLongAlongX ? 1.18 * scaleX : 2.08 * scaleZ) + 0.16;
    const x0 = toPxX(cx - worldW / 2);
    const x1 = toPxX(cx + worldW / 2);
    const z0 = toPxZ(cz - worldD / 2);
    const z1 = toPxZ(cz + worldD / 2);

    ctx.fillStyle = 'rgba(132, 204, 22, 0.22)';
    ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(x0, z0, x1 - x0, z1 - z0);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 16px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(posNumber), (x0 + x1) / 2, (z0 + z1) / 2);
  };

  for (const cell of CALLE_0_LAYOUT) {
    drawPickingBayCell(
      cell.x,
      cell.z,
      cell.rotY,
      cell.position,
      cell.scaleX ?? 1,
      cell.scaleZ ?? 1
    );
  }

  // Interior Docks staging zone (east of Calle 0, north of Calle PAN)
  const docksX0 = toPxX(DOCKS_X_MIN);
  const docksX1 = toPxX(DOCKS_X_MAX);
  const docksZ0 = toPxZ(DOCKS_Z_MIN);
  const docksZ1 = toPxZ(DOCKS_Z_MAX);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(docksX0, docksZ0, docksX1 - docksX0, docksZ1 - docksZ0);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(docksX0, docksZ0, docksX1 - docksX0, docksZ1 - docksZ0);

  // Staging lane lines leading straight to the east dock bays
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
  ctx.lineWidth = 2;
  for (const dockZ of [-21.0, -12.6, -4.2, 4.2]) {
    const py = toPxZ(dockZ);
    ctx.beginPath();
    ctx.moveTo(docksX0 + 8, py);
    ctx.lineTo(docksX1 - 8, py);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 38px ui-sans-serif, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Docks', (docksX0 + docksX1) / 2, (docksZ0 + docksZ1) / 2);

  // Calle PAN horizontal driving aisles
  const drawPanAisle = (zCenter: number) => {
    const x0 = toPxX(34.4);
    const x1 = toPxX(51.0);
    const z0 = toPxZ(zCenter - 1.5);
    const z1 = toPxZ(zCenter + 1.5);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 3;
    ctx.strokeRect(x0, z0, x1 - x0, z1 - z0);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Calle Pan', (x0 + x1) / 2, (z0 + z1) / 2);
  };

  drawPanAisle(17.88);
  drawPanAisle(25.56);

  for (const cell of CALLE_PAN_LAYOUT) {
    drawPickingBayCell(
      cell.x,
      cell.z,
      cell.rotY,
      cell.position,
      cell.scaleX ?? 1,
      cell.scaleZ ?? 1
    );
  }

  // East Dock Edge & Exterior Truck Apron Markings (right alongside Docks & Calle PAN!)
  const dockWallPx = toPxX(EAST_DOCK_WALL_X);
  ctx.fillStyle = '#334155';
  ctx.fillRect(dockWallPx - 5, toPxZ(EAST_DOCK_Z_MIN), 10, toPxZ(EAST_DOCK_Z_MAX) - toPxZ(EAST_DOCK_Z_MIN));

  // Yellow safety edge stripe along exterior dock threshold
  ctx.fillStyle = '#eab308';
  ctx.fillRect(dockWallPx + 6, toPxZ(EAST_DOCK_Z_MIN), 6, toPxZ(EAST_DOCK_Z_MAX) - toPxZ(EAST_DOCK_Z_MIN));

  // Truck guide lanes perpendicular to each east dock bay
  const laneStartX = toPxX(EAST_DOCK_WALL_X + 0.9);
  const laneEndX = toPxX(68.2);
  EAST_DOCK_BAYS_Z.forEach((bz, idx) => {
    const topGuideZ = toPxZ(bz - 2.0);
    const botGuideZ = toPxZ(bz + 2.0);
    const midZ = toPxZ(bz);

    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(laneStartX, topGuideZ);
    ctx.lineTo(laneEndX, topGuideZ);
    ctx.moveTo(laneStartX, botGuideZ);
    ctx.lineTo(laneEndX, botGuideZ);
    ctx.stroke();

    // Bay number painted in the truck apron (enumeración inversa: DOCK 1 lado sur / Calle PAN → DOCK 7 lado norte)
    const dockNumber = EAST_DOCK_BAYS_Z.length - idx;
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 20px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`DOCK ${dockNumber}`, toPxX(61.0), midZ);
  });

  // Exterior apron title
  ctx.save();
  ctx.translate(toPxX(70.4), toPxZ(0));
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 22px ui-sans-serif, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PLAYA DE DOCKS Y CARGA (LADO CALLE PAN)', 0, 0);
  ctx.restore();

  ctx.textBaseline = 'alphabetic';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createInsulatedPanelTexture(
  maxAnisotropy: number,
  repeatX = 14
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const panelCount = 8;
  const pw = canvas.width / panelCount;
  for (let i = 0; i < panelCount; i++) {
    const x = i * pw;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.25)' : 'rgba(148, 163, 184, 0.12)';
    ctx.fillRect(x, 0, pw, canvas.height);
    ctx.fillStyle = 'rgba(100, 116, 139, 0.42)';
    ctx.fillRect(x, 0, 2, canvas.height);
  }

  ctx.fillStyle = 'rgba(100, 116, 139, 0.3)';
  ctx.fillRect(0, canvas.height * 0.5, canvas.width, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, 1);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function buildDividingWallGroup(
  panelTexture: THREE.CanvasTexture,
  enableShadows: boolean
): THREE.Group {
  const group = new THREE.Group();
  const wallLength = DIVIDING_WALL_Z_MAX - DIVIDING_WALL_Z_MIN;
  const wallCenterZ = (DIVIDING_WALL_Z_MIN + DIVIDING_WALL_Z_MAX) / 2;

  const curbMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    roughness: 0.65,
    metalness: 0.35,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.45,
    metalness: 0.1,
  });
  const panelMat = new THREE.MeshStandardMaterial({
    map: panelTexture,
    color: '#f1f5f9',
    roughness: 0.55,
    metalness: 0.15,
  });
  const steelCapMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.38,
    metalness: 0.65,
  });
  const pilasterMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    roughness: 0.42,
    metalness: 0.55,
  });

  // Concrete & steel impact curb grounded at Y = 0
  const curb = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.36, wallLength), curbMat);
  curb.position.set(DIVIDING_WALL_X, 0.18, wallCenterZ);
  curb.castShadow = enableShadows;
  curb.receiveShadow = enableShadows;
  group.add(curb);

  // Safety yellow guard stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, wallLength), stripeMat);
  stripe.position.set(DIVIDING_WALL_X, 0.38, wallCenterZ);
  group.add(stripe);

  // Insulated dividing wall core (exact same length as Calle 1 rack)
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.38, 5.4, wallLength), panelMat);
  panel.position.set(DIVIDING_WALL_X, 3.13, wallCenterZ);
  panel.castShadow = enableShadows;
  panel.receiveShadow = enableShadows;
  group.add(panel);

  // Top steel coping cap
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, wallLength + 0.12), steelCapMat);
  topCap.position.set(DIVIDING_WALL_X, 5.94, wallCenterZ);
  topCap.castShadow = enableShadows;
  group.add(topCap);

  // Structural steel pilasters along the dividing wall
  const pilasterGeo = new THREE.BoxGeometry(0.48, 5.84, 0.24);
  const pilasterCount = 8;
  for (let i = 0; i < pilasterCount; i++) {
    const t = i / (pilasterCount - 1);
    const pz = DIVIDING_WALL_Z_MIN + 0.4 + t * (wallLength - 0.8);
    const pilaster = new THREE.Mesh(pilasterGeo, pilasterMat);
    pilaster.position.set(DIVIDING_WALL_X, 2.92, pz);
    pilaster.castShadow = enableShadows;
    group.add(pilaster);
  }

  return group;
}

/**
 * Full East-side Dock Wall, Shelters, Levelers, Bumpers, Bollards & Loading Canopy
 * positioned strictly on the EAST side (X = 52.6) right along Docks & Calle PAN.
 */
function buildEastDocksGroup(
  panelTexture: THREE.CanvasTexture,
  enableShadows: boolean
): THREE.Group {
  const group = new THREE.Group();
  const totalZ = EAST_DOCK_Z_MAX - EAST_DOCK_Z_MIN;
  const centerZ = (EAST_DOCK_Z_MIN + EAST_DOCK_Z_MAX) / 2;

  const wallMat = new THREE.MeshStandardMaterial({
    map: panelTexture,
    color: '#e2e8f0',
    roughness: 0.52,
    metalness: 0.18,
  });
  const headerMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.48,
    metalness: 0.28,
  });
  const shelterMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.85,
    metalness: 0.1,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    roughness: 0.42,
    metalness: 0.55,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.48,
    metalness: 0.65,
  });
  const bollardMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.42,
    metalness: 0.25,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    roughness: 0.45,
    metalness: 0.55,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.4,
    metalness: 0.68,
  });
  const accentStripMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    roughness: 0.45,
    metalness: 0.2,
  });

  // Continuous overhead header wall above all 7 east dock portals (Y = 3.5 .. 6.2m)
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.7, totalZ), wallMat);
  lintel.position.set(EAST_DOCK_WALL_X, 4.85, centerZ);
  lintel.castShadow = enableShadows;
  lintel.receiveShadow = enableShadows;
  group.add(lintel);

  // Top fascia trim along east dock facade
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.28, totalZ + 0.2), accentStripMat);
  fascia.position.set(EAST_DOCK_WALL_X, 6.24, centerZ);
  group.add(fascia);

  // Solid wall piers between the 7 dock bay openings (each opening is 3.4m wide along Z)
  const bayHalfW = 1.7;
  const sortedBays = [...EAST_DOCK_BAYS_Z].sort((a, b) => a - b);
  let cursorZ = EAST_DOCK_Z_MIN;
  const pierSegments: Array<[number, number]> = [];
  for (const bz of sortedBays) {
    const segEnd = bz - bayHalfW;
    if (segEnd - cursorZ > 0.2) {
      pierSegments.push([cursorZ, segEnd]);
    }
    cursorZ = bz + bayHalfW;
  }
  if (EAST_DOCK_Z_MAX - cursorZ > 0.2) {
    pierSegments.push([cursorZ, EAST_DOCK_Z_MAX]);
  }

  for (const [z0, z1] of pierSegments) {
    const segLen = z1 - z0;
    const segMid = (z0 + z1) / 2;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.5, segLen), wallMat);
    pier.position.set(EAST_DOCK_WALL_X, 1.75, segMid);
    pier.castShadow = enableShadows;
    pier.receiveShadow = enableShadows;
    group.add(pier);

    const pierCurb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, segLen), steelMat);
    pierCurb.position.set(EAST_DOCK_WALL_X, 0.17, segMid);
    group.add(pierCurb);
  }

  // Shared geometries for the 7 dock bays
  const plateGeo = new THREE.BoxGeometry(1.15, 0.06, 3.1);
  const doorGeo = new THREE.BoxGeometry(0.14, 1.35, 3.25);
  const shelterSideGeo = new THREE.BoxGeometry(0.55, 3.55, 0.34);
  const shelterTopGeo = new THREE.BoxGeometry(0.62, 0.42, 3.9);
  const bumperGeo = new THREE.BoxGeometry(0.28, 0.56, 0.44);
  const bollardGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.0, 10);

  const dockOpenDoorGeo = new THREE.BoxGeometry(0.14, 0.42, 3.25);
  const dockLevelerLipGeo = new THREE.BoxGeometry(0.75, 0.08, 2.35);
  const statusHousingGeo = new THREE.BoxGeometry(0.14, 0.36, 0.16);
  const statusLampGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const dockActiveGreenMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: '#16a34a',
    emissiveIntensity: 0.75,
    roughness: 0.25,
  });
  const dockActiveRedMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 0.75,
    roughness: 0.25,
  });

  for (const bz of sortedBays) {
    const isDock6 = Math.abs(bz - DOCK_6_Z) < 0.05;

    // Interior steel dock leveler plate
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(EAST_DOCK_WALL_X - 0.85, 0.03, bz);
    group.add(plate);

    // Sectional roll-up dock door (Dock 6 fully raised for active loading)
    if (isDock6) {
      const raisedDoor = new THREE.Mesh(dockOpenDoorGeo, doorMat);
      raisedDoor.position.set(EAST_DOCK_WALL_X - 0.06, 3.29, bz);
      group.add(raisedDoor);

      // Extended dock leveler bridge lip leading into the docked trailer
      const lip = new THREE.Mesh(dockLevelerLipGeo, plateMat);
      lip.position.set(EAST_DOCK_WALL_X + 0.06, 0.92, bz);
      lip.rotation.z = 0.24;
      group.add(lip);

      // Exterior & interior dock-lock safety lights for Dock 6
      const extBox = new THREE.Mesh(statusHousingGeo, steelMat);
      extBox.position.set(EAST_DOCK_WALL_X + 0.26, 3.15, bz + 2.15);
      const extLamp = new THREE.Mesh(statusLampGeo, dockActiveRedMat);
      extLamp.position.set(EAST_DOCK_WALL_X + 0.34, 3.22, bz + 2.15);

      const intBox = new THREE.Mesh(statusHousingGeo, steelMat);
      intBox.position.set(EAST_DOCK_WALL_X - 0.26, 3.15, bz + 2.15);
      const intLamp = new THREE.Mesh(statusLampGeo, dockActiveGreenMat);
      intLamp.position.set(EAST_DOCK_WALL_X - 0.34, 3.22, bz + 2.15);
      group.add(extBox, extLamp, intBox, intLamp);
    } else {
      const door = new THREE.Mesh(doorGeo, doorMat);
      door.position.set(EAST_DOCK_WALL_X - 0.06, 2.82, bz);
      group.add(door);
    }

    // Exterior black rubber dock shelter (left, right, top cushions)
    const shL = new THREE.Mesh(shelterSideGeo, shelterMat);
    shL.position.set(EAST_DOCK_WALL_X + 0.38, 1.78, bz - 1.78);
    shL.castShadow = enableShadows;
    const shR = new THREE.Mesh(shelterSideGeo, shelterMat);
    shR.position.set(EAST_DOCK_WALL_X + 0.38, 1.78, bz + 1.78);
    shR.castShadow = enableShadows;
    const shT = new THREE.Mesh(shelterTopGeo, shelterMat);
    shT.position.set(EAST_DOCK_WALL_X + 0.4, 3.65, bz);
    shT.castShadow = enableShadows;
    group.add(shL, shR, shT);

    // Dual rubber truck bumpers below shelter
    const b1 = new THREE.Mesh(bumperGeo, shelterMat);
    b1.position.set(EAST_DOCK_WALL_X + 0.42, 0.45, bz - 1.35);
    const b2 = new THREE.Mesh(bumperGeo, shelterMat);
    b2.position.set(EAST_DOCK_WALL_X + 0.42, 0.45, bz + 1.35);
    group.add(b1, b2);

    // Yellow safety bollards framing the exterior dock entrance
    const p1 = new THREE.Mesh(bollardGeo, bollardMat);
    p1.position.set(EAST_DOCK_WALL_X + 0.65, 0.5, bz - 2.02);
    const p2 = new THREE.Mesh(bollardGeo, bollardMat);
    p2.position.set(EAST_DOCK_WALL_X + 0.65, 0.5, bz + 2.02);
    group.add(p1, p2);
  }

  // Cantilevered East Loading Canopy ("Alero de Docks") extending 6.2m east over the truck bays
  const canopyWidth = 6.2;
  const canopyCenterX = EAST_DOCK_WALL_X + canopyWidth / 2;
  const canopyDeck = new THREE.Mesh(
    new THREE.BoxGeometry(canopyWidth, 0.2, totalZ + 0.4),
    canopyMat
  );
  canopyDeck.position.set(canopyCenterX, 5.45, centerZ);
  canopyDeck.rotation.z = -0.04; // Slight rainwater drainage slope eastward
  canopyDeck.castShadow = enableShadows;
  canopyDeck.receiveShadow = enableShadows;
  group.add(canopyDeck);

  // Canopy front gutter beam
  const canopyEdge = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.36, totalZ + 0.45),
    headerMat
  );
  canopyEdge.position.set(EAST_DOCK_WALL_X + canopyWidth, 5.32, centerZ);
  group.add(canopyEdge);

  // Structural canopy support columns with yellow safety bases (aligned on piers between the 7 docks)
  const colPositionsZ = [-30.6, -21.0, -4.2, 4.2, 21.0, 30.6];
  const colGeo = new THREE.BoxGeometry(0.26, 5.32, 0.26);
  const colGuardGeo = new THREE.BoxGeometry(0.36, 1.05, 0.36);
  const strutGeo = new THREE.BoxGeometry(canopyWidth - 0.3, 0.24, 0.2);

  for (const cz of colPositionsZ) {
    const col = new THREE.Mesh(colGeo, steelMat);
    col.position.set(EAST_DOCK_WALL_X + canopyWidth - 0.35, 2.66, cz);
    col.castShadow = enableShadows;
    group.add(col);

    const guard = new THREE.Mesh(colGuardGeo, bollardMat);
    guard.position.set(EAST_DOCK_WALL_X + canopyWidth - 0.35, 0.525, cz);
    group.add(guard);

    const strut = new THREE.Mesh(strutGeo, steelMat);
    strut.position.set(canopyCenterX, 5.2, cz);
    group.add(strut);
  }

  return group;
}

function createReeferTrailerLiveryTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  // Gloss white insulated composite side wall
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle vertical thermal panel seams
  ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
  const panelCount = 12;
  for (let i = 1; i < panelCount; i++) {
    ctx.fillRect((canvas.width / panelCount) * i, 14, 2, canvas.height - 28);
  }

  // Lower cold-chain corporate navy & sky accent stripes
  ctx.fillStyle = '#0369a1';
  ctx.fillRect(0, canvas.height - 76, canvas.width, 32);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, canvas.height - 44, canvas.width, 10);

  // Conspicuity reflective safety strip along bottom sill (red/white alternating)
  for (let x = 22; x < canvas.width - 24; x += 48) {
    ctx.fillStyle = (x / 48) % 2 === 0 ? '#dc2626' : '#e2e8f0';
    ctx.fillRect(x, canvas.height - 22, 24, 9);
  }

  // Top brushed aluminum header line
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, canvas.width, 14);

  // Cold-chain snowflake emblem circle
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.arc(130, 128, 46, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let a = 0; a < 3; a++) {
    const rad = (a * Math.PI) / 3;
    ctx.beginPath();
    ctx.moveTo(130 - Math.cos(rad) * 28, 128 - Math.sin(rad) * 28);
    ctx.lineTo(130 + Math.cos(rad) * 28, 128 + Math.sin(rad) * 28);
    ctx.stroke();
  }

  // Branding typography
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 54px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CDR · REFRIGERADOS', 202, 114);

  ctx.fillStyle = '#0369a1';
  ctx.font = 'bold 26px ui-monospace, monospace';
  ctx.fillText('TRANSPORTE TÉRMICO  0°C / +4°C  ·  DOCK 6', 204, 166);

  // Subtle rear badge
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText('CADENA DE FRÍO CONTROLADA', canvas.width - 36, canvas.height - 60);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createTruckContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Soft rounded shadow footprint under semi-trailer + tractor
  const grad = ctx.createRadialGradient(256, 80, 24, 256, 80, 248);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.72)');
  grad.addColorStop(0.65, 'rgba(15, 23, 42, 0.45)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Composite multi-part refrigerated articulated semi-truck docked rear-first
 * against Dock 6 (rear face at local X = 0, front bumper extending toward +X).
 */
function buildDockedReeferTruckGroup(
  maxAnisotropy: number,
  enableShadows: boolean
): { group: THREE.Group; textures: THREE.Texture[] } {
  const group = new THREE.Group();
  const liveryTexture = createReeferTrailerLiveryTexture(maxAnisotropy);
  const contactShadowTexture = createTruckContactShadowTexture();

  // Grounding contact shadow plane beneath trailer & tractor
  const shadowGeo = new THREE.PlaneGeometry(15.2, 3.6);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTexture,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.set(7.1, 0.025, 0);
  group.add(shadowPlane);

  // Shared PBR material palette with >= 0.25 roughness/metalness contrast across adjacent parts
  const trailerWhiteMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.36,
    metalness: 0.06,
  });
  const trailerSideMat = new THREE.MeshStandardMaterial({
    map: liveryTexture,
    roughness: 0.34,
    metalness: 0.08,
  });
  const trailerRearMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.5,
    metalness: 0.15,
  });
  const brushedAluminumMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.24,
    metalness: 0.86,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.14,
    metalness: 0.94,
  });
  const chassisSteelMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.58,
    metalness: 0.62,
  });
  const darkPolymerMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.78,
    metalness: 0.12,
  });
  const rubberTireMat = new THREE.MeshStandardMaterial({
    color: '#171717',
    roughness: 0.92,
    metalness: 0.02,
  });
  const cabBlueMat = new THREE.MeshPhysicalMaterial({
    color: '#0369a1',
    roughness: 0.28,
    metalness: 0.32,
    clearcoat: 0.85,
    clearcoatRoughness: 0.16,
  });
  const cabGlassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.08,
    metalness: 0.72,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fef9c3',
    emissive: '#fde68a',
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });
  const amberLightMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#d97706',
    emissiveIntensity: 0.65,
    roughness: 0.28,
  });
  const redBrakeMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    emissive: '#b91c1c',
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  const chockYellowMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.45,
    metalness: 0.12,
  });
  const reeferAccentMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    roughness: 0.38,
    metalness: 0.22,
  });
  const greenLedMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: '#16a34a',
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });

  // ---------------------------------------------------------------------------
  // 1. REFRIGERATED SEMI-TRAILER (X = 0.00 .. 10.40m, Y = 1.18 .. 3.82m, W = 2.52m)
  // ---------------------------------------------------------------------------
  const trailerLen = 10.4;
  const trailerH = 2.64;
  const trailerW = 2.52;
  const trailerBottomY = 1.18;

  const trailerBody = new THREE.Mesh(
    new THREE.BoxGeometry(trailerLen, trailerH, trailerW),
    [
      trailerWhiteMat, // +X front
      trailerRearMat, // -X rear (seated in Dock 6 shelter)
      trailerWhiteMat, // +Y roof
      chassisSteelMat, // -Y underside
      trailerSideMat, // +Z right side (livery)
      trailerSideMat, // -Z left side (livery)
    ]
  );
  trailerBody.position.set(trailerLen / 2, trailerBottomY + trailerH / 2, 0);
  trailerBody.castShadow = enableShadows;
  trailerBody.receiveShadow = enableShadows;
  group.add(trailerBody);

  // Extruded aluminum top & bottom side edge rails
  const topRailGeo = new THREE.BoxGeometry(trailerLen + 0.04, 0.1, 0.08);
  const botRailGeo = new THREE.BoxGeometry(trailerLen + 0.04, 0.12, 0.08);
  for (const side of [-1, 1]) {
    const topRail = new THREE.Mesh(topRailGeo, brushedAluminumMat);
    topRail.position.set(trailerLen / 2, trailerBottomY + trailerH - 0.04, side * (trailerW / 2 + 0.01));
    const botRail = new THREE.Mesh(botRailGeo, brushedAluminumMat);
    botRail.position.set(trailerLen / 2, trailerBottomY + 0.05, side * (trailerW / 2 + 0.01));
    group.add(topRail, botRail);
  }

  // Front vertical brushed-aluminum corner pillars
  const cornerPostGeo = new THREE.BoxGeometry(0.14, trailerH + 0.02, 0.14);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(cornerPostGeo, brushedAluminumMat);
    post.position.set(trailerLen - 0.04, trailerBottomY + trailerH / 2, side * (trailerW / 2 - 0.03));
    group.add(post);
  }

  // Front-mounted Refrigeration Cooling Unit (Thermo-King / Carrier profile)
  const reeferUnit = new THREE.Group();
  reeferUnit.position.set(trailerLen + 0.27, 3.08, 0);
  const reeferCasing = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.18, 1.88), trailerWhiteMat);
  reeferCasing.castShadow = enableShadows;
  const reeferGrille = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 1.48), darkPolymerMat);
  reeferGrille.position.set(0.25, 0.08, 0);
  const reeferBand = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 1.9), reeferAccentMat);
  reeferBand.position.set(0, -0.44, 0);
  const reeferStatusLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.12), greenLedMat);
  reeferStatusLed.position.set(0.26, -0.44, 0.72);
  reeferUnit.add(reeferCasing, reeferGrille, reeferBand, reeferStatusLed);
  group.add(reeferUnit);

  // Trailer longitudinal steel chassis frame rails
  const frameRailGeo = new THREE.BoxGeometry(9.9, 0.24, 0.14);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(frameRailGeo, chassisSteelMat);
    rail.position.set(5.15, 1.06, side * 0.62);
    group.add(rail);
  }

  // Side cyclist underrun protection guards (aluminum rails between landing gear & bogie)
  const sideGuardGeo = new THREE.BoxGeometry(2.55, 0.12, 0.06);
  const guardPostGeo = new THREE.BoxGeometry(0.08, 0.56, 0.08);
  for (const side of [-1, 1]) {
    const sgTop = new THREE.Mesh(sideGuardGeo, brushedAluminumMat);
    sgTop.position.set(5.9, 0.76, side * 1.18);
    const sgBot = new THREE.Mesh(sideGuardGeo, brushedAluminumMat);
    sgBot.position.set(5.9, 0.52, side * 1.18);
    const gp1 = new THREE.Mesh(guardPostGeo, chassisSteelMat);
    gp1.position.set(4.95, 0.82, side * 1.14);
    const gp2 = new THREE.Mesh(guardPostGeo, chassisSteelMat);
    gp2.position.set(6.85, 0.82, side * 1.14);
    group.add(sgTop, sgBot, gp1, gp2);
  }

  // Retractable landing gear legs + cross-brace (slightly lifted while coupled)
  const legGeo = new THREE.BoxGeometry(0.16, 0.88, 0.16);
  const footGeo = new THREE.BoxGeometry(0.32, 0.07, 0.28);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, chassisSteelMat);
    leg.position.set(7.55, 0.66, side * 0.88);
    const foot = new THREE.Mesh(footGeo, chassisSteelMat);
    foot.position.set(7.55, 0.21, side * 0.88);
    group.add(leg, foot);
  }
  const legBrace = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.76), chassisSteelMat);
  legBrace.position.set(7.55, 0.52, 0);
  group.add(legBrace);

  // Trailer mudflaps behind rear axle
  const mudflapGeo = new THREE.BoxGeometry(0.05, 0.52, 0.56);
  for (const side of [-1, 1]) {
    const flap = new THREE.Mesh(mudflapGeo, darkPolymerMat);
    flap.position.set(0.76, 0.42, side * 0.92);
    group.add(flap);
  }

  // Shared wheel assembly builder (grounded precisely at Y = 0 with radius 0.50m)
  const tireRadius = 0.5;
  const tireGeo = new THREE.CylinderGeometry(tireRadius, tireRadius, 0.27, 20);
  tireGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.29, 16);
  rimGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.33, 12);
  hubGeo.rotateX(Math.PI / 2);
  const axleTubeGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.86, 10);
  axleTubeGeo.rotateX(Math.PI / 2);

  const addAxle = (axleX: number, dual: boolean) => {
    const axleTube = new THREE.Mesh(axleTubeGeo, chassisSteelMat);
    axleTube.position.set(axleX, tireRadius, 0);
    group.add(axleTube);

    const zOffsets = dual ? [-1.06, -0.77, 0.77, 1.06] : [-1.06, 1.06];
    for (const wz of zOffsets) {
      const tire = new THREE.Mesh(tireGeo, rubberTireMat);
      tire.position.set(axleX, tireRadius, wz);
      tire.castShadow = enableShadows;
      group.add(tire);

      const isOuter = Math.abs(wz) > 0.9;
      if (isOuter) {
        const rim = new THREE.Mesh(rimGeo, brushedAluminumMat);
        rim.position.set(axleX, tireRadius, wz);
        const hub = new THREE.Mesh(hubGeo, chassisSteelMat);
        hub.position.set(axleX, tireRadius, wz);
        group.add(rim, hub);
      }
    }
  };

  // Triple-axle trailer bogie
  addAxle(1.45, true);
  addAxle(2.68, true);
  addAxle(3.91, true);

  // Yellow safety wheel chocks placed flush on the concrete apron against front trailer axle
  const chockShape = new THREE.Shape();
  chockShape.moveTo(0, 0);
  chockShape.lineTo(0.32, 0);
  chockShape.lineTo(0.05, 0.22);
  chockShape.lineTo(0, 0.22);
  chockShape.closePath();
  const chockGeo = new THREE.ExtrudeGeometry(chockShape, { depth: 0.24, bevelEnabled: false });
  chockGeo.translate(0, 0, -0.12);
  for (const side of [-1, 1]) {
    const chock = new THREE.Mesh(chockGeo, chockYellowMat);
    chock.position.set(4.42, 0.005, side * 1.06);
    group.add(chock);
  }

  // ---------------------------------------------------------------------------
  // 2. ARTICULATED TRACTOR UNIT (CAB-OVER-ENGINE, X = 9.35 .. 14.22m)
  // ---------------------------------------------------------------------------
  // Tractor ladder chassis & fifth-wheel turntable
  const tractorFrameGeo = new THREE.BoxGeometry(4.75, 0.24, 0.14);
  for (const side of [-1, 1]) {
    const tf = new THREE.Mesh(tractorFrameGeo, chassisSteelMat);
    tf.position.set(11.72, 0.88, side * 0.48);
    group.add(tf);
  }
  const fifthWheel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.48, 0.12, 16),
    chassisSteelMat
  );
  fifthWheel.position.set(10.0, 1.09, 0);
  group.add(fifthWheel);

  // Tractor catwalk deck behind cab
  const catwalk = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 1.65), brushedAluminumMat);
  catwalk.position.set(10.62, 1.02, 0);
  group.add(catwalk);

  // Coiled pneumatic air hoses (red & yellow) coupling cab to trailer
  const redCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(11.16, 2.05, -0.32),
    new THREE.Vector3(10.82, 1.62, -0.38),
    new THREE.Vector3(10.42, 1.88, -0.25),
  ]);
  const yellowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(11.16, 2.05, 0.32),
    new THREE.Vector3(10.82, 1.56, 0.36),
    new THREE.Vector3(10.42, 1.88, 0.25),
  ]);
  group.add(
    new THREE.Mesh(new THREE.TubeGeometry(redCurve, 14, 0.03, 6, false), redBrakeMat),
    new THREE.Mesh(new THREE.TubeGeometry(yellowCurve, 14, 0.03, 6, false), chockYellowMat)
  );

  // Tractor drive axle & front steer axle
  addAxle(10.15, true);
  addAxle(13.05, false);

  // Molded rear drive fenders over tractor drive axle
  const driveFenderGeo = new THREE.BoxGeometry(1.22, 0.1, 0.66);
  for (const side of [-1, 1]) {
    const df = new THREE.Mesh(driveFenderGeo, darkPolymerMat);
    df.position.set(10.15, 1.09, side * 0.92);
    group.add(df);
  }

  // Dual brushed-aluminum cylindrical diesel fuel tanks
  const tankGeo = new THREE.CylinderGeometry(0.28, 0.28, 1.48, 16);
  tankGeo.rotateZ(Math.PI / 2);
  const strapGeo = new THREE.CylinderGeometry(0.295, 0.295, 0.07, 16);
  strapGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    const tank = new THREE.Mesh(tankGeo, brushedAluminumMat);
    tank.position.set(11.6, 0.64, side * 0.92);
    tank.castShadow = enableShadows;
    const s1 = new THREE.Mesh(strapGeo, darkPolymerMat);
    s1.position.set(11.2, 0.64, side * 0.92);
    const s2 = new THREE.Mesh(strapGeo, darkPolymerMat);
    s2.position.set(12.0, 0.64, side * 0.92);
    group.add(tank, s1, s2);
  }

  // Contoured Cab-Over-Engine main cabin shell (beveled ExtrudeGeometry side profile)
  const cabWidth = 2.38;
  const cabProfile = new THREE.Shape();
  cabProfile.moveTo(11.22, 1.04);
  cabProfile.lineTo(14.08, 1.04);
  cabProfile.lineTo(14.12, 2.04); // Lower nose
  cabProfile.lineTo(13.9, 3.16); // Aerodynamic sloped windshield
  cabProfile.lineTo(13.68, 3.36); // Rounded roof brow
  cabProfile.lineTo(11.28, 3.36); // Flat roof line
  cabProfile.lineTo(11.22, 3.24);
  cabProfile.closePath();

  const cabGeo = new THREE.ExtrudeGeometry(cabProfile, {
    depth: cabWidth,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  cabGeo.translate(0, 0, -cabWidth / 2);
  const cabMesh = new THREE.Mesh(cabGeo, cabBlueMat);
  cabMesh.castShadow = enableShadows;
  cabMesh.receiveShadow = enableShadows;
  group.add(cabMesh);

  // Sculpted white roof aerodynamic wind deflector fairing bridging cab roof to trailer roof
  const fairingProfile = new THREE.Shape();
  fairingProfile.moveTo(11.26, 3.38);
  fairingProfile.lineTo(13.38, 3.38);
  fairingProfile.quadraticCurveTo(12.45, 3.74, 11.26, 3.84);
  fairingProfile.closePath();

  const fairingGeo = new THREE.ExtrudeGeometry(fairingProfile, {
    depth: 2.18,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  fairingGeo.translate(0, 0, -1.09);
  const fairingMesh = new THREE.Mesh(fairingGeo, trailerWhiteMat);
  fairingMesh.castShadow = enableShadows;
  group.add(fairingMesh);

  // Panoramic smoked windshield glass (aligned to the cab front slope)
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.02, 2.16), cabGlassMat);
  windshield.position.set(14.03, 2.6, 0);
  windshield.rotation.z = 0.195;
  group.add(windshield);

  // Side cab door windows & recessed boarding step boxes
  const sideWinGeo = new THREE.BoxGeometry(1.18, 0.84, 0.06);
  const stepBoxGeo = new THREE.BoxGeometry(0.68, 0.42, 0.2);
  const archGeo = new THREE.BoxGeometry(1.18, 0.2, 0.24);
  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(sideWinGeo, cabGlassMat);
    sw.position.set(13.12, 2.58, side * (cabWidth / 2 + 0.035));
    const step = new THREE.Mesh(stepBoxGeo, darkPolymerMat);
    step.position.set(13.52, 0.86, side * (cabWidth / 2 - 0.03));
    const arch = new THREE.Mesh(archGeo, darkPolymerMat);
    arch.position.set(13.05, 1.04, side * 1.13);
    group.add(sw, step, arch);
  }

  // Front radiator grille + chrome horizontal slats + badge
  const grilleBase = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.84, 1.74), darkPolymerMat);
  grilleBase.position.set(14.15, 1.54, 0);
  group.add(grilleBase);

  const slatGeo = new THREE.BoxGeometry(0.05, 0.055, 1.62);
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(slatGeo, brushedAluminumMat);
    slat.position.set(14.19, 1.24 + i * 0.19, 0);
    group.add(slat);
  }
  const frontEmblem = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.36), chromeMat);
  frontEmblem.position.set(14.2, 1.98, 0);
  group.add(frontEmblem);

  // Heavy front bumper + LED headlights + amber turn signals + license plate
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 2.48), darkPolymerMat);
  frontBumper.position.set(14.08, 0.74, 0);
  frontBumper.castShadow = enableShadows;
  group.add(frontBumper);

  const headGeo = new THREE.BoxGeometry(0.07, 0.18, 0.34);
  const turnGeo = new THREE.BoxGeometry(0.07, 0.18, 0.14);
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(headGeo, headlightMat);
    hl.position.set(14.24, 0.78, side * 0.88);
    const tl = new THREE.Mesh(turnGeo, amberLightMat);
    tl.position.set(14.24, 0.78, side * 1.14);
    group.add(hl, tl);
  }
  const plateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.44), trailerWhiteMat);
  plateMesh.position.set(14.25, 0.68, 0);
  group.add(plateMesh);

  // External sun visor + 5 amber roof clearance lights
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 2.24), darkPolymerMat);
  visor.position.set(13.98, 3.22, 0);
  visor.rotation.z = -0.22;
  group.add(visor);

  const markerGeo = new THREE.BoxGeometry(0.06, 0.06, 0.1);
  for (const mz of [-0.95, -0.45, 0, 0.45, 0.95]) {
    const marker = new THREE.Mesh(markerGeo, amberLightMat);
    marker.position.set(14.08, 3.28, mz);
    group.add(marker);
  }

  // Dual side wing mirrors on tubular brackets
  const mirrorHousingGeo = new THREE.BoxGeometry(0.12, 0.56, 0.18);
  const mirrorArmGeo = new THREE.BoxGeometry(0.06, 0.05, 0.34);
  for (const side of [-1, 1]) {
    const housing = new THREE.Mesh(mirrorHousingGeo, darkPolymerMat);
    housing.position.set(13.78, 2.48, side * 1.42);
    const topArm = new THREE.Mesh(mirrorArmGeo, darkPolymerMat);
    topArm.position.set(13.72, 2.74, side * 1.28);
    const botArm = new THREE.Mesh(mirrorArmGeo, darkPolymerMat);
    botArm.position.set(13.72, 2.22, side * 1.28);
    group.add(housing, topArm, botArm);
  }

  // Vertical chrome exhaust stack behind cab right corner
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 2.4, 12), chromeMat);
  exhaust.position.set(11.08, 2.15, 0.98);
  group.add(exhaust);

  // Place rear face flush against Dock 6 rubber bumpers & shelter (X = 53.16, Z = -16.8)
  group.position.set(EAST_DOCK_WALL_X + 0.56, 0, DOCK_6_Z);

  return { group, textures: [liveryTexture, contactShadowTexture] };
}

function buildPickingRouteGroup(): THREE.Group {
  const group = new THREE.Group();
  const routeY = 0.24;

  const ribbonMat = new THREE.MeshStandardMaterial({
    color: '#059669',
    emissive: '#047857',
    emissiveIntensity: 0.3,
    roughness: 0.4,
    metalness: 0.15,
  });
  const arrowMat = new THREE.MeshStandardMaterial({
    color: '#10b981',
    emissive: '#059669',
    emissiveIntensity: 0.4,
    roughness: 0.35,
    metalness: 0.2,
  });
  const startMat = new THREE.MeshStandardMaterial({
    color: '#16a34a',
    emissive: '#15803d',
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.2,
  });
  const endMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    emissive: '#0369a1',
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.2,
  });

  const jointGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12);
  const coneGeo = new THREE.ConeGeometry(0.36, 0.95, 4);
  coneGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < PICKING_ROUTE_WAYPOINTS.length - 1; i++) {
    const a = PICKING_ROUTE_WAYPOINTS[i];
    const b = PICKING_ROUTE_WAYPOINTS[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    const segGeo = new THREE.BoxGeometry(0.24, 0.08, len);
    const seg = new THREE.Mesh(segGeo, ribbonMat);
    seg.position.set((a.x + b.x) / 2, routeY, (a.z + b.z) / 2);
    seg.rotation.y = Math.atan2(dx, dz);
    group.add(seg);

    const joint = new THREE.Mesh(jointGeo, ribbonMat);
    joint.position.set(a.x, routeY, a.z);
    group.add(joint);

    const arrowSteps = len >= 36 ? [0.22, 0.5, 0.78] : len >= 10 ? [0.5] : [];
    const yaw = Math.atan2(dx, dz);
    for (const t of arrowSteps) {
      const cone = new THREE.Mesh(coneGeo, arrowMat);
      cone.position.set(a.x + dx * t, routeY + 0.14, a.z + dz * t);
      cone.rotation.y = yaw;
      group.add(cone);
    }
  }

  // Start beacon at Calle 3 pos 47
  const startPt = PICKING_ROUTE_WAYPOINTS[0];
  const startBase = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.22, 20), startMat);
  startBase.position.set(startPt.x, 0.12, startPt.z);
  const startPost = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.9, 12), startMat);
  startPost.position.set(startPt.x, 1.05, startPt.z);
  const startOrb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 14), startMat);
  startOrb.position.set(startPt.x, 2.08, startPt.z);
  group.add(startBase, startPost, startOrb);

  // Finish beacon at Calle PAN 31 (next to Docks)
  const endPt = PICKING_ROUTE_WAYPOINTS[PICKING_ROUTE_WAYPOINTS.length - 1];
  const endBase = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.22, 20), endMat);
  endBase.position.set(endPt.x, 0.12, endPt.z);
  const endPost = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.9, 12), endMat);
  endPost.position.set(endPt.x, 1.05, endPt.z);
  const endOrb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 14), endMat);
  endOrb.position.set(endPt.x, 2.08, endPt.z);
  group.add(endBase, endPost, endOrb);

  return group;
}

function buildReachForkliftGroup(): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    roughness: 0.4,
    metalness: 0.25,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.7,
    metalness: 0.3,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.35,
    metalness: 0.75,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#d97706',
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.62, 1.85), bodyMat);
  chassis.position.set(0, 0.48, 0);
  chassis.castShadow = true;
  group.add(chassis);

  const cw = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.72, 0.52), darkMat);
  cw.position.set(0, 0.58, -0.76);
  cw.castShadow = true;
  group.add(cw);

  const postGeo = new THREE.BoxGeometry(0.08, 1.45, 0.08);
  const offsets: Array<[number, number]> = [
    [-0.46, -0.52],
    [0.46, -0.52],
    [-0.46, 0.44],
    [0.46, 0.44],
  ];
  for (const [px, pz] of offsets) {
    const post = new THREE.Mesh(postGeo, darkMat);
    post.position.set(px, 1.48, pz);
    group.add(post);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.08, 1.1), darkMat);
  roof.position.set(0, 2.22, -0.04);
  group.add(roof);

  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.14, 12), amberMat);
  beacon.position.set(0, 2.33, -0.42);
  group.add(beacon);

  const mastGeo = new THREE.BoxGeometry(0.11, 3.6, 0.14);
  const mastL = new THREE.Mesh(mastGeo, steelMat);
  mastL.position.set(-0.32, 1.95, 1.0);
  const mastR = new THREE.Mesh(mastGeo, steelMat);
  mastR.position.set(0.32, 1.95, 1.0);
  group.add(mastL, mastR);

  const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.46, 0.08), darkMat);
  carriage.position.set(0, 0.58, 1.09);
  group.add(carriage);

  const forkGeo = new THREE.BoxGeometry(0.12, 0.05, 1.1);
  const forkL = new THREE.Mesh(forkGeo, steelMat);
  forkL.position.set(-0.25, 0.25, 1.64);
  const forkR = new THREE.Mesh(forkGeo, steelMat);
  forkR.position.set(0.25, 0.25, 1.64);
  group.add(forkL, forkR);

  const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.18, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelPos: Array<[number, number]> = [
    [-0.54, 0.62],
    [0.54, 0.62],
    [-0.5, -0.66],
    [0.5, -0.66],
  ];
  for (const [wx, wz] of wheelPos) {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.position.set(wx, 0.22, wz);
    group.add(w);
  }

  return group;
}

export const Warehouse3DView: React.FC<Warehouse3DViewProps> = ({
  skus = [],
  tasks = [],
  blockedSlotIds = [],
  preparedDispatchSlots = [],
  storageBufferUcs = [],
  focusDockBufferNonce = 0,
  onToggleBlockedSlot,
  onSelectSku,
  onOpenSkuList,
  standalone = false,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [colorMode, setColorMode] = useState<ColorMode>('sectors');
  const [dockTab, setDockTab] = useState<DockTab>(standalone ? 'views' : 'racks');
  const [aisleFilter, setAisleFilter] = useState<number | 'PAN' | 'ALL'>('ALL');
  const [onlyBlocked, setOnlyBlocked] = useState(false);
  const [onlyPrepared, setOnlyPrepared] = useState(false);
  const [showBufferDock, setShowBufferDock] = useState(true);
  const [showPickingRoute, setShowPickingRoute] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [hoveredSlotId, setHoveredSlotId] = useState<string | null>(null);
  const [selectedBufferUcId, setSelectedBufferUcId] = useState<string | null>(null);
  const [hoveredBufferUcId, setHoveredBufferUcId] = useState<string | null>(null);
  const [selectedFflSectorCode, setSelectedFflSectorCode] = useState<string | null>(null);
  const [hoveredFflSectorCode, setHoveredFflSectorCode] = useState<string | null>(null);
  const [fflSectorNames, setFflSectorNames] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem(FFL_SECTOR_NAMES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return {};
  });
  const [fflZoneOverrides, setFflZoneOverrides] = useState<Record<string, FflFacilityZone>>(() => {
    try {
      const raw = localStorage.getItem(FFL_SECTOR_ZONES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return {};
  });
  const [isolatedPartId, setIsolatedPartId] = useState<WarehousePartId | null>(null);
  const [visibleParts, setVisibleParts] = useState<Record<WarehousePartId, boolean>>({
    ffl_annex: true,
    racks: true,
    calle0_pan: true,
    docks_east: true,
    dividing_wall: true,
  });
  const [webglError, setWebglError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFallbackFullscreen, setIsFallbackFullscreen] = useState(false);
  const [walkMode, setWalkMode] = useState(false);
  const [activeWalkStart, setActiveWalkStart] = useState<WalkStartPointId>('C1');
  const [walkLocationLabel, setWalkLocationLabel] = useState('Calle 1 · Pos. ~47');

  useEffect(() => {
    try {
      localStorage.setItem(FFL_SECTOR_NAMES_STORAGE_KEY, JSON.stringify(fflSectorNames));
    } catch {
      // Ignore storage errors
    }
  }, [fflSectorNames]);

  useEffect(() => {
    try {
      localStorage.setItem(FFL_SECTOR_ZONES_STORAGE_KEY, JSON.stringify(fflZoneOverrides));
    } catch {
      // Ignore storage errors
    }
  }, [fflZoneOverrides]);

  const bufferSummary = useMemo(
    () => summarizeStorageBufferUcs(storageBufferUcs),
    [storageBufferUcs]
  );

  const sortedBufferUcs = useMemo(
    () =>
      [...storageBufferUcs].sort((a, b) => {
        if (b.ageDays !== a.ageDays) return b.ageDays - a.ageDays;
        return b.totalQty - a.totalQty;
      }),
    [storageBufferUcs]
  );

  const bufferUcById = useMemo(
    () => new Map(sortedBufferUcs.map((u) => [u.id, u])),
    [sortedBufferUcs]
  );

  const slots = useMemo(() => buildWarehouseSlots(), []);
  const slotIdSet = useMemo(() => new Set(slots.map((s) => s.id)), [slots]);
  const layoutStats = useMemo(() => getWarehouseLayoutStats(), []);
  const blockedSet = useMemo(() => new Set(blockedSlotIds), [blockedSlotIds]);

  const fullscreenActive = isFullscreen || isFallbackFullscreen;

  useEffect(() => {
    const onFsChange = () => {
      const active = document.fullscreenElement === stageRef.current;
      setIsFullscreen(active);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFallbackFullscreen) {
        setIsFallbackFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFallbackFullscreen]);

  const toggleFullscreen = async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        setIsFullscreen(false);
      }
      return;
    }
    if (isFallbackFullscreen) {
      setIsFallbackFullscreen(false);
      return;
    }
    const el = stageRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Fallback for sandboxed iframes
      }
    }
    setIsFallbackFullscreen(true);
  };

  const exitFullscreenIfActive = async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore
      }
    }
    setIsFallbackFullscreen(false);
  };

  const slotMappings = useMemo(() => {
    const taskMap = new Map(tasks.map((t) => [t.sku.id.toUpperCase(), t]));
    const bySlot = new Map<
      string,
      Array<{
        sku: SkuItem;
        slotQty: number;
        availableQty: number;
        reservedPurchaseQty: number;
      }>
    >();
    const pickingSlotsMapped = new Set<string>();
    const storageSlotsMapped = new Set<string>();
    const pickingSkuIdsSet = new Set<string>();
    const storageSkuIdsSet = new Set<string>();

    const pushEntry = (
      slotId: string,
      entry: {
        sku: SkuItem;
        slotQty: number;
        availableQty: number;
        reservedPurchaseQty: number;
      },
      role: 'picking' | 'storage'
    ) => {
      const list = bySlot.get(slotId) || [];
      const existing = list.find((e) => e.sku.id === entry.sku.id);
      if (existing) {
        existing.slotQty += entry.slotQty;
        existing.availableQty += entry.availableQty;
        existing.reservedPurchaseQty += entry.reservedPurchaseQty;
      } else {
        list.push(entry);
      }
      bySlot.set(slotId, list);
      if (role === 'picking') {
        pickingSlotsMapped.add(slotId);
        pickingSkuIdsSet.add(entry.sku.id);
      } else {
        storageSlotsMapped.add(slotId);
        storageSkuIdsSet.add(entry.sku.id);
      }
    };

    const isValid3DSlot = (parsed: ReturnType<typeof parseWarehousePosition>): boolean =>
      Boolean(
        parsed &&
          slotIdSet.has(parsed.canonicalCode) &&
          (parsed.aisleKey === 'PAN' ||
            parsed.aisleNum === 0 ||
            (parsed.aisleNum !== null && parsed.aisleNum >= 1 && parsed.aisleNum <= 5))
      );

    for (const sku of skus) {
      if (sku.stockPositions !== undefined) {
        for (const sp of sku.stockPositions) {
          if (sp.qty <= 0) continue;
          const parsed = parseWarehousePosition(sp.slot);
          if (parsed && isValid3DSlot(parsed)) {
            pushEntry(
              parsed.canonicalCode,
              {
                sku,
                slotQty: sp.qty,
                availableQty: sp.availableQty,
                reservedPurchaseQty: sp.reservedPurchaseQty,
              },
              parsed.role
            );
          }
        }
        continue;
      }

      if (sku.stockPicking > 0) {
        const pParsed = parseWarehousePosition(sku.pickingSlot);
        if (pParsed && isValid3DSlot(pParsed)) {
          pushEntry(
            pParsed.canonicalCode,
            {
              sku,
              slotQty: sku.stockPicking,
              availableQty: sku.stockPicking,
              reservedPurchaseQty: 0,
            },
            pParsed.role
          );
        }
      }

      if (sku.stockReserve > 0) {
        const rParsed = parseWarehousePosition(sku.reserveSlot);
        if (rParsed && isValid3DSlot(rParsed)) {
          pushEntry(
            rParsed.canonicalCode,
            {
              sku,
              slotQty: sku.stockReserve,
              availableQty: sku.stockReserve,
              reservedPurchaseQty: 0,
            },
            rParsed.role
          );
        }
      }
    }

    const preparedBySlot = new Map<string, PreparedDispatchSlot[]>();
    for (const prep of preparedDispatchSlots) {
      const list = preparedBySlot.get(prep.slotId) || [];
      if (!list.some((x) => x.uc === prep.uc && x.branchCode === prep.branchCode)) {
        list.push(prep);
      }
      preparedBySlot.set(prep.slotId, list);
    }

    return {
      bySlot,
      preparedBySlot,
      taskMap,
      mappedPicking: pickingSlotsMapped.size,
      mappedStorage: storageSlotsMapped.size,
      mappedPrepared: preparedBySlot.size,
      pickingSkuIds: Array.from(pickingSkuIdsSet),
      storageSkuIds: Array.from(storageSkuIdsSet),
    };
  }, [skus, tasks, preparedDispatchSlots, slotIdSet]);

  const selectedSlot = useMemo(
    () => slots.find((s) => s.id === selectedSlotId) || null,
    [slots, selectedSlotId]
  );

  const selectedSlotEntries = useMemo(
    () => (selectedSlot ? slotMappings.bySlot.get(selectedSlot.id) || [] : []),
    [selectedSlot, slotMappings]
  );

  const selectedPreparedEntries = useMemo(
    () => (selectedSlot ? slotMappings.preparedBySlot.get(selectedSlot.id) || [] : []),
    [selectedSlot, slotMappings]
  );

  const hoveredPreparedEntries = useMemo(
    () => (hoveredSlotId ? slotMappings.preparedBySlot.get(hoveredSlotId) || [] : []),
    [hoveredSlotId, slotMappings]
  );

  const selectedBufferUc = useMemo(
    () => (selectedBufferUcId ? bufferUcById.get(selectedBufferUcId) || null : null),
    [selectedBufferUcId, bufferUcById]
  );

  const hoveredBufferUc = useMemo(
    () => (hoveredBufferUcId ? bufferUcById.get(hoveredBufferUcId) || null : null),
    [hoveredBufferUcId, bufferUcById]
  );

  const selectedFflSector = useMemo(
    () => (selectedFflSectorCode ? FFL_SECTOR_BY_CODE.get(selectedFflSectorCode) || null : null),
    [selectedFflSectorCode]
  );

  const hoveredFflSector = useMemo(
    () => (hoveredFflSectorCode ? FFL_SECTOR_BY_CODE.get(hoveredFflSectorCode) || null : null),
    [hoveredFflSectorCode]
  );

  const recolorRef = useRef<(() => void) | null>(null);
  const cameraPresetRef = useRef<((preset: CameraPreset) => void) | null>(null);
  const focusCameraRef = useRef<
    ((pos: [number, number, number], target: [number, number, number]) => void) | null
  >(null);
  const walkControlRef = useRef<{
    enter: (startId?: WalkStartPointId) => void;
    teleport: (startId: WalkStartPointId) => void;
    exit: (syncOrbit?: boolean) => void;
  } | null>(null);

  useEffect(() => {
    if (focusDockBufferNonce > 0) {
      setShowBufferDock(true);
      setVisibleParts((prev) => ({ ...prev, docks_east: true }));
      setIsolatedPartId(null);
      if (sortedBufferUcs.length > 0) {
        setSelectedSlotId(null);
        setSelectedBufferUcId(sortedBufferUcs[0].id);
      }
      const timer = window.setTimeout(() => {
        cameraPresetRef.current?.('docks_buffer');
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [focusDockBufferNonce, sortedBufferUcs]);

  const togglePartVisibility = (partId: WarehousePartId) => {
    setIsolatedPartId(null);
    setVisibleParts((prev) => ({ ...prev, [partId]: !prev[partId] }));
  };

  const isolatePart = (partId: WarehousePartId) => {
    setIsolatedPartId(partId);
    setSelectedSlotId(null);
    setSelectedBufferUcId(null);
    setSelectedFflSectorCode(null);
    setVisibleParts({
      ffl_annex: partId === 'ffl_annex',
      racks: partId === 'racks',
      calle0_pan: partId === 'calle0_pan',
      docks_east: partId === 'docks_east',
      dividing_wall: partId === 'dividing_wall',
    });
    const spec = WAREHOUSE_PARTS.find((p) => p.id === partId);
    if (spec) focusCameraRef.current?.(spec.cameraPos, spec.cameraTarget);
  };

  const showAllParts = () => {
    setIsolatedPartId(null);
    setVisibleParts({
      ffl_annex: true,
      racks: true,
      calle0_pan: true,
      docks_east: true,
      dividing_wall: true,
    });
    cameraPresetRef.current?.('overview');
  };

  const facilityFilter: 'all' | 'cdr' | 'ffl' | 'custom' = (() => {
    const hasCdr =
      visibleParts.racks &&
      visibleParts.calle0_pan &&
      visibleParts.docks_east &&
      visibleParts.dividing_wall;
    const anyCdr =
      visibleParts.racks ||
      visibleParts.calle0_pan ||
      visibleParts.docks_east ||
      visibleParts.dividing_wall;
    if (visibleParts.ffl_annex && hasCdr) return 'all';
    if (visibleParts.ffl_annex && !anyCdr) return 'ffl';
    if (!visibleParts.ffl_annex && hasCdr) return 'cdr';
    return 'custom';
  })();

  const applyFacilityFilter = (mode: 'all' | 'cdr' | 'ffl') => {
    if (mode === 'all') {
      showAllParts();
    } else if (mode === 'ffl') {
      if (
        selectedFflSectorCode &&
        resolveFflSectorZone(selectedFflSectorCode, fflSectorNames, fflZoneOverrides) === 'cdr'
      ) {
        setSelectedFflSectorCode(null);
      }
      isolatePart('ffl_annex');
    } else {
      setIsolatedPartId(null);
      if (
        selectedFflSectorCode &&
        resolveFflSectorZone(selectedFflSectorCode, fflSectorNames, fflZoneOverrides) !== 'cdr'
      ) {
        setSelectedFflSectorCode(null);
      }
      setVisibleParts({
        ffl_annex: false,
        racks: true,
        calle0_pan: true,
        docks_east: true,
        dividing_wall: true,
      });
      focusCameraRef.current?.([12, 54, 74], [10, 2.2, 4]);
    }
  };

  const focusPart = (partId: WarehousePartId) => {
    if (!visibleParts[partId]) {
      setIsolatedPartId(null);
      setVisibleParts((prev) => ({ ...prev, [partId]: true }));
    }
    const spec = WAREHOUSE_PARTS.find((p) => p.id === partId);
    if (spec) focusCameraRef.current?.(spec.cameraPos, spec.cameraTarget);
  };

  const stateRef = useRef({
    colorMode,
    aisleFilter,
    onlyBlocked,
    onlyPrepared,
    showBufferDock,
    showPickingRoute,
    selectedSlotId,
    selectedBufferUcId,
    selectedFflSectorCode,
    fflSectorNames,
    fflZoneOverrides,
    visibleParts,
    slotMappings,
    blockedSet,
    sortedBufferUcs,
    isFallbackFullscreen,
  });
  stateRef.current = {
    colorMode,
    aisleFilter,
    onlyBlocked,
    onlyPrepared,
    showBufferDock,
    showPickingRoute,
    selectedSlotId,
    selectedBufferUcId,
    selectedFflSectorCode,
    fflSectorNames,
    fflZoneOverrides,
    visibleParts,
    slotMappings,
    blockedSet,
    sortedBufferUcs,
    isFallbackFullscreen,
  };

  useEffect(() => {
    recolorRef.current?.();
  }, [
    colorMode,
    aisleFilter,
    onlyBlocked,
    onlyPrepared,
    showBufferDock,
    showPickingRoute,
    selectedSlotId,
    selectedBufferUcId,
    selectedFflSectorCode,
    fflSectorNames,
    fflZoneOverrides,
    visibleParts,
    slotMappings,
    blockedSet,
    sortedBufferUcs,
  ]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const testCanvas = document.createElement('canvas');
      const testGl =
        testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
      if (!testGl) {
        setWebglError('El navegador no dispone de contexto WebGL activo.');
        return;
      }
      const isSoftwareGl = detectSoftwareWebGL(testGl);
      const enableShadows = !isSoftwareGl;

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = enableShadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth, container.clientHeight);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const onContextLost = (event: Event) => {
        event.preventDefault();
        setWebglError('Se perdió el contexto gráfico WebGL. Recargá la vista para continuar.');
      };
      const onContextRestored = () => {
        setWebglError(null);
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#e2e8f0');
      scene.fog = new THREE.Fog('#e2e8f0', 175, 390);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      const envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      envScene.dispose();

      const camera = new THREE.PerspectiveCamera(
        44,
        Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
        0.5,
        520
      );
      // Balanced hero perspective showing Anexo FFL (frente C5), Calles 5-1, Calle 0/PAN & East Docks + Dock 6 Truck
      camera.position.set(6, 68, 92);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.maxPolarAngle = Math.PI / 2 - 0.04;
      controls.minDistance = 10;
      controls.maxDistance = 250;
      controls.target.set(5, 2, 0);
      controls.update();

      const hemi = new THREE.HemisphereLight('#e0f2fe', '#94a3b8', 0.8);
      scene.add(hemi);

      const dirLight = new THREE.DirectionalLight('#fff7ed', 1.38);
      dirLight.position.set(54, 78, 52);
      dirLight.castShadow = enableShadows;
      dirLight.shadow.mapSize.set(1024, 1024);
      dirLight.shadow.camera.near = 10;
      dirLight.shadow.camera.far = 250;
      dirLight.shadow.camera.left = -82;
      dirLight.shadow.camera.right = 82;
      dirLight.shadow.camera.top = 62;
      dirLight.shadow.camera.bottom = -62;
      dirLight.shadow.bias = -0.0005;
      dirLight.shadow.normalBias = 0.02;
      scene.add(dirLight);

      const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

      // CDR floor plane (Calles 5–1, Calle 0/PAN, and East Docks truck apron)
      const floorTexture = createWarehouseFloorTexture(maxAnisotropy);
      const floorGeo = new THREE.PlaneGeometry(CDR_FLOOR_WIDTH, FLOOR_DEPTH);
      floorGeo.rotateX(-Math.PI / 2);
      const floorMat = new THREE.MeshStandardMaterial({
        map: floorTexture,
        roughness: 0.78,
        metalness: 0.06,
      });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.position.set(CDR_FLOOR_CENTER_X, 0, FLOOR_CENTER_Z);
      floorMesh.receiveShadow = enableShadows;
      scene.add(floorMesh);

      // Shared FFL floor texture (mapped per sector inside buildFflAnnexGroup so CDR vs FFL sectors split cleanly)
      const fflFloorTexture = createFflFloorTexture(maxAnisotropy);

      const insulatedPanelTexture = createInsulatedPanelTexture(maxAnisotropy, 14);

      // Group 1: Nave Racks (Calles 5–1 uprights, beams, forklifts)
      const racksStructureGroup = new THREE.Group();
      scene.add(racksStructureGroup);

      const uprightsData: Array<{ x: number; y: number; z: number; h: number }> = [];
      const beamsData: Array<{ x: number; y: number; z: number; isPicking: boolean }> = [];

      for (const topo of AISLE_SIDE_TOPOLOGY) {
        const rackX = getRackFaceWorldX(topo.aisle, topo.side);
        const effectiveRackLevels =
          topo.aisle === 1 && topo.side === 'impar' ? 5 : topo.maxLevel;
        const postH = effectiveRackLevels * LEVEL_HEIGHT_Y + 0.35;

        for (let frameIdx = 0; frameIdx <= 24; frameIdx++) {
          const zPos = (frameIdx - 12) * BAY_PITCH_Z;
          uprightsData.push({ x: rackX - 0.96, y: postH / 2, z: zPos, h: postH });
          uprightsData.push({ x: rackX + 0.96, y: postH / 2, z: zPos, h: postH });
        }

        for (let bayIdx = 0; bayIdx < 24; bayIdx++) {
          const zBay = (bayIdx - 11.5) * BAY_PITCH_Z;
          const rank = topo.topToBottom === 'asc' ? bayIdx : 23 - bayIdx;
          const posNum = topo.side === 'impar' ? rank * 2 + 1 : rank * 2 + 2;

          for (let lvl = 1; lvl <= topo.maxLevel; lvl++) {
            const { beamY } = getLevelVerticalSpan(topo.aisle, topo.side, lvl);
            if (beamY === null) continue;
            const isPicking = classifySlotRole(topo.aisle, posNum, lvl) === 'picking';
            beamsData.push({ x: rackX, y: beamY, z: zBay, isPicking });
          }
        }
      }

      const uprightGeo = new THREE.BoxGeometry(0.1, 1, 0.1);
      const uprightMat = new THREE.MeshStandardMaterial({
        color: '#334155',
        roughness: 0.45,
        metalness: 0.65,
      });
      const uprightMesh = new THREE.InstancedMesh(
        uprightGeo,
        uprightMat,
        uprightsData.length
      );
      uprightsData.forEach((u, idx) => {
        _pos.set(u.x, u.y, u.z);
        _scale.set(1, u.h, 1);
        _quat.identity();
        _mat4.compose(_pos, _quat, _scale);
        uprightMesh.setMatrixAt(idx, _mat4);
      });
      uprightMesh.instanceMatrix.needsUpdate = true;
      uprightMesh.computeBoundingSphere();
      racksStructureGroup.add(uprightMesh);

      const beamGeo = new THREE.BoxGeometry(2.02, 0.12, BAY_PITCH_Z - 0.12);
      const beamMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.5,
        metalness: 0.35,
      });
      const beamMesh = new THREE.InstancedMesh(beamGeo, beamMat, beamsData.length);
      beamsData.forEach((b, idx) => {
        _pos.set(b.x, b.y, b.z);
        _scale.set(1, 1, 1);
        _quat.identity();
        _mat4.compose(_pos, _quat, _scale);
        beamMesh.setMatrixAt(idx, _mat4);
        _color.set(b.isPicking ? '#0284c7' : '#ea580c');
        beamMesh.setColorAt(idx, _color);
      });
      beamMesh.instanceMatrix.needsUpdate = true;
      if (beamMesh.instanceColor) beamMesh.instanceColor.needsUpdate = true;
      beamMesh.computeBoundingSphere();
      racksStructureGroup.add(beamMesh);

      const forklift1 = buildReachForkliftGroup();
      forklift1.position.set(getAisleLaneCenterX(1), 0, -12);
      racksStructureGroup.add(forklift1);

      const forklift2 = buildReachForkliftGroup();
      forklift2.position.set(getAisleLaneCenterX(3), 0, 14);
      forklift2.rotation.y = Math.PI;
      racksStructureGroup.add(forklift2);

      // Group 2: Dividing wall separating Calle 1 (X2) and Calle 0
      const dividingWallGroup = buildDividingWallGroup(insulatedPanelTexture, enableShadows);
      scene.add(dividingWallGroup);

      // Group 3: East Docks (doors, shelters, levelers, bollards, loading canopy & Truck docked at Dock 6!)
      const eastDocksGroup = buildEastDocksGroup(insulatedPanelTexture, enableShadows);
      const dock6Truck = buildDockedReeferTruckGroup(maxAnisotropy, enableShadows);
      eastDocksGroup.add(dock6Truck.group);
      scene.add(eastDocksGroup);

      // Group 3B: Architectural FFL Annex along entire west front of Calle 5 (Sectors P01-P16, P21; P05 belongs to CDR)
      const fflAnnex = buildFflAnnexGroup(
        insulatedPanelTexture,
        fflFloorTexture,
        {
          xMin: FFL_FLOOR_X_MIN,
          xMax: FFL_FLOOR_X_MAX,
          zMin: FLOOR_CENTER_Z - FLOOR_DEPTH / 2,
          zMax: FLOOR_CENTER_Z + FLOOR_DEPTH / 2,
        },
        enableShadows,
        stateRef.current.fflSectorNames,
        stateRef.current.fflZoneOverrides
      );
      scene.add(fflAnnex.group);

      // Picking layout directional route
      const pickingRouteGroup = buildPickingRouteGroup();
      pickingRouteGroup.visible = stateRef.current.showPickingRoute;
      scene.add(pickingRouteGroup);

      // 1,212 Interactive Position Slots (InstancedMesh)
      const slotGeo = new THREE.BoxGeometry(1.18, 1.28, 2.08);
      const slotMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.58,
        metalness: 0.12,
      });
      const slotMesh = new THREE.InstancedMesh(slotGeo, slotMat, slots.length);
      slotMesh.castShadow = enableShadows;
      slotMesh.receiveShadow = enableShadows;

      const hitSlotMat = new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: false,
      });
      const hitSlotMesh = new THREE.InstancedMesh(slotGeo, hitSlotMat, slots.length);

      const outlineBoxGeo = new THREE.BoxGeometry(1.3, 1.4, 2.22);
      const outlineEdgesGeo = new THREE.EdgesGeometry(outlineBoxGeo);
      outlineBoxGeo.dispose();
      const outlineMat = new THREE.LineBasicMaterial({ color: '#facc15' });
      const selectionOutline = new THREE.LineSegments(outlineEdgesGeo, outlineMat);
      selectionOutline.visible = false;
      scene.add(selectionOutline);
      scene.add(slotMesh);
      scene.add(hitSlotMesh);

      // Group 4: Simulated Storage Buffer UCs inside Interior Docks sector
      const bufferDockGroup = new THREE.Group();
      scene.add(bufferDockGroup);

      let builtBufferUcsRef: StorageBufferUc[] | null = null;
      let bufferCargoMesh: THREE.InstancedMesh | null = null;
      let bufferHitMesh: THREE.InstancedMesh | null = null;

      const clearBufferDockGroup = () => {
        bufferDockGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material.dispose();
            }
          }
        });
        while (bufferDockGroup.children.length > 0) {
          bufferDockGroup.remove(bufferDockGroup.children[0]);
        }
        bufferCargoMesh = null;
        bufferHitMesh = null;
      };

      const rebuildBufferDockMeshes = (ucs: StorageBufferUc[]) => {
        clearBufferDockGroup();
        builtBufferUcsRef = ucs;
        if (ucs.length === 0) return;

        const hasOverdue = ucs.some((u) => u.ageDays > 4);

        // Ground staging pad indicator inside Docks (with polygonOffset to prevent Z-fighting)
        const padW = DOCKS_X_MAX - DOCKS_X_MIN - 0.8;
        const padD = DOCKS_Z_MAX - DOCKS_Z_MIN - 0.8;
        const padGeo = new THREE.PlaneGeometry(padW, padD);
        padGeo.rotateX(-Math.PI / 2);
        const padMat = new THREE.MeshBasicMaterial({
          color: hasOverdue ? '#fee2e2' : '#e0e7ff',
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const padMesh = new THREE.Mesh(padGeo, padMat);
        padMesh.position.set(
          (DOCKS_X_MIN + DOCKS_X_MAX) / 2,
          0.025,
          (DOCKS_Z_MIN + DOCKS_Z_MAX) / 2
        );
        bufferDockGroup.add(padMesh);

        // Multi-part instanced palletized UCs:
        // (1) Timber pallet base grounded at Y=0 (roughness 0.86)
        const palletGeo = new THREE.BoxGeometry(1.22, 0.14, 1.04);
        const palletMat = new THREE.MeshStandardMaterial({
          color: '#b4834c',
          roughness: 0.86,
          metalness: 0.02,
        });
        const palletMesh = new THREE.InstancedMesh(palletGeo, palletMat, ucs.length);
        palletMesh.castShadow = enableShadows;
        palletMesh.receiveShadow = enableShadows;

        // (2) Stretch-wrapped cargo block colored by age (roughness 0.36 -> >=0.25 delta vs timber)
        const cargoGeo = new THREE.BoxGeometry(1.14, 1.18, 0.96);
        const cargoMat = new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.36,
          metalness: 0.08,
        });
        const cargoMesh = new THREE.InstancedMesh(cargoGeo, cargoMat, ucs.length);
        cargoMesh.castShadow = enableShadows;
        cargoMesh.receiveShadow = enableShadows;

        // (3) Top cardboard/strapping cap (roughness 0.62)
        const capGeo = new THREE.BoxGeometry(1.16, 0.07, 0.98);
        const capMat = new THREE.MeshStandardMaterial({
          color: '#f8fafc',
          roughness: 0.62,
          metalness: 0.04,
        });
        const capMesh = new THREE.InstancedMesh(capGeo, capMat, ucs.length);

        // (4) WMS barcode label placard on pallet face
        const labelGeo = new THREE.BoxGeometry(0.4, 0.26, 0.04);
        const labelMat = new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.5,
          metalness: 0.02,
        });
        const labelMesh = new THREE.InstancedMesh(labelGeo, labelMat, ucs.length);

        // Invisible simplified raycast hit proxy
        const hitGeo = new THREE.BoxGeometry(1.26, 1.44, 1.08);
        const hitMat = new THREE.MeshBasicMaterial({
          colorWrite: false,
          depthWrite: false,
        });
        const hitMesh = new THREE.InstancedMesh(hitGeo, hitMat, ucs.length);

        for (let i = 0; i < ucs.length; i++) {
          const uc = ucs[i];
          const { x, yBase, z, rotY } = getDockBufferUcPlacement(i);
          _quat.setFromAxisAngle(_upAxis, rotY);
          _scale.set(1, 1, 1);

          _pos.set(x, yBase + 0.07, z);
          _mat4.compose(_pos, _quat, _scale);
          palletMesh.setMatrixAt(i, _mat4);

          _pos.set(x, yBase + 0.73, z);
          _mat4.compose(_pos, _quat, _scale);
          cargoMesh.setMatrixAt(i, _mat4);
          _color.set(getBufferUcColorHex(uc, false));
          cargoMesh.setColorAt(i, _color);

          _pos.set(x, yBase + 1.355, z);
          _mat4.compose(_pos, _quat, _scale);
          capMesh.setMatrixAt(i, _mat4);

          // Offset label along local +Z front face of pallet
          const sinR = Math.sin(rotY);
          const cosR = Math.cos(rotY);
          _pos.set(x + sinR * 0.49, yBase + 0.88, z + cosR * 0.49);
          _mat4.compose(_pos, _quat, _scale);
          labelMesh.setMatrixAt(i, _mat4);

          _pos.set(x, yBase + 0.72, z);
          _mat4.compose(_pos, _quat, _scale);
          hitMesh.setMatrixAt(i, _mat4);
        }

        palletMesh.instanceMatrix.needsUpdate = true;
        palletMesh.computeBoundingSphere();
        cargoMesh.instanceMatrix.needsUpdate = true;
        if (cargoMesh.instanceColor) cargoMesh.instanceColor.needsUpdate = true;
        cargoMesh.computeBoundingSphere();
        capMesh.instanceMatrix.needsUpdate = true;
        capMesh.computeBoundingSphere();
        labelMesh.instanceMatrix.needsUpdate = true;
        labelMesh.computeBoundingSphere();
        hitMesh.instanceMatrix.needsUpdate = true;
        hitMesh.computeBoundingSphere();

        bufferDockGroup.add(palletMesh, cargoMesh, capMesh, labelMesh, hitMesh);
        bufferCargoMesh = cargoMesh;
        bufferHitMesh = hitMesh;

        // Add overhead 3D warning signpost on the oldest overdue UC (>4 days)
        if (ucs[0] && ucs[0].ageDays > 4) {
          const oldestPlace = getDockBufferUcPlacement(0);
          const alarmBeacon = buildBufferAlarmBeaconGroup(
            oldestPlace.x,
            oldestPlace.yBase,
            oldestPlace.z
          );
          bufferDockGroup.add(alarmBeacon);
        }
      };

      const isSlotVisibleByPart = (
        slot: WarehouseSlotSpec,
        vis: Record<WarehousePartId, boolean>
      ): boolean => {
        if (slot.aisle === 0 || slot.aisle === 'PAN') {
          return vis.calle0_pan;
        }
        return vis.racks;
      };

      const updateSlotMatricesAndColors = () => {
        const {
          colorMode: mode,
          aisleFilter: filterAisle,
          onlyBlocked: filterOnlyBlocked,
          onlyPrepared: filterOnlyPrepared,
          showBufferDock: showBuffer,
          selectedSlotId: selId,
          selectedBufferUcId: selBufId,
          selectedFflSectorCode: selFflCode,
          fflSectorNames: currentFflNames,
          fflZoneOverrides: currentZoneOverrides,
          visibleParts: vis,
          slotMappings: mappings,
          blockedSet: currentBlockedSet,
          sortedBufferUcs: currentBufferUcs,
        } = stateRef.current;

        const anyCdrVisible =
          vis.racks || vis.calle0_pan || vis.docks_east || vis.dividing_wall;
        floorMesh.visible = anyCdrVisible;
        fflAnnex.group.visible = vis.ffl_annex || anyCdrVisible;
        fflAnnex.updateVisuals(
          currentFflNames,
          selFflCode,
          vis.ffl_annex,
          anyCdrVisible,
          currentZoneOverrides
        );
        racksStructureGroup.visible = vis.racks;
        dividingWallGroup.visible = vis.dividing_wall;
        eastDocksGroup.visible = vis.docks_east;
        bufferDockGroup.visible = vis.docks_east && showBuffer && currentBufferUcs.length > 0;
        pickingRouteGroup.visible =
          stateRef.current.showPickingRoute && (vis.racks || vis.calle0_pan);

        if (builtBufferUcsRef !== currentBufferUcs) {
          rebuildBufferDockMeshes(currentBufferUcs);
        }

        let hasSelectedPos = false;
        let selX = 0;
        let selY = 0;
        let selZ = 0;
        let selScaleX = 1;
        let selScaleY = 1;
        let selScaleZ = 1;
        let selRotY = 0;

        // Update Buffer UC selection color & outline
        if (bufferCargoMesh && currentBufferUcs.length > 0) {
          for (let i = 0; i < currentBufferUcs.length; i++) {
            const uc = currentBufferUcs[i];
            const isSelBuf = uc.id === selBufId && bufferDockGroup.visible;
            _color.set(getBufferUcColorHex(uc, isSelBuf));
            bufferCargoMesh.setColorAt(i, _color);
            if (isSelBuf) {
              const p = getDockBufferUcPlacement(i);
              hasSelectedPos = true;
              selX = p.x;
              selY = p.yBase + 0.72;
              selZ = p.z;
              selScaleX = 1.02;
              selScaleY = 1.06;
              selScaleZ = 0.52;
              selRotY = p.rotY;
            }
          }
          if (bufferCargoMesh.instanceColor) {
            bufferCargoMesh.instanceColor.needsUpdate = true;
          }
        }

        for (let idx = 0; idx < slots.length; idx++) {
          const slot = slots[idx];
          const { x, y, z, scaleX, scaleY, scaleZ, rotY } = getSlotWorldPosition(slot);
          const isBlocked = currentBlockedSet.has(slot.id);
          const preparedEntries = mappings.preparedBySlot.get(slot.id) || [];
          const hasPreparedDispatch = preparedEntries.length > 0;
          const passesPart = isSlotVisibleByPart(slot, vis);
          const passesFilters =
            passesPart &&
            (filterAisle === 'ALL' || slot.aisle === filterAisle) &&
            (!filterOnlyBlocked || isBlocked) &&
            (!filterOnlyPrepared || hasPreparedDispatch);
          const isSelected = slot.id === selId;

          const mappedEntries = mappings.bySlot.get(slot.id) || [];
          const hasSlotStockInfo = mappedEntries.some((entry) =>
            entry.sku.stockPositions !== undefined
              ? entry.slotQty > 0
              : slot.role === 'picking'
                ? entry.sku.stockPicking > 0 || entry.sku.stockReserve > 0
                : entry.sku.stockReserve > 0
          );

          const showCube = passesFilters && (isBlocked || hasSlotStockInfo || hasPreparedDispatch);

          if (isSelected && passesFilters) {
            hasSelectedPos = true;
            selX = x;
            selY = y;
            selZ = z;
            selScaleX = scaleX;
            selScaleY = scaleY;
            selScaleZ = scaleZ;
            selRotY = rotY;
          }

          _pos.set(x, y, z);
          const hitScale = passesFilters ? 1 : 0;
          _scale.set(hitScale * scaleX, hitScale * scaleY, hitScale * scaleZ);
          if (rotY !== 0) {
            _quat.setFromAxisAngle(_upAxis, rotY);
          } else {
            _quat.identity();
          }
          _mat4.compose(_pos, _quat, _scale);
          hitSlotMesh.setMatrixAt(idx, _mat4);

          const s = showCube ? (isSelected ? 1.07 : 1) : 0;
          _scale.set(s * scaleX, s * scaleY, s * scaleZ);
          _mat4.compose(_pos, _quat, _scale);
          slotMesh.setMatrixAt(idx, _mat4);

          if (isBlocked) {
            _color.set(isSelected ? '#ef4444' : '#dc2626');
          } else if (isSelected) {
            _color.set('#facc15');
          } else if (hasPreparedDispatch && !hasSlotStockInfo) {
            _color.set('#0d9488');
          } else if (mode === 'sectors') {
            if (slot.role === 'picking') {
              _color.set('#0ea5e9');
            } else if (slot.isExceptionLevel6) {
              _color.set('#8b5cf6');
            } else {
              _color.set('#64748b');
            }
          } else if (!hasSlotStockInfo) {
            _color.set('#cbd5e1');
          } else {
            let hasCritical = false;
            let hasHigh = false;
            let hasStock = false;
            for (const entry of mappedEntries) {
              const sku = entry.sku;
              const t = mappings.taskMap.get(sku.id.toUpperCase());
              if (
                t?.urgency === 'Crítico' ||
                (slot.role === 'picking' && sku.stockPicking === 0)
              ) {
                hasCritical = true;
                break;
              }
              if (t?.urgency === 'Alto' || t?.orderExpirationAlert) {
                hasHigh = true;
              }
              if (entry.slotQty > 0 || sku.stockPicking > 0 || sku.stockReserve > 0) {
                hasStock = true;
              }
            }
            if (hasCritical) _color.set('#dc2626');
            else if (hasHigh) _color.set('#f59e0b');
            else if (slot.role === 'picking' && hasStock) _color.set('#10b981');
            else if (hasStock) _color.set('#3b82f6');
            else _color.set('#94a3b8');
          }

          slotMesh.setColorAt(idx, _color);
        }

        if (hasSelectedPos) {
          selectionOutline.position.set(selX, selY, selZ);
          selectionOutline.rotation.set(0, selRotY, 0);
          selectionOutline.scale.set(selScaleX, selScaleY, selScaleZ);
          selectionOutline.visible = true;
        } else {
          selectionOutline.visible = false;
        }

        hitSlotMesh.instanceMatrix.needsUpdate = true;
        hitSlotMesh.computeBoundingSphere();
        slotMesh.instanceMatrix.needsUpdate = true;
        if (slotMesh.instanceColor) slotMesh.instanceColor.needsUpdate = true;
        slotMesh.computeBoundingSphere();
        requestRender();
      };

      let rafId = 0;
      let renderDirty = true;
      let disposed = false;
      let cameraTween: {
        active: boolean;
        fromPos: THREE.Vector3;
        toPos: THREE.Vector3;
        fromTarget: THREE.Vector3;
        toTarget: THREE.Vector3;
        progress: number;
      } | null = null;

      const gl = renderer.getContext();
      const hasFence =
        isSoftwareGl &&
        typeof WebGL2RenderingContext !== 'undefined' &&
        gl instanceof WebGL2RenderingContext;

      const afterDraw = () => {
        if (!hasFence) return;
        const gl2 = gl as WebGL2RenderingContext;
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!sync) return;
        gl2.flush();
        const checkSync = () => {
          if (disposed) {
            gl2.deleteSync(sync);
            return;
          }
          const res = gl2.clientWaitSync(sync, 0, 0);
          if (res === gl2.TIMEOUT_EXPIRED) {
            requestAnimationFrame(checkSync);
          } else {
            gl2.deleteSync(sync);
          }
        };
        requestAnimationFrame(checkSync);
      };

      const walkState = {
        active: false,
        x: 14.8,
        z: 27.5,
        vx: 0,
        vz: 0,
        yaw: 0,
        pitch: 0.04,
        targetYaw: 0,
        targetPitch: 0.04,
        fov: WALK_FOV,
        targetFov: WALK_FOV,
        draggingLook: false,
        lastPtrX: 0,
        lastPtrY: 0,
        lastFrameMs: 0,
        lastOrbitFrameMs: 0,
        lastLabelMs: 0,
        lastLabelText: '',
      };
      const pressedKeys = new Set<string>();
      const _orbitOffset = new THREE.Vector3();
      const _orbitSpherical = new THREE.Spherical();

      const applyWalkCamera = () => {
        camera.position.set(walkState.x, WALK_EYE_HEIGHT, walkState.z);
        camera.rotation.set(walkState.pitch, walkState.yaw, 0, 'YXZ');
        if (Math.abs(camera.fov - walkState.fov) > 0.02) {
          camera.fov = walkState.fov;
          camera.updateProjectionMatrix();
        }
      };

      const renderFrame = () => {
        rafId = 0;
        if (disposed) return;

        let walkAnimating = false;
        let orbitKeyAnimating = false;

        if (walkState.active) {
          const now = performance.now();
          const dt = Math.min(
            0.05,
            Math.max(0.001, (now - (walkState.lastFrameMs || now)) / 1000)
          );
          walkState.lastFrameMs = now;

          // ASDW (plus Q/E) rotates view without needing the mouse
          const turnInput =
            (pressedKeys.has('KeyA') || pressedKeys.has('KeyQ') ? 1 : 0) -
            (pressedKeys.has('KeyD') || pressedKeys.has('KeyE') ? 1 : 0);
          if (turnInput !== 0) {
            walkState.targetYaw += turnInput * WALK_TURN_KEY_SPEED * dt;
          }

          const pitchInput =
            (pressedKeys.has('KeyW') ? 1 : 0) -
            (pressedKeys.has('KeyS') ? 1 : 0);
          if (pitchInput !== 0) {
            walkState.targetPitch = Math.max(
              WALK_MIN_PITCH,
              Math.min(
                WALK_MAX_PITCH,
                walkState.targetPitch + pitchInput * WALK_PITCH_KEY_SPEED * dt
              )
            );
          }

          // + / - optical zoom in walk mode
          const zoomInput =
            (pressedKeys.has('ZoomIn') ? 1 : 0) -
            (pressedKeys.has('ZoomOut') ? 1 : 0);
          if (zoomInput !== 0) {
            walkState.targetFov = Math.max(
              WALK_MIN_FOV,
              Math.min(
                WALK_MAX_FOV,
                walkState.targetFov - zoomInput * WALK_ZOOM_SPEED * dt
              )
            );
          }

          walkState.yaw = THREE.MathUtils.damp(
            walkState.yaw,
            walkState.targetYaw,
            16,
            dt
          );
          walkState.pitch = THREE.MathUtils.damp(
            walkState.pitch,
            walkState.targetPitch,
            16,
            dt
          );
          walkState.fov = THREE.MathUtils.damp(
            walkState.fov,
            walkState.targetFov,
            14,
            dt
          );

          // Arrow keys move along the warehouse floor relative to current view
          let forwardInput =
            (pressedKeys.has('ArrowUp') ? 1 : 0) -
            (pressedKeys.has('ArrowDown') ? 1 : 0);
          let strafeInput =
            (pressedKeys.has('ArrowRight') ? 1 : 0) -
            (pressedKeys.has('ArrowLeft') ? 1 : 0);

          if (forwardInput !== 0 && strafeInput !== 0) {
            const invLen = 1 / Math.hypot(forwardInput, strafeInput);
            forwardInput *= invLen;
            strafeInput *= invLen;
          }

          const isFast =
            pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight');
          const speed = isFast ? WALK_FAST_SPEED : WALK_SPEED;
          const fx = -Math.sin(walkState.yaw);
          const fz = -Math.cos(walkState.yaw);
          const rx = Math.cos(walkState.yaw);
          const rz = -Math.sin(walkState.yaw);

          const targetVx = (fx * forwardInput + rx * strafeInput) * speed;
          const targetVz = (fz * forwardInput + rz * strafeInput) * speed;

          walkState.vx = THREE.MathUtils.damp(walkState.vx, targetVx, 12, dt);
          walkState.vz = THREE.MathUtils.damp(walkState.vz, targetVz, 12, dt);

          const speedMag = Math.hypot(walkState.vx, walkState.vz);
          if (forwardInput === 0 && strafeInput === 0 && speedMag < 0.025) {
            walkState.vx = 0;
            walkState.vz = 0;
          }

          if (walkState.vx !== 0 || walkState.vz !== 0) {
            const resolved = resolveWalkPosition(
              walkState.x,
              walkState.z,
              walkState.x + walkState.vx * dt,
              walkState.z + walkState.vz * dt,
              stateRef.current.visibleParts
            );
            walkState.x = resolved.x;
            walkState.z = resolved.z;

            if (now - walkState.lastLabelMs > 160) {
              walkState.lastLabelMs = now;
              const nextLabel = describeWalkLocation(
                walkState.x,
                walkState.z,
                stateRef.current.fflSectorNames,
                stateRef.current.fflZoneOverrides
              );
              if (nextLabel !== walkState.lastLabelText) {
                walkState.lastLabelText = nextLabel;
                setWalkLocationLabel(nextLabel);
              }
            }
          }

          applyWalkCamera();
          renderDirty = true;

          const angleRemaining =
            Math.abs(walkState.targetYaw - walkState.yaw) > 0.0008 ||
            Math.abs(walkState.targetPitch - walkState.pitch) > 0.0008 ||
            Math.abs(walkState.targetFov - walkState.fov) > 0.04;
          const movingNow =
            forwardInput !== 0 ||
            strafeInput !== 0 ||
            turnInput !== 0 ||
            pitchInput !== 0 ||
            zoomInput !== 0 ||
            walkState.draggingLook ||
            walkState.vx !== 0 ||
            walkState.vz !== 0;

          if (angleRemaining || movingNow) {
            walkAnimating = true;
          } else {
            walkState.yaw = walkState.targetYaw;
            walkState.pitch = walkState.targetPitch;
            walkState.fov = walkState.targetFov;
            applyWalkCamera();
          }
        } else {
          // Orbital mode keyboard rotation (ASDW) and zoom (+ / -)
          const orbitYaw =
            (pressedKeys.has('KeyD') ? 1 : 0) -
            (pressedKeys.has('KeyA') ? 1 : 0);
          const orbitPitch =
            (pressedKeys.has('KeyS') ? 1 : 0) -
            (pressedKeys.has('KeyW') ? 1 : 0);
          const orbitZoom =
            (pressedKeys.has('ZoomIn') ? 1 : 0) -
            (pressedKeys.has('ZoomOut') ? 1 : 0);

          if (orbitYaw !== 0 || orbitPitch !== 0 || orbitZoom !== 0) {
            if (cameraTween) cameraTween.active = false;
            const now = performance.now();
            const dt = Math.min(
              0.05,
              Math.max(0.001, (now - (walkState.lastOrbitFrameMs || now)) / 1000)
            );
            walkState.lastOrbitFrameMs = now;

            const speedBoost =
              pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight')
                ? 1.65
                : 1.0;

            _orbitOffset.copy(camera.position).sub(controls.target);
            _orbitSpherical.setFromVector3(_orbitOffset);

            if (orbitYaw !== 0) {
              _orbitSpherical.theta +=
                orbitYaw * ORBIT_ROTATE_SPEED * speedBoost * dt;
            }
            if (orbitPitch !== 0) {
              _orbitSpherical.phi = Math.max(
                0.12,
                Math.min(
                  controls.maxPolarAngle,
                  _orbitSpherical.phi +
                    orbitPitch * ORBIT_ROTATE_SPEED * 0.85 * speedBoost * dt
                )
              );
            }
            if (orbitZoom !== 0) {
              const zoomFactor = Math.exp(
                -orbitZoom * ORBIT_ZOOM_SPEED * speedBoost * dt
              );
              _orbitSpherical.radius = Math.max(
                controls.minDistance,
                Math.min(
                  controls.maxDistance,
                  _orbitSpherical.radius * zoomFactor
                )
              );
            }

            _orbitOffset.setFromSpherical(_orbitSpherical);
            camera.position.copy(controls.target).add(_orbitOffset);
            camera.lookAt(controls.target);
            renderDirty = true;
            orbitKeyAnimating = true;
          } else {
            walkState.lastOrbitFrameMs = 0;
          }

          if (cameraTween && cameraTween.active) {
            cameraTween.progress = Math.min(1, cameraTween.progress + 0.08);
            const ease = 1 - Math.pow(1 - cameraTween.progress, 3);
            camera.position.lerpVectors(
              cameraTween.fromPos,
              cameraTween.toPos,
              ease
            );
            controls.target.lerpVectors(
              cameraTween.fromTarget,
              cameraTween.toTarget,
              ease
            );
            if (cameraTween.progress >= 1) {
              cameraTween.active = false;
            } else {
              renderDirty = true;
            }
          }

          const didControlMove = controls.update();
          if (didControlMove) renderDirty = true;
        }

        if (renderDirty) {
          renderDirty = false;
          renderer.render(scene, camera);
          afterDraw();
        }

        if (
          renderDirty ||
          walkAnimating ||
          orbitKeyAnimating ||
          (!walkState.active && cameraTween && cameraTween.active)
        ) {
          rafId = requestAnimationFrame(renderFrame);
        }
      };

      function requestRender() {
        renderDirty = true;
        if (!rafId && !disposed) {
          rafId = requestAnimationFrame(renderFrame);
        }
      }

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      recolorRef.current = updateSlotMatricesAndColors;

      const cancelCameraTween = () => {
        if (cameraTween) cameraTween.active = false;
      };

      const startCameraTween = (toPos: THREE.Vector3, toTarget: THREE.Vector3) => {
        cameraTween = {
          active: true,
          fromPos: camera.position.clone(),
          toPos,
          fromTarget: controls.target.clone(),
          toTarget,
          progress: 0,
        };
        requestRender();
      };

      const exitWalkModeInternal = (syncOrbit = true) => {
        if (!walkState.active) return;
        walkState.active = false;
        walkState.draggingLook = false;
        walkState.vx = 0;
        walkState.vz = 0;
        walkState.fov = WALK_FOV;
        walkState.targetFov = WALK_FOV;
        pressedKeys.clear();
        camera.fov = ORBIT_FOV;
        camera.near = 0.5;
        camera.updateProjectionMatrix();
        controls.enabled = true;
        setWalkMode(false);
        if (syncOrbit) {
          const fx = -Math.sin(walkState.yaw);
          const fz = -Math.cos(walkState.yaw);
          const toTarget = new THREE.Vector3(
            walkState.x + fx * 6,
            1.8,
            walkState.z + fz * 6
          );
          const toPos = new THREE.Vector3(
            walkState.x - fx * 9,
            13,
            walkState.z - fz * 9
          );
          controls.target.copy(toTarget);
          startCameraTween(toPos, toTarget);
        } else {
          requestRender();
        }
      };

      const resolveDefaultWalkStart = (): WalkStartPointId => {
        const filter = stateRef.current.aisleFilter;
        if (filter === 5) return 'C5';
        if (filter === 4) return 'C4';
        if (filter === 3) return 'C3';
        if (filter === 2) return 'C2';
        if (filter === 1) return 'C1';
        if (filter === 0) return 'C0';
        if (filter === 'PAN') return 'PAN';
        return 'C1';
      };

      const enterWalkModeInternal = (startId?: WalkStartPointId) => {
        const chosenId = startId ?? resolveDefaultWalkStart();
        const sp = WALK_START_POINT_MAP.get(chosenId) || WALK_START_POINTS[4];
        cancelCameraTween();
        controls.enabled = false;
        pressedKeys.clear();
        walkState.active = true;
        walkState.x = sp.x;
        walkState.z = sp.z;
        walkState.vx = 0;
        walkState.vz = 0;
        walkState.yaw = sp.yaw;
        walkState.targetYaw = sp.yaw;
        walkState.pitch = sp.pitch;
        walkState.targetPitch = sp.pitch;
        walkState.fov = WALK_FOV;
        walkState.targetFov = WALK_FOV;
        walkState.draggingLook = false;
        walkState.lastFrameMs = performance.now();
        camera.fov = WALK_FOV;
        camera.near = 0.15;
        camera.updateProjectionMatrix();
        applyWalkCamera();
        const loc = describeWalkLocation(
          walkState.x,
          walkState.z,
          stateRef.current.fflSectorNames,
          stateRef.current.fflZoneOverrides
        );
        walkState.lastLabelText = loc;
        setWalkLocationLabel(loc);
        setActiveWalkStart(sp.id);
        setWalkMode(true);
        requestRender();
      };

      const teleportWalkModeInternal = (startId: WalkStartPointId) => {
        if (!walkState.active) {
          enterWalkModeInternal(startId);
          return;
        }
        const sp = WALK_START_POINT_MAP.get(startId) || WALK_START_POINTS[4];
        walkState.x = sp.x;
        walkState.z = sp.z;
        walkState.vx = 0;
        walkState.vz = 0;
        walkState.yaw = sp.yaw;
        walkState.targetYaw = sp.yaw;
        walkState.pitch = sp.pitch;
        walkState.targetPitch = sp.pitch;
        walkState.fov = WALK_FOV;
        walkState.targetFov = WALK_FOV;
        walkState.lastFrameMs = performance.now();
        applyWalkCamera();
        const loc = describeWalkLocation(
          walkState.x,
          walkState.z,
          stateRef.current.fflSectorNames,
          stateRef.current.fflZoneOverrides
        );
        walkState.lastLabelText = loc;
        setWalkLocationLabel(loc);
        setActiveWalkStart(sp.id);
        requestRender();
      };

      walkControlRef.current = {
        enter: enterWalkModeInternal,
        teleport: teleportWalkModeInternal,
        exit: exitWalkModeInternal,
      };

      focusCameraRef.current = (pos, target) => {
        if (walkState.active) exitWalkModeInternal(false);
        startCameraTween(new THREE.Vector3(...pos), new THREE.Vector3(...target));
      };

      cameraPresetRef.current = (preset: CameraPreset) => {
        if (walkState.active) exitWalkModeInternal(false);
        const toPos = new THREE.Vector3();
        const toTarget = new THREE.Vector3();
        if (preset === 'overview') {
          toPos.set(6, 68, 92);
          toTarget.set(5, 2, 0);
        } else if (preset === 'ffl_annex') {
          toPos.set(-36, 52, 46);
          toTarget.set(-35, 1.5, 0);
        } else if (preset === 'calle0pan') {
          toPos.set(38, 36, 48);
          toTarget.set(36, 1, 4);
        } else if (preset === 'docks_east') {
          toPos.set(86, 28, 30);
          toTarget.set(54, 2.5, -2);
        } else if (preset === 'dock6_truck') {
          toPos.set(78, 12.5, -2.5);
          toTarget.set(59.8, 2.1, DOCK_6_Z);
        } else if (preset === 'docks_buffer') {
          toPos.set(54, 25, 25);
          toTarget.set(42.5, 1.2, -9.5);
        } else if (preset === 'picking') {
          toPos.set(12, 13, 40);
          toTarget.set(9, 2.2, 0);
        } else if (preset === 'exception6') {
          toPos.set(26, 17, 34);
          toTarget.set(16.5, 8.5, -2);
        } else if (preset === 'calle5') {
          toPos.set(-22, 18, 36);
          toTarget.set(-12.5, 4, 0);
        } else {
          // Exact floorplan top view: Anexo FFL left -> Calles 5-1 -> Calle 0/PAN -> East Docks right
          toPos.set(6, 152, 0.25);
          toTarget.set(6, 0, 0);
        }
        startCameraTween(toPos, toTarget);
      };

      updateSlotMatricesAndColors();
      controls.addEventListener('change', requestRender);
      controls.addEventListener('start', cancelCameraTween);

      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downX = 0;
      let downY = 0;

      const getHitTarget = (
        clientX: number,
        clientY: number
      ):
        | { kind: 'slot'; slot: WarehouseSlotSpec }
        | { kind: 'buffer'; uc: StorageBufferUc }
        | { kind: 'ffl'; code: string }
        | null => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);

        let bestSlot: { slot: WarehouseSlotSpec; dist: number } | null = null;
        const slotHits = raycaster.intersectObject(hitSlotMesh, false);
        if (slotHits.length > 0 && slotHits[0].instanceId !== undefined) {
          const candidate = slots[slotHits[0].instanceId];
          if (
            candidate &&
            isSlotVisibleByPart(candidate, stateRef.current.visibleParts) &&
            (stateRef.current.aisleFilter === 'ALL' ||
              candidate.aisle === stateRef.current.aisleFilter) &&
            (!stateRef.current.onlyBlocked ||
              stateRef.current.blockedSet.has(candidate.id)) &&
            (!stateRef.current.onlyPrepared ||
              Boolean(
                stateRef.current.slotMappings.preparedBySlot.get(candidate.id)
                  ?.length
              ))
          ) {
            bestSlot = { slot: candidate, dist: slotHits[0].distance };
          }
        }

        let bestBuffer: { uc: StorageBufferUc; dist: number } | null = null;
        if (bufferHitMesh && bufferDockGroup.visible) {
          const bufHits = raycaster.intersectObject(bufferHitMesh, false);
          if (bufHits.length > 0 && bufHits[0].instanceId !== undefined) {
            const candidateUc =
              stateRef.current.sortedBufferUcs[bufHits[0].instanceId];
            if (candidateUc) {
              bestBuffer = { uc: candidateUc, dist: bufHits[0].distance };
            }
          }
        }

        let bestFfl: { code: string; dist: number } | null = null;
        if (fflAnnex.group.visible) {
          const isChainVisible = (obj: THREE.Object3D | null): boolean => {
            let cur: THREE.Object3D | null = obj;
            while (cur) {
              if (!cur.visible) return false;
              cur = cur.parent;
            }
            return true;
          };
          const visibleHitMeshes = fflAnnex.hitMeshes.filter((m) => isChainVisible(m));
          const fflHits = raycaster.intersectObjects(visibleHitMeshes, false);
          if (fflHits.length > 0) {
            const code = String(fflHits[0].object.userData?.fflSectorCode || '');
            if (code) {
              bestFfl = { code, dist: fflHits[0].distance };
            }
          }
        }

        const candidates: Array<{
          dist: number;
          target:
            | { kind: 'slot'; slot: WarehouseSlotSpec }
            | { kind: 'buffer'; uc: StorageBufferUc }
            | { kind: 'ffl'; code: string };
        }> = [];
        if (bestBuffer) candidates.push({ dist: bestBuffer.dist, target: { kind: 'buffer', uc: bestBuffer.uc } });
        if (bestSlot) candidates.push({ dist: bestSlot.dist, target: { kind: 'slot', slot: bestSlot.slot } });
        if (bestFfl) candidates.push({ dist: bestFfl.dist, target: { kind: 'ffl', code: bestFfl.code } });
        if (candidates.length === 0) return null;
        candidates.sort((a, b) => a.dist - b.dist);
        return candidates[0].target;
      };

      const isEditableTarget = (target: EventTarget | null): boolean => {
        if (!(target instanceof HTMLElement)) return false;
        const tag = target.tagName;
        return (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        );
      };

      const VIEW_AND_WALK_KEY_CODES = new Set([
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'KeyW',
        'KeyS',
        'KeyA',
        'KeyD',
        'KeyQ',
        'KeyE',
        'ShiftLeft',
        'ShiftRight',
      ]);

      const normalizeControlKey = (e: KeyboardEvent): string | null => {
        if (
          e.key === '+' ||
          e.code === 'NumpadAdd' ||
          e.code === 'Equal'
        ) {
          return 'ZoomIn';
        }
        if (
          e.key === '-' ||
          e.code === 'NumpadSubtract' ||
          e.code === 'Minus'
        ) {
          return 'ZoomOut';
        }
        if (VIEW_AND_WALK_KEY_CODES.has(e.code)) {
          return e.code;
        }
        return null;
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (isEditableTarget(e.target)) return;

        if (e.key === 'Escape' && walkState.active) {
          if (!stateRef.current.isFallbackFullscreen) {
            exitWalkModeInternal(true);
          }
          return;
        }

        const keyId = normalizeControlKey(e);
        if (!keyId) return;

        // In orbital mode only ASDW, +/- and Shift are captured (Arrows remain free unless in Walk Mode)
        if (!walkState.active && keyId.startsWith('Arrow')) {
          return;
        }

        if (keyId.startsWith('Arrow') || keyId === 'ZoomIn' || keyId === 'ZoomOut') {
          e.preventDefault();
        }

        if (!pressedKeys.has(keyId)) {
          const now = performance.now();
          if (walkState.active && pressedKeys.size === 0) {
            walkState.lastFrameMs = now;
          }
          if (!walkState.active && walkState.lastOrbitFrameMs === 0) {
            walkState.lastOrbitFrameMs = now;
          }
          pressedKeys.add(keyId);
          requestRender();
        }
      };

      const onKeyUp = (e: KeyboardEvent) => {
        const keyId = normalizeControlKey(e);
        if (keyId && pressedKeys.has(keyId)) {
          pressedKeys.delete(keyId);
        }
        // Handle Shift release before +/- on Spanish/US layouts so zoom never sticks
        if (
          e.code === 'BracketRight' ||
          e.code === 'Equal' ||
          e.code === 'NumpadAdd'
        ) {
          pressedKeys.delete('ZoomIn');
        }
        if (
          e.code === 'Slash' ||
          e.code === 'Minus' ||
          e.code === 'NumpadSubtract'
        ) {
          pressedKeys.delete('ZoomOut');
        }
      };

      const onWindowBlur = () => {
        pressedKeys.clear();
        walkState.draggingLook = false;
        walkState.lastOrbitFrameMs = 0;
      };

      const onPointerDown = (e: PointerEvent) => {
        downX = e.clientX;
        downY = e.clientY;
        if (walkState.active && e.button === 0) {
          walkState.draggingLook = true;
          walkState.lastPtrX = e.clientX;
          walkState.lastPtrY = e.clientY;
          walkState.lastFrameMs = performance.now();
          try {
            renderer.domElement.setPointerCapture(e.pointerId);
          } catch {
            // Ignore pointer capture errors
          }
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (walkState.active && walkState.draggingLook) {
          walkState.draggingLook = false;
          try {
            renderer.domElement.releasePointerCapture(e.pointerId);
          } catch {
            // Ignore pointer capture errors
          }
        }
        const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
        if (dist > 5) return;
        const hit = getHitTarget(e.clientX, e.clientY);
        if (hit?.kind === 'buffer') {
          setSelectedSlotId(null);
          setSelectedFflSectorCode(null);
          setSelectedBufferUcId(hit.uc.id);
        } else if (hit?.kind === 'slot') {
          setSelectedBufferUcId(null);
          setSelectedFflSectorCode(null);
          setSelectedSlotId(hit.slot.id);
        } else if (hit?.kind === 'ffl') {
          setSelectedSlotId(null);
          setSelectedBufferUcId(null);
          setSelectedFflSectorCode(hit.code);
        }
      };

      const onPointerCancel = () => {
        walkState.draggingLook = false;
      };

      let lastHoverCheck = 0;
      const onPointerMove = (e: PointerEvent) => {
        if (walkState.active && walkState.draggingLook) {
          const dx = e.clientX - walkState.lastPtrX;
          const dy = e.clientY - walkState.lastPtrY;
          walkState.lastPtrX = e.clientX;
          walkState.lastPtrY = e.clientY;
          const totalDist = Math.hypot(e.clientX - downX, e.clientY - downY);
          if (totalDist > 3) {
            const lookSensitivity = 0.0044;
            walkState.targetYaw += dx * lookSensitivity;
            walkState.targetPitch = Math.max(
              WALK_MIN_PITCH,
              Math.min(
                WALK_MAX_PITCH,
                walkState.targetPitch + dy * lookSensitivity
              )
            );
            renderer.domElement.style.cursor = 'grabbing';
            requestRender();
          }
          return;
        }

        const now = performance.now();
        if (now - lastHoverCheck < 35) return;
        lastHoverCheck = now;
        const hit = getHitTarget(e.clientX, e.clientY);
        if (hit?.kind === 'buffer') {
          setHoveredSlotId(null);
          setHoveredFflSectorCode(null);
          setHoveredBufferUcId(hit.uc.id);
          renderer.domElement.style.cursor = 'pointer';
        } else if (hit?.kind === 'slot') {
          setHoveredBufferUcId(null);
          setHoveredFflSectorCode(null);
          setHoveredSlotId(hit.slot.id);
          renderer.domElement.style.cursor = 'pointer';
        } else if (hit?.kind === 'ffl') {
          setHoveredSlotId(null);
          setHoveredBufferUcId(null);
          setHoveredFflSectorCode(hit.code);
          renderer.domElement.style.cursor = 'pointer';
        } else {
          setHoveredSlotId(null);
          setHoveredBufferUcId(null);
          setHoveredFflSectorCode(null);
          renderer.domElement.style.cursor = 'grab';
        }
      };

      window.addEventListener('keydown', onKeyDown, { passive: false });
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onWindowBlur);
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointercancel', onPointerCancel);

      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(1, entry.contentRect.width);
          const h = Math.max(1, entry.contentRect.height);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
          requestRender();
        }
      });
      resizeObserver.observe(container);

      return () => {
        disposed = true;
        if (rafId) cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        controls.removeEventListener('change', requestRender);
        controls.removeEventListener('start', cancelCameraTween);
        controls.dispose();
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onWindowBlur);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        walkControlRef.current = null;

        const disposeGroup = (group: THREE.Group) => {
          group.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry.dispose();
              if (Array.isArray(obj.material)) {
                obj.material.forEach((m) => m.dispose());
              } else {
                obj.material.dispose();
              }
            }
          });
        };
        disposeGroup(dividingWallGroup);
        disposeGroup(eastDocksGroup);
        dock6Truck.textures.forEach((tex) => tex.dispose());
        fflAnnex.dispose();
        disposeGroup(pickingRouteGroup);
        disposeGroup(forklift1);
        disposeGroup(forklift2);
        clearBufferDockGroup();

        insulatedPanelTexture.dispose();
        floorGeo.dispose();
        floorMat.dispose();
        floorTexture.dispose();
        fflFloorTexture.dispose();
        uprightGeo.dispose();
        uprightMat.dispose();
        beamGeo.dispose();
        beamMat.dispose();
        slotGeo.dispose();
        slotMat.dispose();
        hitSlotMat.dispose();
        outlineEdgesGeo.dispose();
        outlineMat.dispose();
        envRT.dispose();
        pmrem.dispose();
        renderer.dispose();
      };
    } catch {
      setWebglError('No se pudo inicializar el motor 3D WebGL en este dispositivo.');
    }
  }, [slots]);

  return (
    <div className={standalone ? 'w-screen h-dvh overflow-hidden bg-slate-200' : 'space-y-4'}>
      {/* Structural Summary Header (hidden in standalone 3D-only app) */}
      {!standalone && (
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Box className="w-4 h-4 text-sky-800" />
            <span>
              Plano 3D del CDR — Nave de Racks (Calles 5 a 1), Calle 0, Calle PAN y Docks
            </span>
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Nave de racks (Calles 5–1) separada por pared divisoria de Calle 0 y Calle PAN, con los 7 Docks de carga sobre el lateral este (lado Calle PAN).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-slate-700">
          <div>
            Posiciones: <strong>{layoutStats.totalSlots.toLocaleString('es-AR')}</strong>
          </div>
          <div>
            Picking: <strong>{layoutStats.pickingCount}</strong> · Pulmón:{' '}
            <strong>{layoutStats.storageCount}</strong>
          </div>
          <div>
            Stock cargado:{' '}
            <button
              type="button"
              onClick={async () => {
                await exitFullscreenIfActive();
                onOpenSkuList?.({
                  title: 'SKUs con Stock en Picking (Mapeados en 3D)',
                  subtitle: `${slotMappings.mappedPicking} posiciones de picking ocupadas (${slotMappings.pickingSkuIds.length} SKUs distintos)`,
                  skuIds: slotMappings.pickingSkuIds,
                  highlightMetric: 'picking',
                });
              }}
              title="Ver listado de SKUs con stock en picking"
              className="font-semibold text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 cursor-pointer"
            >
              {slotMappings.mappedPicking} pick
            </button>{' '}
            ·{' '}
            <button
              type="button"
              onClick={async () => {
                await exitFullscreenIfActive();
                onOpenSkuList?.({
                  title: 'SKUs con Stock en Almacenamiento / Pulmón (Mapeados en 3D)',
                  subtitle: `${slotMappings.mappedStorage} posiciones de pulmón ocupadas (${slotMappings.storageSkuIds.length} SKUs distintos)`,
                  skuIds: slotMappings.storageSkuIds,
                });
              }}
              title="Ver listado de SKUs con stock en almacenamiento"
              className="font-semibold text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 cursor-pointer"
            >
              {slotMappings.mappedStorage} pulmón
            </button>
            {slotMappings.mappedPrepared > 0 && (
              <>
                {' '}· <strong className="text-teal-800">{slotMappings.mappedPrepared}</strong> desp.
              </>
            )}
          </div>
          {bufferSummary.totalUcs > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await exitFullscreenIfActive();
                  onOpenSkuList?.({
                    title: 'SKUs en Buffer de Almacenamiento (Simulados en Dock 3D)',
                    subtitle: `${bufferSummary.totalUcs} UCs · ${bufferSummary.totalBoxes.toLocaleString(
                      'es-AR'
                    )} bultos${
                      bufferSummary.oldestUc
                        ? ` · UC más vieja ${bufferSummary.oldestUc.uc} (${bufferSummary.oldestUc.ageDays}d)`
                        : ''
                    }`,
                    skuIds: bufferSummary.skuIds,
                  });
                }}
                title="Ver SKUs ubicados en el Buffer de Almacenamiento"
                className={`font-semibold hover:underline underline-offset-2 cursor-pointer ${
                  bufferSummary.hasAlarm
                    ? 'text-red-700 hover:text-red-900'
                    : 'text-indigo-700 hover:text-indigo-900'
                }`}
              >
                Buffer Dock: {bufferSummary.totalUcs} UCs
                {bufferSummary.oldestUc ? ` (máx. ${bufferSummary.oldestUc.ageDays}d)` : ''}
              </button>
              {bufferSummary.hasAlarm && (
                <button
                  type="button"
                  onClick={() => {
                    setShowBufferDock(true);
                    setVisibleParts((prev) => ({ ...prev, docks_east: true }));
                    if (sortedBufferUcs[0]) {
                      setSelectedSlotId(null);
                      setSelectedBufferUcId(sortedBufferUcs[0].id);
                    }
                    cameraPresetRef.current?.('docks_buffer');
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 text-white hover:bg-red-700 text-[11px] font-semibold"
                  title="Enfocar las UCs vencidas (>4 días) en el sector Docks 3D"
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span>ALARMA &gt;4d ({bufferSummary.overdueCount})</span>
                </button>
              )}
            </div>
          )}
          {blockedSlotIds.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                await exitFullscreenIfActive();
                const blockedSkuIds = Array.from(
                  new Set(
                    blockedSlotIds.flatMap((slotId) =>
                      (slotMappings.bySlot.get(slotId) || []).map((e) => e.sku.id)
                    )
                  )
                );
                onOpenSkuList?.({
                  title: 'SKUs en Posiciones Bloqueadas',
                  subtitle: `${blockedSlotIds.length} posiciones bloqueadas en el depósito 3D`,
                  skuIds: blockedSkuIds,
                  highlightMetric: 'picking',
                });
              }}
              title="Ver SKUs ubicados en posiciones bloqueadas"
              className="text-red-700 hover:text-red-900 font-semibold hover:underline underline-offset-2 cursor-pointer"
            >
              Bloqueadas: {blockedSlotIds.length}
            </button>
          )}
        </div>
      </div>
      )}

      {/* Interactive 3D Viewport Stage */}
      <div
        ref={stageRef}
        className={
          isFallbackFullscreen
            ? 'fixed inset-0 z-50 w-screen h-screen bg-slate-200 overflow-hidden'
            : isFullscreen || standalone
              ? 'relative bg-slate-200 w-full h-full overflow-hidden'
              : 'relative bg-slate-200 border border-slate-300 rounded-md overflow-hidden h-[620px] min-h-[480px]'
        }
      >
        {webglError ? (
          <div className="w-full h-full flex items-center justify-center p-6 text-center">
            <div className="max-w-md bg-white border border-slate-200 rounded-md p-5 space-y-2">
              <AlertTriangle className="w-6 h-6 text-amber-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-900">{webglError}</div>
              <p className="text-xs text-slate-600">
                {standalone
                  ? 'Activá la aceleración por hardware o probá en un navegador compatible con WebGL.'
                  : 'Podés seguir operando con la Cola de Reaprovisionamiento y el Historial de Cargas.'}
              </p>
            </div>
          </div>
        ) : (
          <div ref={mountRef} className="w-full h-full" />
        )}

        {/* Top-Left Compact Title & Legend */}
        <div className="absolute top-3 left-3 max-w-[calc(100%-15rem)] bg-white/95 border border-slate-200 rounded-md px-3 py-2 text-[11px] text-slate-700 shadow-sm pointer-events-none">
          {standalone && (
            <div className="flex items-center gap-2 pb-1.5 mb-1.5 border-b border-slate-100">
              <span className="font-semibold text-slate-900 text-xs tracking-tight whitespace-nowrap">
                Modelo 3D · CDR + FFL
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
                {layoutStats.totalSlots.toLocaleString('es-AR')} pos.
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {colorMode === 'sectors' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" />
                  Picking (C0, PAN, C1 N1–2, C2 N1, C3 N1 imp.)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-500 inline-block" />
                  Almacenamiento (N1–N5)
                </span>
                {(!standalone || slotMappings.mappedPrepared > 0) && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" />
                    Despacho prep. ({slotMappings.mappedPrepared})
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-violet-500 inline-block" />
                  C1 Impar N6
                </span>
                {(!standalone || blockedSlotIds.length > 0) && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
                    Bloqueada ({blockedSlotIds.length})
                  </span>
                )}
                {showPickingRoute && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                    Recorrido Picking
                  </span>
                )}
                {bufferSummary.totalUcs > 0 && showBufferDock && (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-xs inline-block ${
                        bufferSummary.hasAlarm ? 'bg-red-600' : 'bg-indigo-600'
                      }`}
                    />
                    Buffer Dock ({bufferSummary.totalUcs} UCs
                    {bufferSummary.overdueCount > 0
                      ? ` · ${bufferSummary.overdueCount} >4d`
                      : ''}
                    )
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
                  Quiebre / Bloqueada ({blockedSlotIds.length})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                  Alerta Alta / Venc. Pedido
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                  Picking Cubierto
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-500 inline-block" />
                  Stock en Almacenamiento
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" />
                  Despacho prep. ({slotMappings.mappedPrepared})
                </span>
                {bufferSummary.totalUcs > 0 && showBufferDock && (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-xs inline-block ${
                        bufferSummary.hasAlarm ? 'bg-red-600' : 'bg-indigo-600'
                      }`}
                    />
                    Buffer Dock ({bufferSummary.totalUcs} UCs)
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {/* Top-Right Hover Coordinate Badge + Fullscreen Button */}
        <div className="absolute top-3 right-3 flex items-center gap-2 z-10">
          {hoveredBufferUc && (
            <div
              className={`px-2.5 py-1.5 rounded text-[11px] font-mono tabular-nums pointer-events-none text-white ${
                hoveredBufferUc.ageDays > 4
                  ? 'bg-red-700'
                  : hoveredBufferUc.ageDays >= 3
                    ? 'bg-amber-700'
                    : 'bg-indigo-800'
              }`}
            >
              Buffer Dock · UC {hoveredBufferUc.uc} · {hoveredBufferUc.ageDays}d
              {hoveredBufferUc.ageDays > 4 ? ' (ALARMA >4d)' : ''} ·{' '}
              {hoveredBufferUc.totalQty.toLocaleString('es-AR')} b.
            </div>
          )}
          {hoveredFflSector && !hoveredBufferUc && !hoveredSlotId && (() => {
            const hoveredZone = resolveFflSectorZone(
              hoveredFflSector.code,
              fflSectorNames,
              fflZoneOverrides
            );
            return (
              <div
                className={`px-2.5 py-1.5 rounded text-[11px] font-mono tabular-nums pointer-events-none text-white ${
                  hoveredZone === 'cdr' ? 'bg-sky-800' : 'bg-violet-800'
                }`}
              >
                {hoveredZone === 'cdr' ? 'CDR' : 'FFL'} ·{' '}
                {fflSectorNames[hoveredFflSector.code]?.trim() ||
                  hoveredFflSector.defaultLabel}{' '}
                ({hoveredFflSector.code}) · {hoveredFflSector.dimensionsLabel}
              </div>
            );
          })()}
          {hoveredSlotId && !hoveredBufferUc && (
            <div
              className={`px-2.5 py-1.5 rounded text-[11px] font-mono tabular-nums pointer-events-none text-white ${
                blockedSet.has(hoveredSlotId)
                  ? 'bg-red-700'
                  : hoveredPreparedEntries.length > 0
                    ? 'bg-teal-800'
                    : 'bg-slate-900'
              }`}
            >
              Posición: {hoveredSlotId}
              {blockedSet.has(hoveredSlotId)
                ? ' (Bloqueada)'
                : hoveredPreparedEntries.length > 0
                  ? ` · UC ${hoveredPreparedEntries[0].uc} · Suc. ${hoveredPreparedEntries[0].branchCode}`
                  : ''}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (walkMode) {
                walkControlRef.current?.exit(true);
              } else {
                setDockCollapsed(false);
                walkControlRef.current?.enter();
              }
            }}
            className={`inline-flex items-center gap-1.5 border px-2.5 py-1.5 rounded text-[11px] font-medium shadow-sm whitespace-nowrap ${
              walkMode
                ? 'bg-emerald-700 hover:bg-emerald-800 border-emerald-800 text-white'
                : 'bg-sky-800 hover:bg-sky-900 border-sky-900 text-white'
            }`}
            title={
              walkMode
                ? 'Volver a cámara orbital aérea (Esc)'
                : 'Caminar a nivel de piso por las calles del depósito con las teclas de dirección'
            }
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>{walkMode ? 'Salir de Piso' : 'Recorrido a Piso'}</span>
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 bg-white/95 hover:bg-white border border-slate-300 text-slate-800 px-2.5 py-1.5 rounded text-[11px] font-medium shadow-sm whitespace-nowrap"
            title={
              fullscreenActive
                ? 'Salir de pantalla completa'
                : 'Ver modelo 3D en pantalla completa'
            }
          >
            {fullscreenActive ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Salir</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Pantalla completa</span>
              </>
            )}
          </button>
        </div>

        {/* Selected Slot Inspector Card (Bottom-Left) */}
        {selectedSlot && (
          <div className="absolute bottom-24 left-3 w-80 max-w-[calc(100%-1.5rem)] bg-white border border-slate-200 rounded-md shadow-md p-3 text-xs z-10">
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <div className="font-mono font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <MapPin
                    className={`w-3.5 h-3.5 ${
                      blockedSet.has(selectedSlot.id)
                        ? 'text-red-600'
                        : selectedPreparedEntries.length > 0 &&
                            selectedSlotEntries.length === 0
                          ? 'text-teal-700'
                          : 'text-sky-700'
                    }`}
                  />
                  <span>{selectedSlot.id}</span>
                </div>
                {!(selectedPreparedEntries.length > 0 && selectedSlotEntries.length === 0) && (
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {selectedSlot.aisle === 'PAN'
                      ? `Calle PAN · Pos. ${selectedSlot.position} · Nivel ${selectedSlot.level}`
                      : selectedSlot.aisle === 0
                        ? `Calle 0 · Pos. ${selectedSlot.position} · Nivel ${selectedSlot.level}`
                        : `Calle ${selectedSlot.aisle} · Pos. ${selectedSlot.position} (lado ${selectedSlot.side}) · Nivel ${selectedSlot.level}`}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onToggleBlockedSlot && (
                  <button
                    type="button"
                    onClick={() => onToggleBlockedSlot(selectedSlot.id)}
                    className={`p-1.5 rounded border transition-colors ${
                      blockedSet.has(selectedSlot.id)
                        ? 'bg-red-600 text-white border-red-700 hover:bg-red-700'
                        : 'bg-white text-slate-600 border-slate-200 hover:text-red-600 hover:border-red-200 hover:bg-red-50'
                    }`}
                    title={
                      blockedSet.has(selectedSlot.id)
                        ? 'Desbloquear posición'
                        : 'Bloquear posición'
                    }
                    aria-label={
                      blockedSet.has(selectedSlot.id)
                        ? 'Desbloquear posición'
                        : 'Bloquear posición'
                    }
                  >
                    {blockedSet.has(selectedSlot.id) ? (
                      <Unlock className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedSlotId(null)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                  aria-label="Cerrar inspector de posición"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {selectedPreparedEntries.length > 0 && selectedSlotEntries.length === 0 ? (
              <div className="mt-2.5 space-y-1.5 max-h-36 overflow-y-auto">
                {selectedPreparedEntries.map((prep, idx) => (
                  <div
                    key={`${prep.uc}-${prep.branchCode}-${idx}`}
                    className="p-2.5 rounded bg-teal-50 border border-teal-200 space-y-1 text-xs font-mono tabular-nums"
                  >
                    <div className="flex items-center justify-between gap-2 text-teal-950">
                      <span className="text-slate-600">UC</span>
                      <strong>{prep.uc}</strong>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-teal-950">
                      <span className="text-slate-600">Sucursal</span>
                      <strong>{prep.branchCode}</strong>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={`px-2 py-0.5 rounded font-medium ${
                      selectedSlot.role === 'picking'
                        ? 'bg-sky-50 text-sky-900 border border-sky-200'
                        : 'bg-slate-100 text-slate-800 border border-slate-200'
                    }`}
                  >
                    {selectedSlot.role === 'picking' ? 'Sector Picking' : 'Sector Almacenamiento'}
                  </span>
                  {PICKING_ROUTE_INDEX_MAP.has(selectedSlot.id) && (
                    <span className="px-2 py-0.5 rounded font-mono font-semibold bg-emerald-50 text-emerald-900 border border-emerald-200">
                      Recorrido #{PICKING_ROUTE_INDEX_MAP.get(selectedSlot.id)} / {PICKING_ROUTE_SEQUENCE.length}
                    </span>
                  )}
                  {selectedSlot.isExceptionLevel6 && (
                    <span className="px-2 py-0.5 rounded font-medium bg-violet-50 text-violet-900 border border-violet-200">
                      Nivel 6 (C1 Impar, misma altura total)
                    </span>
                  )}
                  {isReducedHeightSlot(selectedSlot.aisle, selectedSlot.side, selectedSlot.level) && (
                    <span className="px-2 py-0.5 rounded font-medium bg-sky-50 text-sky-900 border border-sky-200">
                      Altura reducida (N1+N2 = 1 nivel)
                    </span>
                  )}
                  {isFloorPalletSlot(selectedSlot.aisle, selectedSlot.side, selectedSlot.level) && (
                    <span className="px-2 py-0.5 rounded font-medium bg-amber-50 text-amber-900 border border-amber-200">
                      Pallet en piso (sin larguero)
                    </span>
                  )}
                  {selectedSlot.aisle === 5 && (
                    <span className="px-2 py-0.5 rounded font-medium bg-slate-100 text-slate-700 border border-slate-200">
                      Calle 5 Lateral Único
                    </span>
                  )}
                  {selectedSlot.aisle === 0 && (
                    <span className="px-2 py-0.5 rounded font-medium bg-emerald-50 text-emerald-900 border border-emerald-200">
                      Calle 0 (Separada por pared)
                    </span>
                  )}
                  {selectedSlot.aisle === 'PAN' && (
                    <span className="px-2 py-0.5 rounded font-medium bg-emerald-50 text-emerald-900 border border-emerald-200">
                      Calle PAN (Lado Docks)
                    </span>
                  )}
                  {blockedSet.has(selectedSlot.id) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium bg-red-50 text-red-700 border border-red-200">
                      <Lock className="w-3 h-3" />
                      Bloqueada
                    </span>
                  )}
                </div>

                {(!standalone || selectedSlotEntries.length > 0) && (
                <div className="mt-2.5 space-y-1.5 max-h-36 overflow-y-auto">
                  {selectedSlotEntries.length === 0 ? (
                    <div className="text-[11px] text-slate-500">
                      Sin SKUs asignados en el archivo actual en esta coordenada.
                    </div>
                  ) : (
                    selectedSlotEntries.slice(0, 6).map((entry) => {
                      const { sku } = entry;
                      const task = slotMappings.taskMap.get(sku.id.toUpperCase());
                      return (
                        <div
                          key={sku.id}
                          className="p-2 rounded bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-semibold text-slate-900 truncate">
                              {sku.id} · {sku.name}
                            </div>
                            <div className="text-[11px] text-slate-700 font-mono tabular-nums">
                              En pos.: <strong>{entry.slotQty} b</strong>
                              {entry.reservedPurchaseQty > 0 && (
                                <span className="text-sky-800">
                                  {' '}
                                  (Disp {entry.availableQty} + Res.Comp {entry.reservedPurchaseQty})
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                              Total SKU — Pick: {sku.stockPicking} b · Pulmón: {sku.stockReserve} b
                              {task ? ` · ${task.urgency}` : ''}
                            </div>
                          </div>
                          {onSelectSku && (
                            <button
                              type="button"
                              onClick={async () => {
                                await exitFullscreenIfActive();
                                onSelectSku(sku.id);
                              }}
                              className="p-1 text-sky-800 hover:bg-sky-100 rounded shrink-0"
                              title="Abrir detalle de SKU"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                )}

                {selectedPreparedEntries.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {selectedPreparedEntries.map((prep, idx) => (
                      <div
                        key={`${prep.uc}-${prep.branchCode}-${idx}`}
                        className="px-2.5 py-1.5 rounded bg-teal-50 border border-teal-200 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-teal-950"
                      >
                        <span>UC: <strong>{prep.uc}</strong></span>
                        <span>Sucursal: <strong>{prep.branchCode}</strong></span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Selected Buffer UC Inspector Card (Bottom-Left) */}
        {selectedBufferUc && !selectedSlot && (
          <div className="absolute bottom-24 left-3 w-80 max-w-[calc(100%-1.5rem)] bg-white border border-slate-200 rounded-md shadow-md p-3 text-xs z-10">
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <div className="font-mono font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <Box
                    className={`w-3.5 h-3.5 ${
                      selectedBufferUc.ageDays > 4
                        ? 'text-red-600'
                        : selectedBufferUc.ageDays >= 3
                          ? 'text-amber-600'
                          : 'text-indigo-700'
                    }`}
                  />
                  <span>UC {selectedBufferUc.uc}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Buffer de Almacenamiento · Simulada en sector Docks
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBufferUcId(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Cerrar inspector de UC en buffer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
              <span
                className={`px-2 py-0.5 rounded font-semibold border ${
                  selectedBufferUc.ageDays > 4
                    ? 'bg-red-50 text-red-800 border-red-200'
                    : selectedBufferUc.ageDays >= 3
                      ? 'bg-amber-50 text-amber-900 border-amber-200'
                      : 'bg-indigo-50 text-indigo-900 border-indigo-200'
                }`}
              >
                {selectedBufferUc.ageDays > 4
                  ? `ALARMA: ${selectedBufferUc.ageDays} días (> 4d)`
                  : `Antigüedad: ${selectedBufferUc.ageDays} ${
                      selectedBufferUc.ageDays === 1 ? 'día' : 'días'
                    }`}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                {selectedBufferUc.totalQty.toLocaleString('es-AR')} bultos
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-50 text-slate-700 border border-slate-200">
                {selectedBufferUc.stockType}
              </span>
            </div>

            <div className="mt-2 text-[11px] text-slate-600 space-y-0.5 font-mono tabular-nums">
              <div>
                F. Creación:{' '}
                <strong className="text-slate-900">
                  {selectedBufferUc.createdDateIso ||
                    selectedBufferUc.createdDateRaw ||
                    'Sin fecha en archivo'}
                </strong>
              </div>
              <div className="truncate" title={selectedBufferUc.locationLabel}>
                Origen CSV: <span className="text-slate-800">{selectedBufferUc.locationLabel}</span>
              </div>
            </div>

            <div className="mt-2.5 space-y-1.5 max-h-36 overflow-y-auto">
              {selectedBufferUc.items.map((item) => (
                <div
                  key={item.skuId}
                  className="p-2 rounded bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-900 truncate">
                      {item.skuId} · {item.skuName}
                    </div>
                    <div className="text-[11px] text-slate-700 font-mono tabular-nums">
                      En UC: <strong>{item.qty.toLocaleString('es-AR')} b.</strong>
                    </div>
                  </div>
                  {onSelectSku && (
                    <button
                      type="button"
                      onClick={async () => {
                        await exitFullscreenIfActive();
                        onSelectSku(item.skuId);
                      }}
                      className="p-1 text-sky-800 hover:bg-sky-100 rounded shrink-0"
                      title="Abrir detalle de SKU"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Selected FFL / CDR Annex Sector Inspector Card (Bottom-Left) */}
        {selectedFflSector && !selectedSlot && !selectedBufferUc && (() => {
          const selectedZone = resolveFflSectorZone(
            selectedFflSector.code,
            fflSectorNames,
            fflZoneOverrides
          );
          return (
            <div className="absolute bottom-24 left-3 w-80 max-w-[calc(100%-1.5rem)] bg-white border border-slate-200 rounded-md shadow-md p-3 text-xs z-10">
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                <div>
                  <div className="font-mono font-bold text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                    <span
                      className="inline-flex items-center justify-center px-1.5 py-0.5 rounded text-[11px] text-white font-bold"
                      style={{ backgroundColor: selectedFflSector.badgeColor }}
                    >
                      {selectedFflSector.code}
                    </span>
                    <span
                      className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        selectedZone === 'cdr'
                          ? 'bg-sky-700 text-white'
                          : 'bg-violet-700 text-white'
                      }`}
                    >
                      {selectedZone === 'cdr' ? 'CDR' : 'FFL'}
                    </span>
                    <span>
                      {fflSectorNames[selectedFflSector.code]?.trim() ||
                        selectedFflSector.defaultLabel}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                    {selectedZone === 'cdr'
                      ? 'Pertenece a CDR (Frente Calle 5)'
                      : 'FFL (Frente Calle 5)'}{' '}
                    · {selectedFflSector.dimensionsLabel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedFflSectorCode(null)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                  aria-label="Cerrar inspector de sector"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="mt-2 text-[11px] text-slate-600 leading-relaxed">
                {selectedFflSector.notes}
              </p>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-700">
                  Pertenece a:
                </span>
                <div className="inline-flex rounded border border-slate-300 overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setFflZoneOverrides((prev) => ({
                        ...prev,
                        [selectedFflSector.code]: 'ffl',
                      }))
                    }
                    className={`px-2.5 py-0.5 text-[11px] font-semibold ${
                      selectedZone === 'ffl'
                        ? 'bg-violet-700 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    FFL
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFflZoneOverrides((prev) => ({
                        ...prev,
                        [selectedFflSector.code]: 'cdr',
                      }))
                    }
                    className={`px-2.5 py-0.5 text-[11px] font-semibold border-l border-slate-300 ${
                      selectedZone === 'cdr'
                        ? 'bg-sky-700 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    CDR
                  </button>
                </div>
              </div>

              <div className="mt-2.5">
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Nombre del sector ({selectedFflSector.code})
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={fflSectorNames[selectedFflSector.code] || ''}
                    onChange={(e) =>
                      setFflSectorNames((prev) => ({
                        ...prev,
                        [selectedFflSector.code]: e.target.value,
                      }))
                    }
                    placeholder={`Asignar nombre a ${selectedFflSector.code}...`}
                    className="flex-1 min-w-0 px-2 py-1 text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-700"
                  />
                  {fflSectorNames[selectedFflSector.code] && (
                    <button
                      type="button"
                      onClick={() =>
                        setFflSectorNames((prev) => {
                          const next = { ...prev };
                          delete next[selectedFflSector.code];
                          return next;
                        })
                      }
                      className="px-2 py-1 text-[11px] border border-slate-300 rounded text-slate-600 hover:bg-slate-50"
                      title="Limpiar nombre"
                    >
                      Borrar
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-100">
                <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wide mb-1.5">
                  Sectores en el plano ({FFL_SECTORS.length})
                </div>
                <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                  {FFL_SECTORS.map((s) => {
                    const active = s.code === selectedFflSector.code;
                    const customName = fflSectorNames[s.code]?.trim();
                    const displayName = customName || s.defaultLabel;
                    const hasDistinctName =
                      Boolean(customName) || s.defaultLabel !== `Sector ${s.code}`;
                    const sZone = resolveFflSectorZone(s.code, fflSectorNames, fflZoneOverrides);
                    return (
                      <button
                        key={s.code}
                        type="button"
                        onClick={() => setSelectedFflSectorCode(s.code)}
                        className={`px-1.5 py-0.5 rounded text-[10px] border transition-colors ${
                          active
                            ? 'bg-amber-600 text-white border-amber-700 font-bold'
                            : sZone === 'cdr'
                              ? 'bg-sky-50 text-sky-900 border-sky-300 font-semibold'
                              : hasDistinctName
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-300 font-semibold'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                        title={`${sZone.toUpperCase()} · ${s.code} · ${displayName}`}
                      >
                        {hasDistinctName ? displayName : s.code}
                        {sZone === 'cdr' ? ' (CDR)' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Unified Collapsible Bottom Control Dock */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-max max-w-[calc(100%-1.5rem)] bg-white border border-slate-300 rounded-md shadow-md px-3 py-2 z-10">
          {dockCollapsed ? (
            <button
              type="button"
              onClick={() => setDockCollapsed(false)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 whitespace-nowrap"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              <span>
                {walkMode
                  ? `Recorrido a Piso · ${walkLocationLabel}`
                  : 'Mostrar controles 3D'}
              </span>
            </button>
          ) : walkMode ? (
            <div className="space-y-2 text-xs">
              {/* Walk Mode Bar: Live Street Location + Quick Street Jumps + Color Mode + Exit */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded px-2 py-1 whitespace-nowrap">
                  <Compass className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>A nivel piso · {walkLocationLabel}</span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {WALK_START_POINTS.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => walkControlRef.current?.teleport(sp.id)}
                      className={`px-2 py-1 rounded border text-[11px] font-medium whitespace-nowrap ${
                        activeWalkStart === sp.id
                          ? 'bg-sky-800 text-white border-sky-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                      title={`Ir a ${sp.label}`}
                    >
                      {sp.shortLabel}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded border border-slate-200 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setColorMode('sectors')}
                      className={`px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                        colorMode === 'sectors'
                          ? 'bg-sky-800 text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Sectores
                    </button>
                    <button
                      type="button"
                      onClick={() => setColorMode('stock')}
                      className={`px-2 py-1 text-[11px] font-medium whitespace-nowrap border-l border-slate-200 ${
                        colorMode === 'stock'
                          ? 'bg-sky-800 text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Stock
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => walkControlRef.current?.exit(true)}
                    className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 rounded text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    title="Volver a cámara orbital (Esc)"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Vista Orbital</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockCollapsed(true)}
                    className="p-1 text-slate-500 hover:text-slate-800"
                    title="Colapsar controles"
                    aria-label="Colapsar controles"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                <span>
                  <strong className="font-mono text-slate-800">↑ ↓ ← →</strong> caminar
                </span>
                <span>·</span>
                <span>
                  <strong className="font-mono text-slate-800">A S D W</strong> girar vista
                </span>
                <span>·</span>
                <span>
                  <strong className="font-mono text-slate-800">+ / -</strong> zoom
                </span>
                <span>·</span>
                <span>
                  <strong className="text-slate-800">Clic en posición</strong> ver contenido
                </span>
                <span>·</span>
                <span>
                  <strong className="font-mono text-slate-800">Shift</strong> acelerar
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              {/* Top Row: Dock Tabs + Quick Reset / Collapse */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                <div className="inline-flex rounded border border-slate-200 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setDockTab('racks')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 font-medium whitespace-nowrap ${
                      dockTab === 'racks'
                        ? 'bg-sky-800 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Box className="w-3.5 h-3.5" />
                    <span>{standalone ? 'Racks y Calles' : 'Racks y Stock'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockTab('parts')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 font-medium whitespace-nowrap border-l border-slate-200 ${
                      dockTab === 'parts'
                        ? 'bg-sky-800 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      Sectores ({WAREHOUSE_PARTS.filter((p) => visibleParts[p.id]).length}/{WAREHOUSE_PARTS.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockTab('views')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 font-medium whitespace-nowrap border-l border-slate-200 ${
                      dockTab === 'views'
                        ? 'bg-sky-800 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Focus className="w-3.5 h-3.5" />
                    <span>Vistas</span>
                  </button>
                </div>

                {/* Primary Model Area Filter: Todo / CDR / FFL */}
                <div className="inline-flex rounded border border-violet-200 overflow-hidden bg-slate-50">
                  <button
                    type="button"
                    onClick={() => applyFacilityFilter('all')}
                    className={`px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                      facilityFilter === 'all'
                        ? 'bg-slate-800 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                    title="Mostrar CDR y FFL juntos"
                  >
                    Todo
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFacilityFilter('cdr')}
                    className={`px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap border-l border-slate-200 ${
                      facilityFilter === 'cdr'
                        ? 'bg-sky-700 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                    title="Ver solo el depósito CDR"
                  >
                    Solo CDR
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFacilityFilter('ffl')}
                    className={`px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap border-l border-slate-200 ${
                      facilityFilter === 'ffl'
                        ? 'bg-violet-700 text-white'
                        : 'bg-white text-violet-900 hover:bg-violet-50'
                    }`}
                    title="Visualizar FFL por separado"
                  >
                    Solo FFL
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="hidden lg:inline text-[11px] text-slate-500 whitespace-nowrap">
                    <strong className="font-mono text-slate-700">ASDW</strong> girar ·{' '}
                    <strong className="font-mono text-slate-700">+/-</strong> zoom
                  </span>
                  <button
                    type="button"
                    onClick={showAllParts}
                    className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 rounded text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    title="Mostrar todo el depósito y centrar cámara"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Ver todo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockCollapsed(true)}
                    className="p-1 text-slate-500 hover:text-slate-800"
                    title="Colapsar controles"
                    aria-label="Colapsar controles"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Tab 1: Racks, Aisles & Picking Route Controls */}
              {dockTab === 'racks' && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {!standalone && (
                  <div className="inline-flex rounded border border-slate-200 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setColorMode('sectors')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 font-medium whitespace-nowrap ${
                        colorMode === 'sectors'
                          ? 'bg-sky-800 text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Sectores</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setColorMode('stock')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 font-medium whitespace-nowrap ${
                        colorMode === 'stock'
                          ? 'bg-sky-800 text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Stock / Alertas</span>
                    </button>
                  </div>
                  )}

                  <select
                    value={String(aisleFilter)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAisleFilter(val === 'ALL' ? 'ALL' : val === 'PAN' ? 'PAN' : Number(val));
                    }}
                    className="px-2.5 py-1 border border-slate-300 rounded text-xs text-slate-800 bg-white"
                    aria-label="Filtrar calle 3D"
                  >
                    <option value="ALL">Todas las Calles (5→0 y PAN)</option>
                    {[5, 4, 3, 2, 1].map((a) => (
                      <option key={a} value={a}>
                        Calle {a} {a === 5 ? '(1 lateral · 24 pos.)' : '(48 pos.)'}
                      </option>
                    ))}
                    <option value="0">Calle 0 (77 pos. · Picking)</option>
                    <option value="PAN">Calle PAN (31 pos. · Picking)</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setShowPickingRoute((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-medium whitespace-nowrap ${
                      showPickingRoute
                        ? 'bg-emerald-700 text-white border-emerald-800'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                    title="Mostrar u ocultar el recorrido de picking (C3 47↓ → C2↓ → C1↓ → C0↓ → PAN 1↑)"
                  >
                    <Route className="w-3.5 h-3.5" />
                    <span>Recorrido Picking</span>
                  </button>

                  {(!standalone || blockedSlotIds.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setOnlyBlocked((prev) => {
                        const next = !prev;
                        if (next) setOnlyPrepared(false);
                        return next;
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-medium whitespace-nowrap ${
                      onlyBlocked
                        ? 'bg-red-600 text-white border-red-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                    title="Filtrar solo posiciones bloqueadas"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Bloqueadas ({blockedSlotIds.length})</span>
                  </button>
                  )}

                  {!standalone && (
                  <button
                    type="button"
                    onClick={() => {
                      setOnlyPrepared((prev) => {
                        const next = !prev;
                        if (next) setOnlyBlocked(false);
                        return next;
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-medium whitespace-nowrap ${
                      onlyPrepared
                        ? 'bg-teal-700 text-white border-teal-800'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                    title="Filtrar solo sucursales preparadas (Reservado despacho)"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Despacho ({slotMappings.mappedPrepared})</span>
                  </button>
                  )}

                  {bufferSummary.totalUcs > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!showBufferDock) {
                          setShowBufferDock(true);
                          setVisibleParts((prev) => ({ ...prev, docks_east: true }));
                          cameraPresetRef.current?.('docks_buffer');
                        } else {
                          setShowBufferDock(false);
                          setSelectedBufferUcId(null);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-medium whitespace-nowrap ${
                        showBufferDock
                          ? bufferSummary.hasAlarm
                            ? 'bg-red-600 text-white border-red-700'
                            : 'bg-indigo-700 text-white border-indigo-800'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                      title="Mostrar u ocultar UCs del Buffer de Almacenamiento simuladas en el sector Docks"
                    >
                      <Box className="w-3.5 h-3.5" />
                      <span>
                        Buffer Dock ({bufferSummary.totalUcs})
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Tab 2: Toggle / Isolate the 4 Real Sectors */}
              {dockTab === 'parts' && (
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {WAREHOUSE_PARTS.map((part) => {
                    const isVisible = visibleParts[part.id];
                    const isIsolated = isolatedPartId === part.id;
                    return (
                      <div
                        key={part.id}
                        className={`inline-flex items-center rounded border text-[11px] overflow-hidden transition-colors ${
                          isIsolated
                            ? 'border-amber-600 bg-amber-50 text-amber-950'
                            : isVisible
                              ? 'border-slate-300 bg-white text-slate-800'
                              : 'border-slate-200 bg-slate-100 text-slate-400'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => togglePartVisibility(part.id)}
                          className="px-1.5 py-1 hover:bg-slate-200/60 border-r border-slate-200"
                          title={isVisible ? `Ocultar ${part.label}` : `Mostrar ${part.label}`}
                          aria-label={isVisible ? `Ocultar ${part.label}` : `Mostrar ${part.label}`}
                        >
                          {isVisible ? (
                            <Eye className="w-3.5 h-3.5 text-slate-700" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => focusPart(part.id)}
                          className="inline-flex items-center gap-1.5 px-2 py-1 font-medium hover:bg-sky-50 whitespace-nowrap"
                          title={`Enfocar ${part.label}`}
                        >
                          <span
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: isVisible ? part.accentColor : '#94a3b8' }}
                          />
                          <span>{part.label}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => (isIsolated ? showAllParts() : isolatePart(part.id))}
                          className={`px-1.5 py-1 border-l border-slate-200 text-[10px] font-semibold uppercase tracking-wide ${
                            isIsolated
                              ? 'bg-amber-600 text-white hover:bg-amber-700'
                              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                          title={
                            isIsolated
                              ? 'Salir de vista aislada y ver todo'
                              : `Ver solo ${part.label}`
                          }
                        >
                          {isIsolated ? 'Solo' : 'Aislar'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Tab 3: Camera Presets */}
              {dockTab === 'views' && (
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => cameraPresetRef.current?.('overview')}
                    className="px-2.5 py-1 border border-sky-700 bg-sky-800 text-white rounded hover:bg-sky-900 font-medium whitespace-nowrap"
                  >
                    Vista General
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraPresetRef.current?.('top')}
                    className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Plano Superior
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVisibleParts((prev) => ({ ...prev, ffl_annex: true }));
                      cameraPresetRef.current?.('ffl_annex');
                    }}
                    className="px-2.5 py-1 border border-violet-300 bg-violet-50 text-violet-900 rounded hover:bg-violet-100 font-medium whitespace-nowrap"
                  >
                    FFL
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraPresetRef.current?.('calle0pan')}
                    className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Calle 0 / PAN
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraPresetRef.current?.('docks_east')}
                    className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Docks (Lado PAN)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVisibleParts((prev) => ({ ...prev, docks_east: true }));
                      cameraPresetRef.current?.('dock6_truck');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-sky-300 bg-sky-50 text-sky-900 rounded hover:bg-sky-100 font-medium whitespace-nowrap"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Camión Dock 6</span>
                  </button>
                  {(!standalone || bufferSummary.totalUcs > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowBufferDock(true);
                      setVisibleParts((prev) => ({ ...prev, docks_east: true }));
                      cameraPresetRef.current?.('docks_buffer');
                    }}
                    className={`px-2.5 py-1 border rounded whitespace-nowrap ${
                      bufferSummary.hasAlarm
                        ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100 font-medium'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Buffer Dock ({bufferSummary.totalUcs})
                  </button>
                  )}
                  <button
                    type="button"
                    onClick={() => cameraPresetRef.current?.('picking')}
                    className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Picking C1–C3
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraPresetRef.current?.('exception6')}
                    className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    C1 Impar N6
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraPresetRef.current?.('calle5')}
                    className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Calle 5
                  </button>
                  <button
                    type="button"
                    onClick={() => walkControlRef.current?.enter()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-emerald-800 bg-emerald-700 text-white rounded hover:bg-emerald-800 font-medium whitespace-nowrap"
                  >
                    <Footprints className="w-3.5 h-3.5" />
                    <span>Recorrido a Piso</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

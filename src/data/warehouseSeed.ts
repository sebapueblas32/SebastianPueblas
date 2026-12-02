import {
  AbcClass,
  BranchGroup,
  BranchRecord,
  ColdZone,
  EngineWeights,
  PromoType,
  SkuItem,
  WeekDay,
  ZoneKey,
} from '../types/logistics';

export const ORDER_EXPIRATION_DAYS = 10;

export const WEEK_DAYS: Array<{ key: WeekDay; label: string; short: string }> = [
  { key: 'Lun', label: 'Lunes', short: 'L' },
  { key: 'Mar', label: 'Martes', short: 'M' },
  { key: 'Mié', label: 'Miércoles', short: 'X' },
  { key: 'Jue', label: 'Jueves', short: 'J' },
  { key: 'Vie', label: 'Viernes', short: 'V' },
  { key: 'Sáb', label: 'Sábado', short: 'S' },
  { key: 'Dom', label: 'Domingo', short: 'D' },
];

export const ZONE_KEY_BY_GROUP_ID: Record<string, ZoneKey> = {
  G1: 'bahia',
  G2: 'comodoro',
  G3: 'valle',
  G4: 'zona',
};

export const DEFAULT_BRANCH_GROUPS: BranchGroup[] = [
  {
    id: 'G1',
    zoneKey: 'bahia',
    code: 'BAHÍA',
    name: 'Bahía',
    regionLabel: 'Bahía Blanca · Punta Alta · Sur Bonaerense',
    branchCount: 38,
    pickingStartTime: '03:00',
    cutoffTime: '05:30',
    leadTimeMinutes: 75,
    dockGate: '',
    criticalityFactor: 1.3,
    active: true,
  },
  {
    id: 'G2',
    zoneKey: 'comodoro',
    code: 'COMODORO',
    name: 'Comodoro',
    regionLabel: 'Comodoro Rivadavia · Rada Tilly · Caleta Olivia',
    branchCount: 10,
    pickingStartTime: '05:15',
    cutoffTime: '08:00',
    leadTimeMinutes: 60,
    dockGate: '',
    criticalityFactor: 1.2,
    active: true,
  },
  {
    id: 'G3',
    zoneKey: 'valle',
    code: 'VALLE',
    name: 'Valle',
    regionLabel: 'Trelew · Rawson · Madryn · Valle Inferior',
    branchCount: 56,
    pickingStartTime: '07:45',
    cutoffTime: '10:30',
    leadTimeMinutes: 50,
    dockGate: '',
    criticalityFactor: 1.05,
    active: true,
  },
  {
    id: 'G4',
    zoneKey: 'zona',
    code: 'ZONA',
    name: 'Zona',
    regionLabel: 'Cercanía · Cordón Local y Alrededores',
    branchCount: 54,
    pickingStartTime: '10:45',
    cutoffTime: '14:00',
    leadTimeMinutes: 45,
    dockGate: '',
    criticalityFactor: 1.0,
    active: true,
  },
];

// Padrón oficial de sucursales por zona (Bahía, Comodoro, Valle, Zona)
export const OFFICIAL_BRANCHES_BY_ZONE: Record<'G1' | 'G2' | 'G3' | 'G4', number[]> = {
  // Bahía (38 sucursales)
  G1: [
    1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 15, 17, 18, 19, 23, 24, 25, 28,
    32, 33, 34, 35, 42, 44, 46, 49, 50, 51, 53, 54, 57, 68, 110, 128, 147,
    840, 6251,
  ],
  // Comodoro (10 sucursales)
  G2: [135, 138, 139, 140, 141, 142, 143, 144, 145, 146],
  // Valle (56 sucursales)
  G3: [
    58, 60, 61, 62, 63, 64, 65, 66, 69, 70, 74, 79, 80, 81, 82, 83, 84,
    92, 93, 95, 96, 99, 100, 101, 102, 103, 105, 107, 108, 113, 114, 115, 116, 117,
    118, 119, 121, 122, 123, 124, 125, 126, 127, 129, 130, 131, 132, 133,
    136, 137, 148, 150, 153, 157, 158, 160,
  ],
  // Zona (54 sucursales)
  G4: [
    7, 8, 14, 16, 20, 21, 22, 26, 27, 29, 30, 31, 36, 37, 38, 39, 40, 41,
    43, 45, 47, 48, 52, 55, 56, 59, 67, 72, 73, 75, 76, 77, 78, 85, 86,
    87, 88, 89, 90, 91, 94, 97, 98, 104, 106, 109, 111, 112, 120, 134,
    149, 151, 156, 159,
  ],
};

// Catálogo oficial de locales de Cooperativa Obrera (156 sucursales)
export const COOP_OBRERA_BRANCH_CATALOG: Record<number, { name: string; locality: string }> = {
  // Bahía (38)
  1: { name: 'Sucursal 1 · Ingeniero White', locality: 'Ingeniero White (Av. San Martín 3634)' },
  2: { name: 'Sucursal 2 · Villa Mitre', locality: 'Bahía Blanca (Washington 437)' },
  3: { name: 'Sucursal 3 · General Daniel Cerri', locality: 'General Cerri (Saavedra 462)' },
  4: { name: 'Sucursal 4 · Barrio Noroeste', locality: 'Bahía Blanca (Avellaneda 826)' },
  5: { name: 'Sucursal 5 · Belgrano Centro', locality: 'Bahía Blanca (Belgrano 45)' },
  6: { name: 'Sucursal 6 · 9 de Julio', locality: 'Bahía Blanca (9 de Julio 136)' },
  9: { name: 'Sucursal 9 · Barrio San Martín', locality: 'Bahía Blanca (Brickman 882)' },
  10: { name: 'Sucursal 10 · España Centro', locality: 'Bahía Blanca (España 737)' },
  11: { name: 'Sucursal 11 · Perito Moreno', locality: 'Bahía Blanca (Perito Moreno 2132)' },
  12: { name: 'Sucursal 12 · Paraguay', locality: 'Bahía Blanca (Paraguay 445)' },
  13: { name: 'Sucursal 13 · Sócrates', locality: 'Bahía Blanca (Sócrates 2642)' },
  15: { name: 'Sucursal 15 · Alsina', locality: 'Bahía Blanca (Alsina 645)' },
  17: { name: 'Sucursal 17 · Punta Alta (Sáenz Peña)', locality: 'Punta Alta (Sáenz Peña 467)' },
  18: { name: 'Sucursal 18 · Roca', locality: 'Bahía Blanca (Roca 34)' },
  19: { name: 'Sucursal 19 · Punta Alta (Brown)', locality: 'Punta Alta (Brown 128)' },
  23: { name: 'Sucursal 23 · Thompson', locality: 'Bahía Blanca (Thompson 1133)' },
  24: { name: 'Sucursal 24 · Vieytes', locality: 'Bahía Blanca (Vieytes 2139)' },
  25: { name: 'Sucursal 25 · Av. Colón', locality: 'Bahía Blanca (Av. Colón 1380)' },
  28: { name: 'Sucursal 28 · Hiper de Aguado', locality: 'Bahía Blanca (Guatemala 533)' },
  32: { name: 'Sucursal 32 · Rosendo López', locality: 'Bahía Blanca (Rincón 3490)' },
  33: { name: 'Sucursal 33 · Pampa Central', locality: 'Bahía Blanca (Martín Rodríguez 1446)' },
  34: { name: 'Sucursal 34 · Punta Alta (Roca)', locality: 'Punta Alta (Roca 2475)' },
  35: { name: 'Sucursal 35 · Barrio Pacífico', locality: 'Bahía Blanca (Charlone 253)' },
  42: { name: 'Sucursal 42 · Hiper Shopping', locality: 'Bahía Blanca (Sarmiento 2153)' },
  44: { name: 'Sucursal 44 · Villa Libre', locality: 'Bahía Blanca (Láinez 2251)' },
  46: { name: 'Sucursal 46 · Barrio Ricchieri', locality: 'Bahía Blanca (Almafuerte 2544)' },
  49: { name: 'Sucursal 49 · Villa Ressia', locality: 'Bahía Blanca (Teniente Farías 1283)' },
  50: { name: 'Sucursal 50 · Bella Vista', locality: 'Bahía Blanca (Av. Pringles 50)' },
  51: { name: 'Sucursal 51 · General Paz', locality: 'Bahía Blanca (General Paz 249)' },
  53: { name: 'Sucursal 53 · H. Yrigoyen', locality: 'Bahía Blanca (H. Yrigoyen 361)' },
  54: { name: 'Sucursal 54 · Barrio Patagonia', locality: 'Bahía Blanca (14 de Julio 4099)' },
  57: { name: 'Sucursal 57 · Punta Alta (Ciudad Atlántida)', locality: 'Punta Alta (Saavedra 55)' },
  68: { name: 'Sucursal 68 · Puerto Belgrano', locality: 'Punta Alta (Av. a la Estación)' },
  110: { name: 'Sucursal 110 · Av. Alem', locality: 'Bahía Blanca (Alem 3170)' },
  128: { name: 'Sucursal 128 · Zelarrayán', locality: 'Bahía Blanca (Zelarrayán y M. Rodríguez)' },
  147: { name: 'Sucursal 147 · Loma Paraguaya', locality: 'Bahía Blanca (Undiano y Gral. Arias)' },
  840: { name: 'Local 840 · La Coope en Casa (Bahía)', locality: 'Bahía Blanca' },
  6251: { name: 'Local 6251 · Cooperativa Obrera Bahía', locality: 'Bahía Blanca' },

  // Comodoro (10)
  135: { name: 'Sucursal 135 · Sunchales', locality: 'Sunchales, Santa Fe (L. de la Torre 450)' },
  138: { name: 'Sucursal 138 · Comodoro Don Bosco (Km 8)', locality: 'Comodoro Rivadavia (Av. A. Maíz 649)' },
  139: { name: 'Sucursal 139 · Comodoro Próspero Palazzo', locality: 'Comodoro Rivadavia (Lavalle 1485)' },
  140: { name: 'Sucursal 140 · Comodoro Gral. Mosconi (Km 3)', locality: 'Comodoro Rivadavia (Gregorio Mayo 638)' },
  141: { name: 'Sucursal 141 · Comodoro Laprida', locality: 'Comodoro Rivadavia (Costa Rica 550)' },
  142: { name: 'Sucursal 142 · Comodoro Ceferino Namuncurá', locality: 'Comodoro Rivadavia (Martín Fierro 748)' },
  143: { name: 'Sucursal 143 · Comodoro Máximo Abásolo', locality: 'Comodoro Rivadavia (Huergo 4116)' },
  144: { name: 'Sucursal 144 · Rada Tilly', locality: 'Rada Tilly, Chubut (Av. Alte. Brown 2074)' },
  145: { name: 'Sucursal 145 · Comodoro Av. Kennedy', locality: 'Comodoro Rivadavia (Av. Kennedy 3099)' },
  146: { name: 'Sucursal 146 · Villa María', locality: 'Villa María, Córdoba (RN 158 Km 155,5)' },

  // Valle (54)
  58: { name: 'Sucursal 58 · Cinco Saltos I', locality: 'Cinco Saltos, Río Negro (Av. Roca 998)' },
  60: { name: 'Sucursal 60 · General Roca I', locality: 'General Roca, Río Negro (Tucumán 1330)' },
  61: { name: 'Sucursal 61 · General Roca II', locality: 'General Roca, Río Negro (Tucumán 358)' },
  62: { name: 'Sucursal 62 · General Roca III', locality: 'General Roca, Río Negro (Av. La Plata 402)' },
  63: { name: 'Sucursal 63 · Villa Regina I', locality: 'Villa Regina, Río Negro (Av. Rivadavia 150)' },
  64: { name: 'Sucursal 64 · Villa Regina II', locality: 'Villa Regina, Río Negro (Las Heras y San Martín)' },
  65: { name: 'Sucursal 65 · Cipolletti I', locality: 'Cipolletti, Río Negro (Brentana 621)' },
  66: { name: 'Sucursal 66 · Choele Choel I', locality: 'Choele Choel, Río Negro (Avellaneda 872)' },
  69: { name: 'Sucursal 69 · Centenario I (Honduras)', locality: 'Centenario, Neuquén (Honduras 1111)' },
  70: { name: 'Sucursal 70 · Centenario II (Ballester)', locality: 'Centenario, Neuquén (Ing. Ballester 740)' },
  74: { name: 'Sucursal 74 · Ingeniero Huergo', locality: 'Ingeniero Huergo, Río Negro (Av. Colón 928)' },
  79: { name: 'Sucursal 79 · Allen I (San Martín)', locality: 'Allen, Río Negro (San Martín 454)' },
  80: { name: 'Sucursal 80 · Allen II (Av. Roca)', locality: 'Allen, Río Negro (Av. Roca 585)' },
  81: { name: 'Sucursal 81 · Gral. Fernández Oro I', locality: 'Gral. Fernández Oro, Río Negro (San Martín 22)' },
  82: { name: 'Sucursal 82 · Gral. Fernández Oro II', locality: 'Gral. Fernández Oro, Río Negro (Mitre 419)' },
  83: { name: 'Sucursal 83 · Cinco Saltos II', locality: 'Cinco Saltos, Río Negro (Av. Cipolletti 210)' },
  84: { name: 'Sucursal 84 · Neuquén I (Canal V)', locality: 'Neuquén Capital (Piuquén 1780)' },
  92: { name: 'Sucursal 92 · Mar del Plata I', locality: 'Mar del Plata, Bs. As. (F. de la Plaza y Edison)' },
  93: { name: 'Sucursal 93 · Mar del Plata II', locality: 'Mar del Plata, Bs. As. (Av. Constitución y M. Carballo)' },
  95: { name: 'Sucursal 95 · Centenario III (Canadá)', locality: 'Centenario, Neuquén (Canadá 835)' },
  96: { name: 'Sucursal 96 · Centenario IV (Centro)', locality: 'Centenario, Neuquén (Ballester 383)' },
  99: { name: 'Sucursal 99 · Chimpay', locality: 'Chimpay, Río Negro (Sarmiento 342)' },
  100: { name: 'Sucursal 100 · Plottier I', locality: 'Plottier, Neuquén (Centro)' },
  101: { name: 'Sucursal 101 · Choele Choel II', locality: 'Choele Choel, Río Negro (Avellaneda 962)' },
  102: { name: 'Sucursal 102 · Lamarque', locality: 'Lamarque, Río Negro (Av. Sarmiento)' },
  103: { name: 'Sucursal 103 · Luis Beltrán', locality: 'Luis Beltrán, Río Negro (Av. Roca)' },
  105: { name: 'Sucursal 105 · Catriel', locality: 'Catriel, Río Negro (Av. San Martín 516)' },
  107: { name: 'Sucursal 107 · Allen III (Irigoyen)', locality: 'Allen, Río Negro (Irigoyen 648)' },
  108: { name: 'Sucursal 108 · Zapala', locality: 'Zapala, Neuquén' },
  113: { name: 'Sucursal 113 · Neuquén II (Chocón)', locality: 'Neuquén Capital (Chocón y Bahía Blanca)' },
  114: { name: 'Sucursal 114 · Cutral Co I', locality: 'Cutral Co, Neuquén (Maipú 1300)' },
  115: { name: 'Sucursal 115 · Batán', locality: 'Batán, Bs. As. (Av. Mar del Plata y Calle 35)' },
  116: { name: 'Sucursal 116 · Cinco Saltos III', locality: 'Cinco Saltos, Río Negro (Rivadavia 350)' },
  117: { name: 'Sucursal 117 · Andacollo', locality: 'Andacollo, Neuquén (Av. Cordillera del Viento 330)' },
  118: { name: 'Sucursal 118 · Loncopué', locality: 'Loncopué, Neuquén (Av. San Martín y Sarmiento)' },
  119: { name: 'Sucursal 119 · San Martín de los Andes I', locality: 'San Martín de los Andes (Gral. Villegas 950)' },
  121: { name: 'Sucursal 121 · Cipolletti II', locality: 'Cipolletti, Río Negro (Av. Menguelle 1000)' },
  122: { name: 'Sucursal 122 · San Martín de los Andes II', locality: 'San Martín de los Andes (Pje. Queñi 26)' },
  123: { name: 'Sucursal 123 · San Martín de los Andes III', locality: 'San Martín de los Andes (Av. Los Lagos 1692)' },
  124: { name: 'Sucursal 124 · Neuquén III (San Lorenzo)', locality: 'Neuquén Capital (Dr. Ramón y Av. del Trabajador)' },
  125: { name: 'Sucursal 125 · Mar del Plata III', locality: 'Mar del Plata, Bs. As. (Alberti 1842)' },
  126: { name: 'Sucursal 126 · San Nicolás', locality: 'San Nicolás de los Arroyos (Pte. Perón 1028)' },
  127: { name: 'Sucursal 127 · Cutral Co II', locality: 'Cutral Co, Neuquén (Los Copihues 889)' },
  129: { name: 'Sucursal 129 · Las Lajas', locality: 'Las Lajas, Neuquén (Saavedra 360)' },
  130: { name: 'Sucursal 130 · Villa Gesell', locality: 'Villa Gesell, Bs. As. (Bv. Gesell y Paseo 113 bis)' },
  131: { name: 'Sucursal 131 · Chos Malal I', locality: 'Chos Malal, Neuquén (Sarmiento 390)' },
  132: { name: 'Sucursal 132 · Chos Malal II', locality: 'Chos Malal, Neuquén (Gral. Paz 365)' },
  133: { name: 'Sucursal 133 · Junín de los Andes', locality: 'Junín de los Andes, Neuquén' },
  136: { name: 'Sucursal 136 · La Plata', locality: 'La Plata, Bs. As. (Calle 7 e/ 57 y 58)' },
  137: { name: 'Sucursal 137 · Pinamar', locality: 'Pinamar, Bs. As. (Av. Intermédanos 288)' },
  148: { name: 'Sucursal 148 · Mar del Plata IV (El Progreso)', locality: 'Mar del Plata, Bs. As. (Dellepiane 1236)' },
  150: { name: 'Sucursal 150 · Supercoop San Telmo (CABA)', locality: 'CABA (Av. Independencia 456)' },
  153: { name: 'Sucursal 153 · Supercoop Caballito (CABA)', locality: 'CABA (Av. La Plata 541)' },
  157: { name: 'Sucursal 157 · Plottier II', locality: 'Plottier, Neuquén (Av. Candolle 800)' },
  158: { name: 'Sucursal 158 · San Martín de los Andes IV', locality: 'San Martín de los Andes (San Martín 1177)' },
  160: { name: 'Sucursal 160 · San Antonio Oeste', locality: 'San Antonio Oeste, Río Negro (Av. Belgrano 1644)' },

  // Zona (54)
  7: { name: 'Sucursal 7 · Cabildo', locality: 'Cabildo, Bs. As. (Vieytes y Azcuénaga)' },
  8: { name: 'Sucursal 8 · Saavedra', locality: 'Saavedra, Bs. As. (25 de Mayo e Independencia)' },
  14: { name: 'Sucursal 14 · Pedro Luro', locality: 'Pedro Luro, Bs. As. (Calle 1 Nº 1031)' },
  16: { name: 'Sucursal 16 · Guatraché', locality: 'Guatraché, La Pampa (Av. Goudge y Pringles)' },
  20: { name: 'Sucursal 20 · Azul I', locality: 'Azul, Bs. As. (Av. Piazza 1101)' },
  21: { name: 'Sucursal 21 · Pigüé', locality: 'Pigüé, Bs. As. (Belgrano y Humberto Primo)' },
  22: { name: 'Sucursal 22 · Coronel Dorrego', locality: 'Coronel Dorrego, Bs. As. (Av. San Martín 274)' },
  26: { name: 'Sucursal 26 · Coronel Suárez I', locality: 'Coronel Suárez, Bs. As. (Av. Casey 1414)' },
  27: { name: 'Sucursal 27 · Tres Arroyos I (Moreno)', locality: 'Tres Arroyos, Bs. As. (Av. Moreno 745)' },
  29: { name: 'Sucursal 29 · Coronel Pringles I', locality: 'Coronel Pringles, Bs. As. (Pellegrini 771)' },
  30: { name: 'Sucursal 30 · Tres Arroyos II (Centro)', locality: 'Tres Arroyos, Bs. As. (Colón 33)' },
  31: { name: 'Sucursal 31 · Puan', locality: 'Puan, Bs. As. (Hipólito Yrigoyen 491)' },
  36: { name: 'Sucursal 36 · Olavarría I (Pringles)', locality: 'Olavarría, Bs. As. (Av. Pringles 4461)' },
  37: { name: 'Sucursal 37 · Olavarría II (Necochea)', locality: 'Olavarría, Bs. As. (Necochea 3203)' },
  38: { name: 'Sucursal 38 · Necochea I (Av. 59)', locality: 'Necochea, Bs. As. (Av. 59 Nº 1202)' },
  39: { name: 'Sucursal 39 · Necochea II (Av. 58)', locality: 'Necochea, Bs. As. (Av. 58 Nº 3059)' },
  40: { name: 'Sucursal 40 · Benito Juárez', locality: 'Benito Juárez, Bs. As. (Av. Mitre 87)' },
  41: { name: 'Sucursal 41 · Tornquist', locality: 'Tornquist, Bs. As. (España 144)' },
  43: { name: 'Sucursal 43 · Río Colorado', locality: 'Río Colorado, Río Negro (Av. San Martín 879)' },
  45: { name: 'Sucursal 45 · Tres Arroyos III (Belgrano)', locality: 'Tres Arroyos, Bs. As. (Av. Belgrano 838)' },
  47: { name: 'Sucursal 47 · Coronel Pringles II', locality: 'Coronel Pringles, Bs. As. (Av. 25 de Mayo 1565)' },
  48: { name: 'Sucursal 48 · Coronel Pringles III', locality: 'Coronel Pringles, Bs. As. (Mitre 999)' },
  52: { name: 'Sucursal 52 · General Acha', locality: 'General Acha, La Pampa (Don Bosco 582)' },
  55: { name: 'Sucursal 55 · General La Madrid I', locality: 'General La Madrid, Bs. As. (Azcuénaga 638)' },
  56: { name: 'Sucursal 56 · Azul II', locality: 'Azul, Bs. As. (Av. 25 de Mayo 1272)' },
  59: { name: 'Sucursal 59 · Olavarría III (Rivadavia)', locality: 'Olavarría, Bs. As. (Rivadavia 1751)' },
  67: { name: 'Sucursal 67 · Santa Rosa I (Trenel)', locality: 'Santa Rosa, La Pampa (Trenel 1735)' },
  72: { name: 'Sucursal 72 · Quequén', locality: 'Quequén, Bs. As. (Calle 550 Nº 892)' },
  73: { name: 'Sucursal 73 · Casbas', locality: 'Casbas, Bs. As. (Av. Caride y Sarmiento)' },
  75: { name: 'Sucursal 75 · General Pico', locality: 'General Pico, La Pampa (Calle 1 Oeste Nº 698)' },
  76: { name: 'Sucursal 76 · Santa Rosa II (Sáenz Peña)', locality: 'Santa Rosa, La Pampa (Av. R. Sáenz Peña 899)' },
  77: { name: 'Sucursal 77 · Viedma I', locality: 'Viedma, Río Negro (Italia y Belgrano)' },
  78: { name: 'Sucursal 78 · General Villegas', locality: 'General Villegas, Bs. As. (Castelli 589)' },
  85: { name: 'Sucursal 85 · Monte Hermoso I', locality: 'Monte Hermoso, Bs. As. (Av. Patagonia 145)' },
  86: { name: 'Sucursal 86 · Coronel Suárez II', locality: 'Coronel Suárez, Bs. As. (Av. San Martín 477)' },
  87: { name: 'Sucursal 87 · General La Madrid II', locality: 'General La Madrid, Bs. As. (Mitre 551)' },
  88: { name: 'Sucursal 88 · Mayor Buratovich', locality: 'Mayor Buratovich, Bs. As. (Sarmiento 942)' },
  89: { name: 'Sucursal 89 · Médanos', locality: 'Médanos, Bs. As. (Bustamante 403)' },
  90: { name: 'Sucursal 90 · Villalonga', locality: 'Villalonga, Río Negro (Don Bosco 172)' },
  91: { name: 'Sucursal 91 · Bolívar', locality: 'Bolívar, Bs. As. (Av. General Paz 98)' },
  94: { name: 'Sucursal 94 · Henderson', locality: 'Henderson, Bs. As. (Florida 537)' },
  97: { name: 'Sucursal 97 · Laprida', locality: 'Laprida, Bs. As. (Av. San Martín 980)' },
  98: { name: 'Sucursal 98 · Monte Hermoso II', locality: 'Monte Hermoso, Bs. As. (Av. Int. Majluf 798)' },
  104: { name: 'Sucursal 104 · Trenque Lauquen', locality: 'Trenque Lauquen, Bs. As. (Av. Reg. 3 Caballería 853)' },
  106: { name: 'Sucursal 106 · Pehuajó I', locality: 'Pehuajó, Bs. As.' },
  109: { name: 'Sucursal 109 · Pehuajó II', locality: 'Pehuajó, Bs. As. (Av. San Martín 105)' },
  111: { name: 'Sucursal 111 · 9 de Julio', locality: '9 de Julio, Bs. As. (Av. Mitre 2537)' },
  112: { name: 'Sucursal 112 · Lobería', locality: 'Lobería, Bs. As. (Av. San Martín 143)' },
  120: { name: 'Sucursal 120 · Viedma II', locality: 'Viedma, Río Negro (Moreno 1036)' },
  134: { name: 'Sucursal 134 · Necochea III', locality: 'Necochea, Bs. As. (Av. 59 Nº 1885)' },
  149: { name: 'Sucursal 149 · Tandil', locality: 'Tandil, Bs. As. (Av. Balbín y Guatemala)' },
  151: { name: 'Sucursal 151 · Toay', locality: 'Toay, La Pampa (9 de Julio 342)' },
  156: { name: 'Sucursal 156 · Lobos', locality: 'Lobos, Bs. As. (Pío Albertini 9)' },
  159: { name: 'Sucursal 159 · Santa Rosa III', locality: 'Santa Rosa, La Pampa (Raúl B. Díaz 1745)' },
};

// Agenda oficial de días de armado por sucursal (fuente: Agenda_de_carga2)
// Nota: Comodoro Rivadavia/Rada Tilly (138-145) incluye Lun-Jue ("Comodoro Todas si llega a un pallet").
export const OFFICIAL_BRANCH_PREP_DAYS: Record<number, WeekDay[]> = {
  1: ['Mié', 'Vie'],
  2: ['Mar', 'Jue'],
  3: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'],
  4: ['Lun', 'Mié'],
  5: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'],
  6: ['Mar', 'Jue'],
  7: ['Mar', 'Jue', 'Dom'],
  8: ['Lun', 'Jue'],
  9: ['Mié', 'Vie'],
  10: ['Mar', 'Jue'],
  11: ['Mié', 'Vie'],
  12: ['Mar', 'Jue'],
  13: ['Mar', 'Jue'],
  14: ['Mar', 'Jue', 'Dom'],
  15: ['Mar', 'Jue'],
  16: ['Lun', 'Jue'],
  17: ['Mar', 'Vie'],
  18: ['Mar', 'Jue'],
  19: ['Mar', 'Vie'],
  20: ['Lun', 'Jue'],
  21: ['Mar', 'Jue', 'Dom'],
  22: ['Lun', 'Mié', 'Vie'],
  23: ['Lun', 'Mié'],
  24: ['Lun', 'Mié', 'Vie'],
  25: ['Mié', 'Vie'],
  26: ['Lun', 'Mié', 'Vie'],
  27: ['Lun', 'Mié', 'Vie'],
  28: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'],
  29: ['Mar', 'Jue', 'Dom'],
  30: ['Lun', 'Mié', 'Vie'],
  31: ['Mar', 'Jue', 'Dom'],
  32: ['Mar', 'Jue'],
  33: ['Mié', 'Vie'],
  34: ['Mar', 'Vie'],
  35: ['Mar', 'Jue'],
  36: ['Mar', 'Jue', 'Dom'],
  37: ['Mar', 'Jue', 'Dom'],
  38: ['Lun', 'Mié'],
  39: ['Lun', 'Mié', 'Vie'],
  40: ['Lun', 'Jue'],
  41: ['Lun', 'Mié', 'Vie'],
  42: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'],
  43: ['Mar', 'Jue'],
  44: ['Mar', 'Jue'],
  45: ['Lun', 'Mié', 'Vie'],
  46: ['Mié', 'Vie'],
  47: ['Mar', 'Jue', 'Dom'],
  48: ['Mar', 'Jue', 'Dom'],
  49: ['Mié', 'Vie'],
  50: ['Mar', 'Jue'],
  51: ['Lun', 'Mié'],
  52: ['Mar', 'Jue'],
  53: ['Mar', 'Jue'],
  54: ['Mar', 'Jue'],
  55: ['Mar', 'Jue', 'Dom'],
  56: ['Lun', 'Jue'],
  57: ['Mar', 'Vie'],
  58: ['Mar'],
  59: ['Mar', 'Jue', 'Dom'],
  60: ['Lun', 'Jue'],
  61: ['Jue'],
  62: ['Jue'],
  63: ['Mar', 'Vie'],
  64: ['Mar', 'Vie'],
  65: ['Lun', 'Mié'],
  66: ['Jue', 'Sáb'],
  67: ['Lun', 'Mié', 'Vie'],
  68: ['Mar', 'Vie'],
  69: ['Mié', 'Vie'],
  70: ['Mié', 'Vie'],
  72: ['Lun', 'Mié'],
  73: ['Lun', 'Jue'],
  74: ['Mar'],
  75: ['Mié', 'Dom'],
  76: ['Lun', 'Mié', 'Vie'],
  77: ['Mar', 'Jue'],
  78: ['Mar', 'Vie'],
  79: ['Lun'],
  80: ['Lun'],
  81: ['Jue'],
  82: ['Jue'],
  83: ['Mar'],
  84: ['Lun', 'Jue'],
  85: ['Lun', 'Mié', 'Vie'],
  86: ['Lun', 'Mié', 'Vie'],
  87: ['Mar', 'Jue', 'Dom'],
  88: ['Mié', 'Dom'],
  89: ['Mié', 'Dom'],
  90: ['Lun', 'Jue'],
  91: ['Mar', 'Vie'],
  92: ['Mar', 'Vie'],
  93: ['Lun', 'Jue'],
  94: ['Mar', 'Vie'],
  95: ['Mié', 'Vie'],
  96: ['Mié', 'Vie'],
  97: ['Lun', 'Jue'],
  98: ['Lun', 'Mié', 'Vie'],
  99: ['Mié'],
  100: ['Mar', 'Vie'],
  101: ['Jue', 'Sáb'],
  102: ['Mié'],
  103: ['Mié'],
  104: ['Mar', 'Vie'],
  105: ['Mié'],
  106: ['Mar', 'Jue', 'Dom'],
  107: ['Lun'],
  108: ['Jue', 'Sáb'],
  109: ['Mar', 'Jue', 'Dom'],
  110: ['Lun', 'Mié', 'Vie'],
  111: ['Mié', 'Dom'],
  112: ['Lun', 'Jue'],
  113: ['Lun', 'Jue'],
  114: ['Mar', 'Sáb'],
  115: ['Mar', 'Vie'],
  116: ['Mar'],
  117: ['Lun', 'Jue'],
  118: ['Sáb'],
  119: ['Mar', 'Vie'],
  120: ['Mar', 'Jue'],
  121: ['Lun', 'Mié'],
  122: ['Mar', 'Vie'],
  123: ['Mar', 'Vie'],
  124: ['Lun', 'Jue'],
  125: ['Lun', 'Jue'],
  126: ['Lun', 'Jue'],
  127: ['Mar', 'Sáb'],
  128: ['Mié', 'Vie'],
  129: ['Sáb'],
  130: ['Lun', 'Vie'],
  131: ['Lun', 'Jue'],
  132: ['Lun', 'Jue'],
  133: ['Mar', 'Vie'],
  134: ['Lun', 'Mié', 'Vie'],
  135: ['Mar'],
  136: ['Lun', 'Mié', 'Vie'],
  137: ['Lun', 'Vie'],
  138: ['Lun', 'Mar', 'Mié', 'Jue'],
  139: ['Lun', 'Mar', 'Mié', 'Jue'],
  140: ['Lun', 'Mar', 'Mié', 'Jue'],
  141: ['Lun', 'Mar', 'Mié', 'Jue'],
  142: ['Lun', 'Mar', 'Mié', 'Jue'],
  143: ['Lun', 'Mar', 'Mié', 'Jue'],
  144: ['Lun', 'Mar', 'Mié', 'Jue'],
  145: ['Lun', 'Mar', 'Mié', 'Jue'],
  146: ['Mar'],
  147: ['Lun', 'Mié', 'Vie'],
  148: ['Mar', 'Vie'],
  149: ['Lun', 'Vie'],
  150: ['Lun', 'Mié', 'Vie'],
  151: ['Lun', 'Vie'],
  153: ['Lun', 'Mié', 'Vie'],
  156: ['Mié', 'Dom'],
  157: ['Mar', 'Vie'],
  158: ['Mar', 'Vie'],
  159: ['Lun', 'Vie'],
  160: ['Lun', 'Mié', 'Vie'],
  840: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'],
  6251: ['Lun'],
};

export function generateInitialBranches(): BranchRecord[] {
  const zoneMeta: Record<
    'G1' | 'G2' | 'G3' | 'G4',
    { label: string; defaultDays: WeekDay[] }
  > = {
    G1: { label: 'Bahía', defaultDays: ['Lun', 'Mié', 'Vie'] },
    G2: { label: 'Comodoro', defaultDays: ['Lun', 'Mar', 'Mié', 'Jue'] },
    G3: { label: 'Valle', defaultDays: ['Lun', 'Jue'] },
    G4: { label: 'Zona', defaultDays: ['Lun', 'Mié', 'Vie'] },
  };

  const rows: Array<{ num: number; zoneId: 'G1' | 'G2' | 'G3' | 'G4' }> = [];
  (['G1', 'G2', 'G3', 'G4'] as const).forEach((zoneId) => {
    for (const num of OFFICIAL_BRANCHES_BY_ZONE[zoneId]) {
      rows.push({ num, zoneId });
    }
  });

  rows.sort((a, b) => a.num - b.num);

  return rows.map(({ num, zoneId }) => {
    const code = num >= 1000 ? String(num) : String(num).padStart(3, '0');
    const meta = zoneMeta[zoneId];
    const catalogEntry = COOP_OBRERA_BRANCH_CATALOG[num];
    const scheduledDays = OFFICIAL_BRANCH_PREP_DAYS[num] ?? meta.defaultDays;
    return {
      id: `SUC-${code}`,
      code,
      name: catalogEntry?.name || `Sucursal ${num} · Cooperativa Obrera`,
      locality: catalogEntry?.locality || meta.label,
      zoneId,
      days: [...scheduledDays],
      active: true,
    };
  });
}

export function getTodayWeekDay(date: Date = new Date()): WeekDay {
  const map: WeekDay[] = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  return map[date.getDay()] ?? 'Lun';
}

export function syncBranchGroupsWithBranches(
  groups: BranchGroup[],
  branches: BranchRecord[],
  operatingDay: WeekDay | 'ALL'
): BranchGroup[] {
  return groups.map((g) => {
    const activeInZone = branches.filter((b) => {
      if (!b.active || b.zoneId !== g.id) return false;
      if (operatingDay === 'ALL') return true;
      return b.days.includes(operatingDay);
    }).length;
    return {
      ...g,
      branchCount: activeInZone,
    };
  });
}

export const DEFAULT_ENGINE_WEIGHTS: EngineWeights = {
  stockoutWeight: 35,
  windowWeight: 25,
  orderAgeWeight: 20,
  abcWeight: 10,
  promoWeight: 5,
  fefoWeight: 5,
  safetyBufferPct: 15,
  roundToLayer: true,
  congestionWindowAvoidance: true,
};

function mulberry32(seed: number) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface ProductTemplate {
  baseName: string;
  category: string;
  zone: ColdZone;
  aislePrefix: string;
  boxesPerPallet: number;
  boxesPerLayer: number;
  pickingCapacity: number;
}

const PRODUCT_TEMPLATES: ProductTemplate[] = [
  { baseName: 'Leche Entera Sachet 1L', category: 'Lácteos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'B1', boxesPerPallet: 60, boxesPerLayer: 12, pickingCapacity: 72 },
  { baseName: 'Leche Descremada Larga Vida Frío 1L', category: 'Lácteos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'B1', boxesPerPallet: 60, boxesPerLayer: 12, pickingCapacity: 60 },
  { baseName: 'Queso Cremoso Horma 4kg', category: 'Lácteos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'B2', boxesPerPallet: 48, boxesPerLayer: 8, pickingCapacity: 48 },
  { baseName: 'Queso Barra Tybo Feteable 3.5kg', category: 'Lácteos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'B2', boxesPerPallet: 48, boxesPerLayer: 8, pickingCapacity: 40 },
  { baseName: 'Yogur Bebible Frutilla Pack x6', category: 'Lácteos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'B3', boxesPerPallet: 72, boxesPerLayer: 12, pickingCapacity: 60 },
  { baseName: 'Yogur Firme Vainilla Pot 120g x12', category: 'Lácteos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'B3', boxesPerPallet: 80, boxesPerLayer: 16, pickingCapacity: 64 },
  { baseName: 'Manteca Calidad Extra 200g x24', category: 'Postres y Untables', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'B4', boxesPerPallet: 84, boxesPerLayer: 14, pickingCapacity: 56 },
  { baseName: 'Queso Untable Clásico 290g x12', category: 'Postres y Untables', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'B4', boxesPerPallet: 72, boxesPerLayer: 12, pickingCapacity: 48 },
  { baseName: 'Crema de Leche Cocina 360ml x12', category: 'Lácteos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'B4', boxesPerPallet: 72, boxesPerLayer: 12, pickingCapacity: 48 },
  { baseName: 'Jamón Cocido Natural Pieza 4.5kg', category: 'Fiambres y Embutidos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'C1', boxesPerPallet: 40, boxesPerLayer: 8, pickingCapacity: 40 },
  { baseName: 'Salchichas Tipo Viena Pack x6 x20', category: 'Fiambres y Embutidos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'C1', boxesPerPallet: 64, boxesPerLayer: 16, pickingCapacity: 64 },
  { baseName: 'Salame Milán Feteado 150g x16', category: 'Fiambres y Embutidos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'C2', boxesPerPallet: 70, boxesPerLayer: 14, pickingCapacity: 42 },
  { baseName: 'Paleta Cocida Económica 4kg', category: 'Fiambres y Embutidos', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'C2', boxesPerPallet: 40, boxesPerLayer: 8, pickingCapacity: 32 },
  { baseName: 'Pechuga de Pollo Fresca Bandeja 1kg', category: 'Cárnicos y Aves', zone: 'Cámara 0-2°C (Cárnicos)', aislePrefix: 'A1', boxesPerPallet: 48, boxesPerLayer: 8, pickingCapacity: 48 },
  { baseName: 'Suprema de Pollo Sin Piel Caja 10kg', category: 'Cárnicos y Aves', zone: 'Cámara 0-2°C (Cárnicos)', aislePrefix: 'A1', boxesPerPallet: 40, boxesPerLayer: 8, pickingCapacity: 40 },
  { baseName: 'Asado Vacuno Envasado al Vacío 12kg', category: 'Cárnicos y Aves', zone: 'Cámara 0-2°C (Cárnicos)', aislePrefix: 'A2', boxesPerPallet: 36, boxesPerLayer: 6, pickingCapacity: 36 },
  { baseName: 'Bondiola de Cerdo Fresca Vacío 8kg', category: 'Cárnicos y Aves', zone: 'Cámara 0-2°C (Cárnicos)', aislePrefix: 'A2', boxesPerPallet: 42, boxesPerLayer: 7, pickingCapacity: 35 },
  { baseName: 'Hamburguesas Refrigeradas x4 Caja x12', category: 'Cárnicos y Aves', zone: 'Cámara 0-2°C (Cárnicos)', aislePrefix: 'A3', boxesPerPallet: 60, boxesPerLayer: 10, pickingCapacity: 50 },
  { baseName: 'Tapas de Empanadas Hojaldre x12', category: 'Pastas Frescas', zone: 'Antecámara 4-6°C (Pastas/Bebidas)', aislePrefix: 'D1', boxesPerPallet: 80, boxesPerLayer: 16, pickingCapacity: 64 },
  { baseName: 'Tapas de Pascualina Criolla x10', category: 'Pastas Frescas', zone: 'Antecámara 4-6°C (Pastas/Bebidas)', aislePrefix: 'D1', boxesPerPallet: 70, boxesPerLayer: 14, pickingCapacity: 56 },
  { baseName: 'Ravioles de Ricota y Espinaca 500g x12', category: 'Pastas Frescas', zone: 'Antecámara 4-6°C (Pastas/Bebidas)', aislePrefix: 'D2', boxesPerPallet: 60, boxesPerLayer: 12, pickingCapacity: 48 },
  { baseName: 'Ñoquis de Papa Frescos 500g x12', category: 'Pastas Frescas', zone: 'Antecámara 4-6°C (Pastas/Bebidas)', aislePrefix: 'D2', boxesPerPallet: 60, boxesPerLayer: 12, pickingCapacity: 48 },
  { baseName: 'Jugo Naranja Exprimido 1L x6', category: 'Bebidas Frías', zone: 'Antecámara 4-6°C (Pastas/Bebidas)', aislePrefix: 'D3', boxesPerPallet: 64, boxesPerLayer: 16, pickingCapacity: 64 },
  { baseName: 'Postre Lácteo Chocolate x4 x12', category: 'Postres y Untables', zone: 'Cámara 2-4°C (Lácteos/Fiambres)', aislePrefix: 'B5', boxesPerPallet: 72, boxesPerLayer: 12, pickingCapacity: 48 },
];

const BRAND_VARIANTS = [
  'La Serenísima',
  'Sancor',
  'Tregar',
  'Paladini',
  'Campo Austral',
  'La Paulina',
  'Ilolay',
  'Milkaut',
  'Paty',
  'Granja Tres Arroyos',
  'La Salteña',
  'Matarazzo Fresca',
  'Citric',
  'Verónica',
  'Cabaña Las Lilas',
  'Ríosma',
  'Bocatti',
  'Swift',
  'Pura Frutta',
  'Vía Vesuvio',
];

const FORMAT_MODIFIERS = [
  'Clásico',
  'Light',
  'Sin TACC',
  'Familiar',
  'Estándar',
  'Selección',
  'Ahorro',
  'Extra',
  'Tradicional',
  'Institucional',
];

export const FORKLIFT_UNITS = [
  'Autoelevador 01 (Reach Cámara)',
  'Autoelevador 02 (Reach Cámara)',
  'Autoelevador 03 (Antecámara)',
  'Apilador Eléctrico 04',
];

export function getPromoMultiplier(promo: PromoType): number {
  switch (promo) {
    case 'Oferta 2x1':
      return 2.6;
    case 'Folleto Semanal':
      return 2.1;
    case 'Liquidación FEFO':
      return 1.75;
    default:
      return 1.0;
  }
}

export function generateMonthlyCatalog(): SkuItem[] {
  const rand = mulberry32(20261126);
  const items: SkuItem[] = [];

  // 1,000 monthly SKUs:
  // Active today: 384 SKUs (strictly <= 400 daily active SKUs)
  // ABC across 1,000 SKUs: 200 A, 300 B, 500 C
  for (let i = 0; i < 1000; i++) {
    const skuNum = String(i + 1).padStart(4, '0');
    const id = `SKU-${skuNum}`;
    const tpl = PRODUCT_TEMPLATES[i % PRODUCT_TEMPLATES.length];
    const brand = BRAND_VARIANTS[(i * 7 + Math.floor(i / 24)) % BRAND_VARIANTS.length];
    const mod = FORMAT_MODIFIERS[Math.floor(i / 24) % FORMAT_MODIFIERS.length];

    let abc: AbcClass = 'C';
    if (i < 200) abc = 'A';
    else if (i < 500) abc = 'B';

    // Select 384 active SKUs today with realistic daily mix:
    // ~170 of 200 A (85%), ~138 of 300 B (46%), ~76 of 500 C (15.2%) = 384 active today
    let activeToday = false;
    if (abc === 'A') {
      activeToday = i < 170;
    } else if (abc === 'B') {
      activeToday = i >= 200 && i < 338;
    } else {
      activeToday = i >= 500 && i < 576;
    }

    // Real physical picking & storage slots (Calles 1..5)
    // Picking: Calle 1 odd N1-2 (48), Calle 1 even N1 (24), Calle 2 all N1 (48), Calle 3 odd N1 (24) = 144 picking slots
    let pickingAisle = 1;
    let pickingPos = 1;
    let pickingLevel = 1;
    const pickIdx = i % 144;
    if (pickIdx < 48) {
      pickingAisle = 1;
      pickingPos = (pickIdx % 24) * 2 + 1; // odd 1..47
      pickingLevel = pickIdx < 24 ? 1 : 2;
    } else if (pickIdx < 72) {
      pickingAisle = 1;
      pickingPos = (pickIdx - 48) * 2 + 2; // even 2..48
      pickingLevel = 1;
    } else if (pickIdx < 120) {
      pickingAisle = 2;
      pickingPos = (pickIdx - 72) + 1; // all 1..48
      pickingLevel = 1;
    } else {
      pickingAisle = 3;
      pickingPos = (pickIdx - 120) * 2 + 1; // odd 1..47
      pickingLevel = 1;
    }
    const pickingSlot = `${pickingAisle}-${String(pickingPos).padStart(2, '0')}-N${pickingLevel}`;

    // Reserve / Storage: Calles 1..4 (48 pos) & Calle 5 (single odd lateral 1..47)
    const reserveAisle = (i % 5) + 1;
    const rawReservePos = ((i * 7) % 48) + 1;
    const reservePos =
      reserveAisle === 5 && rawReservePos % 2 === 0
        ? Math.max(1, rawReservePos - 1)
        : rawReservePos;
    const isResOdd = reservePos % 2 === 1;
    let reserveLevel = ((Math.floor(i / 5) % 4) + 2); // 2..5
    if (reserveAisle === 1 && isResOdd && i % 9 === 0) {
      reserveLevel = 6; // Calle 1 lado impar nivel 6 exception
    } else if (reserveAisle >= 4 && i % 3 === 0) {
      reserveLevel = 1; // Calles 4 & 5 N1 is storage
    } else if (reserveAisle === 3 && !isResOdd && i % 4 === 0) {
      reserveLevel = 1; // Calle 3 even N1 is storage
    }
    const reserveSlot = `${reserveAisle}-${String(reservePos).padStart(2, '0')}-N${reserveLevel}`;
    const physicalAisle = `Calle ${pickingAisle}`;

    // Promotions: ~14% of active SKUs have active promo
    let promo: PromoType = 'Ninguna';
    if (activeToday) {
      const pRoll = rand();
      if (pRoll < 0.045) promo = 'Oferta 2x1';
      else if (pRoll < 0.115) promo = 'Folleto Semanal';
      else if (pRoll < 0.145) promo = 'Liquidación FEFO';
    } else if (rand() < 0.03) {
      promo = 'Folleto Semanal';
    }

    const promoMultiplier = getPromoMultiplier(promo);
    const daysToExpiry =
      promo === 'Liquidación FEFO'
        ? Math.floor(rand() * 3) + 2
        : Math.floor(rand() * 26) + 3;

    // Base demand by branch group when activeToday
    const scale = abc === 'A' ? 1.0 : abc === 'B' ? 0.55 : 0.28;
    const g1 = activeToday
      ? Math.round((rand() * 22 + 4) * scale)
      : 0;
    const g2 = activeToday
      ? Math.round((rand() * 34 + 6) * scale)
      : 0;
    const g3 = activeToday
      ? Math.round((rand() * 20 + 4) * scale)
      : 0;
    const g4 = activeToday
      ? Math.round((rand() * 14 + 2) * scale)
      : 0;

    // Ensure every activeToday SKU has some demand across waves
    const totalBase = g1 + g2 + g3 + g4;
    const adjustedG1 = activeToday && totalBase === 0 ? 6 : g1;

    // Realistic picking slot stock: create realistic critical shortages, tight coverages, and covered items
    const adjustedTotal = Math.round((adjustedG1 + g2 + g3 + g4) * promoMultiplier);
    let stockPicking: number;
    const scenarioRoll = rand();
    if (!activeToday) {
      stockPicking = Math.round(tpl.pickingCapacity * (0.4 + rand() * 0.5));
    } else if (scenarioRoll < 0.16) {
      // Critical low or empty picking slot (0 to 25% of G1/G2 demand)
      stockPicking = Math.floor(rand() * Math.max(2, Math.min(8, Math.floor(adjustedG1 * 0.5))));
    } else if (scenarioRoll < 0.45) {
      // Covers early wave or partial day, deficit later
      stockPicking = Math.min(
        tpl.pickingCapacity,
        Math.max(2, Math.round(adjustedTotal * (0.25 + rand() * 0.45)))
      );
    } else if (scenarioRoll < 0.72) {
      // Tight coverage: close to demand, buffer shortfall
      stockPicking = Math.min(
        tpl.pickingCapacity,
        Math.max(4, Math.round(adjustedTotal * (0.75 + rand() * 0.25)))
      );
    } else {
      // Well covered for the day
      stockPicking = Math.min(
        tpl.pickingCapacity,
        Math.max(adjustedTotal + 6, Math.round(tpl.pickingCapacity * (0.6 + rand() * 0.35)))
      );
    }

    const stockReserve = Math.max(
      0,
      Math.round(tpl.boxesPerPallet * (1.2 + rand() * 4.5))
    );

    // Some small percentage of completed/in-progress tasks at shift start
    let status: SkuItem['status'] = 'Pendiente';
    let assignedForklift: string | null = null;
    if (activeToday && stockPicking < adjustedTotal) {
      const sRoll = rand();
      if (sRoll < 0.06) {
        status = 'En Proceso';
        assignedForklift = FORKLIFT_UNITS[i % FORKLIFT_UNITS.length];
      } else if (sRoll < 0.11) {
        status = 'Completado';
        assignedForklift = FORKLIFT_UNITS[i % FORKLIFT_UNITS.length];
      }
    }

    const monthlyAvgBoxes = Math.round(
      (abc === 'A' ? 950 : abc === 'B' ? 380 : 120) * (0.7 + rand() * 0.8)
    );

    // Realistic order aging (WMS expires orders at 10 days)
    let oldestOrderAgeDays = 0;
    let openOrdersCount = 0;
    if (activeToday) {
      openOrdersCount = Math.floor(rand() * 5) + 1;
      const ageRoll = rand();
      if (ageRoll < 0.08) oldestOrderAgeDays = 9;
      else if (ageRoll < 0.16) oldestOrderAgeDays = 8;
      else if (ageRoll < 0.30) oldestOrderAgeDays = 6 + Math.floor(rand() * 2);
      else if (ageRoll < 0.62) oldestOrderAgeDays = 3 + Math.floor(rand() * 3);
      else oldestOrderAgeDays = 1 + Math.floor(rand() * 2);
    }

    items.push({
      id,
      name: `${tpl.baseName} · ${brand} ${mod}`,
      category: tpl.category,
      abc,
      zone: tpl.zone,
      aisle: physicalAisle,
      pickingSlot,
      reserveSlot,
      stockPicking,
      pickingCapacity: tpl.pickingCapacity,
      stockReserve,
      boxesPerPallet: tpl.boxesPerPallet,
      boxesPerLayer: tpl.boxesPerLayer,
      promo,
      promoMultiplier,
      daysToExpiry,
      activeToday,
      demandByGroup: {
        G1: adjustedG1,
        G2: g2,
        G3: g3,
        G4: g4,
      },
      status,
      assignedForklift,
      monthlyAvgBoxes,
      oldestOrderAgeDays,
      openOrdersCount,
    });
  }

  return items;
}

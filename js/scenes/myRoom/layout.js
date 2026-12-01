export const room = { min: [-1.425, 0, -2.535], max: [3.075, 2.5, 1.265] };
export const sit = { min: [-0.725, 0.92, -0.335], max: [0.725, 1.45, 0.335] };
export const lie = { min: [-1.175, 0.28, -2.285], max: [0.975, 0.98, -0.535] };
export const closetZone = { min: [1.775, 1.0, -0.485], max: [3.025, 2.35, 1.165] };
export const reader = { min: [-1.225, 1.85, -2.335], max: [1.025, 2.55, -0.485] };

export const board = { x: -1.355, y: 1.32, z: -0.265, sx: 0.58, sy: 0.72, yaw: Math.PI / 2 };
export const page = { x: -0.175, y: 2.34, z: -1.755, sx: 0.56, sy: 0.38 };
export const chapter = { x: 0.565, y: 2.34, z: -1.755, sx: 0.16, sy: 0.3 };
export const glass = { x: 0.675, y: 1.0, z: -0.485 };
export const glassPanel = { x: 0.925, y: 1.06, z: -0.485, sx: 0.09, sy: 0.12 };
export const shelf = { x: 1.445, y: 1.02, z: -1.715 };
export const music = { x: 1.405, y: 1.22, z: -1.135, sx: 0.15, sy: 0.17, yaw: -Math.PI / 2 };
export const rain = { x: 0.375, y: 1.28, z: 1.225, sx: 1.2, sy: 0.82, yaw: Math.PI };
export const closetPanel = { x: 2.965, y: 1.9, z: 0.315, sx: 0.48, sy: 0.15, yaw: -Math.PI / 2 };
export const lamp = { x: 0.975, y: 2.42, z: -0.435 };

export const bookHomes = [
   [1.445, 1.099, -1.78],
   [1.445, 1.099, -1.65],
];

export const inside = (p, box) =>
   p[0] >= box.min[0] && p[0] <= box.max[0] &&
   p[1] >= box.min[1] && p[1] <= box.max[1] &&
   p[2] >= box.min[2] && p[2] <= box.max[2];

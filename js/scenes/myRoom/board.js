import * as layout from './layout.js';

export function createBoard(model) {
   const frame = model.add();
   const t = 0.008;
   const sx = layout.board.sx;
   const sy = layout.board.sy;
   const rod = (x, y, ex, ey) =>
      frame.add('cube').identity().move(x, y, 0).scale(ex, ey, t).color(0.75, 0.92, 1);
   rod(0, sy, sx + t, t);
   rod(0, -sy, sx + t, t);
   rod(-sx, 0, t, sy + t);
   rod(sx, 0, t, sy + t);
   return { frame };
}

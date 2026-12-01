import { BUTTON_LIFT } from './buttons.js';

export const NOTE_W = .25;
export const NOTE_H = .32;
export const ICON_W = .025;
export const ICON_H = .035;
export const ICON_GAP = .008;

export const identity16 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export const matOf = note => {
   if (!note.M || note.M.length !== 16) note.M = identity16();
   return note.M;
};

export const formatNum = value => String(Math.round((Number(value) || 0) * 1000) / 1000);

export const cellIndex = (order, row, col) => {
   if (order === 4) return col * 4 + row;
   if (col < 2) return col * 4 + row;
   return row < 2 ? 12 + row : 15;
};

const squareSize = frac => {
   const side = Math.min(window.innerWidth, window.innerHeight) * frac;
   return { w: side / window.innerWidth, h: side / window.innerHeight };
};

export class WorkspaceNode {
   constructor(record) {
      this.record = record;
   }

   get kind() { return 'note'; }

   icons() { return ['delete', 'move', 'image', 'recall']; }

   size() { return { w: NOTE_W, h: NOTE_H }; }

   chrome() {
      const box = this.size();
      return { ...box, iconW: ICON_W, iconH: ICON_H, iconGap: ICON_GAP };
   }

   onLaptop() {
      const box = this.size();
      const x = this.record.x + box.w / 2;
      const y = this.record.y + box.h / 2;
      return Math.abs(x) <= .5 && Math.abs(y) <= .5;
   }

   solid() { return false; }

   panel() { return true; }

   textureSize() {
      return { w: 512, h: Math.round(512 * NOTE_H / NOTE_W) };
   }

   activeIcon() { return ''; }

   form() { return ''; }

   color() { return [1, 1, 1]; }

   halfExtent(screen) {
      const box = this.size();
      return Math.min(box.w * screen.width, box.h * screen.height) / 2;
   }

   pose(screen) {
      const box = this.size();
      const s = this.halfExtent(screen);
      if (this.record.free)
         return { x: this.record.px || 0, y: this.record.py || 0, z: this.record.pz || 0, s };
      return {
         x: (this.record.x + box.w / 2) * screen.width,
         y: -(this.record.y + box.h / 2) * screen.height,
         z: 0,
         s,
      };
   }

   barWorld(screen) {
      const box = this.size();
      if (this.record.free) {
         const hh = box.h * screen.height / 2;
         return {
            x: this.record.px || 0,
            y: (this.record.py || 0) + hh + BUTTON_LIFT,
            z: (this.record.pz || .02) + .003,
         };
      }
      return {
         x: (this.record.x + box.w / 2) * screen.width,
         y: -this.record.y * screen.height + BUTTON_LIFT,
         z: .005,
      };
   }

   bounds(screen) {
      const pose = this.pose(screen);
      return { x: pose.x, y: pose.y, z: pose.z, hx: pose.s, hy: pose.s, hz: pose.s };
   }

   barPlane(screen) {
      const bar = this.barWorld(screen);
      return { x: bar.x / screen.width, y: -bar.y / screen.height };
   }

   hitBody() { return null; }

   mountHTML() {
      return '<div class="workspace-content"><img alt="Attached image"><textarea aria-label="Note text"></textarea></div>';
   }

   paintKey() { return ''; }

   paint() {}

   fillDesktop() {}
}

export class NoteNode extends WorkspaceNode {
   paintKey(env) {
      return `${env.selected ? 1 : 0}|${this.record.text}|${env.imageStamp}|${env.ready}`;
   }

   paint(g, env) {
      g.clear().setFont('Helvetica').setColor('#fff3a9').fillRect(-1, -1, 2, 2);
      g.setColor(env.selected ? '#3268cf' : '#bba84f').lineWidth(.02);
      g.drawRect(-.97, -.97, 1.94, 1.94);
      let y = .86;
      const image = env.image;
      if (env.ready) {
         const maxW = 1.7, maxH = .7;
         const aspect = image.naturalWidth / image.naturalHeight * (env.texH / env.texW);
         let iw = maxW, ih = iw / aspect;
         if (ih > maxH) { ih = maxH; iw = ih * aspect; }
         g.drawImage(image, 0, y - ih / 2, iw, ih);
         y -= ih + .06;
      }
      const ctx = g.getContext();
      ctx.textAlign = 'left';
      g.setColor('#20212a').textHeight(.048);
      for (const paragraph of (this.record.text || '').split('\n'))
         for (const line of env.wrap(ctx, paragraph, env.texW - 36)) {
            g.text(line, -1 + 2 * .012 / NOTE_W, y);
            y -= .096;
         }
   }

   fillDesktop(el) {
      const text = el.querySelector('textarea');
      if (text && document.activeElement !== text && text.value !== this.record.text) text.value = this.record.text;
      const image = el.querySelector('img');
      image.hidden = !this.record.image;
      if (this.record.image && image.getAttribute('src') !== this.record.image) image.src = this.record.image;
   }
}

export class ShapeNode extends WorkspaceNode {
   get kind() { return 'shape'; }

   icons() { return ['delete', 'move', 'triangle', 'circle', 'square']; }

   size() { return squareSize(.3); }

   chrome() {
      const box = this.size();
      const icon = Math.min(box.w, box.h) * .14;
      return { ...box, iconW: icon, iconH: icon, iconGap: icon * .28 };
   }

   solid() { return !!this.record.free || !!this.record.onBoard || !this.onLaptop(); }

   panel() { return false; }

   activeIcon() {
      return this.record.shape === 'circle' || this.record.shape === 'triangle' ? this.record.shape : 'square';
   }

   form() {
      return this.activeIcon() === 'circle' ? 'sphere' : this.activeIcon() === 'triangle' ? 'coneY' : 'cube';
   }

   color() {
      if (this.activeIcon() === 'circle') return [.24, .44, .88];
      if (this.activeIcon() === 'triangle') return [.88, .48, .24];
      return [.88, .71, .23];
   }

   pose(screen) {
      const pose = super.pose(screen);
      if (this.record.free) pose.z = this.record.pz || 0;
      return pose;
   }

   bounds(screen) {
      const pose = this.pose(screen);
      const M = matOf(this.record);
      const s = pose.s;
      return {
         x: pose.x + M[12],
         y: pose.y + M[13],
         z: pose.z + M[14],
         hx: s * (Math.abs(M[0]) + Math.abs(M[4]) + Math.abs(M[8])),
         hy: s * (Math.abs(M[1]) + Math.abs(M[5]) + Math.abs(M[9])),
         hz: s * (Math.abs(M[2]) + Math.abs(M[6]) + Math.abs(M[10])),
      };
   }

   barWorld(screen) {
      const box = this.bounds(screen);
      return { x: box.x, y: box.y + box.hy + BUTTON_LIFT, z: box.z + .003 };
   }

   hitBody(p, screen) {
      const box = this.bounds(screen);
      const dx = Math.abs(p.x * screen.width - box.x);
      const dy = Math.abs(-p.y * screen.height - box.y);
      if (dx <= box.hx && dy <= box.hy) return 'body';
      return null;
   }

   mountHTML() {
      return '<div class="workspace-content"><div class="workspace-shape"></div></div>';
   }

   fillDesktop(el, env) {
      const shape = this.activeIcon();
      const graphic = el.querySelector('.workspace-shape');
      const M = matOf(this.record);
      const box = this.size();
      const px = box.w * env.innerWidth / (2 * this.halfExtent(env.screen) || 1);
      graphic.className = `workspace-shape ${shape}`;
      graphic.style.transform = `matrix(${M[0]}, ${-M[1]}, ${-M[4]}, ${M[5]}, ${M[12] * px}, ${-M[13] * px})`;
      graphic.innerHTML = shape === 'triangle'
         ? '<svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="50,8 94,92 6,92" fill="#e07a3d"/></svg>'
         : '';
      for (const button of el.querySelectorAll('[data-note-action]'))
         button.classList.toggle('on', button.dataset.noteAction === shape);
   }
}

export class MatrixNode extends WorkspaceNode {
   get kind() { return 'matrix'; }

   icons() { return ['delete', 'move', 'recall']; }

   size() { return squareSize(.42); }

   chrome() {
      const box = this.size();
      const icon = Math.min(box.w, box.h) * .1;
      return { ...box, iconW: icon, iconH: icon, iconGap: icon * .28 };
   }

   textureSize() { return { w: 512, h: 512 }; }

   order() { return this.record.free || this.record.onBoard || !this.onLaptop() ? 4 : 3; }

   mountHTML() { return '<div class="workspace-matrix"></div>'; }

   paintKey(env) {
      const M = matOf(this.record);
      return `${this.order()}|${M.map(v => Math.round(v * 1000)).join(',')}|${env.selected ? 1 : 0}`;
   }

   paint(g, env) {
      const order = this.order();
      const M = matOf(this.record);
      const box = this.size();
      const xg = x => -1 + 2 * x / box.w;
      const yg = y => 1 - 2 * y / box.h;
      g.clear().setFont('Helvetica').setColor('#f4f7fb').fillRect(-1, -1, 2, 2);
      g.setColor(env.selected ? '#3268cf' : '#9aa8b8').lineWidth(.02).drawRect(-.96, -.96, 1.92, 1.92);
      const top = box.h * .08;
      const left = box.w * .08;
      const cellW = (box.w - left * 2) / order;
      const cellH = (box.h - top - box.h * .08) / order;
      g.setColor('#20212a').textHeight(Math.min(cellW / box.w, cellH / box.h) * .7);
      for (let row = 0; row < order; row++)
         for (let col = 0; col < order; col++)
            g.text(formatNum(M[cellIndex(order, row, col)]),
               xg(left + (col + .5) * cellW), yg(top + (row + .5) * cellH), 'center');
   }

   fillDesktop(el) {
      const order = this.order();
      const grid = el.querySelector('.workspace-matrix');
      const m = this.chrome();
      grid.style.top = `${(m.iconH + 2 * m.iconGap) / m.h * 100}%`;
      grid.style.gridTemplateColumns = `repeat(${order}, minmax(0, 1fr))`;
      if (grid.dataset.order !== String(order) || grid.children.length !== order * order) {
         grid.dataset.order = String(order);
         grid.innerHTML = Array.from({ length: order * order }, (_, index) =>
            `<input data-cell="${index}" inputmode="decimal" aria-label="Matrix value ${index + 1}">`).join('');
      }
      const values = matOf(this.record);
      for (const input of grid.querySelectorAll('input')) {
         if (document.activeElement === input) continue;
         const index = Number(input.dataset.cell);
         const text = formatNum(values[cellIndex(order, Math.floor(index / order), index % order)]);
         if (input.value !== text) input.value = text;
      }
   }
}

const kinds = { note: NoteNode, shape: ShapeNode, matrix: MatrixNode };

export const nodeKind = record => record.kind === 'shape' || record.kind === 'matrix' ? record.kind : 'note';

export const createNode = record => new kinds[nodeKind(record)](record);

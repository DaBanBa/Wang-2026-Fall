import { G2 } from '../../../util/g2.js';

export const BUTTON_W = .02;
export const BUTTON_H = .024;
export const BUTTON_LIFT = .014;

export const ICONS = {
   delete: {
      color: '#c73b3b', label: 'Delete',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
   },
   move: {
      color: '#2563b6', label: 'Move',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/></svg>',
   },
   image: {
      color: '#2f9e44', label: 'Attach image',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M6 16l4-4 3 3 3-3 2 2"/></svg>',
   },
   recall: {
      color: '#7c3aed', label: 'Return to screen',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V7M7 12l5-5 5 5"/><path d="M5 5h14"/></svg>',
   },
   square: {
      color: '#e0b43a', label: 'Square',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14"/></svg>',
   },
   circle: {
      color: '#3d6fe0', label: 'Circle',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/></svg>',
   },
   triangle: {
      color: '#e07a3d', label: 'Triangle',
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5l8 14H4z"/></svg>',
   },
};

export const ordered = names => [...names].reverse();

const glyph = (g, x0, y0, x1, y1, kind) => {
   const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
   const dx = (x1 - x0) * .28, dy = (y1 - y0) * .28;
   g.setColor('white').lineWidth(.015);
   if (kind === 'delete') {
      g.drawPath([[cx - dx, cy - dy], [cx + dx, cy + dy]]);
      g.drawPath([[cx + dx, cy - dy], [cx - dx, cy + dy]]);
   } else if (kind === 'move') {
      g.drawPath([[cx - dx, cy], [cx + dx, cy]]);
      g.drawPath([[cx, cy - dy], [cx, cy + dy]]);
      g.drawPath([[cx - dx, cy], [cx - dx * .55, cy + dy * .45]]);
      g.drawPath([[cx - dx, cy], [cx - dx * .55, cy - dy * .45]]);
      g.drawPath([[cx + dx, cy], [cx + dx * .55, cy + dy * .45]]);
      g.drawPath([[cx + dx, cy], [cx + dx * .55, cy - dy * .45]]);
      g.drawPath([[cx, cy + dy], [cx - dx * .45, cy + dy * .55]]);
      g.drawPath([[cx, cy + dy], [cx + dx * .45, cy + dy * .55]]);
      g.drawPath([[cx, cy - dy], [cx - dx * .45, cy - dy * .55]]);
      g.drawPath([[cx, cy - dy], [cx + dx * .45, cy - dy * .55]]);
   } else if (kind === 'image') {
      g.drawRect(cx - dx, cy - dy, dx * 2, dy * 2);
      g.drawPath([
         [cx - dx * .7, cy - dy * .4], [cx - dx * .1, cy + dy * .5],
         [cx + dx * .2, cy], [cx + dx * .7, cy + dy * .35],
      ]);
   } else if (kind === 'recall') {
      g.drawPath([[cx - dx, cy + dy * .7], [cx + dx, cy + dy * .7]]);
      g.drawPath([[cx, cy + dy * .35], [cx, cy - dy]]);
      g.drawPath([[cx - dx * .55, cy - dy * .2], [cx, cy - dy]]);
      g.drawPath([[cx + dx * .55, cy - dy * .2], [cx, cy - dy]]);
   } else if (kind === 'square') {
      g.fillRect(cx - dx, cy - dy, dx * 2, dy * 2);
   } else if (kind === 'circle') {
      g.fillOval(cx - dx, cy - dy, dx * 2, dy * 2);
   } else if (kind === 'triangle') {
      g.fillPath([[cx, cy + dy], [cx - dx, cy - dy], [cx + dx, cy - dy]]);
   }
};

export const pickIcon = (names, u) => {
   const icons = ordered(names);
   const index = Math.min(icons.length - 1, Math.max(0, Math.floor(u * icons.length)));
   return icons[index];
};

export const barExtents = count => ({ hx: count * BUTTON_W / 2, hy: BUTTON_H / 2 });

export const hitBar = (ray, hitQuad, names, x, y, z) => {
   if (!names.length) return null;
   const { hx, hy } = barExtents(names.length);
   const bar = hitQuad(ray, x, y, z, hx, hy);
   if (!bar) return null;
   return { t: bar.t, action: pickIcon(names, (bar.x - (x - hx)) / (2 * hx)) };
};

export const pointerBarAction = (names, p, center, screen) => {
   if (!names.length) return null;
   const hx = names.length * BUTTON_W / 2 / screen.width;
   const hy = BUTTON_H / 2 / screen.height;
   if (Math.abs(p.x - center.x) > hx || Math.abs(p.y - center.y) > hy) return null;
   return pickIcon(names, (p.x - (center.x - hx)) / (2 * hx));
};

export class ButtonBar {
   constructor(anchor) {
      this.anchor = anchor;
      this.mesh = anchor.add('square').color(1, 1, 1).dull();
      this.g = new G2(true, 512, 96);
      this.key = '';
      this.mesh.identity().scale(0);
   }

   paint(names, active, arm) {
      const key = `${names.join(',')}|${active || ''}`;
      if (key === this.key) return;
      this.key = key;
      const g = this.g;
      const icons = ordered(names);
      g.clear().setColor('#f4f1ea').fillRect(-1, -1, 2, 2);
      const w = 2 / icons.length;
      icons.forEach((kind, i) => {
         const x = -1 + i * w;
         g.setColor(ICONS[kind].color).fillRect(x + .04, -.72, w - .08, 1.44);
         glyph(g, x + .04, -.72, x + w - .04, .72, kind);
         if (active === kind)
            g.setColor('white').lineWidth(.04).drawRect(x + .08, -.6, w - .16, 1.2);
      });
      arm(this.mesh, g.getCanvas());
   }

   place(x, y, z, count) {
      const { hx, hy } = barExtents(count);
      this.mesh.identity().move(x, y, z).scale(hx, hy, 1);
   }

   hide() {
      this.mesh.identity().scale(0);
   }

   remove() {
      this.anchor.remove(this.mesh);
   }
}

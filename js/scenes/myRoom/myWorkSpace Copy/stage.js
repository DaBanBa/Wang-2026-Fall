import { G2 } from '../../../util/g2.js';
import * as cg from '../../../render/core/cg.js';
import * as layout from '../layout.js';
import { ButtonBar, barExtents, BUTTON_LIFT } from './buttons.js';
import { matOf, createNode } from './nodes.js';

// Reserved for room.js: 0 (legacy unit), 2 (cover), 4..10 (room canvases), 11 (rain), 12..15 (fonts).
const WORKSPACE_CHANNELS = [1, 3];
let nextWorkspaceChannel = 0;
export const allocChannel = () => {
   const ch = WORKSPACE_CHANNELS[nextWorkspaceChannel % WORKSPACE_CHANNELS.length];
   nextWorkspaceChannel++;
   return ch;
};

export const armCanvas = (node, canvas) => {
   const slots = window._canvas_txtr;
   if (node._txtr >= 0 && slots && slots[node._txtr]) {
      slots[node._txtr].src = canvas;
      slots[node._txtr].counter = 1;
   } else node.setTxtr(canvas, allocChannel());
};

export const boardMatrix = (u, v, z) => {
   const m = new cg.Matrix();
   m.translate(layout.board.x, layout.board.y, layout.board.z);
   m.rotateY(layout.board.yaw);
   m.translate(u, v, z);
   return m.getValue();
};

export const outsideScreen = note => {
   const box = createNode(note).size();
   const ax = note.x, ay = note.y, aw = box.w, ah = box.h;
   const x0 = Math.max(ax, -.5), y0 = Math.max(ay, -.5);
   const x1 = Math.min(ax + aw, .5), y1 = Math.min(ay + ah, .5);
   if (x1 - x0 <= 1e-4 || y1 - y0 <= 1e-4) return [{ x: ax, y: ay, w: aw, h: ah }];
   const parts = [];
   if (ay < y0 - 1e-4) parts.push({ x: ax, y: ay, w: aw, h: y0 - ay });
   if (ay + ah > y1 + 1e-4) parts.push({ x: ax, y: y1, w: aw, h: ay + ah - y1 });
   if (ax < x0 - 1e-4) parts.push({ x: ax, y: y0, w: x0 - ax, h: y1 - y0 });
   if (ax + aw > x1 + 1e-4) parts.push({ x: x1, y: y0, w: ax + aw - x1, h: y1 - y0 });
   return parts.filter(part => part.w > 1e-4 && part.h > 1e-4);
};

const wrap = (ctx, paragraph, maxWidth) => {
   if (!paragraph) return [''];
   const words = paragraph.split(' ');
   const lines = [];
   let line = '';
   const pushWide = value => {
      while (value && ctx.measureText(value).width > maxWidth) {
         let cut = value.length - 1;
         while (cut > 1 && ctx.measureText(value.slice(0, cut)).width > maxWidth) cut--;
         lines.push(value.slice(0, cut));
         value = value.slice(cut);
      }
      return value;
   };
   for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(trial).width > maxWidth) {
         lines.push(line);
         line = pushWide(word);
      } else line = pushWide(trial);
   }
   lines.push(line);
   return lines;
};

const imageStamp = src => {
   if (!src) return '0';
   const n = src.length;
   return `${n}:${src.charCodeAt(0)}:${src.charCodeAt(n >> 1)}:${src.charCodeAt(n - 1)}`;
};

const clipMesh = (note, parts) => {
   const verts = [];
   const push = (x, y, u, v) => verts.push({ pos: [x, y, 0], nor: [0, 0, 1], uv: [u, v] });
   const box = createNode(note).size();
   for (const part of parts) {
      const u0 = (part.x - note.x) / box.w, v0 = (part.y - note.y) / box.h;
      const u1 = u0 + part.w / box.w, v1 = v0 + part.h / box.h;
      const x0 = -1 + 2 * u0, x1 = -1 + 2 * u1;
      const yTop = 1 - 2 * v0, yBot = 1 - 2 * v1;
      push(x0, yTop, u0, v0); push(x0, yBot, u0, v1); push(x1, yTop, u1, v0);
      push(x0, yBot, u0, v1); push(x1, yBot, u1, v1); push(x1, yTop, u1, v0);
   }
   return clay.trianglesMesh(verts);
};

class PanelView {
   constructor(anchor, form, node) {
      const tex = node.textureSize();
      this.node = anchor.add(form).color(1, 1, 1).dull();
      this.g = node.panel() ? new G2(true, tex.w, tex.h) : null;
      this.form = form;
      this.key = '';
      this.clip = '';
      this.bar = node.panel() ? new ButtonBar(anchor) : null;
   }

   remove(anchor) {
      anchor.remove(this.node);
      if (this.bar) this.bar.remove();
   }
}

class SolidView {
   constructor(anchor, form) {
      this.mesh = anchor.add(form).dull();
      this.bar = new ButtonBar(anchor);
      this.form = form;
   }

   useForm(anchor, form) {
      anchor.remove(this.mesh);
      this.mesh = anchor.add(form).dull();
      this.form = form;
   }

   remove(anchor) {
      anchor.remove(this.mesh);
      this.bar.remove();
   }
}

export class Stage {
   constructor(model, session) {
      this.session = session;
      this.plane = model.add();
      this.anchor = model.add();
      this.boardRoot = model.add();
      this.panels = new Map();
      this.solids = new Map();
      this.boardPanels = new Map();
      this.boardSolids = new Map();
      this.images = new Map();
      this.meshSerial = 0;
      this.canClip = typeof clay.defineMesh === 'function' && typeof clay.trianglesMesh === 'function';
      this.aligned = false;
      this.work = true;
      this.screen = session.data().screen;
   }

   imageOf(src) {
      if (!src) return null;
      let image = this.images.get(src);
      if (!image) {
         image = new Image();
         image.onload = () => {
            for (const view of this.panels.values()) view.key = '';
            for (const view of this.boardPanels.values()) view.key = '';
         };
         image.onerror = () => console.error('Workspace image could not be decoded.');
         image.src = src;
         this.images.set(src, image);
      }
      return image;
   }

   paintPanel(view, note) {
      const node = createNode(note);
      const image = this.imageOf(note.image);
      const ready = image && image.complete && image.naturalWidth ? image.naturalWidth : 0;
      const env = {
         selected: note.id === this.session.data().selected,
         image, ready, imageStamp: imageStamp(note.image),
         wrap, texW: node.textureSize().w, texH: node.textureSize().h,
      };
      const key = node.paintKey(env);
      if (key !== view.key) {
         view.key = key;
         node.paint(view.g, env);
         armCanvas(view.node, view.g.getCanvas());
      }
   }

   placePanel(view, note, index) {
      if (!this.aligned || note.onBoard || createNode(note).kind === 'shape') {
         view.node.identity().scale(0);
         return;
      }
      const screenW = this.screen.width, screenH = this.screen.height;
      const box = createNode(note).size();
      const hw = box.w * screenW / 2, hh = box.h * screenH / 2;
      if (note.free) {
         if (this.canClip && view.clip !== 'full') {
            clay.defineMesh(view.form, clipMesh(note, [{ x: note.x, y: note.y, w: box.w, h: box.h }]));
            view.clip = 'full';
         }
         view.node.identity().move(note.px || 0, note.py || 0, note.pz || .02).scale(hw, hh, 1);
         return;
      }
      const parts = outsideScreen(note);
      if (!parts.length) {
         view.node.identity().scale(0);
         return;
      }
      if (this.canClip) {
         const key = parts.map(part =>
            [part.x - note.x, part.y - note.y, part.w, part.h].map(v => v.toFixed(4)).join(',')).join(';');
         if (key !== view.clip) {
            clay.defineMesh(view.form, clipMesh(note, parts));
            view.clip = key;
         }
      }
      const cx = note.x + box.w / 2, cy = note.y + box.h / 2;
      view.node.identity()
         .move(cx * screenW, -cy * screenH, .002 + index * .0002)
         .scale(hw, hh, 1);
   }

   syncPanels() {
      const notes = this.session.data().notes;
      const ids = new Set(notes.filter(note => !note.onBoard).map(note => note.id));
      for (const [id, view] of this.panels)
         if (!ids.has(id)) {
            view.remove(this.anchor);
            this.panels.delete(id);
         }
      notes.forEach((note, index) => {
         if (note.onBoard) return;
         const node = createNode(note);
         let view = this.panels.get(note.id);
         if (!view) {
            let form = 'square';
            if (this.canClip && node.panel()) {
               form = `wsNote${++this.meshSerial}`;
               const box = node.size();
               clay.defineMesh(form, clipMesh(note, [{ x: note.x, y: note.y, w: box.w, h: box.h }]));
            }
            view = new PanelView(this.anchor, form, node);
            this.panels.set(note.id, view);
         }
         if (view.bar) {
            const show = this.aligned && (note.free || outsideScreen(note).length > 0);
            if (show) {
               this.paintPanel(view, note);
               const bar = node.barWorld(this.screen);
               view.bar.paint(node.icons(), node.activeIcon(), armCanvas);
               view.bar.place(bar.x, bar.y, bar.z, node.icons().length);
            } else view.bar.hide();
         }
         this.placePanel(view, note, index);
      });
   }

   syncSolids() {
      const ids = new Set();
      for (const note of this.session.data().notes) {
         if (note.onBoard) continue;
         const node = createNode(note);
         if (!node.solid()) continue;
         ids.add(note.id);
         let view = this.solids.get(note.id);
         const form = node.form();
         if (!view) {
            view = new SolidView(this.anchor, form);
            this.solids.set(note.id, view);
         }
         if (view.form !== form) view.useForm(this.anchor, form);
         const color = node.color();
         view.mesh.color(color[0], color[1], color[2]);
         if (!this.aligned) {
            view.mesh.identity().scale(0);
            view.bar.hide();
            continue;
         }
         const pose = node.pose(this.screen);
         const M = matOf(note);
         view.mesh.setMatrix(cg.mMultiply(cg.mTranslate(pose.x, pose.y, pose.z),
            cg.mMultiply(M, cg.mScale(pose.s, pose.s, pose.s))));
         const bar = node.barWorld(this.screen);
         view.bar.paint(node.icons(), node.activeIcon(), armCanvas);
         view.bar.place(bar.x, bar.y, bar.z, node.icons().length);
      }
      for (const [id, view] of this.solids)
         if (!ids.has(id)) {
            view.remove(this.anchor);
            this.solids.delete(id);
         }
   }

   syncBoard() {
      const notes = this.session.data().notes.filter(note => note.onBoard);
      const panelIds = new Set();
      const solidIds = new Set();
      notes.forEach((note, index) => {
         const node = createNode(note);
         const spot = note.onBoard;
         if (node.kind === 'shape') {
            solidIds.add(note.id);
            let view = this.boardSolids.get(note.id);
            const form = node.form();
            if (!view) {
               view = new SolidView(this.boardRoot, form);
               this.boardSolids.set(note.id, view);
            }
            if (view.form !== form) view.useForm(this.boardRoot, form);
            if (!this.work) {
               view.mesh.identity().scale(0);
               view.bar.hide();
               return;
            }
            const color = node.color();
            view.mesh.color(color[0], color[1], color[2]);
            const s = node.halfExtent(this.screen) * 1.4;
            const M = matOf(note);
            const hy = s * (Math.abs(M[1]) + Math.abs(M[5]) + Math.abs(M[9]));
            view.mesh.setMatrix(cg.mMultiply(boardMatrix(spot.u, spot.v, 0.03),
               cg.mMultiply(M, cg.mScale(s, s, s))));
            const icons = node.icons();
            const bar = barExtents(icons.length);
            view.bar.paint(icons, node.activeIcon(), armCanvas);
            view.bar.mesh.setMatrix(cg.mMultiply(
               boardMatrix(spot.u + M[12], spot.v + M[13] + hy + BUTTON_LIFT + bar.hy, 0.035),
               cg.mScale(bar.hx, bar.hy, 1)));
            return;
         }
         panelIds.add(note.id);
         let view = this.boardPanels.get(note.id);
         if (!view) {
            view = new PanelView(this.boardRoot, 'square', node);
            this.boardPanels.set(note.id, view);
         }
         if (!this.work) {
            view.node.identity().scale(0);
            if (view.bar) view.bar.hide();
            return;
         }
         this.paintPanel(view, note);
         const box = node.size();
         const hw = box.w * this.screen.width * 0.7;
         const hh = box.h * this.screen.height * 0.7;
         view.node.setMatrix(cg.mMultiply(
            boardMatrix(spot.u, spot.v, 0.012 + index * 0.001),
            cg.mScale(hw, hh, 1)));
         if (view.bar) {
            const icons = node.icons();
            const bar = barExtents(icons.length);
            view.bar.paint(icons, node.activeIcon(), armCanvas);
            view.bar.mesh.setMatrix(cg.mMultiply(
               boardMatrix(spot.u, spot.v + hh + BUTTON_LIFT + bar.hy, 0.02 + index * 0.001),
               cg.mScale(bar.hx, bar.hy, 1)));
         }
      });
      for (const [id, view] of this.boardPanels)
         if (!panelIds.has(id)) {
            view.remove(this.boardRoot);
            this.boardPanels.delete(id);
         }
      for (const [id, view] of this.boardSolids)
         if (!solidIds.has(id)) {
            view.remove(this.boardRoot);
            this.boardSolids.delete(id);
         }
   }

   sync(aligned, screen, work = true) {
      this.aligned = aligned;
      this.screen = screen;
      this.work = work;
      this.syncPanels();
      this.syncSolids();
      this.syncBoard();
   }
}

import * as cg from '../../../render/core/cg.js';
import { buttonState } from '../../../render/core/controllerInput.js';
import * as layout from '../layout.js';
import { beamRayLocal } from '../pose.js';
import { hitBar, barExtents, BUTTON_LIFT, pickIcon } from './buttons.js';
import { createNode, matOf } from './nodes.js';
import { outsideScreen } from './stage.js';
import { LIMIT, clamp } from './session.js';

const boardBasis = () => {
   const m = new cg.Matrix();
   m.translate(layout.board.x, layout.board.y, layout.board.z);
   m.rotateY(layout.board.yaw);
   return m.getValue();
};

const frameRay = (ray, frame) => {
   const inv = cg.mInverse(frame);
   const o = cg.mTransform(inv, ray.o);
   const tip = cg.mTransform(inv, [ray.o[0] + ray.d[0], ray.o[1] + ray.d[1], ray.o[2] + ray.d[2]]);
   const d = [tip[0] - o[0], tip[1] - o[1], tip[2] - o[2]];
   const n = Math.hypot(d[0], d[1], d[2]);
   if (n < 1e-6) return null;
   return { o, d: d.map(v => v / n) };
};

const hitQuad = (ray, cx, cy, cz, hx, hy) => {
   if (Math.abs(ray.d[2]) < 1e-6) return null;
   const t = (cz - ray.o[2]) / ray.d[2];
   if (!(t > .02 && t < 8)) return null;
   const x = ray.o[0] + t * ray.d[0];
   const y = ray.o[1] + t * ray.d[1];
   if (Math.abs(x - cx) > hx || Math.abs(y - cy) > hy) return null;
   return { t, x, y };
};

const rayAabb = (ray, c, h) => {
   const half = Array.isArray(h) ? h : [h, h, h];
   let tMin = .02, tMax = 8;
   for (let a = 0; a < 3; a++) {
      const da = ray.d[a], oa = ray.o[a];
      if (Math.abs(da) < 1e-8) {
         if (oa < c[a] - half[a] || oa > c[a] + half[a]) return null;
         continue;
      }
      let t1 = (c[a] - half[a] - oa) / da, t2 = (c[a] + half[a] - oa) / da;
      if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
   }
   return tMin;
};

const boardHalf = (note, screen) => {
   const node = createNode(note);
   if (node.kind === 'shape') {
      const s = node.halfExtent(screen) * 1.4;
      const M = matOf(note);
      return {
         hx: s * (Math.abs(M[0]) + Math.abs(M[4]) + Math.abs(M[8])),
         hy: s * (Math.abs(M[1]) + Math.abs(M[5]) + Math.abs(M[9])),
         hz: s * (Math.abs(M[2]) + Math.abs(M[6]) + Math.abs(M[10])),
      };
   }
   const box = node.size();
   return { hx: box.w * screen.width * 0.7, hy: box.h * screen.height * 0.7, hz: 0.02 };
};

export class Hand {
   constructor(workspace) {
      this.workspace = workspace;
      this.wasDown = { left: false, right: false };
      this.grab = null;
      this.armed = false;
   }

   pressed(hand) {
      return !!(buttonState[hand]?.[0]?.pressed ||
         (window.handtracking && clay.handsWidget?.pinch?.[hand] > 0));
   }

   meters(note) {
      const screenW = this.workspace.screen.width, screenH = this.workspace.screen.height;
      const box = createNode(note).size();
      if (note.free)
         return { x: note.px || 0, y: note.py || 0, z: note.pz || .02, hx: box.w * screenW / 2, hy: box.h * screenH / 2 };
      const cx = note.x + box.w / 2, cy = note.y + box.h / 2;
      return { x: cx * screenW, y: -cy * screenH, z: .002, hx: box.w * screenW / 2, hy: box.h * screenH / 2 };
   }

   localPoint(note, hx, hy) {
      const m = this.meters(note);
      const box = createNode(note).size();
      const lx = (hx - (m.x - m.hx)) / (2 * m.hx) * box.w;
      const ly = ((m.y + m.hy) - hy) / (2 * m.hy) * box.h;
      return { x: note.x + lx, y: note.y + ly };
   }

   pickAnchor(ray) {
      let best = null;
      const consider = hit => { if (hit && (!best || hit.t < best.t)) best = hit; };
      for (const note of this.workspace.data().notes) {
         if (note.onBoard) continue;
         const node = createNode(note);
         const shown = node.solid() || node.panel() && (note.free || outsideScreen(note).length > 0);
         const bar = shown ? node.barWorld(this.workspace.screen) : null;
         const button = bar && hitBar(ray, hitQuad, node.icons(), bar.x, bar.y, bar.z);
         if (node.solid()) {
            if (button) consider({ t: button.t, note, action: button.action });
            const box = node.bounds(this.workspace.screen);
            const t = rayAabb(ray, [box.x, box.y, box.z], [box.hx, box.hy, box.hz]);
            if (t != null) consider({ t, note, action: null });
         } else if (node.panel() && (note.free || outsideScreen(note).length)) {
            if (button) consider({ t: button.t, note, action: button.action });
            const m = this.meters(note);
            const hit = hitQuad(ray, m.x, m.y, note.free ? m.z : .002, m.hx, m.hy);
            if (!hit) continue;
            const point = this.localPoint(note, hit.x, hit.y);
            if (!note.free && !outsideScreen(note).some(part =>
               point.x >= part.x && point.x <= part.x + part.w &&
               point.y >= part.y && point.y <= part.y + part.h)) continue;
            consider({ t: hit.t, note, action: null, point });
         }
      }
      return best;
   }

   pickBoard(ray) {
      if (!this.workspace.work) return null;
      let best = null;
      const consider = hit => { if (hit && (!best || hit.t < best.t)) best = hit; };
      const notes = this.workspace.data().notes;
      notes.forEach((note, index) => {
         if (!note.onBoard) return;
         const node = createNode(note);
         const icons = node.icons();
         const half = boardHalf(note, this.workspace.screen);
         const spot = note.onBoard;
         const bar = barExtents(icons.length);
         const M = matOf(note);
         const bx = spot.u + (node.kind === 'shape' ? M[12] : 0);
         const by = spot.v + (node.kind === 'shape' ? M[13] : 0) + half.hy + BUTTON_LIFT + bar.hy;
         const barHit = icons.length ? hitQuad(ray, bx, by, 0.03, bar.hx, bar.hy) : null;
         if (barHit) {
            const action = pickIcon(icons, (barHit.x - (bx - bar.hx)) / (2 * bar.hx));
            consider({ t: barHit.t, note, action, board: true, u: barHit.x, v: barHit.y });
         }
         if (node.kind === 'shape') {
            const t = rayAabb(ray, [spot.u + M[12], spot.v + M[13], 0.03 + M[14]], [half.hx, half.hy, Math.max(0.03, half.hz)]);
            if (t != null) consider({ t, note, action: null, board: true, u: ray.o[0] + ray.d[0] * t, v: ray.o[1] + ray.d[1] * t });
         } else {
            const hit = hitQuad(ray, spot.u, spot.v, 0.012 + index * 0.001, half.hx, half.hy);
            if (hit) consider({ t: hit.t, note, action: null, board: true, u: hit.x, v: hit.y });
         }
      });
      return best;
   }

   snapToBoard(note, anchor) {
      if (!this.workspace.work) return false;
      const world = cg.mTransform(anchor, [note.px || 0, note.py || 0, note.pz || 0]);
      const local = cg.mTransform(cg.mInverse(boardBasis()), world);
      if (Math.abs(local[2]) > 0.35) return false;
      if (Math.abs(local[0]) > layout.board.sx + 0.06 || Math.abs(local[1]) > layout.board.sy + 0.06) return false;
      const half = boardHalf(note, this.workspace.screen);
      note.onBoard = {
         u: clamp(local[0], -layout.board.sx + half.hx, layout.board.sx - half.hx),
         v: clamp(local[1], -layout.board.sy + half.hy, layout.board.sy - half.hy),
      };
      note.free = false;
      return true;
   }

   move(note, ray, anchor, worldRay) {
      const screenW = this.workspace.screen.width, screenH = this.workspace.screen.height;
      const grab = this.grab;
      if (grab.mode === 'board') {
         const bRay = frameRay(worldRay, boardBasis());
         const hit = bRay && hitQuad(bRay, 0, 0, 0.02, layout.board.sx + 0.08, layout.board.sy + 0.08);
         if (hit) {
            const half = boardHalf(note, this.workspace.screen);
            note.onBoard = {
               u: clamp(hit.x - grab.ou, -layout.board.sx + half.hx, layout.board.sx - half.hx),
               v: clamp(hit.y - grab.ov, -layout.board.sy + half.hy, layout.board.sy - half.hy),
            };
            return;
         }
         if (!anchor || !ray) return;
         delete note.onBoard;
         note.free = true;
         grab.mode = 'free';
         grab.dist = 0.65;
         grab.dx = grab.dy = grab.dz = 0;
      }
      if (!ray) return;
      if (grab.mode === 'plane') {
         const hit = hitQuad(ray, 0, 0, 0, 1e6, 1e6);
         if (!hit) return;
         const nx = hit.x / screenW, ny = -hit.y / screenH;
         const box = createNode(note).size();
         const x = nx - grab.ox, y = ny - grab.oy;
         const outside = x < -LIMIT || y < -LIMIT || x > LIMIT - box.w || y > LIMIT - box.h;
         if (!outside) {
            note.x = x;
            note.y = y;
            return;
         }
         const cx = x + box.w / 2, cy = y + box.h / 2;
         note.free = true;
         note.px = cx * screenW;
         note.py = -cy * screenH;
         note.pz = .08;
         const along = [ray.o[0] + ray.d[0] * hit.t, ray.o[1] + ray.d[1] * hit.t, ray.o[2] + ray.d[2] * hit.t];
         grab.mode = 'free';
         grab.dist = hit.t;
         grab.dx = note.px - along[0];
         grab.dy = note.py - along[1];
         grab.dz = note.pz - along[2];
         return;
      }
      const along = [
         ray.o[0] + ray.d[0] * grab.dist,
         ray.o[1] + ray.d[1] * grab.dist,
         ray.o[2] + ray.d[2] * grab.dist,
      ];
      note.px = along[0] + grab.dx;
      note.py = along[1] + grab.dy;
      note.pz = along[2] + grab.dz;
      if (this.workspace.work && worldRay) {
         const bRay = frameRay(worldRay, boardBasis());
         const boardHit = bRay && hitQuad(bRay, 0, 0, 0.02, layout.board.sx, layout.board.sy);
         if (boardHit && Math.abs(boardHit.t - grab.dist) < 0.35) {
            const half = boardHalf(note, this.workspace.screen);
            note.onBoard = {
               u: clamp(boardHit.x, -layout.board.sx + half.hx, layout.board.sx - half.hx),
               v: clamp(boardHit.y, -layout.board.sy + half.hy, layout.board.sy - half.hy),
            };
            note.free = false;
            grab.mode = 'board';
            grab.ou = grab.ov = 0;
            return;
         }
      }
      const planeHit = hitQuad(ray, 0, 0, 0, 1e6, 1e6);
      if (!planeHit) return;
      const nx = planeHit.x / screenW, ny = -planeHit.y / screenH;
      const near = Math.abs(note.pz) < .03 && Math.abs(planeHit.t - grab.dist) < .05;
      const onScreen = Math.abs(nx) <= .5 && Math.abs(ny) <= .5 && Math.abs(note.pz) < .12;
      const box = createNode(note).size();
      const inside = nx >= -LIMIT + box.w / 2 && nx <= LIMIT - box.w / 2 &&
                     ny >= -LIMIT + box.h / 2 && ny <= LIMIT - box.h / 2;
      if ((near || onScreen) && inside) {
         note.free = false;
         note.x = clamp(nx - box.w / 2, -LIMIT, LIMIT - box.w);
         note.y = clamp(ny - box.h / 2, -LIMIT, LIMIT - box.h);
         grab.mode = 'plane';
         grab.ox = nx - note.x;
         grab.oy = ny - note.y;
      }
   }

   act(note, action) {
      if (action === 'delete') this.workspace.deleteNote(note.id);
      else if (action === 'recall') {
         delete note.onBoard;
         this.workspace.recall(note);
      } else if (action === 'square' || action === 'circle' || action === 'triangle') {
         note.shape = action;
         this.workspace.publish();
      } else if (action === 'image') {
         this.workspace.data().selected = note.id;
         this.workspace.publish();
      }
   }

   rayOf(hand) {
      const beam = this.workspace.beams && this.workspace.beams[hand];
      return beam ? beamRayLocal(beam) : null;
   }

   update(anchor, used) {
      const down = { left: this.pressed('left'), right: this.pressed('right') };
      if (!down.left && !down.right) this.armed = true;
      if (!this.armed) {
         this.wasDown.left = down.left;
         this.wasDown.right = down.right;
         return;
      }
      if (this.grab) {
         if (used) used.add(this.grab.hand);
         const ray = this.rayOf(this.grab.hand);
         const note = this.workspace.data().notes.find(n => n.id === this.grab.id);
         if (!ray || !note || !down[this.grab.hand]) {
            const released = note;
            const wasFree = this.grab.mode === 'free';
            this.grab = null;
            if (released && wasFree && anchor) this.snapToBoard(released, anchor);
            this.workspace.apply.update();
            if (released) this.workspace.session.sendPose(released);
            this.workspace.publish();
         } else {
            const local = anchor ? frameRay(ray, anchor) : null;
            this.move(note, local, anchor, ray);
            this.workspace.apply.update();
            if (Date.now() - this.workspace.session.lastPoseShare >= 8) {
               this.workspace.session.sendPose(note);
               this.workspace.session.lastPoseShare = Date.now();
            }
         }
         this.wasDown.left = down.left;
         this.wasDown.right = down.right;
         return;
      }
      for (const hand of ['left', 'right']) {
         if (!down[hand] || this.wasDown[hand]) continue;
         const ray = this.rayOf(hand);
         if (!ray) continue;
         const local = anchor ? frameRay(ray, anchor) : null;
         const aHit = local ? this.pickAnchor(local) : null;
         const bRay = frameRay(ray, boardBasis());
         const bHit = bRay ? this.pickBoard(bRay) : null;
         const hit = aHit && bHit ? (aHit.t <= bHit.t ? aHit : bHit) : (aHit || bHit);
         if (!hit) continue;
         if (used) used.add(hand);
         const note = hit.note;
         if (hit.action && hit.action !== 'move') {
            this.act(note, hit.action);
            continue;
         }
         this.workspace.data().selected = note.id;
         if (hit.board) {
            this.grab = {
               hand, id: note.id, mode: 'board',
               ou: hit.u - note.onBoard.u,
               ov: hit.v - note.onBoard.v,
            };
         } else if (note.free) {
            const along = [
               local.o[0] + local.d[0] * hit.t,
               local.o[1] + local.d[1] * hit.t,
               local.o[2] + local.d[2] * hit.t,
            ];
            this.grab = {
               hand, id: note.id, mode: 'free', dist: hit.t,
               dx: (note.px || 0) - along[0],
               dy: (note.py || 0) - along[1],
               dz: (note.pz || 0) - along[2],
            };
         } else {
            const planeHit = hitQuad(local, 0, 0, 0, 1e6, 1e6);
            if (!planeHit) continue;
            const nx = planeHit.x / this.workspace.screen.width, ny = -planeHit.y / this.workspace.screen.height;
            this.grab = { hand, id: note.id, mode: 'plane', ox: nx - note.x, oy: ny - note.y };
         }
         this.workspace.session.sendPose(note);
         break;
      }
      this.wasDown.left = down.left;
      this.wasDown.right = down.right;
   }
}

import { G2 } from '../../../util/g2.js';
import * as cg from '../../../render/core/cg.js';
import { matOf, createNode } from './nodes.js';
import { armCanvas, allocChannel } from './stage.js';

export class Apply {
   constructor(workspace) {
      this.workspace = workspace;
      this.hold = null;
      this.remote = null;
      this.sent = false;
      this.ringG = new G2(true, 256, 256);
      this.ring = workspace.stage.anchor.add('square').color(1, 1, 1).dull();
      this.ring.setTxtr(this.ringG.getCanvas(), allocChannel());
      this.ring.identity().scale(0);
      this.ringKey = '';
   }

   progress() {
      if (!this.hold) return 0;
      if (this.hold.done) return 1;
      return Math.min(1, (performance.now() - this.hold.t0) / 1000);
   }

   current() {
      return this.hold ? { id: this.hold.id, p: Math.round(this.progress() * 20) / 20 } : null;
   }

   worldPoint(note) {
      const screen = this.workspace.data().screen;
      const M = matOf(note);
      if (note.free) return { x: (note.px || 0) + M[12], y: (note.py || 0) + M[13], z: (note.pz || 0) + M[14] };
      const box = createNode(note).size();
      const x = note.x + box.w / 2, y = note.y + box.h / 2;
      return { x: x * screen.width + M[12], y: -y * screen.height + M[13], z: M[14] };
   }

   hovering(matrix, shape) {
      if (createNode(shape).kind !== 'shape') return false;
      if (!!matrix.onBoard !== !!shape.onBoard) return false;
      if (matrix.onBoard && shape.onBoard)
         return Math.hypot(matrix.onBoard.u - shape.onBoard.u, matrix.onBoard.v - shape.onBoard.v) < 0.14;
      const a = this.worldPoint(matrix), b = this.worldPoint(shape);
      const box = createNode(shape).size();
      const reach = Math.min(box.w * this.workspace.data().screen.width, box.h * this.workspace.data().screen.height) * .65;
      return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < reach;
   }

   bake(shape, matrix) {
      const combined = cg.mMultiply(matOf(matrix).slice(), matOf(shape).slice());
      const screen = this.workspace.data().screen;
      if (shape.onBoard) {
         shape.onBoard.u += combined[12];
         shape.onBoard.v += combined[13];
      } else if (shape.free) {
         shape.px = (shape.px || 0) + combined[12];
         shape.py = (shape.py || 0) + combined[13];
         shape.pz = (shape.pz || 0) + combined[14];
      } else {
         shape.x += combined[12] / screen.width;
         shape.y -= combined[13] / screen.height;
      }
      combined[12] = combined[13] = combined[14] = 0;
      shape.M = combined;
   }

   update() {
      const grab = this.workspace.hand && this.workspace.hand.grab;
      const mouse = this.workspace.mouse.current;
      const dragId = grab && grab.id || mouse && mouse.id;
      const matrix = dragId && this.workspace.data().notes.find(note => note.id === dragId);
      if (!matrix || createNode(matrix).kind !== 'matrix') {
         this.hold = null;
         return;
      }
      const shape = this.workspace.data().notes.find(note => this.hovering(matrix, note));
      if (!shape) {
         this.hold = null;
         return;
      }
      if (!this.hold || this.hold.id !== shape.id || this.hold.from !== matrix.id)
         this.hold = { id: shape.id, from: matrix.id, t0: performance.now(), done: false };
      if (!this.hold.done && performance.now() - this.hold.t0 >= 1000) {
         this.bake(shape, matrix);
         this.hold.done = true;
         this.workspace.publish();
      }
   }

   drawRing(progress) {
      const key = progress.toFixed(2);
      if (key === this.ringKey) return;
      this.ringKey = key;
      const g = this.ringG;
      g.clear();
      const ctx = g.getContext();
      ctx.clearRect(0, 0, 256, 256);
      ctx.lineWidth = 16;
      ctx.strokeStyle = 'rgba(213,219,227,.95)';
      ctx.beginPath();
      ctx.arc(128, 128, 96, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#3268cf';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(128, 128, 96, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();
      armCanvas(this.ring, g.getCanvas());
   }

   show() {
      const local = this.hold && this.workspace.data().notes.find(note => note.id === this.hold.id);
      const remote = !this.hold && this.remote && this.workspace.data().notes.find(note => note.id === this.remote.id);
      const shape = local || remote;
      const progress = local ? this.progress() : this.remote ? this.remote.p : 0;
      const ring = this.workspace.desktop.root.querySelector('.workspace-apply');
      const prog = ring.querySelector('.workspace-apply-prog');
      const showDesktop = shape && !shape.free && !shape.onBoard && !createNode(shape).solid();
      ring.style.display = showDesktop ? 'block' : 'none';
      if (showDesktop) {
         const box = createNode(shape).size();
         const c = { x: shape.x + box.w / 2, y: shape.y + box.h / 2 };
         const side = Math.min(box.w * window.innerWidth, box.h * window.innerHeight) * .9;
         ring.style.left = `${(c.x + .5) * 100}%`;
         ring.style.top = `${(c.y + .5) * 100}%`;
         ring.style.width = ring.style.height = `${side}px`;
         const length = 2 * Math.PI * 44;
         prog.style.strokeDasharray = `${length}`;
         prog.style.strokeDashoffset = `${length * (1 - progress)}`;
      }
      if (!this.workspace.aligned || !shape || shape.onBoard || !createNode(shape).solid()) {
         this.ring.identity().scale(0);
         return;
      }
      this.drawRing(progress || 0);
      const pose = createNode(shape).pose(this.workspace.screen);
      const M = matOf(shape);
      const grow = Math.max(Math.hypot(M[0], M[1], M[2]), Math.hypot(M[4], M[5], M[6]), 1);
      this.ring.setMatrix(cg.mMultiply(
         cg.mTranslate(pose.x + M[12], pose.y + M[13], pose.z + M[14] + .012),
         cg.mScale(pose.s * grow * 1.9, pose.s * grow * 1.9, 1)));
   }
}

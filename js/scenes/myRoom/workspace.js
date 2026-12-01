import * as cg from '../../render/core/cg.js';
import { pointerBarAction } from './myWorkSpace Copy/buttons.js';
import { createNode } from './myWorkSpace Copy/nodes.js';
import { Session, Drag, GAZE, LIMIT, clamp } from './myWorkSpace Copy/session.js';
import { Stage, outsideScreen } from './myWorkSpace Copy/stage.js';
import { Hand } from './myWorkSpace Copy/hand.js';
import { Apply } from './myWorkSpace Copy/apply.js';
import { Desktop } from './myWorkSpace Copy/desktop.js';
import { Cursor } from './myWorkSpace Copy/cursor.js';
import { Calibration } from './myWorkSpace Copy/calibration.js';

export class Workspace {
   constructor(model, beams) {
      this.beams = beams;
      this.session = new Session();
      this.mouse = new Drag(this.session);
      this.listen = (target, type, fn, options) => this.session.listen(target, type, fn, options);
      this.clamp = clamp;
      this.limit = LIMIT;
      this.gaze = GAZE;
      this.reportError = message => window.alert(message);
      this.stage = new Stage(model, this.session);
      this.desktop = new Desktop(this);
      this.cursor = new Cursor(model, this);
      this.calibration = new Calibration(model);
      this.apply = new Apply(this);
      this.session.applyOf = () => this.apply.current();
      this.hand = new Hand(this);
      this.aligned = false;
      this.work = true;
      this.screen = this.data().screen;
   }

   data() { return this.session.data(); }

   publish() { this.session.publish(); }

   get drag() { return this.mouse.current; }

   holding(id) { return !!(this.hand.grab && this.hand.grab.hand === id); }

   sharePointer() { this.session.sharePointer(this.mouse.current); }

   flushPointer() { this.session.flushPointer(this.mouse.current); }

   asNode(note) { return createNode(note); }

   kindOf(note) { return createNode(note).kind; }

   showingBar(note) {
      const node = createNode(note);
      return node.solid() || node.panel() && outsideScreen(note).length > 0;
   }

   barPointer(note, p) {
      const node = createNode(note);
      return pointerBarAction(node.icons(), p, node.barPlane(this.data().screen), this.data().screen);
   }

   noteAt(p) {
      return [...this.data().notes].reverse().find(note => {
         if (note.free || note.onBoard) return false;
         if (this.showingBar(note) && this.barPointer(note, p)) return true;
         const node = createNode(note);
         if (node.solid()) return node.hitBody(p, this.data().screen) != null;
         const box = node.size();
         return p.x >= note.x && p.x <= note.x + box.w && p.y >= note.y && p.y <= note.y + box.h;
      });
   }

   pointerAction(note, p) {
      if (this.showingBar(note)) {
         const bar = this.barPointer(note, p);
         if (bar) return bar;
         const node = createNode(note);
         return node.solid() ? node.hitBody(p, this.data().screen) : null;
      }
      return this.actionAt(note, p);
   }

   actionAt(note, p) {
      const m = createNode(note).chrome();
      const x = p.x - note.x, y = p.y - note.y;
      if (y < m.iconGap || y > m.iconGap + m.iconH) return null;
      const names = createNode(note).icons();
      for (let i = 0; i < names.length; i++) {
         const left = m.w - (i + 1) * (m.iconGap + m.iconW);
         if (x >= left && x <= left + m.iconW) return names[i];
      }
      return null;
   }

   deleteNote(id) {
      const data = this.data();
      data.notes = data.notes.filter(note => note.id !== id);
      if (data.selected === id) data.selected = null;
      this.mouse.drop(id);
      if (this.hand.grab && this.hand.grab.id === id) this.hand.grab = null;
      this.publish();
   }

   recall(note) {
      const screen = this.data().screen;
      let x = note.x, y = note.y;
      const box = createNode(note).size();
      if (note.free && Number.isFinite(note.px) && Number.isFinite(note.py)) {
         x = note.px / screen.width - box.w / 2;
         y = -note.py / screen.height - box.h / 2;
      }
      delete note.onBoard;
      note.free = false;
      note.x = clamp(x, -LIMIT, LIMIT - box.w);
      note.y = clamp(y, -LIMIT, LIMIT - box.h);
      this.publish();
   }

   setMode(mode) {
      if (this.data().pointer.mode !== mode) {
         this.data().pointer.mode = mode;
         this.sharePointer();
      }
   }

   startDrag(note, p) { this.mouse.start(note, p); }

   moveDrag(p) { this.mouse.move(p); }

   endDrag() { this.mouse.end(); }

   frame({ work = true, used = null } = {}) {
      this.work = work;
      this.session.announce();
      const state = this.data();
      if (!state || !Array.isArray(state.notes) || !state.screen || !state.pointer) return;
      const remotePointer = this.session.takePointer();
      if (remotePointer !== undefined) this.apply.remote = remotePointer;
      const remotePose = this.session.takePose(id =>
         (this.mouse.current && this.mouse.current.id === id) ||
         (this.hand.grab && this.hand.grab.id === id));
      if (remotePose !== undefined) this.apply.remote = remotePose;
      this.screen = state.screen;
      this.aligned = false;
      this.desktop.syncScreenInputs();
      this.desktop.render();
      if (this.mouse.current && state.pointer.mode === 'gaze') {
         const gazed = this.cursor.activePointer();
         if (gazed !== state.pointer) this.moveDrag(gazed);
         this.sharePointer();
      }
      this.flushPointer();
      let aim = this.cursor.activePointer();
      const inXR = !!(window.isXR && window.isXR());
      if (!inXR) this.hand.armed = false;
      const cal = this.calibration.update({ inXR, screen: state.screen });
      if (!cal.aligned) {
         this.stage.plane.identity().scale(0);
         this.stage.anchor.identity().scale(0);
         this.cursor.hideSpatial();
         if (cal.pending && this.hand.grab) { this.hand.grab = null; this.publish(); }
         if (inXR && !cal.pending) this.hand.update(null, used);
      } else {
         const screenW = state.screen.width;
         const screenH = state.screen.height;
         const anchor = cal.anchor;
         const view = cal.view;
         this.stage.plane.setMatrix(cg.mMultiply(anchor, cg.mScale(screenW * 1.5, screenH * 1.5, 1)));
         this.stage.anchor.setMatrix(anchor);
         this.aligned = true;
         this.hand.update(anchor, used);
         if (state.pointer.mode === 'gaze') {
            const relative = cg.mMultiply(cg.mInverse(anchor), view);
            const origin = cg.mTransform(relative, [0, 0, 0]);
            const forward = cg.mTransform(relative, [0, 0, -1]);
            const dz = forward[2] - origin[2];
            const t = -origin[2] / dz;
            if (Number.isFinite(t) && t > 0) {
               const gaze = {
                  x: (origin[0] + t * (forward[0] - origin[0])) / screenW,
                  y: -(origin[1] + t * (forward[1] - origin[1])) / screenH,
                  time: Date.now(),
               };
               if (Math.abs(gaze.x) <= LIMIT && Math.abs(gaze.y) <= LIMIT) {
                  window[GAZE] = gaze;
                  if (!this.session.lastSentGaze || Math.hypot(gaze.x - this.session.lastSentGaze.x, gaze.y - this.session.lastSentGaze.y) > .0008) {
                     server.broadcastGlobal(GAZE);
                     this.session.lastSentGaze = gaze;
                  }
               } else if (this.session.lastSentGaze) {
                  window[GAZE] = null;
                  server.broadcastGlobal(GAZE);
                  this.session.lastSentGaze = null;
               }
            }
         }
         aim = this.cursor.activePointer();
         this.cursor.placeSpatial(anchor, aim, screenW, screenH);
      }
      this.cursor.placeCircle(aim);
      this.apply.update();
      const packet = this.apply.current();
      if (packet || this.apply.sent) {
         this.sharePointer();
         this.apply.sent = !!packet;
      }
      this.apply.show();
      this.stage.sync(this.aligned, this.screen, work);
   }

   dispose() {
      this.session.abort.abort();
      if (document.pointerLockElement === this.desktop.board) document.exitPointerLock();
      this.desktop.remove();
   }
}

export const createWorkspace = (model, beams) => new Workspace(model, beams);

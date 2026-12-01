import { createNode } from './nodes.js';

export const STATE = 'myWorkspaceData';
export const GAZE = 'myWorkspaceGaze';
export const POINTER = 'myWorkspacePointer';
export const POSE = 'myWorkspacePose';
export const REQUEST = 'myWorkspaceRequest';
export const LIMIT = 1.5;

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

const initialState = () => ({
   notes: [], selected: null, pointer: { x: 0, y: 0, mode: 'mouse' },
   screen: { width: .32, height: .18, distance: .6 },
});

export class Session {
   constructor() {
      this.abort = new AbortController();
      window[STATE] = window[STATE] || initialState();
      window[GAZE] = window[GAZE] || null;
      this.requestId = `${Date.now()}-${Math.random()}`;
      this.lastSentGaze = null;
      this.requested = false;
      this.lastRequest = null;
      this.observedPointer = null;
      this.pointerDirty = false;
      this.lastPointerShare = 0;
      this.lastPointerSent = '';
      this.observedPose = null;
      this.lastPoseShare = 0;
      this.applyOf = () => null;
   }

   listen(target, type, fn, options = {}) {
      target.addEventListener(type, fn, { ...options, signal: this.abort.signal });
   }

   data() { return window[STATE]; }

   publish() { server.broadcastGlobal(STATE); }

   pointerPacket(drag) {
      const note = drag && this.data().notes.find(n => n.id === drag.id);
      return {
         x: this.data().pointer.x, y: this.data().pointer.y,
         mode: this.data().pointer.mode === 'gaze' ? 'gaze' : 'mouse',
         drag: note ? { id: note.id, x: note.x, y: note.y } : null,
         apply: this.applyOf(),
      };
   }

   flushPointer(drag) {
      if (!this.pointerDirty) return;
      this.pointerDirty = false;
      const next = this.pointerPacket(drag);
      const dragKey = next.drag ? `${next.drag.id},${next.drag.x},${next.drag.y}` : '';
      const applyKey = next.apply ? `${next.apply.id},${next.apply.p}` : '';
      const key = `${next.x},${next.y},${next.mode},${dragKey},${applyKey}`;
      if (key === this.lastPointerSent) return;
      this.lastPointerSent = key;
      this.lastPointerShare = Date.now();
      this.observedPointer = window[POINTER] = next;
      server.broadcastGlobal(POINTER);
   }

   sharePointer(drag) {
      this.pointerDirty = true;
      if (Date.now() - this.lastPointerShare >= 8) this.flushPointer(drag);
   }

   sendPose(note) {
      window[POSE] = {
         id: note.id, x: note.x, y: note.y, free: !!note.free,
         px: note.px || 0, py: note.py || 0, pz: note.pz || 0,
         onBoard: note.onBoard || null,
         shape: note.shape || 'square',
         apply: this.applyOf(),
      };
      this.observedPose = window[POSE];
      server.broadcastGlobal(POSE);
   }

   announce() {
      if (!this.requested && server.socket && server.socket.readyState === 1) {
         window[REQUEST] = this.requestId;
         server.broadcastGlobal(REQUEST);
         this.requested = true;
      }
      if (window[REQUEST] && window[REQUEST] !== this.requestId && window[REQUEST] !== this.lastRequest) {
         this.lastRequest = window[REQUEST];
         this.publish();
      }
   }

   takePointer() {
      if (!window[POINTER] || window[POINTER] === this.observedPointer) return undefined;
      this.observedPointer = window[POINTER];
      if (!Number.isFinite(this.observedPointer.x) || !Number.isFinite(this.observedPointer.y)) return undefined;
      const state = this.data();
      state.pointer = {
         x: this.observedPointer.x, y: this.observedPointer.y,
         mode: this.observedPointer.mode === 'gaze' ? 'gaze' : 'mouse',
      };
      const moved = this.observedPointer.drag && state.notes.find(note => note.id === this.observedPointer.drag.id);
      if (moved && !moved.free && !moved.onBoard && Number.isFinite(this.observedPointer.drag.x) && Number.isFinite(this.observedPointer.drag.y)) {
         moved.x = this.observedPointer.drag.x;
         moved.y = this.observedPointer.drag.y;
      }
      return this.observedPointer.apply || null;
   }

   takePose(skip) {
      if (!window[POSE] || window[POSE] === this.observedPose) return undefined;
      this.observedPose = window[POSE];
      const posed = this.data().notes.find(note => note.id === this.observedPose.id);
      if (!posed || skip(posed.id)) return undefined;
      if (Number.isFinite(this.observedPose.x)) posed.x = this.observedPose.x;
      if (Number.isFinite(this.observedPose.y)) posed.y = this.observedPose.y;
      posed.free = !!this.observedPose.free;
      posed.px = this.observedPose.px || 0;
      posed.py = this.observedPose.py || 0;
      posed.pz = this.observedPose.pz || 0;
      if (this.observedPose.onBoard && Number.isFinite(this.observedPose.onBoard.u) && Number.isFinite(this.observedPose.onBoard.v))
         posed.onBoard = { u: this.observedPose.onBoard.u, v: this.observedPose.onBoard.v };
      else delete posed.onBoard;
      if (this.observedPose.shape) posed.shape = this.observedPose.shape;
      return this.observedPose.apply || null;
   }
}

export class Drag {
   constructor(session) {
      this.session = session;
      this.current = null;
   }

   start(note, p) {
      this.session.data().selected = note.id;
      this.current = { id: note.id, x: p.x - note.x, y: p.y - note.y };
      this.session.sharePointer(this.current);
      this.session.publish();
   }

   move(p) {
      const drag = this.current;
      const note = drag && this.session.data().notes.find(n => n.id === drag.id);
      if (!note || note.free || note.onBoard) return;
      const box = createNode(note).size();
      const x = clamp(p.x - drag.x, -LIMIT, LIMIT - box.w);
      const y = clamp(p.y - drag.y, -LIMIT, LIMIT - box.h);
      if (x === note.x && y === note.y) return;
      note.x = x;
      note.y = y;
   }

   end() {
      if (!this.current) return;
      this.current = null;
      this.session.publish();
   }

   drop(id) {
      if (this.current && this.current.id === id) this.current = null;
   }
}

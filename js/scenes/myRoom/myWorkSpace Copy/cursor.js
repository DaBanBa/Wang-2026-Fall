import { G2 } from '../../../util/g2.js';
import * as cg from '../../../render/core/cg.js';
import { allocChannel } from './stage.js';

export class Cursor {
   constructor(model, workspace) {
      const ctx = workspace;
      const board = ctx.desktop.board;
      const cursor = ctx.desktop.cursor;
      const { listen } = ctx;
      let pointerHeld = false;
      let edgeArmed = true;
      let lastEdgeRequest = 0;
      let suppressPointer = 0;
      let returningToScreen = false;
      let pressedDelete = null;
      let desktopPointer = { x: 0, y: 0 };
      let observedGaze = null;
      let gazeReceivedAt = 0;

      const spatial = model.add();
      const graphics = new G2(true, 64, 64);
      const toCursor = (x, y) => [x / 32 - 1, 1 - y / 32];
      const arrow = [[3, 2], [3, 47], [15, 35], [25, 57], [32, 54], [22, 32], [42, 32]]
         .map(([x, y]) => toCursor(x, y));
      graphics.setColor('white').fillPath(arrow);
      graphics.setColor('#172033').lineWidth(3 / 64).drawPath([...arrow, arrow[0]]);
      spatial.add('square').setTxtr(graphics.getCanvas(), allocChannel()).color(1, 1, 1).dull()
         .move(.003625, -.005625, 0).scale(.004, .006, 1);
      spatial.identity().scale(0);

      const pointFromEvent = e => ({
         x: e.clientX / window.innerWidth - .5,
         y: e.clientY / window.innerHeight - .5,
      });
      const setPoint = point => {
         desktopPointer = point;
         const wasGaze = ctx.data().pointer.mode === 'gaze';
         ctx.data().pointer = { ...point, mode: 'mouse' };
         return wasGaze;
      };
      const extend = () => {
         if (!board.requestPointerLock) return;
         try {
            const request = board.requestPointerLock();
            if (request && typeof request.catch === 'function')
               request.catch(() => {});
         } catch (error) {}
      };
      const activePointer = () => {
         if (window[ctx.gaze] !== observedGaze) {
            observedGaze = window[ctx.gaze];
            gazeReceivedAt = Date.now();
         }
         return ctx.data().pointer.mode === 'gaze' && observedGaze
            && Date.now() - gazeReceivedAt < 1000 ? observedGaze : ctx.data().pointer;
      };
      const onLaptop = p => Math.abs(p.x) <= .5 && Math.abs(p.y) <= .5;
      const wellInside = p => Math.abs(p.x) < .47 && Math.abs(p.y) < .47;
      const toolbarControlAt = p => {
         const x = (p.x + .5) * window.innerWidth;
         const y = (p.y + .5) * window.innerHeight;
         for (const el of ctx.desktop.root.querySelectorAll('.workspace-toolbar button, .workspace-toolbar input')) {
            if (el.closest('[hidden]')) continue;
            const r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) continue;
            if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return el;
         }
         return null;
      };
      const pointerPress = p => {
         const note = ctx.noteAt(p);
         if (!note) return false;
         const action = ctx.pointerAction(note, p);
         if (action === 'delete') pressedDelete = note.id;
         else if (action === 'move' || action === 'body') ctx.startDrag(note, p);
         else if (action === 'image') {
            ctx.data().selected = note.id;
            ctx.publish();
            if (!(window.isXR && window.isXR())) ctx.desktop.file.click();
         } else if (action === 'recall') ctx.recall(note);
         else if (action === 'square' || action === 'circle' || action === 'triangle') {
            note.shape = action;
            ctx.publish();
         } else {
            ctx.data().selected = note.id;
            ctx.publish();
            if (ctx.kindOf(note) === 'note') ctx.desktop.focusEditor(note);
         }
         return true;
      };
      const pointerRelease = () => {
         if (pressedDelete) {
            const note = ctx.data().notes.find(n => n.id === pressedDelete);
            if (note && ctx.noteAt(activePointer()) === note &&
                ctx.pointerAction(note, activePointer()) === 'delete')
               ctx.deleteNote(note.id);
            pressedDelete = null;
         }
         ctx.endDrag();
      };
      const gazeActive = () => ctx.data().pointer.mode === 'gaze' && activePointer() !== ctx.data().pointer;

      listen(document, 'mousemove', e => {
         if (document.pointerLockElement === board) {
            if (!e.movementX && !e.movementY) return;
            if (ctx.data().pointer.mode === 'gaze') {
               const p = activePointer();
               desktopPointer = { x: p.x, y: p.y };
            }
            setPoint({
               x: ctx.clamp(desktopPointer.x + e.movementX / window.innerWidth, -ctx.limit, ctx.limit),
               y: ctx.clamp(desktopPointer.y + e.movementY / window.innerHeight, -ctx.limit, ctx.limit),
            });
            ctx.moveDrag(desktopPointer);
            ctx.sharePointer();
            if (!ctx.drag && !pointerHeld && !pressedDelete && wellInside(desktopPointer)) {
               returningToScreen = true;
               document.exitPointerLock();
            }
         } else if ((!window.isXR || !window.isXR()) && Number.isFinite(e.clientX) &&
                    Number.isFinite(e.clientY) && (e.movementX || e.movementY)) {
            if (performance.now() < suppressPointer) return;
            const point = pointFromEvent(e);
            if (point.x !== desktopPointer.x || point.y !== desktopPointer.y || ctx.data().pointer.mode !== 'mouse') {
               const wasGaze = setPoint(point);
               ctx.moveDrag(point);
               if (wasGaze || ctx.drag || document.pointerLockElement === board) ctx.sharePointer();
            }
            const inset = e.clientX > 32 && e.clientY > 32 &&
               e.clientX < window.innerWidth - 32 && e.clientY < window.innerHeight - 32;
            const nearEdge = e.clientX <= 2 || e.clientY <= 2 ||
               e.clientX >= window.innerWidth - 2 || e.clientY >= window.innerHeight - 2;
            if (inset) edgeArmed = true;
            else if (nearEdge && edgeArmed && Date.now() - lastEdgeRequest > 400) {
               edgeArmed = false;
               lastEdgeRequest = Date.now();
               extend();
            }
         }
      });
      listen(document, 'mousedown', e => {
         if (e.button !== 0) return;
         pointerHeld = true;
         if (document.pointerLockElement !== board) return;
         const p = activePointer();
         const control = toolbarControlAt(p);
         if (control) {
            e.preventDefault();
            e.stopPropagation();
            if (control.tagName === 'INPUT') control.focus();
            else control.click();
            return;
         }
         if (ctx.data().pointer.mode === 'gaze' && p === ctx.data().pointer) {
            ctx.reportError('Gaze is unavailable: enter AR and look at the workspace.');
            return;
         }
         if (pointerPress(p)) {
            e.preventDefault();
            e.stopPropagation();
         }
      }, { capture: true });
      listen(document, 'mouseup', e => {
         if (e.button !== 0) return;
         pointerHeld = false;
         pointerRelease();
         ctx.flushPointer();
         if (document.pointerLockElement === board && !ctx.drag && wellInside(activePointer()))
            document.exitPointerLock();
      });
      listen(document, 'pointerlockchange', () => {
         const locked = document.pointerLockElement === board;
         cursor.style.display = locked ? 'block' : 'none';
         if (!locked) {
            suppressPointer = performance.now() + 80;
            if (!returningToScreen) ctx.endDrag();
            pressedDelete = null;
            returningToScreen = false;
            edgeArmed = false;
            if (!onLaptop(desktopPointer)) {
               setPoint({
                  x: ctx.clamp(desktopPointer.x, -.5, .5),
                  y: ctx.clamp(desktopPointer.y, -.5, .5),
               });
               ctx.sharePointer();
            }
         } else if (!ctx.drag && !pointerHeld && wellInside(activePointer())) {
            document.exitPointerLock();
            return;
         } else ctx.publish();
         if (locked && (!server.socket || server.socket.readyState !== 1))
            ctx.reportError('Mouse extended, but the shared session is disconnected. Reconnect to see it in the headset.');
      });

      Object.defineProperty(this, 'held', {
         get() { return pointerHeld; },
         set(value) { pointerHeld = value; },
      });
      this.pointFromEvent = pointFromEvent;
      this.setPoint = setPoint;
      this.extend = extend;
      this.activePointer = activePointer;
      this.pointerPress = pointerPress;
      this.pointerRelease = pointerRelease;
      this.gazeActive = gazeActive;
      this.placeCircle = aim => {
         const locked = document.pointerLockElement === board;
         cursor.style.display = locked ? 'block' : 'none';
         cursor.style.left = `${(aim.x + .5) * 100}%`;
         cursor.style.top = `${(aim.y + .5) * 100}%`;
      };
      this.placeSpatial = (anchor, aim, screenW, screenH) => {
         if (Math.abs(aim.x) > .5 || Math.abs(aim.y) > .5)
            spatial.setMatrix(cg.mMultiply(anchor,
               cg.mTranslate(aim.x * screenW, -aim.y * screenH, .005)));
         else spatial.identity().scale(0);
      };
      this.hideSpatial = () => { spatial.identity().scale(0); };
   }
}

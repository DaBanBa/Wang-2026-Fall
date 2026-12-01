import * as cg from '../../../render/core/cg.js';
import { xrEntryUI } from '../../../global.js';
import { ICONS } from './buttons.js';
import {
   NOTE_W as WIDTH, NOTE_H as HEIGHT, ICON_W, ICON_H, ICON_GAP,
   identity16, matOf, cellIndex, formatNum,
} from './nodes.js';

export class Desktop {
   constructor(workspace) {
      const ctx = workspace;
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.href = new URL('./workspace.css', import.meta.url);
      document.head.appendChild(style);
      const root = document.createElement('div');
      root.id = 'my-workspace';
      root.style.setProperty('--workspace-content-top', `${(ICON_H + 2 * ICON_GAP) / HEIGHT * 100}%`);
      root.style.setProperty('--workspace-icon-top', `${ICON_GAP / HEIGHT * 100}%`);
      root.style.setProperty('--workspace-icon-width', `${ICON_W / WIDTH * 100}%`);
      root.style.setProperty('--workspace-icon-height', `${ICON_H / HEIGHT * 100}%`);
      root.innerHTML = `
      <div class="workspace-board" aria-label="Workspace notes">
         <svg class="workspace-apply" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="44" fill="none" stroke="#d5dbe3" stroke-width="8"></circle>
            <circle class="workspace-apply-prog" cx="50" cy="50" r="44" fill="none" stroke="#3268cf" stroke-width="8" stroke-linecap="round" transform="rotate(-90 50 50)"></circle>
         </svg>
      </div>
      <div class="workspace-cursor"></div>
      <div class="workspace-toolbar">
         <div class="workspace-tool">
            <button data-action="add" aria-label="Add node" title="Add node">+</button>
            <div class="workspace-flyout" data-flyout="add" hidden>
               <button data-action="new">Note</button>
               <button data-action="shape">Shape</button>
               <button data-action="matrix">Matrix</button>
            </div>
         </div>
         <button data-action="xr">AR</button>
         <div class="workspace-tool">
            <button data-action="window" aria-label="Window size" title="Window size">windowSize</button>
            <div class="workspace-flyout" data-flyout="window" hidden>
               <label title="Screen width (m)">w <input data-screen="width" type="text" inputmode="decimal" aria-label="Screen width in meters"></label>
               <label title="Screen height (m)">h <input data-screen="height" type="text" inputmode="decimal" aria-label="Screen height in meters"></label>
               <label title="Eye-to-screen distance (m)">d <input data-screen="distance" type="text" inputmode="decimal" aria-label="Eye-to-screen distance in meters"></label>
            </div>
         </div>
         <input class="workspace-file" type="file" accept="image/*" hidden>
      </div>
      <textarea class="workspace-input" aria-label="Edit selected note"></textarea>`;
      document.body.appendChild(root);
      const board = root.querySelector('.workspace-board');
      const cursor = root.querySelector('.workspace-cursor');
      const editor = root.querySelector('.workspace-input');
      const file = root.querySelector('.workspace-file');
      const { listen } = ctx;
      const selected = () => ctx.data().notes.find(note => note.id === ctx.data().selected);
      const toggleFlyout = name => {
         const fly = root.querySelector(`[data-flyout="${name}"]`);
         const show = fly.hidden;
         for (const el of root.querySelectorAll('.workspace-flyout')) el.hidden = true;
         fly.hidden = !show;
      };
      const closeFlyouts = () => {
         for (const el of root.querySelectorAll('.workspace-flyout')) el.hidden = true;
      };
      const focusEditor = note => {
         editor.value = note.text;
         editor.focus({ preventScroll: true });
         editor.setSelectionRange(editor.value.length, editor.value.length);
      };

      listen(root, 'click', e => {
         const button = e.target.closest('button[data-action]');
         if (!button) return;
         const action = button.dataset.action;
         if (action === 'add' || action === 'window') {
            toggleFlyout(action);
            return;
         }
         if (action === 'new' || action === 'shape' || action === 'matrix') {
            closeFlyouts();
            const note = {
               id: `${Date.now()}-${cg.uniqueID()}`, x: -.2, y: -.2, text: '', image: '',
               kind: action === 'new' ? 'note' : action, shape: 'square',
               M: identity16(), free: false, px: 0, py: 0, pz: 0,
            };
            ctx.data().notes.push(note);
            ctx.data().selected = note.id;
            ctx.publish();
         } else if (action === 'xr') {
            const entry = xrEntryUI();
            if (!entry || !entry.enabled) return ctx.reportError('AR is not available in this browser.');
            entry.domElement.click();
         }
      });
      listen(file, 'change', () => {
         const chosen = file.files[0];
         const id = ctx.data().selected;
         file.value = '';
         if (!chosen) return;
         const reader = new FileReader();
         reader.onerror = () => ctx.reportError('Could not read the image.');
         reader.onload = () => {
            const note = ctx.data().notes.find(n => n.id === id);
            if (!note) return;
            note.image = reader.result;
            ctx.publish();
         };
         reader.readAsDataURL(chosen);
      });
      for (const input of root.querySelectorAll('[data-screen]')) {
         input.value = ctx.data().screen[input.dataset.screen];
         listen(input, 'change', () => {
            const value = Number(input.value);
            if (!Number.isFinite(value) || value <= 0) {
               input.value = ctx.data().screen[input.dataset.screen];
               return;
            }
            ctx.data().screen[input.dataset.screen] = value;
            ctx.publish();
         });
      }
      listen(board, 'mousedown', e => {
         if (e.button === 0) ctx.cursor.held = true;
         if (document.pointerLockElement === board) return;
         const control = e.target.closest('[data-note-action]');
         const noteElement = e.target.closest('.workspace-note');
         if (!noteElement) return;
         const note = ctx.data().notes.find(n => n.id === noteElement.dataset.id);
         if (!note || note.free || note.onBoard) return;
         if (e.target.closest('.workspace-matrix input')) return;
         const shapeDrag = ctx.kindOf(note) === 'shape' && !control && e.button === 0;
         if (control && control.dataset.noteAction !== 'move') return;
         ctx.data().selected = note.id;
         if ((shapeDrag || control && control.dataset.noteAction === 'move') && e.button === 0) {
            e.preventDefault();
            const point = ctx.cursor.pointFromEvent(e);
            ctx.cursor.setPoint(point);
            ctx.startDrag(note, point);
            ctx.cursor.extend();
         } else {
            ctx.setMode('mouse');
            ctx.publish();
         }
      });
      listen(board, 'click', e => {
         const noteElement = e.target.closest('.workspace-note');
         if (!noteElement) return;
         const note = ctx.data().notes.find(n => n.id === noteElement.dataset.id);
         const action = e.target.closest('[data-note-action]')?.dataset.noteAction;
         if (!note || note.free || note.onBoard || !action) return;
         if (action === 'delete') ctx.deleteNote(note.id);
         else if (action === 'image') {
            ctx.data().selected = note.id;
            ctx.publish();
            file.click();
         } else if (action === 'recall') ctx.recall(note);
         else if (action === 'square' || action === 'circle' || action === 'triangle') {
            note.shape = action;
            ctx.publish();
         }
      });
      let heldArrow = null;
      const arrowButtons = { ArrowLeft: 0, ArrowRight: 2 };
      const matrixInputs = input => [...input.closest('.workspace-matrix').querySelectorAll('input')];
      const focusMatrix = (input, index) => {
         const inputs = matrixInputs(input);
         const next = inputs[index];
         if (!next) return;
         next.focus();
         next.select();
      };
      listen(document, 'keydown', e => {
         const matrixInput = e.target.closest && e.target.closest('.workspace-matrix input');
         if (matrixInput) {
            const inputs = matrixInputs(matrixInput);
            const index = inputs.indexOf(matrixInput);
            const order = Math.round(Math.sqrt(inputs.length));
            let next = null;
            if (e.key === 'Enter') next = (index + 1) % inputs.length;
            else if (e.key === 'ArrowRight') next = index + 1;
            else if (e.key === 'ArrowLeft') next = index - 1;
            else if (e.key === 'ArrowDown') next = index + order;
            else if (e.key === 'ArrowUp') next = index - order;
            if (next != null && inputs[next]) {
               e.preventDefault();
               e.stopPropagation();
               focusMatrix(matrixInput, next);
            }
            return;
         }
         if (e.target.closest && e.target.closest('.workspace-toolbar')) return;
         if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Escape') return;
         if (arrowButtons[e.key] !== undefined && ctx.cursor.gazeActive()) {
            e.preventDefault();
            e.stopPropagation();
            if (e.repeat || heldArrow) return;
            heldArrow = e.key;
            const p = ctx.cursor.activePointer();
            if (arrowButtons[e.key] === 0) ctx.cursor.pointerPress(p);
            else {
               const note = ctx.noteAt(p);
               if (note) {
                  ctx.data().selected = note.id;
                  ctx.startDrag(note, p);
                  ctx.publish();
               }
            }
            return;
         }
         ctx.setMode('gaze');
      }, { capture: true });
      listen(document, 'keyup', e => {
         if (e.key !== heldArrow) return;
         heldArrow = null;
         e.stopPropagation();
         ctx.cursor.pointerRelease();
      }, { capture: true });
      listen(editor, 'input', () => {
         const note = selected();
         if (note && ctx.kindOf(note) === 'note') { note.text = editor.value; ctx.publish(); }
      });
      const commitCell = input => {
         const noteElement = input.closest('.workspace-note');
         const note = noteElement && ctx.data().notes.find(n => n.id === noteElement.dataset.id);
         if (!note) return;
         const value = Number(input.value);
         if (!Number.isFinite(value)) return;
         const order = Number(input.closest('.workspace-matrix').dataset.order);
         const index = matrixInputs(input).indexOf(input);
         matOf(note)[cellIndex(order, Math.floor(index / order), index % order)] = value;
         ctx.publish();
      };
      listen(board, 'focusout', e => {
         if (!e.target.matches || !e.target.matches('.workspace-matrix input')) return;
         const input = e.target;
         const noteElement = input.closest('.workspace-note');
         const note = noteElement && ctx.data().notes.find(n => n.id === noteElement.dataset.id);
         if (!note) return;
         const order = Number(input.closest('.workspace-matrix').dataset.order);
         const index = matrixInputs(input).indexOf(input);
         input.value = formatNum(matOf(note)[cellIndex(order, Math.floor(index / order), index % order)]);
      });
      listen(board, 'input', e => {
         if (e.target.matches && e.target.matches('.workspace-matrix input')) {
            commitCell(e.target);
            return;
         }
         if (e.target.tagName !== 'TEXTAREA') return;
         const note = ctx.data().notes.find(n => n.id === e.target.closest('.workspace-note').dataset.id);
         if (note) { note.text = e.target.value; ctx.publish(); }
      });
      const syncField = el => {
         if (el === editor) {
            const note = selected();
            if (note && ctx.kindOf(note) !== 'shape') { note.text = el.value; ctx.publish(); }
         } else if (el.tagName === 'TEXTAREA') {
            const noteElement = el.closest('.workspace-note');
            const note = noteElement && ctx.data().notes.find(n => n.id === noteElement.dataset.id);
            if (note && ctx.kindOf(note) === 'note') { note.text = el.value; ctx.publish(); }
         } else if (el.matches && el.matches('.workspace-matrix input')) commitCell(el);
      };
      const applyBlockedKey = e => {
         const el = e.target;
         if (!e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
         if (el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT') return;
         const value = el.value;
         const start = el.selectionStart ?? value.length;
         const end = el.selectionEnd ?? value.length;
         const set = (text, caret) => {
            el.value = text;
            el.selectionStart = el.selectionEnd = caret;
            syncField(el);
         };
         if (e.key.length === 1)
            set(value.slice(0, start) + e.key + value.slice(end), start + 1);
         else if (e.key === 'Backspace') {
            const from = start === end ? Math.max(0, start - 1) : start;
            set(value.slice(0, from) + value.slice(end), from);
         } else if (e.key === 'ArrowLeft')
            el.selectionStart = el.selectionEnd = start === end ? Math.max(0, start - 1) : start;
         else if (e.key === 'ArrowRight')
            el.selectionStart = el.selectionEnd = start === end ? Math.min(value.length, end + 1) : end;
      };
      for (const type of ['keydown', 'keyup']) {
         listen(root, type, e => {
            if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') e.stopPropagation();
            if (type === 'keydown') applyBlockedKey(e);
         });
      }

      let lastRevision = '';
      const stamp = () => JSON.stringify({
         notes: ctx.data().notes.map(n => [
            n.id, n.x, n.y, n.free ? 1 : 0, n.onBoard ? `${n.onBoard.u},${n.onBoard.v}` : '',
            ctx.kindOf(n), n.shape || '',
            n.px || 0, n.py || 0, n.pz || 0, n.text,
            (n.image || '').length, (n.image || '').slice(-16),
            (n.M || []).map(v => Math.round(v * 1000) / 1000).join(','),
         ]),
         selected: ctx.data().selected,
         view: [window.innerWidth, window.innerHeight],
      });
      const render = () => {
         const snapshot = stamp();
         if (snapshot === lastRevision) return;
         lastRevision = snapshot;
         const ids = new Set(ctx.data().notes.map(n => n.id));
         for (const el of [...board.children])
            if (el.classList.contains('workspace-note') && !ids.has(el.dataset.id)) el.remove();
         for (const note of ctx.data().notes) {
            const node = ctx.asNode(note);
            const kind = node.kind;
            let el = [...board.children].find(child => child.dataset.id === note.id);
            if (!el || el.dataset.kind !== kind) {
               if (el) el.remove();
               el = document.createElement('div');
               el.className = 'workspace-note';
               el.dataset.id = note.id;
               el.dataset.kind = kind;
               el.classList.toggle('shape', kind === 'shape');
               el.classList.toggle('matrix', kind === 'matrix');
               const buttons = node.icons().map(name =>
                  `<button type="button" class="workspace-icon workspace-${name}" data-note-action="${name}" aria-label="${ICONS[name].label}" title="${ICONS[name].label}">${ICONS[name].svg}</button>`
               ).join('');
               el.innerHTML = node.mountHTML() + buttons;
               board.appendChild(el);
            }
            const m = node.chrome();
            el.hidden = !!note.free || !!note.onBoard || node.solid();
            el.classList.toggle('selected', note.id === ctx.data().selected);
            el.style.left = `${(note.x + .5) * 100}%`;
            el.style.top = `${(note.y + .5) * 100}%`;
            el.style.width = `${m.w * 100}%`;
            el.style.height = `${m.h * 100}%`;
            node.icons().forEach((name, index) => {
               const button = el.querySelector(`[data-note-action="${name}"]`);
               const slot = index + 1;
               button.style.right = `${(slot * m.iconGap + (slot - 1) * m.iconW) / m.w * 100}%`;
               button.style.top = `${m.iconGap / m.h * 100}%`;
               button.style.width = `${m.iconW / m.w * 100}%`;
               button.style.height = `${m.iconH / m.h * 100}%`;
            });
            node.fillDesktop(el, { innerWidth: window.innerWidth, screen: ctx.data().screen });
         }
         if (document.activeElement === editor && selected() && editor.value !== selected().text)
            editor.value = selected().text;
      };
      const syncScreenInputs = () => {
         for (const input of root.querySelectorAll('[data-screen]'))
            if (document.activeElement !== input) input.value = ctx.data().screen[input.dataset.screen];
      };

      this.root = root;
      this.board = board;
      this.cursor = cursor;
      this.editor = editor;
      this.file = file;
      this.focusEditor = focusEditor;
      this.render = render;
      this.syncScreenInputs = syncScreenInputs;
      this.remove = () => {
         style.remove();
         root.remove();
      };
   }
}

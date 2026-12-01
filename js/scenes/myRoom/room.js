import * as cg from '../../render/core/cg.js';
import { G2 } from '../../util/g2.js';
import * as layout from './layout.js';
import { ControllerBeam } from '../../render/core/controllerInput.js';
import { headPose, mouseHit, mouseRay, makeEdges, controllerLive, controllerPose, triggerDown, faceDown, stick, beamRayLocal } from './pose.js';
import { createMedia } from './media.js';
import { books, bookView } from './books.js';
import { createBoard } from './board.js';
import { createWorkspace } from './workspace.js';

const HAND_UI = [
   { id: 'prev', x: -0.58, y: 0.42, w: 0.34, h: 0.22 },
   { id: 'play', x: 0, y: 0.42, w: 0.42, h: 0.22 },
   { id: 'next', x: 0.58, y: 0.42, w: 0.34, h: 0.22 },
   { id: 'vol', x: 0, y: 0.02, w: 1.4, h: 0.18, slider: true },
   { id: 'light', x: 0, y: -0.34, w: 1.4, h: 0.18, slider: true },
   { id: 'work', x: -0.4, y: -0.7, w: 0.66, h: 0.26 },
   { id: 'relax', x: 0.4, y: -0.7, w: 0.66, h: 0.26 },
];

const BED_UI = [
   { id: 'play', x: -0.28, y: -0.08, w: 0.5, h: 0.28 },
   { id: 'next', x: 0.32, y: -0.08, w: 0.5, h: 0.28 },
   { id: 'vol', x: 0, y: -0.55, w: 1.35, h: 0.2, slider: true },
];

const GLASS_UI = [
   { id: 'mins', x: 0, y: -0.02, w: 1.45, h: 0.22, slider: true },
   { id: 'start', x: 0, y: -0.58, w: 1.2, h: 0.32 },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const hit = (uv, control) =>
   Math.abs(uv[0] - control.x) < control.w / 2 && Math.abs(uv[1] - control.y) < control.h / 2;

const findControl = (controls, uv) => {
   for (let i = controls.length - 1; i >= 0; i--)
      if (hit(uv, controls[i])) return controls[i];
   return null;
};

const sliderValue = (uv, control) => clamp((uv[0] - (control.x - control.w / 2)) / control.w, 0, 1);

function canvas(w, h) {
   const g = new G2(false, w, h);
   g.setFont('Helvetica');
   return g;
}

function fill(g, color) {
   g.setColor(color);
   g.fillRect(-1, -1, 2, 2);
}

function panel(g, control, color, label, ink = '#10211e') {
   g.setColor(color);
   g.fillRect(control.x - control.w / 2, control.y - control.h / 2, control.w, control.h);
   if (label) {
      g.setColor(ink);
      g.textHeight(0.075);
      g.text(label, control.x, control.y, 'center');
   }
}

function chapterSpots(book) {
   if (!book) return [];
   const sections = bookView(book).sections;
   const h = Math.min(0.32, 1.35 / sections.length);
   const span = sections.length <= 1 ? 0 : (1.4 - sections.length * h) / (sections.length - 1);
   return sections.map((section, i) => ({
      id: 'ch' + i,
      line: section.line,
      title: section.title,
      x: 0,
      y: 0.62 - i * (h + span),
      w: 1.55,
      h: h * 0.78,
   }));
}

function slider(g, control, value, color) {
   const x = control.x - control.w / 2;
   const y = control.y - control.h / 2;
   g.setColor('#24312e');
   g.fillRect(x, y, control.w, control.h);
   g.setColor(color);
   g.fillRect(x, y, control.w * clamp(value, 0, 1), control.h);
}

function hide(node) {
   node._roomOn = false;
   node.identity().move(0, -12, 0).scale(0);
}

function placeSquare(node, x, y, z, yaw, pitch, sx, sy) {
   node._roomOn = true;
   node.identity().move(x, y, z).turnY(yaw || 0).turnX(pitch || 0).scale(sx, sy, 1);
}

function face(node, pos, eye, sx, sy) {
   node._roomOn = true;
   let z = cg.subtract(eye, pos);
   z = cg.norm(z) < 1e-4 ? [0, 0, 1] : cg.normalize(z);
   let x = cg.cross([0, 1, 0], z);
   x = cg.norm(x) < 1e-4 ? [1, 0, 0] : cg.normalize(x);
   const y = cg.normalize(cg.cross(z, x));
   node.setMatrix([
      x[0] * sx, x[1] * sx, x[2] * sx, 0,
      y[0] * sy, y[1] * sy, y[2] * sy, 0,
      z[0], z[1], z[2], 0,
      pos[0], pos[1], pos[2], 1,
   ]);
}

function clock(ms) {
   const s = Math.max(0, Math.ceil(ms / 1000));
   const m = Math.floor(s / 60);
   const r = s % 60;
   return m + ':' + (r < 10 ? '0' : '') + r;
}

export const init = async model => {
   const media = createMedia();
   const edge = makeEdges();
   const pageG = canvas(1024, 704);
   const chapterG = canvas(512, 960);
   const glassG = canvas(512, 680);
   const handG = canvas(512, 580);
   const buttonG = canvas(256, 256);
   const musicG = canvas(512, 580);
   const closetG = canvas(1024, 320);
   const beamL = new ControllerBeam(model, 'left');
   const beamR = new ControllerBeam(model, 'right');

   const pageNode = model.add('square').txtr(4);
   const chapterNode = model.add('square').txtr(5);
   const glassNode = model.add('square').txtr(6);
   const handNode = model.add('square').txtr(7);
   const buttonNode = model.add('square').txtr(8);
   const musicNode = model.add('square').txtr(9);
   const closetNode = model.add('square').txtr(10);
   const rainNode = model.add('square').txtr(11).color(1, 1, 1);
   model.txtrSrc(4, pageG.getCanvas());
   model.txtrSrc(5, chapterG.getCanvas());
   model.txtrSrc(6, glassG.getCanvas());
   model.txtrSrc(7, handG.getCanvas());
   model.txtrSrc(8, buttonG.getCanvas());
   model.txtrSrc(9, musicG.getCanvas());
   model.txtrSrc(10, closetG.getCanvas());
   model.txtrSrc(11, 'js/scenes/myRoom/rain.png');
   model.txtrSrc(2, 'js/scenes/myRoom/cover.jpg');

   if (window.__disposeMyRoom) window.__disposeMyRoom();
   const desk = createWorkspace(model, { left: beamL, right: beamR });
   window.__disposeMyRoom = () => desk.dispose();

   const lamp = model.add('square');
   lamp.identity().move(layout.lamp.x, layout.lamp.y, layout.lamp.z).turnX(Math.PI / 2).scale(0.16);

   const shelfBoard = model.add('cube');
   shelfBoard.identity().move(layout.shelf.x, layout.shelf.y, layout.shelf.z).scale(0.035, 0.004, 0.15);

   const rod = (x, y, z, sx, sy, sz) => model.add('cube').identity().move(x, y, z).scale(sx, sy, sz);
   const boxEdges = (box, t) => {
      const [x0, y0, z0] = box.min;
      const [x1, y1, z1] = box.max;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mz = (z0 + z1) / 2;
      const hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2;
      return [
         rod(mx, y0, z0, hx, t, t), rod(mx, y0, z1, hx, t, t),
         rod(mx, y1, z0, hx, t, t), rod(mx, y1, z1, hx, t, t),
         rod(x0, my, z0, t, hy, t), rod(x1, my, z0, t, hy, t),
         rod(x0, my, z1, t, hy, t), rod(x1, my, z1, t, hy, t),
         rod(x0, y0, mz, t, t, hz), rod(x1, y0, mz, t, t, hz),
         rod(x0, y1, mz, t, t, hz), rod(x1, y1, mz, t, t, hz),
      ];
   };
   const roomEdges = boxEdges({
      min: [-1.375, 0.03, -2.485],
      max: [3.025, 2.46, 1.215],
   }, 0.006);
   const floorOutline = (zone, color) => {
      const group = model.add();
      const [x0, , z0] = zone.min;
      const [x1, , z1] = zone.max;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      const hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
      const t = 0.008, y = 0.03;
      const edgeRod = (x, z, sx, sz) =>
         group.add('cube').identity().move(x, y, z).scale(sx, t, sz).color(...color);
      edgeRod(mx, z0, hx + t, t);
      edgeRod(mx, z1, hx + t, t);
      edgeRod(x0, mz, t, hz + t);
      edgeRod(x1, mz, t, hz + t);
      return group;
   };
   floorOutline(layout.lie, [1, 0.68, 0.32]);
   const closetOutline = floorOutline(layout.closetZone, [0.58, 0.9, 0.72]);
   const board = createBoard(model);

   const filterFace = (x, y, z, yaw, pitch, sx, sy) =>
      model.add('square').identity().move(x, y, z).turnY(yaw).turnX(pitch).scale(sx, sy, 1).color(0.03, 0.02, 0.015);
   roomEdges.forEach(edge => edge.color(0.72, 0.9, 1));
   const roomFilter = [
      filterFace(0.825, 0.008, -0.635, 0, -Math.PI / 2, 2.24, 1.89),
      filterFace(0.825, 2.492, -0.635, 0, Math.PI / 2, 2.24, 1.89),
      filterFace(-1.415, 1.25, -0.635, Math.PI / 2, 0, 1.89, 1.24),
      filterFace(3.065, 1.25, -0.635, -Math.PI / 2, 0, 1.89, 1.24),
      filterFace(0.825, 1.25, -2.525, 0, 0, 2.24, 1.24),
      filterFace(0.825, 1.25, 1.255, Math.PI, 0, 2.24, 1.24),
   ];

   const coverFace = (root, x, yaw, textured) => {
      const node = root.add('square');
      node.identity().move(x, 0, 0).turnY(yaw).scale(0.052, 0.074, 1);
      if (textured) node.txtr(2).color(1, 1, 1);
      return node;
   };
   const copies = books.map((data, i) => {
      const root = model.add();
      const front = coverFace(root, -0.003, -Math.PI / 2, data.cover);
      const back = coverFace(root, 0.003, Math.PI / 2, data.cover);
      const hinge = root.add('square');
      hinge.identity().move(-0.003, 0, -0.06).turnY(-Math.PI / 2).scale(0.008, 0.074, 1);
      let label = null;
      try {
         clay.defineTextMesh('myRoomBk' + i, data.title);
         const ink = data.cover ? [0.96, 0.93, 0.86] : [0.2, 0.2, 0.22];
         label = root.add('myRoomBk' + i)
            .identity().move(-0.006, -0.05, -0.06).turnY(-Math.PI / 2).turnZ(Math.PI / 2).scale(0.32)
            .color(ink[0], ink[1], ink[2]);
      } catch (error) {
         console.warn(error);
      }
      return {
         data, root, front, back, hinge, label,
         scroll: 0,
         state: 'shelf',
         pos: layout.bookHomes[i].slice(),
         home: layout.bookHomes[i].slice(),
         from: layout.bookHomes[i].slice(),
         vel: [0, 0, 0],
         aim: 'miss',
         hand: null,
         trail: [],
         t: 0,
      };
   });

   let mode = 'idle';
   let open = null;
   let focus = null;
   let finished = false;
   let minutes = 25;
   let light = 0.75;
   let volume = 0.55;
   let track = 0;
   let playing = false;
   let panelOpen = false;
   let buttonAt = [1.075, 1.15, -1.035];
   let capture = null;
   let closetNear = false;
   let closetNums = [0, 0, 0];
   let last = performance.now();
   let toggleAt = 0;

   const pointers = () => {
      const list = [];
      for (const hand of ['left', 'right']) {
         const beam = hand === 'left' ? beamL : beamR;
         const live = controllerLive(hand);
         beam.isEnabled = live;
         beam.update();
         if (!live) continue;
         list.push({ id: hand, beam, ...edge(hand, triggerDown(hand)) });
      }
      if (window.interactMode == 1)
         list.push({ id: 'mouse', mouse: true, ...edge('mouse', !!window.mouseZ) });
      return list;
   };

   const uvOf = (pointer, node) => {
      if (!node || !node._roomOn) return null;
      if (pointer.mouse) {
         const uv = mouseHit(node);
         return uv ? [uv[0], uv[1]] : null;
      }
      if (!pointer.beam) return null;
      const uv = pointer.beam.hitRect(node.getGlobalMatrix());
      return uv ? [uv[0], uv[1]] : null;
   };

   const lookingAtPage = pose => {
      if (!pose || pose.forward[1] < 0.42) return false;
      const t = (layout.page.y - pose.eye[1]) / pose.forward[1];
      if (t < 0.05 || t > 2.4) return false;
      const x = pose.eye[0] + pose.forward[0] * t;
      const z = pose.eye[2] + pose.forward[2] * t;
      return Math.abs(x - layout.page.x) < layout.page.sx && Math.abs(z - layout.page.z) < layout.page.sy;
   };

   const inReader = p => layout.inside(p, layout.reader);

   const reaches = (pos, vel) => {
      let p = pos.slice();
      let v = vel.slice();
      for (let i = 0; i < 90; i++) {
         v = [v[0], v[1] - 3.2 * 0.02, v[2]];
         p = cg.add(p, cg.scale(v, 0.02));
         if (inReader(p)) return true;
         if (p[1] < 0.25) return false;
      }
      return false;
   };

   const startReturn = copy => {
      copy.state = 'return';
      copy.from = copy.pos.slice();
      copy.t = 0;
      copy.hand = null;
      if (open === copy) open = null;
   };

   const openCopy = copy => {
      if (focus) {
         startReturn(copy);
         return;
      }
      if (open && open !== copy) startReturn(open);
      open = copy;
      copy.state = 'open';
      copy.scroll = 0;
      copy.hand = null;
      mode = 'relax';
   };

   const launch = (copy, vel) => {
      const speed = cg.norm(vel);
      const clipped = speed > 6 ? cg.scale(cg.normalize(vel), 6) : vel;
      if (inReader(copy.pos) || reaches(copy.pos, clipped)) {
         copy.state = 'flight';
         copy.vel = clipped;
         copy.aim = 'open';
         copy.t = 0;
         return;
      }
      if (speed > 0.45) {
         copy.state = 'flight';
         copy.vel = clipped;
         copy.aim = 'miss';
         copy.t = 0;
         return;
      }
      startReturn(copy);
   };

   const follow = (copy, pointer, pose) => {
      let pos = null;
      if (pointer.mouse) {
         const ray = mouseRay();
         if (ray) pos = cg.add(ray.o, cg.scale(ray.d, 0.7));
      } else if (pointer.beam) {
         const ray = beamRayLocal(pointer.beam);
         if (ray) pos = cg.add(ray.o, cg.scale(ray.d, 0.5));
      }
      if (!pos) return;
      copy.trail.push({ t: performance.now(), p: pos.slice() });
      copy.trail = copy.trail.filter(sample => performance.now() - sample.t < 160);
      copy.pos = pos;
   };

   const releaseBook = copy => {
      const now = performance.now();
      const recent = copy.trail.filter(sample => now - sample.t > 40);
      const from = recent.length ? recent[0] : copy.trail[0];
      let vel = [0, 0, 0];
      if (from) {
         const dt = Math.max(40, now - from.t) / 1000;
         vel = cg.scale(cg.subtract(copy.pos, from.p), 1 / dt);
      }
      launch(copy, vel);
   };

   const ui = (pointer, node, controls, depth, onSlider, onButton, used) => {
      if (!node._roomOn || used.has(pointer.id)) return;
      if (desk.holding(pointer.id)) return;
      const uv = uvOf(pointer, node, depth);
      if (pointer.press && uv) {
         const control = findControl(controls, uv);
         if (!control) return;
         capture = { pointer: pointer.id, id: control.id, node, depth, slider: !!control.slider };
         if (control.slider) onSlider(control, uv);
         used.add(pointer.id);
      } else if (capture && capture.pointer === pointer.id && capture.node === node) {
         if (pointer.down && capture.slider && uv) {
            const control = controls.find(item => item.id === capture.id);
            if (control) onSlider(control, uv);
         }
         if (pointer.release) {
            if (!capture.slider && uv) {
               const control = findControl(controls, uv);
               if (control && control.id === capture.id) onButton(control);
            }
            capture = null;
         }
         used.add(pointer.id);
      }
   };

   const scrollLimit = copy => {
      const lines = bookView(copy.data).lines.length;
      return Math.max(0, lines - 16);
   };

   const tryRelax = () => {
      if (focus) return false;
      mode = 'relax';
      return true;
   };

   model.animate(() => {
      const now = performance.now();
      const dt = clamp((now - last) / 1000, 0, 0.05);
      last = now;
      const pose = headPose();
      const hands = pointers();
      const used = new Set();
      const seated = !!(pose && layout.inside(pose.eye, layout.sit));
      const lying = !!(pose && layout.inside(pose.eye, layout.lie));
      let relaxBlocked = false;

      if (seated) mode = 'work';
      else if (lying) {
         if (focus) relaxBlocked = true;
         else mode = 'relax';
      }
      if (focus && Date.now() >= focus.end) {
         focus = null;
         finished = true;
         media.chime();
      }

      const leftPose = controllerPose('left');
      let panelAt = cg.add(buttonAt, [0, 0.24, 0]);
      if (leftPose) {
         const at = cg.mMultiply(leftPose, cg.mTranslate(0, 0.065, 0.03));
         buttonAt = [at[12], at[13], at[14]];
         const panelM = cg.mMultiply(leftPose, cg.mTranslate(0.02, 0.26, 0.08));
         panelAt = [panelM[12], panelM[13], panelM[14]];
      } else if (pose) {
         buttonAt = cg.add(pose.eye, cg.add(
            cg.scale(pose.right, 0.24),
            cg.add(cg.scale(pose.up, -0.18), cg.scale(pose.forward, 0.42)),
         ));
         panelAt = cg.add(buttonAt, cg.add(cg.scale(pose.up, 0.24), cg.scale(pose.forward, 0.05)));
      }

      const work = mode === 'work';
      const relax = mode === 'relax';
      const showReading = !work && !focus;

      if (work) board.frame.identity().move(layout.board.x, layout.board.y, layout.board.z).turnY(layout.board.yaw);
      else hide(board.frame);
      desk.frame({ work, used });
      if (relax && showReading) placeSquare(pageNode, layout.page.x, layout.page.y, layout.page.z, 0, Math.PI / 2, layout.page.sx, layout.page.sy);
      else hide(pageNode);
      if (relax && showReading && open) placeSquare(chapterNode, layout.chapter.x, layout.chapter.y, layout.chapter.z, 0, Math.PI / 2, layout.chapter.sx, layout.chapter.sy);
      else hide(chapterNode);
      const glassPos = [layout.glassPanel.x, layout.glassPanel.y, layout.glassPanel.z];
      if (!relax) {
         if (pose) face(glassNode, glassPos, pose.eye, layout.glassPanel.sx, layout.glassPanel.sy);
         else placeSquare(glassNode, layout.glassPanel.x, layout.glassPanel.y, layout.glassPanel.z, 0, 0, layout.glassPanel.sx, layout.glassPanel.sy);
      } else hide(glassNode);
      if (relax) placeSquare(musicNode, layout.music.x, layout.music.y, layout.music.z, layout.music.yaw, 0, layout.music.sx, layout.music.sy);
      else hide(musicNode);
      const showCloset = !work && !focus;
      if (showCloset) closetOutline.identity();
      else hide(closetOutline);
      if (showCloset && closetNear) placeSquare(closetNode, layout.closetPanel.x, layout.closetPanel.y, layout.closetPanel.z, layout.closetPanel.yaw, 0, layout.closetPanel.sx, layout.closetPanel.sy);
      else hide(closetNode);
      if (seated || work) placeSquare(rainNode, layout.rain.x, layout.rain.y, layout.rain.z, layout.rain.yaw, 0, layout.rain.sx, layout.rain.sy);
      else hide(rainNode);
      if (pose) face(buttonNode, buttonAt, pose.eye, 0.026, 0.026);
      else hide(buttonNode);
      if (panelOpen && pose) face(handNode, panelAt, pose.eye, 0.15, 0.17);
      else hide(handNode);
      if (capture && !capture.node._roomOn) capture = null;

      const wasNear = closetNear;
      closetNear = !!(showCloset && pose && layout.inside(pose.eye, layout.closetZone));
      if (closetNear && !wasNear)
         closetNums = [0, 0, 0].map(() => Math.floor(Math.random() * 90) + 10);

      const menu = edge('faceL', faceDown('left'));
      if (menu.press && now - toggleAt > 350) {
         panelOpen = !panelOpen;
         toggleAt = now;
         media.ensure();
      }
      for (const pointer of hands) {
         if (pointer.id === 'left' || !pointer.press || now - toggleAt <= 350) continue;
         if (!uvOf(pointer, buttonNode)) continue;
         panelOpen = !panelOpen;
         toggleAt = now;
         used.add(pointer.id);
         media.ensure();
      }

      for (const pointer of hands) {
         ui(pointer, handNode, HAND_UI, 0.2, (control, uv) => {
            const value = sliderValue(uv, control);
            if (control.id === 'vol') volume = value;
            if (control.id === 'light') light = value;
         }, control => {
            if (control.id === 'prev') track = (track + media.tracks.length - 1) % media.tracks.length;
            if (control.id === 'next') track = (track + 1) % media.tracks.length;
            if (control.id === 'play') playing = !playing;
            if (control.id === 'work') mode = 'work';
            if (control.id === 'relax' && !seated) tryRelax();
            media.ensure();
         }, used);

         ui(pointer, glassNode, GLASS_UI, 0.2, (control, uv) => {
            if (control.id === 'mins' && !focus)
               minutes = clamp(Math.round(1 + 59 * sliderValue(uv, control)), 1, 60);
         }, control => {
            if (control.id !== 'start') return;
            if (focus) {
               focus = null;
               finished = false;
            } else {
               focus = { end: Date.now() + minutes * 60000, total: minutes * 60000 };
               finished = false;
               if (open) startReturn(open);
               if (mode === 'relax') mode = 'work';
            }
            media.ensure();
         }, used);

         ui(pointer, musicNode, BED_UI, 0.2, (control, uv) => {
            if (control.id === 'vol') volume = sliderValue(uv, control);
         }, control => {
            if (control.id === 'play') playing = !playing;
            if (control.id === 'next') track = (track + 1) % media.tracks.length;
            media.ensure();
         }, used);

         if (relax && open) {
            ui(pointer, chapterNode, chapterSpots(open.data), 0.25, () => {}, control => {
               open.scroll = control.line;
            }, used);
         }
      }

      if (showReading) {
         for (const pointer of hands) {
            if (used.has(pointer.id)) continue;
            if (pointer.press) {
               for (let i = copies.length - 1; i >= 0; i--) {
                  const copy = copies[i];
                  if (copy.state === 'open' || copy.state === 'flight' || copy.state === 'held') continue;
                  let near = false;
                  const faces = [copy.front, copy.back, copy.hinge];
                  if (pointer.mouse) near = faces.some(node => mouseHit(node));
                  else if (pointer.beam) near = faces.some(node => pointer.beam.hitRect(node.getGlobalMatrix()));
                  if (!near) continue;
                  copy.state = 'held';
                  copy.hand = pointer.id;
                  copy.trail = [];
                  follow(copy, pointer, pose);
                  used.add(pointer.id);
                  break;
               }
            }
         }
      }
      for (const copy of copies) {
         if (copy.state !== 'held') continue;
         const pointer = hands.find(item => item.id === copy.hand);
         if (!showReading || !pointer || pointer.release || !pointer.down) releaseBook(copy);
         else follow(copy, pointer, pose);
      }

      const aimed = lookingAtPage(pose) || hands.some(pointer => pointer.beam && uvOf(pointer, pageNode));
      const leftY = stick('left').y || 0;
      const rightY = stick('right').y || 0;
      const stickY = Math.abs(leftY) >= Math.abs(rightY) ? leftY : rightY;
      if (relax && open && aimed && Math.abs(stickY) > 0.18)
         open.scroll = clamp(open.scroll + (stickY < 0 ? 1 : -1) * Math.abs(stickY) * 9 * dt, 0, scrollLimit(open));

      for (const copy of copies) {
         if (copy.state === 'flight') {
            copy.t += dt;
            copy.vel = [copy.vel[0], copy.vel[1] - 3.2 * dt, copy.vel[2]];
            copy.pos = cg.add(copy.pos, cg.scale(copy.vel, dt));
            if (copy.aim === 'open' && inReader(copy.pos)) openCopy(copy);
            else if (copy.pos[1] < 0.4 || copy.t > 2.8) startReturn(copy);
         } else if (copy.state === 'return') {
            copy.t += dt;
            const u = clamp(copy.t / 0.7, 0, 1);
            const e = u * u * (3 - 2 * u);
            copy.pos = cg.mix(copy.from, copy.home, e);
            if (u >= 1) {
               copy.state = 'shelf';
               copy.pos = copy.home.slice();
            }
         } else if (copy.state === 'shelf') {
            copy.pos = copy.home.slice();
         }
         if (!showReading || copy.state === 'open') hide(copy.root);
         else {
            copy.root._roomOn = true;
            const spin = copy.state === 'flight' ? now * 0.002 : 0;
            copy.root.identity().move(copy.pos[0], copy.pos[1], copy.pos[2]).turnY(spin);
            if (!copy.data.cover) {
               const gray = copy.data.color;
               copy.front.color(gray);
               copy.back.color(gray[0] * 0.9, gray[1] * 0.9, gray[2] * 0.9);
            }
            copy.hinge.color(copy.data.cover ? [0.32, 0.14, 0.12] : [0.45, 0.45, 0.47]);
         }
      }

      if (showReading) {
         shelfBoard.identity().move(layout.shelf.x, layout.shelf.y, layout.shelf.z).scale(0.035, 0.004, 0.15).color(0.28, 0.24, 0.2);
      } else hide(shelfBoard);
      lamp.color(0.85, 0.8, 0.68);
      const shade = clamp(1 - light, 0, 1);
      roomFilter.forEach(panel => panel.opacity(shade * 0.82));

      drawPage(pageG, relax, open, relaxBlocked, focus);
      drawChapters(chapterG, open);
      drawGlass(glassG, minutes, focus, finished);
      drawHand(handG, media, { track, playing, volume, light, mode, focus, seated });
      drawButton(buttonG, mode, panelOpen);
      drawMusic(musicG, media, track, playing, volume);
      drawCloset(closetG, closetNums);

      media.setMusic({ track, playing, volume });
      media.setRain(seated || work);
   });
};

export const deinit = () => {
   if (!window.__disposeMyRoom) return;
   const dispose = window.__disposeMyRoom;
   delete window.__disposeMyRoom;
   dispose();
};

function drawPage(g, relax, open, blocked, focus) {
   g.clear();
   const ctx = g.getContext();
   ctx.shadowColor = 'rgba(0,0,0,0.8)';
   ctx.shadowBlur = 10;
   g.setColor(blocked ? '#f4ecff' : '#f7f1e6');
   if (blocked && focus) {
      g.textHeight(0.07);
      g.text('Relax is locked', 0, 0.2, 'center');
      g.textHeight(0.055);
      g.text(clock(focus.end - Date.now()) + ' left', 0, -0.05, 'center');
      ctx.shadowBlur = 0;
      return;
   }
   if (!open) {
      g.textHeight(0.06);
      g.text('Throw a book onto the ceiling', 0, 0.05, 'center');
      ctx.shadowBlur = 0;
      return;
   }
   const lines = bookView(open.data).lines;
   const step = 0.105;
   const start = Math.floor(open.scroll);
   const shift = (open.scroll - start) * step;
   g.textHeight(0.05);
   for (let i = 0; i < 18; i++) {
      const line = lines[start + i];
      if (line == null) break;
      const y = 0.9 - shift - i * step;
      if (y < -0.98 || y > 1) continue;
      const title = line === open.data.title || bookView(open.data).sections.some(section => section.title === line && section.line === start + i);
      g.textHeight(title ? 0.058 : 0.05);
      g.text(line, -0.9, y, 'left');
   }
   ctx.shadowBlur = 0;
}

function drawChapters(g, open) {
   g.clear();
   const ctx = g.getContext();
   ctx.shadowColor = 'rgba(0,0,0,0.85)';
   ctx.shadowBlur = 10;
   g.setColor('#f0e8ff');
   g.textHeight(0.07);
   g.text('Chapters', 0, 0.84, 'center');
   if (!open) {
      ctx.shadowBlur = 0;
      return;
   }
   const view = bookView(open.data);
   let current = 0;
   view.sections.forEach((section, i) => {
      if (open.scroll + 1 >= section.line) current = i;
   });
   for (const spot of chapterSpots(open.data)) {
      const on = spot.line === view.sections[current].line;
      g.setColor(on ? '#efd48a' : '#f0e8ff');
      g.textHeight(on ? 0.068 : 0.055);
      g.text(on ? '> ' + spot.title : spot.title, spot.x, spot.y, 'center');
   }
   ctx.shadowBlur = 0;
}

function drawGlass(g, minutes, focus, finished) {
   g.clear();
   fill(g, '#14221f');
   g.setColor('#d8fff4');
   g.textHeight(0.08);
   g.text('FOCUS', 0, 0.72, 'center');
   g.textHeight(0.12);
   g.text(focus ? clock(focus.end - Date.now()) : minutes + ' min', 0, 0.38, 'center');
   const mins = GLASS_UI[0];
   slider(g, mins, focus ? clamp((focus.end - Date.now()) / focus.total, 0, 1) : (minutes - 1) / 59, '#e0b15a');
   g.setColor('#9fb8b0');
   g.textHeight(0.05);
   g.text(focus ? 'Relax locked' : (finished ? 'Session ended' : 'Set minutes, then start'), 0, -0.28, 'center');
   panel(g, GLASS_UI[1], focus ? '#8a4b4b' : '#8fd0c4', focus ? 'Stop' : 'Start');
}

function drawHand(g, media, state) {
   g.clear();
   fill(g, '#12211e');
   g.setColor('#e7fff8');
   g.textHeight(0.07);
   g.text(media.tracks[state.track].name, 0, 0.72, 'center');
   panel(g, HAND_UI[0], '#8fd0c4', '<');
   panel(g, HAND_UI[1], state.playing ? '#efd48a' : '#8fd0c4', state.playing ? 'Pause' : 'Play');
   panel(g, HAND_UI[2], '#8fd0c4', '>');
   g.setColor('#9fb8b0');
   g.textHeight(0.045);
   g.text('Music', 0, 0.2, 'center');
   slider(g, HAND_UI[3], state.volume, '#8fd0c4');
   g.setColor('#9fb8b0');
   g.text('Light', 0, -0.16, 'center');
   slider(g, HAND_UI[4], state.light, '#efd48a');
   const workOn = state.mode === 'work';
   const relaxOn = state.mode === 'relax';
   panel(g, HAND_UI[5], workOn ? '#7ddec4' : '#355850', 'Work', workOn ? '#10211e' : '#e7fff8');
   panel(g, HAND_UI[6], state.focus ? '#5c4a62' : (relaxOn ? '#c3b0f2' : '#355850'), state.focus ? 'Locked' : 'Relax', relaxOn && !state.focus ? '#241c38' : '#f4ecff');
}

function drawButton(g, mode, openPanel) {
   g.clear();
   fill(g, mode === 'work' ? '#1d6d62' : mode === 'relax' ? '#5d4d86' : '#3d4a46');
   g.setColor('#f4fffc');
   g.textHeight(0.16);
   g.text(openPanel ? 'Close' : 'X', 0, 0.08, 'center');
   g.textHeight(0.09);
   g.text(mode === 'work' ? 'WORK' : mode === 'relax' ? 'RELAX' : 'IDLE', 0, -0.28, 'center');
}

function drawMusic(g, media, track, playing, volume) {
   g.clear();
   const ctx = g.getContext();
   ctx.shadowColor = 'rgba(0,0,0,0.85)';
   ctx.shadowBlur = 10;
   g.setColor('#f0e8ff');
   g.textHeight(0.08);
   g.text('Music', 0, 0.62, 'center');
   g.textHeight(0.06);
   g.text(media.tracks[track].name, 0, 0.36, 'center');
   g.textHeight(0.045);
   g.text(media.tracks[track].credit || '', 0, 0.2, 'center');
   ctx.shadowBlur = 0;
   panel(g, BED_UI[0], playing ? '#efd48a' : '#d9c7ff', playing ? 'Pause' : 'Play');
   panel(g, BED_UI[1], '#d9c7ff', 'Next');
   slider(g, BED_UI[2], volume, '#d9c7ff');
}

function drawCloset(g, nums) {
   g.clear();
   const ctx = g.getContext();
   ctx.shadowColor = 'rgba(0,0,0,0.85)';
   ctx.shadowBlur = 12;
   g.setColor('#f3e2bc');
   g.textHeight(0.42);
   g.text(nums.join('    '), 0, 0.02, 'center');
   ctx.shadowBlur = 0;
}

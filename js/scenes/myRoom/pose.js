import * as cg from '../../render/core/cg.js';
import { buttonState, controllerMatrix, joyStickState } from '../../render/core/controllerInput.js';

export function headPose() {
   const clay = window.clay;
   const views = clay && clay.views;
   if (!views || !views[0] || !views[0].viewMatrix || !clay.inverseRootMatrix) return null;
   const m = cg.mMultiply(clay.inverseRootMatrix, cg.mInverse(views[0].viewMatrix));
   if (!Number.isFinite(m[12])) return null;
   const forward = [-m[8], -m[9], -m[10]];
   const right = [m[0], m[1], m[2]];
   const up = [m[4], m[5], m[6]];
   if (cg.norm(forward) < 1e-4 || cg.norm(right) < 1e-4) return null;
   return {
      eye: [m[12], m[13], m[14]],
      forward: cg.normalize(forward),
      right: cg.normalize(right),
      up: cg.normalize(up),
   };
}

function mouseBeam() {
   const views = (window.clay && window.clay.views) || window.views;
   if (!views || !views[0] || !views[0].viewMatrix || !window.screen) return null;
   const w = window.screen.width, h = window.screen.height;
   if (!w) return null;
   const aim = cg.mAimZ([
      .965 * (1 - window.mouseX / (w / 2)),
      .965 * (window.mouseY / (w / 2) - h / w),
      5,
   ]);
   return cg.mMultiply(cg.mInverse(views[0].viewMatrix), aim);
}

export function mouseHit(node) {
   const beam = mouseBeam();
   if (!beam || !node) return null;
   return cg.mHitRect(beam, node.getGlobalMatrix());
}

export function mouseRay() {
   const beam = mouseBeam();
   if (!beam) return null;
   const root = window.clay && window.clay.inverseRootMatrix;
   const m = root ? cg.mMultiply(root, beam) : beam;
   const d = [m[8], m[9], m[10]];
   if (cg.norm(d) < 1e-4) return null;
   return { o: [m[12], m[13], m[14]], d: cg.normalize(d) };
}

export function controllerLive(hand) {
   const m = controllerMatrix[hand];
   return !!(m && m.length === 16 && Math.hypot(m[0], m[1], m[2]) > 0.5);
}

export function controllerPose(hand) {
   const clay = window.clay;
   if (!controllerLive(hand) || !clay || !clay.inverseRootMatrix) return null;
   return cg.mMultiply(clay.inverseRootMatrix, controllerMatrix[hand]);
}

const buttonDown = (hand, index) =>
   !!(buttonState[hand] && buttonState[hand][index] && buttonState[hand][index].pressed);

export const triggerDown = hand => buttonDown(hand, 0);

export const faceDown = hand => buttonDown(hand, 4);

export function stick(hand) {
   return joyStickState[hand] || { x: 0, y: 0 };
}

export function beamRayLocal(beam) {
   if (!beam || !beam.beamMatrix) return null;
   const bm = beam.beamMatrix();
   if (!bm || bm.length < 16) return null;
   const z = [bm[8], bm[9], bm[10]];
   if (cg.norm(z) < 1e-4) return null;
   const inv = window.clay && window.clay.inverseRootMatrix;
   const origin = inv ? cg.mTransform(inv, [bm[12], bm[13], bm[14]]) : [bm[12], bm[13], bm[14]];
   let dir = [-z[0], -z[1], -z[2]];
   if (inv) {
      const q = cg.mTransform(inv, [dir[0], dir[1], dir[2], 0]);
      dir = [q[0], q[1], q[2]];
   }
   if (cg.norm(dir) < 1e-4) return null;
   return { o: origin, d: cg.normalize(dir) };
}

export function makeEdges() {
   const prev = {};
   return (id, down) => {
      const was = !!prev[id];
      prev[id] = !!down;
      return { down: !!down, press: !!down && !was, release: !down && was };
   };
}

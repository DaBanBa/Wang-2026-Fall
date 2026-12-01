import { G2 } from '../../../util/g2.js';
import * as cg from '../../../render/core/cg.js';
import { buttonState } from '../../../render/core/controllerInput.js';
import { allocChannel } from './stage.js';

export class Calibration {
   constructor(model) {
      const guideGraphics = new G2(true, 512, 512);
      guideGraphics.setColor('#42bfff').lineWidth(.02).drawRect(-1 / 3, -1 / 3, 2 / 3, 2 / 3);
      const guide = model.add('square').setTxtr(guideGraphics.getCanvas(), allocChannel());
      guide.identity().scale(0);
      this.alignmentView = null;
      this.ready = false;
      this.warm = 0;
      this.guide = guide;
   }

   reset() {
      this.alignmentView = null;
      this.ready = false;
      this.warm = 0;
      this.guide.identity().scale(0);
   }

   update({ inXR, screen }) {
      if (!inXR) {
         this.reset();
         return { aligned: false, pending: false };
      }
      const xrViews = clay.views;
      const headset = xrViews && xrViews.length > 0 && clay.inverseRootMatrix
         && xrViews[0].viewMatrix && xrViews[0].viewMatrix.length === 16;
      if (!headset) {
         this.guide.identity().scale(0);
         return { aligned: false, pending: false };
      }
      const view = cg.mMultiply(clay.inverseRootMatrix, cg.mInverse(xrViews[0].viewMatrix));
      if (xrViews.length > 1 && xrViews[1].viewMatrix && xrViews[1].viewMatrix.length === 16) {
         const otherEye = cg.mMultiply(clay.inverseRootMatrix, cg.mInverse(xrViews[1].viewMatrix));
         for (let i = 12; i < 15; i++) view[i] = (view[i] + otherEye[i]) / 2;
      }
      const poseOk = view.every(Number.isFinite);
      if (poseOk) this.warm = Math.min(this.warm + 1, 24);
      else if (this.warm < 24) this.warm = 0;
      const confirm = ['left', 'right'].some(hand =>
         buttonState[hand]?.[0]?.pressed ||
         (window.handtracking && clay.handsWidget?.pinch?.[hand] > 0));
      if (!this.alignmentView && poseOk) {
         if (this.warm < 24) this.ready = false;
         else if (!confirm) this.ready = true;
         else if (this.ready) this.alignmentView = view.slice();
      }
      const anchor = cg.mMultiply(this.alignmentView || view, cg.mTranslate(0, 0, -screen.distance));
      if (!this.alignmentView) {
         if (poseOk)
            this.guide.setMatrix(cg.mMultiply(anchor, cg.mScale(screen.width * 1.5, screen.height * 1.5, 1)));
         else
            this.guide.identity().scale(0);
         return { aligned: false, pending: true };
      }
      this.guide.identity().scale(0);
      return { aligned: true, pending: false, anchor, view };
   }
}

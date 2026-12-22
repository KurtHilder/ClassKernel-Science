// Safari before version 16, as on an iPad that stopped at iPadOS 15, can't draw a box with rounded corners, and a
// simulation that asks for one stops there, with its picture half drawn. This gives such a browser the command, with
// one radius for all four corners, as the tools use it.
//
// ClassKernel Science's own.

const pen = CanvasRenderingContext2D.prototype;

if (!pen.roundRect) {
  pen.roundRect = function (x, y, w, h, radius) {
    const r = Math.max(0, Math.min(Number(radius ?? 0), w / 2, h / 2));
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}

export {};

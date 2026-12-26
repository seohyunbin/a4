export async function decode(blob) {
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  try { await image.decode(); return image; }
  finally { URL.revokeObjectURL(image.src); }
}

export function png(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(blob =>
    blob ? resolve(blob) : reject(new Error('PNG')), 'image/png'));
}

// Only erase near-white pixels reachable from the border.
export async function cut(file) {
  const image = await decode(file);
  const factor = Math.min(1, 1800 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  const w = canvas.width = Math.max(1, Math.round(image.width * factor));
  const h = canvas.height = Math.max(1, Math.round(image.height * factor));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, w, h);
  const frame = ctx.getImageData(0, 0, w, h);
  const pixels = frame.data;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 128) return file;
  const queue = new Uint32Array(w*h);
  let end = 0;
  function visit(i) {
    const p = 4*i;
    if (!pixels[p+3] || Math.min(pixels[p],pixels[p+1],pixels[p+2]) < 239) return;
    pixels[p+3] = 0;
    queue[end++] = i;
  }
  for (let i=0; i<w; i++) { visit(i); visit(w*(h-1)+i); }
  for (let i=0; i<h; i++) { visit(i*w); visit(i*w+w-1); }
  for (let n=0; n<end; n++) {
    const i = queue[n];
    if (i%w) visit(i-1);
    if (i%w !== w-1) visit(i+1);
    if (i>=w) visit(i-w);
    if (i<w*(h-1)) visit(i+w);
  }
  if (!end || end === w*h) return file;
  let left=w, top=h, right=0, bottom=0;
  for (let i=0; i<w*h; i++) {
    if (!pixels[i*4+3]) continue;
    const x=i%w, y=Math.floor(i/w);
    left=Math.min(left,x); right=Math.max(right,x);
    top=Math.min(top,y); bottom=Math.max(bottom,y);
  }
  canvas.width = right-left+1;
  canvas.height = bottom-top+1;
  ctx.putImageData(frame,-left,-top);
  return png(canvas);
}

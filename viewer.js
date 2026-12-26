import { getOriginal } from './archive.js';

const viewer = document.querySelector('#viewer');
const image = viewer.querySelector('img');
const close = viewer.querySelector('button');
const main = document.querySelector('#app');
let sequence = 0, photos, position, gesture;
let zoom = 1, x = 0, y = 0;

function reset() {
  gesture = null;
  zoom = 1;
  x = y = 0;
  image.style.transform = '';
}

function clearPhoto() {
  ++sequence;
  reset();
  if (image.src) URL.revokeObjectURL(image.src);
  image.removeAttribute('src');
}

export async function showPhoto(list, index) {
  if (!list[index]) return;
  photos = list;
  position = index;
  clearPhoto();
  const token = sequence;
  viewer.hidden = false;
  main.inert = true;
  close.focus({ preventScroll: true });
  const blob = await getOriginal(list[index].id);
  if (token === sequence) image.src = URL.createObjectURL(blob);
}

close.onclick = () => {
  clearPhoto();
  viewer.hidden = true;
  main.inert = false;
  photos = null;
};

function point(touches) {
  const [a, b = a] = touches;
  return {
    x: (a.clientX + b.clientX - viewer.clientWidth) / 2,
    y: (a.clientY + b.clientY - viewer.clientHeight) / 2,
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1
  };
}

function begin(touches, pinch) {
  gesture = { start: point(touches), zoom, x, y, pinch };
}

function clamp(value, limit) {
  return Math.max(-limit, Math.min(limit, value));
}

viewer.addEventListener('touchstart', e => {
  if (!close.contains(e.target)) begin(e.touches, e.touches.length > 1);
}, { passive: true });

viewer.addEventListener('touchmove', e => {
  if (!gesture || !image.naturalWidth) return;
  const p = point(e.touches);
  const { start } = gesture;
  if (e.touches.length >= 2) {
    zoom = Math.max(1, Math.min(8, gesture.zoom * p.distance / start.distance));
  }
  const ratio = zoom / gesture.zoom;
  const w = viewer.clientWidth, h = viewer.clientHeight;
  const fit = Math.min(w / image.naturalWidth, h / image.naturalHeight);
  const maxX = Math.max(0, (image.naturalWidth * fit * zoom - w) / 2);
  const maxY = Math.max(0, (image.naturalHeight * fit * zoom - h) / 2);
  x = clamp(p.x + (gesture.x - start.x) * ratio, maxX);
  y = clamp(p.y + (gesture.y - start.y) * ratio, maxY);
  image.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')';
}, { passive: true });

viewer.addEventListener('touchend', e => {
  if (!gesture) return;
  if (e.touches.length) return begin(e.touches, true);
  const end = point(e.changedTouches);
  const dx = end.x - gesture.start.x, dy = end.y - gesture.start.y;
  if (!gesture.pinch && zoom === 1 && Math.abs(dx) > Math.max(40, Math.abs(dy))) {
    showPhoto(photos, position - Math.sign(dx));
  }
  gesture = null;
});
viewer.addEventListener('touchcancel', reset);
window.addEventListener('resize', reset);

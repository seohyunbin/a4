import { names, seasons, listCategories, listPhotos, dimensions, getOriginal,
  addPhotos, movePhoto, deletePhotos, getOrder, setOrder } from './archive.js';
import { showPhoto } from './viewer.js';
import { closet, addToCloset, action, openPanel, dismiss, refresh } from './closet.js';

const nav = document.querySelector('nav');
const seasonNav = document.querySelector('#seasons');
const grid = document.querySelector('#grid');
const home = document.querySelector('#home');
let selected = null;
let revision = 0;
const panel = document.querySelector('#panel');
const manage = document.createElement('div');
manage.className = 'tools manage';
manage.hidden = true;
document.querySelector('header').append(manage);
const menu = document.querySelector('#menu');
let mode = null;
menu.onclick = () => {
  if (mode) return select(selected);
  manage.hidden = !manage.hidden;
  menu.setAttribute('aria-expanded', String(!manage.hidden));
  manage.replaceChildren(
    action('사진 선택', () => select(selected, 'edit')),
    action('사진 삭제', () => select(selected, 'delete'))
  );
};

const visible = new IntersectionObserver(async entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) {
      if (target.src) URL.revokeObjectURL(target.src);
      target.removeAttribute('src');
      delete target.dataset.loading;
      continue;
    }
    if (target.src || target.dataset.loading) continue;
    target.dataset.loading = '1';
    const blob = await getOriginal(Number(target.dataset.id));
    if (target.isConnected && target.dataset.loading && !target.src) {
      target.src = URL.createObjectURL(blob);
    }
  }
}, { root: grid, rootMargin: '600px 0px' });

async function select(name, editing = null) {
  mode = editing;
  menu.hidden = name === 'Closet';
  menu.setAttribute('aria-expanded', 'false');
  manage.hidden = !editing;
  const token = ++revision;
  const marked = new Set();
  const remove = action('삭제', async () => {
    if (!marked.size || !confirm('선택한 사진 ' + marked.size + '장을 모든 카테고리에서 삭제할까요?')) return;
    remove.disabled = true;
    try {
      await deletePhotos([...marked]);
      if (token === revision) select(name);
    } catch {
      remove.disabled = false;
      alert('사진을 삭제할 수 없습니다.');
    }
  });
  remove.disabled = true;
  manage.replaceChildren(action('취소', () => select(name)));
  if (editing === 'delete') manage.append(remove);
  if (editing === 'edit') manage.prepend('사진 선택');
  selected = name;
  const outfit = name === 'Outfit' || seasons.includes(name);
  seasonNav.hidden = !outfit;
  document.querySelectorAll('header > nav:first-child button, #seasons button').forEach(button => {
    const label = button.textContent;
    button.setAttribute('aria-pressed', String(label === name || (outfit && label === 'Outfit')));
  });
  visible.disconnect();
  for (const image of grid.querySelectorAll('img[src]')) URL.revokeObjectURL(image.src);
  grid.replaceChildren();
  home.hidden = !!name || editing;
  grid.hidden = name === 'Closet' || !home.hidden;
  closet(name === 'Closet', () => select(null));
  if (grid.hidden) return;

  const categories = await listCategories();
  const matching = categories.filter(row => !name || row.name === name ||
    (name === 'Outfit' && seasons.includes(row.name)));
  const groups = await Promise.all(matching.map(row => listPhotos(row.id)));
  // A single outfit may belong to multiple seasons.
  const unique = new Map(groups.flat().map(photo => [photo.id, photo]));
  const photos = [...unique.values()].sort((a, b) => b.id - a.id);
  if (await getOrder()) photos.reverse();
  if (revision !== token) return;
  const columns = Array.from({ length: 2 }, () => document.createElement('div'));
  grid.append(...columns);
  grid.scrollTop = 0;
  const heights = columns.map(() => 0);
  const width = columns[0].clientWidth;
  for (const [position, photo] of photos.entries()) {
    if (!photo.width) Object.assign(photo, await dimensions(await getOriginal(photo.id)));
    if (revision !== token) return;
    const column = heights.indexOf(Math.min(...heights));
    const button = document.createElement('button');
    const img = new Image(photo.width, photo.height);
    img.dataset.id = photo.id;
    img.alt = (name || '사진') + ' ' + (position + 1);
    img.decoding = 'async';
    button.append(img);
    if (editing === 'delete') {
      button.setAttribute('aria-pressed', 'false');
      button.onclick = () => {
        if (!marked.delete(photo.id)) marked.add(photo.id);
        button.setAttribute('aria-pressed', String(marked.has(photo.id)));
        remove.disabled = !marked.size;
        remove.textContent = marked.size ? '삭제 (' + marked.size + ')' : '삭제';
      };
    } else {
      button.onclick = () => editing === 'edit' ? classify([], photo) : showPhoto(photos, position);
    }
    columns[column].append(button);
    heights[column] += width * photo.height / photo.width + 2;
    visible.observe(img);
  }
}

for (const name of [...names, 'Closet', ...seasons]) {
  const button = document.createElement('button');
  const label = document.createElement('span');
  label.textContent = name;
  button.append(label);
  button.setAttribute('aria-pressed', 'false');
  button.onclick = () => {
    if (name === 'Outfit' && seasons.includes(selected)) return select(null);
    if (selected === name) return select(seasons.includes(name) ? 'Outfit' : null);
    select(name);
  };
  (seasons.includes(name) ? seasonNav : nav).append(button);
}

const picker = document.querySelector('#photos');
const add = document.querySelector('#add');
let hold, held = false;
add.onpointerdown = e => {
  held = false;
  clearTimeout(hold);
  add.setPointerCapture(e.pointerId);
  hold = setTimeout(() => {
    held = true;
    showOptions();
  }, 600);
};
add.onpointerup = add.onpointercancel = add.onlostpointercapture = () => clearTimeout(hold);
add.oncontextmenu = e => e.preventDefault();
add.onclick = () => {
  if (held) { held = false; return; }
  if (selected === 'Closet') return addToCloset();
  choosePhotos(files => classify(files));
};

async function classify(files, photo) {
  const bar = openPanel();
  const categories = await listCategories();
  const sources = photo ? [await getOriginal(photo.id)] : files;
  if (!bar.isConnected) return;
  const preview = new Image();
  panel.append(preview);
  const choices = document.createElement('div');
  choices.className = 'choices';
  const initial = photo ? [].concat(photo.categoryId) :
    categories.filter(c => c.name === selected).map(c => c.id);
  const picks = sources.map(() => new Set(initial));
  let index = 0;
  const count = document.createElement('span');
  const back = action('이전', () => display(index - 1));
  const save = action('', async () => {
    if (index < sources.length - 1) return display(index + 1);
    for (const button of panel.querySelectorAll('button')) button.disabled = true;
    try {
      if (photo) await movePhoto(photo.id, [...picks[0]]);
      else await addPhotos(files.map((file,i) => ({ file, categories: [...picks[i]] })));
      if (!bar.isConnected) return;
      dismiss();
      const target = categories.find(c => picks[0].has(c.id));
      const keep = categories.some(c => c.name === selected && picks.some(ids => ids.has(c.id)));
      select(photo || keep ? selected : target.name);
    } catch {
      for (const button of panel.querySelectorAll('button')) button.disabled = false;
      update();
      alert('사진을 저장할 수 없습니다.');
    }
  });
  if (sources.length > 1) bar.append(back, count);
  bar.append(save);
  function display(i) {
    index = i;
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.src = URL.createObjectURL(sources[i]);
    count.textContent = (i + 1) + ' / ' + sources.length;
    save.textContent = i === sources.length - 1 ? '저장' : '다음';
    update();
  }
  function update() {
    const picked = picks[index];
    back.disabled = index === 0;
    save.disabled = !picked.size;
    categories.forEach((c,i) => choices.children[i].setAttribute('aria-pressed', String(picked.has(c.id))));
  }
  for (const c of categories) {
    choices.append(action(c.name, () => {
      const picked = picks[index];
      if (picked.has(c.id)) picked.delete(c.id);
      else picked.add(c.id);
      update();
    }));
  }
  panel.append(choices);
  display(0);
}

async function showOptions() {
  const oldest = !!await getOrder();
  openPanel().append('설정');
  const options = document.createElement('div');
  options.className = 'choices';
  for (const order of [false, true]) {
    const button = action(order ? '오래된순' : '최신순', async () => {
      await setOrder(order);
      dismiss();
      if (selected === 'Closet') refresh();
      else select(selected, mode);
    });
    button.setAttribute('aria-pressed', String(order === oldest));
    options.append(button);
  }
  panel.append(options);
};

// Call synchronously from a touch/click handler. Cancelling leaves no pending promise.
export function choosePhotos(onSelection) {
  picker.value = '';
  picker.onchange = () => {
    const files = Array.from(picker.files);
    picker.value = '';
    picker.onchange = null;
    if (files.length) onSelection(files);
  };
  picker.click();
}

for (const event of ['gesturestart', 'gesturechange', 'dblclick']) {
  document.addEventListener(event, e => e.preventDefault(), { passive: false });
}

let lastY;
document.addEventListener('touchstart', e => {
  lastY = e.touches[0].clientY;
}, { passive: true });

document.addEventListener('touchmove', e => {
  const area = e.target.closest('[data-scroll]');
  const y = e.touches[0].clientY;
  const dy = y - lastY;
  lastY = y;
  if (e.touches.length > 1 || !area ||
      (dy > 0 && area.scrollTop <= 0) ||
      (dy < 0 && area.scrollTop + area.clientHeight >= area.scrollHeight - 1)) {
    if (e.cancelable) e.preventDefault();
  }
}, { passive: false });

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(console.error);
}

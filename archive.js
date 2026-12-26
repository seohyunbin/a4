// GitHub Pages projects on the same origin share IndexedDB and Cache Storage.
const database = 'archive:' + new URL('./', import.meta.url).pathname;

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 4);
    request.onupgradeneeded = event => {
      const db = request.result;
      const options = { keyPath: 'id', autoIncrement: true };
      db.createObjectStore('preferences');
      if (event.oldVersion >= 3) return;
      db.createObjectStore('items', options);
      db.createObjectStore('fits', options);
      if (event.oldVersion === 0) {
        db.createObjectStore('categories', options);
        db.createObjectStore('photos', options);
        db.createObjectStore('originals');
      }
      const photos = request.transaction.objectStore('photos');
      if (photos.indexNames.contains('category')) photos.deleteIndex('category');
      // The multi-entry index accepts both legacy single IDs and arrays.
      photos.createIndex('category', 'categoryId', { multiEntry: true });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// Queue follow-up requests inside success handlers to keep Safari transactions active.
export async function run(names, mode, operation) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      const stores = Object.fromEntries(names.map(name => [name, tx.objectStore(name)]));
      let result, failure;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error);
      function guard(fn) {
        try { fn(); }
        catch (error) {
          failure = error;
          tx.abort();
        }
      }
      function next(request, callback = value => { result = value; }) {
        request.onsuccess = () => guard(() => callback(request.result));
      }
      guard(() => operation(stores, next, value => { result = value; }));
    });
  } finally {
    db.close();
  }
}

function required(record) {
  if (!record) throw new DOMException('Missing record', 'NotFoundError');
  return record;
}

export const names = ['Full', 'Half', 'Selfie', 'Outfit'];
export const getOrder = () => run(['preferences'], 'readonly',
  ({ preferences }, next) => next(preferences.get('oldest')));
export const setOrder = oldest => run(['preferences'], 'readwrite',
  ({ preferences }, next) => next(preferences.put(oldest, 'oldest')));
export const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'];

export const listCategories = () => run(['categories'], 'readwrite',
  ({ categories }, next, finish) => next(categories.getAll(), rows => {
    const result = [...names, ...seasons].map(name => rows.find(row => row.name === name) || { name });
    for (const row of result) {
      if (!row.id) next(categories.add(row), id => { row.id = id; });
    }
    finish(result);
  }));

export const listPhotos = categoryId => run(['photos'], 'readonly',
  ({ photos }, next, finish) => next(photos.index('category').getAll(IDBKeyRange.only(categoryId)),
    rows => finish(rows.reverse())));

export const getOriginal = id => run(['originals'], 'readonly',
  ({ originals }, next, finish) => next(originals.get(id), blob => finish(required(blob))));

const allStores = ['categories', 'photos', 'originals'];

function membership(value) {
  const ids = [...new Set([].concat(value))];
  if (!ids.length || !ids.every(Number.isInteger)) throw new TypeError('Invalid category');
  return ids;
}

export async function dimensions(file) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function addPhotos(entries) {
  const assignments = entries.map(entry => membership(entry.categories));
  const files = entries.map(entry => entry.file);
  if (!files.length) return [];
  if (files.some(file => !(file instanceof Blob) || !file.size || !file.type.startsWith('image/'))) {
    throw new TypeError('Invalid image');
  }
  navigator.storage?.persist?.().catch(() => {});
  const sizes = [];
  for (const file of files) sizes.push(await dimensions(file));
  return run(allStores, 'readwrite', ({ categories, photos, originals }, next, finish) => {
    for (const key of new Set(assignments.flat())) next(categories.get(key), required);
    const ids = [];
    finish(ids);
    files.forEach((file, i) => {
      next(photos.add({ categoryId: assignments[i], ...sizes[i] }), id => {
        originals.add(file, id);
        ids.push(id);
      });
    });
  });
}

export const movePhoto = (id, selectionIds) => run(['categories', 'photos'], 'readwrite',
  ({ categories, photos }, next) => {
    const categoryId = membership(selectionIds);
    for (const key of categoryId) next(categories.get(key), required);
    next(photos.get(id), photo => next(photos.put({ ...required(photo), categoryId })));
  });

function erase({ photos, originals }, id) {
  photos.delete(id);
  originals.delete(id);
}

export const deletePhotos = ids => run(['photos', 'originals'], 'readwrite',
  stores => { for (const id of ids) erase(stores, id); });

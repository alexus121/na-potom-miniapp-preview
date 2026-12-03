const STORAGE_KEY = 'napotom-library-v1';
const TYPES = new Set(['film', 'book', 'article', 'game', 'event', 'place', 'idea', 'joke', 'recipe', 'custom']);
const STATUSES = new Set(['planned', 'done']);
const FIELDS = ['id', 'type', 'title', 'year', 'genre', 'description', 'subtitle', 'mark', 'color', 'status', 'note', 'sourceUrl', 'createdAt', 'updatedAt'];
const REQUIRED_FIELDS = FIELDS.filter(field => field !== 'genre');
const SEED_DATE = '2026-11-03T00:00:00.000Z';

function sample(values) {
  return Object.freeze({
    year: '', description: '', subtitle: '', mark: '✦', color: '#626b58',
    status: 'planned', note: '', sourceUrl: '', plannedDate: '', plannedTime: '', createdAt: SEED_DATE,
    updatedAt: SEED_DATE, ...values,
  });
}

export const INITIAL_ITEMS = Object.freeze([
  sample({id: 'everything2022', type: 'film', title: 'Всё везде и сразу', year: '2022', genre: 'Фантастика, приключения', description: 'Абсурдная, трогательная история о семье и бесконечных вселенных.', subtitle: 'Фильм · 2022', mark: '∞', color: '#df533d'}),
  sample({id: 'tomorrow', type: 'book', title: 'Завтра, завтра и снова завтра', description: 'Дружба, творчество и видеоигры на протяжении тридцати лет.', subtitle: 'Книга · Габриэль Зевин', mark: 'З', color: '#14468b'}),
  sample({id: 'chefs', type: 'place', title: "Кофемания Chef's", description: 'Тихий завтрак в центре и тот самый сырник с солёной карамелью.', subtitle: 'Место · Москва', mark: '34', color: '#7e8c52'}),
  sample({id: 'past2023', type: 'film', title: 'Прошлые жизни', year: '2023', genre: 'Драма, мелодрама', description: 'Нежная история о выборе, близости и дорогах, которыми мы не пошли.', subtitle: 'Фильм · 2023', mark: '◐', color: '#76518c'}),
]);

export const DEMO_ITEMS = Object.freeze([
  sample({id: 'perfect2023', type: 'film', title: 'Идеальные дни', year: '2023', genre: 'Драма', description: 'История о красоте повседневной жизни.', subtitle: 'Фильм · 2023', mark: '01', color: '#b65f48'}),
  sample({id: 'holdovers2023', type: 'film', title: 'Оставленные', year: '2023', genre: 'Драма, комедия', description: 'Неожиданная дружба во время зимних каникул.', subtitle: 'Фильм · 2023', mark: '02', color: '#375d8d'}),
  sample({id: 'paterson2016', type: 'film', title: 'Патерсон', year: '2016', genre: 'Драма', description: 'Поэзия и маленькие открытия в обычных днях.', subtitle: 'Фильм · 2016', mark: '03', color: '#b58d28'}),
]);

function text(value, field, fallback = '', max = 10000) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || value.length > max) {
    throw new Error(`Некорректное поле карточки: ${field}.`);
  }
  return value.trim();
}

function textList(value, field, maxItems = 40, maxLength = 500) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maxItems || value.some(entry => typeof entry !== 'string' || entry.length > maxLength)) {
    throw new Error(`Некорректное поле карточки: ${field}.`);
  }
  return value.map(entry => entry.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

function copyItem(item) { return {...item, ingredients: [...(item.ingredients || [])], steps: [...(item.steps || [])]}; }

function normalize(record, strict = false) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('Некорректная карточка.');
  }
  if (strict && REQUIRED_FIELDS.some(field => typeof record[field] !== 'string')) {
    throw new Error('В сохранённой карточке отсутствуют обязательные поля.');
  }
  if (strict && !record.id.trim()) throw new Error('В сохранённой карточке отсутствует идентификатор.');
  const now = new Date().toISOString();
  const id = text(record.id, 'id', '', 200) || (globalThis.crypto?.randomUUID?.() ?? `item-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const type = text(record.type, 'type');
  const title = text(record.title, 'title', '', 300).normalize('NFKC').replace(/\s+/g, ' ');
  const year = text(record.year, 'year', '', 4);
  const status = text(record.status, 'status', 'planned');
  const color = text(record.color, 'color', '#626b58', 7);
  const plannedDate = text(record.plannedDate, 'plannedDate', '', 10);
  const plannedTime = text(record.plannedTime, 'plannedTime', '', 5);
  if (plannedDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(plannedDate);
    const date = match && new Date(0);
    if (date) date.setFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (!date || Number(match[1]) < 1 || date.getFullYear() !== Number(match[1]) || date.getMonth() + 1 !== Number(match[2]) || date.getDate() !== Number(match[3])) {
      throw new Error('Укажите корректную дату плана.');
    }
  }
  if (plannedTime && (!plannedDate || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(plannedTime))) {
    throw new Error('Укажите корректное время плана после выбора даты.');
  }
  if (!TYPES.has(type) || !title || (year && !/^\d{4}$/.test(year)) || !STATUSES.has(status) || !/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(color)) {
    throw new Error('Проверьте название, категорию и остальные поля карточки.');
  }
  const sourceUrl = text(record.sourceUrl, 'sourceUrl', '', 4096);
  if (sourceUrl) {
    let parsed;
    try { parsed = new URL(sourceUrl); } catch { throw new Error('Укажите корректную ссылку http или https.'); }
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error('Укажите корректную ссылку http или https.');
    }
  }
  const createdAt = text(record.createdAt, 'createdAt', now, 40);
  const updatedAt = text(record.updatedAt, 'updatedAt', now, 40);
  if (!createdAt || !updatedAt || !Number.isFinite(Date.parse(createdAt)) || !Number.isFinite(Date.parse(updatedAt))) {
    throw new Error('Некорректная дата карточки.');
  }
  return {
    id, type, title, year, genre: text(record.genre, 'genre', '', 200), description: text(record.description, 'description'),
    subtitle: text(record.subtitle, 'subtitle', '', 300), mark: text(record.mark, 'mark', '✦', 50),
    color, status, note: text(record.note, 'note'), sourceUrl, factSourceUrl: text(record.factSourceUrl, 'factSourceUrl', '', 4096),
    ingredients: textList(record.ingredients, 'ingredients'), steps: textList(record.steps, 'steps'),
    plannedDate, plannedTime, createdAt, updatedAt,
  };
}

function identity(item) {
  if (item.type === 'idea' && item.sourceUrl) {
    const source = new URL(item.sourceUrl);
    source.hash = '';
    return `idea|url|${source.href}`;
  }
  if (item.type === 'joke') {
    const body = (item.note || item.description || item.title).normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    return `joke|${body}`;
  }
  const title = item.title.normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return `${item.type}|${title}|${item.year}`;
}

function serialize(items) { return JSON.stringify({version: 1, items}); }

/** Local, single-browser library. A future shared API can replace this adapter. */
export function createLibrary(storage, {initialItems = INITIAL_ITEMS} = {}) {
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    throw new Error('Хранилище браузера недоступно.');
  }
  let raw;
  try { raw = storage.getItem(STORAGE_KEY); } catch {
    throw new Error('Не удалось прочитать медиатеку. Разрешите хранение данных в браузере.');
  }
  let items;
  function persist(next) {
    try { storage.setItem(STORAGE_KEY, serialize(next)); } catch {
      throw new Error('Не удалось сохранить изменения. Проверьте свободное место и доступ к хранилищу браузера.');
    }
    items = next;
  }
  if (raw === null) {
    persist(initialItems.map(item => ({...item})));
  } else {
    try {
      const payload = JSON.parse(raw);
      if (payload?.version !== 1 || !Array.isArray(payload.items)) throw new Error('Формат не поддерживается.');
      items = payload.items.map(item => normalize(item, true));
      const ids = new Set(items.map(item => item.id));
      const identities = new Set(items.map(identity));
      if (ids.size !== items.length || identities.size !== items.length) throw new Error('Повторяющиеся записи.');
    } catch {
      throw new Error('Сохранённая медиатека повреждена или имеет другой формат. Исходные данные не изменены.');
    }
  }
  return {
    list() { return items.map(copyItem); },
    get(id) { const item = items.find(entry => entry.id === id); return item ? copyItem(item) : undefined; },
    add(record) {
      const candidate = normalize(record);
      const found = items.find(item => identity(item) === identity(candidate));
      if (found) return {item: copyItem(found), created: false};
      if (items.some(item => item.id === candidate.id)) throw new Error('Карточка с таким идентификатором уже существует.');
      persist([candidate, ...items]);
      return {item: copyItem(candidate), created: true};
    },
    update(id, patch) {
      const current = items.find(item => item.id === id);
      if (!current) throw new Error('Карточка не найдена.');
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Некорректные изменения карточки.');
      if (Object.keys(patch).some(key => !['status', 'note', 'description', 'ingredients', 'steps', 'plannedDate', 'plannedTime'].includes(key)) ||
          (Object.hasOwn(patch, 'status') && !STATUSES.has(patch.status)) || (Object.hasOwn(patch, 'note') && typeof patch.note !== 'string')) {
        throw new Error('Проверьте статус и заметку карточки.');
      }
      const changed = normalize({...current,
        ...(Object.hasOwn(patch, 'status') ? {status: patch.status} : {}),
        ...(Object.hasOwn(patch, 'note') ? {note: patch.note} : {}),
        ...(Object.hasOwn(patch, 'description') ? {description: patch.description} : {}),
        ...(Object.hasOwn(patch, 'ingredients') ? {ingredients: patch.ingredients} : {}),
        ...(Object.hasOwn(patch, 'steps') ? {steps: patch.steps} : {}),
        ...(Object.hasOwn(patch, 'plannedDate') ? {plannedDate: patch.plannedDate} : {}),
        ...(Object.hasOwn(patch, 'plannedTime') ? {plannedTime: patch.plannedTime} : {}),
        updatedAt: new Date().toISOString(),
      });
      persist(items.map(item => item.id === id ? changed : item));
      return copyItem(changed);
    },
    remove(id) {
      if (!items.some(item => item.id === id)) return false;
      persist(items.filter(item => item.id !== id));
      return true;
    },
    exportJSON() { return serialize(items); },
  };
}

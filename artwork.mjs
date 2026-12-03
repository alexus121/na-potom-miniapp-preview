// Only show openly reusable images with verified license metadata.
const cache = new Map();
const pending = new Map();
const categoryCache = new Map();
const queue = [];
let active = 0;
let generation = 0;
let nextBookRequestAt = 0;

// Film images checked against the corresponding Commons file descriptions.
const filmImages = [
  ['2022', ['Всё везде и сразу', 'Everything Everywhere All at Once'], 'everything-everywhere', 'Everything everywhere all at once logo.jpg', '', 'Public domain'],
  ['2023', ['Прошлые жизни', 'Past Lives'], 'past-lives', 'MKr23368 Teo Yoo, Celine Song, Greta Lee and John Magaro (Past Lives, Berlinale 2023).jpg', 'Martin Kraft', 'CC BY-SA 4.0'],
  ['2023', ['Идеальные дни', 'Perfect Days'], 'perfect-days', 'Wim Wenders from "Perfect Days" at Red Carpet of the Tokyo International Film Festival 2023 (53348341858).jpg', 'Dick Thomas Johnson', 'CC BY 2.0'],
  ['2023', ['Оставленные', 'The Holdovers'], 'the-holdovers', "Da'Vine Joy Randolph The Holdovers Q&A BFI Southbank, January 2024.jpg", 'Raph_PH', 'CC BY 2.0'],
  ['2016', ['Патерсон', 'Paterson'], 'paterson', 'Cannes 2016 25.jpg', 'Georges Biard', 'CC BY-SA 3.0'],
];
const tomorrowTitles = ['Завтра, завтра и снова завтра', 'Tomorrow, and Tomorrow, and Tomorrow'];
const cover = id => ({url: `https://covers.openlibrary.org/b/id/${id}-M.jpg?default=false`});
const knownLicenseUrl = license => {
  const match = /^CC BY(-SA)? ([1-4]\.\d)(?: [A-Z]{2})?$/i.exec(license);
  if (match) return `https://creativecommons.org/licenses/${match[1] ? 'by-sa' : 'by'}/${match[2]}/`;
  if (/^(?:public domain|pd(?:[- ][a-z0-9-]+)?|gemeinfrei)$/i.test(license)) return 'https://commons.wikimedia.org/wiki/Commons:Public_domain';
  return '';
};

export function artworkKey(item) {
  return [item.type, item.title?.trim().toLocaleLowerCase('ru'), item.year || ''].join('|');
}

export function clearArtwork() {
  generation++;
  cache.clear();
  pending.clear();
  categoryCache.clear();
  queue.splice(0).forEach(task => task.resolve(''));
}

function normalizedTitle(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase('ru')
    .replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const sameTitle = (a, b) => normalizedTitle(a) === normalizedTitle(b);

function knownArtwork(item) {
  if (item.type === 'book' && tomorrowTitles.some(title => sameTitle(title, item.title))) return cover(12859975);
  if (item.type !== 'film') return null;
  const match = filmImages.find(([year, titles]) => (!item.year || String(item.year) === year) &&
    titles.some(title => sameTitle(title, item.title)));
  if (!match) return null;
  const [, , slug, file, author, license] = match;
  return {
    url: `/na-potom-miniapp-preview/artwork/${slug}.jpg`,
    source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_'))}`,
    credit: author,
    license,
    licenseUrl: knownLicenseUrl(license),
  };
}

async function json(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(url, {credentials: 'omit', signal: controller.signal});
    if (!response.ok) return null;
    return await response.json();
  } finally { clearTimeout(timeout); }
}

async function bookCover(item) {
  // Open Library asks anonymous clients to stay below one request per second.
  const wait = Math.max(0, nextBookRequestAt - Date.now());
  nextBookRequestAt = Date.now() + wait + 1100;
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  const url = new URL('https://openlibrary.org/search.json');
  url.searchParams.set('title', item.title);
  url.searchParams.set('fields', 'title,cover_i');
  url.searchParams.set('limit', '5');
  const result = await json(url);
  const match = result?.docs?.find(book => sameTitle(book.title, item.title) && Number.isSafeInteger(book.cover_i) && book.cover_i > 0);
  return match ? cover(match.cover_i) : null;
}

function licensedCommonsImage(info) {
  if (!info) return null;
  const metadata = info.extmetadata || {};
  const license = String(metadata.LicenseShortName?.value || '').trim();
  const ccMatch = /^CC BY(?:-SA)? [1-4]\.\d(?: [A-Z]{2})?$/i.test(license);
  const publicDomain = /^(?:CC0(?: 1\.0)?|Public domain(?: in [\w -]+)?|PD(?:[- ][a-z0-9-]+)?|Gemeinfrei)$/i.test(license);
  if (!ccMatch && !publicDomain) return null;

  const authorHTML = metadata.Attribution?.value || metadata.Artist?.value || '';
  const template = document.createElement('template');
  template.innerHTML = authorHTML;
  const credit = template.content.textContent.trim().replace(/\s+/g, ' ');
  if (ccMatch && !credit) return null;

  let image, source;
  try {
    image = new URL(info.thumburl || info.url);
    source = new URL(info.descriptionurl);
  } catch { return null; }
  const mime = String(info.thumbmime || info.mime || '');
  if (image.protocol !== 'https:' || !['upload.wikimedia.org', 'thumb.wikimedia.org'].includes(image.hostname) ||
      !image.pathname.startsWith('/wikipedia/commons/') || source.origin !== 'https://commons.wikimedia.org' ||
      !source.pathname.startsWith('/wiki/File:') ||
      (mime && !/^image\/(?:jpeg|png|webp|gif|svg\+xml)$/i.test(mime))) return null;
  image.search = '';

  let licenseHref = '';
  try {
    const advertised = new URL(String(metadata.LicenseUrl?.value || ''));
    if (advertised.protocol === 'https:' && advertised.hostname === 'creativecommons.org' &&
        (advertised.pathname.startsWith('/licenses/') || advertised.pathname.startsWith('/publicdomain/'))) {
      licenseHref = advertised.href;
    }
  } catch { /* Use the canonical URL for a recognized license below. */ }
  licenseHref ||= knownLicenseUrl(license);
  if (!licenseHref) return null;
  return {url: image.href, source: source.href, credit, license, licenseUrl: licenseHref,
    width: Number(info.thumbwidth || info.width || 0), height: Number(info.thumbheight || info.height || 0)};
}

function descriptionPageMatches(page, item, language) {
  const pageTitle = String(page.title || '').replace(/\s*\([^)]*\)\s*$/, '');
  const description = `${page.title || ''} ${page.description || ''}`.toLocaleLowerCase(language);
  const pageYear = description.match(/\b(?:19|20)\d{2}\b/)?.[0];
  const rightKind = item.type === 'film'
    ? /фильм|боевик|кинокомедия|кинодрама|кинолент|\bfilm\b|\bmovie\b|motion picture/.test(description) && !/телесериал|tv series|television series/.test(description)
    : /место|город|столиц|деревн|село|музей|кафе|ресторан|парк|площад|улиц|театр|отел|hotel|city|town|village|museum|cafe|restaurant|park|square|street|theatre|theater/.test(description);
  return sameTitle(pageTitle, item.title) && rightKind && (!item.year || !pageYear || pageYear === String(item.year));
}

async function wikipediaArtwork(item) {
  const language = /[а-яё]/i.test(item.title) ? 'ru' : 'en';
  const url = new URL(`https://${language}.wikipedia.org/w/api.php`);
  url.search = new URLSearchParams({
    action: 'query', generator: 'search', gsrsearch: `intitle:"${item.title.replace(/"/g, '')}"`,
    gsrlimit: '8', prop: 'pageimages|description|langlinks', pilicense: 'free', piprop: 'name', lllang: language === 'ru' ? 'en' : 'ru', format: 'json', origin: '*',
  });
  const result = await json(url);
  const pages = Object.values(result?.query?.pages || {});
  const match = pages.find(page => descriptionPageMatches(page, item, language));
  if (!match) return {image: null, titles: [item.title]};
  const image = match.pageimage ? licensedCommonsImage(await commonsFile(match.pageimage)) : null;
  const translatedTitle = match.langlinks?.[0]?.['*'];
  return {image, titles: [item.title, translatedTitle].filter(Boolean)};
}

async function commonsFile(fileTitle) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query', titles: `File:${String(fileTitle).replace(/^File:/i, '')}`,
    prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '420',
    iiextmetadatalanguage: 'en',
    iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Attribution', format: 'json', origin: '*',
  });
  const result = await json(url);
  const file = Object.values(result?.query?.pages || {})[0];
  return licensedCommonsImage(file?.imageinfo?.[0]);
}

const ignoredTitleWords = new Set(['a', 'an', 'and', 'of', 'the', 'to', 'in', 'на', 'из', 'и']);
function titleMatchesFile(fileTitle, targetTitle) {
  const file = normalizedTitle(String(fileTitle).replace(/^File:/i, '').replace(/\.[^.]+$/, ''));
  const target = normalizedTitle(targetTitle);
  if (!file || !target) return false;
  if (` ${file} `.includes(` ${target} `)) return true;
  const tokens = target.split(' ').filter(token => token.length > 1 && !ignoredTitleWords.has(token));
  return tokens.length > 0 && tokens.every(token => (` ${file} `).includes(` ${token} `));
}

async function commonsSearch(item, titles) {
  const searchTitles = [...new Set(titles)].sort((a, b) => Number(/[а-яё]/i.test(a)) - Number(/[а-яё]/i.test(b)));
  const allCandidates = [];
  for (const title of searchTitles) {
    const url = new URL('https://commons.wikimedia.org/w/api.php');
    url.search = new URLSearchParams({
      action: 'query', generator: 'search', gsrsearch: `filetype:bitmap "${title.replace(/"/g, '')}"`,
      gsrnamespace: '6', gsrlimit: '8', prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata',
      iiurlwidth: '420', iiextmetadatalanguage: 'en',
      iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Attribution', format: 'json', origin: '*',
    });
    const result = await json(url);
    const pages = Object.values(result?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    const candidates = pages.flatMap(page => {
      const file = page.imageinfo?.[0];
      if (!file || !titles.some(title => titleMatchesFile(page.title, title))) return [];
      const yearMatches = String(page.title).match(/\b(?:19|20)\d{2}\b/g) || [];
      if (item.year && yearMatches.length && !yearMatches.includes(String(item.year))) return [];
      const image = licensedCommonsImage(file);
      if (!image) return [];
      const posterNamed = /poster|affiche|plakat|постер/i.test(page.title);
      const portrait = image.width > 0 && image.height > 0 && image.height > image.width;
      return [{...image, poster: posterNamed, score: (posterNamed ? 4 : 0) + (portrait && item.type === 'film' ? 2 : 0) - (page.index || 0)}];
    });
    allCandidates.push(...candidates);
  }
  if (!allCandidates.length) return null;
  allCandidates.sort((a, b) => b.score - a.score);
  const {score, ...selected} = allCandidates[0];
  const selectedUrls = new Set([selected.url]);
  const alternates = allCandidates.slice(1).flatMap(candidate => [candidate.url])
    .filter(url => url && !selectedUrls.has(url)).slice(0, 6);
  return {...selected, alternates};
}

async function commonsArtwork(item) {
  const page = await wikipediaArtwork(item);
  const poster = item.type === 'film' ? await commonsSearch(item, page.titles) : null;
  if (poster) return poster;
  if (page.image) return page.image;
  if (item.type === 'film') return knownArtwork(item);
  return commonsSearch(item, page.titles);
}

const commonsCategoryQuery = {
  film: 'cinema film still movie', book: 'book reading literature library',
  article: 'newspaper magazine writing', game: 'video game gaming console',
  event: 'concert festival stage', place: 'city architecture landscape travel',
  idea: 'creative idea inspiration', joke: 'comedy humor cartoon',
  recipe: 'food cooking dish', custom: 'abstract art design',
};
function stableIndex(value, length) {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) % length;
}

async function commonsCategoryImages(type) {
  const query = commonsCategoryQuery[type] || commonsCategoryQuery.custom;
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query', generator: 'search', gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: '6', gsrlimit: '12', prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata',
    iiurlwidth: '420', iiextmetadatalanguage: 'en',
    iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Attribution', format: 'json', origin: '*',
  });
  const result = await json(url);
  const pages = Object.values(result?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  return pages.flatMap(page => {
    const image = licensedCommonsImage(page.imageinfo?.[0]);
    if (!image || image.width < 180 || image.height < 120) return [];
    return [image];
  });
}

async function commonsCategoryArtwork(item) {
  let images = categoryCache.get(item.type);
  if (!images) {
    images = commonsCategoryImages(item.type).catch(() => []);
    categoryCache.set(item.type, images);
  }
  const candidates = await images;
  if (!candidates.length) return null;
  const index = stableIndex(artworkKey(item), candidates.length);
  const selected = candidates[index];
  const alternates = candidates.slice(index + 1).concat(candidates.slice(0, index))
    .map(image => image.url).filter(url => url !== selected.url).slice(0, 6);
  return {...selected, alternates};
}

async function lookup(item) {
  try {
    const known = knownArtwork(item);
    if (known) return known;
    const titleArtwork = ['film', 'place'].includes(item.type)
      ? commonsArtwork(item)
      : commonsSearch(item, [item.title]);
    const [specificResult, categoryResult, bookResult] = await Promise.allSettled([
      titleArtwork, commonsCategoryArtwork(item), item.type === 'book' ? bookCover(item) : Promise.resolve(null),
    ]);
    const specific = specificResult.status === 'fulfilled' ? specificResult.value : null;
    const category = categoryResult.status === 'fulfilled' ? categoryResult.value : null;
    const book = bookResult.status === 'fulfilled' ? bookResult.value : null;
    const primary = book || specific || category;
    if (!primary) return null;
    const alternatives = [specific, book, category].filter(candidate => candidate && candidate !== primary)
      .flatMap(candidate => [candidate.url, ...(candidate.alternates || [])]);
    return {...primary, alternates: [...new Set([...(primary.alternates || []), ...alternatives])]
      .filter(url => url && url !== primary.url).slice(0, 12)};
  } catch { /* The illustrated card cover remains visible if a source is unavailable. */ }
  return null;
}

function pump() {
  while (active < 2 && queue.length) {
    const task = queue.shift();
    active++;
    lookup(task.item).then(value => {
      if (task.generation === generation) cache.set(task.key, value);
      task.resolve(task.generation === generation ? value : '');
    }).finally(() => { if (task.generation === generation) pending.delete(task.key); active--; pump(); });
  }
}

export function artworkFor(item) {
  const known = knownArtwork(item);
  if (known) return Promise.resolve(known);
  const key = artworkKey(item);
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (pending.has(key)) return pending.get(key);
  const promise = new Promise(resolve => { queue.push({key, item, resolve, generation}); pump(); });
  pending.set(key, promise);
  return promise;
}

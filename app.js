import { createLibrary, DEMO_ITEMS } from './library.mjs?v=20261203-miniapp-library-first-1';
import { locale, tr, setLocale, translatePage } from './i18n.mjs?v=20261203-miniapp-library-first-1';
import { artworkFor, artworkKey, clearArtwork } from './artwork.mjs?v=20261117-open-images-3';
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
function showSheet(dialog) {
  if (!dialog) return;
  dialog.setAttribute('tabindex', '-1');
  if (!dialog.open) dialog.showModal();
  dialog.focus({preventScroll: true});
}
const TYPES = { film: 'Фильм', book: 'Книга', article: 'Статья', game: 'Игра', event: 'Событие', place: 'Место', idea: 'Ссылка', joke: 'Шутка', recipe: 'Рецепт', custom: 'Своё' };
const COLORS = { film: '#c65b4a', book: '#14468b', article: '#586f80', game: '#58607c', event: '#a65d76', place: '#7e8c52', idea: '#76518c', joke: '#ae557e', recipe: '#b57535', custom: '#6e6b82' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const query = new URLSearchParams(location.search);
const isDemo = query.get('demo') === '1';
const miniAppMode = document.documentElement.classList.contains('telegram-mini-app') || query.get('miniapp') === '1' || !!window.Telegram?.WebApp;
if (miniAppMode) document.documentElement.classList.add('telegram-mini-app');
function createInMemoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}
const telegramWebAppPromise = miniAppMode && (!isDemo || query.get('miniapp') === '1') ? new Promise(resolve => {
  if (window.Telegram?.WebApp) return resolve(window.Telegram.WebApp);
  const script = document.createElement('script');
  const timeout = setTimeout(() => resolve(null), 3000);
  script.src = 'https://telegram.org/js/telegram-web-app.js?65';
  script.onload = () => { clearTimeout(timeout); resolve(window.Telegram?.WebApp || null); };
  script.onerror = () => { clearTimeout(timeout); resolve(null); };
  document.head.append(script);
}) : Promise.resolve(null);
const resetToken = new URLSearchParams(location.search).get('reset') || '';
const emailVerifiedResult = new URLSearchParams(location.search).get('email_verified') || '';
let returnedPayment = new URLSearchParams(location.search).get('payment') || '';
let paymentToCheck = '';
const safeTransport = location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
if (safeTransport && 'serviceWorker' in navigator && !isDemo) navigator.serviceWorker.register('/service-worker.js').catch(() => {});
let localLibrary = null, items = [], csrf = '', session = null, activeFilter = 'all', selectedId = null;
let resultCandidates = [], toastTimer, booting = false, authEpoch = 0, editingEmail = false;
let pendingVerificationEmail = '', pendingVerificationUsername = '';
let artworkObserver = null;

const glidePillGroups = [
  { selector: '.shell .desktop-nav', target: 'button' },
  { selector: '.shell .topbar .header-actions', target: '.language-control, .support-button' },
  { selector: '.public-home .landing-topbar .header-actions', target: '.language-control, .landing-login' },
  { selector: '.capture-actions', target: 'button' },
  { selector: '#filters', target: 'button[data-filter]' },
];
function placeGlidePill(group, indicator, target, animate = true) {
  if (!target || !target.offsetWidth || !indicator) return false;
  const groupRect = group.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  if (!targetRect.width || !groupRect.width) return false;
  const placeWithoutGlide = !animate || indicator.dataset.initialized !== 'true';
  if (placeWithoutGlide) indicator.style.transition = 'none';
  indicator.style.width = `${targetRect.width}px`;
  indicator.style.height = `${targetRect.height}px`;
  indicator.style.transform = `translate3d(${targetRect.left - groupRect.left + group.scrollLeft - group.clientLeft}px, ${targetRect.top - groupRect.top + group.scrollTop - group.clientTop}px, 0)`;
  indicator.dataset.visible = 'true';
  indicator.dataset.initialized = 'true';
  if (placeWithoutGlide) {
    void indicator.offsetWidth;
    indicator.style.removeProperty('transition');
  }
  return true;
}
function initGlidePills() {
  glidePillGroups.forEach(({ selector, target: targetSelector }) => {
    $$(selector).forEach(group => {
      if (group.dataset.glidePillReady === 'true') return;
      group.dataset.glidePillReady = 'true';
      group.classList.add('glide-pill-group');
      group.querySelectorAll(targetSelector).forEach(target => target.classList.add('glide-pill-target'));
      const indicator = document.createElement('span');
      indicator.className = 'glide-pill-hover-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      group.prepend(indicator);
      group.addEventListener('pointerover', event => {
        if (event.pointerType === 'touch' || !(event.target instanceof Element)) return;
        const target = event.target.closest(targetSelector);
        if (!target || !group.contains(target)) return;
        group.classList.add('is-glide-hovering');
        placeGlidePill(group, indicator, target);
      });
      group.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'touch' || !(event.target instanceof Element)) return;
        const target = event.target.closest(targetSelector);
        if (!target || !group.contains(target)) return;
        group.classList.add('is-glide-hovering', 'is-glide-touching');
        placeGlidePill(group, indicator, target);
      });
      const clearTouchGlide = event => {
        if (event.pointerType !== 'touch') return;
        group.classList.remove('is-glide-hovering', 'is-glide-touching');
      };
      group.addEventListener('pointerup', clearTouchGlide);
      group.addEventListener('pointercancel', clearTouchGlide);
      group.addEventListener('pointerleave', () => group.classList.remove('is-glide-hovering', 'is-glide-touching'));
    });
  });
}
initGlidePills();

class APIError extends Error {
  constructor(message, status = 0) { super(message); this.status = status; }
}
function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').classList.remove('hidden');
  toastTimer = setTimeout(() => $('#toast').classList.add('hidden'), 3600);
}
function notice(message = '') {
  $('#storageError').textContent = message;
  $('#storageError').classList.toggle('hidden', !message);
}
const passwordEye = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/></svg>'; 
const passwordEyeOff = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M10.6 6.2A10.7 10.7 0 0 1 12 6c6.1 0 9.5 6 9.5 6a17.4 17.4 0 0 1-2.6 3.2M6.2 6.7C3.8 8.3 2.5 12 2.5 12s3.4 6 9.5 6c1 0 1.9-.2 2.7-.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>'; 
function resetPasswordToggles() {
  $$('[data-password-toggle]').forEach(button => {
    const input = document.getElementById(button.dataset.passwordToggle);
    if (input) input.type = 'password';
    button.innerHTML = passwordEye;
    button.setAttribute('aria-label', tr('Показать пароль'));
    button.setAttribute('title', tr('Показать пароль'));
    button.setAttribute('aria-pressed', 'false');
  });
}
function togglePassword(button) {
  const input = document.getElementById(button.dataset.passwordToggle);
  if (!input) return;
  const visible = input.type === 'password';
  input.type = visible ? 'text' : 'password';
  button.innerHTML = visible ? passwordEyeOff : passwordEye;
  button.setAttribute('aria-label', tr(visible ? 'Скрыть пароль' : 'Показать пароль'));
  button.setAttribute('title', tr(visible ? 'Скрыть пароль' : 'Показать пароль'));
  button.setAttribute('aria-pressed', String(visible));
}
function showPendingVerification(email, {emailSent = false, emailDeliveryEnabled = true, username = ''} = {}) {
  authEpoch++;
  artworkObserver?.disconnect(); clearArtwork();
  session = null; csrf = ''; items = []; resultCandidates = []; selectedId = null; editingEmail = false;
  pendingVerificationEmail = String(email || '').trim();
  pendingVerificationUsername = String(username || '').trim();
  $('#appShell').classList.add('hidden'); $('#authView').classList.remove('hidden');
  $$('dialog[open]').forEach(dialog => dialog.close());
  $('#libraryList').replaceChildren(); $('#foundList').replaceChildren();
  $('#authView .auth-tabs').classList.add('hidden');
  $('#loginForm').classList.add('hidden'); $('#registerForm').classList.add('hidden');
  $('#verificationPending').classList.remove('hidden');
  $('#verificationPendingEmail').textContent = pendingVerificationEmail;
  $('#verificationPendingFeedback').textContent = '';
  $('#verificationPendingError').textContent = '';
  $('#verificationPendingMessage').textContent = tr(emailSent
    ? 'Ссылка отправлена на указанную почту. Проверь входящие и папку «Спам». После подтверждения войди в аккаунт.'
    : emailDeliveryEnabled
      ? 'Аккаунт создан, но письмо не отправилось. Нажми кнопку ниже, чтобы попробовать ещё раз.'
      : 'Аккаунт создан. Отправка писем сейчас недоступна. Попробуй запросить письмо позже.');
  $('#resendPendingVerification').classList.toggle('hidden', !emailDeliveryEnabled);
  $('#connectionStatus').classList.add('hidden'); $('#retryConnection').classList.add('hidden'); $('#staticDemoLink').classList.add('hidden');
  $('#loginError').textContent = ''; $('#registerError').textContent = '';
  $('#loginUsername').value = pendingVerificationUsername;
  resetPasswordToggles();
  $('#login').scrollIntoView({block: 'center'});
}
function showLogin(message = '') {
  authEpoch++;
  artworkObserver?.disconnect();
  clearArtwork();
  editingEmail = false;
  session = null; csrf = ''; items = []; resultCandidates = []; selectedId = null;
  paymentToCheck = '';
  $$('dialog[open]').forEach(dialog => dialog.close());
  $('#libraryList').replaceChildren(); $('#foundList').replaceChildren();
  $('#addForm').reset(); $('#detailForm').reset(); $('#analyzeForm').reset(); $('#registerForm').reset();
  $('#detailTitle').textContent = ''; $('#detailDescription').textContent = ''; $('#detailSource').href = '#';
  $('#appShell').classList.add('hidden');
  $('#authView').classList.remove('hidden');
  $('#authView .auth-tabs').classList.remove('hidden');
  $('#loginForm').classList.remove('hidden'); $('#registerForm').classList.add('hidden');
  $('#verificationPending').classList.add('hidden');
  $('#connectionStatus').classList.remove('hidden');
  pendingVerificationEmail = ''; pendingVerificationUsername = '';
  resetPasswordToggles();
  $('#loginError').textContent = message;
}
function showApp() {
  editingEmail = false;
  $('#authView').classList.add('hidden');
  $('#appShell').classList.remove('hidden');
  window.scrollTo({top: 0, behavior: 'instant'});
  $('#loginPassword').value = '';
  $('#registerPassword').value = '';
  const username = String(session?.username || 'demo');
  $('#profileUsername').textContent = session?.telegram_authenticated ? username : '@' + username;
  updateAIState(); updateProfile(); render();
  if (query.get('miniapp') === '1' || window.Telegram?.WebApp?.initData) setView('library', false);
  if (returnedPayment && !isDemo) {
    paymentToCheck = returnedPayment;
    returnedPayment = '';
    history.replaceState({}, '', location.pathname);
    openBilling();
    checkPayment();
  }
}
function updateProfile() {
  if (isDemo) return;
  const email = String(session?.email || '');
  $('#profileEmail').value = email;
  const verified = session?.email_verified === true;
  $('#profileEmailStatus').textContent = !email ? tr('Почта ещё не добавлена.') : verified ? email + tr(' · подтверждена ✓') : email + tr(' · ждёт подтверждения');
  $('#profileEmailStatus').className = verified ? 'email-verified' : email ? 'email-pending' : '';
  $('#emailForm').classList.toggle('hidden', verified && !editingEmail);
  $('#changeEmail').classList.toggle('hidden', !verified || editingEmail);
  $('#cancelEmailChange').classList.toggle('hidden', !verified || !editingEmail);
  const deliveryIssue = session?.email_delivery_enabled === false ? 'Письма сейчас не отправляются. Подключаем почтовый сервис.' :
    session?.email_sent === false ? 'Не удалось отправить письмо. Проверь адрес и попробуй отправить ещё раз.' : '';
  $('#mailDeliveryStatus').textContent = tr(deliveryIssue);
  $('#mailDeliveryStatus').classList.toggle('hidden', !deliveryIssue);
  $('#resendEmail').classList.toggle('hidden', !email || verified);
  $('#ownerStatsPanel').classList.toggle('hidden', isDemo || session?.is_owner !== true);
  $('#ownerResourcesPanel').classList.toggle('hidden', isDemo || session?.is_owner !== true);
}
async function refreshOwnerAccountCount() {
  if (isDemo || session?.is_owner !== true) return;
  const output = $('#ownerAccountCount');
  output.textContent = '…';
  try {
    const result = await request('/api/admin/account-count');
    output.textContent = Number.isSafeInteger(result.total) && result.total >= 0
      ? new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : locale === 'en' ? 'en-US' : 'ru-RU').format(result.total)
      : '—';
  } catch {
    output.textContent = '—';
  }
}
function formatStorage(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return '—';
  const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
  let amount = value, unit = 0;
  while (amount >= 1024 && unit < units.length - 1) { amount /= 1024; unit++; }
  return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : locale === 'en' ? 'en-US' : 'ru-RU', {
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(amount) + ' ' + tr(units[unit]);
}
function formatUSDAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0
    ? new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : locale === 'en' ? 'en-US' : 'ru-RU', {
      style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4,
    }).format(amount)
    : '—';
}
async function refreshOwnerResources() {
  if (isDemo || session?.is_owner !== true) return;
  const refresh = $('#ownerResourceRefresh');
  const status = $('#ownerResourcesStatus');
  refresh.disabled = true;
  status.textContent = tr('Обновляем сведения…');
  try {
    const result = await request('/api/admin/resources', {timeout: 15000});
    const disk = result.disk || {};
    $('#ownerDiskUsed').textContent = formatStorage(disk.used_bytes) + ' / ' + formatStorage(disk.total_bytes);
    $('#ownerDiskFree').textContent = tr('Свободно:') + ' ' + formatStorage(disk.free_bytes);
    $('#ownerDatabaseSize').textContent = formatStorage(disk.database_bytes);

    const openai = result.openai || {};
    const todayCost = $('#ownerOpenAIToday');
    const monthCost = $('#ownerOpenAIMonth');
    const note = $('#ownerOpenAINote');
    const adminKeyLink = $('#ownerAdminKeyLink');
    if (openai.status === 'available') {
      todayCost.textContent = formatUSDAmount(openai.today_usd);
      monthCost.textContent = formatUSDAmount(openai.month_to_date_usd);
      note.textContent = tr('Дневная сумма и месяц рассчитаны по UTC; данные OpenAI могут обновляться с задержкой.');
      adminKeyLink.classList.add('hidden');
    } else if (openai.status === 'not_configured') {
      todayCost.textContent = '—';
      monthCost.textContent = '—';
      note.textContent = tr('Нужен Admin API key организации на сервере.');
      adminKeyLink.classList.remove('hidden');
    } else if (openai.status === 'permission_error') {
      todayCost.textContent = '—';
      monthCost.textContent = '—';
      note.textContent = tr('Ключ не имеет доступа к расходам организации.');
      adminKeyLink.classList.remove('hidden');
    } else {
      todayCost.textContent = '—';
      monthCost.textContent = '—';
      note.textContent = tr('Не удалось получить расходы OpenAI. Попробуй обновить.');
      adminKeyLink.classList.add('hidden');
    }
    const refreshedAt = result.as_of ? new Intl.DateTimeFormat(
      locale === 'zh' ? 'zh-CN' : locale === 'en' ? 'en-US' : 'ru-RU',
      {hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow'},
    ).format(new Date(result.as_of)) : '';
    status.textContent = refreshedAt ? tr('Сведения обновлены в') + ' ' + refreshedAt : '';
  } catch {
    status.textContent = tr('Не удалось обновить сведения. Попробуй ещё раз.');
  } finally {
    refresh.disabled = false;
  }
}
function focusAuth(mode = 'login') {
  const register = mode === 'register';
  $('#verificationPending').classList.add('hidden');
  $('#authView .auth-tabs').classList.remove('hidden');
  $('#connectionStatus').classList.remove('hidden');
  $('#loginTab').classList.toggle('active', !register);
  $('#registerTab').classList.toggle('active', register);
  $('#loginTab').setAttribute('aria-selected', String(!register));
  $('#registerTab').setAttribute('aria-selected', String(register));
  $('#loginForm').classList.toggle('hidden', register);
  $('#registerForm').classList.toggle('hidden', !register);
  $('#loginError').textContent = ''; $('#registerError').textContent = '';
  $('#login').scrollIntoView({block: 'center'});
}
async function request(path, { method = 'GET', body, timeout = 20000 } = {}) {
  if (miniAppMode && !isDemo) return requestTelegramServerless(path, {method, body, timeout});
  const requestEpoch = authEpoch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const headers = { Accept: 'application/json' };
    const binary = body instanceof Blob;
    if (body !== undefined) headers['Content-Type'] = binary ? (body.type || 'application/octet-stream') : 'application/json';
    if (method !== 'GET' && csrf) headers['X-CSRF-Token'] = csrf;
    const response = await fetch(path, {
      method, headers, body: body === undefined ? undefined : binary ? body : JSON.stringify(body),
      credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
    });
    const json = (response.headers.get('content-type') || '').includes('application/json');
    let payload = null;
    if (json) { try { payload = await response.json(); } catch { /* fail closed */ } }
    if (!response.ok) {
      const detail = typeof payload?.detail === 'string' ? payload.detail : '';
      const message = detail ? (locale === 'ru' || tr(detail) !== detail ? detail :
        response.status === 401 && path === '/api/login' ? 'Неверный логин или пароль.' :
        response.status === 400 || response.status === 409 || response.status === 422 ? 'Не удалось обработать запрос. Проверь данные и попробуй снова.' :
        'Сервер сейчас недоступен. Попробуй ещё раз.') :
        response.status === 401 ? 'Войдите в коллекцию.' :
        response.status === 403 ? 'Не удалось подтвердить запрос. Обнови страницу и попробуй снова.' :
        response.status === 429 ? 'Слишком много запросов. Попробуй чуть позже.' :
        'Сервер сейчас недоступен. Попробуй ещё раз.';
      if (response.status === 401 && path !== '/api/login' && path !== '/api/session') showLogin(tr('Сеанс закончился. Войди снова.'));
      throw new APIError(tr(message), response.status);
    }
    if (!json || payload === null) throw new APIError(tr('Сервер вернул неожиданный ответ. Обнови страницу.'));
    if (requestEpoch !== authEpoch && path !== '/api/login' && path !== '/api/session') throw new APIError(tr('Сеанс изменился. Войди снова.'));
    return payload;
  } catch (error) {
    if (error instanceof APIError) throw error;
    throw new APIError(tr(error.name === 'AbortError' ? 'Сервер не ответил вовремя. Попробуй ещё раз.' : 'Не удалось связаться с сервером. Проверь подключение и попробуй снова.'));
  } finally { clearTimeout(timer); }
}
function itemPathId(path) {
  const match = /^\/api\/items\/([^/?]+)$/.exec(path);
  if (!match) return '';
  try { return decodeURIComponent(match[1]); } catch { return ''; }
}
function telegramEndpoint(path, method, body) {
  if (path === '/api/session' && method === 'GET') return ['getProfile', {}];
  if (path === '/api/items' && method === 'GET') return ['listItems', {}];
  if (path === '/api/items' && method === 'POST') return ['addItem', {item: body}];
  const id = itemPathId(path);
  if (id && method === 'PATCH') return ['updateItem', {id, patch: body}];
  if (id && method === 'DELETE') return ['deleteItem', {id}];
  return null;
}
async function requestTelegramServerless(path, {method = 'GET', body, timeout = 20000} = {}) {
  const endpoint = telegramEndpoint(path, method, body);
  if (!endpoint) throw new APIError(tr('Эта функция ещё переносится в Telegram Mini App.'));
  const telegram = await telegramWebAppPromise;
  if (!telegram?.Serverless?.call) throw new APIError(tr('Telegram Serverless пока не подключён к боту.'));
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      reject(new APIError(tr('Сервер Telegram не ответил вовремя. Попробуй ещё раз.')));
    }, timeout);
    const finish = (error, result) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (error) {
        const code = error.parameters?.code;
        const status = code === 'NOT_FOUND' ? 404 : code === 'ITEM_LIMIT' ? 409 :
          code === 'INVALID_ITEM' || code === 'INVALID_PATCH' ? 400 : 502;
        reject(new APIError(error.message || tr('Не удалось выполнить запрос.'), status));
      } else resolve(result);
    };
    try { telegram.Serverless.call(endpoint[0], endpoint[1], finish); }
    catch (error) { finish(error); }
  });
}
async function refreshItems() {
  if (isDemo) items = localLibrary.list();
  else {
    const payload = await request('/api/items');
    if (!Array.isArray(payload.items)) throw new APIError(tr('Не удалось прочитать коллекцию.'));
    items = payload.items;
  }
  notice(''); render();
}
async function addItem(item) {
  return isDemo ? localLibrary.add(item) : request('/api/items', { method: 'POST', body: item });
}
async function updateItem(id, patch) {
  return isDemo ? {item: localLibrary.update(id, patch)} : request('/api/items/' + encodeURIComponent(id), {method: 'PATCH', body: patch});
}
async function removeItem(id) {
  return isDemo ? localLibrary.remove(id) : request('/api/items/' + encodeURIComponent(id), {method: 'DELETE'});
}
function safeURL(value) {
  if (!value) return '';
  const url = new URL(String(value).trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error(tr('Используй ссылку http:// или https:// без логина и пароля.'));
  return url.href;
}
function doneLabel(item) {
  return tr(({film: 'Уже посмотрел', book: 'Уже прочитал', article: 'Уже прочитал', game: 'Уже поиграл', event: 'Уже посетил', place: 'Уже сходил', joke: 'Уже рассказал', recipe: 'Уже приготовил', custom: 'Уже сделал'})[item.type] || 'Готово');
}
function updateDoneAction(item) {
  const button = $('#detailDone');
  const completed = item.status === 'done';
  const label = doneLabel(item) + (completed ? tr(' · отменить') : '');
  button.setAttribute('aria-pressed', String(completed));
  button.setAttribute('aria-label', label);
  button.title = label;
  $('#detailDoneLabel').textContent = doneLabel(item);
  const undo = $('#detailDoneUndo');
  undo.textContent = tr(' · отменить').replace(/^\s*[·•-]\s*/, '').trim();
  undo.classList.toggle('hidden', !completed);
}
function fitDetailNote() {
  const field = $('#detailNote');
  field.style.height = 'auto';
  field.style.height = Math.max(field.scrollHeight, 112) + 'px';
}
function itemInfo(item) {
  const type = TYPES[item.type] || 'Ссылка';
  let extra = String(item.genre || item.subtitle || '').trim();
  const typePrefix = type + ' · ';
  if (extra.toLocaleLowerCase(locale).startsWith(typePrefix.toLocaleLowerCase(locale))) extra = extra.slice(typePrefix.length).trim();
  if (item.year && extra === String(item.year)) extra = '';
  return [tr(type), item.year, extra].filter(Boolean).join(' · ');
}
function miniCardTypeIcon(type) {
  const icons = {
    film: '<path d="M2.66536 1.33301H13.332C14.2209 1.33301 14.6654 1.77745 14.6654 2.66634V13.333C14.6654 14.2219 14.2209 14.6663 13.332 14.6663H2.66536C1.77648 14.6663 1.33203 14.2219 1.33203 13.333V2.66634C1.33203 1.77745 1.77648 1.33301 2.66536 1.33301ZM2.66536 2.66634V4.66634H4.66536V2.66634H2.66536ZM11.332 2.66634V4.66634H13.332V2.66634H11.332ZM2.66536 6.66634V9.33301H4.66536V6.66634H2.66536ZM11.332 6.66634V9.33301H13.332V6.66634H11.332ZM2.66536 11.333V13.333H4.66536V11.333H2.66536ZM11.332 11.333V13.333H13.332V11.333H11.332Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>',
    book: '<path d="M1.33203 1.99991C3.33203 1.33325 5.33203 1.33325 7.33203 2.66658V14.6666C5.33203 13.3332 3.33203 12.6666 1.33203 13.3332V1.99991ZM8.66536 2.66658C10.6654 1.33325 12.6654 1.33325 14.6654 1.99991V13.3332C12.6654 12.6666 10.6654 13.3332 8.66536 14.6666V2.66658Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>',
    place: '<path d="M8 0.666504C4.33333 0.666504 2 3.33317 2 6.6665C2 10.6665 8 15.3332 8 15.3332C8 15.3332 14 10.6665 14 6.6665C14 3.33317 11.6667 0.666504 8 0.666504ZM8 3.99984C7.29276 3.99984 6.61448 4.28079 6.11438 4.78089C5.61428 5.28098 5.33333 5.95926 5.33333 6.6665C5.33333 7.37375 5.61428 8.05203 6.11438 8.55212C6.61448 9.05222 7.29276 9.33317 8 9.33317C8.70724 9.33317 9.38552 9.05222 9.88562 8.55212C10.3857 8.05203 10.6667 7.37375 10.6667 6.6665C10.6667 5.95926 10.3857 5.28098 9.88562 4.78089C9.38552 4.28079 8.70724 3.99984 8 3.99984Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>',
    joke: '<path d="M8.0013 0.666992C6.05638 0.666992 4.19112 1.43961 2.81585 2.81488C1.44059 4.19014 0.667969 6.0554 0.667969 8.00033C0.667969 9.94525 1.44059 11.8105 2.81585 13.1858C4.19112 14.561 6.05638 15.3337 8.0013 15.3337C9.94622 15.3337 11.8115 14.561 13.1868 13.1858C14.562 11.8105 15.3346 9.94525 15.3346 8.00033C15.3346 6.0554 14.562 4.19014 13.1868 2.81488C11.8115 1.43961 9.94622 0.666992 8.0013 0.666992ZM5.33464 4.66699C5.06942 4.66699 4.81506 4.77235 4.62753 4.95989C4.43999 5.14742 4.33464 5.40178 4.33464 5.66699C4.33464 5.93221 4.43999 6.18656 4.62753 6.3741C4.81506 6.56164 5.06942 6.66699 5.33464 6.66699C5.59985 6.66699 5.85421 6.56164 6.04174 6.3741C6.22928 6.18656 6.33464 5.93221 6.33464 5.66699C6.33464 5.40178 6.22928 5.14742 6.04174 4.95989C5.85421 4.77235 5.59985 4.66699 5.33464 4.66699ZM10.668 4.66699C10.4028 4.66699 10.1484 4.77235 9.96086 4.95989C9.77333 5.14742 9.66797 5.40178 9.66797 5.66699C9.66797 5.93221 9.77333 6.18656 9.96086 6.3741C10.1484 6.56164 10.4028 6.66699 10.668 6.66699C10.9332 6.66699 11.1875 6.56164 11.3751 6.3741C11.5626 6.18656 11.668 5.93221 11.668 5.66699C11.668 5.40178 11.5626 5.14742 11.3751 4.95989C11.1875 4.77235 10.9332 4.66699 10.668 4.66699ZM4.0013 9.33366C4.66797 14.0003 11.3346 14.0003 12.0013 9.33366H4.0013Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>',
    idea: '<path d="M8.0013 0.666992C4.66797 0.666992 2.66797 3.00033 2.66797 6.00033C2.66797 8.66699 4.66797 10.0003 5.33464 11.3337H10.668C11.3346 10.0003 13.3346 8.66699 13.3346 6.00033C13.3346 3.00033 11.3346 0.666992 8.0013 0.666992ZM5.33464 12.667H10.668V14.0003H5.33464V12.667ZM6.66797 14.667H9.33464V16.0003H6.66797V14.667Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>',
    custom: '<path d="M8.0013 0.666992C4.66797 0.666992 2.66797 3.00033 2.66797 6.00033C2.66797 8.66699 4.66797 10.0003 5.33464 11.3337H10.668C11.3346 10.0003 13.3346 8.66699 13.3346 6.00033C13.3346 3.00033 11.3346 0.666992 8.0013 0.666992ZM5.33464 12.667H10.668V14.0003H5.33464V12.667ZM6.66797 14.667H9.33464V16.0003H6.66797V14.667Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  return '<svg viewBox="0 0 16 16" aria-hidden="true">' + (icons[type] || icons.idea) + '</svg>';
}
function renderMiniCard(item) {
  const coverType = TYPES[item.type] ? item.type : 'idea';
  const coverMark = [...String(item.title || '').trim()][0]?.toLocaleUpperCase(locale) || '✦';
  const coverMeta = item.year || tr('Сохранено');
  const category = tr(TYPES[coverType] || 'Ссылка');
  let secondary = String(item.genre || item.subtitle || '').trim();
  const typePrefix = (TYPES[coverType] || 'Ссылка') + ' · ';
  if (secondary.toLocaleLowerCase(locale).startsWith(typePrefix.toLocaleLowerCase(locale))) secondary = secondary.slice(typePrefix.length).trim();
  if (item.year && secondary === String(item.year)) secondary = '';
  const subtitle = [item.year, secondary].filter(Boolean).join(' · ');
  const note = item.note || item.description || '';
  const completed = item.status === 'done';
  const seenBadge = '<span class="mini-card-seen' + (completed ? ' is-seen' : '') + '" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.6"/></svg></span>';
  return '<button class="mini-card' + (completed ? ' is-done' : '') + '" data-item="' + esc(item.id) + '" aria-label="' + esc(tr('Открыть →')) + ': ' + esc(item.title) + (completed ? ', ' + esc(tr(item.type === 'film' ? 'Просмотрено ✓' : 'Готово ✓')) : '') + '">' +
    '<span class="mini-art mini-art-' + coverType + '" data-artwork="' + esc(artworkKey(item)) + '" aria-hidden="true"><span class="mini-art-placeholder"><span class="mini-art-placeholder-type">' + esc(category) + '</span><strong>' + esc(coverMark) + '</strong><small>' + esc(coverMeta) + '</small></span></span>' +
    '<span class="mini-card-copy"><span class="mini-card-meta"><span class="mini-card-category">' + miniCardTypeIcon(coverType) + '<span>' + esc(category) + '</span></span>' + seenBadge + '</span><strong>' + esc(item.title) + '</strong>' + (subtitle ? '<span class="mini-card-subtitle">' + esc(subtitle) + '</span>' : '') + '<span class="mini-card-divider" aria-hidden="true"></span>' + (note ? '<span class="mini-card-note">' + esc(note) + '</span>' : '') + '</span></button>';
}

function showArtwork(key, artwork) {
  if (!artwork) return;
  $$('[data-artwork]').filter(node => node.dataset.artwork === key && !node.querySelector('img')).forEach(node => {
    const picture = document.createElement('img');
    const imageUrls = [...new Set([artwork.url, artwork.fallbackUrl, ...(artwork.alternates || [])].filter(Boolean))];
    let imageIndex = 0;
    picture.alt = '';
    picture.loading = 'lazy';
    picture.decoding = 'async';
    picture.referrerPolicy = 'no-referrer';
    picture.classList.toggle('artwork-with-credit', Boolean(artwork.source));
    picture.classList.toggle('artwork-poster', artwork.poster === true);
    picture.addEventListener('load', () => picture.classList.add('is-loaded'), {once: true});
    picture.addEventListener('error', () => {
      imageIndex++;
      if (imageIndex < imageUrls.length) picture.src = imageUrls[imageIndex];
      else picture.remove();
    });
    if (!imageUrls.length) return;
    picture.src = imageUrls[0];
    node.append(picture);
  });
}

function hydrateArtwork() {
  artworkObserver?.disconnect();
  const targets = $$('.mini-art[data-artwork]');
  const load = node => {
    const item = items.find(entry => artworkKey(entry) === node.dataset.artwork);
    if (item) artworkFor(item).then(artwork => showArtwork(node.dataset.artwork, artwork));
  };
  if (!('IntersectionObserver' in window)) { targets.slice(0, 16).forEach(load); return; }
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { observer.unobserve(entry.target); load(entry.target); }
  }), {rootMargin: '160px'});
  artworkObserver = observer;
  targets.forEach(node => observer.observe(node));
}

function render() {
  const categoryButtons = $$('#filters [data-filter]');
  categoryButtons.forEach(button => {
    const type = button.dataset.filter;
    const count = $('b', button);
    const label = $('span', button)?.textContent.trim();
    const total = type === 'all' ? items.length : items.filter(item => item.type === type).length;
    if (button.closest('#filters') && label) { button.title = label; button.setAttribute('aria-label', label); }
    if (count) count.textContent = total;
    button.classList.toggle('active', type === activeFilter);
    button.setAttribute('aria-pressed', String(type === activeFilter));
  });
  renderLibrary();
}
function renderLibrary() {
  const query = $('#searchInput').value.trim().toLocaleLowerCase('ru');
  const status = $('#statusFilter').value;
  const sortOrder = $('#dateSort').value;
  const filtered = items.filter(item => (activeFilter === 'all' || item.type === activeFilter) &&
    (status === 'all' || item.status === status) &&
    [item.title, item.note, item.description, item.genre, TYPES[item.type], tr(TYPES[item.type]), item.year].join(' ').toLocaleLowerCase('ru').includes(query));
  filtered.sort((a, b) => {
    const aDate = Date.parse(a.createdAt) || 0;
    const bDate = Date.parse(b.createdAt) || 0;
    return sortOrder === 'oldest' ? aDate - bDate : bDate - aDate;
  });
  const categoryEmpty = activeFilter !== 'all' && !items.some(item => item.type === activeFilter);
  const emptyState = items.length === 0
    ? '<div class="empty-state"><h3>' + tr('Пока здесь пусто') + '</h3><p>' + tr('Добавь первую карточку — всё, что захочешь сохранить, появится здесь.') + '</p></div>'
    : categoryEmpty
    ? '<div class="empty-state"><h3>' + tr('В этой категории пока нет карточек') + '</h3><p>' + tr('Добавленные сюда карточки появятся в этой категории.') + '</p></div>'
    : '<div class="empty-state"><h3>' + tr('Ничего не нашлось') + '</h3><p>' + tr('Добавь карточку или попробуй другое слово и статус.') + '</p></div>';
  $('#libraryList').innerHTML = filtered.map(renderMiniCard).join('') || emptyState;
  hydrateArtwork();
}
function setView(view, scroll = true) {
  $('#appShell').dataset.view = view;
  $('#homeView').classList.toggle('hidden', view !== 'home');
  $('#libraryView').classList.toggle('hidden', view !== 'library');
  $$('.bottom-nav [data-view], .desktop-nav [data-view]').forEach(button => {
    button.classList.toggle('active', button.dataset.view === view);
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  if (view === 'library') renderLibrary();
  if (scroll) window.scrollTo({top: 0});
}
function updateAIState() {
  const enabled = !isDemo && session?.ai_enabled === true;
  const trial = session?.trial;
  const verified = session?.identity_verified === true || session?.email_verified === true;
  const exhausted = trial?.enabled && !trial.unlimited && trial.available <= 0;
  const message = tr(isDemo ? 'Карточки хранятся только пока приложение открыто. AI пока не подключён.' :
    !enabled ? 'Подключаем AI. Пока можно сохранять вручную.' :
    exhausted ? 'Не хватает AI-разборов. Выбери тариф или пакет.' :
    trial?.enabled && !verified ? 'Подтверди почту по ссылке из письма, чтобы войти в аккаунт.' :
    'AI готов: вставь публичную ссылку или разбери текст подборки.');
  $('#captureHint').textContent = tr(isDemo ? 'Добавляй карточки вручную. Они хранятся только в памяти этой страницы и исчезнут после закрытия или перезагрузки. Разбор ссылок и AI пока не подключены.' :
    !enabled ? 'Ссылку и карточки можно сохранить вручную. AI-разбор сейчас недоступен.' :
    'Вставь публичную ссылку, чтобы разобрать подборку. Видео по ссылке можно разбирать длительностью до 3 минут. Скриншот можно загрузить кнопкой выше; он отправится в AI и не сохранится в медиатеке.');
  $('#aiAvailability').textContent = message;
  $('#analyzeAvailability').textContent = message;
  const trialMessage = trial?.enabled && verified ? trial.unlimited ? tr('Для этого аккаунта AI-разборы без лимита.') : tr('Доступно AI-разборов') + ': ' + trial.available +
    ' · ' + tr('бесплатных') + ' ' + trial.remaining : '';
  for (const selector of ['#trialStatusHome', '#trialStatusDialog']) {
    $(selector).textContent = trialMessage;
    $(selector).classList.toggle('hidden', !trialMessage);
  }
  $('#creditsAmount').textContent = trial?.enabled && !trial.unlimited ? String(trial.available) : tr('Без лимита');
  $('#creditsDetails').textContent = trial?.enabled && trial.unlimited ? tr('Для аккаунта не списываются AI-кредиты.') : trial?.enabled ? [
    tr('Бесплатные') + ' ' + trial.remaining,
    tr('Месячные') + ' ' + trial.monthly,
    tr('Из пакета') + ' ' + trial.pack,
  ].join(' · ') : tr('Сейчас AI-разборы доступны без списания кредитов.');
  $('#creditsNote').textContent = trial?.unlimited && verified ? tr('Безлимитный доступ открыт для этого аккаунта.') :
    !verified ? tr('Подтверди почту, чтобы использовать AI-разборы.') :
    !session?.billing?.enabled ? tr('Пакеты: 10 разборов — 99 ₽ · 30 — 199 ₽. Оплата пока не подключена.') :
    tr('Пакеты: 10 разборов — 99 ₽ · 30 — 199 ₽.');
  $('#analyzeSubmit').disabled = !enabled || !!(trial?.enabled && (!verified || exhausted));
  $('#uploadScreenshot').disabled = !enabled;
  $('[data-quick-action="screenshot"]').disabled = !enabled;
  $('[data-quick-action="analyze"]').disabled = isDemo;
  $('#aiButton').disabled = isDemo;
  $('#analyzeText').maxLength = Math.min(Number(session?.limits?.max_text_chars) || 12000, 12000);
  $('#profileBilling').classList.toggle('hidden', !session?.billing || !!trial?.unlimited);
  $('#mobileBillingButton').classList.toggle('hidden', !session?.billing);
  $$('[data-billing].billing-shortcut').forEach(button => button.classList.toggle('hidden', !session?.billing || !!trial?.unlimited));
  updateBilling();
  $('#logoutButton').classList.toggle('hidden', isDemo);
  $('.email-panel').classList.toggle('hidden', isDemo);
  if (!isDemo) $('#profileStorageCopy').textContent = tr('Твои сохранения доступны на всех устройствах после входа.');
  if (isDemo) $('#profileStorageCopy').textContent = tr('Демо ничего не сохраняет: твои изменения исчезнут после закрытия или перезагрузки. При новом запуске вернутся только примеры.');
}
function updateTrialFromResult(result) {
  if (result?.trial && session) { session.trial = result.trial; updateAIState(); }
}
function candidatesFromResult(result, sourceUrl = '') {
  return (Array.isArray(result.items) ? result.items : []).slice(0, 20).map(item => {
    const type = Object.hasOwn(TYPES, item.type) ? item.type : 'article', title = String(item.title || '').trim().slice(0, 200);
    let factSourceUrl = '';
    try { factSourceUrl = item.factSourceUrl ? safeURL(item.factSourceUrl) : ''; } catch { /* reject unsafe model URLs */ }
    return {
      id: 'item-' + crypto.randomUUID(), type, title, year: /^\d{4}$/.test(String(item.year)) ? String(item.year) : '',
      genre: String(item.genre || '').slice(0, 200),
      description: String(item.description || '').slice(0, 3000), subtitle: String(item.subtitle || '').slice(0, 300),
      ingredients: Array.isArray(item.ingredients) ? item.ingredients.slice(0, 40).map(value => String(value).slice(0, 500)) : [],
      steps: Array.isArray(item.steps) ? item.steps.slice(0, 40).map(value => String(value).slice(0, 500)) : [],
      factSourceUrl,
      mark: type === 'film' ? '▶' : type === 'book' ? 'К' : type === 'article' ? '¶' : type === 'game' ? '◇' : type === 'event' ? '✦' : type === 'place' ? '↗' : type === 'joke' ? '☺' : type === 'recipe' ? '♨' : '✦',
      color: COLORS[type], status: 'planned', note: '', sourceUrl,
    };
  }).filter(item => item.title);
}
function updateBilling() {
  const trial = session?.trial;
  const settings = session?.billing;
  const monthlyExpiry = trial?.monthly_expires_at;
  $('#billingTrialIntro').classList.toggle('hidden', !trial?.enabled);
  $('#billingBalance').classList.toggle('hidden', !trial?.enabled);
  const date = monthlyExpiry && new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : locale === 'en' ? 'en-US' : 'ru-RU',
    {dateStyle: 'medium', timeZone: 'Europe/Moscow'}).format(new Date(monthlyExpiry * 1000));
  $('#billingBalance').textContent = trial?.enabled && trial.unlimited ? tr('Для этого аккаунта AI-разборы без лимита.') : trial?.enabled ? [
    tr('Бесплатные') + ' ' + trial.remaining,
    tr('Месячные') + ' ' + trial.monthly + (date ? ' (' + tr('до') + ' ' + date + ')' : ''),
    tr('Из пакета') + ' ' + trial.pack,
  ].join(' · ') : '';
  $('#billingAvailability').textContent = tr(!settings?.enabled ? 'Оплата ещё не подключена.' :
    settings.test ? 'Тестовый магазин. Реальных списаний нет.' :
    !session.email_verified ? 'Подтверди почту перед оплатой.' : 'Оплата через Т-Банк.');
  $$('[data-plan]').forEach(button => {
    button.disabled = !settings?.enabled || !session.email_verified || button.dataset.busy === '1';
    button.textContent = tr(button.dataset.buyLabel || 'Купить пакет');
  });
  $('#checkPayment').classList.toggle('hidden', !paymentToCheck);
}
function openBilling() {
  if (!session?.billing) return;
  for (const selector of ['#aiDialog', '#profileDialog']) if ($(selector).open) $(selector).close();
  updateBilling();
  showSheet($('#billingDialog'));
}
function paymentResult(result) {
  updateTrialFromResult(result);
  const done = ['succeeded', 'canceled', 'refunded'].includes(result.status);
  paymentToCheck = done ? '' : result.id;
  $('#billingStatus').textContent = tr({
    succeeded: 'Оплата подтверждена. Разборы добавлены.',
    canceled: 'Платёж отменён. Можно попробовать снова.',
    refunded: 'По платежу оформлен возврат.',
  }[result.status] || 'Оплата ещё не подтверждена.');
  updateBilling();
}
function checkPayment() {
  if (!paymentToCheck) return;
  withBusy($('#checkPayment'), async () => {
    try {
      paymentResult(await request('/api/billing/status', {method: 'POST', body: {id: paymentToCheck}}));
    } catch (error) { $('#billingStatus').textContent = error.message; }
  });
}
function openAdd(source = '') {
  $('#addForm').reset(); $('#addError').textContent = ''; $('#itemSource').value = source;
  if (source) { $('#itemType').value = 'article'; $('#itemTitle').value = new URL(source).hostname.replace(/^www\./, ''); }
  updateAddFields();
  showSheet($('#addDialog'));
}
function updateAddFields() {
  const type = $('#itemType').value;
  const joke = type === 'joke';
  const custom = type === 'custom';
  const film = type === 'film';
  const recipe = type === 'recipe';
  $('#itemNoteRegular').classList.toggle('hidden', joke);
  $('#itemNoteJoke').classList.toggle('hidden', !joke);
  $('#itemYearLabel').classList.toggle('hidden', custom);
  $('#filmFields').classList.toggle('hidden', !film);
  $('#recipeFields').classList.toggle('hidden', !recipe);
  $('#itemYear').required = film;
  $('#itemGenre').required = film;
  $('#itemDescription').required = film;
  $('#itemNoteRegular').textContent = tr(recipe ? 'Моя заметка' : custom ? 'План или заметка' : 'Почему хочу сохранить');
  $('#itemNote').placeholder = tr(recipe ? 'Необязательная личная заметка' : 'Текст или заметка');
  $('#itemNote').required = joke;
}
function openAI() {
  if (session?.trial?.enabled && !session.trial.unlimited && session.trial.available <= 0) { openBilling(); return; }
  $('#analyzeError').textContent = ''; updateAIState(); showSheet($('#aiDialog'));
}
function showCandidates(candidates, {title, demo = false, kicker, emptyText, limitedSource = false} = {}) {
  resultCandidates = candidates.map(item => item.type === 'joke' && !item.note && item.description ? {...item, note: item.description, description: ''} : item);
  $('#demoError').textContent = '';
  $('#resultsKicker').textContent = tr(demo ? 'ТЕСТОВЫЙ ПРИМЕР' : kicker || 'НАЙДЕНО В ТЕКСТЕ');
  $('#demoTitle').textContent = title || tr(demo ? '3 фильма для вечера' : 'Выбери, что сохранить');
  $('#resultsIntro').textContent = tr(demo ? 'Это тестовая подборка, а не результат анализа твоей ссылки. Выбранные карточки сохранятся в коллекцию.' :
    candidates.length ? 'Проверь найденное. AI дополнит узнаваемые названия фактами из веб-источников; выбранные карточки появятся в твоей коллекции.' :
    emptyText || 'В этом тексте не нашлось объектов для коллекции. Попробуй добавить названия или больше контекста.');
  if (limitedSource) $('#resultsIntro').textContent += ' ' + tr('Удалось разобрать только доступную часть публикации. Если чего-то не хватает, загрузи скриншот или вставь текст.');
  $('#foundList').innerHTML = candidates.map((item, index) => {
    const recipeSummary = item.type === 'recipe' ? [
      item.ingredients?.length ? item.ingredients.length + ' ' + tr('ингредиентов') : '',
      item.steps?.length ? item.steps.length + ' ' + tr('шагов') : '',
    ].filter(Boolean).join(' · ') : '';
    const summary = [itemInfo(item), recipeSummary, String(item.note || item.description || '').slice(0, 240)].filter(Boolean).join(' · ');
    return '<label class="found-choice"><input type="checkbox" value="' + index + '" checked><span><b>' + esc(item.title) + '</b><small>' + esc(summary) + '</small></span></label>';
  }).join('');
  $('#saveResults').disabled = candidates.length === 0;
  showSheet($('#demoDialog'));
}
function renderRecipeList(selector, entries) {
  const list = $(selector);
  list.replaceChildren();
  for (const entry of entries) {
    const row = document.createElement('li');
    row.textContent = entry;
    list.append(row);
  }
}
function recipeLines(value) {
  return String(value || '').split(/\r?\n/).map(line => line.replace(/^\s*(?:(?:[-*•]+)|(?:\d+[.)]))\s*/, '').trim()).filter(Boolean);
}
function openDetail(id) {
  const item = items.find(entry => entry.id === id);
  if (!item) return;
  selectedId = id;
  $('#detailType').textContent = itemInfo(item); $('#detailTitle').textContent = item.title;
  $('#detailDescription').textContent = item.description || '';
  $('#detailDescription').classList.toggle('hidden', !item.description);
  const ingredients = Array.isArray(item.ingredients) ? item.ingredients : [];
  const steps = Array.isArray(item.steps) ? item.steps : [];
  $('#detailRecipe').classList.toggle('hidden', item.type !== 'recipe' || (!ingredients.length && !steps.length));
  $('#detailIngredientsSection').classList.toggle('hidden', ingredients.length === 0);
  $('#detailStepsSection').classList.toggle('hidden', steps.length === 0);
  renderRecipeList('#detailIngredients', ingredients);
  renderRecipeList('#detailSteps', steps);
  $('#detailNoteText').textContent = item.note || '';
  $('#detailNoteRead').classList.toggle('hidden', !item.note);
  $('#detailNoteViewRegular').classList.toggle('hidden', item.type === 'joke');
  $('#detailNoteViewJoke').classList.toggle('hidden', item.type !== 'joke');
  $('#detailNoteRead').setAttribute('aria-labelledby', item.type === 'joke' ? 'detailNoteViewJoke' : 'detailNoteViewRegular');
  updateDoneAction(item);
  $('#detailNote').value = item.note || ''; $('#detailNote').style.height = ''; $('#detailError').textContent = '';
  $('#detailNoteRegular').classList.toggle('hidden', item.type === 'joke');
  $('#detailNoteJoke').classList.toggle('hidden', item.type !== 'joke');
  $('#detailForm').classList.add('hidden');
  $('#editNoteButton').classList.remove('hidden');
  const editLabel = item.type === 'recipe' ? tr('Редактировать рецепт') : tr(item.note ? 'Редактировать заметку' : 'Добавить заметку');
  $('#editNoteButton').setAttribute('aria-label', editLabel);
  $('#editNoteButton').title = editLabel;
  $('#detailRecipeEdit').classList.toggle('hidden', item.type !== 'recipe');
  $('#detailRecipeDescription').value = item.description || '';
  $('#detailIngredientsInput').value = (Array.isArray(item.ingredients) ? item.ingredients : []).join('\n');
  $('#detailStepsInput').value = (Array.isArray(item.steps) ? item.steps : []).join('\n');
  let source = '';
  try { source = safeURL(item.sourceUrl); } catch { /* unsafe links stay hidden */ }
  $('#detailSource').classList.toggle('hidden', !source); $('#detailSource').href = source || '#';
  let factSource = '';
  try { factSource = item.factSourceUrl ? safeURL(item.factSourceUrl) : ''; } catch { /* unsafe links stay hidden */ }
  $('#detailFactsSource').classList.toggle('hidden', !factSource);
  $('#detailFactsSource').href = factSource || '#';
  $('#detailFactsSource').textContent = tr('Источник сведений ↗');
  const credit = $('#detailArtworkCredit');
  const sourceLink = $('#artworkSourceLink');
  const licenseLink = $('#artworkLicenseLink');
  const licenseSeparator = $('#artworkLicenseSeparator');
  credit.classList.add('hidden');
  sourceLink.removeAttribute('href'); sourceLink.textContent = '';
  licenseLink.removeAttribute('href'); licenseLink.textContent = '';
  licenseLink.classList.add('hidden'); licenseSeparator.classList.add('hidden');
  showSheet($('#detailDialog'));
  artworkFor(item).then(artwork => {
    if (selectedId !== id || !$('#detailDialog').open || !artwork?.source) return;
    sourceLink.href = artwork.source;
    sourceLink.textContent = (artwork.credit || 'Wikimedia Commons') + ' ↗';
    if (artwork.license && artwork.licenseUrl) {
      licenseLink.href = artwork.licenseUrl;
      licenseLink.textContent = artwork.license;
      licenseLink.classList.remove('hidden'); licenseSeparator.classList.remove('hidden');
    }
    credit.classList.remove('hidden');
  });
}
async function withBusy(button, task, pendingText) {
  if (button.dataset.busy === '1') return;
  const original = button.innerHTML, wasDisabled = button.disabled;
  button.dataset.busy = '1'; button.disabled = true; button.setAttribute('aria-busy', 'true');
  if (pendingText) button.textContent = pendingText;
  try { await task(); }
  finally {
    button.innerHTML = original; button.dataset.busy = ''; button.disabled = wasDisabled; button.removeAttribute('aria-busy');
  }
}
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  if (button.matches('[data-password-toggle]')) { togglePassword(button); return; }
  if (button.id === 'openVerificationResend') {
    $('#verificationResendForm').reset();
    const loginValue = $('#loginUsername').value.trim();
    $('#verificationResendEmail').value = pendingVerificationEmail || (loginValue.includes('@') ? loginValue : '');
    $('#verificationResendError').textContent = ''; $('#verificationResendSuccess').textContent = '';
    showSheet($('#verificationResendDialog'));
    return;
  }
  if (button.dataset.action === 'focus-login') {
    focusAuth('login');
  }
  if (button.dataset.action === 'focus-register') focusAuth('register');
  if (button.dataset.action === 'faq') showSheet($('#faqDialog'));
  if (button.hasAttribute('data-support-link')) {
    $('#faqDialog').close();
    $('#supportForm').reset();
    $('#supportEmail').value = session?.email || '';
    $('#supportError').textContent = '';
    $('#supportSuccess').textContent = '';
    showSheet($('#supportDialog'));
  }
  if (button.dataset.view) setView(button.dataset.view);
  if (button.dataset.item) openDetail(button.dataset.item);
  if (button.hasAttribute('data-close')) button.closest('dialog').close();
  if (button.dataset.action === 'profile') { editingEmail = false; updateProfile(); showSheet($('#profileDialog')); refreshOwnerAccountCount(); refreshOwnerResources(); }
  if (button.id === 'ownerResourceRefresh') refreshOwnerResources();
  if (button.dataset.action === 'add') openAdd();
  if (button.hasAttribute('data-billing')) openBilling();
});
const guideSyncCallbacks = [];
$$('[data-guide-carousel]').forEach(carousel => {
  const track = $('[data-guide-track]', carousel);
  const slides = track ? [...track.children] : [];
  const dots = $$('[data-guide-slide]', carousel);
  const previous = $('[data-guide-prev]', carousel);
  const next = $('[data-guide-next]', carousel);
  const counter = $('[data-guide-counter]', carousel);
  if (!track || !slides.length || !previous || !next || !counter) return;
  let frame = 0;
  const slideOffset = slide => slide.getBoundingClientRect().left - track.getBoundingClientRect().left + track.scrollLeft;
  const currentSlide = () => slides.reduce((bestIndex, slide, index) =>
    Math.abs(slideOffset(slide) - track.scrollLeft) < Math.abs(slideOffset(slides[bestIndex]) - track.scrollLeft) ? index : bestIndex, 0);
  const sync = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      const current = currentSlide();
      counter.textContent = `${tr('ШАГ')} ${current + 1} ${tr('ИЗ')} ${slides.length}`;
      previous.disabled = current === 0;
      next.disabled = current === slides.length - 1;
      dots.forEach((dot, index) => {
        const active = index === current;
        dot.classList.toggle('active', active);
        dot.setAttribute('aria-current', String(active));
        dot.setAttribute('aria-label', `${tr('ШАГ')} ${index + 1}`);
      });
      slides.forEach((slide, index) => {
        slide.setAttribute('aria-hidden', String(index !== current));
        slide.setAttribute('aria-label', `${tr('Шаг')} ${index + 1} ${tr('ИЗ')} ${slides.length}`);
      });
    });
  };
  const goToSlide = index => {
    const target = Math.max(0, Math.min(slides.length - 1, index));
    track.scrollTo({left: slideOffset(slides[target]), behavior: 'smooth'});
    sync();
  };
  previous.addEventListener('click', () => goToSlide(currentSlide() - 1));
  next.addEventListener('click', () => goToSlide(currentSlide() + 1));
  dots.forEach((dot, index) => dot.addEventListener('click', () => goToSlide(index)));
  track.addEventListener('scroll', sync, {passive: true});
  track.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); goToSlide(currentSlide() - 1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); goToSlide(currentSlide() + 1); }
  });
  window.addEventListener('resize', sync);
  guideSyncCallbacks.push(sync);
  sync();
});
$('#supportForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $('#supportSubmit');
  $('#supportError').textContent = '';
  $('#supportSuccess').textContent = '';
  await withBusy(button, async () => {
    const contactEmail = $('#supportEmail').value.trim();
    try {
      const result = await request('/api/support', {method: 'POST', body: {
        email: contactEmail,
        topic: $('#supportTopic').value,
        message: $('#supportMessage').value,
        website: $('#supportWebsite').value,
      }});
      if (result.sent !== true) throw new APIError(tr('Не удалось отправить сообщение. Попробуй ещё раз позже.'));
      form.reset();
      $('#supportEmail').value = session?.email || contactEmail;
      $('#supportSuccess').textContent = tr('Сообщение отправлено. Мы ответим на указанную почту.');
    } catch (error) {
      $('#supportError').textContent = error.message;
    }
  }, tr('Отправляем…'));
});
$('#checkPayment').addEventListener('click', checkPayment);
$$('[data-plan]').forEach(button => button.addEventListener('click', async () => {
  await withBusy(button, async () => {
    $('#billingStatus').textContent = '';
    try {
      const result = await request('/api/billing/checkout', {method: 'POST', body: {plan: button.dataset.plan}});
      paymentResult(result);
      if (result.confirmation_url) location.assign(result.confirmation_url);
    } catch (error) { $('#billingStatus').textContent = error.message; }
  });
  updateBilling();
}));
document.addEventListener('change', event => {
  if (event.target.id === 'itemType') { updateAddFields(); return; }
  if (!event.target.matches('.language-select')) return;
  setLocale(event.target.value);
  guideSyncCallbacks.forEach(sync => sync());
  updateAIState();
  updateProfile();
  if (session) render();
  for (const selector of ['#connectionStatus', '#loginError', '#registerError', '#forgotSuccess']) {
    const element = $(selector);
    if (element?.textContent) element.textContent = tr(element.textContent);
  }
});
$('#captureForm').addEventListener('submit', event => {
  event.preventDefault();
  let source = '';
  try { source = safeURL($('#urlInput').value); } catch (error) { toast(error.message); return; }
  if (isDemo || !session?.ai_enabled) { openAdd(source); return; }
  if (session?.trial?.enabled && !session.identity_verified && !session.email_verified) { toast(tr('Войди через подтверждённый аккаунт, чтобы использовать AI-разборы.')); return; }
  if (session?.trial?.enabled && !session.trial.unlimited && session.trial.available <= 0) { openBilling(); return; }
  withBusy($('.send', $('#captureForm')), async () => {
    notice(''); toast(tr('Получаем материал и ищем карточки…'));
    try {
      const result = await request('/api/analyze-url', {method: 'POST', body: {sourceUrl: source}, timeout: 270000});
      updateTrialFromResult(result);
      showCandidates((Array.isArray(result.items) ? result.items : []).slice(0, 20), {
        title: String(result.title || tr('Выбери, что сохранить')).slice(0, 240),
        kicker: 'НАЙДЕНО ПО ССЫЛКЕ',
        emptyText: 'По этой ссылке не нашлось карточек. Попробуй загрузить скриншот или вставить текст.',
        limitedSource: result.limitedSource === true,
      });
    } catch (error) {
      if (error.status === 402) { openBilling(); $('#billingStatus').textContent = error.message; return; }
      notice(error.message + ' ' + tr('Ссылку можно сохранить вручную через кнопку «Добавить вручную».'));
    }
  }, '…');
});
$('#addManual').addEventListener('click', () => openAdd());
$('#addMobile').addEventListener('click', () => showSheet($('#quickActionsDialog')));
$('#quickActionsDialog').addEventListener('click', event => {
  if (event.target === $('#quickActionsDialog')) { $('#quickActionsDialog').close(); return; }
  const button = event.target.closest('[data-quick-action]');
  if (!button) return;
  $('#quickActionsDialog').close();
  if (button.dataset.quickAction === 'link') {
    setView('home');
  } else if (button.dataset.quickAction === 'screenshot') {
    $('#uploadScreenshot').click();
  } else if (button.dataset.quickAction === 'analyze') {
    $('#aiButton').click();
  } else if (button.dataset.quickAction === 'manual') {
    $('#addManual').click();
  }
});
$('#aiButton').addEventListener('click', openAI);
$('#searchInput').addEventListener('input', renderLibrary);
$('#statusFilter').addEventListener('change', renderLibrary);
$('#dateSort').addEventListener('change', renderLibrary);
$('#filters').addEventListener('click', event => {
  const button = event.target.closest('[data-filter]');
  if (!button) return;
  activeFilter = button.dataset.filter;
  setView('library', false);
  render();
});
$('#addForm').addEventListener('submit', event => {
  event.preventDefault();
  withBusy($('#addSubmit'), async () => {
    const title = $('#itemTitle').value.trim();
    if (!title) { $('#addError').textContent = tr('Напиши название карточки.'); return; }
    $('#addError').textContent = '';
    try {
      const type = $('#itemType').value;
      const result = await addItem({
        id: 'item-' + crypto.randomUUID(), title, type, year: $('#itemYear').value.trim(),
        genre: type === 'film' ? $('#itemGenre').value.trim() : '',
        description: type === 'film' ? $('#itemDescription').value.trim() : type === 'recipe' ? $('#itemRecipeSummary').value.trim() : '', subtitle: '',
        ingredients: type === 'recipe' ? recipeLines($('#itemIngredients').value) : [],
        steps: type === 'recipe' ? recipeLines($('#itemSteps').value) : [],
        sourceUrl: safeURL($('#itemSource').value), note: $('#itemNote').value.trim(),
        color: COLORS[type], mark: [...title][0].toLocaleUpperCase('ru'), status: 'planned',
      });
      await refreshItems(); activeFilter = 'all'; render(); $('#addDialog').close(); $('#urlInput').value = '';
      toast(tr(result.created ? 'Карточка сохранена в коллекцию' : 'Эта карточка уже есть — без дубликата'));
    } catch (error) { $('#addError').textContent = error.message; }
  }, tr('Сохраняем…'));
});
$('#saveResults').addEventListener('click', () => {
  withBusy($('#saveResults'), async () => {
    const selected = $$('#foundList input[type="checkbox"]:checked').map(input => resultCandidates[Number(input.value)]).filter(Boolean);
    if (!selected.length) { $('#demoError').textContent = tr('Выбери хотя бы одну карточку.'); return; }
    $('#demoError').textContent = '';
    let created = 0;
    try {
      for (const item of selected) if ((await addItem(item)).created) created++;
      await refreshItems(); activeFilter = 'all'; render(); $('#demoDialog').close();
      toast(created ? tr('Добавлено карточек: ') + created : tr('Все выбранные карточки уже в коллекции'));
    } catch (error) {
      try { await refreshItems(); } catch { /* preserve original failure */ }
      $('#demoError').textContent = tr('Сохранено новых карточек: ') + created + '. ' + error.message + ' ' + tr('Повторное сохранение не создаст дубликаты.');
    }
  }, tr('Сохраняем…'));
});
$('#detailForm').addEventListener('submit', event => {
  event.preventDefault();
  withBusy($('button[type="submit"]', $('#detailForm')), async () => {
    $('#detailError').textContent = '';
    try {
      const item = items.find(entry => entry.id === selectedId);
      const patch = {note: $('#detailNote').value};
      if (item?.type === 'recipe') {
        patch.description = $('#detailRecipeDescription').value.trim();
        patch.ingredients = recipeLines($('#detailIngredientsInput').value);
        patch.steps = recipeLines($('#detailStepsInput').value);
      }
      await updateItem(selectedId, patch);
      await refreshItems(); $('#detailDialog').close(); toast(tr('Изменения сохранены'));
    } catch (error) { $('#detailError').textContent = error.message; }
  }, tr('Сохраняем…'));
});
$('#editNoteButton').addEventListener('click', () => {
  const item = items.find(entry => entry.id === selectedId);
  if (!item) return;
  $('#detailError').textContent = '';
  $('#detailNote').value = item.note || '';
  $('#detailRecipe').classList.add('hidden');
  if (item.type === 'recipe') $('#detailDescription').classList.add('hidden');
  $('#detailRecipeDescription').value = item.description || '';
  $('#detailIngredientsInput').value = (Array.isArray(item.ingredients) ? item.ingredients : []).join('\n');
  $('#detailStepsInput').value = (Array.isArray(item.steps) ? item.steps : []).join('\n');
  $('#detailNoteRead').classList.add('hidden');
  $('#editNoteButton').classList.add('hidden');
  $('#detailForm').classList.remove('hidden');
  fitDetailNote();
});
$('#cancelDetailEdit').addEventListener('click', () => {
  const item = items.find(entry => entry.id === selectedId);
  $('#detailForm').classList.add('hidden');
  $('#detailDescription').classList.toggle('hidden', !item?.description);
  $('#detailRecipe').classList.toggle('hidden', item?.type !== 'recipe' || (!item?.ingredients?.length && !item?.steps?.length));
  $('#detailIngredientsSection').classList.toggle('hidden', !item?.ingredients?.length);
  $('#detailStepsSection').classList.toggle('hidden', !item?.steps?.length);
  $('#detailNoteRead').classList.toggle('hidden', !item?.note);
  $('#editNoteButton').classList.remove('hidden');
  $('#detailError').textContent = '';
  $('#detailNote').value = item?.note || '';
  $('#detailNote').style.height = '';
});
$('#detailNote').addEventListener('input', fitDetailNote);
$('#detailDone').addEventListener('click', async () => {
  await withBusy($('#detailDone'), async () => {
    const item = items.find(entry => entry.id === selectedId);
    if (!item) return;
    $('#detailError').textContent = '';
    try {
      const nextStatus = item.status === 'done' ? 'planned' : 'done';
      await updateItem(selectedId, {status: nextStatus});
      await refreshItems();
      toast(tr(nextStatus === 'done' ? 'Отмечено как готово' : 'Вернули в список желаний'));
    } catch (error) { $('#detailError').textContent = error.message; }
  });
  const updated = items.find(entry => entry.id === selectedId);
  if (updated) updateDoneAction(updated);
});
$('#deleteItem').addEventListener('click', () => {
  const item = items.find(entry => entry.id === selectedId);
  if (!item) return;
  $('#deleteMessage').textContent = tr('Удалить «') + item.title + tr('» из коллекции? Это действие нельзя отменить.');
  $('#deleteError').textContent = '';
  $('#detailDialog').close(); showSheet($('#deleteDialog'));
});
$('#cancelDelete').addEventListener('click', () => $('#deleteDialog').close());
$('#confirmDelete').addEventListener('click', () => {
  withBusy($('#confirmDelete'), async () => {
    $('#deleteError').textContent = '';
    try {
      await removeItem(selectedId);
      selectedId = null;
      await refreshItems(); $('#deleteDialog').close(); toast(tr('Карточка удалена из коллекции'));
    } catch (error) { $('#deleteError').textContent = error.message; }
  }, tr('Удаляем…'));
});
$('#analyzeForm').addEventListener('submit', event => {
  event.preventDefault();
  if (isDemo || !session?.ai_enabled) return;
  withBusy($('#analyzeSubmit'), async () => {
    $('#analyzeError').textContent = '';
    try {
      const text = $('#analyzeText').value.trim();
      if (!text) throw new Error(tr('Добавь текст для разбора.'));
      const sourceUrl = safeURL($('#analyzeSource').value);
      const result = await request('/api/analyze', {method: 'POST', body: {text, sourceUrl}, timeout: 45000});
      updateTrialFromResult(result);
      const candidates = candidatesFromResult(result, sourceUrl);
      $('#aiDialog').close();
      showCandidates(candidates, {title: String(result.title || tr('Выбери, что сохранить')).slice(0, 240)});
    } catch (error) {
      if (error.status === 402) { openBilling(); $('#billingStatus').textContent = error.message; }
      else $('#analyzeError').textContent = error.message;
    }
  }, tr('Разбираем текст…'));
});
$('#uploadScreenshot').addEventListener('click', () => {
  if (session?.trial?.enabled && !session.identity_verified && !session.email_verified) {
    toast(tr('Войди через подтверждённый аккаунт, чтобы использовать AI-разборы.'));
    return;
  }
  if (session?.trial?.enabled && !session.trial.unlimited && session.trial.available <= 0) { openBilling(); return; }
  $('#captureImage').click();
});
$('#captureImage').addEventListener('change', async () => {
  const input = $('#captureImage'), file = input.files[0];
  if (!file) return;
  const button = $('#uploadScreenshot');
  await withBusy(button, async () => {
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error(tr('Выбери изображение JPEG, PNG или WebP.'));
      if (file.size > 8_000_000) throw new Error(tr('Скриншот должен быть не больше 8 МБ.'));
      notice('');
      const result = await request('/api/analyze-image', {method: 'POST', body: file, timeout: 90000});
      updateTrialFromResult(result);
      const candidates = candidatesFromResult(result);
      showCandidates(candidates, {title: String(result.title || tr('Найдено на скриншоте')).slice(0, 240),
        kicker: 'НАЙДЕНО НА СКРИНШОТЕ', emptyText: 'На скриншоте не нашлось объектов для коллекции. Попробуй выбрать более чёткое изображение.'});
    } catch (error) {
      if (error.status === 402) { openBilling(); $('#billingStatus').textContent = error.message; }
      else if (error.status === 403) { toast(error.message); showSheet($('#profileDialog')); }
      else if (error.status === 413) notice(tr('Скриншот должен быть не больше 8 МБ.'));
      else notice(error.message);
    } finally {
      input.value = '';
      updateAIState();
    }
  }, tr('Загружаем скриншот…'));
});
$('#loginForm').addEventListener('submit', event => {
  event.preventDefault();
  if (!safeTransport || isDemo) return;
  withBusy($('#loginSubmit'), async () => {
    $('#loginError').textContent = '';
    try {
      await request('/api/login', {method: 'POST', body: {username: $('#loginUsername').value.trim(), password: $('#loginPassword').value}});
      $('#loginPassword').value = '';
      resetPasswordToggles();
      session = await request('/api/session'); csrf = session.csrf;
      await refreshItems(); showApp();
    } catch (error) { $('#loginError').textContent = error.message; }
  }, tr('Входим…'));
});
$('#registerForm').addEventListener('submit', event => {
  event.preventDefault();
  if (!safeTransport || isDemo) return;
  withBusy($('#registerSubmit'), async () => {
    $('#registerError').textContent = '';
    try {
      const result = await request('/api/register', {method: 'POST', body: {username: $('#registerUsername').value.trim(), email: $('#registerEmail').value.trim(), password: $('#registerPassword').value}});
      $('#registerPassword').value = '';
      resetPasswordToggles();
      showPendingVerification(result.email || $('#registerEmail').value.trim(), {
        emailSent: result.email_sent === true,
        emailDeliveryEnabled: result.email_delivery_enabled !== false,
        username: result.username || $('#registerUsername').value.trim(),
      });
    } catch (error) { $('#registerError').textContent = error.message; }
  }, tr('Создаём…'));
});
$('#loginTab').addEventListener('click', () => focusAuth('login'));
$('#registerTab').addEventListener('click', () => focusAuth('register'));
$('#verificationBackToLogin').addEventListener('click', () => focusAuth('login'));
async function resendVerification(email, {feedback, error} = {}) {
  const result = await request('/api/email/verification-resend', {method: 'POST', body: {email}});
  if (!result.email_delivery_enabled) {
    if (error) error.textContent = tr('Почтовая отправка сейчас недоступна. Попробуй позже.');
    return false;
  }
  if (feedback) feedback.textContent = tr('Если аккаунт с этой почтой ещё не подтверждён, письмо отправлено. Проверь входящие и папку «Спам».');
  return true;
}
$('#resendPendingVerification').addEventListener('click', () => {
  withBusy($('#resendPendingVerification'), async () => {
    $('#verificationPendingError').textContent = ''; $('#verificationPendingFeedback').textContent = '';
    try { await resendVerification(pendingVerificationEmail, {feedback: $('#verificationPendingFeedback'), error: $('#verificationPendingError')}); }
    catch (error) { $('#verificationPendingError').textContent = error.message; }
  }, tr('Отправляем…'));
});
$('#verificationResendForm').addEventListener('submit', event => {
  event.preventDefault();
  withBusy($('#verificationResendSubmit'), async () => {
    $('#verificationResendError').textContent = ''; $('#verificationResendSuccess').textContent = '';
    try {
      const result = await request('/api/email/verification-resend', {method: 'POST', body: {email: $('#verificationResendEmail').value.trim()}});
      $('#verificationResendSuccess').textContent = tr(result.email_delivery_enabled
        ? 'Если аккаунт с этой почтой ещё не подтверждён, письмо отправлено. Проверь входящие и папку «Спам».'
        : 'Почтовая отправка сейчас недоступна. Попробуй позже.');
      if (result.email_delivery_enabled) pendingVerificationEmail = $('#verificationResendEmail').value.trim();
    } catch (error) { $('#verificationResendError').textContent = error.message; }
  }, tr('Отправляем…'));
});
$('#forgotButton').addEventListener('click', () => { $('#forgotForm').reset(); $('#forgotError').textContent = ''; $('#forgotSuccess').textContent = ''; showSheet($('#forgotDialog')); });
$('#forgotForm').addEventListener('submit', event => {
  event.preventDefault();
  withBusy($('#forgotSubmit'), async () => {
    $('#forgotError').textContent = ''; $('#forgotSuccess').textContent = '';
    try {
      const result = await request('/api/password/forgot', {method: 'POST', body: {email: $('#forgotEmail').value.trim()}});
      $('#forgotSuccess').textContent = tr(result.email_delivery_enabled ? 'Запрос принят. Если адрес подтверждён, проверь почту и папку «Спам».' : 'Восстановление готово, но отправка писем пока подключается.');
    } catch (error) { $('#forgotError').textContent = error.message; }
  }, tr('Отправляем…'));
});
$('#resetForm').addEventListener('submit', event => {
  event.preventDefault();
  withBusy($('#resetSubmit'), async () => {
    $('#resetError').textContent = '';
    try {
      await request('/api/password/reset', {method: 'POST', body: {token: resetToken, password: $('#resetPassword').value}});
      $('#resetPassword').value = ''; resetPasswordToggles();
      $('#resetDialog').close(); history.replaceState({}, '', location.pathname); showLogin(tr('Пароль изменён. Теперь войди с новым паролем.')); focusAuth('login');
    } catch (error) { $('#resetError').textContent = error.message; }
  }, tr('Сохраняем…'));
});
$('#emailForm').addEventListener('submit', event => {
  event.preventDefault();
  withBusy($('#emailSubmit'), async () => {
    $('#emailError').textContent = '';
    try {
      const result = await request('/api/email', {method: 'POST', body: {email: $('#profileEmail').value.trim()}});
      if (result.email_verified === false && result.email_sent) {
        showPendingVerification(result.email, {emailSent: true, emailDeliveryEnabled: true, username: session?.username || ''});
      } else {
        editingEmail = false; updateProfile();
        $('#emailError').textContent = tr('Письмо не отправилось, почта не изменена. Попробуй позже.');
      }
    } catch (error) { $('#emailError').textContent = error.message; }
  }, tr('Сохраняем…'));
});
$('#changeEmail').addEventListener('click', () => {
  editingEmail = true; updateProfile();
});
$('#cancelEmailChange').addEventListener('click', () => { editingEmail = false; updateProfile(); });
$('#resendEmail').addEventListener('click', () => {
  withBusy($('#resendEmail'), async () => {
    try { const result = await request('/api/email/resend', {method: 'POST', body: {}}); toast(tr(result.email_sent ? 'Письмо отправлено ещё раз' : result.email_delivery_enabled ? 'Письмо не отправилось. Попробуй позже.' : 'Отправку писем пока подключаем')); }
    catch (error) { $('#emailError').textContent = error.message; }
  }, tr('Отправляем…'));
});
$('#logoutButton').addEventListener('click', () => {
  withBusy($('#logoutButton'), async () => {
    try {
      await request('/api/logout', {method: 'POST', body: {}});
      showLogin(); $('#connectionStatus').textContent = tr('Ты вышел из аккаунта.'); focusAuth('login');
    } catch (error) { toast(error.message); }
  }, tr('Выходим…'));
});
$('#refreshLibrary').addEventListener('click', () => {
  withBusy($('#refreshLibrary'), async () => {
    try { await refreshItems(); toast(tr('Коллекция обновлена')); } catch (error) { notice(error.message); }
  }, tr('Обновляем…'));
});
$('#retryConnection').addEventListener('click', boot);
async function boot() {
  if (booting) return;
  booting = true; $('#loginSubmit').disabled = true;
  $('#retryConnection').classList.add('hidden'); $('#staticDemoLink').classList.add('hidden');
  try {
    const telegram = await telegramWebAppPromise;
    if (telegram) {
      telegram.ready();
      telegram.expand();
      const updateTelegramViewport = () => {
        const height = Number(telegram.viewportStableHeight || telegram.viewportHeight);
        if (Number.isFinite(height) && height > 0) document.documentElement.style.setProperty('--telegram-viewport-height', `${Math.round(height)}px`);
        const safe = telegram.safeAreaInset || {};
        document.documentElement.style.setProperty('--telegram-safe-top', `${Math.max(0, Number(safe.top) || 0)}px`);
        document.documentElement.style.setProperty('--telegram-safe-bottom', `${Math.max(0, Number(safe.bottom) || 0)}px`);
      };
      updateTelegramViewport();
      telegram.onEvent?.('viewportChanged', updateTelegramViewport);
      telegram.onEvent?.('safeAreaChanged', updateTelegramViewport);
    }
    if (miniAppMode && !isDemo) {
      if (!safeTransport) throw new Error(tr('Для Mini App нужен защищённый адрес HTTPS.'));
      if (!telegram?.initData) throw new Error(tr('Открой «На потом» через Telegram, чтобы войти по своему профилю.'));
      session = await request('/api/session');
      await refreshItems(); showApp(); return;
    }
    if (isDemo) {
      localLibrary = createLibrary(createInMemoryStorage(), {initialItems: []}); items = localLibrary.list(); session = {authenticated: true, username: 'demo', ai_enabled: false};
      showApp(); return;
    }
    if (!safeTransport) {
      showLogin(tr('Открой сайт по защищённому адресу HTTPS. Вход по обычному HTTP отключён.'));
      $('#connectionStatus').textContent = tr('Нужен защищённый адрес сайта.'); return;
    }
    try {
      session = await request('/api/session'); csrf = session.csrf;
      await refreshItems(); showApp();
    } catch (error) {
      showLogin(error.status === 401 ? '' : error.message);
      $('#connectionStatus').textContent = tr(error.status === 401 ? 'Сервер готов. Войди или создай аккаунт.' : 'Подключение к серверу не установлено.');
      $('#loginSubmit').disabled = error.status !== 401;
      $('#retryConnection').classList.toggle('hidden', error.status === 401);
      $('#staticDemoLink').classList.toggle('hidden', error.status !== 404);
    }
  } catch (error) {
    showLogin(error.message);
    $('#connectionStatus').textContent = miniAppMode ? (error.message || tr('Не удалось войти через Telegram.')) : tr('Коллекцию не удалось открыть. Данные не изменены.');
    $('#retryConnection').classList.remove('hidden');
  } finally {
    booting = false;
    if (resetToken) showSheet($('#resetDialog'));
    if (emailVerifiedResult) {
      if (emailVerifiedResult === '1') toast(tr('Почта подтверждена. Теперь войди в аккаунт.'));
      else toast(tr('Ссылка подтверждения недействительна или устарела'));
      history.replaceState({}, '', location.pathname);
    }
  }
}
translatePage();
// Reapply translations after buttons or dialogs replace their text during async actions.
let translationQueued = false;
new MutationObserver(() => {
  if (translationQueued) return;
  translationQueued = true;
  queueMicrotask(() => { translationQueued = false; translatePage(); });
}).observe(document.body, {childList: true, subtree: true, characterData: true});
boot();

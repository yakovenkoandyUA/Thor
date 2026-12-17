const STORAGE_KEY = 'thor-adventure-v1';
const assets = 'assets/';
const chapters = [
  { id: 'kitchen', shortName: 'Про нас', name: 'Про нас', detail: 'Маленький квіз про вашу історію', symbol: 'messages-square', seal: 'Про нас' },
  { id: 'odesa', shortName: 'Одеса', name: 'Листівка з Одеси', detail: 'Сонце, море і двоє нас', symbol: 'waves', seal: 'Літо в Одесі' },
  { id: 'carpathians', shortName: 'Карпати', name: 'Карпатські спогади', detail: 'Два фото. Два маленькі спогади.', symbol: 'mountain', seal: 'Спогади з Карпат' },
  { id: 'seals', shortName: 'Орден тюленів', name: 'Орден великих тюленів', detail: 'Випробування на вміння лежати', symbol: 'moon-star', seal: 'Диванний орден' }
];
const diaryEntries = {
  kitchen: { title: 'П’ятничний нагляд', text: 'Люди знову готували вечерю. Я особисто контролював процес із дивана. Ніхто не подякував.' },
  odesa: { title: 'Морська дипломатія', text: 'Люди знову поїхали кудись без мене. Я перевірив миску. Рівень компенсації незадовільний.' },
  carpathians: { title: 'Велика експедиція', text: 'Вони бачили гори. Я бачив коробку. Досі не визначено, хто відпочив краще.' },
  seals: { title: 'Таємне спостереження', text: 'Двоє тюленів знову лежать. Вочевидь, це їхній спосіб поклоніння мені.' }
};
const defaultState = () => ({ scene: 'cover', introduced: false, seals: [], diary: [], personalStep: 0, personalFeedback: false, puzzleOrder: [4, 0, 5, 2, 1, 3], orderChoices: [], orderAcknowledged: 0, mountainStep: 0, mountainMemoryStep: 0, mountainRevealPending: false, finished: false });
const validScenes = ['cover', 'map', ...chapters.map(chapter => chapter.id), 'echo', 'finale'];
function readState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!stored || typeof stored !== 'object') return defaultState();
    const state = { ...defaultState(), ...stored };
    state.seals = [...new Set(Array.isArray(stored.seals) ? stored.seals.filter(id => chapters.some(chapter => chapter.id === id)) : [])];
    state.diary = [...new Set(Array.isArray(stored.diary) ? stored.diary.filter(id => Object.hasOwn(diaryEntries, id)) : [])];
    for (const key of ['mountainStep', 'mountainMemoryStep']) state[key] = Number.isInteger(stored[key]) ? Math.max(0, Math.min(3, stored[key])) : 0;
    state.mountainRevealPending = stored.mountainRevealPending === true && state.mountainMemoryStep === 3;
    state.personalStep = Number.isInteger(stored.personalStep) ? Math.max(0, Math.min(3, stored.personalStep)) : 0;
    state.personalFeedback = stored.personalFeedback === true && state.personalStep < 3;
    state.puzzleOrder = validPuzzle(stored.puzzleOrder) ? [...stored.puzzleOrder] : defaultState().puzzleOrder;
    state.orderChoices = [];
    if (Array.isArray(stored.orderChoices)) {
      for (const choice of stored.orderChoices.slice(0, 2)) {
        if (!Number.isInteger(choice) || choice < 0 || choice > 2) break;
        state.orderChoices.push(choice);
      }
    }
    state.orderAcknowledged = Number.isInteger(stored.orderAcknowledged) ? Math.max(0, Math.min(state.orderChoices.length, stored.orderAcknowledged)) : 0;
    if (!validScenes.includes(state.scene)) state.scene = 'cover';
    return state;
  } catch { return defaultState(); }
}
let state = readState();
state.scene = 'cover';
let toastTimer;
let storageAvailable = true;
let selectedPiece = null;
let puzzleDrag = null;
let puzzleBusy = false;
const puzzleAnimations = new Set();
let ignorePuzzleClickUntil = 0;
const hintLevels = {};
const game = document.querySelector('#game');
const modal = document.querySelector('#modal');
const modalBody = document.querySelector('#modal-body');
const hintDialog = document.querySelector('#hint-dialog');
let pendingHint = null;
const warmedImages = new Set();
let imageQueue = [];
let warmingImages = false;
function assetUrl(file) { return `${assets}${file}`; }
function startOpening() {
  const opening = document.querySelector('#opening');
  if (!opening) return;
  const shell = document.querySelector('.game-shell');
  const video = opening.querySelector('.opening-video');
  const start = opening.querySelector('.opening-start');
  const caption = opening.querySelector('.opening-caption');
  const progress = opening.querySelector('.opening-progress span');
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let finished = false;
  let watchdog;
  function finish(fromSkip = false) {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog);
    video?.pause();
    opening.classList.add('is-leaving');
    shell.inert = false;
    shell.removeAttribute('aria-hidden');
    document.body.classList.remove('is-opening');
    render();
    setTimeout(() => {
      opening.remove();
      if (fromSkip) game.querySelector('.launch-button')?.focus({ preventScroll: true });
    }, reducedMotion ? 0 : 350);
  }
  function retry() {
    if (finished) return;
    clearTimeout(watchdog);
    video.pause();
    opening.classList.remove('is-playing');
    start.hidden = false;
    start.disabled = false;
    start.textContent = 'Спробувати ще раз';
    caption.classList.remove('sr-only');
    caption.textContent = 'Відео не вдалося відтворити. Спробуй ще раз або пропусти вступ.';
  }
  opening.querySelector('.opening-skip').addEventListener('click', () => finish(true));
  opening.addEventListener('keydown', event => { if (event.key === 'Escape') finish(true); });
  if (!video) { finish(); return; }
  video.addEventListener('playing', () => {
    if (finished) { video.pause(); return; }
    clearTimeout(watchdog);
    opening.classList.add('is-playing');
    start.hidden = true;
    caption.textContent = '';
  });
  video.addEventListener('timeupdate', () => {
    if (!finished && Number.isFinite(video.duration) && video.duration > 0) {
      progress.style.transform = `scaleX(${Math.min(1, video.currentTime / video.duration)})`;
    }
  });
  video.addEventListener('ended', () => finish());
  video.addEventListener('error', retry);
  video.src = assetUrl('opening-birthday-v1.mp4');
  start.addEventListener('click', () => {
    if (finished) return;
    start.disabled = true;
    caption.classList.add('sr-only');
    caption.textContent = 'Завантажуємо запрошення…';
    if (video.error) video.load();
    video.muted = false;
    video.volume = 1;
    watchdog = setTimeout(retry, 20000);
    try { video.play()?.catch(retry); } catch { retry(); }
  });
}
async function warmImages(files) {
  for (const file of files) if (!warmedImages.has(file) && !imageQueue.includes(file)) imageQueue.push(file);
  if (warmingImages) return;
  warmingImages = true;
  while (imageQueue.length) {
    const file = imageQueue.shift();
    const image = new Image();
    image.fetchPriority = 'low';
    image.decoding = 'async';
    const loaded = await new Promise(resolve => {
      image.onload = () => resolve(true);
      image.onerror = () => resolve(false);
      image.src = assetUrl(file);
    });
    if (loaded) warmedImages.add(file);
  }
  warmingImages = false;
}
window.addEventListener('load', () => {
  const next = chapters.find(chapter => !state.seals.includes(chapter.id)) || chapters[0];
  warmImages(['wax-seal.webp', `scene-${next.id}.webp`, 'thor-reward.webp', 'thor-emotions.webp',
    'meme-cats-hug.webp', 'meme-cat-towel.webp', 'meme-thor-stern.webp', 'meme-thor-eyes.webp',
    'scene-kitchen.webp', 'scene-odesa.webp', 'scene-carpathians.webp', 'scene-seals.webp',
    'journal-paper.webp', 'carpathian-hammock.jpg', 'carpathian-toast.jpg', 'carpathian-mystery.jpg', 'odesa.jpg', 'family.jpg', 'thor-drawing.jpg']);
}, { once: true });
// Touch and pointer taps must not leave a keyboard focus frame behind.
document.documentElement.classList.add('pointer-input');
document.addEventListener('pointerdown', () => document.documentElement.classList.add('pointer-input'), { capture: true });
document.addEventListener('keydown', event => {
  if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) document.documentElement.classList.remove('pointer-input');
}, { capture: true });
function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch {
    if (storageAvailable) toast('Браузер не зберігає прогрес. Залиш цю вкладку відкритою до фіналу.');
    storageAvailable = false;
  }
}
function icon(name, className = '') {
  return `<i data-lucide="${name}" class="${className}" aria-hidden="true"></i>`;
}
function paintIcons() {
  window.lucide.createIcons({ attrs: { 'stroke-width': 1.5, 'aria-hidden': 'true' } });
}
function paw() { return icon('paw-print', 'paw-icon'); }
function sealRow(extraClass = '') {
  return `<div class="${extraClass}">${chapters.map(chapter => `<div class="mini-seal ${state.seals.includes(chapter.id) ? 'collected' : ''}" title="${chapter.seal}${state.seals.includes(chapter.id) ? ' — збережено' : ' — ще не збережено'}">${icon(chapter.symbol)}<span class="sr-only">${chapter.seal}${state.seals.includes(chapter.id) ? ', збережено' : ', ще не збережено'}</span></div>`).join('')}</div>`;
}
const sceneArt = {
  kitchen: { image: 'scene-kitchen.webp', x: 20.9, y: 51.4, hint: 'Тор перевіряє не лише вечерю. Придивись до вишивки на кухонному рушнику.', alt: 'Детальна мальована кухня з Тором, посудом і вечерею для двох' },
  odesa: { image: 'scene-odesa.webp', x: 16.4, y: 63, hint: 'Хтось уже обстежив кошик для пікніка. Придивись до його ремінця.', alt: 'Мальований пляж: море, два стакани з синьою та рожевою кришками, кошик і плед' },
  carpathians: { image: 'scene-carpathians.webp', x: 26.8, y: 30, hint: 'Слід залишився серед різьблених квітів на лівій похилій рамі вікна.', alt: 'Мальований будиночок із трикутним вікном на Карпати й сонним Тором' },
  seals: { image: 'scene-seals.webp', x: 76, y: 75.6, hint: 'Навіть книжки служать Ордену. Роздивись закладку, що звисає зі столика.', alt: 'Мальована вітальня: Тор позіхає на дивані серед подушок-тюленів і книжок' }
};
const moods = { kitchen: 'proud', odesa: 'grumpy', carpathians: 'curious', seals: 'sleepy' };
function thorExpression(mood) {
  const labels = { curious: 'Зацікавлений Тор', grumpy: 'Обурений Тор', proud: 'Задоволений Тор', sleepy: 'Сонний Тор' };
  return `<div class="thor-expression mood-${mood}" role="img" aria-label="${labels[mood]}"><img src="${assets}thor-emotions.webp" alt="" draggable="false"></div>`;
}
function secret(id) {
  const art = sceneArt[id];
  const found = state.diary.includes(id);
  return `<button class="hidden-paw ${found ? 'found' : ''} ${hintLevels[id] === 2 ? 'hinted' : ''}" style="left:${art.x}%;top:${art.y}%" data-action="secret" data-value="${id}" aria-label="${found ? 'Перечитати знайдений запис Тора' : 'Знайти таємний слід Тора'}">${found ? icon('check') : ''}</button>`;
}
function scenePicture(id, overlays = '', enlarged = false) {
  const art = sceneArt[id];
  return `<div class="search-stage ${id === 'carpathians' ? 'view-3' : ''}" data-scene-view="${id}"><img src="${assets}${art.image}" alt="${art.alt}" draggable="false" decoding="async">${enlarged ? overlays + (canSearch(id) ? secret(id) : '') : `<button class="scene-open" data-action="inspect" data-value="${id}" aria-label="Збільшити сцену: ${chapters.find(chapter => chapter.id === id).name}"></button>`}</div>`;
}
function hintButton(id) {
  return `<button class="text-button icon-button" data-action="scene-hint" data-value="${id}" aria-label="Підказка до лапки" title="Підказка до лапки">${icon('lightbulb')}</button>`;
}
function canSearch(id) {
  return Object.hasOwn(sceneArt, id) && isUnlocked(id) && (id !== 'odesa' || puzzleSolved()) && (id !== 'carpathians' || (state.mountainMemoryStep === 3 && !state.mountainRevealPending));
}
function sceneTools(id) {
  const found = state.diary.includes(id);
  return `<div class="trace-block"><span class="trace-symbol" aria-hidden="true">${paw()}</span><span class="trace-label">${found ? 'Запис Тора відкрито' : 'Тут сховався запис Тора'}</span><button class="text-button icon-button" data-action="inspect" data-value="${id}" aria-label="Збільшити сцену й роздивитися слід Тора" title="Збільшити сцену">${icon('zoom-in')}</button></div>`;
}
function sceneHint(id) {
  return `<p class="search-hint" data-hint-for="${id}" role="status">${hintLevels[id] === 2 ? 'Слід підсвічено на малюнку. Натисни на нього.' : hintLevels[id] ? sceneArt[id].hint : ''}</p>`;
}
function viewerTools(id = '') {
  return `<div class="viewer-tools"><button class="text-button viewer-zoom" data-action="zoom-scene" aria-pressed="true" aria-label="Показати зображення повністю" title="Показати зображення повністю">${icon('zoom-out')}<span class="viewer-tool-label">Усе зображення</span></button>${id && !state.diary.includes(id) ? hintButton(id) : ''}</div>`;
}
function updateZoomButton(button, zoomed) {
  button.setAttribute('aria-pressed', String(zoomed));
  const label = zoomed ? 'Показати зображення повністю' : 'Збільшити зображення';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML = `${icon(zoomed ? 'zoom-out' : 'zoom-in')}<span class="viewer-tool-label">${zoomed ? 'Усе зображення' : 'Збільшити'}</span>`;
}
function inspectScene(id) {
  if (!canSearch(id)) return;
  openModal('Знайди слід Тора', `<div class="inspect-scroll is-zoomed">${scenePicture(id, '', true)}</div>${viewerTools(id)}${sceneHint(id)}<p class="small-note viewer-note">Гортай збільшений малюнок і натисни на приховану лапку.</p>`, 'scene-inspector');
  modal.dataset.inspectScene = id;
  const viewer = modal.querySelector('.inspect-scroll');
  viewer.scrollLeft = (viewer.scrollWidth - viewer.clientWidth) / 2;
  viewer.scrollTop = (viewer.scrollHeight - viewer.clientHeight) / 2;
}
function openModal(title, body, variant = '') {
  if (hintDialog.open) hintDialog.close();
  delete modal.dataset.inspectScene;
  modal.className = variant;
  modalBody.innerHTML = `<div class="modal-top"><h2 id="modal-title">${title}</h2><button class="close" data-action="close" aria-label="Закрити">${icon('x')}</button></div>${body}`;
  paintIcons();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  modal.querySelector('.close').focus({ preventScroll: true });
}
function toast(message) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const item = document.createElement('div');
  item.className = 'toast';
  item.textContent = message;
  item.setAttribute('role', 'status');
  document.body.append(item);
  toastTimer = setTimeout(() => item.remove(), 4000);
}
function response(message) {
  const target = document.querySelector('#response');
  if (target) target.textContent = message;
  document.querySelector('#live-status').textContent = message;
}
function isUnlocked(id) {
  const index = chapters.findIndex(chapter => chapter.id === id);
  return index === 0 || (index > 0 && state.seals.includes(chapters[index - 1].id));
}
function go(scene) {
  if (!validScenes.includes(scene)) return;
  if (chapters.some(chapter => chapter.id === scene) && !isUnlocked(scene)) return;
  if (['echo', 'finale'].includes(scene) && state.seals.length !== 4) return;
  cancelPuzzleDrag();
  cancelPuzzleMotion();
  selectedPiece = null;
  state.scene = scene;
  save();
  if (hintDialog.open) hintDialog.close();
  if (modal.open) modal.close();
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
  game.focus({ preventScroll: true });
}
function cover() {
  const hasProgress = state.introduced || state.seals.length > 0;
  return `<section class="scene cover launch-screen" aria-labelledby="game-title">
    <div class="launch-atmosphere" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div>
    <div class="launch-copy">
      <div class="launch-invitation">${icon('crown')}<span>Особисто для Насті</span></div>
      <h1 id="game-title">Указ Тора</h1>
      <p>Чотири спогади. Один особливий сюрприз.</p>
    </div>
    <div class="launch-art">
      <div class="launch-portrait">
        <img src="${assets}thor-throne.webp" alt="Тор із рудими вусами та короною на нордичному троні" width="900" height="1200" fetchpriority="high" decoding="async">
      </div>
    </div>
    <div class="launch-actions">
      <button class="primary launch-button" data-action="${hasProgress ? 'resume' : 'start'}">
        ${icon('play')}<span>${hasProgress ? 'Продовжити гру' : 'Почати гру'}</span>
      </button>
      <p class="launch-signoff">За особистим розпорядженням кота</p>
    </div>
  </section>`;
}
function map() {
  const seals = chapters.map(chapter => {
    const earned = state.seals.includes(chapter.id);
    const unlocked = isUnlocked(chapter.id);
    const status = earned ? 'earned' : unlocked ? 'available' : 'locked';
    const statusText = earned ? 'Збережено' : unlocked ? 'Відкрити' : 'Закрито';
    const actionText = earned ? 'відвідати ще раз' : unlocked ? 'почати випробування' : 'ще закрито';
    return `<button class="seal-choice is-${status}" data-action="chapter" data-value="${chapter.id}"
      aria-label="${chapter.name} — ${actionText}" ${unlocked ? '' : 'disabled'}>
      <span class="wax-canvas" aria-hidden="true">
        <img class="wax-texture" src="${assets}wax-seal.webp" alt="" draggable="false">
        <span class="stamp-glyph">${icon(chapter.symbol)}</span>
        ${earned || !unlocked ? `<span class="seal-state-badge">${icon(earned ? 'check' : 'lock-keyhole')}</span>` : ''}
      </span>
      <span class="seal-name">${chapter.shortName}</span>
      <span class="seal-state">${statusText}</span>
    </button>`;
  }).join('');
  return `<section class="scene chapter-map seal-map" aria-labelledby="seal-map-title">
    <aside class="journal-trail-banner">${paw()}<p>${state.diary.length === chapters.length ? 'Усі лапки знайдено — щоденник Тора відкрито повністю.' : 'Шукай лапки Тора у спогадах, щоб прочитати щоденник повністю.'}</p></aside>
    <div class="section-head"><h2 id="seal-map-title">Чотири спогади</h2></div>
    <div class="seal-grid">${seals}</div>
    ${state.seals.length === 4 ? '<div class="map-finale"><button class="primary" data-action="echo">Відкрити останній указ</button></div>' : ''}
  </section>`;
}
function chapterLayout(id, body) {
  const chapter = chapters.find(chapter => chapter.id === id);
  return `<section class="scene chapter-screen illustrated-chapter"><div class="scene-top"><button class="text-button" data-action="map">${icon('map')} Усі спогади</button><span>${chapter.seal}${state.seals.includes(id) ? ' · збережено' : ''}</span></div><div class="play-grid"><div class="art-panel">${scenePicture(id)}${sceneTools(id)}</div><div class="scene-copy">${body}</div></div></section>`;
}
function completeButton(id, ready) {
  const earned = state.seals.includes(id);
  return `<button class="primary" data-action="${earned ? 'map' : 'award'}" data-value="${id}" ${ready || earned ? '' : 'disabled'}>${earned ? 'Повернутися до спогадів' : 'Зберегти спогад'}</button>`;
}
const personalQuiz = [
  { question: 'Що тюлені роблять щоп’ятниці?', choices: ['Вирушають підкорювати нічне місто', 'Романтично наїдаються й лежать', 'Грають у настолки', 'Живуть за суворим спортивним розкладом'], answer: 1, reply: 'Традиції потрібно поважати. Особливо лежачі.' },
  { question: 'Яка кінокомбінація дала початок нашим стосункам?', choices: ['Шрек × «Форсаж»', 'Вінні-Пух × «Матриця»', 'Карлсон × «Бійцівський клуб»', 'Том і Джеррі × «Термінатор»'], answer: 2, reply: 'Карлсон знає перше правило. А я знаю, що з цього почалася ваша історія.' },
  { type: 'stickers', question: 'Який мем ми надсилаємо одне одному найчастіше?', choices: [
    { file: 'meme-cat-towel.webp', alt: 'Котик у рушнику з написом «Нибриши»', position: '50% 50%' },
    { file: 'meme-cats-hug.webp', alt: 'Рудий котик стискає іншого котика в обіймах', position: '50% 50%' },
    { file: 'meme-thor-stern.webp', alt: 'Тор із суворим поглядом', position: '50% 15%' },
    { file: 'meme-thor-eyes.webp', alt: 'Тор із великими круглими очима', position: '50% 35%' }
  ], answer: 1, reply: 'Мем упізнано. Подібні обійми зі мною не практикувати.' }

];
function personalChoices(question) {
  return `<div class="choice-list ${question.type === 'stickers' ? 'sticker-choices' : ''}">${question.choices.map((choice, index) => question.type === 'stickers'
    ? `<button class="choice sticker-choice" data-action="personal-answer" data-value="${index}" aria-label="${choice.alt}"><img src="${assetUrl(choice.file)}" alt="" width="224" height="224" style="object-position:${choice.position}" draggable="false" decoding="async"></button>`
    : `<button class="choice" data-action="personal-answer" data-value="${index}">${choice}</button>`).join('')}</div><p class="response" id="response" role="status"></p>`;
}
function kitchen() {
  const question = personalQuiz[state.personalStep];
  const stats = question?.type === 'stickers' && state.personalFeedback
    ? `<figure class="sticker-result"><img src="${assetUrl(question.choices[question.answer].file)}" alt="Ваш мем із двома котиками" width="615" height="614"><figcaption><strong>56 надсилань</strong><span>Ти — 36 · Андрій — 20</span></figcaption></figure>` : '';
  const body = question
    ? `<p class="step-counter">Питання ${state.personalStep + 1} / ${personalQuiz.length}</p><h3>${question.question}</h3>${state.personalFeedback ? `${stats}<div class="thor-reply">${thorExpression('proud')}<p>«${question.reply}»<span class="speaker">Тор</span></p></div><button class="primary" data-action="personal-next">${state.personalStep === personalQuiz.length - 1 ? 'Завершити квіз' : 'Наступне питання'}</button>` : personalChoices(question)}`
    : `<div class="memory-result">${icon('check')} Своїх упізнано</div><p>І п’ятничні традиції, і початок вашої історії, і улюблений мем — на місці.</p><p class="response">«Пам’ять перевірено. Тепер можна лежати». — Тор</p>${completeButton('kitchen', true)}<button class="text-button replay-memory" data-action="personal-replay">${icon('rotate-ccw')} Пройти квіз ще раз</button>`;
  return chapterLayout('kitchen', `<div class="activity personal-quiz">${body}</div>`);
}
function validPuzzle(order) {
  return Array.isArray(order) && order.length === 6 && new Set(order).size === 6 && order.every(piece => Number.isInteger(piece) && piece >= 0 && piece < 6);
}
function puzzleSolved() { return state.puzzleOrder.every((piece, index) => piece === index); }
function memoryButton(id, ready) {
  return ready ? `<button class="text-button memory-button" data-action="memory" data-value="${id}">${icon('image')} Відкрити справжнє фото</button>` : '';
}
function puzzleBoard() {
  return `<div class="postcard-puzzle" role="group" aria-label="Пазл листівки: шість фрагментів" aria-describedby="puzzle-help">${state.puzzleOrder.map((piece, index) => `<button class="puzzle-piece ${selectedPiece === index ? 'is-selected' : ''}" data-action="puzzle-select" data-piece="${piece}" data-value="${index}" style="--piece-x:${piece % 3 * 50}%;--piece-y:${Math.floor(piece / 3) * 100}%;background-image:url('${assetUrl('scene-odesa.webp')}')" aria-label="Фрагмент ${piece + 1}, місце ${index + 1}" aria-pressed="${selectedPiece === index}" aria-describedby="puzzle-help"><span class="piece-position" aria-hidden="true">${index + 1}</span><span class="piece-selected" aria-hidden="true">${icon('move')}</span></button>`).join('')}</div>`;
}
function odesaActivity(solved = puzzleSolved()) {
  return solved ? `<div class="play-grid"><div class="art-panel">${scenePicture('odesa')}${sceneTools('odesa')}</div><div class="scene-copy"><div class="memory-result">${icon('check')} Листівку зібрано</div><p class="response">«Ви, море, два стакани… А мене в багаж не взяли». — Тор</p>${completeButton('odesa', true)}${memoryButton('odesa', true)}<button class="text-button replay-memory" data-action="puzzle-replay">${icon('rotate-ccw')} Зібрати ще раз</button></div></div>` : `<p id="puzzle-help" class="scene-description">Перетягни фрагмент на інший, щоб поміняти їх місцями. Або натисни на два фрагменти по черзі.</p>${puzzleBoard()}<p class="puzzle-status" role="status">${selectedPiece === null ? 'Шість фрагментів. Один ваш спогад.' : `Вибрано місце ${selectedPiece + 1}. Натисни на інший фрагмент.`}</p>`;
}
function odesa() {
  return `<section class="scene chapter-screen illustrated-chapter odesa-puzzle"><div class="scene-top"><button class="text-button" data-action="map">${icon('map')} Усі спогади</button><span>Літо в Одесі</span></div><h2>Листівка з Одеси</h2><div class="odesa-activity">${odesaActivity()}</div></section>`;
}
function refreshOdesaActivity() {
  const activity = game.querySelector('.odesa-activity');
  if (!activity) return;
  activity.innerHTML = odesaActivity();
  paintIcons();
}
const mountainPhotos = {
  rest: { file: 'carpathian-hammock.jpg', width: 1280, height: 710, alt: 'Відпочинок у гамаку на терасі з видом на Карпати' },
  toast: { file: 'carpathian-toast.jpg', width: 1280, height: 735, alt: 'Попередній кадр: напій із банки в гамаку на терасі' },
  mystery: { file: 'carpathian-mystery.jpg', width: 1280, height: 720, alt: 'Осінні гори й дерев’яна огорожа на передньому плані' }
};
function mountainPhoto(step, enlarged = false) {
  const photo = mountainPhotos[step === 0 ? 'rest' : step === 1 ? 'toast' : 'mystery'];
  return `<div class="memory-photo-stage" style="aspect-ratio:${photo.width}/${photo.height}"><img src="${assets}${photo.file}" alt="${step === 3 ? 'Коська стоїть біля дерев’яної огорожі на тлі осінніх Карпат' : photo.alt}" draggable="false">${step === 2 ? '<div class="mystery-cover" role="img" aria-label="Постать приховано. Вгадай, хто тут."><span class="mystery-mark" aria-hidden="true">?</span><span class="mystery-caption" aria-hidden="true">Хто тут?</span></div>' : ''}${enlarged ? '' : '<button class="photo-open" data-action="mountain-photo" aria-label="Збільшити фотоспогад"></button>'}</div>`;
}
function enlargeMountainPhoto() {
  const photo = mountainPhotos[state.mountainMemoryStep === 0 ? 'rest' : state.mountainMemoryStep === 1 ? 'toast' : 'mystery'];
  openModal('Фотоспогад із Карпат', `<div class="inspect-scroll is-zoomed" style="--image-ratio:${photo.width / photo.height}">${mountainPhoto(state.mountainMemoryStep, true)}</div>${viewerTools()}<p class="small-note viewer-note">Гортай фото, щоб роздивитися деталі.</p>`, 'scene-inspector');
  const viewer = modal.querySelector('.inspect-scroll');
  viewer.scrollLeft = (viewer.scrollWidth - viewer.clientWidth) / 2;
  viewer.scrollTop = (viewer.scrollHeight - viewer.clientHeight) / 2;
}
function carpathians() {
  const step = state.mountainMemoryStep;
  const revealing = step === 3 && state.mountainRevealPending;
  const question = step === 0
    ? { title: 'Що було до гамака?', text: 'Що ти робила перед тим, як отак зручно влягтися?', choices: [['barbecue', 'Їла шашлик'], ['beer', 'Пила пиво'], ['mushrooms', 'Збирала гриби'], ['vikings', 'Дивилась «Вікінгів»']] }
    : { title: 'Хто сховався на фото?', text: 'Гори впізнати легко. А хто стоїть перед ними?', choices: [['koska', 'Коська'], ['kotka', 'Котька'], ['cow', 'Коровка'], ['flag', 'Прапор України']] };
  const questionContent = `<p class="step-counter">Фотоспогад ${step === 0 ? 1 : 2} / 2</p><h2>${question.title}</h2><p class="scene-description">${question.text}</p><div class="choice-list memory-answers">${question.choices.map(([value, title]) => `<button class="choice" data-action="mountain-answer" data-value="${value}">${title}</button>`).join('')}</div><p class="response" id="response" role="status"></p>`;
  const content = step === 1
    ? `<div class="memory-result">${icon('check')}<span>Перший спогад відновлено</span></div><h2>Спочатку — пиво.</h2><p class="scene-description">А вже потім — заслужений відпочинок у гамаку. Ось і фотодоказ.</p><p class="response">«До лежання треба підготуватися. Тут я погоджуюсь». — Тор</p><button class="primary" data-action="mountain-next">Наступний фотоспогад</button>`
    : revealing
      ? `<div class="memory-result">${icon('check')}<span>Правильно!</span></div><h2>Звісно, це Коська.</h2><button class="primary" data-action="mountain-reveal-next">Продовжити</button>`
    : step === 3
      ? `<div class="memory-result">${icon('check')}<span>Обидва спогади відновлено</span></div><h2>Коську впізнано.</h2><p class="scene-description">Карпати впізнано. Головну героїню теж.</p><button class="text-button memory-button" data-action="mountain-photo">${icon('image')} Подивитися фото без маски</button><p class="response">«Хоч мене й не взяли, перевірку проведено особисто». — Тор</p>${completeButton('carpathians', true)}<button class="text-button replay-memory" data-action="mountain-replay">${icon('rotate-ccw')} Згадати ще раз</button>`
      : questionContent;
  const artwork = step === 3 && !revealing
    ? `${scenePicture('carpathians')}${sceneTools('carpathians')}`
    : `${mountainPhoto(step)}<div class="scene-tools"><button class="text-button icon-button" data-action="mountain-photo" aria-label="Збільшити фото" title="Збільшити фото">${icon('zoom-in')}</button></div>`;
  return `<section class="scene chapter-screen illustrated-chapter mountain-memories"><div class="scene-top"><button class="text-button" data-action="map">${icon('map')} Усі спогади</button><span>Карпатські спогади</span></div><div class="play-grid"><div class="art-panel">${artwork}</div><div class="scene-copy">${content}</div></div></section>`;
}
const initiation = [
  { question: 'У королівстві залишився один плед. Твоє рішення?', choices: [
    ['Поділитися зі своїм тюленем', 'Дипломатично. Якщо мені теж залишиться куточок.'],
    ['Загорнутися разом із Тором', 'Нарешті рішення, гідне державної нагороди.'],
    ['Покликати Фібі — нехай розсудить', 'Фібі вже забрала плед. Засідання завершено.']
  ] },
  { question: 'Що входить до обов’язків почесного тюленя?', choices: [
    ['Обіймати другого тюленя', 'Затверджено. Виконувати щодня, без вихідних.'],
    ['Забезпечувати запас смаколиків', 'Стратегічно мислиш. Мої смаколики — окремим рядком.'],
    ['Особисто перевіряти зручність дивана', 'Складна служба. Можу допомогти з перевіркою.']
  ] }
];
function seals() {
  const stage = state.orderChoices.length;
  const pending = stage > 0 && state.orderAcknowledged < stage;
  const question = initiation[stage];
  const previous = initiation[stage - 1];
  const content = pending
    ? `<div class="thor-reply">${thorExpression('sleepy')}<p>«${previous.choices[state.orderChoices[stage - 1]][1]}»<span class="speaker">Верховний Тор</span></p></div><button class="primary" data-action="order-next">${stage === initiation.length ? 'Прийняти посвяту' : 'Продовжити посвяту'}</button>`
    : question
      ? `<p class="step-counter">Посвята ${stage + 1} / ${initiation.length}</p><h3>${question.question}</h3><div class="choice-list">${question.choices.map(([choice], index) => `<button class="choice" data-action="order-answer" data-value="${index}">${choice}</button>`).join('')}</div><p class="small-note">Тут немає неправильних відповідей. Є твій спосіб бути тюленем.</p>`
      : `<div class="dialogue"><span class="speaker">Наказ Верховного Тора</span><p>Присвоїти почесне звання «Великий Тюлень Першого Ступеня». Право на плед і позіхання підтверджено.</p></div><p class="response">Посвяту завершено. Можна пишатися лежачи.</p>${completeButton('seals', true)}`;
  return chapterLayout('seals', `<h2>Орден великих тюленів</h2><div class="activity">${content}</div>`);
}
function echo() {
  return `<section class="scene echo">${sealRow('gate-seals')}<div class="small-heading" style="justify-content:center">Чотири спогади збережено</div><h2>Останній указ</h2><div class="royal-decree">Випробування пройдено.<br>Статус великого тюленя підтверджено.<br>Право на особливий день народження — беззаперечне.</div><p>«Мою частину пригоди на сьогодні з тобою завершено.<br>А тепер Андрій хоче сказати тобі дещо особисте».<br><span class="speaker" style="margin-top:12px">Верховний Тор</span></p><button class="primary" data-action="finale">Відкрити послання</button></section>`;
}
function finale() {
  return `<section class="scene finale"><div class="finale-grid"><div><div class="small-heading">Тепер від мене</div><h2>З днем народження,<br>мій тюленю.</h2><p>За всіма цими котячими указами ховається проста річ. Ці спогади — лише частина нашої з тобою історії, яку ми несемо разом. Мені неймовірно добре з тобою — біля моря, у горах, на кухні й коли ми просто лежимо поруч.</p><p>Хочу, щоб попереду в нас було ще багато таких моментів. І щоб у тебе завжди були причини усміхатися.</p><p class="signature">Люблю. Цілую. Обіймаю. Твій тюлень.</p><div class="finale-actions"><button class="secondary" data-action="map">Повернутися до спогадів</button><button class="secondary" data-action="journal">Щоденник Тора · ${state.diary.length} / 4</button></div></div><div class="family-photo"><img src="${assets}family.jpg" alt="Андрій, його дівчина, Тор і Фібі разом"></div></div></section>`;
}
const screens = { cover, map, kitchen, odesa, carpathians, seals, echo, finale };
function render() {
  document.querySelector('.game-shell').classList.toggle('is-cover', state.scene === 'cover');
  game.innerHTML = screens[state.scene]();
  game.dataset.scene = state.scene;
  paintIcons();
  document.querySelector('#seal-count').textContent = `${state.seals.length} / 4`;
  document.querySelector('.nav-seals').setAttribute('aria-label', `Спогади — ${state.seals.length} із 4. Відкрити карту спогадів`);
  document.querySelector('#memory-progress-fill').style.width = `${state.seals.length / chapters.length * 100}%`;
  document.querySelector('#diary-count').textContent = state.diary.length;
  const labels = { cover: 'Особисте запрошення', map: 'Чотири ваші спогади', echo: 'Останній указ', finale: 'Трохи нашої історії' };
  document.querySelector('#chapter-label').textContent = labels[state.scene] || chapters.find(chapter => chapter.id === state.scene).name;
}
const rewardQuotes = {
  kitchen: 'Пам’ятаєш. Уже непогано для людини. Печатку дозволяю забрати.',
  odesa: 'Шість шматочків склала. Я б упорався швидше, але в мене лапи.',
  carpathians: 'Гори впізнала, себе теж. Планку я, звісно, поставив поблажливу.',
  seals: 'До Ордену прийнято. Диван можете займати. Моє місце не чіпати.'
};
function award(id) {
  const completed = { kitchen: state.personalStep === personalQuiz.length, odesa: puzzleSolved(), carpathians: state.mountainMemoryStep === 3 && !state.mountainRevealPending, seals: state.orderChoices.length === initiation.length && state.orderAcknowledged === initiation.length };
  if (!completed[id]) return;
  if (state.seals.includes(id)) return go('map');
  state.seals.push(id);
  save();
  render();
  const chapter = chapters.find(chapter => chapter.id === id);
  openModal('Тор схвалює!', `<div class="seal-award"><div class="thor-reward"><img src="${assets}thor-reward.webp" alt="Задоволений Тор підносить тобі воскову печатку" width="1254" height="1254" draggable="false"><span class="reward-glyph" aria-hidden="true">${icon(chapter.symbol)}</span></div><p class="reward-status">${icon('check')} Спогад збережено · ${state.seals.length} / 4</p><h2>${chapter.seal}</h2><p class="reward-message">«${rewardQuotes[id]}» — Тор</p><button class="primary" data-action="${state.seals.length === 4 ? 'echo' : 'map'}">${state.seals.length === 4 ? 'До останнього указу' : 'Продовжити пригоду'}</button></div>`, 'reward-modal');
}
function journal(pageId = state.diary[0] || chapters[0].id) {
  const unlocked = state.diary.length === chapters.length;
  const pages = unlocked ? [...chapters, { id: 'portrait', shortName: 'Автопортрет', symbol: 'image' }] : chapters;
  const index = pages.findIndex(page => page.id === pageId);
  if (index < 0) return;
  const portrait = pageId === 'portrait';
  const chapter = pages[index];
  const found = portrait || state.diary.includes(pageId);
  const entry = diaryEntries[pageId];
  const content = portrait
    ? `<p class="journal-entry-label">Особливо секретна сторінка</p><h3 id="journal-entry-title">Офіційний автопортрет</h3><figure class="journal-self-portrait"><img src="${assets}thor-drawing.jpg" alt="Олівцевий автопортрет Тора з кумедними вусами й висунутим язиком" draggable="false"></figure><p class="journal-entry-text journal-portrait-caption">«Схожість бездоганна. Фібі сказала, що ні, але її думку не запитували».</p><p class="portrait-signature">Автор і модель — Тор</p>`
    : `<p class="journal-entry-label">${found ? 'Із особистих спостережень' : 'Таємниця ще попереду'}</p><h3 id="journal-entry-title">${found ? entry.title : 'Тут буде мій запис'}</h3><p class="journal-entry-text">${found ? entry.text : `Я залишив його в главі «${chapter.name}». Знайди мій слід у збільшеній сцені.`}</p>${found ? `<div class="journal-signature"><span>Особисто засвідчив.<br><em>Тор</em></span>${thorExpression(moods[pageId])}</div>` : `<div class="journal-missing-mark" aria-hidden="true">${paw()}</div><button class="journal-search" data-action="journal-search" data-value="${pageId}">${icon(canSearch(pageId) ? 'search' : 'arrow-right')} ${canSearch(pageId) ? 'Шукати слід' : isUnlocked(pageId) ? (pageId === 'odesa' ? 'Спочатку зібрати листівку' : 'Спочатку відновити фотоспогади') : 'Спочатку відкрити спогад'}</button>`}`;
  openModal('Щоденник Тора', `<p class="journal-explainer">Знайди лапку у збільшеній сцені — відкриєш мій запис. Це необов’язкові секрети.</p><p class="journal-count">Знайдено записів ${state.diary.length} / 4${unlocked ? ' · секретну сторінку відкрито' : ''}</p><nav class="journal-tabs" aria-label="Сторінки щоденника">${pages.map(item => `<button class="journal-tab ${item.id === pageId ? 'is-current' : ''} ${item.id === 'portrait' || state.diary.includes(item.id) ? 'is-found' : ''}" data-action="journal-page" data-value="${item.id}" aria-label="${item.shortName}: ${item.id === 'portrait' || state.diary.includes(item.id) ? 'запис знайдено' : 'запис приховано'}" ${item.id === pageId ? 'aria-current="page"' : ''} title="${item.shortName}">${icon(item.symbol)}${item.id === 'portrait' || state.diary.includes(item.id) ? '<span class="tab-dot" aria-hidden="true"></span>' : ''}</button>`).join('')}</nav><article class="journal-book ${found ? 'is-found' : 'is-missing'} ${portrait ? 'is-portrait' : ''}" aria-labelledby="journal-entry-title"><div class="journal-leaf">${content}<p class="journal-page-number">Сторінка ${index + 1} / ${pages.length}</p></div></article><div class="journal-pagination"><button class="text-button" data-action="journal-page" data-value="${pages[index - 1]?.id || ''}" ${index === 0 ? 'disabled' : ''}>Попередня</button><button class="text-button" data-action="journal-page" data-value="${pages[index + 1]?.id || ''}" ${index === pages.length - 1 ? 'disabled' : ''}>Наступна</button></div>${unlocked && !portrait ? '<button class="text-button journal-bonus" data-action="journal-page" data-value="portrait">Відкрити секретний автопортрет</button>' : ''}`, 'journal-modal');
}
function requestHint(id) {
  if (!canSearch(id) || state.diary.includes(id)) return;
  if (!modal.open || modal.dataset.inspectScene !== id) inspectScene(id);
  pendingHint = id;
  hintDialog.querySelector('.hint-portrait').src = assetUrl('thor-drawing.jpg');
  document.querySelector('#hint-description').textContent = hintLevels[id]
    ? 'Тор підсвітить місце, де сховав лапку.'
    : '«Я ж бачу, що ти майже знайшла». — Тор';
  hintDialog.showModal();
  hintDialog.querySelector('[data-action="hint-cancel"]').focus({ preventScroll: true });
}
function revealHint(id) {
  if (!Object.hasOwn(sceneArt, id)) return;
  hintLevels[id] = Math.min(2, (hintLevels[id] || 0) + 1);
  if (!modal.querySelector('.inspect-scroll').classList.contains('is-zoomed')) {
    modal.querySelector('.inspect-scroll').classList.add('is-zoomed');
    const zoomButton = modal.querySelector('[data-action="zoom-scene"]');
    updateZoomButton(zoomButton, true);
  }
  modal.querySelector('[data-hint-for]').textContent = hintLevels[id] === 2 ? 'Слід підсвічено. Натисни на нього.' : sceneArt[id].hint;
  const target = modal.querySelector('.hidden-paw');
  target.classList.toggle('hinted', hintLevels[id] === 2);
  if (hintLevels[id] === 2) {
    const viewer = modal.querySelector('.inspect-scroll');
    viewer.scrollLeft = target.offsetLeft - viewer.clientWidth / 2;
    viewer.scrollTop = target.offsetTop - viewer.clientHeight / 2;
  }
  paintIcons();
}
function settings() {
  openModal('Налаштування пригоди', `<p class="modal-copy">${storageAvailable ? 'Прогрес зберігається автоматично в цьому браузері. Можна закрити вкладку й повернутися пізніше.' : 'Браузер заборонив збереження. Прогрес доступний, поки ця вкладка відкрита.'}</p><div class="settings-actions"><button class="secondary" data-action="close">Повернутися до гри</button><button class="secondary danger" data-action="reset-confirm">Почати пригоду заново</button></div>`);
}
function focusActivity() {
  const target = document.querySelector('.activity h3, .activity .memory-result, .activity .dialogue');
  if (target) { target.tabIndex = -1; target.classList.add('activity-focus'); target.focus(); }
}
function setPuzzleSelection(index) {
  selectedPiece = index;
  game.querySelectorAll('.puzzle-piece').forEach(piece => {
    const selected = Number(piece.dataset.value) === index;
    piece.classList.toggle('is-selected', selected);
    piece.setAttribute('aria-pressed', String(selected));
  });
  const status = game.querySelector('.puzzle-status');
  if (status) status.textContent = index === null ? 'Шість фрагментів. Один ваш спогад.' : `Вибрано місце ${index + 1}. Натисни на інший фрагмент.`;
}
function animatePuzzle(element, frames, duration = 240) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !element.animate) return Promise.resolve();
  const animation = element.animate(frames, { duration, easing: 'cubic-bezier(.22,.8,.25,1)' });
  puzzleAnimations.add(animation);
  return animation.finished.catch(() => {}).finally(() => puzzleAnimations.delete(animation));
}
function cancelPuzzleMotion() {
  for (const animation of puzzleAnimations) animation.cancel();
  puzzleAnimations.clear();
  puzzleBusy = false;
}
async function swapPieces(from, to, drag = null) {
  if (puzzleBusy || state.scene !== 'odesa' || puzzleSolved() || ![from, to].every(index => Number.isInteger(index) && index >= 0 && index < 6) || from === to) return;
  const board = game.querySelector('.postcard-puzzle');
  if (!board) return;
  const pieces = [...board.querySelectorAll('.puzzle-piece')];
  const first = pieces[from], second = pieces[to];
  const firstRect = drag?.ghost?.getBoundingClientRect() || first.getBoundingClientRect();
  const secondRect = second.getBoundingClientRect();
  puzzleBusy = true;
  setPuzzleSelection(null);
  board.setAttribute('aria-busy', 'true');
  [state.puzzleOrder[from], state.puzzleOrder[to]] = [state.puzzleOrder[to], state.puzzleOrder[from]];
  [pieces[from], pieces[to]] = [pieces[to], pieces[from]];
  // Move the existing nodes. Recreating the scene here restarts its entrance animation.
  board.append(...pieces);
  pieces.forEach((piece, index) => {
    piece.dataset.value = String(index);
    piece.setAttribute('aria-label', `Фрагмент ${Number(piece.dataset.piece) + 1}, місце ${index + 1}`);
    piece.querySelector('.piece-position').textContent = index + 1;
  });
  save();
  const destination = first.getBoundingClientRect();
  const displaced = second.getBoundingClientRect();
  first.classList.remove('is-dragging');
  first.classList.add('is-settling');
  second.classList.add('is-settling');
  const motion = Promise.all([
    animatePuzzle(first, [{ transform: `translate3d(${firstRect.left - destination.left}px,${firstRect.top - destination.top}px,0)` }, { transform: 'translate3d(0,0,0)' }]),
    animatePuzzle(second, [{ transform: `translate3d(${secondRect.left - displaced.left}px,${secondRect.top - displaced.top}px,0)` }, { transform: 'translate3d(0,0,0)' }])
  ]);
  drag?.ghost?.remove();
  const status = game.querySelector('.puzzle-status');
  if (status) status.textContent = 'Міняю фрагменти місцями…';
  try {
    await motion;
    if (state.scene !== 'odesa' || !board.isConnected) return;
    const message = puzzleSolved() ? 'Листівку зібрано!' : `Фрагменти на місцях ${from + 1} і ${to + 1} помінялися.`;
    document.querySelector('#live-status').textContent = message;
    if (puzzleSolved()) {
      refreshOdesaActivity();
      const activity = game.querySelector('.odesa-activity');
      await animatePuzzle(activity, [{ opacity: .8 }, { opacity: 1 }], 180);
      if (activity.isConnected) activity.querySelector('.primary')?.focus({ preventScroll: true });
    } else {
      if (status) status.textContent = message;
      first.focus({ preventScroll: true });
    }
  } finally {
    first.classList.remove('is-settling'); second.classList.remove('is-settling');
    board.removeAttribute('aria-busy');
    puzzleBusy = false;
  }
}
function positionPuzzleGhost(drag, x, y) {
  drag.x = x; drag.y = y;
  if (drag.ghost) drag.ghost.style.transform = `translate3d(${x - drag.startX}px,${y - drag.startY}px,0)`;
}
function detachPuzzleDrag() {
  const drag = puzzleDrag;
  if (!drag) return null;
  puzzleDrag = null;
  if (drag.frame) cancelAnimationFrame(drag.frame);
  if (drag.source.hasPointerCapture?.(drag.pointerId)) drag.source.releasePointerCapture(drag.pointerId);
  drag.board.querySelectorAll('.is-drop-target').forEach(piece => piece.classList.remove('is-drop-target'));
  return drag;
}
function cancelPuzzleDrag() {
  const drag = detachPuzzleDrag();
  drag?.ghost?.remove();
  drag?.source.classList.remove('is-dragging');
}
async function returnPuzzlePiece(drag) {
  if (!drag?.ghost) return;
  puzzleBusy = true;
  const destination = drag.source.getBoundingClientRect();
  try {
    await animatePuzzle(drag.ghost, [{ transform: drag.ghost.style.transform }, { transform: `translate3d(${destination.left - drag.rect.left}px,${destination.top - drag.rect.top}px,0)` }], 200);
  } finally {
    drag.ghost.remove();
    drag.source.classList.remove('is-dragging');
    puzzleBusy = false;
  }
}
document.addEventListener('pointerdown', event => {
  const source = event.target.closest('.puzzle-piece');
  const board = source?.closest('.postcard-puzzle');
  if (!board || event.button !== 0 || modal.open || puzzleBusy || puzzleDrag || state.scene !== 'odesa' || puzzleSolved()) return;
  puzzleDrag = { source, board, from: Number(source.dataset.value), to: null, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, rect: source.getBoundingClientRect(), pointerId: event.pointerId, moved: false, frame: null };
  source.setPointerCapture(event.pointerId);
});
document.addEventListener('pointermove', event => {
  const drag = puzzleDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 8) return;
  event.preventDefault();
  if (!drag.moved) {
    drag.moved = true;
    setPuzzleSelection(null);
    drag.ghost = drag.source.cloneNode(true);
    drag.ghost.className = 'puzzle-piece puzzle-drag-ghost';
    drag.ghost.removeAttribute('data-action');
    drag.ghost.setAttribute('aria-hidden', 'true');
    drag.ghost.tabIndex = -1;
    Object.assign(drag.ghost.style, { left: `${drag.rect.left}px`, top: `${drag.rect.top}px`, width: `${drag.rect.width}px`, height: `${drag.rect.height}px` });
    document.body.append(drag.ghost);
    drag.source.classList.add('is-dragging');
  }
  drag.x = event.clientX; drag.y = event.clientY;
  if (!drag.frame) drag.frame = requestAnimationFrame(() => { drag.frame = null; positionPuzzleGhost(drag, drag.x, drag.y); });
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.puzzle-piece');
  drag.to = target?.closest('.postcard-puzzle') === drag.board ? Number(target.dataset.value) : null;
  drag.board.querySelectorAll('.puzzle-piece').forEach(piece => piece.classList.toggle('is-drop-target', Number(piece.dataset.value) === drag.to && drag.to !== drag.from));
}, { passive: false });
document.addEventListener('pointerup', event => {
  if (!puzzleDrag || puzzleDrag.pointerId !== event.pointerId) return;
  if (puzzleDrag.moved) positionPuzzleGhost(puzzleDrag, event.clientX, event.clientY);
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.puzzle-piece');
  const drag = detachPuzzleDrag();
  if (!drag.moved) return;
  ignorePuzzleClickUntil = Date.now() + 300;
  const to = target?.closest('.postcard-puzzle') === drag.board ? Number(target.dataset.value) : null;
  if (to !== null && to !== drag.from) void swapPieces(drag.from, to, drag);
  else void returnPuzzlePiece(drag);
});
document.addEventListener('pointercancel', event => {
  if (!puzzleDrag || puzzleDrag.pointerId !== event.pointerId) return;
  const drag = detachPuzzleDrag();
  if (drag?.moved) { ignorePuzzleClickUntil = Date.now() + 300; void returnPuzzlePiece(drag); }
});
document.addEventListener('lostpointercapture', event => {
  if (puzzleDrag?.pointerId === event.pointerId) cancelPuzzleDrag();
});
window.addEventListener('resize', cancelPuzzleDrag);
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const { action, value } = button.dataset;
  switch (action) {
    case 'home': go('cover'); break;
    case 'start': state.introduced = true; go('map'); break;
    case 'resume': go(state.finished ? 'finale' : 'map'); break;
    case 'map': state.introduced = true; go('map'); break;
    case 'chapter': go(value); break;
    case 'close': modal.close(); break;
    case 'journal': journal(); break;
    case 'journal-page': journal(value); break;
    case 'settings': settings(); break;
    case 'personal-answer': {
      if (state.scene !== 'kitchen' || state.personalFeedback) break;
      const question = personalQuiz[state.personalStep];
      if (!question || !question.choices[Number(value)]) break;
      if (Number(value) !== question.answer) {
        button.classList.add('is-wrong');
        response('«Щось не сходиться. Пригадай ще раз — я нікуди не поспішаю». — Тор');
        break;
      }
      state.personalFeedback = true; save(); render();
      document.querySelector('.personal-quiz .primary')?.focus({ preventScroll: true });
      break;
    }
    case 'personal-next':
      if (state.scene !== 'kitchen' || !state.personalFeedback) break;
      state.personalStep++; state.personalFeedback = false; save(); render(); focusActivity(); break;
    case 'personal-replay':
      if (state.scene !== 'kitchen') break;
      state.personalStep = 0; state.personalFeedback = false; go('kitchen'); break;
    case 'puzzle-select': {
      if (state.scene !== 'odesa' || puzzleSolved() || puzzleBusy || Date.now() < ignorePuzzleClickUntil) break;
      const index = Number(value);
      if (!Number.isInteger(index) || index < 0 || index >= 6) break;
      if (selectedPiece !== null && selectedPiece !== index) { swapPieces(selectedPiece, index); break; }
      setPuzzleSelection(selectedPiece === index ? null : index);
      button.focus({ preventScroll: true }); break;
    }
    case 'puzzle-replay':
      if (state.scene !== 'odesa') break;
      cancelPuzzleDrag(); cancelPuzzleMotion();
      state.puzzleOrder = defaultState().puzzleOrder; selectedPiece = null; save(); refreshOdesaActivity(); break;
    case 'journal-search':
      if (canSearch(value)) { go(value); inspectScene(value); }
      else if (isUnlocked(value)) go(value);
      else { go('map'); toast('Спочатку збережи попередній спогад.'); }
      break;
    case 'mountain-answer': {
      if (state.scene !== 'carpathians' || ![0, 2].includes(state.mountainMemoryStep)) break;
      const correct = state.mountainMemoryStep === 0 ? 'beer' : 'koska';
      document.querySelectorAll('[data-action="mountain-answer"]').forEach(item => item.classList.remove('is-wrong'));
      if (value !== correct) {
        button.classList.add('is-wrong');
        response(state.mountainMemoryStep === 0 ? '«Перевір фотопам’ять. Шашлик почекає». — Тор' : '«Підозрюваних четверо. Придивись до спогаду ще раз». — Тор');
        break;
      }
      state.mountainMemoryStep++;
      state.mountainRevealPending = state.mountainMemoryStep === 3;
      go('carpathians');
      break;
    }
    case 'mountain-next':
      if (state.scene !== 'carpathians' || state.mountainMemoryStep !== 1) break;
      state.mountainMemoryStep = 2;
      go('carpathians');
      break;
    case 'mountain-reveal-next':
      if (state.scene !== 'carpathians' || state.mountainMemoryStep !== 3 || !state.mountainRevealPending) break;
      state.mountainRevealPending = false;
      go('carpathians');
      break;
    case 'mountain-photo': if (state.scene === 'carpathians') enlargeMountainPhoto(); break;
    case 'mountain-replay':
      if (state.scene !== 'carpathians' || state.mountainMemoryStep !== 3) break;
      state.mountainMemoryStep = 0;
      state.mountainRevealPending = false;
      go('carpathians');
      break;
    case 'order-answer': {
      const stage = state.orderChoices.length;
      const choice = Number(value);
      if (state.scene !== 'seals' || state.orderAcknowledged !== stage || !initiation[stage]?.choices[choice]) break;
      state.orderChoices.push(choice); save(); render();
      document.querySelector('[data-action="order-next"]')?.focus({ preventScroll: true });
      break;
    }
    case 'order-next':
      if (state.scene !== 'seals') break;
      state.orderAcknowledged = state.orderChoices.length; save(); render(); focusActivity(); break;
    case 'award': award(value); break;
    case 'secret':
      if (!canSearch(value) || !modal.open || modal.dataset.inspectScene !== value || !button.closest('.inspect-scroll.is-zoomed')) break;
      if (!state.diary.includes(value)) { state.diary.push(value); save(); render(); }
      journal(value);
      break;
    case 'inspect': inspectScene(value); break;
    case 'zoom-scene': {
      const zoomed = modal.querySelector('.inspect-scroll').classList.toggle('is-zoomed');
      updateZoomButton(button, zoomed);
      if (zoomed) {
        const viewer = modal.querySelector('.inspect-scroll');
        viewer.scrollLeft = (viewer.scrollWidth - viewer.clientWidth) / 2;
        viewer.scrollTop = (viewer.scrollHeight - viewer.clientHeight) / 2;
      }
      paintIcons();
      break;
    }
    case 'scene-hint': requestHint(value); break;
    case 'hint-cancel': hintDialog.close(); pendingHint = null; break;
    case 'hint-confirm': {
      const id = pendingHint;
      hintDialog.close(); pendingHint = null;
      if (id && modal.open && modal.dataset.inspectScene === id) revealHint(id);
      break;
    }
    case 'memory': {
      if (value === 'odesa' && puzzleSolved()) openModal('Ваш спогад з Одеси', `<img class="memory-photo" src="${assets}odesa.jpg" alt="Ваші два стакани на березі моря в Одесі">`);
      if (value === 'carpathians' && state.mountainStep === 3) openModal('Ваш спогад з Карпат', `<img class="memory-photo" src="${assets}carpathians.jpg" alt="Ваш краєвид Карпат із трикутного вікна будиночка">`);
      break;
    }
    case 'echo': go('echo'); break;
    case 'finale': state.finished = true; go('finale'); break;
    case 'bonus':
      if (state.diary.length !== 4) break;
      journal('portrait');
      break;
    case 'reset-confirm':
      openModal('Почати з чистої сторінки?', '<p class="modal-copy">Спогади, знайдені записи та проходження буде скинуто в цьому браузері.</p><div class="settings-actions"><button class="primary" data-action="close">Залишити прогрес</button><button class="secondary danger" data-action="reset">Так, почати заново</button></div>');
      break;
    case 'reset': state = defaultState(); go('cover'); break;
  }
});
modal.addEventListener('click', event => { if (event.target === modal) modal.close(); });
hintDialog.addEventListener('click', event => { if (event.target === hintDialog) hintDialog.close(); });
hintDialog.addEventListener('close', () => { pendingHint = null; });
render();
startOpening();

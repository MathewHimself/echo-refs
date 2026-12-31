// Часть плагина с доступом к холсту: достаёт выделенные картинки и выкладывает подборки. Сети здесь нет, она в ui.html.
const MAX_SIDE = 1600; // больше сервису не нужно
const MIN_SIDE = 80; // мельче обычно иконки и аватары
const MAX_NODES = 300;
const GAP = 24;

figma.showUI(__html__, { width: 360, height: 600, themeColors: false });

let whole = false;
let version = 0;
let taken = []; // что забираем сейчас: выделение могут поменять посреди загрузки

const isImage = (n) => 'fills' in n && Array.isArray(n.fills) && n.fills.some((f) => f.type === 'IMAGE' && f.visible !== false);
const isFrame = (n) => ['FRAME', 'COMPONENT', 'INSTANCE', 'GROUP'].includes(n.type);
const bigEnough = (n) => n.width >= MIN_SIDE && n.height >= MIN_SIDE;

function images(node, out) {
  if (out.length >= MAX_NODES || !node.visible) return;
  if (isImage(node)) { if (bigEnough(node)) out.push(node); return; }
  if ('children' in node) for (const c of node.children) images(c, out);
}

/** Что именно забрать из выделения: картинки внутри или фреймы целиком. В секции заходим всегда. */
function collect(nodes, out = []) {
  for (const n of nodes) {
    if (out.length >= MAX_NODES) break;
    if (n.type === 'SECTION') { collect(n.children, out); continue; }
    if (whole && isFrame(n)) { if (n.visible && bigEnough(n)) out.push(n); continue; }
    const before = out.length;
    images(n, out);
    // Макет без единой картинки (шрифт, вектор) сам по себе референс.
    if (out.length === before && isFrame(n) && n.visible && bigEnough(n)) out.push(n);
  }
  return out;
}

const bytes = (n, side, upTo) => {
  const scale = Math.min(upTo, side / Math.max(n.width, n.height));
  return n.exportAsync({ format: 'JPG', constraint: { type: 'SCALE', value: scale } });
};

async function report() {
  const mine = ++version;
  const nodes = collect(figma.currentPage.selection);
  figma.ui.postMessage({ type: 'selection', count: nodes.length, full: nodes.length >= MAX_NODES });
  const thumbs = [];
  for (const n of nodes.slice(0, 10)) {
    try { thumbs.push(await bytes(n, 160, 1)); } catch (e) { /* миниатюра не обязательна */ }
    if (mine !== version) return; // выделение уже поменяли
  }
  figma.ui.postMessage({ type: 'thumbs', thumbs });
}
figma.on('selectionchange', report);
figma.on('currentpagechange', report);

const TITLES = { постер: 'Постеры', экран: 'Экраны', упаковка: 'Упаковка', предмет: 'Предметы', фото: 'Фото', рисунок: 'Рисунки', печать: 'Печать', узор: 'Узоры', обложка: 'Обложки', айдентика: 'Айдентика', интерьер: 'Интерьеры', архитектура: 'Архитектура' };
const FONT = { family: 'Inter', style: 'Regular' };
const ink = (v) => [{ type: 'SOLID', color: { r: v, g: v, b: v } }];

function stack(direction, name, gap) {
  const f = figma.createFrame();
  f.name = name;
  f.layoutMode = direction;
  f.primaryAxisSizingMode = 'AUTO';
  f.counterAxisSizingMode = 'AUTO';
  f.itemSpacing = gap;
  f.fills = [];
  return f;
}
function label(text, size, color, width) {
  const t = figma.createText();
  t.fontName = FONT;
  t.fontSize = size;
  t.fills = ink(color);
  t.characters = text;
  if (width) { t.resize(width, t.height); t.textAutoResize = 'HEIGHT'; }
  return t;
}

/** Свободное место справа от всего, что уже есть на странице. */
function freeSpot(frame) {
  const others = figma.currentPage.children.filter((n) => n !== frame);
  if (!others.length) return { x: 0, y: 0 };
  return { x: Math.round(Math.max(...others.map((n) => n.x + n.width)) + 200), y: Math.round(Math.min(...others.map((n) => n.y))) };
}

const W = 280, PER_ROW = 4;
function picture(i) {
  const pic = figma.createRectangle();
  pic.name = i.why || 'Референс';
  pic.resize(W, Math.max(1, Math.round((W * i.height) / i.width)));
  pic.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: figma.createImage(i.bytes).hash }];
  return pic;
}

/** Просто картинки на холсте: без фреймов, автолейаутов и подписей. Кладём в колонки, чтобы не перекрывались. */
function scatter(items) {
  const at = freeSpot(null), heights = Array(PER_ROW).fill(0), made = [];
  try {
    for (const i of items) {
      const pic = picture(i);
      made.push(pic);
      const col = heights.indexOf(Math.min(...heights));
      pic.x = at.x + col * (W + GAP);
      pic.y = at.y + heights[col];
      heights[col] += pic.height + GAP;
    }
  } catch (e) {
    made.forEach((n) => n.remove());
    throw e;
  }
  figma.currentPage.selection = made;
  figma.viewport.scrollAndZoomIntoView(made);
}

async function place({ name, items, loose, byType, captions }) {
  if (loose) return scatter(items);
  await figma.loadFontAsync(FONT);
  const root = stack('VERTICAL', `Echo refs: ${name}`, 48);
  root.paddingTop = root.paddingBottom = root.paddingLeft = root.paddingRight = 64;
  root.fills = ink(1);
  try {
    root.appendChild(label(name, 40, 0.04));
    const groups = new Map();
    for (const i of items) {
      const key = byType ? TITLES[i.kind] || 'Разное' : '';
      groups.set(key, [...(groups.get(key) || []), i]);
    }
    for (const [title, list] of groups) {
      const group = stack('VERTICAL', title || 'Референсы', 16);
      if (title) group.appendChild(label(title, 20, 0.35));
      for (let k = 0; k < list.length; k += PER_ROW) {
        const row = stack('HORIZONTAL', 'Ряд', GAP);
        for (const i of list.slice(k, k + PER_ROW)) {
          const card = stack('VERTICAL', i.why || 'Референс', 10);
          card.appendChild(picture(i));
          if (captions && i.why) card.appendChild(label(i.why, 14, 0.35, W));
          row.appendChild(card);
        }
        group.appendChild(row);
      }
      root.appendChild(group);
    }
    const at = freeSpot(root);
    root.x = at.x;
    root.y = at.y;
  } catch (e) {
    root.remove(); // половину подборки на холсте не оставляем
    throw e;
  }
  figma.currentPage.selection = [root];
  figma.viewport.scrollAndZoomIntoView([root]);
}

figma.ui.onmessage = async (m) => {
  try {
    if (m.type === 'ready') {
      figma.ui.postMessage({ type: 'init', saved: (await figma.clientStorage.getAsync('link')) || null, file: figma.root.name });
      await report();
    } else if (m.type === 'link') {
      if (m.link) await figma.clientStorage.setAsync('link', m.link);
      else await figma.clientStorage.deleteAsync('link');
    } else if (m.type === 'whole') {
      whole = m.value;
      await report();
    } else if (m.type === 'all') {
      figma.currentPage.selection = figma.currentPage.children.filter((n) => n.visible && !n.name.startsWith('Echo refs:'));
    } else if (m.type === 'export') {
      // По одной картинке по запросу окна: память не растёт, даже если выделено триста.
      const nodes = m.index === 0 ? (taken = collect(figma.currentPage.selection)) : taken;
      const n = nodes[m.index];
      if (!n || n.removed) figma.ui.postMessage({ type: 'exported', index: m.index, total: nodes.length, bytes: null });
      else {
        let data = null;
        try { data = await bytes(n, MAX_SIDE, 2); } catch (e) { /* узел не отрисовался, считаем его пропущенным */ }
        figma.ui.postMessage({ type: 'exported', index: m.index, total: nodes.length, bytes: data });
      }
    } else if (m.type === 'place') {
      await place(m);
      figma.ui.postMessage({ type: 'placed' });
    }
  } catch (e) {
    figma.ui.postMessage({ type: 'failed', message: String((e && e.message) || e) });
  }
};

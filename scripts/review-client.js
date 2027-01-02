'use strict';

const data = JSON.parse(document.getElementById('reviewData').textContent);
const cards = data.cards;
const byNo = new Map(cards.map((card) => [card.no, card]));
const sides = ['front', 'back'];
const names = { front: '正面', back: '背面' };
const statusNames = { pending: '待审核', ok: '已通过', fix: '需修改', redraw: '需重画', changed: '图片已更新', missing: '缺图' };
const tags = { layout: '边框 / Logo', text: '文字', art: '插画 / 透视', science: '知识 / 标注' };
const stateKey = 'bio_card_review_v2';
const legacyKey = 'bio_card_review_v1';
const $ = (id) => document.getElementById(id);
const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const noteText = (value) => typeof value === 'string' ? value.slice(0, 1600) : '';

function normalizeFace(value) {
  return {
    status: ['pending', 'ok', 'fix', 'redraw'].includes(value?.status) ? value.status : 'pending',
    note: noteText(value?.note),
    tags: Array.isArray(value?.tags) ? Array.from(new Set(value.tags.filter((tag) => Object.hasOwn(tags, tag)))) : [],
    revision: typeof value?.revision === 'string' && /^[a-f0-9]{12}$/.test(value.revision) ? value.revision : null,
  };
}

function normalizeRecord(value) {
  if (value.front || value.back) {
    return { front: normalizeFace(value.front), back: normalizeFace(value.back), note: noteText(value.note) };
  }
  const status = value.status;
  return {
    front: normalizeFace({ status: ({ ok: 'ok', front: 'fix', back: 'ok', redo: 'redraw' })[status] }),
    back: normalizeFace({ status: ({ ok: 'ok', front: 'ok', back: 'fix', redo: 'redraw' })[status] }),
    note: noteText(value.note),
  };
}

function importRecords(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('请选择审核记录的 JSON 文件。');
  if (payload.schema !== undefined && payload.schema !== 'bio-card-review/2') throw new Error('这个文件不是审核记录备份。');
  if (payload.schema && payload.term !== data.term) throw new Error('这份备份属于其他册次。');
  const records = payload.schema ? payload.reviews : payload;
  if (!records || typeof records !== 'object' || Array.isArray(records)) throw new Error('备份中没有审核记录。');
  const found = Object.entries(records).filter(([no, record]) => byNo.has(no) && record && typeof record === 'object' && !Array.isArray(record));
  return Object.fromEntries(found.map(([no, record]) => [no, normalizeRecord(record)]));
}

function loadState() {
  try {
    const raw = localStorage.getItem(stateKey) ?? localStorage.getItem(legacyKey);
    return raw ? importRecords(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

let state = loadState();
let visible = [];
let openByDefault = true;
const topicOpen = new Map();
let current = null;
let currentSide = 'front';
let zoomIndex = 0;
let formSnapshot = '';
let saveMessage = '';
let outputName = '';
let outputKind = 'markdown';

function notify(message) {
  const el = $('message');
  el.textContent = message;
  el.hidden = !message;
}

function persist() {
  try {
    localStorage.setItem(stateKey, JSON.stringify({ schema: 'bio-card-review/2', term: data.term, reviews: state }));
    if (saveMessage) { saveMessage = ''; notify(''); }
    return true;
  } catch {
    saveMessage = '浏览器无法保存记录。请在关闭前导出备份。';
    notify(saveMessage);
    return false;
  }
}

function recordFor(card) {
  return state[card.no] ?? normalizeRecord({});
}

function statusFor(card, side) {
  if (!card[side]) return 'missing';
  const rec = recordFor(card)[side];
  if (rec.revision && card[side].revision && rec.revision !== card[side].revision) return 'changed';
  return rec.status;
}

function cardStatus(card) {
  const statuses = sides.map((side) => statusFor(card, side));
  if (statuses.includes('missing')) return 'missing';
  if (statuses.includes('changed')) return 'changed';
  if (statuses.includes('fix') || statuses.includes('redraw')) return 'issue';
  return statuses.every((status) => status === 'ok') ? 'ok' : 'pending';
}

function matches(card) {
  const unit = $('unit').value;
  const filter = $('status').value;
  if (unit && unit !== card.unit) return false;
  if (filter === 'issue') {
    if (!sides.some((side) => ['fix', 'redraw'].includes(statusFor(card, side)))) return false;
  } else if (filter && cardStatus(card) !== filter && !(filter === 'changed' && sides.some((side) => statusFor(card, side) === 'changed'))) return false;
  const q = $('query').value.trim().toLowerCase();
  const rec = recordFor(card);
  return !q || [card.no, card.rawNo, card.title, card.topic, card.unit, card.scene, card.question, rec.note, rec.front.note, rec.back.note].join(' ').toLowerCase().includes(q);
}

function archivePath(card, stage) {
  return stage + '/cards/' + data.term + '/' + card.no + '/<版本>/';
}

function faceMarkup(card, side) {
  const image = card[side];
  const status = statusFor(card, side);
  const title = card.no + ' ' + card.title + ' ' + names[side];
  return '<button class="face" type="button" data-card="' + card.no + '" data-side="' + side + '" aria-label="' + escape(title) + '">' +
    (image ? '<img src="' + escape(image.webp) + '" loading="lazy" alt="' + escape(title) + '">' : '<span class="missing">暂无审核图</span>') +
    '<span class="side-head"><span>' + names[side] + '</span><span class="state-' + status + '">' + statusNames[status] + '</span></span></button>';
}

function cardMarkup(card) {
  const rec = recordFor(card);
  const note = [rec.note, rec.front.note && '正面 · ' + rec.front.note, rec.back.note && '背面 · ' + rec.back.note].filter(Boolean).join(' / ');
  return '<article class="card" data-status="' + cardStatus(card) + '"><div class="card-meta"><h3><span class="number">' + card.no + '</span>' + escape(card.title) +
    '</h3><span class="meta">' + escape(card.metaText) + '</span></div><div class="sides">' +
    sides.map((side) => faceMarkup(card, side)).join('') + '</div><p class="card-note">' + escape(note) + '</p></article>';
}

function render() {
  const totals = { ok: 0, issue: 0, pending: 0, changed: 0, missing: 0 };
  for (const card of cards) totals[cardStatus(card)]++;
  $('stats').innerHTML = [['ok','两面通过'], ['issue','需返修'], ['pending','待审核'], ['changed','待复核'], ['missing','缺图']].filter(([key]) => key !== 'missing' || totals.missing).map(([key, title]) =>
    '<div class="stat ' + key + '"><strong>' + totals[key] + '</strong><span>' + title + '</span></div>'
  ).join('');
  visible = cards.filter(matches);
  $('resultCount').textContent = '显示 ' + visible.length + ' / ' + cards.length + ' 张卡';
  const groups = new Map();
  for (const card of visible) {
    const key = card.unit + ' / ' + card.topic;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  $('groups').innerHTML = groups.size ? Array.from(groups, ([key, items]) => {
    const passed = items.filter((item) => cardStatus(item) === 'ok').length;
    return '<details class="topic" data-topic="' + escape(key) + '"' + ((topicOpen.get(key) ?? openByDefault) ? ' open' : '') + '><summary><strong>' +
      escape(items[0].topic) + '</strong><small>' + escape(items[0].unit + ' · ' + items[0].question) +
      '</small><span>通过 ' + passed + ' / ' + items.length + '</span></summary><div class="topic-actions"><button type="button" data-approve-topic="' + escape(key) + '">本组全通过</button></div><div class="cards">' + items.map(cardMarkup).join('') + '</div></details>';
  }).join('') : '<p class="empty">没有符合当前筛选条件的卡片。</p>';
}

function formValue() {
  return {
    status: $('faceStatus').value,
    note: $('faceNote').value,
    tags: Array.from($('issueTags').querySelectorAll('input:checked'), (input) => input.value),
    sharedNote: $('legacyNote').value,
  };
}

function saveFace(force = false) {
  if (!current) return;
  const value = formValue();
  if (!force && JSON.stringify(value) === formSnapshot) return;
  const rec = recordFor(current);
  state[current.no] = { ...rec, note: noteText(value.sharedNote), [currentSide]: normalizeFace({
    ...value, revision: current[currentSide]?.revision,
  }) };
  formSnapshot = JSON.stringify(value);
  $('inspectMessage').textContent = persist() ? '已保存当前面' : saveMessage;
  render();
}

function renderZoom() {
  const presets = [0, 100, 150, 200];
  const value = presets[zoomIndex];
  $('zoom').textContent = value ? value + '% 宽度' : '适合窗口';
  if (value) { $('viewer').dataset.zoom = String(value); $('viewer').style.setProperty('--zoom', value + '%'); }
  else delete $('viewer').dataset.zoom;
  $('viewer').scrollTop = 0;
  $('viewer').scrollLeft = 0;
}

function renderInspector() {
  const card = current;
  const image = card[currentSide];
  const rec = recordFor(card);
  const face = rec[currentSide];
  const status = statusFor(card, currentSide);
  $('inspectTitle').textContent = card.no + ' · ' + card.title;
  $('inspectMeta').textContent = card.unit + ' / ' + card.topic + ' · ' + names[currentSide];
  $('focusQuestion').textContent = card.question;
  const picture = $('picture');
  picture.hidden = !image;
  picture.alt = card.title + ' · ' + names[currentSide];
  if (image) picture.src = image.webp;
  else picture.removeAttribute('src');
  $('missingPicture').hidden = Boolean(image);
  $('missingPicture').textContent = names[currentSide] + '暂无审核图';
  $('showFront').setAttribute('aria-pressed', String(currentSide === 'front'));
  $('showBack').setAttribute('aria-pressed', String(currentSide === 'back'));
  $('sourcePath').textContent = '制作原图  ' + archivePath(card, '01-source');
  $('compositePath').textContent = '全尺寸成品  ' + archivePath(card, '02-composited');
  const png = $('localPng');
  png.hidden = !image?.raw;
  if (image?.raw) png.href = image.raw;
  else png.removeAttribute('href');
  $('faceStatus').value = status === 'changed' ? 'pending' : face.status;
  $('faceStatus').querySelector('[value=ok]').disabled = !image;
  $('passPair').disabled = !card.front || !card.back;
  $('faceNote').value = face.note;
  $('legacyNoteLabel').hidden = !rec.note;
  $('legacyNote').value = rec.note;
  $('issueTags').querySelectorAll('input').forEach((box) => { box.checked = face.tags.includes(box.value); });
  $('inspectMessage').textContent = '';
  $('revisionInfo').textContent = status === 'changed' ? '这面图片已更新。旧备注已保留，请复核后再判定。' :
    (image ? '审核图版本 ' + image.revision + ' · ' + image.webpKb + ' KB' : '可记录补图要求。');
  syncNavigation();
  formSnapshot = JSON.stringify(formValue());
  renderZoom();
}

function syncNavigation() {
  $('previous').disabled = browseIndex <= 0;
  $('next').disabled = browseIndex >= browseList.length - 1;
}

let browseList = [];
let browseIndex = 0;
function openInspector(no, side) {
  current = byNo.get(no);
  if (!current) return;
  browseList = visible.slice();
  browseIndex = browseList.findIndex((card) => card.no === no);
  currentSide = side;
  zoomIndex = 0;
  renderInspector();
  $('inspector').showModal();
  $('inspector').focus();
}

function quickMark(status) {
  if (!current) return;
  if (status === 'ok' && !current[currentSide]) {
    $('inspectMessage').textContent = '当前面暂无审核图，不能标为通过';
    return;
  }
  $('faceStatus').value = status;
  saveFace(true);
  $('inspectMessage').textContent = saveMessage || (names[currentSide] + '已标为「' + statusNames[status] + '」');
}

function shiftCard(delta) {
  const index = browseIndex + delta;
  if (!browseList[index]) return;
  saveFace();
  browseIndex = index;
  current = browseList[index];
  zoomIndex = 0;
  renderInspector();
}

function setSide(side) {
  if (currentSide === side) return;
  saveFace();
  currentSide = side;
  zoomIndex = 0;
  renderInspector();
}

function issueRows() {
  return cards.flatMap((card) => {
    const rec = recordFor(card);
    return sides.flatMap((side) => {
      const status = statusFor(card, side);
      const face = rec[side];
      const action = status === 'missing' ? (['fix', 'redraw'].includes(face.status) ? face.status : 'generate') : status;
      if (!['fix', 'redraw', 'generate'].includes(action)) return [];
      return [{
        cardNo: card.no, title: card.title, unit: card.unit, topic: card.topic,
        question: card.question, scene: card.scene, side, action,
        issueTags: face.tags, note: face.note, cardNote: rec.note,
        previewRevision: card[side]?.revision ?? null,
        preview: card[side] ? 'review/' + card[side].webp : null,
        sourceDirectory: archivePath(card, '01-source'),
        composedDirectory: archivePath(card, '02-composited'),
        localComposedFile: 'cards/' + card.no + '/' + card.no + '-' + side + '.png',
      }];
    });
  });
}

function handoffMd(items) {
  const changed = cards.reduce((sum, card) => sum + sides.filter((side) => statusFor(card, side) === 'changed').length, 0);
  const ok = cards.filter((card) => cardStatus(card) === 'ok').length;
  const lines = ['# 生物博物志卡牌返修清单', '', '七年级上册 · 通过 ' + ok + ' / ' + cards.length + ' 张 · 本次返修 ' + items.length + ' 面' + (changed ? ' · 图片已更新待复核 ' + changed + ' 面' : ''), ''];
  if (!items.length) lines.push('当前没有待返修或补图的卡面。');
  for (const item of items) {
    const heading = item.action === 'generate' ? '补图' : statusNames[item.action];
    lines.push('- **' + item.cardNo + ' ' + item.title + '** · ' + names[item.side] + ' · ' + heading);
    if (item.issueTags.length) lines.push('  - ' + item.issueTags.map((key) => tags[key]).join('、'));
    if (item.note) lines.push('  - ' + item.note.replace(/\r?\n/g, '\n    '));
    if (item.cardNote) lines.push('  - 整卡备注 · ' + item.cardNote.replace(/\r?\n/g, '\n    '));
    lines.push('  - 本地成品 `' + item.localComposedFile + '`');
  }
  return lines.join('\n');
}

function exportFormat(kind) {
  outputKind = kind;
  const items = issueRows();
  const json = kind === 'json';
  $('exportTitle').textContent = json ? '导出出图任务' : '导出返修清单';
  $('exportMd').setAttribute('aria-pressed', String(!json));
  $('exportJson').setAttribute('aria-pressed', String(json));
  $('output').value = json ? JSON.stringify({ schema: 'bio-card-rework/1', term: data.term, tasks: items }, null, 2) : handoffMd(items);
  outputName = json ? 'card-rework-tasks.json' : 'card-review-issues.md';
}

$('about').textContent = cards.length + ' 张收藏卡 · ' + data.totalWebpMiB + ' MiB 审核图 · 进度保存在当前浏览器';
for (const unit of new Set(cards.map((card) => card.unit))) $('unit').add(new Option(unit, unit));
$('query').addEventListener('input', render);
$('unit').addEventListener('change', render);
$('status').addEventListener('change', render);
$('collapse').onclick = () => {
  openByDefault = !Array.from($('groups').querySelectorAll('details')).some((topic) => topic.open);
  topicOpen.clear();
  $('collapse').textContent = openByDefault ? '折叠专题' : '展开专题';
  render();
};
$('groups').addEventListener('toggle', (event) => {
  const topic = event.target;
  if (topic.matches('details[data-topic]')) topicOpen.set(topic.dataset.topic, topic.open);
}, true);
$('groups').onclick = (event) => {
  const button = event.target.closest('[data-card][data-side]');
  if (button) { openInspector(button.dataset.card, button.dataset.side); return; }
  const batch = event.target.closest('[data-approve-topic]');
  if (!batch) return;
  const items = visible.filter((card) => card.unit + ' / ' + card.topic === batch.dataset.approveTopic && card.front && card.back);
  if (!items.length) { notify('本组尚无正反面齐全的卡片。'); return; }
  if (!confirm('将当前显示的 ' + items.length + ' 张完整卡片标记为两面通过？')) return;
  for (const card of items) approvePair(card);
  if (persist()) notify('已通过 ' + items.length + ' 张卡。');
  render();
};
$('picture').onerror = () => {
  $('picture').hidden = true;
  $('missingPicture').textContent = '审核图加载失败。请检查图片文件。';
  $('missingPicture').hidden = false;
  $('faceStatus').querySelector('[value=ok]').disabled = true;
  $('passPair').disabled = true;
};
$('reviewForm').onsubmit = (event) => { event.preventDefault(); saveFace(true); };
$('previous').onclick = () => shiftCard(-1);
$('next').onclick = () => shiftCard(1);
$('showFront').onclick = () => setSide('front');
$('showBack').onclick = () => setSide('back');
$('flipSide').onclick = () => setSide(currentSide === 'front' ? 'back' : 'front');
$('zoom').onclick = () => { zoomIndex = (zoomIndex + 1) % 4; renderZoom(); };
$('closeInspect').onclick = () => $('inspector').close();
$('inspector').addEventListener('close', () => {
  saveFace();
  if (current) $('groups').querySelector('[data-card="' + current.no + '"][data-side="' + currentSide + '"]')?.focus();
  current = null;
});
$('inspector').addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const target = event.target;
  if (target.closest('textarea, input[type="text"], input[type="search"]')) return;
  if (event.key === 'ArrowLeft') { event.preventDefault(); shiftCard(-1); }
  else if (event.key === 'ArrowRight') { event.preventDefault(); shiftCard(1); }
  else if (event.code === 'Space' || event.key === ' ') { event.preventDefault(); setSide(currentSide === 'front' ? 'back' : 'front'); }
  else if (event.key === '1') { event.preventDefault(); quickMark('ok'); }
  else if (event.key === '2') { event.preventDefault(); quickMark('fix'); }
  else if (event.key === '3') { event.preventDefault(); quickMark('redraw'); }
  else if (event.key === '4') { event.preventDefault(); $('passPair').click(); }
  else if (event.key === '0') { event.preventDefault(); quickMark('pending'); }
  else if (event.key === 'z' || event.key === 'Z') { event.preventDefault(); $('zoom').click(); }
});
function approvePair(card) {
  const rec = recordFor(card);
  state[card.no] = { ...rec,
    front: { ...rec.front, status: 'ok', revision: card.front.revision },
    back: { ...rec.back, status: 'ok', revision: card.back.revision },
  };
}
$('passPair').onclick = () => {
  if (!current?.front || !current.back) return;
  saveFace();
  approvePair(current);
  persist();
  render();
  renderInspector();
  $('inspectMessage').textContent = saveMessage || '已保存两面通过';
};
$('export').onclick = () => {
  $('exportFormats').hidden = false;
  $('exportFeedback').textContent = '';
  exportFormat('markdown');
  $('exportDialog').showModal();
};
$('backup').onclick = () => {
  outputName = 'card-review-backup.json';
  outputKind = 'json';
  $('exportFormats').hidden = true;
  $('exportTitle').textContent = '备份审核记录';
  $('exportFeedback').textContent = '';
  $('output').value = JSON.stringify({ schema: 'bio-card-review/2', term: data.term, reviews: state }, null, 2);
  $('exportDialog').showModal();
};
$('exportMd').onclick = () => exportFormat('markdown');
$('exportJson').onclick = () => exportFormat('json');
$('closeExport').onclick = () => $('exportDialog').close();
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('output').value);
    $('exportFeedback').textContent = '已复制';
  } catch {
    $('output').select();
    $('exportFeedback').textContent = '已选中，可手动复制。';
  }
};
$('download').onclick = () => {
  const blob = new Blob([$('output').value], { type: outputKind === 'json' ? 'application/json' : 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = outputName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
let importReadVersion = 0;

function importFeedback(message, error = false) {
  const feedback = $('importFeedback');
  feedback.textContent = message;
  feedback.toggleAttribute('data-error', error);
}

$('restore').onclick = () => {
  importReadVersion++;
  $('importForm').reset();
  $('applyImport').disabled = false;
  importFeedback('');
  $('importDialog').showModal();
  $('importText').focus();
};
$('closeImport').onclick = () => $('importDialog').close();
$('importDialog').addEventListener('close', () => { importReadVersion++; });
$('importText').oninput = () => {
  importReadVersion++;
  $('importFile').value = '';
  $('applyImport').disabled = false;
  importFeedback('');
};
$('importFile').onchange = async (event) => {
  const [file] = event.target.files;
  if (!file) return;
  const version = ++importReadVersion;
  $('applyImport').disabled = true;
  importFeedback('正在读取文件…');
  try {
    const content = await file.text();
    if (version !== importReadVersion || !$('importDialog').open) return;
    $('importText').value = content;
    importFeedback('已载入 ' + file.name + '。确认内容后点击「导入记录」。');
  } catch {
    if (version === importReadVersion) importFeedback('文件无法读取。请重新选择，或粘贴 JSON 内容。', true);
  } finally {
    if (version === importReadVersion) {
      $('applyImport').disabled = false;
      event.target.value = '';
    }
  }
};
$('importForm').onsubmit = (event) => {
  event.preventDefault();
  const input = $('importText');
  const raw = input.value.trim();
  if (!raw) { importFeedback('请输入 JSON 内容，或在下方选择备份文件。', true); input.focus(); return; }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    importFeedback('JSON 格式有误，请检查内容是否完整。', true);
    input.focus();
    return;
  }
  try {
    const incoming = importRecords(payload);
    const count = Object.keys(incoming).length;
    if (!count) { importFeedback('备份中没有可导入的卡片记录。', true); return; }
    const conflicts = Object.keys(incoming).filter((no) => state[no] && JSON.stringify(incoming[no]) !== JSON.stringify(state[no]));
    if (conflicts.length && !confirm('导入会替换 ' + conflicts.length + ' 张卡的现有审核记录。继续吗？')) return;
    state = { ...state, ...incoming };
    const saved = persist();
    $('importDialog').close();
    if (saved) notify('已导入 ' + count + ' 张卡的审核记录。');
    render();
  } catch (error) {
    importFeedback(error.message || '导入失败。', true);
  }
};

render();

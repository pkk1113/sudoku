import { createWorker } from 'tesseract.js';

const board = Array.from({ length: 81 }, () => ({ value: null, given: false, notes: new Set(), marks: new Set() }));
let selected = 0;
let mode = 'value';
let editingGivens = false;
let highlightedCandidate = null;
const cloneBoard = source => source.map(cell => ({ value: cell.value, given: cell.given, notes: new Set(cell.notes), marks: new Set(cell.marks || []) }));
let baseState = cloneBoard(board);
let undoState = null;
function restoreBoard(snapshot) { board.splice(0, board.length, ...cloneBoard(snapshot)); }
function captureUndo() { undoState = cloneBoard(board); }
function setBaseState() { baseState = cloneBoard(board); undoState = null; }
const boardEl = document.querySelector('#board');
const statusEl = document.querySelector('#importStatus');

function saveToUrl() {
  const state = board.map(cell => { const core = cell.given && cell.value ? `!${cell.value}` : cell.value ? String(cell.value) : cell.notes.size ? `.${[...cell.notes].sort((a, b) => a - b).join('')}` : '.'; const marks = ['r', 'g'].filter(mark => cell.marks?.has(mark)).join(''); return `${core}${marks ? `~${marks}` : ''}`; }).join(',');
  const url = new URL(location.href); url.hash = `s=${state}`; history.replaceState(null, '', url);
}
function restoreFromUrl() {
  const match = location.hash.match(/^#s=(.*)$/); if (!match) return false;
  const cells = decodeURIComponent(match[1]).split(',');
  if (cells.length !== 81 || cells.some(cell => !/^(?:![1-9]|[1-9]|\.[1-9]*)(?:~[rg]{1,2})?$/.test(cell))) return false;
  cells.forEach((token, index) => { const [core, marksText = ''] = token.split('~'), given = core.startsWith('!'), value = /^[!]?\d$/.test(core) ? +core.at(-1) : null, notes = core.startsWith('.') ? new Set([...core.slice(1)].map(Number)) : new Set(), marks = new Set([...marksText]); board[index] = { value, given, notes, marks }; });
  selected = board.findIndex(cell => !cell.given); if (selected < 0) selected = 0;
  statusEl.textContent = '링크에 저장된 상태를 불러왔습니다.'; return true;
}

function peers(index) {
  const row = Math.floor(index / 9), col = index % 9;
  const boxRow = Math.floor(row / 3) * 3, boxCol = Math.floor(col / 3) * 3;
  return [...new Set([...Array(9).keys().map(n => row * 9 + n), ...Array(9).keys().map(n => n * 9 + col), ...Array.from({ length: 9 }, (_, n) => (boxRow + Math.floor(n / 3)) * 9 + boxCol + (n % 3))])].filter(i => i !== index);
}
function conflicts(index) { const v = board[index].value; return v && peers(index).some(i => board[i].value === v); }
function fillCandidates() {
  board.forEach((cell, index) => {
    if (cell.value) return;
    const used = new Set(peers(index).map(i => board[i].value).filter(Boolean));
    cell.notes = new Set(Array.from({ length: 9 }, (_, i) => i + 1).filter(n => !used.has(n)));
  });
}
function render() {
  boardEl.replaceChildren();
  const selectedValue = board[selected]?.value;
  const highlighted = new Set();
  if (selectedValue) board.forEach((cell, index) => { if (cell.value === selectedValue) { highlighted.add(index); peers(index).forEach(peer => highlighted.add(peer)); } });
  board.forEach((cell, index) => {
    const related = highlighted.has(index);
    const el = document.createElement('button'); el.type = 'button'; el.className = `cell${cell.given ? ' given' : ''}${related ? ' related' : ''}${index === selected ? ' selected' : ''}${index === selected && mode === 'note' && !cell.value ? ' note-active' : ''}${conflicts(index) ? ' conflict' : ''}`;
    el.setAttribute('role', 'gridcell'); el.setAttribute('aria-label', `${Math.floor(index / 9) + 1}행 ${index % 9 + 1}열`);
    if (cell.marks?.size) { const marks = document.createElement('div'); marks.className = 'marks'; if (cell.marks.has('r')) marks.innerHTML += '<span class="mark red">✓</span>'; if (cell.marks.has('g')) marks.innerHTML += '<span class="mark green">✓</span>'; el.append(marks); }
    if (cell.value) el.append(document.createTextNode(cell.value));
    else { const notes = document.createElement('div'); notes.className = 'notes'; for (const n of [7, 8, 9, 4, 5, 6, 1, 2, 3]) { const note = document.createElement('span'); note.className = `note${cell.notes.has(n) && highlightedCandidate === n ? ' candidate-highlight' : ''}`; note.textContent = cell.notes.has(n) ? n : ''; notes.append(note); } el.append(notes); }
    el.addEventListener('click', () => { selected = index; render(); }); boardEl.append(el);
  });
  const cell = board[selected];
  document.querySelector('#selectionHint').textContent = !cell ? '칸을 선택하세요' : cell.given && !editingGivens ? '고정된 숫자입니다' : `${Math.floor(selected / 9) + 1}행 ${selected % 9 + 1}열 · ${editingGivens ? '인식 숫자 수정 중' : mode === 'value' ? '확정 숫자 입력' : '후보수 토글'}`;
  document.querySelector('#valueMode').classList.toggle('active', mode === 'value'); document.querySelector('#noteMode').classList.toggle('active', mode === 'note');
  document.querySelectorAll('[data-candidate-filter]').forEach(button => button.classList.toggle('active', +button.dataset.candidateFilter === highlightedCandidate));
}
function enter(digit) {
  const cell = board[selected]; if (!cell || (cell.given && !editingGivens)) return;
  captureUndo();
  if (mode === 'note') { if (!cell.value) cell.notes.has(digit) ? cell.notes.delete(digit) : cell.notes.add(digit); }
  else { cell.value = digit; cell.notes.clear(); if (editingGivens) { cell.given = true; fillCandidates(); } else peers(selected).forEach(i => board[i].notes.delete(digit)); }
  saveToUrl(); render();
}
function erase() { const cell = board[selected]; if (!cell || (cell.given && !editingGivens && !cell.marks?.size)) return; captureUndo(); cell.marks?.clear(); if (!cell.given || editingGivens) { cell.value = null; cell.notes.clear(); if (editingGivens) { cell.given = false; fillCandidates(); } } saveToUrl(); render(); }
function loadGrid(raw) {
  const digits = raw.replace(/[Oo]/g, '0').match(/[0-9.]/g) || [];
  if (digits.length !== 81) { statusEl.textContent = `숫자/빈칸이 ${digits.length}개입니다. 81개가 필요합니다.`; return false; }
  digits.forEach((char, i) => { board[i] = { value: /^[1-9]$/.test(char) ? +char : null, given: /^[1-9]$/.test(char), notes: new Set(), marks: new Set() }; }); fillCandidates(); setBaseState(); selected = board.findIndex(c => !c.given); if (selected < 0) selected = 0; statusEl.textContent = '불러왔습니다. 입력된 숫자는 고정되고 후보수가 자동으로 채워졌습니다.'; saveToUrl(); render(); return true;
}
document.querySelector('#loadTextButton').addEventListener('click', () => loadGrid(document.querySelector('#gridInput').value));
document.querySelector('#clearButton').addEventListener('click', () => { board.forEach((_, i) => board[i] = { value:null, given:false, notes:new Set(), marks:new Set() }); setBaseState(); selected = 0; history.replaceState(null, '', `${location.pathname}${location.search}`); statusEl.textContent = '초기화했습니다.'; render(); });
document.querySelector('#shareButton').addEventListener('click', async () => { saveToUrl(); try { await navigator.clipboard.writeText(location.href); statusEl.textContent = '현재 상태 링크를 복사했습니다.'; } catch { statusEl.textContent = '주소창의 링크를 직접 복사해 주세요.'; } });
document.querySelector('#undoButton').addEventListener('click', () => { if (!undoState) return; restoreBoard(undoState); undoState = null; saveToUrl(); statusEl.textContent = '직전 입력을 취소했습니다.'; render(); });
document.querySelector('#restartButton').addEventListener('click', () => { restoreBoard(baseState); undoState = null; selected = board.findIndex(cell => !cell.given); if (selected < 0) selected = 0; saveToUrl(); statusEl.textContent = '고정 숫자와 초기 후보수 상태로 돌아갔습니다.'; render(); });
document.querySelector('#reviewButton').addEventListener('click', () => { editingGivens = !editingGivens; document.querySelector('#reviewButton').classList.toggle('active', editingGivens); document.querySelector('#reviewButton').textContent = editingGivens ? '수정 완료' : '인식 숫자 수정'; statusEl.textContent = editingGivens ? '잘못 인식된 고정 숫자를 선택해 덮어쓰거나 지울 수 있습니다.' : '인식 숫자 수정을 마쳤습니다.'; render(); });
function toggleMark(mark) { if (selected < 0) return; captureUndo(); const marks = board[selected].marks ||= new Set(); marks.has(mark) ? marks.delete(mark) : marks.add(mark); saveToUrl(); render(); }
function toggleCandidateHighlight(digit) { highlightedCandidate = highlightedCandidate === digit ? null : digit; render(); }
document.querySelector('#redMarkButton').addEventListener('click', () => toggleMark('r'));
document.querySelector('#greenMarkButton').addEventListener('click', () => toggleMark('g'));
document.querySelector('#valueMode').addEventListener('click', () => { mode = 'value'; render(); }); document.querySelector('#noteMode').addEventListener('click', () => { mode = 'note'; render(); });
document.querySelectorAll('[data-digit]').forEach(button => button.addEventListener('click', () => enter(+button.dataset.digit)));
document.querySelectorAll('[data-candidate-filter]').forEach(button => button.addEventListener('click', () => toggleCandidateHighlight(+button.dataset.candidateFilter)));
document.querySelector('#eraseButton').addEventListener('click', erase);
document.addEventListener('click', event => { if (event.target.closest('button, textarea, input')) return; if (selected !== -1) { selected = -1; render(); } });
document.addEventListener('keydown', event => { if (document.activeElement?.tagName === 'TEXTAREA') return; const k = event.key; const shiftDigit = event.shiftKey && event.code.match(/^(?:Digit|Numpad)([1-9])$/); const moves = { ArrowLeft:[0,-1], a:[0,-1], ArrowRight:[0,1], d:[0,1], ArrowUp:[-1,0], w:[-1,0], ArrowDown:[1,0], s:[1,0] }; if ((event.ctrlKey || event.metaKey) && k.toLowerCase() === 'z') { event.preventDefault(); document.querySelector('#undoButton').click(); } else if (k in moves) { event.preventDefault(); if (selected < 0) selected = 0; else { const [dy, dx] = moves[k], row = Math.floor(selected / 9), col = selected % 9; selected = ((row + dy + 9) % 9) * 9 + ((col + dx + 9) % 9); } render(); } else if (shiftDigit) { event.preventDefault(); toggleCandidateHighlight(+shiftDigit[1]); } else if (/^[1-9]$/.test(k)) { event.preventDefault(); enter(+k); } else if (k === 'Backspace' || k === 'Delete') { event.preventDefault(); erase(); } else if (k === ' ') { event.preventDefault(); mode = mode === 'value' ? 'note' : 'value'; render(); } else if (k.toLowerCase() === 'q') { event.preventDefault(); toggleMark('r'); } else if (k.toLowerCase() === 'e') { event.preventDefault(); toggleMark('g'); } });
function findGridLines(canvas) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas, pixels = context.getImageData(0, 0, width, height).data;
  const collect = (vertical) => {
    const major = vertical ? width : height, minor = vertical ? height : width, scores = [];
    for (let a = 0; a < major; a++) { let dark = 0; for (let b = 0; b < minor; b++) { const offset = (vertical ? b * width + a : a * width + b) * 4; if (pixels[offset] + pixels[offset + 1] + pixels[offset + 2] < 700) dark++; } if (dark > minor * .35) scores.push(a); }
    const groups = []; scores.forEach(point => { const previous = groups.at(-1); if (previous && point <= previous.at(-1) + 1) previous.push(point); else groups.push([point]); });
    const centers = groups.map(group => (group[0] + group.at(-1)) / 2);
    for (let start = 0; start <= centers.length - 10; start++) { const lines = centers.slice(start, start + 10), gaps = lines.slice(1).map((line, i) => line - lines[i]); if (Math.min(...gaps) > 8 && Math.max(...gaps) / Math.min(...gaps) < 1.35) return lines; }
    return null;
  };
  const columns = collect(true), rows = collect(false);
  return columns && rows ? { columns, rows } : null;
}
async function recognizeFixedDigits(file, worker, initialWords = []) {
  const bitmap = await createImageBitmap(file), source = document.createElement('canvas'); source.width = bitmap.width; source.height = bitmap.height; source.getContext('2d').drawImage(bitmap, 0, 0);
  const grid = findGridLines(source); if (!grid) throw new Error('9×9 격자를 찾지 못했습니다');
  const cells = Array(81).fill('.'), originalCellHeight = (grid.rows[9] - grid.rows[0]) / 9;
  for (const word of initialWords) { if (!word.bbox) continue; const text = String(word.text), digits = [...text].filter(char => /[1-9]/.test(char)), height = word.bbox.y1 - word.bbox.y0; if (!digits.length || height < originalCellHeight * .32) continue; digits.forEach((digit, order) => { const x = word.bbox.x0 + (order + .5) * (word.bbox.x1 - word.bbox.x0) / text.length, y = (word.bbox.y0 + word.bbox.y1) / 2, col = grid.columns.findIndex((line, i) => i < 9 && x >= line && x < grid.columns[i + 1]), row = grid.rows.findIndex((line, i) => i < 9 && y >= line && y < grid.rows[i + 1]); if (row >= 0 && col >= 0) cells[row * 9 + col] = digit; }); }
  const tile = 100, gap = 20, sheet = document.createElement('canvas'); sheet.width = sheet.height = 9 * (tile + gap); const context = sheet.getContext('2d'); context.fillStyle = 'white'; context.fillRect(0, 0, sheet.width, sheet.height);
  for (let row = 0; row < 9; row++) for (let col = 0; col < 9; col++) { const left = grid.columns[col], top = grid.rows[row], cellWidth = grid.columns[col + 1] - left, cellHeight = grid.rows[row + 1] - top, cropWidth = cellWidth * .56, cropHeight = cellHeight * .56; context.drawImage(source, left + (cellWidth - cropWidth) / 2, top + (cellHeight - cropHeight) / 2, cropWidth, cropHeight, col * (tile + gap), row * (tile + gap), tile, tile); }
  const blob = await new Promise(resolve => sheet.toBlob(resolve, 'image/png')); const { data: { words = [] } } = await worker.recognize(blob, {}, { tessedit_pageseg_mode: '11', tessedit_char_whitelist: '123456789' });
  for (const word of words) { const text = String(word.text), digits = [...text].filter(char => /[1-9]/.test(char)), height = word.bbox.y1 - word.bbox.y0; if (!digits.length || height < 36) continue; digits.forEach((digit, order) => { const x = word.bbox.x0 + (order + .5) * (word.bbox.x1 - word.bbox.x0) / text.length, y = (word.bbox.y0 + word.bbox.y1) / 2, col = Math.floor(x / (tile + gap)), row = Math.floor(y / (tile + gap)); if (row >= 0 && row < 9 && col >= 0 && col < 9 && cells[row * 9 + col] === '.') cells[row * 9 + col] = digit; }); }
  return cells.join('');
}
async function prepareOcrImage(file) {
  const bitmap = await createImageBitmap(file), canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
  const context = canvas.getContext('2d', { willReadFrequently: true }); context.drawImage(bitmap, 0, 0); const image = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < image.data.length; i += 4) { const dark = image.data[i] + image.data[i + 1] + image.data[i + 2] < 530 ? 0 : 255; image.data[i] = image.data[i + 1] = image.data[i + 2] = dark; image.data[i + 3] = 255; }
  context.putImageData(image, 0, 0); return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}
async function recognizeImage(file) {
  statusEl.textContent = '이미지에서 숫자를 읽는 중… (처음 한 번은 조금 걸립니다)';
  let worker;
  try {
    const preparedImage = await prepareOcrImage(file);
    worker = await createWorker('eng', 1, { workerPath: new URL('ocr/worker.min.js', document.baseURI).href, corePath: new URL('ocr/core', document.baseURI).href, langPath: new URL('ocr/lang', document.baseURI).href, workerBlobURL: false, logger: message => { if (message.status === 'recognizing text') statusEl.textContent = `숫자 인식 중… ${Math.round(message.progress * 100)}%`; } });
    const { data: { text, words } } = await worker.recognize(preparedImage || file, {}, { tessedit_char_whitelist: '0123456789.' });
    document.querySelector('#gridInput').value = text;
    if (!loadGrid(text)) { const fixedDigits = await recognizeFixedDigits(file, worker, words); document.querySelector('#gridInput').value = fixedDigits; if (!loadGrid(fixedDigits)) statusEl.textContent = '격자에서 숫자 위치를 정리하지 못했습니다. 퍼즐 부분만 잘라 붙여넣어 주세요.'; }
  } catch (error) { statusEl.textContent = `이미지 인식에 실패했습니다. (${error.message || '알 수 없는 오류'})`; }
  finally { if (worker) await worker.terminate(); }
}
document.addEventListener('paste', event => { const image = [...event.clipboardData.items].find(item => item.type.startsWith('image/')); if (image) { event.preventDefault(); recognizeImage(image.getAsFile()); return; } const text = event.clipboardData.getData('text/plain'); if (text && document.activeElement?.tagName !== 'TEXTAREA') { event.preventDefault(); document.querySelector('#gridInput').value = text; loadGrid(text); } });
document.querySelector('#pasteButton').addEventListener('click', async () => { try { const items = await navigator.clipboard.read(); const image = items.flatMap(item => item.types.filter(type => type.startsWith('image/')).map(type => ({ item, type })))[0]; if (image) recognizeImage(await image.item.getType(image.type)); else { const text = await navigator.clipboard.readText(); document.querySelector('#gridInput').value = text; loadGrid(text); } } catch { statusEl.textContent = '클립보드 접근을 허용한 뒤 다시 시도하세요. Ctrl+V도 사용할 수 있습니다.'; } });
document.querySelector('#imageButton').addEventListener('click', () => document.querySelector('#imageInput').click());
document.querySelector('#imageInput').addEventListener('change', event => { const [file] = event.target.files; if (file) recognizeImage(file); event.target.value = ''; });
if (restoreFromUrl()) {
  const currentState = cloneBoard(board);
  board.forEach(cell => { cell.marks?.clear(); if (!cell.given) { cell.value = null; cell.notes.clear(); } });
  fillCandidates(); setBaseState(); restoreBoard(currentState);
}
render();

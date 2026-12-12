(() => {
  'use strict';

  const defaults = window.DuelQuestions;
  const storageKey = 'art-duel.quiz-settings.v1';
  const dialog = document.querySelector('#duel-settings');
  const form = dialog.querySelector('form');
  const count = form.elements.count;
  const upload = dialog.querySelector('#bank-file');
  const save = dialog.querySelector('.save-settings');
  const restore = dialog.querySelector('.use-default');
  const error = dialog.querySelector('.settings-error');
  const headers = ['题目', '选项A', '选项B', '选项C', '选项D', '正确答案'];
  let saved = { count: 10, damagePoints: 10, custom: null };
  let draft;
  let revision = 0;

  function validQuestion(q) {
    return q && typeof q.q === 'string' && q.q.trim() && Array.isArray(q.options) &&
      q.options.length === 4 && q.options.every(s => typeof s === 'string' && s.trim()) &&
      Number.isInteger(q.key) && q.key >= 0 && q.key < 4 &&
      (!q.picture || (typeof q.picture.file === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(q.picture.file)));
  }

  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (data && (data.custom === null || (typeof data.custom?.name === 'string' &&
        Array.isArray(data.custom.questions) && data.custom.questions.length && data.custom.questions.every(validQuestion)))) {
      if (Number.isSafeInteger(data.count) && data.count >= 1) {
        saved = { count: data.count, damagePoints: data.damagePoints === 5 ? 5 : 10, custom: data.custom };
      }
    }
  } catch { /* 浏览器禁用存储时仍可在当前页面使用。 */ }

  function parseQuestions(text) {
    const rows = [];
    let cells = [], value = '', quoted = false, closed = false, line = 1, start = 1;
    text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    for (let i = 0; i <= text.length; i++) {
      const char = text[i];
      if (quoted) {
        if (char === undefined) throw Error('第 ' + start + ' 行的引号没有闭合。');
        if (char === '"' && text[i + 1] === '"') { value += '"'; i++; }
        else if (char === '"') { quoted = false; closed = true; }
        else { value += char; if (char === '\n') line++; }
      } else if (char === ',' || char === '\n' || char === undefined) {
        cells.push(value.trim());
        value = '';
        closed = false;
        if (char !== ',') {
          if (cells.some(Boolean)) rows.push({ cells, line: start });
          cells = [];
          start = ++line;
        }
      } else if (char === '"' && !value && !closed) {
        quoted = true;
      } else if (char === '"' || closed) {
        throw Error('第 ' + line + ' 行有多余的引号或分隔符。');
      } else value += char;
    }
    const head = rows.shift()?.cells;
    if (!head || head.length !== headers.length || headers.some((s, i) => s !== head[i])) {
      throw Error('CSV 表头应为题目、选项A至选项D、正确答案。');
    }
    if (!rows.length) throw Error('题库为空，请至少填写一道题。');
    return rows.map(({ cells, line }) => {
      if (cells.length !== 6 || cells.some(s => !s)) throw Error('第 ' + line + ' 行需要题目、四个选项和正确答案，共六列。');
      const answer = cells[5].toUpperCase();
      if (!/^[A-D]$/.test(answer)) throw Error('第 ' + line + ' 行的正确答案须为 A、B、C 或 D。');
      return { q: cells[0], options: cells.slice(1, 5), key: 'ABCD'.indexOf(answer) };
    });
  }

  function syncBank() {
    const size = draft?.questions.length ?? defaults.length;
    dialog.querySelector('.bank-summary').textContent = (draft?.name ?? '内置名画题库') + ' · ' + size + ' 题';
    syncCount();
    restore.hidden = !draft;
  }
  function syncCount() {
    const value = count.valueAsNumber;
    dialog.querySelector('#count-range').hidden = !(value > (draft?.questions.length ?? defaults.length));
    for (const button of dialog.querySelectorAll('.count-presets button')) {
      button.setAttribute('aria-pressed', String(Number(button.value) === value));
    }
    count.setCustomValidity(count.value && !Number.isSafeInteger(value) ? '请输入有效的整数题数。' : '');
  }
  count.addEventListener('input', syncCount);
  dialog.querySelector('.count-presets').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    count.value = button.value;
    syncCount();
  });
  function showError(message = '') {
    error.textContent = message;
    error.hidden = !message;
  }
  document.querySelector('.settings-open').addEventListener('click', () => {
    revision++;
    document.querySelector('.settings-note').hidden = true;
    draft = saved.custom;
    count.value = saved.count;
    form.elements.damagePoints.value = String(saved.damagePoints);
    upload.value = '';
    save.disabled = false;
    showError();
    syncBank();
    dialog.showModal();
  });
  dialog.querySelector('.cancel-settings').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => revision++);
  restore.addEventListener('click', () => {
    revision++;
    draft = null;
    upload.value = '';
    save.disabled = false;
    showError();
    syncBank();
  });
  upload.addEventListener('change', async () => {
    const file = upload.files[0];
    if (!file) return;
    const current = ++revision;
    save.disabled = true;
    showError();
    try {
      let questions;
      if (/\.xlsx$/i.test(file.name)) questions = await window.readDuelWorkbook(file, headers);
      else if (/\.csv$/i.test(file.name)) questions = parseQuestions(await file.text());
      else throw Error('请选择 Excel（.xlsx）或 CSV 文件。');
      if (current !== revision) return;
      draft = { name: file.name, questions };
      syncBank();
    } catch (e) {
      if (current === revision) showError(e.message);
    } finally {
      if (current === revision) { upload.value = ''; save.disabled = false; }
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (save.disabled || !form.reportValidity()) return;
    saved = { count: count.valueAsNumber, damagePoints: Number(form.elements.damagePoints.value), custom: draft };
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); }
    catch {
      const note = document.querySelector('.settings-note');
      note.textContent = '设置仅在当前页面生效，浏览器未能保存到下次打开。';
      note.hidden = false;
    }
    dialog.close();
  });
  window.getDuelMatchSettings = () => ({
    questions: (saved.custom?.questions ?? defaults).slice(),
    roundCount: saved.count,
    damagePoints: saved.damagePoints
  });
})();

(() => {
  'use strict';

  const elements = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));
  const first = (node, name) => node?.getElementsByTagNameNS('*', name)[0];
  const richText = node => elements(node, 't').map(t => t.textContent).join('');
  const relId = (node, key) => Array.from(node?.attributes ?? []).find(a => a.localName === key)?.value;

  async function readXML(zip, name) {
    const part = zip.file(name);
    if (!part) throw Error('Excel 文件缺少工作表数据，请使用下载的模板。');
    const doc = new DOMParser().parseFromString(await part.async('string'), 'application/xml');
    if (first(doc, 'parsererror')) throw Error('无法读取 Excel 文件，请重新保存为 .xlsx。');
    return doc;
  }

  async function relations(zip, path) {
    const relPath = path.replace(/([^/]+)$/, '_rels/$1.rels');
    const links = new Map();
    if (!zip.file(relPath)) return links;
    for (const rel of elements(await readXML(zip, relPath), 'Relationship')) {
      if (rel.getAttribute('TargetMode') === 'External') continue;
      const target = new URL(rel.getAttribute('Target'), 'https://workbook.invalid/' + path);
      links.set(rel.getAttribute('Id'), decodeURIComponent(target.pathname.slice(1)));
    }
    return links;
  }

  async function rowPictures(zip, sheet, path) {
    const pictures = new Map();
    const sheetLinks = await relations(zip, path);
    for (const drawing of elements(sheet, 'drawing')) {
      const drawingPath = sheetLinks.get(relId(drawing, 'id'));
      const doc = await readXML(zip, drawingPath);
      const links = await relations(zip, drawingPath);
      for (const anchor of doc.documentElement.children) {
        const pic = first(anchor, 'pic');
        if (!pic) continue;
        const from = first(anchor, 'from');
        const row = Number(first(from, 'row')?.textContent) + 1;
        if (!row || Number(first(from, 'col')?.textContent) !== 6 || row < 2)
          throw Error('请把每张题图的左上角放在对应题目行的 G 列。');
        if (pictures.has(row)) throw Error('第 ' + row + ' 行有多张图片，请只保留一张。');
        const imagePath = links.get(relId(first(pic, 'blip'), 'embed'));
        const media = imagePath && zip.file(imagePath);
        const format = /\.(png|jpe?g)$/i.exec(imagePath)?.[1].toLowerCase();
        if (!media || !format) throw Error('第 ' + row + ' 行请插入本地 PNG 或 JPG 图片。');
        const file = 'data:image/' + (format === 'png' ? 'png' : 'jpeg') + ';base64,' + await media.async('base64');
        pictures.set(row, { file, alt: '题目配图' });
      }
    }
    return pictures;
  }

  window.readDuelWorkbook = async (file, headers) => {
    let zip;
    try { zip = await JSZip.loadAsync(await file.arrayBuffer()); }
    catch { throw Error('无法打开工作簿，请保存为未加密的 .xlsx 文件。'); }
    const bookPath = 'xl/workbook.xml';
    const sheets = elements(await readXML(zip, bookPath), 'sheet');
    const chosen = sheets.find(s => s.getAttribute('name') === '题库') ?? sheets[0];
    const sheetPath = (await relations(zip, bookPath)).get(relId(chosen, 'id'));
    const sheet = await readXML(zip, sheetPath);
    const pictures = await rowPictures(zip, sheet, sheetPath);
    const strings = zip.file('xl/sharedStrings.xml')
      ? elements(await readXML(zip, 'xl/sharedStrings.xml'), 'si').map(richText) : [];
    const questions = [];
    let hasHeader = false;
    for (const row of elements(sheet, 'row')) {
      const number = Number(row.getAttribute('r'));
      const values = Array(7).fill('');
      for (const cell of elements(row, 'c')) {
        const col = /^([A-G])\d+$/.exec(cell.getAttribute('r'))?.[1];
        if (!col) continue;
        const type = cell.getAttribute('t');
        const value = first(cell, 'v')?.textContent ?? '';
        values[col.charCodeAt(0) - 65] = (type === 's' ? strings[Number(value)] ?? '' :
          type === 'inlineStr' ? richText(cell) : value).trim();
        if (number > 1 && col === 'G' && (cell.hasAttribute('vm') || first(cell, 'f') || values[6]))
          throw Error('第 ' + number + ' 行请将题图设为浮动图片，左上角对齐 G 列。');
      }
      if (number === 1) {
        hasHeader = [...headers, '题图'].every((label, i) => label === values[i]);
        if (!hasHeader) throw Error('请保留 Excel 模板第一行的七列表头。');
        continue;
      }
      if (!values.some(Boolean) && !pictures.has(number)) continue;
      if (values.slice(0, 6).some(v => !v)) throw Error('第 ' + number + ' 行缺少题目、选项或正确答案。');
      const answer = values[5].toUpperCase();
      if (!/^[A-D]$/.test(answer)) throw Error('第 ' + number + ' 行的答案须为 A、B、C 或 D。');
      const q = { q: values[0], options: values.slice(1, 5), key: 'ABCD'.indexOf(answer) };
      if (pictures.has(number)) { q.picture = pictures.get(number); pictures.delete(number); }
      questions.push(q);
    }
    if (!hasHeader || !questions.length) throw Error('请在模板的题库工作表中至少填写一道题。');
    if (pictures.size) throw Error('第 ' + pictures.keys().next().value + ' 行的图片没有对应题目。');
    return questions;
  };
})();

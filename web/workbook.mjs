const xml = text => {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Unexpected XML declaration in workbook.');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('The workbook contains invalid XML.');
  return doc;
};
const items = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));
const joinedText = node => items(node, 't').map(part => part.textContent).join('');

async function zipParts(file) {
  if (file.size > 4_000_000) throw new Error('Excel files must be under 4 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const read16 = index => view.getUint16(index, true);
  const read32 = index => view.getUint32(index, true);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (read32(i) === 0x06054b50 && i + 22 + read16(i + 20) === bytes.length) { end = i; break; }
  }
  if (end < 0 || read16(end + 4) || read16(end + 6) || read16(end + 8) !== read16(end + 10)) {
    throw new Error('Choose an ordinary, unencrypted .xlsx workbook.');
  }
  const entries = new Map();
  const decoder = new TextDecoder();
  let pointer = read32(end + 16);
  const count = read16(end + 10);
  if (count > 400 || pointer + read32(end + 12) > end) throw new Error('Workbook archive is too large or invalid.');
  for (let index = 0; index < count; index++) {
    if (pointer + 46 > end || read32(pointer) !== 0x02014b50) throw new Error('Workbook archive is invalid.');
    const length = read16(pointer + 28);
    const name = decoder.decode(bytes.subarray(pointer + 46, pointer + 46 + length));
    entries.set(name, { flags: read16(pointer + 8), method: read16(pointer + 10), compressed: read32(pointer + 20),
      size: read32(pointer + 24), offset: read32(pointer + 42) });
    pointer += 46 + length + read16(pointer + 30) + read16(pointer + 32);
  }
  return {
    async read(name) {
      const entry = entries.get(name);
      if (!entry) return null;
      const { flags, method, compressed, size, offset } = entry;
      if (flags & 1 || size > 2_000_000 || offset + 30 > bytes.length || read32(offset) !== 0x04034b50 || ![0, 8].includes(method)) {
        throw new Error('Workbook contains an unsupported, encrypted or oversized entry.');
      }
      const start = offset + 30 + read16(offset + 26) + read16(offset + 28);
      if (start + compressed > bytes.length) throw new Error('A workbook entry is incomplete.');
      const data = bytes.subarray(start, start + compressed);
      if (method === 0) {
        if (data.length !== size) throw new Error('Workbook entry size is invalid.');
        return decoder.decode(data);
      }
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      let total = 0, result = '';
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.length;
          if (total > size || total > 2_000_000) throw new Error('A workbook entry exceeded its size limit.');
          result += decoder.decode(value, { stream: true });
        }
      } finally { await reader.cancel().catch(() => {}); }
      if (total !== size) throw new Error('Workbook entry length is invalid.');
      return result + decoder.decode();
    }
  };
}

export async function openWorkbook(file) {
  const archive = await zipParts(file);
  const book = await archive.read('xl/workbook.xml');
  const links = await archive.read('xl/_rels/workbook.xml.rels');
  if (!book || !links) throw new Error('The file is missing the Excel workbook or worksheet records.');
  const document = xml(book);
  const relation = new Map(items(xml(links), 'Relationship').filter(row => row.getAttribute('TargetMode') !== 'External').map(row => [
    row.getAttribute('Id'), row.getAttribute('Target')
  ]));
  const sheets = items(document, 'sheet').map(sheet => {
    const id = Array.from(sheet.attributes).find(attribute => attribute.localName === 'id')?.value;
    const target = relation.get(id);
    const url = target && URL.parse(target, 'https://workbook.invalid/xl/');
    return { name: sheet.getAttribute('name'), path: url?.origin === 'https://workbook.invalid' && url.pathname.startsWith('/xl/') ? url.pathname.slice(1) : null };
  }).filter(row => row.path);
  if (!sheets.length) throw new Error('The workbook has no supported worksheets.');
  const date1904 = ['1', 'true'].includes(items(document, 'workbookPr')[0]?.getAttribute('date1904'));
  const sharedXml = await archive.read('xl/sharedStrings.xml');
  const strings = sharedXml ? items(xml(sharedXml), 'si').map(joinedText) : [];
  return { names: sheets.map(sheet => sheet.name), async csv(index) {
    if (!sheets[index]) throw new Error('Select a worksheet.');
    const sheetText = await archive.read(sheets[index].path);
    if (!sheetText) throw new Error('Worksheet content is missing.');
    const rows = [];
    for (const row of items(xml(sheetText), 'row')) {
      const values = [];
      for (const cell of items(row, 'c')) {
        const reference = /^[A-Z]{1,3}/.exec(cell.getAttribute('r') ?? '')?.[0];
        const column = reference ? [...reference].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0) - 1 : values.length;
        const type = cell.getAttribute('t');
        const raw = items(cell, 'v')[0]?.textContent;
        if (items(cell, 'f').length || type === 'e') throw new Error('Replace formulas and Excel errors with plain values before uploading.');
        if (raw == null && type !== 'inlineStr') continue;
        if (column >= 50) throw new Error('Worksheets must have at most 50 columns.');
        if (type === 's' && (!/^\d+$/.test(raw) || strings[Number(raw)] === undefined)) throw new Error('A shared workbook value is missing.');
        const value = type === 'inlineStr' ? joinedText(cell) : type === 's' ? strings[Number(raw)] : type === 'd' ? raw.slice(0, 10) : raw;
        values[column] = { type, value };
      }
      if (values.some(cell => cell?.value?.trim())) rows.push(values);
      if (rows.length > 1001) throw new Error('Uploads accept a header and up to 1,000 data rows.');
    }
    if (rows.length < 2) throw new Error('The selected sheet must contain a header and at least one data row.');
    const columns = rows[0].length;
    const dates = new Set(['sale_date', 'purchase_date', 'observed_at']);
    const quote = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
    return rows.map((row, index) => {
      if (row.length > columns) throw new Error('Every populated column needs a header.');
      return Array.from({ length: columns }, (_, column) => {
        const cell = row[column];
        if (cell && index && dates.has(rows[0][column]?.value.trim()) && (!cell.type || cell.type === 'n') && /^\d{1,6}(\.\d+)?$/.test(cell.value)) {
          const serial = Math.floor(Number(cell.value));
          if (!date1904 && serial === 60) throw new Error('The workbook contains the invalid Excel date 1900-02-29.');
          const epoch = Date.UTC(date1904 ? 1904 : 1899, date1904 ? 0 : 11, date1904 ? 1 : serial < 60 ? 31 : 30);
          return quote(new Date(epoch + serial * 86400000).toISOString().slice(0, 10));
        }
        return quote(cell?.value);
      }).join(',');
    }).join('\r\n');
  } };
}

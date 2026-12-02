import { esc, icon, table, field } from './ui.mjs';

export const templates = {
  products: { name: 'Products', header: 'name,brand,model,category,condition,storage,model_number,ean', detail: 'Add catalogue variants first.' },
  listings: { name: 'Listings', header: 'product_id,source_id,title,price,province,city,condition,status,url,observed_at', detail: 'Use product IDs from the catalogue export. Use manual as the source for manually captured records.' },
  sales: { name: 'Verified sales', header: 'product_id,scope,actual,sale_date,province,city,condition,source,method,evidence', detail: 'Use branch for private sales. Include an accepted evidence method and its reference.' }
};

// Preview respects escaped quotes, quoted line breaks and delimiters inside fields.
export function previewCsv(csv, limit = 6) {
  const rows = [];
  let row = [], value = '', quoted = false, closed = false;
  const text = csv.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  for (let i = 0; i < text.length && rows.length < limit; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else value += char;
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(value); value = ''; closed = false;
      if (char !== ',') { if (row.some(Boolean)) rows.push(row); row = []; }
    } else if (char === '"' && !value && !closed) quoted = true;
    else if (closed || char === '"') throw new Error('The uploaded data contains invalid CSV quoting.');
    else value += char;
  }
  if (quoted) throw new Error('A quoted CSV field was left open.');
  if (rows.length < limit && (row.length || value || closed)) rows.push([...row, value]);
  if (rows.length < 2 || rows[0].some(value => !value.trim())) throw new Error('Include a non-empty header and at least one data row.');
  return rows;
}

export function uploadPreview(csv) {
  const [headings, ...rows] = previewCsv(csv);
  return table(headings, rows.map(row => headings.map((_, column) => esc(row[column]))));
}

export function uploadForm(s) {
  const opts = Object.entries(templates).map(([key, value]) => [key, value.name]);
  const guide = Object.entries(templates).map(([key, value]) => '<li><a download="valuefindr-' + key + '-template.csv" href="data:text/csv;charset=utf-8,' +
    encodeURIComponent(value.header + '\r\n') + '">' + icon('download', 16) + esc(value.name) + ' template</a><p>' + esc(value.detail) + '</p></li>').join('');
  return '<div class="upload-grid"><section class="panel"><div class="panel-head"><div><h2>Import a file</h2><p>' +
    (s.mode === 'demo' ? 'Destination · Demo workspace' : 'Destination · Live workspace') + '</p></div></div>' +
    '<form id="upload-form" class="panel-form">' + field('type', 'Dataset', { items: opts, value: 'products', required: true }) +
    '<div class="upload-area"><label for="upload-file">' + icon('file', 25) + '<strong>Choose an Excel or CSV file</strong>' +
    '<small>.xlsx or .csv · up to 1,000 data rows</small></label><input id="upload-file" name="file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required></div>' +
    '<div id="sheet-picker"></div><p class="form-error" role="alert"></p><div id="upload-preview" aria-live="polite"></div>' +
    '<div class="form-actions"><button class="btn primary" type="submit" disabled>' + icon('check', 16) + 'Import records</button></div></form></section>' +
    '<section class="panel"><div class="panel-head"><div><h2>Download a template</h2><p>Open the template in Excel and keep the first row as the column names.</p></div></div>' +
    '<ul class="upload-templates">' + guide + '</ul></section></div>';
}

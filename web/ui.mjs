export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const nameOf = (data, id) => data.products.find(product => product.id === id)?.name ?? 'Unknown product';
const moneyFormatters = [0, 2].map(digits => new Intl.NumberFormat('en-ZA', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
const dateFormatter = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDateFormatter = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const countFormatter = new Intl.NumberFormat('en-ZA');
export const rand = (cents, digits = 0) => cents == null ? '—' : 'R' + moneyFormatters[digits === 2 ? 1 : 0].format(cents / 100).replace(/\s/g, ' ');
export const day = value => value ? dateFormatter.format(new Date(value)) : '—';
export const shortDay = value => value ? shortDateFormatter.format(new Date(value)) : '—';
export const number = value => countFormatter.format(Number(value));
export const between = (from, to) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86400000);
export const mean = values => values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
export const median = values => {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return !sorted.length ? null : sorted.length % 2 ? sorted[mid] : mean([sorted[mid - 1], sorted[mid]]);
};

const paths = {
  dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  boxes: 'm12 2 9 5v10l-9 5-9-5V7l9-5ZM3 7l9 5 9-5M12 12v10m-5-17 10 5',
  tag: 'M20 13 13 20a2 2 0 0 1-3 0l-7-7V3h10l7 7a2 2 0 0 1 0 3ZM7.5 7.5h.01',
  history: 'M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7m2-5v5l3 2',
  receipt: 'M5 3l2 2 2-2 3 2 3-2 2 2 2-2v18l-2-2-2 2-3-2-3 2-2-2-2 2Zm4 7h6m-6 4h6',
  calculator: 'M5 3h14v18H5z M8 7h8m-8 5h.01m4 0h.01m4 0h.01m-8 4h.01m4 0h.01m4 0h.01',
  bolt: 'm13 2-9 12h7l-1 8 10-12h-7l1-8z',
  store: 'M4 11v10h16V11M3 11l2-7h14l2 7M3 11a3 3 0 0 0 5 2 3 3 0 0 0 4 0 3 3 0 0 0 4 0 3 3 0 0 0 5-2M10 21v-5h4v5',
  layers: 'm12 2 10 5-10 5L2 7l10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5',
  file: 'M6 3h8l4 4v14H6z M14 3v5h4m-9 4h6m-6 4h6',
  settings: 'M10 3h4l1 3 3-1 2 3-2 3 2 3-2 3-3-1-1 3h-4l-1-3-3 1-2-3 2-3-2-3 2-3 3 1z M12 8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  pin: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Zm-7-2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  chevron: 'm6 9 6 6 6-6',
  next: 'm9 18 6-6-6-6',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  outside: 'M13 4h7v7m0-7-9 9m6 0v7H4V7h7',
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  calendar: 'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16',
  filter: 'M4 7h16M7 12h10m-7 5h4',
  chart: 'm3 16 6-6 4 4 7-8m-5 0h5v5',
  check: 'm5 12 4 4L19 6',
  shield: 'm12 2 8 4v6c0 5-8 10-8 10s-8-5-8-10V6l8-4Zm-4 9 3 3 5-5',
  phone: 'M7 2h10v20H7z M11 18h2',
  gamepad: 'M7 7h10c3 0 5 6 4 9s-3 2-7-1h-4c-4 3-6 4-7 1s1-9 4-9Zm1 3v4m-2-2h4m6-1h.01m2 2h.01',
  laptop: 'M5 4h14v12H5z M2 19h20',
  headphones: 'M4 15v-3a8 8 0 0 1 16 0v3m-16-2h4v7H4zm12 0h4v7h-4z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  search: 'M15 10a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-1 4 5 5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4',
  logout: 'M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4',
  eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm10-2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  activity: 'M2 12h5l3-7 4 14 3-7h5'
};
export const icon = (name, size = 18) => '<svg aria-hidden="true" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="' + (paths[name] ?? paths.boxes) + '"/></svg>';
const categoryIcons = { 'Mobile Phones': ['phone', 'purple'], Gaming: ['gamepad', 'blue'], Computers: ['laptop', 'mint'], Audio: ['headphones', 'peach'] };
export const productIcon = category => {
  const [name, colour] = categoryIcons[category] ?? ['boxes', 'slate'];
  return '<span class="product-icon ' + colour + '">' + icon(name, 19) + '</span>';
};
export const badge = (label, style = 'slate') => '<span class="badge ' + style + '">' + esc(label) + '</span>';
export const button = (label, action, glyph = 'plus', style = 'primary', extra = '') => '<button type="button" class="btn ' + style + '" data-action="' + esc(action) + '" ' + extra + '>' + icon(glyph, 16) + esc(label) + '</button>';
export const empty = (title, details = '') => '<div class="empty"><span class="product-icon purple">' + icon('boxes') + '</span><strong>' + esc(title) + '</strong>' + (details ? '<p>' + esc(details) + '</p>' : '') + '</div>';
export const table = (headings, rows, message = 'No matching records') => rows.length ? '<div class="table-wrap"><table><thead><tr>' +
  headings.map(heading => '<th scope="col">' + esc(heading) + '</th>').join('') + '</tr></thead><tbody>' +
  rows.map(row => '<tr>' + row.map(cell => '<td>' + cell + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : empty(message);
export const cell = (title, subtitle = '') => '<div class="cell"><strong>' + esc(title) + '</strong>' + (subtitle ? '<small>' + esc(subtitle) + '</small>' : '') + '</div>';
export const productCell = (product, subtitle = '') => '<div class="product-cell">' + productIcon(product?.category) + cell(product?.name ?? 'Unknown product', subtitle || product?.storage || product?.category) + '</div>';
export const header = (title, subtitle, actions = '') => '<div class="page-head"><div><h1>' + esc(title) + '</h1><p>' + esc(subtitle) + '</p></div>' + (actions ? '<div class="head-actions">' + actions + '</div>' : '') + '</div>';
export const panel = (title, subtitle, body, actions = '') => '<section class="panel"><div class="panel-head"><div><h2>' + esc(title) +
  '</h2>' + (subtitle ? '<p>' + esc(subtitle) + '</p>' : '') + '</div>' + actions + '</div>' + body + '</section>';

let fieldSequence = 0;
export function field(name, label, { items, value = '', type = 'text', required = false, placeholder = '', help = '', wide = false, min, max, step } = {}) {
  const id = 'field-' + ++fieldSequence;
  const attrs = ' name="' + esc(name) + '" id="' + id + '"' + (help ? ' aria-describedby="' + id + '-help"' : '') + (required ? ' required' : '') +
    (min == null ? '' : ' min="' + esc(min) + '"') + (max == null ? '' : ' max="' + esc(max) + '"') + (step == null ? '' : ' step="' + esc(step) + '"');
  const input = items ? '<select' + attrs + '>' + items.map(item => {
    const [key, display] = Array.isArray(item) ? item : [item, item];
    return '<option value="' + esc(key) + '"' + (String(key) === String(value) ? ' selected' : '') + '>' + esc(display) + '</option>';
  }).join('') + '</select>' : type === 'textarea' ? '<textarea' + attrs + ' placeholder="' + esc(placeholder) + '">' + esc(value) + '</textarea>' :
    '<input type="' + esc(type) + '"' + attrs + ' value="' + esc(value) + '" placeholder="' + esc(placeholder) + '">';
  return '<div class="field' + (wide ? ' wide' : '') + '"><label for="' + id + '">' + esc(label) + '</label>' + input +
    (help ? '<small id="' + id + '-help">' + esc(help) + '</small>' : '') + '</div>';
}

export const options = (list, label = 'Select…') => [['', label], ...list];
export const moneyField = (name, label, config = {}) => field(name, label, { type: 'number', min: 0, max: 9999999, step: '.01', placeholder: '0.00', ...config });

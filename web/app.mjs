import * as views from './views.mjs';
import { badge, between, button, day, esc, field, icon, moneyField, nameOf, options, rand, table } from './ui.mjs';
import { openWorkbook } from './workbook.mjs';
import { uploadPreview } from './uploads.mjs';

const root = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const initialFilters = () => ({ days: '60', province: '', city: '', source: '', category: '', brand: '', condition: '', advanced: false });
const valueInputs = () => ({ product_id: '', province: '', city: '', condition: '', costs: '', margin: '' });
const state = { user: null, session: {}, data: null, mode: 'live', page: 'dashboard', search: {}, pageNumbers: {}, filters: initialFilters(),
  benchmarkFilters: {}, benchmark: null,
  valueInputs: valueInputs(), value: null, admin: null };
const pages = { dashboard: views.dashboard, products: views.products, listings: views.listings, history: views.history, sales: views.sales,
  valuation: views.valuePage, deals: views.deals, benchmark: views.benchmark, sources: views.sources, reports: views.reports, settings: views.settings, uploads: views.uploads };
let toastTimer;
let screenRevision = 0;

async function api(path, { method = 'GET', body } = {}) {
  const url = new URL('/api/' + path, location.origin);
  url.searchParams.set('mode', state.mode);
  let response;
  try {
    response = await fetch(url, { method, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch { throw new Error('Could not reach ValueFindr. Check that the local server is running.'); }
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && state.user) {
      state.user = null;
      if (dialog.open) dialog.close();
      root.innerHTML = views.login(state.session, 'Your session expired. Sign in again.');
    }
    throw new Error(result.error ?? 'Something went wrong.');
  }
  return result;
}

function notify(message, error = false) {
  clearTimeout(toastTimer);
  notice.textContent = message;
  notice.classList.toggle('error', error);
  notice.hidden = false;
  toastTimer = setTimeout(() => { notice.hidden = true; }, 5500);
}

function render() {
  if (!state.user) { root.innerHTML = views.login(state.session); return; }
  root.innerHTML = views.shell(state, pages[state.page](state));
  if (state.page === 'dashboard') requestAnimationFrame(drawChart);
}

function renderContent() {
  document.querySelector('#content').innerHTML = pages[state.page](state);
  if (state.page === 'dashboard') requestAnimationFrame(drawChart);
}

async function reload() {
  const revision = ++screenRevision;
  const [data, benchmark] = await Promise.all([api('data'), state.page === 'benchmark' ?
    api('benchmark?' + new URLSearchParams(state.benchmarkFilters)) : null]);
  if (revision !== screenRevision) return;
  state.data = data;
  if (benchmark) state.benchmark = benchmark;
  if (state.page === 'settings' && state.user.role === 'admin') {
    const [users, audit] = await Promise.all([api('users'), api('audit')]);
    if (revision !== screenRevision) return;
    state.admin = { users, audit };
  }
  render();
}

async function route() {
  const page = location.hash.slice(1);
  state.page = Object.hasOwn(pages, page) && (page !== 'settings' || state.user?.role === 'admin') &&
    (page !== 'uploads' || state.edit) ? page : 'dashboard';
  if (!state.user) return;
  if (!state.data || state.page === 'settings' || state.page === 'benchmark') await reload();
  else { ++screenRevision; render(); }
  window.scrollTo(0, 0);
}

async function login(payload) {
  state.user = await api('session', { method: 'POST', body: payload });
  state.edit = state.user.role !== 'viewer';
  state.marketAdmin = state.user.organisation_id === 'cashcon';
  state.mode = state.session.demoEnabled ? 'demo' : 'live';
  await route();
}

const entry = (name, label, settings = {}) => field(name, label, settings);
const dropdown = (name, label, list, value = '', config = {}) => field(name, label, { items: options(list), value, ...config });
const productSelect = (value = '') => dropdown('product_id', 'Product', state.data.products.map(row => [row.id, row.name + (row.storage ? ' · ' + row.storage : '')]), value, { required: true });
const conditionSelect = (value = '') => dropdown('condition', 'Condition', state.data.options.conditions, value, { required: true });
const locationFields = (row = {}) => dropdown('province', 'Province', state.data.options.provinces, row.province ?? state.user.province, { required: true }) +
  entry('city', 'City', { value: row.city ?? state.user.city, required: true });
const dateField = (name, label, value = '', required = false) => entry(name, label, { type: 'date', value, required, max: state.data.today });
const methodField = () => dropdown('method', 'Verification method', state.data.options.evidenceMethods, '', { required: true });
const evidenceField = () => entry('evidence', 'Evidence reference', { required: true, help: 'Use a receipt or order reference. Omit personal details.' });
const modeNote = () => state.mode === 'demo' ? '<div class="modal-note">' + icon('eye', 15) + 'This record belongs to the demo workspace.</div>' : '';

function modal(title, subtitle, content) {
  if (dialog.open) dialog.close();
  dialog.innerHTML = '<div class="dialog-heading"><div><h2 id="dialog-title">' + esc(title) + '</h2>' + (subtitle ? '<p>' + esc(subtitle) + '</p>' : '') +
    '</div><button type="button" data-action="close" class="icon-button" aria-label="Close">' + icon('close', 21) + '</button></div>' + content;
  dialog.showModal();
}
const formOptions = new WeakMap();
function formModal(title, subtitle, fields, config) {
  modal(title, subtitle, '<form id="entry-form" class="dialog-body">' + (config.note === false ? '' : modeNote()) +
    '<div class="form-grid">' + fields + '</div><p class="form-error" role="alert"></p><div id="entry-result"></div><div class="form-actions">' +
    '<button class="btn secondary" data-action="close" type="button">Cancel</button><button class="btn primary" type="submit">' + esc(config.label) + '</button></div></form>');
  formOptions.set(dialog.querySelector('form'), config);
}

function details(rows) {
  return '<dl class="facts">' + rows.map(([label, value]) => '<div><dt>' + esc(label) + '</dt><dd>' + esc(value === '' || value == null ? '—' : value) + '</dd></div>').join('') + '</dl>';
}

function productForm() {
  formModal('Add product', 'Capture the specifications that distinguish this variant.', entry('name', 'Product name', { required: true }) +
    entry('brand', 'Brand', { required: true }) + entry('model', 'Model', { required: true }) +
    dropdown('category', 'Category', state.data.options.categories, '', { required: true }) + entry('subcategory', 'Subcategory') +
    entry('model_number', 'Manufacturer model number') + entry('ean', 'Barcode / EAN') + entry('storage', 'Storage', { placeholder: '128 GB' }) +
    entry('colour', 'Colour') + conditionSelect() + entry('image_url', 'Image link', { type: 'url', wide: true }) +
    entry('specifications', 'Product specifications', { type: 'textarea', wide: true }) +
    entry('description', 'Description', { type: 'textarea', wide: true }), { path: 'products', label: 'Save product', notice: 'Product added.' });
}

function listingForm(row = {}) {
  const isExisting = Boolean(row.id);
  if (!state.data.products.length) { notify('Add a product before capturing a listing.', true); return; }
  const history = isExisting ? state.data.history.filter(item => item.listing_id === row.id) : [];
  const related = row.url ? '<a class="text-link" href="' + esc(row.url) + '" target="_blank" rel="noreferrer">' + icon('outside', 16) + 'Open original listing</a>' : '';
  const observations = history.length ? table(['Price observation', 'Asking price'], history.map(item => [day(item.observed_at), rand(item.price, 2)])) : '';
  if (isExisting && (!state.edit || (!state.marketAdmin && !row.owner_org))) {
    modal(row.title, row.source_name, '<div class="dialog-body">' + details([
      ['Asking price', rand(row.price, 2)], ['Status', row.status], ['Location', row.city + ', ' + row.province],
      ['Last observed', day(row.last_seen)], ['Data confidence', row.confidence]
    ]) + observations + related + '</div>');
    return;
  }
  const locked = (name, value) => '<input type="hidden" name="' + name + '" value="' + esc(value) + '">';
  const catalog = isExisting ? entry('product_display', 'Product', { value: nameOf(state.data, row.product_id) }).replace('<input ', '<input readonly ') + locked('product_id', row.product_id) : productSelect();
  const source = isExisting ? entry('source_display', 'Marketplace', { value: row.source_name }).replace('<input ', '<input readonly ') + locked('source_id', row.source_id) :
    dropdown('source_id', 'Marketplace', state.data.sources.map(item => [item.id, item.name]), 'manual', { required: true });
  const status = row.status === 'confirmed sold' ? entry('status_display', 'Listing status', { value: 'Confirmed sold' }).replace('<input ', '<input readonly ') :
    dropdown('status', 'Listing status', state.data.options.listingStates, row.status ?? 'active', { required: true });
  formModal(isExisting ? 'Listing and price history' : 'Capture listing', 'Record the advertised asking price and where it came from.', catalog + source +
    entry('title', 'Original listing title', { value: row.title, required: true, wide: true }) +
    moneyField('price', 'Asking price (ZAR)', { value: row.price == null ? '' : (row.price / 100).toFixed(2), required: true, min: '.01' }) + status +
    locationFields(row) + entry('suburb', 'Suburb', { value: row.suburb }) + conditionSelect(row.condition) +
    dateField('observed_at', 'Observation date', state.data.today) + (isExisting ? locked('external_id', row.external_id) :
      state.marketAdmin ? entry('external_id', 'Marketplace listing ID') : '') +
    entry('url', 'Original listing link', { value: row.url, type: 'url' }) + entry('image_url', 'Listing image link', { value: row.image_url, type: 'url' }), {
      path: 'listings' + (isExisting ? '/' + row.id : ''), method: isExisting ? 'PUT' : 'POST', label: 'Save listing',
      notice: isExisting ? 'Listing updated.' : 'Listing captured.'
    });
  if (observations) dialog.querySelector('.form-grid').insertAdjacentHTML('afterend', '<div class="section-gap">' + related + observations + '</div>');
}

function reviewDeal(id) {
  const listing = state.data.listings.find(row => row.id === id);
  if (!listing) return;
  const stage = state.data.opportunities.find(row => row.listing_id === id)?.stage ?? 'saved';
  const title = 'Review opportunity';
  const subtitle = listing.title + ' · ' + rand(listing.price, 2) + ' asking price';
  const valuation = button('Open valuation', 'value-product', 'calculator', 'secondary', 'data-id="' + esc(listing.product_id) + '"');
  if (!state.edit) {
    modal(title, subtitle, '<div class="dialog-body">' + details([['Stage', stage]]) + valuation + '</div>');
    return;
  }
  formModal(title, subtitle, dropdown('stage', 'Branch stage', state.data.options.opportunityStages.map(value =>
    [value, value[0].toUpperCase() + value.slice(1)]), stage, { required: true, help: 'Record the transaction separately to verify the actual sale price.' }),
  { path: 'opportunities/' + id, method: 'PUT', label: 'Save stage', notice: 'Opportunity stage saved.' });
  dialog.querySelector('.form-actions').insertAdjacentHTML('afterbegin', valuation);
}

function saleForm() {
  if (!state.data.products.length) { notify('Add a product before recording a sale.', true); return; }
  formModal('Record a verified sale', 'Use evidence that shows the actual amount paid.', productSelect() +
    dropdown('scope', 'Visibility', state.marketAdmin ? [['branch', 'Private to this branch'], ['market', 'Market evidence']] : [['branch', 'Private to this workspace']], 'branch', { required: true }) +
    dropdown('listing_id', 'Linked listing (optional)', state.data.listings.map(item => [item.id, item.title + ' · ' + item.source_name + ' · ' + rand(item.price, 2)]), '', { help: 'Choose a listing for the selected product.' }) +
    moneyField('actual', 'Actual selling price (ZAR)', { required: true, min: '.01' }) + moneyField('advertised', 'Original asking price (ZAR)') +
    dateField('sale_date', 'Sale date', state.data.today, true) + locationFields() + conditionSelect() + entry('source', 'Sale source', { required: true }) +
    methodField() + evidenceField() + moneyField('purchase', 'Purchase price (ZAR)') + dateField('purchase_date', 'Purchase date') +
    moneyField('costs', 'Additional costs (ZAR)'), { path: 'sales', label: 'Save verified sale', notice: 'Sale recorded.' });
}

function stockForm() {
  if (!state.data.products.length) { notify('Add a product before recording a purchase.', true); return; }
  formModal('Record branch purchase', 'This inventory record belongs to your branch.', productSelect() + conditionSelect() +
    moneyField('purchase', 'Purchase price (ZAR)', { required: true }) + moneyField('expected', 'Expected resale (ZAR)', { required: true, min: '.01' }) +
    moneyField('costs', 'Repairs and other costs (ZAR)') + dateField('purchase_date', 'Purchase date', state.data.today, true),
    { path: 'inventory', label: 'Save purchase', notice: 'Branch purchase recorded.' });
}

function stockSaleForm(id) {
  const stock = state.data.inventory.find(row => row.id === id);
  if (!stock) return;
  formModal('Record branch sale', nameOf(state.data, stock.product_id), moneyField('actual', 'Actual selling price (ZAR)', { required: true, min: '.01' }) +
    dateField('sale_date', 'Sale date', state.data.today, true) + methodField() + evidenceField() + moneyField('costs', 'Additional sale costs (ZAR)'),
    { path: 'inventory/' + id + '/sale', label: 'Complete sale', notice: 'Branch sale recorded.' });
}

const uploads = new WeakMap();
async function previewUpload(form, selectedSheet) {
  const error = form.querySelector('.form-error');
  const preview = form.querySelector('#upload-preview');
  const picker = form.querySelector('#sheet-picker');
  const submit = form.querySelector('button[type=submit]');
  const file = form.elements.file.files[0];
  const run = { workbook: selectedSheet == null ? null : uploads.get(form)?.workbook, csv: null };
  uploads.set(form, run);
  submit.disabled = true;
  preview.innerHTML = '';
  error.textContent = '';
  if (selectedSheet == null) picker.innerHTML = '';
  if (!file) return;
  try {
    const name = file.name.toLowerCase();
    if (name.endsWith('.xlsx')) {
      run.workbook ??= await openWorkbook(file);
      if (!form.isConnected || uploads.get(form) !== run) return;
      if (selectedSheet == null && run.workbook.names.length > 1) {
        picker.innerHTML = field('sheet', 'Worksheet', { items: run.workbook.names.map((label, index) => [index, label]), value: 0 });
      }
      run.csv = await run.workbook.csv(Number(selectedSheet ?? 0));
    } else if (name.endsWith('.csv')) {
      if (file.size > 650000) throw new Error('CSV files must be under 650 KB.');
      run.csv = await file.text();
    } else throw new Error('Choose an .xlsx or .csv file.');
    if (!form.isConnected || uploads.get(form) !== run) return;
    if (new TextEncoder().encode(JSON.stringify({ type: 'products', csv: run.csv })).length > 745000) throw new Error('The extracted data exceeds the upload size limit.');
    preview.innerHTML = '<h3>Data preview</h3><p>First five data rows</p>' + uploadPreview(run.csv);
    submit.disabled = false;
  } catch (failure) {
    if (uploads.get(form) === run) error.textContent = failure.message;
  }
}

const handleAction = async (action, id, element) => {
  switch (action) {
    case 'demo-login':
      element.disabled = true;
      try { await login({ email: 'demo@valuefindr.test', password: 'ValueFindr-Demo-1422' }); }
      finally { element.disabled = false; }
      break;
    case 'close': dialog.close(); break;
    case 'menu':
      element.setAttribute('aria-expanded', String(root.querySelector('.shell').classList.toggle('menu-open')));
      break;
    case 'account':
      modal('Your account', state.user.email, '<div class="dialog-body">' + details([['Role', state.user.role], ['Branch', state.user.branch_name]]) +
        '<div class="form-actions">' + button('Sign out', 'logout', 'logout', 'secondary') + '</div></div>');
      break;
    case 'logout':
      await api('session', { method: 'DELETE' });
      Object.assign(state, { user: null, data: null, admin: null, value: null, filters: initialFilters(), search: {}, pageNumbers: {},
        benchmarkFilters: {}, benchmark: null, valueInputs: valueInputs() });
      dialog.close();
      render();
      break;
    case 'mode':
      modal('Choose a workspace', 'Demo and live records are stored separately.', '<div class="dialog-body mode-options">' +
        button('Demo data', 'switch-mode', 'eye', state.mode === 'demo' ? 'primary' : 'secondary', 'data-id="demo"') +
        button('Live workspace', 'switch-mode', 'activity', state.mode === 'live' ? 'primary' : 'secondary', 'data-id="live"') + '</div>');
      break;
    case 'switch-mode':
      if (id !== state.mode) {
        state.mode = id;
        state.filters = initialFilters();
        state.value = null;
        state.valueInputs = valueInputs();
        state.search = {};
        state.pageNumbers = {};
        state.benchmarkFilters = {};
        state.benchmark = null;
        await reload();
        notify(id === 'demo' ? 'Demo workspace opened.' : 'Live workspace opened.');
      }
      dialog.close();
      break;
    case 'filters': state.filters.advanced = !state.filters.advanced; renderContent(); break;
    case 'list-page':
      state.pageNumbers[id] = Number(element.dataset.page);
      renderContent();
      [...document.querySelectorAll('[data-action="list-page"]')].find(button => button.dataset.id === id && !button.disabled)?.focus();
      break;
    case 'new-product': productForm(); break;
    case 'view-product': {
      const product = state.data.products.find(row => row.id === id);
      if (!product) return;
      modal(product.name, product.brand + ' · ' + product.category, '<div class="dialog-body">' + details([
        ['Model', product.model], ['Storage', product.storage], ['Model number', product.model_number], ['Barcode', product.ean], ['Colour', product.colour],
        ['Condition', product.condition], ['Subcategory', product.subcategory], ['Specifications', product.specifications], ['Description', product.description], ['Product ID', product.id]
      ]) + '<div class="form-actions">' + button('Open valuation', 'value-product', 'calculator', 'primary', 'data-id="' + esc(id) + '"') + '</div></div>');
      break;
    }
    case 'match':
      formModal('Match product specifications', 'Match a barcode, model number with storage, or brand, model and storage.',
        ['brand', 'model', 'model_number', 'ean', 'storage'].map((name, index) => field(name, ['Brand', 'Model', 'Model number', 'Barcode / EAN', 'Storage'][index])).join(''),
        { path: 'products/match', label: 'Find match', note: false, show: result => result.product ?
          '<div class="result-inline">' + badge('Exact match', 'mint') + ' ' + esc(result.product.name + ' ' + result.product.storage) + '</div>' :
          '<div class="result-inline">' + badge('No unambiguous match', 'peach') + '</div>' });
      break;
    case 'new-listing': listingForm(); break;
    case 'view-listing': listingForm(state.data.listings.find(row => row.id === id)); break;
    case 'review-deal': reviewDeal(id); break;
    case 'new-sale': saleForm(); break;
    case 'view-sale': {
      const sale = state.data.transactions.find(row => row.id === id);
      if (!sale) return;
      modal(nameOf(state.data, sale.product_id), state.mode === 'demo' ? 'Simulated sale record' : 'Verified sale record', '<div class="dialog-body">' + details([
        ['Actual selling price', rand(sale.actual, 2)], ['Original asking price', rand(sale.advertised, 2)], ['Sale date', day(sale.sale_date)], ['Source', sale.source],
        ['Verification method', sale.method], ['Evidence reference', sale.evidence], ['Location', sale.city + ', ' + sale.province],
        ['Purchase price', rand(sale.purchase, 2)], ['Gross profit', rand(sale.grossProfit, 2)], ['Days held', sale.daysHeld]
      ]) + '</div>');
      break;
    }
    case 'value-product':
      state.value = null;
      state.valueInputs = { ...valueInputs(), product_id: id, condition: state.data.products.find(row => row.id === id)?.condition ?? '' };
      if (dialog.open) dialog.close();
      if (state.page === 'valuation') renderContent(); else location.hash = 'valuation';
      break;
    case 'snapshots': {
      const snapshots = await api('valuation/snapshots');
      modal('Saved valuations', 'Calculation history for this branch.', '<div class="dialog-body">' +
        table(['Product', 'Saved', 'Resale estimate', 'Score', 'Version'], snapshots.map(row => [
          esc(nameOf(state.data, row.product_id)), day(row.created_at), rand(row.result.resale), row.result.score ?? '—', esc(row.version)
        ]), 'No saved valuations') + '</div>');
      break;
    }
    case 'new-stock': stockForm(); break;
    case 'sell-stock': stockSaleForm(id); break;
    case 'toggle-source': {
      const source = state.data.sources.find(row => row.id === id);
      if (!source) return;
      await api('sources/' + id, { method: 'PUT', body: { enabled: !source.enabled } });
      await reload();
      notify(source.enabled ? 'Connector disabled.' : 'Connector enabled.');
      break;
    }
    case 'enable-sources': {
      element.disabled = true;
      try {
        const result = await api('sources/enable-all', { method: 'POST' });
        await reload();
        notify(result.enabled.length ? result.enabled.length + ' feed(s) enabled. ' + result.missing.length + ' await configuration.' :
          'All seven marketplace sources still need authorised feed endpoints.');
      } finally { element.disabled = false; }
      break;
    }
    case 'collect-sources': {
      element.disabled = true;
      try {
        const result = await api('sources/collect', { method: 'POST' });
        await reload();
        notify('Collection finished. ' + result.filter(row => row.status === 'error').length + ' feed error(s).');
      } finally { element.disabled = false; }
      break;
    }
    case 'branch':
      formModal('Edit workspace details', 'Use the location that appears on your private branch sales.',
        field('name', 'Workspace name', { value: state.user.branch_name, required: true, wide: true }) + locationFields(state.user),
        { path: 'branch', method: 'PUT', label: 'Save workspace', notice: 'Workspace details saved.', note: false, updateUser: true });
      break;
    case 'rule':
      formModal('Category buying rule', 'Set the default target gross margin for this branch.',
        dropdown('category', 'Category', state.data.options.categories, '', { required: true }) +
        field('margin', 'Target gross margin (%)', { type: 'number', required: true, value: 35, min: 0, max: 100 }),
        { path: 'rules', method: 'PUT', label: 'Save rule', notice: 'Category rule saved.', note: false });
      break;
    case 'new-user':
      formModal('Add branch user', 'Give a colleague access to this branch.',
        field('email', 'Email address', { type: 'email', required: true }) +
        dropdown('role', 'Role', state.data.options.roles, 'viewer', { required: true }) +
        field('password', 'Password', { type: 'password', required: true, help: 'Use at least 12 characters and share securely.' }),
        { path: 'users', label: 'Create user', notice: 'Branch user created.', note: false });
      break;
  }
};

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (button) handleAction(button.dataset.action, button.dataset.id, button).catch(error => notify(error.message, true));
});

document.addEventListener('input', event => {
  const input = event.target;
  if (!input.dataset.search) return;
  state.search[input.dataset.search] = input.value;
  state.pageNumbers[input.dataset.search] = 1;
  const position = input.selectionStart;
  renderContent();
  const replacement = document.querySelector('input[data-search]');
  replacement.focus();
  replacement.setSelectionRange(position, position);
});

document.addEventListener('change', event => {
  if (event.target.form?.id === 'upload-form') {
    if (event.target.name === 'file') void previewUpload(event.target.form);
    if (event.target.name === 'sheet') void previewUpload(event.target.form, event.target.value);
    return;
  }
  if (event.target.form?.id !== 'dashboard-filters') return;
  state.filters[event.target.name] = event.target.value;
  if (event.target.name === 'province') state.filters.city = '';
  renderContent();
  document.querySelector('#dashboard-filters [name="' + event.target.name + '"]')?.focus();
});

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!['login-form', 'entry-form', 'value-form', 'calculator', 'benchmark-filters', 'upload-form'].includes(form.id)) return;
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(form));
  const control = event.submitter;
  const errorOutput = form.querySelector('.form-error');
  if (errorOutput) errorOutput.textContent = '';
  if (control) control.disabled = true;
  try {
    if (form.id === 'upload-form') {
      const content = uploads.get(form)?.csv;
      if (!content) throw new Error('Choose a file and check its preview before importing.');
      const result = await api('import', { method: 'POST', body: { type: payload.type, csv: content } });
      await reload();
      notify(result.count + (result.count === 1 ? ' record imported.' : ' records imported.'));
    }
    if (form.id === 'login-form') await login(payload);
    if (form.id === 'entry-form') {
      const config = formOptions.get(form);
      const result = await api(config.path, { method: config.method ?? 'POST',
        body: config.transform ? await config.transform(payload, form) : payload });
      if (config.show) form.querySelector('#entry-result').innerHTML = config.show(result);
      else {
        if (config.updateUser) Object.assign(state.user, { branch_name: result.name, city: result.city, province: result.province });
        dialog.close();
        await reload();
        notify(typeof config.notice === 'function' ? config.notice(result) : config.notice);
      }
    }
    if (form.id === 'value-form') {
      state.valueInputs = payload;
      state.value = await api('valuation', { method: 'POST', body: { ...payload, save: control?.value === 'save' } });
      renderContent();
      if (state.value.snapshot_id) notify('Valuation saved.');
    }
    if (form.id === 'benchmark-filters') {
      const revision = screenRevision;
      const result = await api('benchmark?' + new URLSearchParams(payload));
      if (revision === screenRevision && state.page === 'benchmark') {
        state.benchmark = result;
        state.benchmarkFilters = payload;
        state.pageNumbers.benchmark = 1;
        renderContent();
      }
    }
    if (form.id === 'calculator') {
      const cents = key => Math.round(Number(payload[key] || 0) * 100);
      const costs = ['repair', 'cleaning', 'transport', 'other'].reduce((sum, key) => sum + cents(key), 0);
      const gross = cents('resale') - cents('purchase') - costs;
      const ceiling = Math.max(0, Math.floor(cents('resale') * (100 - Number(payload.margin)) / 100 - costs));
      form.querySelector('#profit-result').innerHTML = details([['Gross profit', rand(gross, 2)],
        ['Gross margin', (100 * gross / cents('resale')).toFixed(1) + '%'], ['Buying ceiling', rand(ceiling, 2)]]);
    }
  } catch (error) {
    if (errorOutput?.isConnected) errorOutput.textContent = error.message;
    else notify(error.message, true);
  } finally {
    if (control) control.disabled = false;
  }
});

function drawChart() {
  const canvas = document.querySelector('#price-chart');
  if (!canvas) return;
  const values = views.chartSeries(state);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (w < 80 || h < 30) return;
  const dpi = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpi);
  canvas.height = Math.round(h * dpi);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpi, dpi);
  const end = w - 15, left = 47, bottom = h - 32, top = 18;
  let highest = Math.max(0, ...values.flatMap(row => [row.ask ?? 0, row.sold ?? 0]));
  highest = Math.max(100000, Math.ceil(highest / 200000) * 200000);
  const x = index => left + (end - left) * index / (values.length - 1);
  const y = price => bottom - (bottom - top) * price / highest;
  ctx.font = '11px "Segoe UI", sans-serif';
  ctx.strokeStyle = '#e9ebf3';
  ctx.fillStyle = '#667188';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const price = highest * i / 4;
    ctx.fillText(price ? 'R' + (price / 100000).toFixed(price % 100000 === 0 ? 0 : 1) + 'k' : 'R0', left - 9, y(price));
    ctx.beginPath(); ctx.moveTo(left, y(price)); ctx.lineTo(end, y(price)); ctx.stroke();
  }
  values.forEach(({ label }, index) => {
    if (w < 410 && index % 2 && index !== values.length - 1) return;
    ctx.textAlign = index === values.length - 1 ? 'right' : 'center';
    ctx.fillText(label, x(index), bottom + 17);
  });
  for (const [key, colour] of [['ask', '#6654ef'], ['sold', '#078c74']]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2.5;
    let previous = null;
    values.forEach((row, index) => {
      if (row[key] == null) { previous = null; return; }
      const coordinate = [x(index), y(row[key])];
      if (previous) {
        ctx.beginPath(); ctx.moveTo(...previous);
        const middle = (previous[0] + coordinate[0]) / 2;
        ctx.bezierCurveTo(middle, previous[1], middle, coordinate[1], ...coordinate);
        ctx.stroke();
      }
      previous = coordinate;
    });
    ctx.fillStyle = colour;
    values.forEach((row, i) => {
      if (row[key] == null) return;
      ctx.beginPath(); ctx.arc(x(i), y(row[key]), 3.2, 0, Math.PI * 2); ctx.fill();
    });
  }
  const detail = document.querySelector('#chart-detail');
  canvas.setAttribute('aria-label', 'Market prices. ' + values.map(row => row.label + ', asking ' + rand(row.ask) + ', sales ' + rand(row.sold)).join('. '));
  canvas.onpointermove = event => {
    const index = Math.max(0, Math.min(values.length - 1, Math.round((event.offsetX - left) / (end - left) * (values.length - 1))));
    const row = values[index];
    detail.textContent = row.label + '  ·  Asking ' + rand(row.ask) + '  ·  Sale ' + rand(row.sold);
    detail.hidden = false;
  };
  canvas.onpointerleave = () => { detail.hidden = true; };
}

window.addEventListener('resize', () => requestAnimationFrame(drawChart));
window.addEventListener('hashchange', () => route().catch(error => notify(error.message, true)));

try {
  const query = new URLSearchParams(location.search);
  const failure = {
    expired: 'That Google sign-in attempt expired. Try again.',
    cancelled: 'Google sign-in was cancelled.',
    existing: 'This email already has an account. Sign in with its password.',
    failed: 'Google could not verify your sign-in. Try again.'
  }[query.get('google')];
  const forceLive = query.get('workspace') === 'live';
  if (failure || forceLive) history.replaceState(null, '', location.pathname + location.hash);
  state.session = await api('session');
  state.demoEnabled = state.session.demoEnabled;
  if (state.session.user) {
    state.user = state.session.user;
    state.edit = state.user.role !== 'viewer';
    state.marketAdmin = state.user.organisation_id === 'cashcon';
    state.mode = state.demoEnabled && state.marketAdmin && !forceLive ? 'demo' : 'live';
    await route();
  } else root.innerHTML = views.login(state.session, failure);
} catch (error) {
  root.innerHTML = views.login(state.session, error.message);
}

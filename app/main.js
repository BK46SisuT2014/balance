// Balance: the page. Opens the workbook, lets you bill, import the bank statement
// and see balances, then saves the workbook back. Nothing leaves the browser.

import * as L from './logic.js';
import { readModel, writeModel, newWorkbook, readMembers, mergeMembers } from './workbook.js';
import { invoiceHtml, esc } from './invoice.js';

/* global ExcelJS */

const state = {
  wb: null,          // ExcelJS workbook
  model: null,       // plain data
  fileName: '',
  handle: null,      // File System Access handle when available (desktop Chrome/Edge)
  dirty: false,
  bankFilter: 'todo',
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const today = () => L.todayHelsinki();

const ACCOUNTS = ['turnausmaksut', 'pelivarustemaksut', 'toimintamaksut'];
const STATUS_LABEL = {
  viite: 'Viitteellä',
  nimi: 'Nimellä',
  vahvistettu: 'Vahvistettu',
  ehdotus: 'Tarkista',
  kohdistamaton: 'Kohdistamatta',
  meno: 'Meno',
  muu: 'Muu tulo',
};

// ---------- status line and dirty flag ----------

function toast(msg, kind = 'info') {
  const el = $('#toast');
  el.textContent = msg;
  el.dataset.kind = kind;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 6000);
}

function setDirty(v = true) {
  state.dirty = v;
  $('#save').disabled = !state.model;
  $('#save').classList.toggle('attention', v);
  $('#file-state').textContent = state.model
    ? `${state.fileName}${v ? ' · tallentamattomia muutoksia' : ' · tallennettu'}`
    : 'Ei avattua työkirjaa';
}

window.addEventListener('beforeunload', (e) => {
  if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
});

// ---------- open / new / save ----------

async function loadBuffer(buf, name, handle = null) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const model = readModel(wb);
  state.wb = wb;
  state.model = model;
  state.fileName = name;
  state.handle = handle;
  setDirty(false);
  if (model.missing.length) toast(`Työkirjasta puuttui välilehtiä, ne lisätään tallennettaessa: ${model.missing.join(', ')}`);
  renderAll();
}

async function openWorkbook() {
  if (state.dirty && !confirm('Tallentamattomat muutokset menetetään. Jatketaanko?')) return;
  if (window.showOpenFilePicker) {
    try {
      const [h] = await window.showOpenFilePicker({ types: [{ description: 'Excel', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] });
      const f = await h.getFile();
      await loadBuffer(await f.arrayBuffer(), f.name, h);
    } catch (err) {
      if (err.name !== 'AbortError') toast(`Avaaminen epäonnistui: ${err.message}`, 'error');
    }
  } else {
    $('#open-input').click();
  }
}

$('#open-input').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try { await loadBuffer(await f.arrayBuffer(), f.name); }
  catch (err) { toast(`Avaaminen epäonnistui: ${err.message}`, 'error'); }
});

function createWorkbook() {
  if (state.dirty && !confirm('Tallentamattomat muutokset menetetään. Jatketaanko?')) return;
  state.wb = newWorkbook(ExcelJS);
  state.model = readModel(state.wb);
  state.fileName = `balance-${today().slice(0, 4)}.xlsx`;
  state.handle = null;
  setDirty(true);
  renderAll();
  toast('Uusi työkirja luotu. Täytä ensin Asetukset ja tuo pelaajat jäsenlistasta.');
}

async function saveWorkbook() {
  if (!state.model) return;
  writeModel(state.wb, state.model);
  const buf = await state.wb.xlsx.writeBuffer();
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const blob = new Blob([buf], { type });
  try {
    if (state.handle && state.handle.createWritable) {
      const w = await state.handle.createWritable();
      await w.write(blob);
      await w.close();
      setDirty(false);
      toast('Tallennettu samaan tiedostoon.');
      return;
    }
    const file = new File([blob], state.fileName, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: state.fileName });
      setDirty(false);
      toast('Valitse OneDrive ja korvaa vanha tiedosto.');
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = state.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    setDirty(false);
    toast('Tiedosto ladattu. Siirrä se OneDriveen vanhan tilalle.');
  } catch (err) {
    if (err.name !== 'AbortError') toast(`Tallennus epäonnistui: ${err.message}`, 'error');
  }
}

$('#open').addEventListener('click', openWorkbook);
$('#new').addEventListener('click', createWorkbook);
$('#save').addEventListener('click', saveWorkbook);

// ---------- tabs ----------

function showTab(id) {
  $$('[role="tab"]').forEach((b) => {
    const on = b.dataset.tab === id;
    b.setAttribute('aria-selected', on);
    b.tabIndex = on ? 0 : -1;
  });
  $$('[role="tabpanel"]').forEach((p) => { p.hidden = p.id !== id; });
}
$$('[role="tab"]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('[role="tablist"]').addEventListener('keydown', (e) => {
  const tabs = $$('[role="tab"]');
  const i = tabs.indexOf(document.activeElement);
  if (i < 0) return;
  const next = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : -1;
  if (next >= 0) { tabs[next].focus(); showTab(tabs[next].dataset.tab); e.preventDefault(); }
});

// ---------- helpers ----------

const players = () => state.model.players;
const activePlayers = () => players().filter((p) => String(p.active || 'kyllä').toLowerCase() !== 'ei');
const playerName = (id) => players().find((p) => String(p.id) === String(id))?.name || `#${id}`;
const settings = () => state.model.settings;

function nextInvoiceNumber() {
  const s = settings();
  let n = Number(s.seuraava_laskunro) || 1;
  const taken = new Set(state.model.invoices.map((i) => i.number));
  while (taken.has(L.invoiceNumber(s.laskunro_etuliite, n))) n++;
  s.seuraava_laskunro = n + 1;
  return L.invoiceNumber(s.laskunro_etuliite, n);
}

function addInvoice({ invoice, charges }) {
  state.model.invoices.push(invoice);
  // Keep only the fields stored in the workbook.
  state.model.charges.push(...charges.map(({ month, ...c }) => c));
}

function playerCheckboxes(container, name, preselect = () => true) {
  container.innerHTML = activePlayers().map((p) => `
    <label class="check"><input type="checkbox" name="${name}" value="${esc(p.id)}" ${preselect(p) ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')
    || '<p class="muted">Ei pelaajia. Tuo pelaajat Pelaajat-välilehdellä.</p>';
}

// ---------- overview ----------

function renderOverview() {
  const el = $('#overview-body');
  if (!state.model) { el.innerHTML = '<p class="muted">Avaa työkirja tai luo uusi.</p>'; return; }
  const d = today();
  const rows = players().map((p) => ({ p, b: L.playerBalance(p.id, state.model.charges, state.model.bank, d) }));
  const sum = (k) => L.round2(rows.reduce((s, r) => s + r.b[k], 0));
  const unhandled = state.model.bank.filter((t) => t.status === 'ehdotus' || t.status === 'kohdistamaton').length;
  el.innerHTML = `
    <div class="cards">
      <div class="card"><span>Laskutettu</span><strong>${L.euro(sum('billed'))}</strong></div>
      <div class="card"><span>Hyvitykset</span><strong>${L.euro(sum('credited'))}</strong></div>
      <div class="card"><span>Maksettu</span><strong>${L.euro(sum('paid'))}</strong></div>
      <div class="card"><span>Avoinna</span><strong>${L.euro(sum('open'))}</strong></div>
      <div class="card ${sum('overdue') > 0 ? 'warn' : ''}"><span>Erääntynyt</span><strong>${L.euro(sum('overdue'))}</strong></div>
    </div>
    ${unhandled ? `<p class="notice">Pankissa on ${unhandled} maksua, jotka odottavat tarkistusta. <button type="button" class="link" data-goto="tab-bank">Avaa Pankki</button></p>` : ''}
    <div class="table-wrap"><table>
      <caption class="sr-only">Pelaajien saldot ${L.fiDate(d)}</caption>
      <thead><tr><th>Pelaaja</th><th class="num">Laskutettu</th><th class="num">Hyvitys</th><th class="num">Maksettu</th><th class="num">Avoinna</th><th class="num">Erääntynyt</th><th><span class="sr-only">Toiminnot</span></th></tr></thead>
      <tbody>${rows.map(({ p, b }) => `
        <tr class="${b.overdue > 0 ? 'late' : ''}">
          <th scope="row">${esc(p.name)}</th>
          <td class="num">${L.euro(b.billed)}</td><td class="num">${L.euro(b.credited)}</td><td class="num">${L.euro(b.paid)}</td>
          <td class="num">${L.euro(b.open)}</td><td class="num">${b.overdue > 0 ? L.euro(b.overdue) : '–'}</td>
          <td>${b.overdue > 0 ? `<button type="button" class="small" data-remind="${esc(p.id)}">Muistutus</button>` : ''}</td>
        </tr>`).join('')}</tbody>
    </table></div>
    <p class="muted">Saldot ${L.fiDate(d)}. Maksut ja hyvitykset kohdistetaan vanhimpaan veloitukseen ensin. Vain viitteellä, nimellä tai käsin vahvistetut maksut lasketaan.</p>`;
}

$('#overview-body').addEventListener('click', (e) => {
  const go = e.target.closest('[data-goto]');
  if (go) { showTab(go.dataset.goto); return; }
  const btn = e.target.closest('[data-remind]');
  if (!btn) return;
  const p = players().find((x) => String(x.id) === btn.dataset.remind);
  const b = L.playerBalance(p.id, state.model.charges, state.model.bank, today());
  const inv = state.model.invoices.find((i) => String(i.playerId) === String(p.id) && i.reference);
  $('#reminder-text').value = L.reminderText(p, b, inv?.reference || '');
  $('#reminder-dialog').showModal();
});

$('#reminder-copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('#reminder-text').value);
  toast('Kopioitu. Liitä viesti WhatsAppiin perheelle.');
});

// ---------- billing ----------

function renderBilling() {
  const el = $('#billing-body');
  if (!state.model) { el.hidden = true; return; }
  el.hidden = false;
  const s = settings();
  const hasSeason = new Set(state.model.invoices.filter((i) => i.type === 'kausi').map((i) => String(i.playerId)));
  playerCheckboxes($('#season-players'), 'season', (p) => !hasSeason.has(String(p.id)));
  playerCheckboxes($('#event-players'), 'event', () => false);
  $('#season-date').value ||= today();
  $('#event-date').value ||= today();
  $('#event-due').value ||= L.addDays(today(), Number(s.maksuaika) || 14);
  $('#event-account').innerHTML = ACCOUNTS.map((a) => `<option>${a}</option>`).join('');
  $('#old-player').innerHTML = players().map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  $('#old-date').value ||= today();
  $('#season-info').textContent = `${L.parseMonths(s.kuukaudet).length} kk × ${L.euro(s.kuukausimaksu)}. Sponsorihyvitys otetaan Pelaajat-välilehdeltä.`;
  renderInvoiceList();
}

function renderInvoiceList() {
  const list = [...state.model.invoices].sort((a, b) => b.number.localeCompare(a.number));
  $('#invoice-list').innerHTML = list.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th><span class="sr-only">Valitse</span></th><th>Nro</th><th>Pelaaja</th><th>Pvm</th><th class="num">Summa</th><th>Viite</th><th>Lähetetty</th><th><span class="sr-only">Toiminnot</span></th></tr></thead>
      <tbody>${list.map((i) => `
        <tr>
          <td><input type="checkbox" name="pick-invoice" value="${esc(i.number)}" aria-label="Valitse lasku ${esc(i.number)}"></td>
          <td>${esc(i.number)}</td><td>${esc(i.name)}</td><td>${L.fiDate(i.date)}</td><td class="num">${L.euro(i.total)}</td>
          <td>${i.reference ? L.formatReference(i.reference) : '<span class="muted">ei</span>'}</td>
          <td>${i.sent ? L.fiDate(i.sent) : `<button type="button" class="small" data-sent="${esc(i.number)}">Merkitse lähetetyksi</button>`}</td>
          <td class="actions"><button type="button" class="small" data-show="${esc(i.number)}">Näytä</button>
            ${i.sent ? '' : `<button type="button" class="small danger" data-delete="${esc(i.number)}">Poista</button>`}</td>
        </tr>`).join('')}</tbody>
    </table></div>` : '<p class="muted">Ei vielä laskuja.</p>';
}

$('#season-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const ids = $$('input[name="season"]:checked').map((c) => c.value);
  if (!ids.length) { toast('Valitse ainakin yksi pelaaja.', 'error'); return; }
  const date = $('#season-date').value;
  const made = [];
  try {
    for (const id of ids) {
      const player = players().find((p) => String(p.id) === id);
      const number = nextInvoiceNumber();
      addInvoice(L.buildSeasonInvoice({ settings: settings(), player, number, date }));
      made.push(number);
    }
  } catch (err) { toast(err.message, 'error'); return; }
  setDirty();
  renderAll();
  toast(`Luotiin ${made.length} kausilaskua. Avaa ne Näytä-napista ja tulosta PDF:ksi.`);
  showInvoices(made);
});

$('#event-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const ids = $$('input[name="event"]:checked').map((c) => c.value);
  const description = $('#event-desc').value.trim();
  const amount = L.parseAmount($('#event-amount').value);
  if (!ids.length || !description || !(amount > 0)) { toast('Täytä kuvaus, summa ja valitse pelaajat.', 'error'); return; }
  const made = [];
  for (const id of ids) {
    const player = players().find((p) => String(p.id) === id);
    const number = nextInvoiceNumber();
    addInvoice(L.buildEventInvoice({
      settings: settings(), player, number, date: $('#event-date').value, description,
      account: $('#event-account').value, amount, dueDate: $('#event-due').value,
    }));
    made.push(number);
  }
  e.target.reset();
  setDirty();
  renderAll();
  toast(`Luotiin ${made.length} laskua.`);
  showInvoices(made);
});

$('#old-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const number = $('#old-number').value.trim();
  if (!number) { toast('Anna laskun numero.', 'error'); return; }
  if (state.model.invoices.some((i) => i.number === number)) { toast('Tällä numerolla on jo lasku.', 'error'); return; }
  const player = players().find((p) => String(p.id) === $('#old-player').value);
  const credit = $('#old-credit').value === '' ? player.credit : L.parseAmount($('#old-credit').value);
  const built = L.buildSeasonInvoice({ settings: settings(), player: { ...player, credit }, number, date: $('#old-date').value, withReference: false });
  built.invoice.sent = $('#old-date').value;
  built.invoice.note = 'Lähetetty ilman viitenumeroa';
  addInvoice(built);
  $('#old-number').value = '';
  $('#old-credit').value = '';
  setDirty();
  renderAll();
  toast(`Lasku ${number} kirjattu (${L.euro(built.invoice.total)}).`);
});

$('#invoice-list').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.show) showInvoices([b.dataset.show]);
  if (b.dataset.sent) {
    state.model.invoices.find((i) => i.number === b.dataset.sent).sent = today();
    setDirty(); renderAll();
  }
  if (b.dataset.delete && confirm(`Poistetaanko lasku ${b.dataset.delete}?`)) {
    state.model.invoices = state.model.invoices.filter((i) => i.number !== b.dataset.delete);
    state.model.charges = state.model.charges.filter((c) => c.invoice !== b.dataset.delete);
    setDirty(); renderAll();
  }
});

$('#print-picked').addEventListener('click', () => {
  const nums = $$('input[name="pick-invoice"]:checked').map((c) => c.value);
  if (!nums.length) { toast('Valitse laskut listasta.', 'error'); return; }
  showInvoices(nums);
});

function showInvoices(numbers) {
  const s = settings();
  const html = numbers.map((n) => state.model.invoices.find((i) => i.number === n))
    .filter(Boolean).map((inv) => invoiceHtml(inv, state.model.charges, s)).join('');
  $('#print-area').innerHTML = html;
  $('#invoice-dialog').showModal();
}

$('#invoice-print').addEventListener('click', () => window.print());

// ---------- bank ----------

async function readTextFile(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('windows-1252').decode(buf); }
}

$('#bank-input').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f || !state.model) return;
  try {
    const txs = L.parseBankCsv(await readTextFile(f));
    const known = new Set(state.model.bank.map((t) => t.key || L.transactionKey(t)));
    let added = 0, auto = 0;
    for (const tx of txs) {
      if (known.has(tx.key)) continue;
      const m = L.matchTransaction(tx, players(), settings().kausi);
      state.model.bank.push({ ...tx, ...m });
      known.add(tx.key);
      added++;
      if (L.COUNTED.has(m.status)) auto++;
    }
    state.model.bank.sort((a, b) => b.date.localeCompare(a.date));
    setDirty(added > 0 || state.dirty);
    renderAll();
    toast(`Tiliotteella ${txs.length} riviä: ${added} uutta, ${txs.length - added} jo kirjattu. ${auto} maksua kohdistui automaattisesti.`);
  } catch (err) { toast(err.message, 'error'); }
});

function renderBank() {
  const el = $('#bank-body');
  if (!state.model) { el.hidden = true; return; }
  el.hidden = false;
  const all = state.model.bank;
  const list = state.bankFilter === 'todo' ? all.filter((t) => t.status === 'ehdotus' || t.status === 'kohdistamaton') : all;
  const opts = (sel) => `<option value="">– ei pelaajaa –</option>` +
    players().map((p) => `<option value="${esc(p.id)}" ${String(sel) === String(p.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  $('#bank-list').innerHTML = list.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Pvm</th><th class="num">Summa</th><th>Maksaja / viesti</th><th>Tila</th><th>Kohdistus</th></tr></thead>
      <tbody>${list.map((t) => `
        <tr>
          <td>${L.fiDate(t.date)}</td>
          <td class="num ${t.amount < 0 ? 'neg' : ''}">${L.euro(t.amount)}</td>
          <td>${esc(t.party)}<br><span class="muted">${esc(t.reference ? 'Viite ' + L.formatReference(t.reference) : t.message)}</span></td>
          <td><span class="badge" data-status="${esc(t.status)}">${STATUS_LABEL[t.status] || esc(t.status)}</span></td>
          <td>${t.amount > 0 ? `<label class="sr-only" for="m-${esc(t.key)}">Pelaaja</label>
            <select id="m-${esc(t.key)}" data-key="${esc(t.key)}">${opts(t.playerId)}</select>
            ${t.status === 'ehdotus' ? `<button type="button" class="small" data-confirm="${esc(t.key)}">Vahvista</button>` : ''}` : '<span class="muted">kulut vaiheessa 2</span>'}</td>
        </tr>`).join('')}</tbody>
    </table></div>` : `<p class="muted">${state.bankFilter === 'todo' ? 'Ei tarkistettavia maksuja.' : 'Ei pankkitapahtumia. Lue tiliote.'}</p>`;
}

$('#bank-filter').addEventListener('change', (e) => { state.bankFilter = e.target.value; renderBank(); });

$('#bank-list').addEventListener('change', (e) => {
  const sel = e.target.closest('select[data-key]');
  if (!sel) return;
  const t = state.model.bank.find((x) => x.key === sel.dataset.key);
  t.playerId = sel.value ? Number(sel.value) : '';
  t.status = sel.value ? 'vahvistettu' : 'muu';
  setDirty(); renderAll();
});

$('#bank-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-confirm]');
  if (!b) return;
  const t = state.model.bank.find((x) => x.key === b.dataset.confirm);
  if (t.playerId) { t.status = 'vahvistettu'; setDirty(); renderAll(); }
});

// ---------- players ----------

function renderPlayers() {
  const el = $('#players-body');
  if (!state.model) { el.hidden = true; return; }
  el.hidden = false;
  const s = settings();
  $('#players-list').innerHTML = players().length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>ID</th><th>Nimi</th><th>Viitenumero</th><th>Kieli</th><th>Sponsorihyvitys €</th><th>Aktiivinen</th></tr></thead>
      <tbody>${players().map((p) => `
        <tr data-id="${esc(p.id)}">
          <td>${esc(p.id)}</td><td>${esc(p.name)}</td><td>${L.formatReference(L.makeReference(s.kausi, p.id))}</td>
          <td><select data-field="language" aria-label="Laskun kieli, ${esc(p.name)}"><option value="fi" ${p.language !== 'sv' ? 'selected' : ''}>suomi</option><option value="sv" ${p.language === 'sv' ? 'selected' : ''}>svenska</option></select></td>
          <td><input data-field="credit" inputmode="decimal" value="${p.credit ? String(p.credit).replace('.', ',') : ''}" aria-label="Sponsorihyvitys, ${esc(p.name)}" size="7"></td>
          <td><input type="checkbox" data-field="active" ${String(p.active || 'kyllä').toLowerCase() !== 'ei' ? 'checked' : ''} aria-label="Aktiivinen, ${esc(p.name)}"></td>
        </tr>`).join('')}</tbody>
    </table></div>` : '<p class="muted">Ei pelaajia. Tuo jäsenlista (Excel, jossa on PelaajaID-sarake).</p>';
}

$('#players-list').addEventListener('change', (e) => {
  const tr = e.target.closest('tr[data-id]');
  if (!tr) return;
  const p = players().find((x) => String(x.id) === tr.dataset.id);
  const f = e.target.dataset.field;
  if (f === 'language') p.language = e.target.value;
  if (f === 'credit') {
    const n = L.parseAmount(e.target.value || '0');
    if (isNaN(n) || n < 0) { toast('Hyvitys ei ole kelvollinen summa.', 'error'); return; }
    p.credit = L.round2(n);
  }
  if (f === 'active') p.active = e.target.checked ? 'kyllä' : 'ei';
  setDirty();
  renderOverview();
});

$('#members-input').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f || !state.model) return;
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await f.arrayBuffer());
    const { added, renamed } = mergeMembers(state.model.players, readMembers(wb));
    setDirty(added + renamed > 0 || state.dirty);
    renderAll();
    toast(`Jäsenlista luettu: ${added} uutta pelaajaa, ${renamed} nimeä päivitetty.`);
  } catch (err) { toast(err.message, 'error'); }
});

// ---------- settings ----------

const SETTING_LABELS = {
  kausi: 'Kauden tunnus (viitenumeron alku)', kuukausimaksu: 'Kuukausimaksu €', kuukaudet: 'Laskutettavat kuukaudet (vvvv-kk;vvvv-kk…)',
  erapaiva: 'Kuukausimaksun eräpäivä (päivä)', maksuaika: 'Maksuaika tapahtumalaskuille (pv)', laskunro_etuliite: 'Laskunumeron alku',
  seuraava_laskunro: 'Seuraava laskunumero', joukkue: 'Joukkue', laskuttaja: 'Laskuttaja', ytunnus: 'Y-tunnus', osoite: 'Osoite',
  postitoimipaikka: 'Postinumero ja -toimipaikka', pankki: 'Pankki', iban: 'IBAN', saaja: 'Saaja',
};

function renderSettings() {
  const el = $('#settings-body');
  if (!state.model) { el.hidden = true; return; }
  el.hidden = false;
  const s = settings();
  $('#settings-fields').innerHTML = Object.entries(SETTING_LABELS).map(([k, label]) => `
    <label class="field"><span>${label}</span><input name="${k}" value="${esc(s[k])}"></label>`).join('');
}

$('#settings-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const s = settings();
  for (const input of $$('#settings-fields input')) {
    const v = input.value.trim();
    s[input.name] = ['kuukausimaksu', 'erapaiva', 'maksuaika', 'seuraava_laskunro'].includes(input.name) ? Number(v.replace(',', '.')) : v;
  }
  try { L.parseMonths(s.kuukaudet); } catch (err) { toast(err.message, 'error'); return; }
  if (s.iban && !/^FI\d{16}$/.test(String(s.iban).replace(/\s/g, ''))) toast('Huom: IBAN ei ole suomalaista muotoa, joten virtuaaliviivakoodia ei tehdä.', 'error');
  setDirty(); renderAll();
  toast('Asetukset päivitetty. Muista tallentaa työkirja.');
});

// ---------- render ----------

function renderAll() {
  renderOverview();
  renderBilling();
  renderBank();
  renderPlayers();
  renderSettings();
  setDirty(state.dirty);
}

renderAll();

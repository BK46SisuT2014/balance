// Pure bookkeeping logic: no DOM, no Excel. Used by the page and by the tests.
// Dates are ISO strings "YYYY-MM-DD", amounts are numbers in euros.

// ---------- money and dates ----------

export const round2 = (x) => Math.round((Number(x) + Number.EPSILON) * 100) / 100;

const nbsp = ' ';

/** 1485 -> "1 485,00 €" (Finnish formatting). */
export function euro(x) {
  const n = round2(x || 0);
  const sign = n < 0 ? '-' : '';
  const [int, dec] = Math.abs(n).toFixed(2).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, nbsp);
  return `${sign}${grouped},${dec}${nbsp}€`;
}

/** "2026-12-04" -> "4.12.2026" */
export function fiDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}.${m}.${y}`;
}

/** Accepts "4.12.2026", "04.12.26", "2026-12-04", or a Date. Returns ISO or ''. */
export function parseDate(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date) {
    if (isNaN(v)) return '';
    return v.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
  if (m) {
    let y = +m[3];
    if (y < 100) y += 2000;
    return iso(y, +m[2], +m[1]);
  }
  return '';
}

export function iso(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function addDays(isoDate, days) {
  const d = new Date(isoDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function lastDayOfMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Today's date in Helsinki as ISO. */
export function todayHelsinki(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(now);
}

/** Parses "1 234,56", "-30,00", "+30.00", 30 -> number. */
export function parseAmount(v) {
  if (typeof v === 'number') return v;
  if (v == null) return NaN;
  let s = String(v).replace(/[\s €]/g, '').replace(/^\+/, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '');
  s = s.replace(',', '.');
  return s === '' ? NaN : Number(s);
}

// ---------- Finnish reference number and virtual barcode ----------

/** Check digit for a Finnish reference number base (weights 7, 3, 1 from the right). */
export function refCheckDigit(base) {
  const digits = String(base).replace(/\D/g, '');
  const w = [7, 3, 1];
  let sum = 0;
  [...digits].reverse().forEach((d, i) => { sum += Number(d) * w[i % 3]; });
  return (10 - (sum % 10)) % 10;
}

/** Season "27" + player id 19 -> "27193". */
export function makeReference(season, playerId) {
  const base = `${String(season).replace(/\D/g, '')}${String(playerId).replace(/\D/g, '')}`;
  if (base.length < 3 || base.length > 19) throw new Error('Viitenumeron pohja on väärän mittainen');
  return base + refCheckDigit(base);
}

export function isValidReference(ref) {
  const s = normalizeReference(ref);
  if (s.length < 4 || s.length > 20) return false;
  return refCheckDigit(s.slice(0, -1)) === Number(s.slice(-1));
}

/** Removes spaces and leading zeros: "0000 27193" -> "27193". */
export function normalizeReference(ref) {
  return String(ref ?? '').replace(/\s/g, '').replace(/^0+/, '');
}

/** "1234567890" -> "12345 67890" (printed in groups of five from the right). */
export function formatReference(ref) {
  const s = normalizeReference(ref);
  return s.replace(/\B(?=(\d{5})+(?!\d))/g, ' ');
}

/**
 * Finnish virtual barcode, version 4 (54 digits).
 * amount 0 and no due date are allowed: the payer then types the amount.
 */
export function virtualBarcode({ iban, amount = 0, reference, dueDate = '' }) {
  const acct = String(iban).replace(/\s/g, '').toUpperCase();
  if (!/^FI\d{16}$/.test(acct)) throw new Error('Virtuaaliviivakoodi vaatii suomalaisen IBANin');
  const cents = Math.round(round2(amount) * 100);
  if (cents < 0 || cents > 99999999) throw new Error('Summa ei mahdu viivakoodiin');
  const eur = String(Math.floor(cents / 100)).padStart(6, '0');
  const c = String(cents % 100).padStart(2, '0');
  const ref = normalizeReference(reference).padStart(20, '0');
  const due = dueDate ? dueDate.slice(2, 4) + dueDate.slice(5, 7) + dueDate.slice(8, 10) : '000000';
  const code = `4${acct.slice(2)}${eur}${c}000${ref}${due}`;
  if (code.length !== 54) throw new Error('Viivakoodin pituus on väärä');
  return code;
}

// ---------- invoices ----------

export const MONTHS = {
  fi: ['Tammikuu', 'Helmikuu', 'Maaliskuu', 'Huhtikuu', 'Toukokuu', 'Kesäkuu', 'Heinäkuu', 'Elokuu', 'Syyskuu', 'Lokakuu', 'Marraskuu', 'Joulukuu'],
  sv: ['Januari', 'Februari', 'Mars', 'April', 'Maj', 'Juni', 'Juli', 'Augusti', 'September', 'Oktober', 'November', 'December'],
};

/** "2026-12;2027-01" -> [{y:2026,m:12}, {y:2027,m:1}] */
export function parseMonths(text) {
  return String(text || '')
    .split(/[;,\s]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      let m = p.match(/^(\d{4})-(\d{1,2})$/);
      if (m) return { y: +m[1], m: +m[2] };
      m = p.match(/^(\d{1,2})\/(\d{4})$/);
      if (m) return { y: +m[2], m: +m[1] };
      throw new Error(`Kuukautta ei tunnistettu: ${p}`);
    });
}

/**
 * Due date of a monthly fee: the given day of that month, but at least
 * `minDays` after the invoice date; if that does not fit, the last day of the month,
 * and if even that is too early, invoice date + minDays.
 */
export function monthDueDate({ y, m }, invoiceDate, dueDay = 15, minDays = 14) {
  const earliest = addDays(invoiceDate, minDays);
  const candidate = iso(y, m, Math.min(dueDay, lastDayOfMonth(y, m)));
  if (candidate >= earliest) return candidate;
  const last = iso(y, m, lastDayOfMonth(y, m));
  if (last >= earliest) return last;
  return earliest;
}

export function invoiceNumber(prefix, n) {
  return `${prefix}${String(n).padStart(3, '0')}`;
}

/**
 * Builds a season invoice (koontilasku): one charge per month and, when the
 * player has a sponsor credit, one negative charge due with the first month.
 */
export function buildSeasonInvoice({ settings, player, number, date, withReference = true }) {
  const months = parseMonths(settings.kuukaudet);
  const fee = Number(settings.kuukausimaksu);
  const dueDay = Number(settings.erapaiva) || 15;
  const reference = withReference ? makeReference(settings.kausi, player.id) : '';
  const charges = months.map((mo) => ({
    invoice: number,
    playerId: player.id,
    description: `Kuukausimaksu ${mo.m}/${mo.y}`,
    month: mo,
    account: 'toimintamaksut',
    amount: fee,
    dueDate: monthDueDate(mo, date, dueDay),
  }));
  const credit = round2(Number(player.credit) || 0);
  if (credit > 0 && charges.length) {
    charges.push({
      invoice: number,
      playerId: player.id,
      description: 'Sponsorihyvitys',
      account: 'toimintamaksut',
      amount: -Math.min(credit, fee * charges.length),
      dueDate: charges[0].dueDate,
    });
  }
  const total = round2(charges.reduce((s, c) => s + c.amount, 0));
  return {
    invoice: { number, playerId: player.id, name: player.name, date, reference, total, type: 'kausi', language: player.language || 'fi', sent: '', note: '' },
    charges,
  };
}

/** One-off charge (tournament, Helmariliiga, kit) for one player. */
export function buildEventInvoice({ settings, player, number, date, description, account, amount, dueDate }) {
  const reference = makeReference(settings.kausi, player.id);
  const charges = [{ invoice: number, playerId: player.id, description, account, amount: round2(amount), dueDate }];
  return {
    invoice: { number, playerId: player.id, name: player.name, date, reference, total: round2(amount), type: 'tapahtuma', language: player.language || 'fi', sent: '', note: '' },
    charges,
  };
}

/**
 * Lines as printed on the invoice: positive charges, with any credit applied
 * to the earliest lines first (as on the hand-made invoices).
 */
export function invoiceLines(charges) {
  const pos = charges.filter((c) => c.amount > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  let credit = -charges.filter((c) => c.amount < 0).reduce((s, c) => s + c.amount, 0);
  const lines = pos.map((c) => {
    const use = Math.min(credit, c.amount);
    credit = round2(credit - use);
    return { ...c, gross: c.amount, net: round2(c.amount - use) };
  });
  const creditTotal = round2(-charges.filter((c) => c.amount < 0).reduce((s, c) => s + c.amount, 0));
  return { lines, creditTotal, total: round2(lines.reduce((s, l) => s + l.net, 0)) };
}

// ---------- bank statement ----------

/** Splits CSV text into rows, handling quotes. Delimiter is detected from the header. */
export function parseCsv(text) {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0];
  const counts = [';', '\t', ','].map((d) => [d, firstLine.split(d).length]);
  counts.sort((a, b) => b[1] - a[1]);
  const delim = counts[0][0];
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (q) {
      if (ch === '"' && clean[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') q = false;
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

const COLUMN_PATTERNS = {
  date: [/kirjausp/i, /bokföringsdag/i, /^päivämäärä/i, /^pvm/i, /^date/i, /maksup/i],
  amount: [/^määrä/i, /^summa/i, /belopp/i, /^amount/i],
  party: [/saaja\s*\/\s*maksaja/i, /mottagare\s*\/\s*betalare/i, /^maksaja/i, /^saaja/i, /betalare/i, /^nimi/i],
  reference: [/^viite/i, /referens/i, /^reference/i],
  message: [/^viesti/i, /meddelande/i, /^message/i],
  archive: [/arkistointi/i, /arkisto/i, /arkiv/i, /^archive/i],
};

/** Finds the column index of each field from the header row. */
export function detectColumns(header) {
  const cols = {};
  for (const [key, patterns] of Object.entries(COLUMN_PATTERNS)) {
    for (const p of patterns) {
      const idx = header.findIndex((h) => p.test(String(h).trim()));
      if (idx >= 0) { cols[key] = idx; break; }
    }
  }
  return cols;
}

/** Turns a bank CSV export into transactions. Throws with a Finnish message if columns are missing. */
export function parseBankCsv(text) {
  const rows = parseCsv(text);
  const headerIdx = rows.findIndex((r) => {
    const c = detectColumns(r);
    return c.date != null && c.amount != null;
  });
  if (headerIdx < 0) throw new Error('Tiliotteesta ei löytynyt päivämäärä- ja summasarakkeita.');
  const cols = detectColumns(rows[headerIdx]);
  const get = (r, k) => (cols[k] == null ? '' : String(r[cols[k]] ?? '').trim());
  const out = [];
  for (const r of rows.slice(headerIdx + 1)) {
    const date = parseDate(get(r, 'date'));
    const amount = parseAmount(get(r, 'amount'));
    if (!date || isNaN(amount)) continue;
    const tx = {
      archiveId: get(r, 'archive'),
      date,
      amount: round2(amount),
      party: get(r, 'party'),
      reference: normalizeReference(get(r, 'reference')),
      message: get(r, 'message'),
    };
    tx.key = transactionKey(tx);
    out.push(tx);
  }
  return out;
}

/** Stable key used to skip rows that were already imported. */
export function transactionKey(tx) {
  if (tx.archiveId) return `A:${tx.archiveId}`;
  return `H:${tx.date}|${round2(tx.amount)}|${tx.party}|${tx.reference}|${tx.message}`;
}

const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Suggests what an incoming payment belongs to.
 * status: 'viite' (by reference), 'nimi' (full name in the message or payer),
 * 'ehdotus' (surname only, needs a person to confirm), 'kohdistamaton', 'meno' (outgoing).
 */
export function matchTransaction(tx, players, season) {
  if (tx.amount < 0) return { playerId: '', status: 'meno' };
  const ref = normalizeReference(tx.reference);
  if (ref) {
    for (const p of players) {
      if (makeReference(season, p.id) === ref) return { playerId: p.id, status: 'viite' };
    }
  }
  const text = fold(`${tx.message} ${tx.party}`);
  const msg = fold(tx.message);
  const full = players.filter((p) => {
    const n = fold(p.name);
    const parts = n.split(' ');
    const reversed = parts.length > 1 ? [parts.at(-1), ...parts.slice(0, -1)].join(' ') : n;
    return n && (msg.includes(n) || msg.includes(reversed));
  });
  if (full.length === 1) return { playerId: full[0].id, status: 'nimi' };
  const bySurname = players.filter((p) => {
    const sur = fold(p.name).split(' ').at(-1);
    return sur && sur.length > 2 && new RegExp(`\\b${sur}\\b`).test(text);
  });
  if (full.length > 1 || bySurname.length >= 1) {
    const pick = (full.length ? full : bySurname)[0];
    return { playerId: pick.id, status: 'ehdotus' };
  }
  return { playerId: '', status: 'kohdistamaton' };
}

/** Statuses whose payments count towards a player's balance. */
export const COUNTED = new Set(['viite', 'nimi', 'vahvistettu']);

// ---------- balances ----------

/**
 * Per-player balance. Payments and credits are applied to the oldest charges first.
 * Returns billed, credited, paid, open, overdue and the overdue charges.
 */
export function playerBalance(playerId, charges, transactions, today) {
  const own = charges.filter((c) => String(c.playerId) === String(playerId));
  const pos = own.filter((c) => c.amount > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const billed = round2(pos.reduce((s, c) => s + c.amount, 0));
  const credited = round2(-own.filter((c) => c.amount < 0).reduce((s, c) => s + c.amount, 0));
  const paid = round2(transactions
    .filter((t) => String(t.playerId) === String(playerId) && COUNTED.has(t.status) && t.amount > 0)
    .reduce((s, t) => s + t.amount, 0));
  let pool = credited + paid;
  const overdueItems = [];
  let overdue = 0;
  for (const c of pos) {
    const covered = Math.min(pool, c.amount);
    pool = round2(pool - covered);
    const left = round2(c.amount - covered);
    if (left > 0 && c.dueDate < today) {
      overdue = round2(overdue + left);
      overdueItems.push({ ...c, left });
    }
  }
  const open = round2(billed - credited - paid);
  return { billed, credited, paid, open, overdue, overdueItems };
}

/** Friendly reminder text in Finnish and Swedish for the WhatsApp message. */
export function reminderText(player, balance, reference) {
  const amt = euro(balance.overdue);
  const ref = reference ? formatReference(reference) : '';
  const fi = `Hei! Muistutus: pelaajan ${player.name} YJ-maksuista on erääntynyt ${amt}. ` +
    (ref ? `Käytäthän maksaessa viitenumeroa ${ref}. ` : 'Kirjoitathan maksun viestiksi pelaajan nimen. ') +
    'Jos maksu on jo lähtenyt, tämä viesti on aiheeton. Kiitos!';
  const sv = `Hej! En påminnelse: för spelaren ${player.name} har ${amt} av YJ-avgifterna förfallit. ` +
    (ref ? `Använd referensnummer ${ref} när du betalar. ` : 'Skriv spelarens namn som meddelande. ') +
    'Om betalningen redan är gjord kan du bortse från det här meddelandet. Tack!';
  return `${fi}\n\n${sv}`;
}

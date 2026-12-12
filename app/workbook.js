// Reads and writes the bookkeeping workbook with ExcelJS.
// The page keeps a plain data model; this file maps it to sheets and back.
// Sheets the app does not know about are left untouched.

import { parseDate, parseAmount, round2 } from './logic.js';

// Each sheet: name, and columns [header, key, type]. type: text | int | money | date
export const SHEETS = {
  players: {
    name: 'Pelaajat',
    cols: [
      ['PelaajaID', 'id', 'int'],
      ['Nimi', 'name', 'text'],
      ['Kieli (fi/sv)', 'language', 'text'],
      ['Sponsorihyvitys €', 'credit', 'money'],
      ['Aktiivinen', 'active', 'text'],
      ['Huom', 'note', 'text'],
    ],
  },
  invoices: {
    name: 'Laskut',
    cols: [
      ['Laskunro', 'number', 'text'],
      ['PelaajaID', 'playerId', 'int'],
      ['Nimi', 'name', 'text'],
      ['Laskun pvm', 'date', 'date'],
      ['Viitenumero', 'reference', 'text'],
      ['Summa €', 'total', 'money'],
      ['Tyyppi', 'type', 'text'],
      ['Kieli', 'language', 'text'],
      ['Lähetetty', 'sent', 'date'],
      ['Huom', 'note', 'text'],
    ],
  },
  charges: {
    name: 'Veloitukset',
    cols: [
      ['Laskunro', 'invoice', 'text'],
      ['PelaajaID', 'playerId', 'int'],
      ['Kuvaus', 'description', 'text'],
      ['Tili', 'account', 'text'],
      ['Summa €', 'amount', 'money'],
      ['Eräpäivä', 'dueDate', 'date'],
    ],
  },
  bank: {
    name: 'Pankki',
    cols: [
      ['Kirjauspäivä', 'date', 'date'],
      ['Summa €', 'amount', 'money'],
      ['Maksaja / saaja', 'party', 'text'],
      ['Viite', 'reference', 'text'],
      ['Viesti', 'message', 'text'],
      ['Arkistointitunnus', 'archiveId', 'text'],
      ['PelaajaID', 'playerId', 'int'],
      ['Tila', 'status', 'text'],
      ['Avain', 'key', 'text'],
    ],
  },
};

export const SETTINGS_SHEET = 'Asetukset';

// Default settings. The issuer and bank details here are placeholders:
// the real ones are typed into the workbook, never into this repo.
export const DEFAULT_SETTINGS = [
  ['kausi', '27', 'Kauden tunnus viitenumeron alussa (2027 = 27)'],
  ['kuukausimaksu', 30, 'YJ-kuukausimaksu euroina'],
  ['kuukaudet', '2026-12;2027-01;2027-02;2027-03;2027-04;2027-05;2027-06', 'Laskutettavat kuukaudet (vvvv-kk, puolipisteellä erotettuna)'],
  ['erapaiva', 15, 'Kuukausimaksun eräpäivä (päivä kuukaudesta)'],
  ['maksuaika', 14, 'Maksuaika päivinä tapahtumalaskuille'],
  ['laskunro_etuliite', '2027_', 'Laskunumeron alku'],
  ['seuraava_laskunro', 1, 'Seuraavan laskun juokseva numero'],
  ['joukkue', 'BK-46/Siuntion Sisu YJ', 'Joukkueen nimi laskulla'],
  ['laskuttaja', 'Esimerkkiseura ry', 'Laskuttajan nimi'],
  ['ytunnus', '1234567-8', 'Y-tunnus'],
  ['osoite', 'Esimerkkikatu 1', 'Katuosoite'],
  ['postitoimipaikka', '00100 HELSINKI', 'Postinumero ja -toimipaikka'],
  ['pankki', 'Esimerkkipankki', 'Pankin nimi'],
  ['iban', 'FI21 1234 5600 0007 85', 'Joukkueen tili (IBAN)'],
  ['saaja', 'ESIMERKKISEURA', 'Saajan nimi laskulla'],
];

function cellValue(v) {
  if (v == null) return null;
  if (typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in v) return v.result ?? null; // formula
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return v.text; // hyperlink
  }
  return v;
}

function convert(v, type) {
  v = cellValue(v);
  if (type === 'date') return parseDate(v);
  if (type === 'money') {
    const n = parseAmount(v);
    return isNaN(n) ? 0 : round2(n);
  }
  if (type === 'int') {
    if (v == null || v === '') return '';
    const n = Number(String(v).trim());
    return Number.isFinite(n) ? n : String(v).trim();
  }
  return v == null ? '' : String(v).trim();
}

function readTable(ws, def) {
  if (!ws) return [];
  const header = ws.getRow(1).values.map((h) => String(cellValue(h) ?? '').trim());
  const idx = def.cols.map(([h]) => header.indexOf(h));
  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const obj = {};
    let any = false;
    def.cols.forEach(([, key, type], i) => {
      const raw = idx[i] > 0 ? row.getCell(idx[i]).value : null;
      if (raw != null && raw !== '') any = true;
      obj[key] = convert(raw, type);
    });
    if (any) rows.push(obj);
  });
  return rows;
}

/** Reads the whole model from an ExcelJS workbook. */
export function readModel(wb) {
  const missing = [SETTINGS_SHEET, ...Object.values(SHEETS).map((s) => s.name)].filter((n) => !wb.getWorksheet(n));
  if (missing.length === 5) throw new Error('Tämä ei näytä Balance-työkirjalta (välilehdet puuttuvat).');
  const settings = Object.fromEntries(DEFAULT_SETTINGS.map(([k, v]) => [k, v]));
  const ws = wb.getWorksheet(SETTINGS_SHEET);
  if (ws) {
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const k = String(cellValue(row.getCell(1).value) ?? '').trim();
      if (k) settings[k] = cellValue(row.getCell(2).value) ?? '';
    });
  }
  const model = { settings, missing };
  for (const [key, def] of Object.entries(SHEETS)) model[key] = readTable(wb.getWorksheet(def.name), def);
  return model;
}

const MONEY_FMT = '#,##0.00 "€";-#,##0.00 "€"';
const DATE_FMT = 'd.m.yyyy';

function styleHeader(ws) {
  const r = ws.getRow(1);
  r.font = { bold: true };
  r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF7' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

function writeTable(wb, def, rows) {
  let ws = wb.getWorksheet(def.name);
  if (!ws) {
    ws = wb.addWorksheet(def.name);
    ws.columns = def.cols.map(([h, , type]) => ({ header: h, width: type === 'text' ? 22 : 14 }));
    styleHeader(ws);
  }
  // Map our columns to their positions; add any missing header at the end.
  const header = ws.getRow(1).values.map((h) => String(cellValue(h) ?? '').trim());
  const pos = def.cols.map(([h]) => {
    let i = header.indexOf(h);
    if (i < 1) {
      i = Math.max(header.length, 1);
      ws.getRow(1).getCell(i).value = h;
      header[i] = h;
    }
    return i;
  });
  if (ws.rowCount > 1) ws.spliceRows(2, ws.rowCount - 1);
  rows.forEach((obj, r) => {
    const row = ws.getRow(r + 2);
    def.cols.forEach(([, key, type], i) => {
      const cell = row.getCell(pos[i]);
      const v = obj[key];
      if (type === 'date') {
        cell.value = v ? new Date(v + 'T00:00:00Z') : null;
        cell.numFmt = DATE_FMT;
      } else if (type === 'money') {
        cell.value = v === '' || v == null ? null : Number(v);
        cell.numFmt = MONEY_FMT;
      } else {
        cell.value = v === '' || v == null ? null : v;
      }
    });
    row.commit?.();
  });
}

/** Writes the model back into the workbook (in place). */
export function writeModel(wb, model) {
  let ws = wb.getWorksheet(SETTINGS_SHEET);
  if (!ws) {
    ws = wb.addWorksheet(SETTINGS_SHEET);
    ws.columns = [{ header: 'Avain', width: 22 }, { header: 'Arvo', width: 60 }, { header: 'Selite', width: 60 }];
    styleHeader(ws);
  }
  const rowsByKey = {};
  ws.eachRow((row, n) => {
    if (n > 1) rowsByKey[String(cellValue(row.getCell(1).value) ?? '').trim()] = row;
  });
  const notes = Object.fromEntries(DEFAULT_SETTINGS.map(([k, , d]) => [k, d]));
  for (const [k, v] of Object.entries(model.settings)) {
    let row = rowsByKey[k];
    if (!row) {
      row = ws.addRow([k, v, notes[k] || '']);
    } else {
      row.getCell(2).value = v;
    }
  }
  for (const [key, def] of Object.entries(SHEETS)) writeTable(wb, def, model[key] || []);
}

/** Creates an empty workbook with all sheets and default settings. */
export function newWorkbook(ExcelJS) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Balance';
  const settings = Object.fromEntries(DEFAULT_SETTINGS.map(([k, v]) => [k, v]));
  writeModel(wb, { settings, players: [], invoices: [], charges: [], bank: [] });
  return wb;
}

/**
 * Reads a members list (for example BK_SISU_YJ_Jäsenet.xlsx): finds a header row
 * with PelaajaID and name columns on any sheet. Returns [{id, name}].
 */
export function readMembers(wb) {
  for (const ws of wb.worksheets) {
    let headerRow = 0;
    let map = null;
    ws.eachRow((row, n) => {
      if (map) return;
      const vals = row.values.map((v) => String(cellValue(v) ?? '').trim().toLowerCase());
      const id = vals.findIndex((v) => v === 'pelaajaid');
      if (id > 0) {
        map = {
          id,
          first: vals.findIndex((v) => v === 'etunimi' || v === 'förnamn'),
          last: vals.findIndex((v) => v === 'sukunimi' || v === 'efternamn'),
          name: vals.findIndex((v) => v === 'nimi' || v === 'namn'),
        };
        headerRow = n;
      }
    });
    if (!map) continue;
    const out = [];
    ws.eachRow((row, n) => {
      if (n <= headerRow) return;
      const get = (i) => (i > 0 ? String(cellValue(row.getCell(i).value) ?? '').trim() : '');
      const id = Number(get(map.id));
      if (!Number.isFinite(id) || id <= 0) return;
      const name = map.name > 0 ? get(map.name) : `${get(map.first)} ${get(map.last)}`.trim();
      if (name) out.push({ id, name });
    });
    if (out.length) return out;
  }
  throw new Error('Jäsenlistasta ei löytynyt PelaajaID-saraketta.');
}

/** Adds new players and updates names; keeps language, credit and notes. */
export function mergeMembers(players, members) {
  const byId = new Map(players.map((p) => [String(p.id), p]));
  let added = 0, renamed = 0;
  for (const m of members) {
    const p = byId.get(String(m.id));
    if (!p) {
      players.push({ id: m.id, name: m.name, language: 'fi', credit: 0, active: 'kyllä', note: '' });
      added++;
    } else if (p.name !== m.name) {
      p.name = m.name;
      renamed++;
    }
  }
  players.sort((a, b) => Number(a.id) - Number(b.id));
  return { added, renamed };
}

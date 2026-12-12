// Workbook round trip with the same ExcelJS build the page uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as W from '../app/workbook.js';

const require = createRequire(import.meta.url);
const ExcelJS = require('../app/vendor/exceljs.min.js');

test('new workbook survives a save and reload', async () => {
  const wb = W.newWorkbook(ExcelJS);
  const m = W.readModel(wb);
  m.players.push({ id: 19, name: 'Testi Pelaaja', language: 'sv', credit: 98.4, active: 'kyllä', note: '' });
  m.charges.push({ invoice: '2027_001', playerId: 19, description: 'Kuukausimaksu 12/2026', account: 'toimintamaksut', amount: 30, dueDate: '2026-12-31' });
  m.settings.seuraava_laskunro = 5;
  W.writeModel(wb, m);
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(await wb.xlsx.writeBuffer());
  const m2 = W.readModel(wb2);
  assert.deepEqual(m2.players, m.players);
  assert.deepEqual(m2.charges, m.charges);
  assert.equal(m2.settings.seuraava_laskunro, 5);
  assert.deepEqual(m2.missing, []);
});

test('writing keeps sheets the app does not know', async () => {
  const wb = W.newWorkbook(ExcelJS);
  wb.addWorksheet('Omat muistiinpanot').getCell('A1').value = 'pidä tämä';
  W.writeModel(wb, W.readModel(wb));
  assert.equal(wb.getWorksheet('Omat muistiinpanot').getCell('A1').value, 'pidä tämä');
});

test('sample workbook loads', async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(readFileSync(new URL('../sample/balance-esimerkki.xlsx', import.meta.url)));
  const m = W.readModel(wb);
  assert.equal(m.players.length, 10);
  assert.equal(m.invoices.length, 10);
});

test('members list with PelaajaID is merged', () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Jäsenet');
  ws.addRow(['Jäsenet']);
  ws.addRow(['#No.', 'Sukunimi', 'Etunimi', 'Jäsentaso', 'PelaajaID']);
  ws.addRow([1, 'Malli', 'Aino', 'Pelaaja', 10]);
  ws.addRow([2, 'Kokeilu', 'Bea', 'Maalivahti', 11]);
  const members = W.readMembers(wb);
  assert.deepEqual(members, [{ id: 10, name: 'Aino Malli' }, { id: 11, name: 'Bea Kokeilu' }]);
  const players = [{ id: 10, name: 'Aino Vanha', language: 'sv', credit: 5, active: 'kyllä', note: '' }];
  assert.deepEqual(W.mergeMembers(players, members), { added: 1, renamed: 1 });
  assert.equal(players[0].language, 'sv');
  assert.equal(players.length, 2);
});

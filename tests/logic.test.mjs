// Run with: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../app/logic.js';

const settings = { kausi: '27', kuukausimaksu: 30, kuukaudet: '2026-12;2027-01;2027-02;2027-03;2027-04;2027-05;2027-06', erapaiva: 15 };

test('euro formatting is Finnish', () => {
  assert.equal(L.euro(1485), '1 485,00 €');
  assert.equal(L.euro(98.4), '98,40 €');
  assert.equal(L.euro(-30), '-30,00 €');
});

test('dates', () => {
  assert.equal(L.fiDate('2026-12-04'), '4.12.2026');
  assert.equal(L.parseDate('8.12.2026'), '2026-12-08');
  assert.equal(L.parseDate('08.12.26'), '2026-12-08');
  assert.equal(L.parseDate('2026-12-08'), '2026-12-08');
  assert.equal(L.todayHelsinki(new Date('2026-12-31T22:30:00Z')), '2027-01-01');
});

test('amounts from bank files', () => {
  assert.equal(L.parseAmount('1 234,56'), 1234.56);
  assert.equal(L.parseAmount('+30,00'), 30);
  assert.equal(L.parseAmount('-12,5'), -12.5);
  assert.equal(L.parseAmount('1.234,56'), 1234.56);
});

test('reference numbers', () => {
  assert.equal(L.makeReference('27', 19), '27193');
  assert.equal(L.makeReference('27', '017'), '270173');
  assert.equal(L.refCheckDigit('123'), 2); // 1232 is the textbook example
  assert.ok(L.isValidReference('123 45614'));
  assert.ok(!L.isValidReference('12345611'));
  assert.equal(L.formatReference('1234567890'), '12345 67890');
});

test('virtual barcode version 4', () => {
  // Example from the Finnish banks' barcode guide: FI79 4405 2020 0360 82, 4883,15 €, ref 86851 62596 19897, due 12.6.2010
  const code = L.virtualBarcode({ iban: 'FI79 4405 2020 0360 82', amount: 4883.15, reference: '868516259619897', dueDate: '2010-06-12' });
  assert.equal(code, '479440520200360820048831500000000868516259619897100612');
  assert.equal(code.length, 54);
  const open = L.virtualBarcode({ iban: 'FI79 4405 2020 0360 82', reference: '27193' });
  assert.ok(open.endsWith('00000000000000027193000000'));
});

test('month due dates follow the hand-made invoices', () => {
  assert.equal(L.monthDueDate({ y: 2026, m: 12 }, '2026-12-08'), '2026-12-31');
  assert.equal(L.monthDueDate({ y: 2027, m: 1 }, '2026-12-08'), '2027-01-15');
  assert.equal(L.monthDueDate({ y: 2027, m: 6 }, '2026-12-08'), '2027-06-15');
});

test('season invoice with sponsor credit matches the example layout', () => {
  const player = { id: 19, name: 'Testi Pelaaja', credit: 100 };
  const { invoice, charges } = L.buildSeasonInvoice({ settings, player, number: '2027_019', date: '2026-12-08' });
  assert.equal(invoice.reference, '27193');
  assert.equal(invoice.total, 110);
  assert.equal(charges.length, 8);
  const { lines, creditTotal, total } = L.invoiceLines(charges);
  assert.deepEqual(lines.map((l) => l.net), [0, 0, 0, 20, 30, 30, 30]);
  assert.equal(creditTotal, 100);
  assert.equal(total, 110);
});

test('credit larger than the fees is capped', () => {
  const { invoice } = L.buildSeasonInvoice({ settings, player: { id: 11, name: 'X', credit: 500 }, number: 'n', date: '2026-12-08' });
  assert.equal(invoice.total, 0);
});

test('bank CSV parsing and duplicate keys', () => {
  const csv = '﻿Kirjauspäivä;Arvopäivä;Määrä EUR;Laji;Selitys;Saaja/Maksaja;Saajan tilinumero;Viite;Viesti;Arkistointitunnus\n' +
    '15.12.2026;15.12.2026;+30,00;710;VIITESIIRTO;Maija Meikäläinen;FI00;0000027193;;20261215ABC1\n' +
    '16.12.2026;16.12.2026;110,00;710;TILISIIRTO;Pekka Puu;FI00;;"Testi Pelaaja";20261216ABC2\n' +
    '17.12.2026;17.12.2026;-55,00;106;KORTTIOSTO;Urheilukauppa;;;;20261217ABC3\n';
  const txs = L.parseBankCsv(csv);
  assert.equal(txs.length, 3);
  assert.equal(txs[0].reference, '27193');
  assert.equal(txs[0].amount, 30);
  assert.equal(txs[1].message, 'Testi Pelaaja');
  assert.equal(txs[2].amount, -55);
  assert.equal(txs[0].key, 'A:20261215ABC1');
  assert.equal(L.transactionKey({ date: '2026-12-01', amount: 5, party: 'a', reference: '', message: '' }), 'H:2026-12-01|5|a||');
});

test('matching payments to players', () => {
  const players = [{ id: 19, name: 'Testi Pelaaja' }, { id: 20, name: 'Toinen Häkkinen' }, { id: 21, name: 'Kolmas Häkkinen' }];
  assert.deepEqual(L.matchTransaction({ amount: 30, reference: '27193', message: '', party: '' }, players, '27'), { playerId: 19, status: 'viite' });
  assert.deepEqual(L.matchTransaction({ amount: 30, reference: '', message: 'Pelaajamaksu Testi Pelaaja', party: '' }, players, '27'), { playerId: 19, status: 'nimi' });
  assert.deepEqual(L.matchTransaction({ amount: 30, reference: '', message: 'Pelaaja Testi', party: '' }, players, '27'), { playerId: 19, status: 'nimi' });
  assert.equal(L.matchTransaction({ amount: 30, reference: '', message: '', party: 'Anna Hakkinen' }, players, '27').status, 'ehdotus');
  assert.equal(L.matchTransaction({ amount: 30, reference: '', message: 'lahjoitus', party: 'Joku' }, players, '27').status, 'kohdistamaton');
  assert.equal(L.matchTransaction({ amount: -30, reference: '', message: '', party: '' }, players, '27').status, 'meno');
});

test('player balance applies credit and payments to the oldest charges', () => {
  const { charges } = L.buildSeasonInvoice({ settings, player: { id: 19, name: 'T', credit: 100 }, number: 'n', date: '2026-12-08' });
  const txs = [{ playerId: 19, status: 'nimi', amount: 20 }, { playerId: 19, status: 'ehdotus', amount: 30 }];
  const b = L.playerBalance(19, charges, txs, '2027-04-20');
  assert.equal(b.billed, 210);
  assert.equal(b.credited, 100);
  assert.equal(b.paid, 20); // the unconfirmed suggestion is not counted
  assert.equal(b.open, 90);
  assert.equal(b.overdue, 30); // April is unpaid and past its due date; March was covered
  assert.equal(b.overdueItems.length, 1);
});

test('reminder has both languages', () => {
  const t = L.reminderText({ name: 'Testi Pelaaja' }, { overdue: 30 }, '27193');
  assert.match(t, /Hei!/);
  assert.match(t, /Hej!/);
  assert.match(t, /27193/);
});

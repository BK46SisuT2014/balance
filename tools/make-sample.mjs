// Creates the made-up sample files in sample/. Run: node tools/make-sample.mjs
// No real names, amounts or bank details: everything here is invented.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import * as L from '../app/logic.js';
import * as W from '../app/workbook.js';

const require = createRequire(import.meta.url);
const ExcelJS = require('../app/vendor/exceljs.min.js');

const names = ['Aino Esimerkki', 'Bea Testinen', 'Cecilia Malli', 'Doris Kokeilu', 'Elsa Harjoitus', 'Fanny Näyte',
  'Greta Esimerkki', 'Hanna Demo', 'Ida Kuvitteellinen', 'Jenny Lumme'];
const wb = W.newWorkbook(ExcelJS);
const m = W.readModel(wb);
m.settings.seuraava_laskunro = 1;
m.players = names.map((name, i) => ({ id: 10 + i, name, language: i % 3 === 2 ? 'sv' : 'fi', credit: [98.4, 0, 65.6, 0, 0, 49.2, 49.2, 0, 0, 0][i], active: 'kyllä', note: '' }));

// Three season invoices were "sent by hand" without a reference, the rest made by the app.
m.players.forEach((p, i) => {
  const number = L.invoiceNumber('2027_', i + 1);
  const built = L.buildSeasonInvoice({ settings: m.settings, player: p, number, date: '2026-12-08', withReference: i >= 3 });
  if (i < 3) { built.invoice.sent = '2026-12-08'; built.invoice.note = 'Lähetetty ilman viitenumeroa'; }
  m.invoices.push(built.invoice);
  m.charges.push(...built.charges.map(({ month, ...c }) => c));
});
m.settings.seuraava_laskunro = names.length + 1;
W.writeModel(wb, m);
writeFileSync(new URL('../sample/balance-esimerkki.xlsx', import.meta.url), Buffer.from(await wb.xlsx.writeBuffer()));

// A bank statement in the common Finnish CSV layout (semicolons, decimal comma).
const ref = (id) => L.makeReference('27', id);
const rows = [
  'Kirjauspäivä;Arvopäivä;Määrä EUR;Laji;Selitys;Saaja/Maksaja;Saajan tilinumero;Saajan pankin BIC;Viite;Viesti;Arkistointitunnus',
  `10.12.2026;10.12.2026;+110,00;710;TILISIIRTO;Maija Esimerkki;;;;Aino Esimerkki;20261210ESIM0001`,
  `12.12.2026;12.12.2026;+210,00;710;TILISIIRTO;Pekka Testinen;;;;Bea Testinen joulu-kesäkuu;20261212ESIM0002`,
  `14.12.2026;14.12.2026;+30,00;710;VIITESIIRTO;Liisa Kokeilu;;;${ref(13)};;20261214ESIM0003`,
  `15.12.2026;15.12.2026;+210,00;710;VIITESIIRTO;Matti Harjoitus;;;${ref(14)};;20261215ESIM0004`,
  `16.12.2026;16.12.2026;+30,00;710;TILISIIRTO;Kalle Demo;;;;joulukuu;20261216ESIM0005`,
  `17.12.2026;17.12.2026;-55,00;106;KORTTIOSTO;Urheiluliike Esimerkki;;;;;20261217ESIM0006`,
  `18.12.2026;18.12.2026;+50,00;710;TILISIIRTO;Yritys Esimerkki Oy;;;;tuki;20261218ESIM0007`,
];
writeFileSync(new URL('../sample/tiliote-esimerkki.csv', import.meta.url), rows.join('\r\n') + '\r\n');
console.log('sample/balance-esimerkki.xlsx and sample/tiliote-esimerkki.csv written');

// Renders an invoice as HTML in Finnish or Swedish. Printed with the browser's
// "Print / Save as PDF", then shared in WhatsApp.

import { euro, fiDate, formatReference, invoiceLines, virtualBarcode, MONTHS } from './logic.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const T = {
  fi: {
    season: 'KOONTILASKU', single: 'LASKU', number: 'Laskun nro', date: 'Laskun pvm', interest: 'Viivästyskorko',
    interestValue: 'lain mukaan', amount: 'Summa €', due: 'Eräpäivä', fee: 'Pelaajamaksu', credit: 'Laskussa on otettu huomioon sponsorihyvitys',
    pay: 'MAKSETTAVA EUR', ref: 'Viitenumero', message: 'Viesti', barcode: 'Virtuaaliviivakoodi', bank: 'Pankki', recipient: 'Saaja',
    businessId: 'Y-tunnus', barcodeHelp: 'Voit liittää virtuaaliviivakoodin mobiilipankkiin, jolloin tilinumero ja viite täyttyvät valmiiksi.',
    eachDue: 'Kuukausimaksut voi maksaa eräpäivinä tai kerralla samalla viitteellä.',
  },
  sv: {
    season: 'SAMLINGSFAKTURA', single: 'FAKTURA', number: 'Fakturanummer', date: 'Fakturadatum', interest: 'Dröjsmålsränta',
    interestValue: 'enligt lag', amount: 'Belopp €', due: 'Förfallodag', fee: 'Spelaravgift', credit: 'I fakturan har sponsorgottgörelse beaktats',
    pay: 'ATT BETALA EUR', ref: 'Referensnummer', message: 'Meddelande', barcode: 'Virtuell streckkod', bank: 'Bank', recipient: 'Mottagare',
    businessId: 'FO-nummer', barcodeHelp: 'Du kan klistra in den virtuella streckkoden i mobilbanken, så fylls kontonummer och referens i automatiskt.',
    eachDue: 'Månadsavgifterna kan betalas på förfallodagarna eller på en gång med samma referens.',
  },
};

function lineLabel(c, lang) {
  if (c.month) return `${MONTHS[lang][c.month.m - 1]} ${c.month.y}`;
  const m = String(c.description).match(/^Kuukausimaksu (\d{1,2})\/(\d{4})$/);
  if (m) return `${MONTHS[lang][Number(m[1]) - 1]} ${m[2]}`;
  return c.description;
}

/** Returns the HTML of one invoice page. */
export function invoiceHtml(inv, charges, s) {
  const lang = inv.language === 'sv' ? 'sv' : 'fi';
  const t = T[lang];
  const own = charges.filter((c) => c.invoice === inv.number);
  const { lines, creditTotal, total } = invoiceLines(own);
  let barcode = '';
  if (inv.reference) {
    try {
      // A season invoice has several due dates, so the barcode leaves amount and date open.
      const single = lines.length === 1;
      barcode = virtualBarcode({ iban: s.iban, reference: inv.reference, amount: single ? total : 0, dueDate: single ? lines[0].dueDate : '' });
    } catch { barcode = ''; }
  }
  const rows = lines.map((l) => `
      <tr><td>${esc(lineLabel(l, lang))}</td><td class="num">${euro(l.net)}</td><td class="num">${fiDate(l.dueDate)}</td></tr>`).join('');
  return `
  <article class="invoice" lang="${lang}">
    <header class="inv-head">
      <div><h2>${inv.type === 'kausi' ? t.season : t.single}</h2><p class="inv-to">${esc(inv.name)}</p></div>
      <dl class="inv-meta">
        <dt>${t.number}</dt><dd>${esc(inv.number)}</dd>
        <dt>${t.date}</dt><dd>${fiDate(inv.date)}</dd>
        <dt>${t.interest}</dt><dd>${t.interestValue}</dd>
      </dl>
    </header>
    <table class="inv-lines">
      <thead><tr><th>${esc(s.joukkue)}<br><span class="sub">${t.fee} ${esc(inv.name)}</span></th><th class="num">${t.amount}</th><th class="num">${t.due}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${creditTotal > 0 ? `<p class="inv-note">${t.credit} ${euro(creditTotal)}</p>` : ''}
    ${inv.type === 'kausi' && inv.reference ? `<p class="inv-note">${t.eachDue}</p>` : ''}
    <dl class="inv-pay">
      <dt>${t.pay}</dt><dd class="total">${euro(total)}</dd>
      ${inv.reference ? `<dt>${t.ref}</dt><dd class="ref">${formatReference(inv.reference)}</dd>` : `<dt>${t.message}</dt><dd>${esc(inv.name)}</dd>`}
    </dl>
    ${barcode ? `<div class="inv-barcode"><p><strong>${t.barcode}</strong></p><p class="code">${barcode}</p><p class="sub">${t.barcodeHelp}</p></div>` : ''}
    <footer class="inv-foot">
      <div>${esc(s.laskuttaja)}<br>${esc(s.osoite)}<br>${esc(s.postitoimipaikka)}</div>
      <div>${t.businessId} ${esc(s.ytunnus)}</div>
      <div>${t.bank} ${esc(s.pankki)}<br>${esc(s.iban)}<br>${t.recipient}: ${esc(s.saaja)}</div>
    </footer>
  </article>`;
}

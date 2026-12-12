# Balance

Bookkeeping for BK-46/Siuntion Sisu YJ T2014: invoices with reference numbers, bank statement matching and player balances. A single web page that works on a phone and a laptop.

**All data stays in an Excel workbook in the team's OneDrive.** The page opens the workbook in the browser, does the work and saves it back. Nothing is sent to a server, and this repo holds only code and made-up sample data.

## Käyttö (suomeksi)

1. Avaa sivu ja valitse **Avaa työkirja** (tai **Uusi työkirja** ensimmäisellä kerralla).
2. **Asetukset:** täytä laskuttajan tiedot, tilinumero (IBAN), kuukausimaksu ja laskutettavat kuukaudet.
3. **Pelaajat:** tuo jäsenlista (Excel, jossa on PelaajaID-sarake). Merkitse laskun kieli ja sponsorihyvitys.
4. **Laskutus:** luo kausilaskut tai turnaus-/varustelaskut. Jo käsin lähetetyt laskut kirjataan kohdasta *Kirjaa jo lähetetty kausilasku*. Avaa lasku, valitse **Tulosta / tallenna PDF** ja jaa PDF WhatsAppissa.
5. **Pankki:** lue verkkopankin tiliote (CSV). Viitteelliset maksut ja viestin pelaajan nimellä maksetut kohdistuvat itse; tarkista loput.
6. **Yleiskuva:** näet kuka on maksanut, mitä on avoinna ja erääntynyt. Muistutus-napista saat valmiin viestin suomeksi ja ruotsiksi.
7. **Tallenna.** Tietokoneella Chrome/Edge tallentaa suoraan samaan tiedostoon. Puhelimessa valitse jakovalikosta OneDrive ja korvaa vanha tiedosto.

Vain yksi henkilö kerrallaan muokkaa työkirjaa, ettei toisen muutokset jää alle.

### Viitenumero

Kauden tunnus + PelaajaID + tarkiste (suomalainen 7-3-1-sääntö). Esimerkiksi kausi 27 ja PelaajaID 19 antaa viitteen **27193**. Sama viite on käytössä koko kauden kaikissa pelaajan laskuissa, ja maksut kohdistetaan vanhimpaan avoimeen veloitukseen ensin.

### Työkirjan välilehdet

| Välilehti | Sisältö |
| --- | --- |
| Asetukset | kausi, maksut, eräpäivä, laskuttaja, IBAN, seuraava laskunumero |
| Pelaajat | PelaajaID, nimi, laskun kieli, sponsorihyvitys, aktiivinen |
| Laskut | yksi rivi per lasku |
| Veloitukset | laskujen rivit: kuukausimaksut, tapahtumat ja hyvitykset (negatiivinen) |
| Pankki | tiliotteen rivit ja niiden kohdistus |

Muita välilehtiä voi lisätä vapaasti; sivu ei koske niihin.

## Development

- Static files in `app/`, no build step. `app/logic.js` is pure logic, `app/workbook.js` maps it to Excel, `app/invoice.js` renders invoices, `app/main.js` is the UI.
- One dependency: [ExcelJS](https://github.com/exceljs/exceljs) 4.4.0 (MIT), vendored in `app/vendor/`.
- Run locally: `python3 -m http.server -d app` and open http://localhost:8000. Try it with `sample/balance-esimerkki.xlsx` and `sample/tiliote-esimerkki.csv`.
- Tests: `node --test tests/*.test.mjs` (Node 22, no install).
- Regenerate the sample files: `node tools/make-sample.mjs`.
- GitHub Pages publishes `app/` on every push to `main` (`.github/workflows/pages.yml`). In the repo settings, Pages source must be "GitHub Actions".

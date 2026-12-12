# balance: bookkeeping for BK-46/Sisu YJ T2014

Bookkeeping app for the BK-46/Siuntion Sisu T13 YJ girls' team (born 2014), a joint team of two village clubs with about 16 players. It is run by volunteers (treasurer and team managers), not accountants, so it has to be simple.

## Status
Phase 1 (fees and payments) built: an Excel workbook in OneDrive holds the data, and a static page in `app/` opens it in the browser, makes invoices with reference numbers, matches the bank CSV and shows balances. Phase 2: sponsors (credit = 20 % of price minus printing on 18 shirts: big logo 6 €, small 4 € per shirt) and costs with receipts. Phase 3: budget vs actual and the club report.

## How it works
- `app/logic.js` pure logic (reference numbers, virtual barcode, invoices, CSV, matching, balances), `app/workbook.js` Excel mapping, `app/invoice.js` invoice HTML (FI/SV), `app/main.js` UI. ExcelJS is vendored in `app/vendor/`.
- Tests: `node --test tests/*.test.mjs`. Sample data: `node tools/make-sample.mjs`.
- `.gitignore` blocks spreadsheets, CSVs, PDFs and images outside `sample/`.

## What it needs to handle
- Monthly YJ fee: 30 € per player per active month (winter and spring, none in summer). Track who has been billed and who has paid.
- Per-event charges: tournaments and Helmariliiga, billed only to participating players. Kit and printing, billed per player.
- Sponsor credit: a family that brings in a sponsor gets 20 % of that sponsorship credited against their player's fees, as a credit and not as cash.
- Sponsors: contracts, amounts (shirt front/back 600 €, sleeve 400 €), invoiced and paid.
- Costs: coaching, hall rent, tournaments, kit, supplies, bank fees.
- Budget versus actuals, by month, with the same accounts as the 2027 budget. Income: toimintamaksut, turnausmaksut, pelivarustemaksut, avustukset/sponsorit. Costs: valmentajakulut, turnaukset, kenttä- ja salivuokrat, varustehankinnat, varusteiden painatus, huoltotarvikkeet, pankkikulut.
- Reports the treasurer can hand to both clubs. Costs are split 50/50 between the clubs where relevant.
- Finnish UI, Swedish where parents see it.

## Rules
- Never commit real data: no names of players or families, no amounts tied to people, no bank details, no secrets. Use made-up sample data in the repo, and keep real data outside it.
- Keep it small and easy to maintain for a volunteer. Prefer few dependencies.
- Euros with Finnish formatting (1 485,00 €), dates as 4.12.2026, Europe/Helsinki time.

## Workflow
- Work on a branch and open a pull request. The maintainer reviews everything before merge; never push to `main`.
- Commit messages in English.

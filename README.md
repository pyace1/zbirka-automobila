# Zbirka autića / Car Collection

Besplatna aplikacija (PWA) za kolekcionare **Hot Wheels, Matchbox, Majorette** i drugih autića.
Free app for die-cast collectors. No ads, no account, **no limit on the number of cars**; your data stays on your device.

## Funkcije / Features

- Slike (do 4 po autu), barkod skener (Chrome na Androidu), upozorenje na duplikate
- Pretraga po **svim poljima** + `marka:matchbox godina:2020 boja:crvena`
- Uvoz: **CSV, Excel (.xlsx/.xls), Word (.docx tabela), JSON**; kolone se same prepoznaju (više jezika)
- Izvoz: CSV, Excel, Word, JSON rezervna kopija (sa slikama)
- Link ka wiki stranici modela (Hot Wheels i Matchbox Fandom, ostalo Wikipedia) i ka prodajnim cenama (eBay) za procenu vrednosti
- Ikonica sa wikija: potvrdiš pravi model, mala slika postaje ikonica u listi
- Verzije modela (boje i grafike): čitaju se iz tabele na wiki stranici; označiš koje imaš ili upišeš boju pa se slika te verzije sama izabere
- Lista želja, statistika, procenjena vrednost kolekcije
- Jezici interfejsa: srpski, English, Deutsch, Slovenčina, Hrvatski, Español, Français, Italiano
- Radi bez interneta nakon prvog otvaranja; instalira se na početni ekran

## Pokretanje

Otvori GitHub Pages adresu repozitorijuma u Chrome-u (Android) ili Safari-ju (iPhone) pa „Dodaj na početni ekran“.
Lokalno: `python -m http.server 8765` u ovom folderu, pa `http://127.0.0.1:8765`.

## Napomene

- Cene se ne povlače automatski (nema besplatnog javnog izvora); link vodi na prodate ponude, vrednost upisuješ ručno.
- Novi jezik: dodaj blok u `i18n.js` i naziv u `LANG_NAMES`.
- Biblioteke u `vendor/`: SheetJS (xlsx), mammoth, docx (licence u istom folderu).

## Collections, compare, wishlist, eBay
- **Several collections** (yours, your brother's...): switch at the top of the list, manage them in *More*. Each has its own cars and wishlist; import/export works on the active collection, the JSON backup holds all of them.
- **Compare** tab: pick two collections, see what is in both / missing in yours / only yours, and add missing models straight to the wishlist (by exact version or by model name).
- **Wishlist**: every model has a eBay search link, plus an eBay button next to the search box.
- **Sell**: prepares an eBay listing (title up to 80 characters + description with all data) and copies it. eBay does not allow pre-filling its form from another site and the app has no server, so you paste it on eBay yourself and add photos and condition there.
- **Support link**: set `TIP.url` in `app.js` (Ko-fi / Buy Me a Coffee / PayPal.me / Revolut.me); the section stays hidden while it is empty.
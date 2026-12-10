# Lodziarnia Atelier – zamówienia lodów i materiałów

Aplikacja webowa dla lodziarni. Klienci składają w niej indywidualne zamówienia na lody i materiały,
a lodziarnia prowadzi receptury, liczy koszty, alergeny i wartości odżywcze oraz planuje produkcję.

Zbudowana w Node.js i Express. Dane trzymane są w pliku JSON, front to czysty HTML/CSS/JS bez frameworków.

## Uruchomienie

```bash
cd lodziarnia
npm install
npm start          # http://localhost:3000
```

- PIN do panelu lodziarni: **1234**. Zmienisz go zmienną środowiskową, np. `ADMIN_PIN=4821 npm start`.
- Port: zmienna `PORT` (domyślnie 3000).
- `npm test` uruchamia testy logiki i API.
- `npm run reset` przywraca dane startowe: usuwa `data/db.json`, który przy kolejnym starcie powstanie z `data/db.seed.json`.
- `npm run images` generuje od nowa ilustracje produktów (`public/img/*.svg`).

## Wersja testowa na Netlify

Aplikacja działa też na Netlify (`netlify.toml`): strona z `public/`, API jako funkcja `netlify/functions/api.js`, dane w Netlify Blobs (`lib/blob-db.js`).

- Zmienne środowiskowe projektu: `ADMIN_PIN` (PIN panelu) i `TEST_MODE=1` (pasek „Wersja testowa” u góry strony).
- Ponowne wdrożenie: uruchom `netlify deploy --prod` w folderze `lodziarnia` albo poproś Claude o wdrożenie.
- Wszystkie dane (zamówienia, receptury, ustawienia) są w jednym dokumencie w magazynie Blobs. Do testów to wystarcza. Przy prawdziwym ruchu warto przejść na bazę danych (np. Netlify Database).

## Co potrafi

### Dla klienta (zakładka „Oferta”)
- Katalog lodów i materiałów (wafle, kubki, łyżeczki, posypki, polewy, sosy, orzechy, pojemniki termo).
- Filtr „Bez:” wyklucza produkty z wybranymi alergenami (mleko, gluten, orzechy, jaja, soja). Do tego wyszukiwarka.
- Karta produktu: skład z udziałem procentowym, alergeny i wartości odżywcze w 100 g, wszystko liczone z receptury.
- Wybór opakowania (lody: 0,5 kg, 1 kg, kuweta 2,5 kg i 5 kg), ilość i **indywidualne życzenia do każdej pozycji**.
- Koszyk zapamiętywany w przeglądarce.
- Formularz zamówienia: dane, firma i NIP, odbiór lub dostawa, termin (minimalne wyprzedzenie ustawiane w `settings.minLeadDays`) oraz życzenia, np. smak na zamówienie.

### Panel lodziarni (chroniony PIN-em)
- **Zamówienia:** liczniki (nowe, w realizacji, odbiory dziś i jutro, sprzedaż z 30 dni), filtry statusów, wyszukiwarka, szybka zmiana statusu, szczegóły z notatką wewnętrzną, wydruk.
- **Plan produkcji:** ile kg każdego smaku trzeba zrobić, zapotrzebowanie na surowce z kosztami i materiały do wydania. Wszystko dla wybranych statusów zamówień.
- **Oferta i marże:** cena, koszt, marża i food cost każdego produktu. Dodawanie, edycja i ukrywanie produktów.
- **Receptury:** edytor z kalkulacją na żywo (wsad, koszt wsadu, koszt 1 kg, food cost), skalowaniem do dowolnej masy, automatycznymi alergenami i wartościami odżywczymi.
- **Surowce:** ceny, 14 alergenów wg UE i wartości odżywcze. Zmiana ceny od razu przelicza receptury i marże.

## Struktura

```
lodziarnia/
├── server.js                 # start serwera
├── lib/app.js                # API (Express) i walidacja
├── lib/db.js                 # baza JSON z zapisem atomowym
├── lib/weather.js            # prognoza (Open-Meteo) + ręczne ustawienia dni
├── data/db.seed.json         # dane startowe: surowce, receptury, oferta
├── public/                   # front: index.html, css, js, img
│   └── js/calc.js            # obliczenia wspólne dla serwera i przeglądarki
├── scripts/generate-images.js
└── test/app.test.js
```

## API

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/api/settings` | dane lodziarni |
| GET | `/api/catalog` | oferta dla klienta (bez kosztów) |
| GET | `/api/promo` | rabaty i pogoda na 14 dni (dla klienta) |
| POST | `/api/orders` | złożenie zamówienia (ceny i rabaty liczy serwer) |
| POST | `/api/admin/login` | sprawdzenie PIN-u |
| GET/PATCH/DELETE | `/api/admin/orders[/:id]` | zamówienia |
| GET | `/api/admin/production?statuses=nowe,w_realizacji` | plan produkcji |
| GET/POST/PUT/DELETE | `/api/admin/products`, `/recipes`, `/ingredients` | oferta, receptury, surowce |
| GET / PUT | `/api/admin/weather`, `/api/admin/weather/:date` | kalendarz pogody, tryb dnia `auto` / `bad` / `good` |
| PUT | `/api/admin/promo` | ustawienia rabatów i progów pogody |

Endpointy `/api/admin/*` wymagają nagłówka `x-admin-pin`.

## Uwagi na produkcję
- Prosty PIN wystarcza w pracowni. Do wdrożenia w internecie warto dodać logowanie użytkowników i HTTPS.
- Plik JSON sprawdza się przy jednej lodziarni. Przy większym ruchu lepiej przejść na bazę danych (np. SQLite lub PostgreSQL).
- Powiadomienia e-mail lub SMS o nowych zamówieniach nie są jeszcze podłączone.

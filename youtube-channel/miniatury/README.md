# Miniatury ProfitLab (SVG, 1280×720)

32 pliki: `film{1-8}-{A|B}-{pl|en}.svg`. Każdy film ma własny motyw (skarbonka, lejek, wykres, koszyk, chip AI, wykres kołowy, tarcza, megafon), a warianty A i B różnią się układem i kolorystyką, więc nadają się do testu A/B (Test & Compare w YouTube Studio).

## Eksport do PNG (YouTube wymaga JPG/PNG/GIF/WebP do 2 MB)
- Przeglądarka: otwórz SVG, zrób zrzut 1280×720.
- Inkscape: `inkscape film1-A-pl.svg -o film1-A-pl.png -w 1280`
- Playwright/Chromium: screenshot strony ze `file://` w viewport 1280×720.

## Edycja
Teksty zmienisz w `generate.py` (słownik `TXT`) i uruchomisz: `python3 generate.py .` w tym folderze.
Czcionka: Inter (fallback Arial Black); dla spójnego wyglądu zainstaluj Inter przed eksportem.
Nagłówki miniatur odpowiadają tytułom z `03-pierwsze-filmy.md`; sprawdź, czy tekst nie obiecuje więcej niż film (np. liczby w filmach 3 i 5).

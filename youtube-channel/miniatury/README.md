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

---
# Okładki Shortsów (`shorts/`)
76 plików: `S{film}-{nr}-{pl|en}-{pion|kadr}.svg`, czyli 19 Shortsów × PL/EN × pion 1080×1920 i kadr poziomy 1280×720.
Motywy są wspólne dla Shortsów z jednego filmu (spójność z miniaturą filmu), a każdy Short ma własny nagłówek, tło, układ i nachylenie motywu. Generator: `python3 generate_shorts.py shorts`.
W pionie nagłówek jest w górnej części, a logo ok. 1560 px, nad dolnym pasem interfejsu YouTube. Ważne elementy trzymaj poza dolnymi ~350 px i prawą krawędzią.
Przed użyciem sprawdź zgodność nagłówków z filmem: S5-1 („3 godziny → 5 min") podawaj tylko, jeśli to zmierzyłeś, a S5-2 („Zostało 7") tylko wtedy, gdy faktycznie testowałeś więcej narzędzi.

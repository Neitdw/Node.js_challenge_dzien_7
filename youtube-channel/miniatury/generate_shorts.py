# Generuje okładki Shortsów: pion 1080x1920 i kadr poziomy 1280x720 (PL/EN).
# Użycie: python3 generate_shorts.py <katalog_wyjściowy>   (motywy z generate.py)
import os, sys, re
from xml.sax.saxutils import escape
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, "generate.py"), encoding="utf-8").read()
ns = {"sys": sys}
sys.argv_backup = sys.argv
# wczytaj tylko motywy i kolory (do definicji MOT), bez uruchamiania generatora
head = src[:src.index("TXT={")]
head = head.replace("OUT = sys.argv[1]", "OUT = ''")
exec(head, ns)
N,G,Y,W,R = ns["N"],ns["G"],ns["Y"],ns["W"],ns["R"]
MOT = ns["MOT"]
OUT = sys.argv[1] if len(sys.argv) > 1 else "shorts"

# id: (film, PL, EN)
S = [
 ("S2-1",2,"LEJEK BEZ REKLAM","FUNNEL, NO ADS"),
 ("S2-2",2,"1 LEJEK = 1 OFERTA","1 FUNNEL = 1 OFFER"),
 ("S3-1",3,"500 zł × 20 LAT","500 × 20 YEARS"),
 ("S3-2",3,"OSTATNIE 5 LAT","THE LAST 5 YEARS"),
 ("S3-3",3,"START DZIŚ?","START TODAY?"),
 ("S4-1",4,"TANIO ≠ MAŁA MARŻA","CHEAP ≠ LOW MARGIN"),
 ("S4-2",4,"JEDNA PRZEWAGA","ONE EDGE"),
 ("S5-1",5,"3 GODZINY → 5 MIN","3 HOURS → 5 MIN"),
 ("S5-2",5,"ZOSTAŁO 7","ONLY 7 LEFT"),
 ("S5-3",5,"NIE WKLEJAJ TEGO","DON'T PASTE THIS"),
 ("S6-1",6,"ETF W 30 SEKUND","ETF IN 30 SEC"),
 ("S6-2",6,"SPRAWDŹ 4 RZECZY","CHECK 4 THINGS"),
 ("S6-3",6,"BŁĄD NOWICJUSZA","BEGINNER MISTAKE"),
 ("S7-1",7,"LISTA 50 OSÓB","LIST OF 50"),
 ("S7-2",7,"3 PYTANIA","3 QUESTIONS"),
 ("S7-3",7,"PIERWSZY KLIENT","CLIENT #1"),
 ("S8-1",8,"TEN NAGŁÓWEK ODSTRASZA","THIS HEADLINE FAILS"),
 ("S8-2",8,"1 KAMPANIA 1 CEL","1 CAMPAIGN 1 GOAL"),
 ("S8-3",8,"MIERZ 3 LICZBY","TRACK 3 NUMBERS"),
]
BG   = [N, "#0A2A43", "#0E2F2A", "#1A2350", "#12243F", "#0B2C3A", "#201A4A"]
ACC  = ["#12305a", "#124a63", "#14503f", "#2a3a80", "#1c4a7a", "#0f5a6b", "#3a2f7a"]
SHAPE = ["circle", "diag", "stripes", "ring", "circle", "diag", "ring"]

def wrap(t, mx):
    import itertools
    words = t.split()
    if len(t) <= mx: return [t]
    best = None
    for k in (2, 3):
        for cuts in itertools.combinations(range(1, len(words)), k-1):
            idx = (0,)+cuts+(len(words),)
            ls = [" ".join(words[idx[i]:idx[i+1]]) for i in range(k)]
            m = max(len(l) for l in ls)
            if best is None or (m, k) < (best[0], best[2]): best = (m, ls, k)
        if best and best[0] <= mx: break
    return best[1] if best else [t]

def shape(kind, acc, w, h):
    if kind == "circle": return f'<circle cx="{w*0.5}" cy="{h*0.55}" r="{min(w,h)*0.46}" fill="{acc}"/>'
    if kind == "ring":   return f'<circle cx="{w*0.5}" cy="{h*0.55}" r="{min(w,h)*0.44}" fill="none" stroke="{acc}" stroke-width="{min(w,h)*0.07}"/>'
    if kind == "diag":   return f'<polygon points="0,{h*0.62} {w},{h*0.3} {w},{h} 0,{h}" fill="{acc}"/>'
    return "".join(f'<rect x="{-50+i*(w/5)}" y="0" width="{w/12}" height="{h}" fill="{acc}" transform="skewX(-18)"/>' for i in range(8))

def svg(idx, sid, film, text, lang, vertical):
    bg, acc, sh = BG[idx%len(BG)], ACC[idx%len(ACC)], SHAPE[idx%len(SHAPE)]
    w, h = (1080,1920) if vertical else (1280,720)
    c1, c2 = (Y, W) if idx%2==0 else (W, Y)
    mot = MOT[film-1]()
    rot = (-7, 5, 0, 8, -4)[idx%5]
    lines = wrap(text, 12 if vertical else 14)
    sizes = [max(min(170 if vertical else 140, int((900 if vertical else 620)/(0.62*max(len(l),1)))), 64) for l in lines]
    parts = []
    if vertical:
        y = 330; cx = w/2; anchor = "middle"
        for i, l in enumerate(lines):
            wd = int(min(900, 0.62*sizes[i]*len(l)))
            parts.append(f'<text x="{cx}" y="{y}" font-size="{sizes[i]}" font-weight="900" text-anchor="middle" fill="{c1 if i==0 else c2}" textLength="{wd}" lengthAdjust="spacingAndGlyphs" font-family="Inter, Arial Black, Arial, sans-serif">{escape(l)}</text>')
            y += sizes[min(i+1,len(sizes)-1)]*0.85 + 30
        motif = f'<g transform="translate(202,{max(y+40,780)}) scale(1.35) rotate({rot} 250 250)" font-family="Inter, Arial Black, Arial, sans-serif">{mot}</g>'
        brand = f'<text x="{w/2}" y="1560" font-size="54" font-weight="800" text-anchor="middle" fill="{G}" font-family="Inter, Arial, sans-serif">Profit<tspan fill="{Y}">Lab</tspan></text>'
        badge = f'<g transform="translate(120,110)"><circle r="56" fill="{Y}"/><text y="20" font-size="46" font-weight="900" text-anchor="middle" fill="{N}" font-family="Inter, Arial Black, Arial, sans-serif">{sid.replace("-",".")}</text></g>'
    else:
        total = sum(sizes)*0.95 + 24*(len(lines)-1); y = 360-total/2+sizes[0]*0.85
        for i, l in enumerate(lines):
            wd = int(min(620, 0.62*sizes[i]*len(l)))
            parts.append(f'<text x="60" y="{int(y)}" font-size="{sizes[i]}" font-weight="900" fill="{c1 if i==0 else c2}" textLength="{wd}" lengthAdjust="spacingAndGlyphs" font-family="Inter, Arial Black, Arial, sans-serif">{escape(l)}</text>')
            if i+1 < len(lines): y += sizes[i+1]*0.85 + 24 + sizes[i]*0.1
        motif = f'<g transform="translate(740,110) rotate({rot} 250 250)" font-family="Inter, Arial Black, Arial, sans-serif">{mot}</g>'
        brand = f'<text x="60" y="660" font-size="34" font-weight="800" fill="{G}" font-family="Inter, Arial, sans-serif">Profit<tspan fill="{Y}">Lab</tspan></text>'
        badge = f'<g transform="translate(1160,60)"><circle r="42" fill="{Y}"/><text y="14" font-size="30" font-weight="900" text-anchor="middle" fill="{N}" font-family="Inter, Arial Black, Arial, sans-serif">{sid.replace("-",".")}</text></g>'
    bar = f'<rect x="0" y="0" width="{22 if not vertical else 1080}" height="{720 if not vertical else 22}" fill="{G}"/>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="{escape(text)}">
<title>ProfitLab · Short {sid.replace("-",".")} · {lang.upper()}</title>
<rect width="{w}" height="{h}" fill="{bg}"/>{shape(sh, acc, w, h)}{bar}{motif}{''.join(parts)}{brand}{badge}</svg>'''

os.makedirs(OUT, exist_ok=True); n = 0
for i, (sid, film, pl, en) in enumerate(S):
    for lang, t in (("pl", pl), ("en", en)):
        for vert, suf in ((True, "pion"), (False, "kadr")):
            open(f"{OUT}/{sid}-{lang}-{suf}.svg", "w", encoding="utf-8").write(svg(i, sid, film, t, lang, vert)); n += 1
print(n)

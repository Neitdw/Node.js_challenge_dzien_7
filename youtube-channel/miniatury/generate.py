import os, sys
from xml.sax.saxutils import escape
OUT = sys.argv[1]
N,G,Y,W,R = "#0B1F3A","#19C37D","#FFC53D","#FFFFFF","#FF5A5F"

# ---- motifs: drawn in 500x500 box ----
def m1():  # piggy bank + falling chart
    return f'''<ellipse cx="250" cy="300" rx="170" ry="130" fill="{Y}"/><circle cx="395" cy="270" r="48" fill="{Y}"/>
<circle cx="415" cy="262" r="8" fill="{N}"/><rect x="170" y="195" width="100" height="14" rx="7" fill="{N}"/>
<rect x="150" y="410" width="36" height="60" rx="10" fill="{Y}"/><rect x="300" y="410" width="36" height="60" rx="10" fill="{Y}"/>
<polyline points="10,60 120,110 200,90 320,200 480,330" fill="none" stroke="{R}" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
<polygon points="440,340 500,360 480,300" fill="{R}"/><circle cx="250" cy="300" r="46" fill="none" stroke="{N}" stroke-width="10" stroke-dasharray="14 10"/>'''
def m2():  # funnel
    return f'''<polygon points="20,40 480,40 320,260 320,430 180,470 180,260" fill="{G}"/>
<polygon points="70,40 430,40 400,90 100,90" fill="{Y}"/>
<g fill="{W}"><circle cx="110" cy="15" r="14"/><circle cx="200" cy="5" r="14"/><circle cx="300" cy="12" r="14"/><circle cx="390" cy="4" r="14"/></g>
<circle cx="250" cy="500" r="0" fill="{W}"/><rect x="215" y="430" width="70" height="60" rx="12" fill="{Y}"/>
<text x="250" y="474" font-size="44" font-weight="900" text-anchor="middle" fill="{N}">zł</text>'''
def m3():  # exponential curve + coins
    pts=" ".join(f"{20+i*24},{470-(1.15**i-1)*7:.0f}" for i in range(20))
    coins="".join(f'<ellipse cx="{70+ (i%2)*6}" cy="{455-i*22}" rx="56" ry="16" fill="{Y}" stroke="{N}" stroke-width="4"/>' for i in range(6))
    return f'''<line x1="10" y1="480" x2="490" y2="480" stroke="{W}" stroke-width="6"/><line x1="10" y1="480" x2="10" y2="20" stroke="{W}" stroke-width="6"/>
<polyline points="{pts}" fill="none" stroke="{G}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="476" cy="{470-(1.15**19-1)*7:.0f}" r="20" fill="{Y}"/>{coins}'''
def m4():  # price tag + cart
    return f'''<path d="M60 90 H110 L170 300 H410 L450 150 H130" fill="none" stroke="{G}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="210" cy="380" r="34" fill="{G}"/><circle cx="370" cy="380" r="34" fill="{G}"/>
<g transform="rotate(-14 330 90)"><path d="M230 20 H400 L440 60 L400 100 H230 Z" fill="{Y}"/><circle cx="262" cy="60" r="10" fill="{N}"/>
<text x="345" y="76" font-size="46" font-weight="900" text-anchor="middle" fill="{N}">−%</text></g>'''
def m5():  # chip / gear
    teeth="".join(f'<rect x="{235}" y="20" width="30" height="70" rx="8" fill="{G}" transform="rotate({a} 250 250)"/>' for a in range(0,360,45))
    pins="".join(f'<rect x="{x}" y="{y}" width="34" height="34" fill="{Y}"/>' for x,y in [(150,160),(316,160),(150,306),(316,306)])
    return f'''{teeth}<circle cx="250" cy="250" r="165" fill="{G}"/><rect x="140" y="140" width="220" height="220" rx="28" fill="{N}" stroke="{Y}" stroke-width="10"/>
<text x="250" y="292" font-size="120" font-weight="900" text-anchor="middle" fill="{Y}">AI</text>
<text x="250" y="410" font-size="0" fill="{W}"></text>'''
def m6():  # pie of segments / basket
    import math
    def seg(a0,a1,c):
        r=200;x0=250+r*math.cos(math.radians(a0));y0=250+r*math.sin(math.radians(a0));x1=250+r*math.cos(math.radians(a1));y1=250+r*math.sin(math.radians(a1))
        return f'<path d="M250 250 L{x0:.0f} {y0:.0f} A{r} {r} 0 0 1 {x1:.0f} {y1:.0f} Z" fill="{c}" stroke="{N}" stroke-width="8"/>'
    return seg(-90,20,G)+seg(20,110,Y)+seg(110,190,W)+seg(190,270,"#3A7BD5")+f'<circle cx="250" cy="250" r="62" fill="{N}"/><text x="250" y="272" font-size="64" font-weight="900" text-anchor="middle" fill="{Y}">ETF</text>'
def m7():  # target + people dots
    return f'''<circle cx="250" cy="250" r="210" fill="{W}"/><circle cx="250" cy="250" r="160" fill="{R}"/><circle cx="250" cy="250" r="110" fill="{W}"/><circle cx="250" cy="250" r="60" fill="{G}"/>
<line x1="250" y1="250" x2="450" y2="50" stroke="{Y}" stroke-width="14" stroke-linecap="round"/><polygon points="430,20 490,10 480,70" fill="{Y}"/>
<g fill="{Y}"><circle cx="70" cy="470" r="20"/><circle cx="130" cy="470" r="20"/><circle cx="190" cy="470" r="20"/><circle cx="250" cy="470" r="20"/><circle cx="310" cy="470" r="20"/></g>'''
def m8():  # megaphone + X marks
    return f'''<polygon points="60,200 260,110 260,390 60,300" fill="{Y}"/><rect x="40" y="200" width="60" height="100" rx="12" fill="{Y}"/><rect x="250" y="140" width="40" height="220" rx="12" fill="{G}"/>
<rect x="100" y="300" width="50" height="110" rx="12" fill="{Y}"/>
<g stroke="{R}" stroke-width="24" stroke-linecap="round"><line x1="340" y1="90" x2="400" y2="150"/><line x1="400" y1="90" x2="340" y2="150"/><line x1="380" y1="210" x2="440" y2="270"/><line x1="440" y1="210" x2="380" y2="270"/><line x1="340" y1="330" x2="400" y2="390"/><line x1="400" y1="330" x2="340" y2="390"/></g>'''
MOT=[m1,m2,m3,m4,m5,m6,m7,m8]

TXT={ # film: {(var,lang):[lines]}
1:{("A","pl"):["90% NIE","OSZCZĘDZA"],("A","en"):["WHY YOU'RE","BROKE"],("B","pl"):["BŁĄD ZA","100 TYS. zł"],("B","en"):["COSTLY SAVINGS","MISTAKE"]},
2:{("A","pl"):["5 LEJKÓW","SPRZEDAŻY"],("A","en"):["5 SALES","FUNNELS"],("B","pl"):["SPRZEDAJ,","GDY ŚPISZ"],("B","en"):["SELL WHILE","YOU SLEEP"]},
3:{("A","pl"):["PROCENT","SKŁADANY"],("A","en"):["COMPOUND","INTEREST"],("B","pl"):["500 zł ×","20 LAT"],("B","en"):["500 ×","20 YEARS"]},
4:{("A","pl"):["JAK WYGRAŁ","CENĄ"],("A","en"):["HOW THEY WON","ON PRICE"],("B","pl"):["TANIO ≠","MAŁA MARŻA"],("B","en"):["CHEAP ≠","LOW MARGIN"]},
5:{("A","pl"):["7 NARZĘDZI","AI"],("A","en"):["7 AI","TOOLS"],("B","pl"):["AI OSZCZĘDZA","TWÓJ CZAS"],("B","en"):["AI SAVES","YOUR TIME"]},
6:{("A","pl"):["ETF BEZ","ŻARGONU"],("A","en"):["ETFs","EXPLAINED"],("B","pl"):["CZYM JEST","ETF?"],("B","en"):["WHAT IS","AN ETF?"]},
7:{("A","pl"):["10 KLIENTÓW","BEZ BUDŻETU"],("A","en"):["10 CLIENTS,","NO BUDGET"],("B","pl"):["30 DNI,","10 KLIENTÓW"],("B","en"):["30 DAYS,","10 CLIENTS"]},
8:{("A","pl"):["5 BŁĘDÓW W","MARKETINGU"],("A","en"):["5 MARKETING","MISTAKES"],("B","pl"):["DLACZEGO","NIE SPRZEDAJE?"],("B","en"):["WHY ISN'T","IT SELLING?"]},
}
TAG={"pl":"BIZNES I FINANSE BEZ ŚCIEMY","en":"BUSINESS & MONEY, NO HYPE"}
TITLE={1:"Film 1",2:"Film 2",3:"Film 3",4:"Film 4",5:"Film 5",6:"Film 6",7:"Film 7",8:"Film 8"}

def build(f,v,l):
    lines=TXT[f][(v,l)]
    mot=MOT[f-1]()
    if v=="A":
        bg=f'<rect width="1280" height="720" fill="{N}"/><circle cx="1050" cy="360" r="330" fill="#12305a"/>'
        tx,anchor,mx=60,"start",740
        c1,c2=Y,W
        bar=f'<rect x="0" y="0" width="22" height="720" fill="{G}"/>'
    else:
        bg=f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{N}"/><stop offset="0.62" stop-color="{N}"/><stop offset="0.62" stop-color="#0f7d52"/><stop offset="1" stop-color="{G}"/></linearGradient></defs><rect width="1280" height="720" fill="url(#g)"/>'
        tx,anchor,mx=1220,"end",40
        c1,c2=W,Y
        bar=f'<rect x="0" y="698" width="1280" height="22" fill="{Y}"/>'
    # text sizing (zone 660 px wide)
    out=[]
    sizes=[max(min(150,int(640/(0.62*max(len(t),1)))),70) for t in lines]
    total=sum(sizes)*0.95+24*(len(lines)-1)
    y=360-total/2+sizes[0]*0.85
    for i,t in enumerate(lines):
        size=sizes[i]
        w=int(min(660,0.62*size*len(t)))
        col=c1 if i==0 else c2
        out.append(f'<text x="{tx}" y="{int(y)}" font-size="{size}" font-weight="900" text-anchor="{anchor}" fill="{col}" textLength="{w}" lengthAdjust="spacingAndGlyphs" font-family="Inter, Arial Black, Arial, sans-serif">{escape(t)}</text>')
        if i+1<len(lines): y+=sizes[i+1]*0.85+24+(size-sizes[i+1])*0.0+size*0.1
    badge_x = 60 if v=="A" else 1220
    brand=f'<text x="{badge_x}" y="660" font-size="34" font-weight="800" text-anchor="{anchor}" fill="{G if v=="A" else W}" font-family="Inter, Arial, sans-serif">Profit<tspan fill="{Y}">Lab</tspan>  <tspan font-size="22" font-weight="600" fill="{W}" opacity="0.8">· {escape(TAG[l])}</tspan></text>'
    num=f'<g transform="translate({60 if v=="B" else 1160},60)"><circle r="42" fill="{Y}"/><text y="18" font-size="52" font-weight="900" text-anchor="middle" fill="{N}" font-family="Inter, Arial Black, Arial, sans-serif">#{f}</text></g>'
    svg=f'''<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" role="img" aria-label="{escape(' '.join(lines))}">
<title>ProfitLab · film {f} · wariant {v} · {l.upper()}</title>
{bg}{bar}<g transform="translate({mx},110) scale(1.0)" font-family="Inter, Arial Black, Arial, sans-serif">{mot}</g>
{''.join(out)}{brand}{num}</svg>'''
    return svg
os.makedirs(OUT,exist_ok=True)
n=0
for f in range(1,9):
    for v in "AB":
        for l in ("pl","en"):
            open(f"{OUT}/film{f}-{v}-{l}.svg","w",encoding="utf-8").write(build(f,v,l)); n+=1
print(n)

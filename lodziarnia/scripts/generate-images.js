/*
 * Generuje unikatowe ilustracje SVG produktów do public/img/.
 * Każdy produkt ma własną kompozycję, kolorystykę, dodatki i wzór tła.
 * Uruchom: npm run images
 */
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'public', 'img');
fs.mkdirSync(OUT, { recursive: true });

// Deterministyczny generator pseudolosowy (każdy plik zawsze taki sam, ale różny od innych)
function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

const frame = (id, bg, pattern, body, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" role="img" aria-label="${label}">
<defs>
  <pattern id="pt-${id}" width="24" height="24" patternUnits="userSpaceOnUse">${pattern}</pattern>
  <linearGradient id="steel-${id}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#E9E6E0"/><stop offset=".55" stop-color="#C9C4BB"/><stop offset="1" stop-color="#A8A196"/>
  </linearGradient>
  <radialGradient id="glow-${id}" cx=".5" cy=".42" r=".6">
    <stop offset="0" stop-color="#FFFFFF" stop-opacity=".75"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="400" height="300" fill="${bg}"/>
<rect width="400" height="300" fill="url(#pt-${id})"/>
<rect width="400" height="300" fill="url(#glow-${id})"/>
${body}
</svg>
`;

// ---------- Lody w kuwecie ----------

function mound(peaks) {
    // peaks: [[x, y], ...] od lewej do prawej; podstawa na y=170
    let d = 'M72 172 ';
    let prev = [72, 172];
    peaks.forEach((p) => {
        const cx = (prev[0] + p[0]) / 2;
        d += `Q ${cx} ${Math.min(prev[1], p[1]) - 18} ${p[0]} ${p[1]} `;
        prev = p;
    });
    d += `Q ${(prev[0] + 328) / 2} ${prev[1] - 10} 328 172 Z`;
    return d;
}

function tray(id, base, dark, light, peaks, ridges, toppings) {
    const ridgeSvg = ridges.map((r) => `<path d="${r}" fill="none" stroke="${dark}" stroke-width="3" stroke-linecap="round" opacity=".55"/>`).join('');
    const highlight = ridges.slice(0, 2).map((r) => `<path d="${r}" fill="none" stroke="${light}" stroke-width="2" stroke-linecap="round" transform="translate(-3 -4)" opacity=".8"/>`).join('');
    return `
<ellipse cx="200" cy="256" rx="160" ry="16" fill="#3A2419" opacity=".14"/>
<path d="M76 176 L324 176 L306 250 Q304 256 298 256 L102 256 Q96 256 94 250 Z" fill="url(#steel-${id})"/>
<path d="M90 200 L310 200" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="2"/>
<path d="${mound(peaks)}" fill="${base}"/>
<path d="${mound(peaks)}" fill="${dark}" opacity=".18" transform="translate(0 6) scale(1 .98)"/>
${ridgeSvg}${highlight}
<rect x="64" y="166" width="272" height="14" rx="5" fill="#DCD7CF" stroke="#A8A196" stroke-width="1.5"/>
${toppings}`;
}

const items = [];

// 1. Pistacja – zielona, posypana siekanymi pistacjami i całymi orzechami w łupinach
items.push(['pistacja', 'Lody pistacjowe', () => {
    const r = rng(11);
    let nuts = '';
    for (let i = 0; i < 16; i++) {
        const x = 110 + r() * 180; const y = 110 + r() * 50; const a = r() * 180;
        nuts += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="5" ry="3" fill="${r() > .5 ? '#6F8B2F' : '#A9C25A'}" transform="rotate(${a.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
    }
    const shell = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><ellipse rx="16" ry="11" fill="#E6D3B3" stroke="#B89B72" stroke-width="1.5"/><ellipse rx="9" ry="7" cx="3" fill="#7E9B3A"/><path d="M-6 -4 Q2 -9 10 -3" stroke="#9B5D6E" stroke-width="2" fill="none"/></g>`;
    return frame('pistacja', '#EDEFDD',
        '<path d="M0 24 L24 0" stroke="#C9CFA8" stroke-width="1.2"/>',
        tray('pistacja', '#B9C67C', '#7F8E45', '#DDE6B0',
            [[120, 118], [170, 96], [230, 104], [285, 122]],
            ['M100 150 Q150 120 200 138 T300 140', 'M120 128 Q170 104 220 118 T290 130'],
            nuts + shell(250, 92, -20) + shell(140, 104, 25)) +
        shell(340, 238, 10) + shell(62, 236, -30), 'Lody pistacjowe w kuwecie');
}]);

// 2. Czekolada – ciemna, z kawałkami czekolady i ziarnami kakao
items.push(['czekolada', 'Lody czekoladowe', () => {
    const r = rng(22);
    let shards = '';
    for (let i = 0; i < 9; i++) {
        const x = 110 + r() * 180; const y = 100 + r() * 55; const s = 6 + r() * 8;
        shards += `<path d="M${x} ${y} l${s} ${-s * .4} l${s * .3} ${s} l${-s * 1.1} ${s * .3} z" fill="#2B160D" stroke="#6A4130" stroke-width="1"/>`;
    }
    const bean = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><ellipse rx="13" ry="8" fill="#6B3A22"/><path d="M-11 0 Q0 -3 11 0" stroke="#3A1E10" stroke-width="2" fill="none"/></g>`;
    const bar = `<g transform="translate(250 60) rotate(18)"><rect width="70" height="44" rx="3" fill="#3B2014"/>${[0, 1, 2].map((c) => [0, 1].map((rw) => `<rect x="${4 + c * 22}" y="${4 + rw * 20}" width="19" height="16" rx="2" fill="#4E2B1B" stroke="#2A140B"/>`).join('')).join('')}</g>`;
    return frame('czekolada', '#F0E4D8',
        '<rect x="9" y="9" width="6" height="6" fill="#E2CDB8"/>',
        bar + tray('czekolada', '#5C3524', '#2E180E', '#8A5A43',
            [[115, 116], [160, 100], [210, 92], [262, 108], [300, 128]],
            ['M95 152 Q140 126 190 140 T305 146', 'M118 126 Q165 106 215 118 T292 128', 'M140 108 Q190 96 240 104'],
            shards) + bean(70, 240, 30) + bean(334, 244, -15) + bean(352, 226, 40), 'Lody czekoladowe w kuwecie');
}]);

// 3. Wanilia – kremowa, z ziarenkami wanilii, laskami i kwiatem orchidei
items.push(['wanilia', 'Lody waniliowe', () => {
    const r = rng(33);
    let seeds = '';
    for (let i = 0; i < 60; i++) {
        seeds += `<circle cx="${(100 + r() * 200).toFixed(1)}" cy="${(105 + r() * 62).toFixed(1)}" r="${(0.8 + r() * 1.2).toFixed(1)}" fill="#3B2A1E" opacity=".75"/>`;
    }
    const pod = (d) => `<path d="${d}" stroke="#3B2417" stroke-width="7" stroke-linecap="round" fill="none"/><path d="${d}" stroke="#6B4A33" stroke-width="2" stroke-linecap="round" fill="none" transform="translate(0 -1.5)"/>`;
    const flower = `<g transform="translate(300 78)">${[0, 72, 144, 216, 288].map((a) => `<ellipse rx="9" ry="20" cy="-16" fill="#FFF8E6" stroke="#E6D29A" stroke-width="1.5" transform="rotate(${a})"/>`).join('')}<circle r="8" fill="#F2C94C"/></g>`;
    return frame('wanilia', '#F7EFDC',
        '<circle cx="12" cy="12" r="2" fill="#E9D9B4"/>',
        tray('wanilia', '#F6EBCB', '#D9C28A', '#FFFFFF',
            [[125, 112], [185, 98], [245, 102], [290, 120]],
            ['M100 150 Q160 124 210 140 T305 142', 'M125 124 Q180 104 230 116'],
            seeds + pod('M150 96 Q200 70 262 88')) +
        pod('M44 250 Q110 226 170 262') + flower, 'Lody waniliowe w kuwecie');
}]);

// 4. Truskawka – różowy sorbet z połówkami truskawek i listkami mięty
items.push(['truskawka', 'Sorbet truskawkowy', () => {
    const berry = (x, y, s, a) => {
        const r = rng(Math.round(x * y));
        let dots = '';
        for (let i = 0; i < 7; i++) dots += `<ellipse cx="${(-6 + r() * 12).toFixed(1)}" cy="${(-2 + r() * 14).toFixed(1)}" rx="1" ry="1.6" fill="#F7E08A"/>`;
        return `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M0 22 C-18 10 -16 -8 0 -8 C16 -8 18 10 0 22 Z" fill="#D7263D"/><path d="M0 18 C-10 9 -9 -3 0 -3 C9 -3 10 9 0 18 Z" fill="#F07A85"/>${dots}<path d="M-9 -8 L-3 -12 L0 -16 L3 -12 L9 -8 L2 -9 L0 -6 L-2 -9 Z" fill="#4F8A3A"/></g>`;
    };
    const mint = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><path d="M0 0 Q12 -14 26 0 Q12 14 0 0 Z" fill="#5FA05A"/><path d="M2 0 L24 0" stroke="#3D7A3A" stroke-width="1.2"/></g>`;
    return frame('truskawka', '#F8E3E1',
        '<circle cx="6" cy="6" r="3" fill="#F2CFCB"/><circle cx="18" cy="18" r="1.6" fill="#F2CFCB"/>',
        tray('truskawka', '#E8909A', '#B8505E', '#F7C3C8',
            [[118, 120], [168, 102], [214, 110], [258, 98], [298, 124]],
            ['M96 152 Q150 128 200 142 T306 144', 'M120 128 Q160 112 205 122 T296 130'],
            berry(178, 94, 1.1, -15) + berry(238, 104, .95, 20) + mint(200, 92, -30)) +
        berry(56, 232, 1.2, 10) + berry(346, 236, 1.1, -20) + mint(330, 70, 15), 'Sorbet truskawkowy w kuwecie');
}]);

// 5. Słony karmel – złoty, z polewą karmelową i kryształkami soli
items.push(['karmel', 'Lody słony karmel', () => {
    const r = rng(55);
    let salt = '';
    for (let i = 0; i < 14; i++) {
        const x = 110 + r() * 180; const y = 98 + r() * 50;
        salt += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="5" height="5" fill="#FFFFFF" stroke="#E8E1D6" transform="rotate(${(r() * 90).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
    }
    const drizzle = '<path d="M110 132 Q140 100 165 128 T215 118 T262 112 T296 132" stroke="#8A4E14" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M165 128 q2 18 -2 30" stroke="#8A4E14" stroke-width="6" stroke-linecap="round" fill="none"/><path d="M262 112 q3 22 0 36" stroke="#8A4E14" stroke-width="6" stroke-linecap="round" fill="none"/>';
    const jar = `<g transform="translate(300 40)"><rect x="6" y="0" width="44" height="10" rx="2" fill="#B08A3E"/><rect x="0" y="10" width="56" height="62" rx="10" fill="#C98A3D" opacity=".9"/><rect x="8" y="30" width="40" height="22" rx="3" fill="#FFFCF6"/><text x="28" y="45" font-family="Georgia, serif" font-size="9" text-anchor="middle" fill="#3A2419">SÓL</text></g>`;
    return frame('karmel', '#F5E8D3',
        '<path d="M0 12 Q6 6 12 12 T24 12" stroke="#E6D0AE" stroke-width="1.4" fill="none"/>',
        jar + tray('karmel', '#DDA65F', '#A9702F', '#F2CF96',
            [[120, 114], [180, 100], [236, 96], [292, 120]],
            ['M98 150 Q150 126 205 140 T304 144'],
            drizzle + salt), 'Lody słony karmel w kuwecie');
}]);

// 6. Stracciatella – biała baza z cienkimi płatkami czekolady i spiralą polewy
items.push(['stracciatella', 'Lody stracciatella', () => {
    const r = rng(66);
    let flakes = '';
    for (let i = 0; i < 26; i++) {
        const x = 100 + r() * 200; const y = 104 + r() * 60; const w = 4 + r() * 10;
        flakes += `<path d="M${x.toFixed(1)} ${y.toFixed(1)} q${(w / 2).toFixed(1)} -3 ${w.toFixed(1)} 0" stroke="#2E1A10" stroke-width="${(1.5 + r() * 2).toFixed(1)}" stroke-linecap="round" fill="none"/>`;
    }
    const spiral = '<path d="M70 80 c20 -30 50 0 30 16 c-16 12 -34 -8 -18 -18 c10 -6 18 4 10 8" stroke="#3A2419" stroke-width="4" fill="none" stroke-linecap="round"/>';
    return frame('stracciatella', '#ECE6DA',
        '<path d="M0 0 L24 24 M24 0 L0 24" stroke="#DDD4C3" stroke-width=".9"/>',
        spiral + tray('stracciatella', '#FCF7EC', '#D8CBB2', '#FFFFFF',
            [[116, 120], [160, 106], [204, 96], [252, 104], [296, 126]],
            ['M96 152 Q150 128 200 142 T306 146', 'M118 128 Q170 108 220 120 T294 132'],
            flakes), 'Lody stracciatella w kuwecie');
}]);

// 7. Mango – pomarańczowy sorbet z kostkami mango i plastrem limonki
items.push(['mango', 'Sorbet mango', () => {
    const cube = (x, y, s) => `<g transform="translate(${x} ${y})"><path d="M0 0 l${s} -${s * .5} l${s} ${s * .5} l-${s} ${s * .5} z" fill="#FFC857"/><path d="M0 0 l${s} ${s * .5} v${s} l-${s} -${s * .5} z" fill="#E89B1C"/><path d="M${s} ${s * .5} l${s} -${s * .5} v${s} l-${s} ${s * .5} z" fill="#F2AE2E"/></g>`;
    const lime = `<g transform="translate(320 76)"><circle r="30" fill="#8DBA3F"/><circle r="25" fill="#D8EB9A"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M0 0 L0 -23" stroke="#8DBA3F" stroke-width="2" transform="rotate(${a})"/>`).join('')}<circle r="3" fill="#F4F8E2"/></g>`;
    const leaf = '<path d="M40 70 Q80 30 120 60 Q80 90 40 70 Z" fill="#4C7C3B"/><path d="M42 70 Q80 58 118 60" stroke="#2F5A26" stroke-width="2" fill="none"/>';
    return frame('mango', '#FCEED3',
        '<path d="M12 2 L22 12 L12 22 L2 12 Z" fill="none" stroke="#F3DCB0" stroke-width="1.2"/>',
        leaf + lime + tray('mango', '#F6B13D', '#D6841A', '#FFD98C',
            [[118, 116], [174, 98], [226, 106], [290, 118]],
            ['M96 150 Q150 124 204 138 T304 142', 'M122 124 Q176 104 226 118'],
            cube(150, 94, 12) + cube(220, 90, 14) + cube(260, 112, 10)) +
        cube(40, 228, 16) + cube(336, 222, 14), 'Sorbet mango w kuwecie');
}]);

// 8. Cytryna – jasnożółty sorbet ze skórką, plastry cytryny i gałązka
items.push(['cytryna', 'Sorbet cytrynowy', () => {
    const r = rng(88);
    let zest = '';
    for (let i = 0; i < 18; i++) {
        const x = 106 + r() * 190; const y = 104 + r() * 56;
        zest += `<path d="M${x.toFixed(1)} ${y.toFixed(1)} q4 -4 9 -1" stroke="#E9B90F" stroke-width="2.2" stroke-linecap="round" fill="none"/>`;
    }
    const slice = (x, y, rad, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><circle r="${rad}" fill="#F2D21B"/><circle r="${rad - 4}" fill="#FFF6B8"/>${[0, 60, 120, 180, 240, 300].map((d) => `<path d="M0 0 L0 -${rad - 6}" stroke="#F2D21B" stroke-width="2" transform="rotate(${d})"/>`).join('')}</g>`;
    const half = '<g transform="translate(205 92) rotate(-12)"><path d="M-22 0 A22 22 0 0 1 22 0 Z" fill="#F2D21B"/><path d="M-18 0 A18 18 0 0 1 18 0 Z" fill="#FFF6B8"/><path d="M0 0 L-12 -12 M0 0 L0 -17 M0 0 L12 -12" stroke="#F2D21B" stroke-width="2"/></g>';
    const twig = '<path d="M300 40 Q330 60 360 50" stroke="#5A6B2C" stroke-width="3" fill="none"/><path d="M318 50 Q322 30 340 28 Q336 46 318 50 Z" fill="#6C8E34"/><path d="M340 54 Q350 70 368 70 Q360 54 340 54 Z" fill="#6C8E34"/>';
    return frame('cytryna', '#F3F5E0',
        '<circle cx="12" cy="12" r="6" fill="none" stroke="#E2E6BF" stroke-width="1.2"/>',
        twig + tray('cytryna', '#F7EDA2', '#D9C75A', '#FFFBDA',
            [[124, 118], [184, 102], [244, 108], [292, 124]],
            ['M98 150 Q154 126 206 140 T304 144'],
            zest + half) + slice(56, 236, 26, 15) + slice(350, 240, 20, -10), 'Sorbet cytrynowy w kuwecie');
}]);

// ---------- Materiały i dodatki ----------

// 9. Rożki klasyczne – stos rożków z kratką
items.push(['rozki', 'Wafle rożki klasyczne', () => {
    const cone = (x, y, a, s = 1) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M-30 0 L30 0 L0 110 Z" fill="#D9A25E"/><g clip-path="url(#cc)">${[-40, -25, -10, 5, 20, 35].map((o) => `<path d="M${o} 0 L${o + 40} 110" stroke="#B57A36" stroke-width="2"/><path d="M${o + 10} 0 L${o - 30} 110" stroke="#B57A36" stroke-width="2"/>`).join('')}</g><rect x="-33" y="-8" width="66" height="12" rx="5" fill="#E8B873" stroke="#B57A36"/></g>`;
    return frame('rozki', '#F3E7D4',
        '<path d="M0 12 H24 M12 0 V24" stroke="#E7D6BB" stroke-width="1"/>',
        '<defs><clipPath id="cc"><path d="M-30 0 L30 0 L0 110 Z"/></clipPath></defs>' +
        '<ellipse cx="200" cy="262" rx="140" ry="12" fill="#3A2419" opacity=".12"/>' +
        cone(130, 120, -18) + cone(270, 120, 18) + cone(200, 92, 0, 1.12) + cone(200, 70, 0, 1.12), 'Rożki waflowe');
}]);

// 10. Rożki kakaowe XL – ciemne rożki z czekoladowym brzegiem i posypką
items.push(['rozki-kakaowe', 'Rożki kakaowe XL', () => {
    const r = rng(1010);
    let sprinkles = '';
    for (let i = 0; i < 12; i++) sprinkles += `<rect x="${(-30 + r() * 56).toFixed(1)}" y="${(-14 + r() * 10).toFixed(1)}" width="7" height="2.4" rx="1.2" fill="${['#F2D9A8', '#FFFFFF', '#B08A3E'][i % 3]}" transform="rotate(${(r() * 180).toFixed(0)})"/>`;
    const cone = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><path d="M-36 0 L36 0 L0 140 Z" fill="#6B3E26"/>${[20, 45, 70, 95].map((h) => `<path d="M${-36 + h * .26} ${h} L${36 - h * .26} ${h}" stroke="#4A2717" stroke-width="2"/>`).join('')}<path d="M-38 -2 Q-30 22 -18 8 Q-8 26 2 8 Q14 24 22 8 Q32 20 38 -2 Z" fill="#2E170C"/><rect x="-38" y="-14" width="76" height="14" rx="6" fill="#2E170C"/>${sprinkles}</g>`;
    return frame('rozki-kakaowe', '#EFE3D6',
        '<circle cx="4" cy="4" r="1.6" fill="#DFC9B2"/><circle cx="16" cy="16" r="1.6" fill="#DFC9B2"/>',
        '<ellipse cx="200" cy="266" rx="120" ry="10" fill="#3A2419" opacity=".14"/>' + cone(160, 96, -8) + cone(244, 110, 12), 'Rożki kakaowe XL');
}]);

// 11. Kubeczki – stos kremowych kubków z logo
items.push(['kubeczki', 'Kubeczki papierowe', () => {
    const cup = (x, y, h) => `<g transform="translate(${x} ${y})"><path d="M-38 0 L38 0 L28 ${h} L-28 ${h} Z" fill="#FFFCF6" stroke="#C9B894" stroke-width="2"/><path d="M-35 14 L35 14" stroke="#B08A3E" stroke-width="3"/><path d="M-31 ${h - 14} L31 ${h - 14}" stroke="#B08A3E" stroke-width="1.5"/><circle cy="${h / 2 + 4}" r="11" fill="none" stroke="#3A2419" stroke-width="1.5"/><path d="M-5 ${h / 2 + 2} L0 ${h / 2 + 12} L5 ${h / 2 + 2}" stroke="#3A2419" stroke-width="1.5" fill="none"/><ellipse rx="38" ry="6" fill="#EFE6D3" stroke="#C9B894" stroke-width="2"/></g>`;
    return frame('kubeczki', '#EAE4D8',
        '<rect x="0" y="0" width="12" height="12" fill="#E2DACB"/><rect x="12" y="12" width="12" height="12" fill="#E2DACB"/>',
        '<ellipse cx="200" cy="262" rx="140" ry="10" fill="#3A2419" opacity=".12"/>' +
        cup(130, 160, 90) + cup(270, 160, 90) + [0, 1, 2, 3].map((i) => cup(200, 70 + i * 14, 90 + (i === 3 ? 0 : 0))).join(''), 'Kubeczki papierowe');
}]);

// 12. Łyżeczki – wachlarz drewnianych łyżeczek przewiązany sznurkiem
items.push(['lyzeczki', 'Łyżeczki drewniane', () => {
    const spoon = (a, shade) => `<g transform="translate(200 230) rotate(${a})"><rect x="-5" y="-150" width="10" height="120" rx="5" fill="${shade}"/><ellipse cy="-160" rx="14" ry="20" fill="${shade}"/><ellipse cy="-162" rx="9" ry="14" fill="#000" opacity=".06"/></g>`;
    const shades = ['#E3C79A', '#D9B985', '#EBD3AA', '#D4B07A', '#E7CC9F', '#DDBD8C', '#E9D0A4'];
    return frame('lyzeczki', '#F2ECE0',
        '<path d="M0 6 H24 M0 18 H24" stroke="#E4DACA" stroke-width="1"/>',
        '<ellipse cx="200" cy="262" rx="110" ry="10" fill="#3A2419" opacity=".12"/>' +
        [-36, -24, -12, 0, 12, 24, 36].map((a, i) => spoon(a, shades[i])).join('') +
        '<path d="M172 186 Q200 176 228 186" stroke="#8A5A36" stroke-width="5" fill="none"/><path d="M200 182 q-18 20 -30 26 M200 182 q16 22 30 24" stroke="#8A5A36" stroke-width="3" fill="none"/>', 'Łyżeczki drewniane');
}]);

// 13. Posypka – szklany słoik pełen płatków czekolady
items.push(['posypka', 'Posypka czekoladowa', () => {
    const r = rng(1313);
    let flakes = '';
    for (let i = 0; i < 70; i++) {
        const x = 150 + r() * 100; const y = 120 + r() * 110;
        flakes += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(6 + r() * 8).toFixed(1)}" height="3" rx="1.5" fill="${r() > .3 ? '#3B2014' : '#5C3524'}" transform="rotate(${(r() * 180).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
    }
    let spill = '';
    for (let i = 0; i < 14; i++) spill += `<rect x="${(270 + r() * 80).toFixed(1)}" y="${(240 + r() * 18).toFixed(1)}" width="8" height="3" rx="1.5" fill="#3B2014" transform="rotate(${(r() * 180).toFixed(0)} 300 250)"/>`;
    return frame('posypka', '#EFE6DB',
        '<path d="M0 0 L12 12 L24 0" stroke="#E2D4C2" stroke-width="1" fill="none"/>',
        '<ellipse cx="200" cy="260" rx="90" ry="10" fill="#3A2419" opacity=".14"/>' +
        '<defs><clipPath id="jar"><rect x="140" y="104" width="120" height="146" rx="18"/></clipPath></defs>' +
        `<g clip-path="url(#jar)"><rect x="140" y="104" width="120" height="146" fill="#E9DFD2"/>${flakes}</g>` +
        '<rect x="140" y="104" width="120" height="146" rx="18" fill="none" stroke="#B9AE9F" stroke-width="3"/>' +
        '<rect x="150" y="110" width="12" height="120" rx="6" fill="#FFFFFF" opacity=".35"/>' +
        '<rect x="146" y="78" width="108" height="30" rx="6" fill="#B08A3E"/><rect x="146" y="88" width="108" height="4" fill="#8E6D2C"/>' +
        '<rect x="160" y="160" width="80" height="40" rx="4" fill="#FFFCF6" stroke="#B08A3E"/><text x="200" y="185" font-family="Georgia, serif" font-size="13" text-anchor="middle" fill="#3A2419">Cacao 70</text>' + spill, 'Posypka z gorzkiej czekolady');
}]);

// 14. Polewa malinowa – butelka z dziobkiem, kapiący sos i maliny
items.push(['polewa', 'Polewa malinowa', () => {
    const rasp = (x, y, s) => {
        let d = '';
        [[0, 0], [-7, 4], [7, 4], [-4, 11], [4, 11], [0, 18], [-9, 12], [9, 12]].forEach(([dx, dy]) => {
            d += `<circle cx="${dx}" cy="${dy}" r="5.5" fill="#C2254A"/><circle cx="${dx - 1.5}" cy="${dy - 1.5}" r="1.6" fill="#F58FA6"/>`;
        });
        return `<g transform="translate(${x} ${y}) scale(${s})">${d}</g>`;
    };
    return frame('polewa', '#F6E4E6',
        '<path d="M12 4 Q18 12 12 20 Q6 12 12 4 Z" fill="#EFD2D6"/>',
        '<ellipse cx="200" cy="262" rx="110" ry="10" fill="#3A2419" opacity=".12"/>' +
        '<path d="M170 110 L230 110 L238 250 Q238 258 230 258 L170 258 Q162 258 162 250 Z" fill="#A3173A"/>' +
        '<rect x="178" y="78" width="44" height="34" rx="6" fill="#FFFCF6" stroke="#C9B894" stroke-width="2"/>' +
        '<path d="M192 78 L198 40 L202 40 L208 78 Z" fill="#FFFCF6" stroke="#C9B894" stroke-width="2"/>' +
        '<rect x="172" y="160" width="56" height="58" rx="4" fill="#FFFCF6"/><text x="200" y="186" font-family="Georgia, serif" font-size="11" text-anchor="middle" fill="#A3173A">Lampone</text><text x="200" y="202" font-family="Georgia, serif" font-size="9" text-anchor="middle" fill="#3A2419">60% owoców</text>' +
        '<path d="M176 112 Q176 130 182 132 Q188 130 188 118" fill="#C2254A"/><path d="M216 112 Q218 140 222 142 Q228 140 226 116" fill="#C2254A"/>' +
        '<path d="M188 120 L186 116" stroke="#FFFFFF" stroke-opacity=".4"/><rect x="168" y="120" width="8" height="120" rx="4" fill="#FFFFFF" opacity=".2"/>' +
        rasp(100, 220, 1.3) + rasp(300, 214, 1.15) + rasp(324, 240, .9), 'Polewa malinowa');
}]);

// 15. Sos toffi – słoik z kapiącym sosem i łyżką
items.push(['toffi', 'Sos toffi', () => frame('toffi', '#F4E6D0',
    '<path d="M0 18 Q6 12 12 18 T24 18" stroke="#E7D2B2" stroke-width="1.2" fill="none"/><circle cx="12" cy="6" r="1.4" fill="#E7D2B2"/>',
    '<ellipse cx="200" cy="262" rx="120" ry="10" fill="#3A2419" opacity=".12"/>' +
    '<path d="M136 120 L264 120 L258 248 Q256 258 246 258 L154 258 Q144 258 142 248 Z" fill="#B86E22"/>' +
    '<path d="M136 120 L264 120 L262 140 Q240 156 220 140 Q200 170 184 144 Q160 160 138 140 Z" fill="#8C4C10"/>' +
    '<rect x="128" y="104" width="144" height="20" rx="6" fill="#EEDCBF" stroke="#C9A877" stroke-width="2"/>' +
    '<path d="M246 104 L246 70 Q246 60 256 58 L330 40" stroke="#C7C1B8" stroke-width="10" stroke-linecap="round" fill="none"/>' +
    '<path d="M240 104 Q244 90 252 92 Q258 98 252 112" fill="#8C4C10"/>' +
    '<rect x="160" y="174" width="80" height="44" rx="4" fill="#FFFCF6"/><text x="200" y="196" font-family="Georgia, serif" font-size="14" font-style="italic" text-anchor="middle" fill="#8C4C10">Toffi</text><text x="200" y="210" font-family="Georgia, serif" font-size="8" text-anchor="middle" fill="#3A2419">karmel &amp; śmietanka</text>' +
    '<path d="M60 230 Q80 210 100 230 Q80 250 60 230 Z" fill="#D59A4E"/><path d="M300 236 Q322 218 344 236 Q322 254 300 236 Z" fill="#E2B06A"/>', 'Sos toffi')]);

// 16. Orzechy laskowe – lniany worek z prażonymi orzechami
items.push(['orzechy', 'Orzechy laskowe prażone', () => {
    const r = rng(1616);
    const nut = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 -14 C12 -14 14 4 0 12 C-14 4 -12 -14 0 -14 Z" fill="#A0622D"/><path d="M-8 -11 C-4 -16 4 -16 8 -11 L6 -8 L-6 -8 Z" fill="#D8B98C"/><path d="M-4 -2 Q0 4 4 -2" stroke="#7A461C" stroke-width="1.2" fill="none"/></g>`;
    let pile = '';
    for (let i = 0; i < 18; i++) pile += nut((150 + r() * 100).toFixed(1), (112 + r() * 26).toFixed(1), (0.9 + r() * .4).toFixed(2));
    let chopped = '';
    for (let i = 0; i < 16; i++) chopped += `<path d="M${(60 + r() * 290).toFixed(1)} ${(240 + r() * 20).toFixed(1)} l5 -3 l3 5 z" fill="#C89A63"/>`;
    return frame('orzechy', '#EFE8DA',
        '<path d="M0 0 H24 V24" stroke="#E0D5C1" stroke-width="1" fill="none"/>',
        '<ellipse cx="200" cy="262" rx="130" ry="10" fill="#3A2419" opacity=".12"/>' +
        '<path d="M130 130 Q120 200 136 252 Q200 266 264 252 Q280 200 270 130 Z" fill="#D9C7A4"/>' +
        '<path d="M140 140 Q132 200 144 246 M200 140 V256 M260 140 Q268 200 256 246" stroke="#C4AF88" stroke-width="2" fill="none"/>' +
        pile + '<path d="M126 132 Q200 112 274 132 Q200 150 126 132 Z" fill="#CBB792"/>' +
        '<rect x="168" y="186" width="64" height="34" rx="3" fill="#FFFCF6" stroke="#8A5A36"/><text x="200" y="207" font-family="Georgia, serif" font-size="11" text-anchor="middle" fill="#3A2419">Nocciola</text>' +
        nut(80, 226, 1.4) + nut(324, 222, 1.2) + chopped, 'Orzechy laskowe prażone');
}]);

// 17. Pojemnik termo – izolowane pudełko z płatkiem śniegu
items.push(['termo', 'Pojemnik termoizolacyjny', () => frame('termo', '#E5ECEA',
    '<path d="M12 4 V20 M4 12 H20 M6 6 L18 18 M18 6 L6 18" stroke="#D3DDDA" stroke-width="1"/>',
    '<ellipse cx="200" cy="262" rx="130" ry="10" fill="#3A2419" opacity=".14"/>' +
    '<path d="M110 120 L290 120 L278 254 L122 254 Z" fill="#FFFCF6" stroke="#B9AE9F" stroke-width="2"/>' +
    '<path d="M112 140 L288 140" stroke="#B08A3E" stroke-width="4"/>' +
    '<path d="M100 96 L300 96 L296 122 L104 122 Z" fill="#EFE6D3" stroke="#B9AE9F" stroke-width="2"/>' +
    '<path d="M170 96 Q200 60 230 96" stroke="#3A2419" stroke-width="6" fill="none" stroke-linecap="round"/>' +
    '<g transform="translate(200 196)" stroke="#6E9FA6" stroke-width="4" stroke-linecap="round">' +
    [0, 60, 120].map((a) => `<g transform="rotate(${a})"><path d="M0 -36 V36"/><path d="M-8 -28 L0 -20 L8 -28"/><path d="M-8 28 L0 20 L8 28"/></g>`).join('') +
    '</g><text x="200" y="246" font-family="Georgia, serif" font-size="10" text-anchor="middle" fill="#3A2419">do 2 h w chłodzie</text>' +
    '<circle cx="66" cy="78" r="5" fill="#BFD5D8"/><circle cx="340" cy="64" r="7" fill="#BFD5D8"/><circle cx="352" cy="96" r="3.5" fill="#BFD5D8"/>', 'Pojemnik termoizolacyjny')]);

// Zastępczy obrazek dla nowych produktów
items.push(['placeholder', 'Produkt', () => frame('placeholder', '#F2EBDF',
    '<circle cx="12" cy="12" r="1.6" fill="#E2D6C3"/>',
    '<g transform="translate(200 150)" fill="none" stroke="#B08A3E" stroke-width="4" stroke-linecap="round"><circle cy="-36" r="34"/><path d="M-34 -30 L0 70 L34 -30"/><path d="M-20 0 L14 -24 M-12 24 L22 0"/></g>', 'Produkt')]);

items.forEach(([name, , build]) => {
    fs.writeFileSync(path.join(OUT, `${name}.svg`), build());
});
console.log(`Wygenerowano ${items.length} ilustracji w ${OUT}`);

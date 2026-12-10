/* global Calc */
(() => {
    'use strict';

    // ================= Narzędzia =================
    const $ = (sel, el = document) => el.querySelector(sel);
    const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
    const esc = (v) => String(v == null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const pln = Calc.formatPLN;
    const fmt = (n, d = 2) => (Number(n) || 0).toLocaleString('pl-PL', { maximumFractionDigits: d });
    const allergenLabel = (id) => (Calc.ALLERGENS.find((a) => a.id === id) || { label: id }).label;
    const statusLabel = (id) => (Calc.STATUSES.find((s) => s.id === id) || { label: id }).label;
    const dateFmt = (iso) => new Date(iso).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const dateTimeFmt = (iso) => new Date(iso).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const localDate = (offset = 0) => {
        const d = new Date();
        d.setDate(d.getDate() + offset);
        const p = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    };
    const IMAGES = ['pistacja', 'czekolada', 'wanilia', 'truskawka', 'karmel', 'stracciatella', 'mango', 'cytryna',
        'rozki', 'rozki-kakaowe', 'kubeczki', 'lyzeczki', 'posypka', 'polewa', 'toffi', 'orzechy', 'termo', 'placeholder'];

    const state = {
        settings: {},
        catalog: [],
        cart: JSON.parse(localStorage.getItem('cart') || '[]'),
        filters: { cat: 'all', q: '', exclude: [] },
        pin: sessionStorage.getItem('adminPin') || '',
        orderFilter: 'aktywne',
        orderSearch: '',
        prodStatuses: ['nowe', 'w_realizacji'],
        recipeId: null,
        promo: null,
    };

    async function api(path, { method = 'GET', body, admin = false } = {}) {
        const headers = {};
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        if (admin) headers['x-admin-pin'] = state.pin;
        const res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
        if (res.status === 204) return null;
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 && admin) {
            state.pin = '';
            sessionStorage.removeItem('adminPin');
            route();
        }
        if (!res.ok) throw new Error(data.error || 'Wystąpił błąd.');
        return data;
    }

    let toastTimer;
    function toast(msg, isError = false) {
        const t = $('#toast');
        t.textContent = msg;
        t.classList.toggle('is-error', isError);
        t.classList.add('is-on');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => t.classList.remove('is-on'), 3200);
    }

    function openModal(html) {
        $('#modalBody').innerHTML = html;
        $('#modal').classList.add('is-open');
        $('#modal').setAttribute('aria-hidden', 'false');
        document.body.classList.add('modal-open');
        document.body.style.overflow = 'hidden';
    }
    function closeModal() {
        $('#modal').classList.remove('is-open');
        $('#modal').setAttribute('aria-hidden', 'true');
        document.body.classList.remove('modal-open');
        if (!$('#drawer').classList.contains('is-open')) document.body.style.overflow = '';
    }
    function openDrawer() {
        renderCart();
        $('#drawer').classList.add('is-open');
        $('#drawer').setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
    }
    function closeDrawer() {
        $('#drawer').classList.remove('is-open');
        $('#drawer').setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }

    document.addEventListener('click', (e) => {
        if (e.target.closest('[data-close-modal]')) closeModal();
        if (e.target.closest('[data-close-drawer]')) closeDrawer();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { closeModal(); closeDrawer(); }
    });
    $('#cartBtn').addEventListener('click', openDrawer);

    const allergenTags = (list, emptyText = 'Bez alergenów') => (list && list.length
        ? `<div class="tags">${list.map((a) => `<span class="tag">${esc(allergenLabel(a))}</span>`).join('')}</div>`
        : `<div class="tags"><span class="tag tag--ok">${esc(emptyText)}</span></div>`);

    // ================= Rabaty i pogoda =================
    const isBadDate = (date) => {
        const d = state.promo && state.promo.days.find((x) => x.date === date);
        return !!(d && d.bad);
    };
    function priceCart(badWeather) {
        const lines = cartLines();
        const priced = Calc.applyDiscounts(lines.map((l) => ({
            productId: l.p.id, kg: l.v.kg || 0, qty: l.item.qty, unitPrice: l.v.price,
        })), { promo: state.promo, badWeather });
        return { lines, priced };
    }
    const weatherIcon = (d) => (d.bad ? '☔' : '☀');
    function promoBanner() {
        const p = state.promo;
        if (!p) return '';
        const bad = p.days.filter((d) => d.bad && d.date >= localDate(Number(state.settings.minLeadDays) || 1)).slice(0, 5);
        const parts = [];
        if (p.weatherDiscountPct > 0) {
            parts.push(`<div class="promo__item"><span class="promo__icon">☔</span><div><strong>−${fmt(p.weatherDiscountPct)}% na lody w dni bez pogody</strong><br>
                <span class="muted small">${bad.length ? `Najbliższe: ${bad.map((d) => esc(dateFmt(d.date).slice(0, 5))).join(', ')} (${esc(p.city)})` : 'Gdy w dniu odbioru pada lub jest chłodno, rabat naliczy się sam.'}</span></div></div>`);
        }
        if (p.volumeDiscountPct > 0 && p.volumeThresholdKg > 0) {
            parts.push(`<div class="promo__item"><span class="promo__icon">⚖</span><div><strong>−${fmt(p.volumeDiscountPct)}% od ${fmt(p.volumeThresholdKg)} kg jednego smaku</strong><br>
                <span class="muted small">Liczymy łącznie wszystkie opakowania danego smaku w zamówieniu.</span></div></div>`);
        }
        return parts.length ? `<div class="promo">${parts.join('')}</div>` : '';
    }

    // ================= Router =================
    function setNav(key) {
        $$('[data-nav]').forEach((a) => a.classList.toggle('is-active', a.dataset.nav === key));
    }

    function route() {
        const hash = location.hash.replace(/^#\/?/, '') || 'sklep';
        const [section, tab] = hash.split('/');
        closeModal();
        closeDrawer();
        window.scrollTo(0, 0);
        if (section === 'panel') {
            setNav('panel');
            renderPanel(tab || 'zamowienia');
        } else {
            setNav('sklep');
            renderShop();
        }
    }
    window.addEventListener('hashchange', route);

    // ================= Sklep =================
    function renderShop() {
        const s = state.settings;
        $('#view').innerHTML = `
            <section class="hero">
                <div>
                    <div class="hero__eyebrow">Zamówienia indywidualne</div>
                    <h1>Lody rzemieślnicze i&nbsp;dodatki skrojone pod Ciebie</h1>
                    <p>Wybierz smaki, dopasuj opakowania i dodaj swoje życzenia – mniej słodkie, bez dodatku, na konkretną godzinę. Przygotujemy je specjalnie dla Ciebie w naszej pracowni.</p>
                    <button type="button" class="btn btn--gold" id="toCatalog">Przeglądaj ofertę</button>
                </div>
                <div class="steps">
                    <div class="step"><div class="step__num">1</div><div><strong>Wybierz</strong><span class="muted">smaki lodów i materiały: wafle, kubki, polewy.</span></div></div>
                    <div class="step"><div class="step__num">2</div><div><strong>Dopasuj</strong><span class="muted">opakowanie, ilość i indywidualne życzenia do każdej pozycji.</span></div></div>
                    <div class="step"><div class="step__num">3</div><div><strong>Odbierz</strong><span class="muted">w pracowni lub z dostawą – w wybranym terminie (min. ${esc(s.minLeadDays || 1)} dzień wcześniej).</span></div></div>
                </div>
            </section>
            ${promoBanner()}
            <div class="ornament" id="katalog">✦</div>
            <div class="filters">
                <div class="chips" id="catChips">
                    ${[['all', 'Wszystko'], ['lody', 'Lody'], ['materialy', 'Materiały i dodatki']]
        .map(([id, l]) => `<button class="chip ${state.filters.cat === id ? 'is-on' : ''}" data-cat="${id}">${l}</button>`).join('')}
                </div>
                <div class="chips" id="exChips">
                    <span class="filters__label">Bez:</span>
                    ${['mleko', 'gluten', 'orzechy', 'jaja', 'soja']
        .map((id) => `<button class="chip chip--x ${state.filters.exclude.includes(id) ? 'is-on' : ''}" data-ex="${id}" aria-pressed="${state.filters.exclude.includes(id)}">${esc(allergenLabel(id))}</button>`).join('')}
                </div>
                <div class="filters__search"><input id="search" type="search" placeholder="Szukaj smaku lub produktu…" value="${esc(state.filters.q)}" aria-label="Szukaj"></div>
            </div>
            <div id="catalog"></div>`;

        $('#toCatalog').addEventListener('click', () => $('#katalog').scrollIntoView({ behavior: 'smooth' }));
        $('#catChips').addEventListener('click', (e) => {
            const b = e.target.closest('[data-cat]');
            if (!b) return;
            state.filters.cat = b.dataset.cat;
            $$('#catChips .chip').forEach((c) => c.classList.toggle('is-on', c === b));
            renderCatalog();
        });
        $('#exChips').addEventListener('click', (e) => {
            const b = e.target.closest('[data-ex]');
            if (!b) return;
            const ex = state.filters.exclude;
            const i = ex.indexOf(b.dataset.ex);
            if (i >= 0) ex.splice(i, 1); else ex.push(b.dataset.ex);
            b.classList.toggle('is-on', i < 0);
            b.setAttribute('aria-pressed', String(i < 0));
            renderCatalog();
        });
        $('#search').addEventListener('input', (e) => { state.filters.q = e.target.value; renderCatalog(); });
        renderCatalog();
    }

    function renderCatalog() {
        const { cat, q, exclude } = state.filters;
        const query = q.trim().toLowerCase();
        const list = state.catalog.filter((p) => (cat === 'all' || p.category === cat)
            && (!query || (p.name + ' ' + p.description).toLowerCase().includes(query))
            && !exclude.some((a) => p.allergens.includes(a)));

        const section = (title, items) => (items.length ? `
            <div class="section-title"><h2>${title}</h2><span class="muted small">${items.length} poz.</span></div>
            <div class="grid">${items.map(cardHtml).join('')}</div>` : '');

        const html = section('Lody na zamówienie', list.filter((p) => p.category === 'lody'))
            + section('Materiały i dodatki', list.filter((p) => p.category === 'materialy'));
        $('#catalog').innerHTML = html || '<div class="empty">Brak produktów spełniających kryteria. Zmień filtry.</div>';
        $$('#catalog [data-open]').forEach((b) => b.addEventListener('click', () => showProduct(b.dataset.open)));
    }

    function cardHtml(p) {
        const min = Math.min(...p.variants.map((v) => v.price));
        const price = p.category === 'lody'
            ? `${pln(p.pricePerKg)} <small>/ kg</small>`
            : `<small>od</small> ${pln(min)}`;
        return `
            <article class="card">
                <button class="card__img" data-open="${esc(p.id)}" aria-label="Szczegóły: ${esc(p.name)}"><img src="${esc(p.image)}" alt="" loading="lazy"></button>
                <div class="card__body">
                    <div class="card__cat">${p.category === 'lody' ? 'Lody' : 'Materiały'}</div>
                    <h3 class="card__title">${esc(p.name)}</h3>
                    <p class="card__desc">${esc(p.description)}</p>
                    ${allergenTags(p.allergens)}
                    <div class="card__foot">
                        <div class="price">${price}</div>
                        <button class="btn btn--sm" data-open="${esc(p.id)}">Wybierz</button>
                    </div>
                </div>
            </article>`;
    }

    function showProduct(id) {
        const p = state.catalog.find((x) => x.id === id);
        if (!p) return;
        const nutrition = p.nutrition ? `
            <div>
                <h4 class="h4">Wartości odżywcze w 100 g</h4>
                <table class="table table--compact"><tbody>
                    ${Calc.NUTRIENTS.map((n) => `<tr><td>${n.label}</td><td class="num">${fmt(p.nutrition[n.id], 1)} ${n.unit}</td></tr>`).join('')}
                </tbody></table>
            </div>` : '';
        const composition = p.composition ? `
            <div>
                <h4 class="h4">Skład</h4>
                <p class="composition">${p.composition.map((c) => `${esc(c.name)} (${fmt(c.share, 1)}%)`).join(', ')}.</p>
                <p class="small muted">Alergeny wyliczone z receptury. Produkt wytwarzany w zakładzie, który przetwarza również: mleko, orzechy, soję, gluten.</p>
            </div>` : '';

        openModal(`
            <div class="pd">
                <div class="pd__img"><img src="${esc(p.image)}" alt="${esc(p.name)}"></div>
                <div class="pd__info">
                    <div class="card__cat">${p.category === 'lody' ? 'Lody rzemieślnicze' : 'Materiały i dodatki'}</div>
                    <h2>${esc(p.name)}</h2>
                    <p class="muted">${esc(p.description)}</p>
                    ${allergenTags(p.allergens)}
                    <form id="addForm">
                        <div class="pd__section">
                            <h4>Opakowanie</h4>
                            <div class="radio-row">
                                ${p.variants.map((v, i) => `
                                    <label class="radio-pill"><input type="radio" name="variant" value="${esc(v.id)}" ${i === 0 ? 'checked' : ''}><span>${esc(v.label)} · ${pln(v.price)}</span></label>`).join('')}
                            </div>
                        </div>
                        <div class="pd__section">
                            <h4>Ilość</h4>
                            <div class="qty"><button type="button" data-step="-1" aria-label="Mniej">−</button><input name="qty" type="number" min="1" max="100" value="1" aria-label="Ilość"><button type="button" data-step="1" aria-label="Więcej">+</button></div>
                        </div>
                        <div class="pd__section">
                            <label for="note">Indywidualne życzenia do tej pozycji (opcjonalnie)</label>
                            <textarea id="note" name="note" maxlength="200" placeholder="${p.category === 'lody' ? 'np. mniej słodkie, bez kawałków, opisać etykietą „urodziny Zosi”' : 'np. dostarczyć razem z lodami'}"></textarea>
                        </div>
                        ${p.category === 'lody' && state.promo && state.promo.volumeDiscountPct > 0 && state.promo.volumeThresholdKg > 0
        ? `<p class="small" style="margin:14px 0 0;color:var(--pistachio)">⚖ Od ${fmt(state.promo.volumeThresholdKg)} kg tego smaku w zamówieniu: −${fmt(state.promo.volumeDiscountPct)}%</p>` : ''}
                        <div class="card__foot" style="margin-top:18px">
                            <div class="price" id="pdTotal"></div>
                            <button class="btn btn--gold" type="submit">Dodaj do zamówienia</button>
                        </div>
                    </form>
                </div>
            </div>
            ${(nutrition || composition) ? `<div class="pd__extra">${composition}${nutrition}</div>` : ''}`);

        const form = $('#addForm');
        const qtyInput = form.qty;
        const update = () => {
            const v = p.variants.find((x) => x.id === form.variant.value);
            const q = Math.max(1, Math.min(100, parseInt(qtyInput.value, 10) || 1));
            $('#pdTotal').textContent = pln(v.price * q);
        };
        form.addEventListener('change', update);
        form.addEventListener('input', update);
        $$('[data-step]', form).forEach((b) => b.addEventListener('click', () => {
            qtyInput.value = Math.max(1, Math.min(100, (parseInt(qtyInput.value, 10) || 1) + Number(b.dataset.step)));
            update();
        }));
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            addToCart(p.id, form.variant.value, Math.max(1, Math.min(100, parseInt(qtyInput.value, 10) || 1)), form.note.value.trim());
            closeModal();
            toast(`Dodano: ${p.name}`);
        });
        update();
    }

    // ================= Koszyk =================
    function saveCart() {
        localStorage.setItem('cart', JSON.stringify(state.cart));
        const count = state.cart.reduce((s, i) => s + i.qty, 0);
        $('#cartCount').textContent = count;
        const btn = $('#cartBtn');
        btn.classList.remove('bump');
        void btn.offsetWidth;
        btn.classList.add('bump');
    }

    function addToCart(productId, variantId, qty, note) {
        const existing = state.cart.find((i) => i.productId === productId && i.variantId === variantId && i.note === note);
        if (existing) existing.qty = Math.min(100, existing.qty + qty);
        else state.cart.push({ productId, variantId, qty, note });
        saveCart();
    }

    function cartLines() {
        return state.cart.map((item, idx) => {
            const p = state.catalog.find((x) => x.id === item.productId);
            const v = p && p.variants.find((x) => x.id === item.variantId);
            return p && v ? { idx, item, p, v, total: v.price * item.qty } : null;
        }).filter(Boolean);
    }

    function renderCart() {
        // Usuń z koszyka produkty, które zniknęły z oferty
        const lines = cartLines();
        if (lines.length !== state.cart.length) {
            state.cart = lines.map((l) => l.item);
            saveCart();
            return renderCart();
        }
        const body = $('#drawerBody');
        if (!lines.length) {
            body.innerHTML = '<div class="empty">Koszyk jest pusty.<br><br><button class="btn btn--ghost" data-close-drawer>Wróć do oferty</button></div>';
            return;
        }
        const { priced } = priceCart(false);
        const kg = lines.reduce((s, l) => s + (l.v.kg || 0) * l.item.qty, 0);
        const p = state.promo;
        const hints = p && p.volumeDiscountPct > 0 && p.volumeThresholdKg > 0
            ? Object.entries(priced.kgByFlavor).filter(([, k]) => k < p.volumeThresholdKg).map(([id, k]) => {
                const prod = state.catalog.find((x) => x.id === id);
                return `<p class="small" style="margin:4px 0;color:var(--pistachio)">Dodaj ${fmt(p.volumeThresholdKg - k)} kg smaku „${esc(prod ? prod.name : id)}”, aby dostać −${fmt(p.volumeDiscountPct)}%.</p>`;
            }).join('') : '';
        body.innerHTML = `
            ${lines.map((l) => `
                <div class="cartitem">
                    <img src="${esc(l.p.image)}" alt="">
                    <div>
                        <div class="cartitem__name">${esc(l.p.name)}</div>
                        <div class="cartitem__meta">${esc(l.v.label)} · ${pln(l.v.price)}</div>
                        ${l.item.note ? `<div class="cartitem__note">„${esc(l.item.note)}”</div>` : ''}
                        <div style="margin-top:6px" class="qty"><button type="button" data-cq="${l.idx}" data-d="-1" aria-label="Mniej">−</button><input value="${l.item.qty}" readonly aria-label="Ilość"><button type="button" data-cq="${l.idx}" data-d="1" aria-label="Więcej">+</button></div>
                    </div>
                    <div class="right">
                        ${priced.lines[l.idx].discount ? `<div class="small muted" style="text-decoration:line-through">${pln(l.total)}</div><div class="price" style="font-size:18px">${pln(priced.lines[l.idx].finalTotal)}</div><span class="tag tag--ok">−${fmt(priced.lines[l.idx].discountPct)}%</span>` : `<div class="price" style="font-size:18px">${pln(l.total)}</div>`}
                        <button class="linkbtn" data-remove="${l.idx}">usuń</button>
                    </div>
                </div>`).join('')}
            ${kg ? `<p class="small muted" style="margin-top:10px">Łącznie lodów: <strong>${fmt(kg)} kg</strong></p>` : ''}
            ${hints}
            ${priced.discount ? `<div class="sumrow"><span>Wartość</span><span>${pln(priced.subtotal)}</span></div><div class="sumrow sumrow--disc"><span>Rabat</span><span>−${pln(priced.discount)}</span></div>` : ''}
            <div class="summary"><span>Razem</span><span>${pln(priced.total)}</span></div>
            ${p && p.weatherDiscountPct > 0 ? `<p class="small muted">☔ Jeśli w dniu odbioru nie będzie pogody, naliczymy −${fmt(p.weatherDiscountPct)}% na lody (wybierzesz termin w następnym kroku).</p>` : ''}
            <button class="btn btn--gold btn--block" id="goCheckout">Przejdź do danych zamówienia</button>`;

        $$('[data-cq]', body).forEach((b) => b.addEventListener('click', () => {
            const it = state.cart[Number(b.dataset.cq)];
            it.qty = Math.max(1, Math.min(100, it.qty + Number(b.dataset.d)));
            saveCart();
            renderCart();
        }));
        $$('[data-remove]', body).forEach((b) => b.addEventListener('click', () => {
            state.cart.splice(Number(b.dataset.remove), 1);
            saveCart();
            renderCart();
        }));
        $('#goCheckout').addEventListener('click', renderCheckout);
    }

    function renderCheckout() {
        const saved = JSON.parse(localStorage.getItem('customer') || '{}');
        const minDate = localDate(Number(state.settings.minLeadDays) || 1);
        $('#drawerBody').innerHTML = `
            <button class="linkbtn" id="backToCart" style="color:var(--choco)">← wróć do koszyka</button>
            <form id="checkout" style="margin-top:14px" novalidate>
                <div class="field"><label for="c-name">Imię i nazwisko / nazwa *</label><input id="c-name" name="name" required minlength="2" maxlength="120" autocomplete="name" value="${esc(saved.name)}"></div>
                <div class="grid2">
                    <div class="field"><label for="c-phone">Telefon *</label><input id="c-phone" name="phone" type="tel" required maxlength="30" autocomplete="tel" value="${esc(saved.phone)}"></div>
                    <div class="field"><label for="c-email">E-mail</label><input id="c-email" name="email" type="email" maxlength="120" autocomplete="email" value="${esc(saved.email)}"></div>
                </div>
                <div class="grid2">
                    <div class="field"><label for="c-company">Firma (opcjonalnie)</label><input id="c-company" name="company" maxlength="120" value="${esc(saved.company)}"></div>
                    <div class="field"><label for="c-nip">NIP (do faktury)</label><input id="c-nip" name="nip" maxlength="20" value="${esc(saved.nip)}"></div>
                </div>
                <div class="field">
                    <label>Sposób odbioru</label>
                    <div class="radio-row">
                        <label class="radio-pill"><input type="radio" name="method" value="odbior" checked><span>Odbiór w pracowni</span></label>
                        <label class="radio-pill"><input type="radio" name="method" value="dostawa"><span>Dostawa</span></label>
                    </div>
                </div>
                <div class="field" id="addrField" hidden><label for="c-addr">Adres dostawy *</label><input id="c-addr" name="address" maxlength="200" autocomplete="street-address" value="${esc(saved.address)}"></div>
                <div class="field"><label for="c-date">Termin odbioru / dostawy *</label><input id="c-date" name="pickupDate" type="date" required min="${minDate}" value="${minDate}"><div id="dateInfo" class="small" style="margin-top:6px"></div></div>
                <div class="field"><label for="c-notes">Indywidualne życzenia do zamówienia</label><textarea id="c-notes" name="notes" maxlength="1000" placeholder="np. smak na zamówienie (lawenda z miodem), godzina odbioru, etykiety z nazwą firmy, faktura…"></textarea></div>
                <div id="coTotals"></div>
                <button class="btn btn--gold btn--block" type="submit">Złóż zamówienie</button>
                <p class="small muted" style="margin-top:10px">Płatność przy odbiorze lub przelewem po potwierdzeniu. Skontaktujemy się, aby potwierdzić szczegóły.</p>
            </form>`;
        $('#backToCart').addEventListener('click', renderCart);
        const form = $('#checkout');
        const toggleAddr = () => { $('#addrField').hidden = form.method.value !== 'dostawa'; };
        const updateTotals = () => {
            const date = form.pickupDate.value;
            const bad = isBadDate(date);
            const { priced } = priceCart(bad);
            const pr = state.promo;
            const day = pr && pr.days.find((d) => d.date === date);
            $('#dateInfo').innerHTML = bad && pr.weatherDiscountPct > 0
                ? `<span style="color:var(--pistachio)">☔ W tym dniu nie ma pogody na lody – rabat −${fmt(pr.weatherDiscountPct)}% na lody.</span>`
                : (day && day.tmax != null ? `<span class="muted">Prognoza: ${fmt(day.tmax, 0)}°C, opady ${fmt(day.precip, 1)} mm</span>` : '');
            $('#coTotals').innerHTML = `
                ${priced.discount ? `<div class="sumrow"><span>Wartość</span><span>${pln(priced.subtotal)}</span></div><div class="sumrow sumrow--disc"><span>Rabat${bad ? ' (pogoda / ilość)' : ' (ilość)'}</span><span>−${pln(priced.discount)}</span></div>` : ''}
                <div class="summary"><span>Do zapłaty</span><span>${pln(priced.total)}</span></div>`;
        };
        form.addEventListener('change', () => { toggleAddr(); updateTotals(); });
        updateTotals();
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const f = form;
            const customer = {
                name: f.name.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim(),
                company: f.company.value.trim(), nip: f.nip.value.trim(),
            };
            if (customer.name.length < 2) return toast('Podaj imię i nazwisko lub nazwę.', true);
            if (!/^[+0-9 ()-]{9,20}$/.test(customer.phone)) return toast('Podaj poprawny numer telefonu.', true);
            if (f.method.value === 'dostawa' && f.address.value.trim().length < 5) return toast('Podaj adres dostawy.', true);
            if (!f.pickupDate.value || f.pickupDate.value < minDate) return toast(`Najwcześniejszy termin to ${minDate}.`, true);
            const btn = f.querySelector('[type=submit]');
            btn.disabled = true;
            try {
                const res = await api('/api/orders', {
                    method: 'POST',
                    body: {
                        customer,
                        delivery: { method: f.method.value, address: f.address.value.trim() },
                        pickupDate: f.pickupDate.value,
                        notes: f.notes.value.trim(),
                        items: state.cart,
                    },
                });
                localStorage.setItem('customer', JSON.stringify(Object.assign({}, customer, { address: f.address.value.trim() })));
                state.cart = [];
                saveCart();
                closeDrawer();
                openModal(`
                    <div class="ok-box">
                        <div class="seal">✓</div>
                        <h2>Dziękujemy za zamówienie!</h2>
                        <p>Numer zamówienia: <strong>${esc(res.number)}</strong></p>
                        ${res.discount ? `<p>Naliczony rabat: <strong>−${pln(res.discount)}</strong>${res.badWeather ? ' ☔' : ''}</p>` : ''}
                        <p class="muted">Do zapłaty: ${pln(res.total)} · termin: ${esc(dateFmt(res.pickupDate))}<br>Skontaktujemy się telefonicznie, aby potwierdzić szczegóły.</p>
                        <button class="btn" data-close-modal>Wróć do oferty</button>
                    </div>`);
            } catch (err) {
                toast(err.message, true);
            } finally {
                btn.disabled = false;
            }
        });
    }

    // ================= Panel lodziarni =================
    const TABS = [
        ['zamowienia', 'Zamówienia'],
        ['produkcja', 'Plan produkcji'],
        ['oferta', 'Oferta i marże'],
        ['receptury', 'Receptury'],
        ['surowce', 'Surowce'],
        ['pogoda', 'Pogoda i rabaty'],
    ];

    function renderPanel(tab) {
        if (!state.pin) return renderPin(tab);
        if (!TABS.some(([id]) => id === tab)) tab = 'zamowienia';
        $('#view').innerHTML = `
            <div class="panel-head">
                <div><div class="hero__eyebrow">Panel lodziarni</div><h1 style="font-size:40px;margin:0">${esc(TABS.find(([id]) => id === tab)[1])}</h1></div>
                <button class="btn btn--ghost btn--sm no-print" id="logout">Wyloguj</button>
            </div>
            <nav class="subnav">${TABS.map(([id, l]) => `<a href="#/panel/${id}" class="${id === tab ? 'is-active' : ''}">${l}</a>`).join('')}</nav>
            <div id="panelBody"><p class="muted">Ładowanie…</p></div>`;
        $('#logout').addEventListener('click', () => {
            state.pin = '';
            sessionStorage.removeItem('adminPin');
            location.hash = '#/sklep';
        });
        const renderers = { zamowienia: panelOrders, produkcja: panelProduction, oferta: panelProducts, receptury: panelRecipes, surowce: panelIngredients, pogoda: panelWeather };
        renderers[tab]().catch((err) => {
            if (state.pin) $('#panelBody').innerHTML = `<div class="empty">${esc(err.message)}</div>`;
        });
    }

    function renderPin(tab) {
        $('#view').innerHTML = `
            <div class="box pinbox">
                <h2>Panel lodziarni</h2>
                <p class="muted">Podaj PIN, aby zarządzać zamówieniami, recepturami i ofertą.</p>
                <form id="pinForm">
                    <div class="field"><input name="pin" type="password" inputmode="numeric" placeholder="PIN" aria-label="PIN" autofocus required></div>
                    <button class="btn btn--block">Wejdź</button>
                </form>
                <p class="small muted" style="margin-top:12px">Domyślny PIN: 1234 (zmień zmienną ADMIN_PIN na serwerze).</p>
            </div>`;
        $('#pinForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
                await api('/api/admin/login', { method: 'POST', body: { pin: e.target.pin.value } });
                state.pin = e.target.pin.value;
                sessionStorage.setItem('adminPin', state.pin);
                renderPanel(tab);
            } catch (err) {
                toast(err.message, true);
            }
        });
    }

    // ----- Zamówienia -----
    async function panelOrders() {
        const orders = await api('/api/admin/orders', { admin: true });
        const today = localDate(0);
        const tomorrow = localDate(1);
        const active = orders.filter((o) => ['nowe', 'w_realizacji', 'gotowe'].includes(o.status));
        const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
        const revenue30 = orders.filter((o) => o.status !== 'anulowane' && o.createdAt >= monthAgo).reduce((s, o) => s + o.total, 0);

        const body = $('#panelBody');
        body.innerHTML = `
            <div class="stats">
                <div class="stat"><div class="stat__label">Nowe</div><div class="stat__value">${orders.filter((o) => o.status === 'nowe').length}</div><div class="stat__hint">czekają na potwierdzenie</div></div>
                <div class="stat"><div class="stat__label">W realizacji</div><div class="stat__value">${orders.filter((o) => o.status === 'w_realizacji').length}</div><div class="stat__hint">w produkcji</div></div>
                <div class="stat"><div class="stat__label">Odbiór dziś / jutro</div><div class="stat__value">${active.filter((o) => o.pickupDate === today).length} / ${active.filter((o) => o.pickupDate === tomorrow).length}</div><div class="stat__hint">aktywne zamówienia</div></div>
                <div class="stat"><div class="stat__label">Sprzedaż 30 dni</div><div class="stat__value">${pln(revenue30)}</div><div class="stat__hint">bez anulowanych</div></div>
            </div>
            <div class="box">
                <div class="toolbar">
                    <div class="chips" id="ordChips">
                        ${[['aktywne', 'Aktywne'], ['wszystkie', 'Wszystkie']].concat(Calc.STATUSES.map((s) => [s.id, s.label]))
        .map(([id, l]) => `<button class="chip ${state.orderFilter === id ? 'is-on' : ''}" data-f="${id}">${l}</button>`).join('')}
                    </div>
                    <input id="ordSearch" type="search" placeholder="Szukaj: klient, numer, telefon…" style="max-width:280px" value="${esc(state.orderSearch)}">
                </div>
                <div class="table-scroll"><table class="table table--cards">
                    <thead><tr><th>Numer</th><th>Złożone</th><th>Klient</th><th>Termin</th><th>Pozycje</th><th class="num">Wartość</th><th>Status</th><th></th></tr></thead>
                    <tbody id="ordRows"></tbody>
                </table></div>
            </div>`;

        const draw = () => {
            const q = state.orderSearch.trim().toLowerCase();
            const list = orders.filter((o) => {
                const f = state.orderFilter;
                const okStatus = f === 'wszystkie' || (f === 'aktywne' ? ['nowe', 'w_realizacji', 'gotowe'].includes(o.status) : o.status === f);
                const hay = [o.number, o.customer.name, o.customer.phone, o.customer.email, o.customer.company].join(' ').toLowerCase();
                return okStatus && (!q || hay.includes(q));
            }).sort((a, b) => (state.orderFilter === 'aktywne' ? a.pickupDate.localeCompare(b.pickupDate) : 0));
            $('#ordRows').innerHTML = list.length ? list.map((o) => `
                <tr>
                    <td class="nowrap"><strong>${esc(o.number)}</strong></td>
                    <td class="nowrap">${esc(dateTimeFmt(o.createdAt))}</td>
                    <td>${esc(o.customer.name)}<div class="small muted">${esc(o.customer.phone)}</div></td>
                    <td class="nowrap">${esc(dateFmt(o.pickupDate))}${o.pickupDate === today ? ' <span class="tag">dziś</span>' : ''}<div class="small muted">${o.delivery.method === 'dostawa' ? 'dostawa' : 'odbiór'}</div></td>
                    <td>${o.items.length} poz.${o.items.some((i) => i.note) || o.notes ? ' <span class="tag" title="Zawiera indywidualne życzenia">✎ życzenia</span>' : ''}</td>
                    <td class="num">${pln(o.total)}</td>
                    <td><select data-status="${esc(o.id)}" aria-label="Status">${Calc.STATUSES.map((s) => `<option value="${s.id}" ${s.id === o.status ? 'selected' : ''}>${s.label}</option>`).join('')}</select></td>
                    <td><button class="btn btn--ghost btn--sm" data-details="${esc(o.id)}">Szczegóły</button></td>
                </tr>`).join('') : '<tr><td colspan="8" class="muted" style="text-align:center;padding:30px">Brak zamówień.</td></tr>';
        };
        draw();

        $('#ordChips').addEventListener('click', (e) => {
            const b = e.target.closest('[data-f]');
            if (!b) return;
            state.orderFilter = b.dataset.f;
            $$('#ordChips .chip').forEach((c) => c.classList.toggle('is-on', c === b));
            draw();
        });
        $('#ordSearch').addEventListener('input', (e) => { state.orderSearch = e.target.value; draw(); });
        $('#ordRows').addEventListener('change', async (e) => {
            const sel = e.target.closest('[data-status]');
            if (!sel) return;
            try {
                const upd = await api(`/api/admin/orders/${encodeURIComponent(sel.dataset.status)}`, { method: 'PATCH', body: { status: sel.value }, admin: true });
                Object.assign(orders.find((o) => o.id === upd.id), upd);
                toast(`Status: ${statusLabel(upd.status)}`);
            } catch (err) { toast(err.message, true); }
        });
        $('#ordRows').addEventListener('click', (e) => {
            const b = e.target.closest('[data-details]');
            if (b) orderDetails(orders.find((o) => o.id === b.dataset.details), () => panelOrders());
        });
    }

    function orderDetails(o, onChange) {
        openModal(`
            <div style="padding:28px">
                <div class="hero__eyebrow">Zamówienie</div>
                <h2>${esc(o.number)} <span class="status status--${esc(o.status)}" style="vertical-align:middle">${esc(statusLabel(o.status))}</span></h2>
                <div class="grid2" style="margin:14px 0">
                    <div>
                        <strong>${esc(o.customer.name)}</strong><br>
                        ${o.customer.company ? `${esc(o.customer.company)}<br>` : ''}
                        ${o.customer.nip ? `NIP: ${esc(o.customer.nip)}<br>` : ''}
                        tel. ${esc(o.customer.phone)}<br>${esc(o.customer.email)}
                    </div>
                    <div>
                        <strong>${o.delivery.method === 'dostawa' ? 'Dostawa' : 'Odbiór w pracowni'}</strong>: ${esc(dateFmt(o.pickupDate))}<br>
                        ${o.delivery.method === 'dostawa' ? `${esc(o.delivery.address)}<br>` : ''}
                        <span class="muted small">Złożone: ${esc(dateTimeFmt(o.createdAt))}</span>
                    </div>
                </div>
                <table class="table">
                    <thead><tr><th>Produkt</th><th>Opakowanie</th><th class="num">Ilość</th><th class="num">Cena</th><th class="num">Rabat</th><th class="num">Razem</th></tr></thead>
                    <tbody>${o.items.map((i) => `<tr><td>${esc(i.name)}${i.note ? `<div class="cartitem__note">„${esc(i.note)}”</div>` : ''}</td><td>${esc(i.variantLabel)}</td><td class="num">${i.qty}</td><td class="num">${pln(i.unitPrice)}</td><td class="num">${i.discount ? `−${fmt(i.discountPct)}%<div class="small muted">${esc(i.discountReason)}</div>` : '–'}</td><td class="num">${pln(i.total - (i.discount || 0))}</td></tr>`).join('')}</tbody>
                    <tfoot>${o.discount ? `<tr><td colspan="5">Wartość przed rabatem</td><td class="num">${pln(o.subtotal)}</td></tr><tr><td colspan="5">Rabat${o.badWeather ? ' (w tym zła pogoda ☔)' : ''}</td><td class="num">−${pln(o.discount)}</td></tr>` : ''}<tr><td colspan="5">Do zapłaty</td><td class="num">${pln(o.total)}</td></tr></tfoot>
                </table>
                ${o.notes ? `<div class="box" style="margin-top:14px;background:#FDF6E8"><strong>Życzenia klienta:</strong><br>${esc(o.notes)}</div>` : ''}
                <div class="field no-print" style="margin-top:14px"><label for="inote">Notatka wewnętrzna</label><textarea id="inote" maxlength="500">${esc(o.internalNote || '')}</textarea></div>
                <div class="toolbar no-print" style="margin-top:8px">
                    <div class="chips">
                        <select id="dStatus" style="width:auto">${Calc.STATUSES.map((s) => `<option value="${s.id}" ${s.id === o.status ? 'selected' : ''}>${s.label}</option>`).join('')}</select>
                        <button class="btn btn--sm" id="dSave">Zapisz</button>
                        <button class="btn btn--ghost btn--sm" id="dPrint">Drukuj</button>
                    </div>
                    <button class="btn btn--danger btn--sm" id="dDelete">Usuń zamówienie</button>
                </div>
            </div>`);
        $('#dPrint').addEventListener('click', () => window.print());
        $('#dSave').addEventListener('click', async () => {
            try {
                await api(`/api/admin/orders/${encodeURIComponent(o.id)}`, { method: 'PATCH', admin: true, body: { status: $('#dStatus').value, internalNote: $('#inote').value } });
                toast('Zapisano zamówienie.');
                closeModal();
                onChange();
            } catch (err) { toast(err.message, true); }
        });
        $('#dDelete').addEventListener('click', async () => {
            if (!confirm(`Usunąć zamówienie ${o.number}? Tej operacji nie można cofnąć.`)) return;
            try {
                await api(`/api/admin/orders/${encodeURIComponent(o.id)}`, { method: 'DELETE', admin: true });
                toast('Usunięto zamówienie.');
                closeModal();
                onChange();
            } catch (err) { toast(err.message, true); }
        });
    }

    // ----- Plan produkcji -----
    async function panelProduction() {
        const plan = await api(`/api/admin/production?statuses=${encodeURIComponent(state.prodStatuses.join(','))}`, { admin: true });
        const maxKg = Math.max(1, ...plan.flavors.map((f) => f.kg));
        $('#panelBody').innerHTML = `
            <div class="toolbar">
                <div class="chips" id="prodChips"><span class="filters__label">Uwzględnij:</span>
                    ${Calc.STATUSES.filter((s) => s.id !== 'anulowane').map((s) => `<button class="chip ${state.prodStatuses.includes(s.id) ? 'is-on' : ''}" data-s="${s.id}">${s.label}</button>`).join('')}
                </div>
                <button class="btn btn--ghost btn--sm" onclick="window.print()">Drukuj plan</button>
            </div>
            <div class="stats">
                <div class="stat"><div class="stat__label">Zamówienia</div><div class="stat__value">${plan.ordersCount}</div></div>
                <div class="stat"><div class="stat__label">Lody do wyprodukowania</div><div class="stat__value">${fmt(plan.totalKg)} kg</div></div>
                <div class="stat"><div class="stat__label">Koszt surowców</div><div class="stat__value">${pln(plan.totalCost)}</div></div>
                <div class="stat"><div class="stat__label">Smaki</div><div class="stat__value">${plan.flavors.length}</div></div>
            </div>
            <div class="grid2" style="gap:20px">
                <div class="box">
                    <h3>Smaki do zrobienia</h3>
                    ${plan.thresholdKg > 0 ? `<p class="small muted" style="margin-top:-6px">Smak idzie do produkcji, gdy zbierze się min. ${fmt(plan.thresholdKg)} kg zamówień albo odbiór wypada w dzień bez pogody.</p>` : ''}
                    ${plan.flavors.length ? `<div class="table-scroll"><table class="table"><thead><tr><th>Smak</th><th class="hide-sm">Status</th><th class="hide-sm"></th><th class="num">kg</th><th class="num">Koszt</th></tr></thead><tbody>
                        ${plan.flavors.map((f) => `<tr><td>${esc(f.name)}<div class="small muted">${f.orders.map(esc).join(', ')}</div><div class="show-sm" style="margin-top:4px">${f.ready ? '<span class="status status--gotowe">Do produkcji</span>' : `<span class="status status--nowe">Czeka na próg</span> <span class="small muted">brakuje ${fmt(f.missingKg)} kg</span>`}</div></td>
                            <td class="hide-sm">${f.ready ? `<span class="status status--gotowe">Do produkcji</span><div class="small muted">${esc(f.reasons.join(' + '))}</div>` : `<span class="status status--nowe">Czeka na próg</span><div class="small muted">brakuje ${fmt(f.missingKg)} kg</div>`}</td>
                            <td class="hide-sm" style="width:22%"><div class="bar" title="${fmt(f.kg)} / ${fmt(plan.thresholdKg)} kg"><span style="width:${plan.thresholdKg > 0 ? Math.min(100, (f.kg / plan.thresholdKg) * 100) : (f.kg / maxKg) * 100}%;background:${f.ready ? 'var(--pistachio)' : 'var(--gold)'}"></span></div></td>
                            <td class="num">${fmt(f.kg)}</td><td class="num">${pln(f.cost)}</td></tr>`).join('')}
                    </tbody></table></div>` : '<p class="muted">Brak lodów do wyprodukowania.</p>'}
                </div>
                <div class="box">
                    <h3>Materiały do wydania</h3>
                    ${plan.materials.length ? `<div class="table-scroll"><table class="table"><thead><tr><th>Produkt</th><th>Opakowanie</th><th class="num">Ilość</th></tr></thead><tbody>
                        ${plan.materials.map((m) => `<tr><td>${esc(m.name)}</td><td>${esc(m.variantLabel)}</td><td class="num">${m.qty}</td></tr>`).join('')}
                    </tbody></table></div>` : '<p class="muted">Brak materiałów.</p>'}
                </div>
            </div>
            <div class="box" style="margin-top:20px">
                <h3>Zapotrzebowanie na surowce</h3>
                ${plan.ingredients.length ? `<div class="table-scroll"><table class="table"><thead><tr><th>Surowiec</th><th class="num">Ilość (kg)</th><th class="num">Koszt</th></tr></thead><tbody>
                    ${plan.ingredients.map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${fmt(i.qty, 3)}</td><td class="num">${pln(i.cost)}</td></tr>`).join('')}
                </tbody><tfoot><tr><td>Razem</td><td class="num">${fmt(plan.ingredients.reduce((s, i) => s + i.qty, 0), 3)}</td><td class="num">${pln(plan.totalCost)}</td></tr></tfoot></table></div>` : '<p class="muted">Brak zapotrzebowania.</p>'}
            </div>`;
        $('#prodChips').addEventListener('click', (e) => {
            const b = e.target.closest('[data-s]');
            if (!b) return;
            const i = state.prodStatuses.indexOf(b.dataset.s);
            if (i >= 0) state.prodStatuses.splice(i, 1); else state.prodStatuses.push(b.dataset.s);
            panelProduction().catch((err) => toast(err.message, true));
        });
    }

    // ----- Oferta i marże -----
    async function panelProducts() {
        const [products, recipes] = await Promise.all([
            api('/api/admin/products', { admin: true }),
            api('/api/admin/recipes', { admin: true }),
        ]);
        const marginTag = (m) => `<span class="tag ${m >= 60 ? 'tag--ok' : ''}">${fmt(m, 1)}%</span>`;
        $('#panelBody').innerHTML = `
            <div class="toolbar"><p class="muted" style="margin:0">Koszt lodów liczony jest z aktualnej receptury i cen surowców. Food cost = koszt / cena.</p>
                <button class="btn btn--gold btn--sm" id="addProduct">+ Dodaj produkt</button></div>
            <div class="box table-scroll"><table class="table">
                <thead><tr><th></th><th>Produkt</th><th>Kategoria</th><th class="num">Cena</th><th class="num">Koszt</th><th class="num">Marża</th><th>Food cost</th><th>W ofercie</th><th></th></tr></thead>
                <tbody>${products.map((p) => {
        const v0 = p.stats.variants[0] || { price: 0, cost: 0, margin: 0 };
        const price = p.category === 'lody' ? p.pricePerKg : v0.price;
        const cost = p.category === 'lody' ? p.stats.costPerKg : v0.cost;
        const margin = price > 0 ? ((price - cost) / price) * 100 : 0;
        const fc = price > 0 ? (cost / price) * 100 : 0;
        return `<tr>
                        <td><img src="${esc(p.image)}" alt="" style="width:56px;height:42px;object-fit:cover;border-radius:6px"></td>
                        <td><strong>${esc(p.name)}</strong><div class="small muted">${p.category === 'lody' ? 'za 1 kg' : esc(v0.label)}</div></td>
                        <td>${p.category === 'lody' ? 'Lody' : 'Materiały'}</td>
                        <td class="num">${pln(price)}</td>
                        <td class="num">${pln(cost)}</td>
                        <td class="num">${marginTag(margin)}</td>
                        <td style="min-width:110px"><div class="bar" title="${fmt(fc, 1)}%"><span style="width:${Math.min(100, fc)}%;background:${p.category !== 'lody' ? 'var(--gold)' : fc > 40 ? 'var(--berry)' : 'var(--pistachio)'}"></span></div><div class="small muted">${fmt(fc, 1)}%</div></td>
                        <td>${p.active ? '<span class="status status--gotowe">tak</span>' : '<span class="status status--wydane">ukryty</span>'}</td>
                        <td><button class="btn btn--ghost btn--sm" data-edit="${esc(p.id)}">Edytuj</button></td>
                    </tr>`;
    }).join('')}</tbody>
            </table></div>`;
        $('#addProduct').addEventListener('click', () => productForm(null, recipes));
        $$('[data-edit]').forEach((b) => b.addEventListener('click', () => productForm(products.find((p) => p.id === b.dataset.edit), recipes)));
    }

    function productForm(p, recipes) {
        const isNew = !p;
        p = p || { category: 'lody', name: '', description: '', image: 'img/placeholder.svg', active: true, pricePerKg: 70, recipeId: recipes[0] && recipes[0].id, allergens: [], variants: [] };
        if (isNew) p.variants = [{ label: 'Pojemnik 0,5 kg', kg: 0.5 }, { label: 'Pojemnik 1 kg', kg: 1 }, { label: 'Kuweta 2,5 kg', kg: 2.5 }, { label: 'Kuweta 5 kg', kg: 5 }];

        openModal(`<form id="pForm" style="padding:28px">
            <h2>${isNew ? 'Nowy produkt' : 'Edycja produktu'}</h2>
            <div class="grid3">
                <div class="field"><label>Kategoria</label><select name="category"><option value="lody" ${p.category === 'lody' ? 'selected' : ''}>Lody</option><option value="materialy" ${p.category === 'materialy' ? 'selected' : ''}>Materiały i dodatki</option></select></div>
                <div class="field"><label>Ilustracja</label><select name="image">${IMAGES.map((i) => `<option value="img/${i}.svg" ${p.image === `img/${i}.svg` ? 'selected' : ''}>${i}</option>`).join('')}</select></div>
                <div class="field"><label>Widoczny w ofercie</label><select name="active"><option value="1" ${p.active ? 'selected' : ''}>Tak</option><option value="0" ${!p.active ? 'selected' : ''}>Nie (ukryty)</option></select></div>
            </div>
            <div class="field"><label>Nazwa *</label><input name="name" required maxlength="120" value="${esc(p.name)}"></div>
            <div class="field"><label>Opis</label><textarea name="description" maxlength="400">${esc(p.description)}</textarea></div>
            <div id="catFields"></div>
            <div class="toolbar" style="margin-top:16px">
                <button class="btn btn--gold" type="submit">Zapisz</button>
                ${isNew ? '' : '<button class="btn btn--danger btn--sm" type="button" id="pDelete">Usuń produkt</button>'}
            </div>
        </form>`);

        const form = $('#pForm');
        const variantRow = (v, cat) => (cat === 'lody'
            ? `<tr><td><input data-k="label" value="${esc(v.label)}" placeholder="np. Pojemnik 1 kg"></td><td><input data-k="kg" type="number" step="0.1" min="0.1" value="${esc(v.kg)}"></td><td><input type="hidden" data-k="id" value="${esc(v.id || '')}"><button type="button" class="linkbtn" data-delrow>usuń</button></td></tr>`
            : `<tr><td><input data-k="label" value="${esc(v.label)}" placeholder="np. Karton 100 szt."></td><td><input data-k="price" type="number" step="0.01" min="0" value="${esc(v.price)}"></td><td><input data-k="cost" type="number" step="0.01" min="0" value="${esc(v.cost)}"></td><td><input type="hidden" data-k="id" value="${esc(v.id || '')}"><button type="button" class="linkbtn" data-delrow>usuń</button></td></tr>`);

        const drawCat = () => {
            const cat = form.category.value;
            const variants = cat === p.category ? p.variants : (cat === 'lody'
                ? [{ label: 'Pojemnik 1 kg', kg: 1 }] : [{ label: 'Opakowanie', price: 0, cost: 0 }]);
            $('#catFields').innerHTML = cat === 'lody' ? `
                <div class="grid2">
                    <div class="field"><label>Receptura *</label><select name="recipeId">${recipes.map((r) => `<option value="${esc(r.id)}" ${r.id === p.recipeId ? 'selected' : ''}>${esc(r.name)} – koszt ${pln(r.stats.costPerKg)}/kg</option>`).join('')}</select></div>
                    <div class="field"><label>Cena sprzedaży za kg (zł) *</label><input name="pricePerKg" type="number" step="0.01" min="0" value="${esc(p.pricePerKg)}"></div>
                </div>
                <p class="small muted" id="liveMargin"></p>
                <h4>Opakowania</h4>
                <table class="table table--compact"><thead><tr><th>Nazwa</th><th>Masa (kg)</th><th></th></tr></thead><tbody id="vRows">${variants.map((v) => variantRow(v, cat)).join('')}</tbody></table>
                <button type="button" class="btn btn--ghost btn--sm" id="addVar">+ opakowanie</button>` : `
                <h4>Alergeny</h4>
                <div class="allergen-grid">${Calc.ALLERGENS.map((a) => `<label><input type="checkbox" name="allergens" value="${a.id}" ${(p.allergens || []).includes(a.id) ? 'checked' : ''}>${a.label}</label>`).join('')}</div>
                <h4 style="margin-top:14px">Opakowania</h4>
                <table class="table table--compact"><thead><tr><th>Nazwa</th><th>Cena (zł)</th><th>Koszt zakupu (zł)</th><th></th></tr></thead><tbody id="vRows">${variants.map((v) => variantRow(v, cat)).join('')}</tbody></table>
                <button type="button" class="btn btn--ghost btn--sm" id="addVar">+ opakowanie</button>`;
            $('#addVar').addEventListener('click', () => $('#vRows').insertAdjacentHTML('beforeend', variantRow({ label: '', kg: 1, price: 0, cost: 0 }, cat)));
            const live = () => {
                if (form.category.value !== 'lody') return;
                const r = recipes.find((x) => x.id === form.recipeId.value);
                const price = Number(form.pricePerKg.value) || 0;
                const cost = r ? r.stats.costPerKg : 0;
                $('#liveMargin').textContent = `Koszt receptury: ${pln(cost)}/kg · marża: ${price ? fmt(((price - cost) / price) * 100, 1) : 0}% · food cost: ${price ? fmt((cost / price) * 100, 1) : 0}%`;
            };
            if (cat === 'lody') {
                form.recipeId.addEventListener('change', live);
                form.pricePerKg.addEventListener('input', live);
                live();
            }
        };
        form.category.addEventListener('change', drawCat);
        form.addEventListener('click', (e) => { if (e.target.closest('[data-delrow]')) e.target.closest('tr').remove(); });
        drawCat();

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const cat = form.category.value;
            const variants = $$('#vRows tr').map((tr) => {
                const o = {};
                $$('[data-k]', tr).forEach((i) => { o[i.dataset.k] = i.type === 'number' ? Number(i.value) : i.value; });
                return o;
            });
            const body = {
                category: cat, name: form.name.value, description: form.description.value, image: form.image.value,
                active: form.active.value === '1', variants,
            };
            if (cat === 'lody') { body.recipeId = form.recipeId.value; body.pricePerKg = Number(form.pricePerKg.value); } else body.allergens = $$('[name=allergens]:checked', form).map((c) => c.value);
            try {
                await api(isNew ? '/api/admin/products' : `/api/admin/products/${encodeURIComponent(p.id)}`, { method: isNew ? 'POST' : 'PUT', body, admin: true });
                toast('Zapisano produkt.');
                closeModal();
                await loadCatalog();
                panelProducts();
            } catch (err) { toast(err.message, true); }
        });
        if (!isNew) {
            $('#pDelete').addEventListener('click', async () => {
                if (!confirm(`Usunąć produkt „${p.name}”? Możesz go też tylko ukryć.`)) return;
                try {
                    await api(`/api/admin/products/${encodeURIComponent(p.id)}`, { method: 'DELETE', admin: true });
                    toast('Usunięto produkt.');
                    closeModal();
                    await loadCatalog();
                    panelProducts();
                } catch (err) { toast(err.message, true); }
            });
        }
    }

    // ----- Receptury -----
    async function panelRecipes() {
        const [recipes, ingredients, products] = await Promise.all([
            api('/api/admin/recipes', { admin: true }),
            api('/api/admin/ingredients', { admin: true }),
            api('/api/admin/products', { admin: true }),
        ]);
        const ingById = Calc.indexById(ingredients);
        if (state.recipeId !== 'new' && !recipes.some((r) => r.id === state.recipeId)) state.recipeId = recipes[0] ? recipes[0].id : 'new';

        $('#panelBody').innerHTML = `
            <div class="split">
                <div class="box">
                    <div class="toolbar" style="margin-bottom:8px"><h3 style="margin:0">Receptury</h3><button class="btn btn--gold btn--sm" id="newRecipe">+ Nowa</button></div>
                    <ul class="list">${recipes.map((r) => `<li><button data-r="${esc(r.id)}" class="${r.id === state.recipeId ? 'is-active' : ''}"><span>${esc(r.name)}</span><span class="muted small nowrap">${pln(r.stats.costPerKg)}/kg</span></button></li>`).join('')}</ul>
                </div>
                <div class="box" id="recipeEditor"></div>
            </div>`;
        $('#newRecipe').addEventListener('click', () => { state.recipeId = 'new'; panelRecipes(); });
        $$('[data-r]').forEach((b) => b.addEventListener('click', () => { state.recipeId = b.dataset.r; panelRecipes(); }));

        const recipe = state.recipeId === 'new'
            ? { id: null, name: '', notes: '', items: [{ ingredientId: ingredients[0] && ingredients[0].id, qty: 1 }] }
            : JSON.parse(JSON.stringify(recipes.find((r) => r.id === state.recipeId)));
        const usedIn = products.filter((p) => p.recipeId === recipe.id);
        const ed = $('#recipeEditor');

        const ingOptions = (sel) => ingredients.map((i) => `<option value="${esc(i.id)}" ${i.id === sel ? 'selected' : ''}>${esc(i.name)}</option>`).join('');
        ed.innerHTML = `
            <form id="rForm">
                <div class="grid2">
                    <div class="field"><label>Nazwa receptury *</label><input name="name" required maxlength="120" value="${esc(recipe.name)}"></div>
                    <div class="field"><label>Przeskaluj do (kg)</label><input name="scale" type="number" min="0.1" step="0.1" value="5"></div>
                </div>
                <div class="kpis" id="rKpis"></div>
                <div class="table-scroll"><table class="table table--compact">
                    <thead><tr><th>Surowiec</th><th class="num">Ilość (kg)</th><th class="num">Cena/kg</th><th class="num">Koszt</th><th class="num">Udział</th><th class="num">Po skalowaniu</th><th></th></tr></thead>
                    <tbody id="rRows">${recipe.items.map((it) => `<tr>
                        <td><select data-k="ingredientId">${ingOptions(it.ingredientId)}</select></td>
                        <td><input data-k="qty" type="number" step="0.001" min="0" value="${esc(it.qty)}" style="width:100px;text-align:right"></td>
                        <td class="num" data-c="price"></td><td class="num" data-c="cost"></td><td class="num" data-c="share"></td><td class="num" data-c="scaled"></td>
                        <td><button type="button" class="linkbtn" data-delrow>usuń</button></td></tr>`).join('')}</tbody>
                </table></div>
                <button type="button" class="btn btn--ghost btn--sm" id="addRow" style="margin-top:8px">+ surowiec</button>
                <div class="grid2" style="margin-top:18px;gap:20px">
                    <div>
                        <h4>Alergeny (automatycznie)</h4>
                        <div id="rAllergens"></div>
                        <h4 style="margin-top:14px">Notatki technologiczne</h4>
                        <textarea name="notes" maxlength="1000">${esc(recipe.notes)}</textarea>
                    </div>
                    <div>
                        <h4>Wartości odżywcze w 100 g</h4>
                        <table class="table table--compact"><tbody id="rNutri"></tbody></table>
                    </div>
                </div>
                ${usedIn.length ? `<p class="small muted" style="margin-top:12px">Używana w: ${usedIn.map((p) => `${esc(p.name)} (${pln(p.pricePerKg)}/kg)`).join(', ')}</p>` : ''}
                <div class="toolbar" style="margin-top:16px">
                    <button class="btn btn--gold" type="submit">Zapisz recepturę</button>
                    ${recipe.id ? '<button class="btn btn--danger btn--sm" type="button" id="rDelete">Usuń</button>' : ''}
                </div>
            </form>`;

        const form = $('#rForm');
        const read = () => $$('#rRows tr').map((tr) => ({
            ingredientId: $('[data-k=ingredientId]', tr).value,
            qty: Number($('[data-k=qty]', tr).value) || 0,
        }));
        const recalc = () => {
            const items = read();
            const stats = Calc.recipeStats({ items }, ingById);
            const target = Number(form.scale.value) || 0;
            const factor = stats.yieldKg > 0 ? target / stats.yieldKg : 0;
            $$('#rRows tr').forEach((tr, i) => {
                const it = items[i];
                const ing = ingById[it.ingredientId] || { price: 0 };
                $('[data-c=price]', tr).textContent = pln(ing.price);
                $('[data-c=cost]', tr).textContent = pln(it.qty * ing.price);
                $('[data-c=share]', tr).textContent = stats.yieldKg ? `${fmt((it.qty / stats.yieldKg) * 100, 1)}%` : '–';
                $('[data-c=scaled]', tr).textContent = `${fmt(it.qty * factor, 3)} kg`;
            });
            const price = usedIn[0] ? usedIn[0].pricePerKg : 0;
            $('#rKpis').innerHTML = `
                <div class="kpi"><div class="kpi__label">Wsad</div><div class="kpi__value">${fmt(stats.yieldKg, 3)} kg</div></div>
                <div class="kpi"><div class="kpi__label">Koszt wsadu</div><div class="kpi__value">${pln(stats.cost)}</div></div>
                <div class="kpi"><div class="kpi__label">Koszt 1 kg</div><div class="kpi__value">${pln(stats.costPerKg)}</div></div>
                <div class="kpi"><div class="kpi__label">${price ? 'Food cost' : 'Koszt 100 g'}</div><div class="kpi__value">${price ? `${fmt((stats.costPerKg / price) * 100, 1)}%` : pln(stats.costPerKg / 10)}</div></div>`;
            $('#rAllergens').innerHTML = allergenTags(stats.allergens);
            $('#rNutri').innerHTML = Calc.NUTRIENTS.map((n) => `<tr><td>${n.label}</td><td class="num">${fmt(stats.nutrition[n.id], 1)} ${n.unit}</td></tr>`).join('');
        };
        form.addEventListener('input', recalc);
        form.addEventListener('change', recalc);
        form.addEventListener('click', (e) => {
            if (e.target.closest('[data-delrow]')) { e.target.closest('tr').remove(); recalc(); }
        });
        $('#addRow').addEventListener('click', () => {
            $('#rRows').insertAdjacentHTML('beforeend', `<tr>
                <td><select data-k="ingredientId">${ingOptions(ingredients[0] && ingredients[0].id)}</select></td>
                <td><input data-k="qty" type="number" step="0.001" min="0" value="0.1" style="width:100px;text-align:right"></td>
                <td class="num" data-c="price"></td><td class="num" data-c="cost"></td><td class="num" data-c="share"></td><td class="num" data-c="scaled"></td>
                <td><button type="button" class="linkbtn" data-delrow>usuń</button></td></tr>`);
            recalc();
        });
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const body = { name: form.name.value, notes: form.notes.value, items: read() };
            try {
                const saved = await api(recipe.id ? `/api/admin/recipes/${encodeURIComponent(recipe.id)}` : '/api/admin/recipes',
                    { method: recipe.id ? 'PUT' : 'POST', body, admin: true });
                state.recipeId = saved.id;
                toast('Zapisano recepturę.');
                await loadCatalog();
                panelRecipes();
            } catch (err) { toast(err.message, true); }
        });
        if (recipe.id) {
            $('#rDelete').addEventListener('click', async () => {
                if (!confirm(`Usunąć recepturę „${recipe.name}”?`)) return;
                try {
                    await api(`/api/admin/recipes/${encodeURIComponent(recipe.id)}`, { method: 'DELETE', admin: true });
                    state.recipeId = null;
                    toast('Usunięto recepturę.');
                    panelRecipes();
                } catch (err) { toast(err.message, true); }
            });
        }
        recalc();
    }

    // ----- Surowce -----
    async function panelIngredients() {
        const ingredients = await api('/api/admin/ingredients', { admin: true });
        $('#panelBody').innerHTML = `
            <div class="toolbar"><input id="ingSearch" type="search" placeholder="Szukaj surowca…" style="max-width:280px">
                <button class="btn btn--gold btn--sm" id="addIng">+ Dodaj surowiec</button></div>
            <div class="box table-scroll"><table class="table">
                <thead><tr><th>Surowiec</th><th class="num">Cena / kg</th><th>Alergeny</th><th class="num">kcal</th><th class="num">Tłuszcz</th><th class="num">Węgl.</th><th class="num">Cukry</th><th class="num">Białko</th><th></th></tr></thead>
                <tbody id="ingRows"></tbody>
            </table></div>
            <p class="small muted">Wartości odżywcze podawane na 100 g. Zmiana ceny lub alergenów automatycznie aktualizuje koszty receptur i informacje w ofercie.</p>`;
        const draw = (q = '') => {
            $('#ingRows').innerHTML = ingredients.filter((i) => i.name.toLowerCase().includes(q.toLowerCase())).map((i) => `<tr>
                <td><strong>${esc(i.name)}</strong></td>
                <td class="num">${pln(i.price)}</td>
                <td>${i.allergens.length ? allergenTags(i.allergens) : '<span class="muted">–</span>'}</td>
                ${['kcal', 'fat', 'carbs', 'sugar', 'protein'].map((k) => `<td class="num">${fmt(i.nutrition[k], 1)}</td>`).join('')}
                <td class="nowrap"><button class="btn btn--ghost btn--sm" data-edit="${esc(i.id)}">Edytuj</button></td>
            </tr>`).join('');
        };
        draw();
        $('#ingSearch').addEventListener('input', (e) => draw(e.target.value));
        $('#addIng').addEventListener('click', () => ingredientForm(null));
        $('#ingRows').addEventListener('click', (e) => {
            const b = e.target.closest('[data-edit]');
            if (b) ingredientForm(ingredients.find((i) => i.id === b.dataset.edit));
        });
    }

    function ingredientForm(i) {
        const isNew = !i;
        i = i || { name: '', price: 0, allergens: [], nutrition: { kcal: 0, fat: 0, carbs: 0, sugar: 0, protein: 0 } };
        openModal(`<form id="iForm" style="padding:28px">
            <h2>${isNew ? 'Nowy surowiec' : 'Edycja surowca'}</h2>
            <div class="grid2">
                <div class="field"><label>Nazwa *</label><input name="name" required maxlength="120" value="${esc(i.name)}"></div>
                <div class="field"><label>Cena zakupu (zł / kg lub l) *</label><input name="price" type="number" step="0.01" min="0" required value="${esc(i.price)}"></div>
            </div>
            <h4>Alergeny</h4>
            <div class="allergen-grid">${Calc.ALLERGENS.map((a) => `<label><input type="checkbox" name="allergens" value="${a.id}" ${i.allergens.includes(a.id) ? 'checked' : ''}>${a.label}</label>`).join('')}</div>
            <h4 style="margin-top:14px">Wartości odżywcze w 100 g</h4>
            <div class="grid3">${Calc.NUTRIENTS.map((n) => `<div class="field"><label>${n.label} (${n.unit})</label><input name="n_${n.id}" type="number" step="0.1" min="0" value="${esc(i.nutrition[n.id])}"></div>`).join('')}</div>
            <div class="toolbar" style="margin-top:12px">
                <button class="btn btn--gold" type="submit">Zapisz</button>
                ${isNew ? '' : '<button class="btn btn--danger btn--sm" type="button" id="iDelete">Usuń surowiec</button>'}
            </div>
        </form>`);
        const form = $('#iForm');
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const body = {
                name: form.name.value,
                price: Number(form.price.value),
                allergens: $$('[name=allergens]:checked', form).map((c) => c.value),
                nutrition: Object.fromEntries(Calc.NUTRIENTS.map((n) => [n.id, Number(form[`n_${n.id}`].value) || 0])),
            };
            try {
                await api(isNew ? '/api/admin/ingredients' : `/api/admin/ingredients/${encodeURIComponent(i.id)}`, { method: isNew ? 'POST' : 'PUT', body, admin: true });
                toast('Zapisano surowiec.');
                closeModal();
                await loadCatalog();
                panelIngredients();
            } catch (err) { toast(err.message, true); }
        });
        if (!isNew) {
            $('#iDelete').addEventListener('click', async () => {
                if (!confirm(`Usunąć surowiec „${i.name}”?`)) return;
                try {
                    await api(`/api/admin/ingredients/${encodeURIComponent(i.id)}`, { method: 'DELETE', admin: true });
                    toast('Usunięto surowiec.');
                    closeModal();
                    panelIngredients();
                } catch (err) { toast(err.message, true); }
            });
        }
    }

    // ----- Pogoda i rabaty -----
    async function panelWeather() {
        const w = await api('/api/admin/weather', { admin: true });
        const p = w.promo;
        const wd = (date) => new Date(date + 'T12:00:00').toLocaleDateString('pl-PL', { weekday: 'short' });
        $('#panelBody').innerHTML = `
            <div class="split split--wide">
                <form class="box" id="promoForm">
                    <h3>Rabaty</h3>
                    <div class="grid2">
                        <div class="field"><label>Rabat w dzień bez pogody (%)</label><input name="weatherDiscountPct" type="number" min="0" max="90" step="0.5" value="${esc(p.weatherDiscountPct)}"></div>
                        <div class="field"><label>Rabat ilościowy (%)</label><input name="volumeDiscountPct" type="number" min="0" max="90" step="0.5" value="${esc(p.volumeDiscountPct)}"></div>
                    </div>
                    <div class="field"><label>Próg kg jednego smaku (rabat i produkcja)</label><input name="volumeThresholdKg" type="number" min="0" step="0.5" value="${esc(p.volumeThresholdKg)}"></div>
                    <p class="small muted">Rabaty dotyczą lodów. Jeśli przysługują oba, liczy się wyższy. Wpisz 0, aby wyłączyć rabat.</p>
                    <h3 style="margin-top:18px">Kiedy „nie ma pogody”</h3>
                    <div class="grid2">
                        <div class="field"><label>Temp. maks. poniżej (°C)</label><input name="coldTempC" type="number" step="0.5" value="${esc(p.coldTempC)}"></div>
                        <div class="field"><label>lub opady od (mm)</label><input name="rainMm" type="number" min="0" step="0.5" value="${esc(p.rainMm)}"></div>
                    </div>
                    <div class="field"><label>Miejscowość (do prognozy)</label><input name="city" maxlength="60" value="${esc(p.city)}"></div>
                    <div class="grid2">
                        <div class="field"><label>Szer. geogr.</label><input name="lat" type="number" step="0.01" value="${esc(p.lat)}"></div>
                        <div class="field"><label>Dł. geogr.</label><input name="lon" type="number" step="0.01" value="${esc(p.lon)}"></div>
                    </div>
                    <button class="btn btn--gold" type="submit">Zapisz ustawienia</button>
                </form>
                <div class="box">
                    <h3>Kalendarz pogody – 14 dni</h3>
                    <p class="small muted">${w.forecastAvailable ? `Prognoza: Open-Meteo dla ${esc(p.city)}.` : '<span style="color:var(--berry)">Prognoza niedostępna (brak połączenia z serwisem pogodowym) – liczą się tylko dni ustawione ręcznie.</span>'}
                        Kliknij „Zła” lub „Dobra”, aby nadpisać prognozę; „Auto” wraca do prognozy.</p>
                    <div class="wcal">${w.days.map((d) => `
                        <div class="wday ${d.bad ? 'wday--bad' : ''}">
                            <div class="wday__date"><strong>${esc(dateFmt(d.date).slice(0, 5))}</strong> <span class="muted">${esc(wd(d.date))}</span></div>
                            <div class="wday__icon">${weatherIcon(d)}</div>
                            <div class="small">${d.tmax != null ? `${fmt(d.tmax, 0)}°C · ${fmt(d.precip, 1)} mm` : '<span class="muted">brak prognozy</span>'}</div>
                            <div class="small muted">${d.override ? 'ustawione ręcznie' : (d.auto == null ? '–' : 'z prognozy')}</div>
                            <div class="wday__btns">${[['auto', 'Auto'], ['bad', 'Zła'], ['good', 'Dobra']].map(([m, l]) => `<button type="button" class="chip ${(d.override || 'auto') === m ? 'is-on' : ''}" data-day="${esc(d.date)}" data-mode="${m}">${l}</button>`).join('')}</div>
                        </div>`).join('')}</div>
                </div>
            </div>`;
        $('#promoForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const f = e.target;
            const body = {};
            ['weatherDiscountPct', 'volumeDiscountPct', 'volumeThresholdKg', 'coldTempC', 'rainMm', 'lat', 'lon'].forEach((k) => { body[k] = Number(f[k].value); });
            body.city = f.city.value;
            try {
                await api('/api/admin/promo', { method: 'PUT', body, admin: true });
                await loadPromo();
                toast('Zapisano ustawienia rabatów.');
                panelWeather();
            } catch (err) { toast(err.message, true); }
        });
        $$('[data-day]').forEach((b) => b.addEventListener('click', async () => {
            try {
                await api(`/api/admin/weather/${encodeURIComponent(b.dataset.day)}`, { method: 'PUT', body: { mode: b.dataset.mode }, admin: true });
                await loadPromo();
                panelWeather();
            } catch (err) { toast(err.message, true); }
        }));
    }

    // ================= Start =================
    async function loadCatalog() {
        state.catalog = await api('/api/catalog');
    }

    async function loadPromo() {
        try {
            state.promo = await api('/api/promo');
        } catch (err) {
            state.promo = null;
        }
    }

    async function init() {
        try {
            const [settings] = await Promise.all([api('/api/settings'), loadCatalog(), loadPromo()]);
            state.settings = settings;
            $$('[data-setting]').forEach((el) => { el.textContent = settings[el.dataset.setting] || ''; });
            document.title = `${settings.shopName} – zamówienia`;
            if (settings.testMode) {
                $('#testbar').hidden = false;
                document.title = `[TEST] ${document.title}`;
            }
        } catch (err) {
            toast('Nie udało się połączyć z serwerem.', true);
        }
        $('#cartCount').textContent = state.cart.reduce((s, i) => s + i.qty, 0);
        route();
    }
    init();
})();

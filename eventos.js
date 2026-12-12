// ============================================================
// eventos.js — Lee las presentaciones desde Google Sheets
// y arma las tarjetas del Home y del Calendario automáticamente.
// ============================================================

// 👇 Pega aquí el link CSV publicado de la planilla
const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/1bKdpwv96rMgdVbW3nIJa1Xfrvp9oStKM4m9ShVi6GKE/edit?gid=0#gid=0';

const INSTAGRAM_URL = 'https://www.instagram.com/centro_cultural_kullawa/';
const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEPT', 'OCT', 'NOV', 'DIC'];

function pad(n) {
    return String(n).padStart(2, '0');
}

function esc(texto) {
    return String(texto)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// Lector de CSV (maneja comillas y comas dentro de los textos)
function parseCSV(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (inQuotes) {
            if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
            else if (c === '"') { inQuotes = false; }
            else { field += c; }
        } else if (c === '"') {
            inQuotes = true;
        } else if (c === ',') {
            row.push(field); field = '';
        } else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(field); field = '';
            rows.push(row); row = [];
        } else {
            field += c;
        }
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows;
}

// Acepta: 2026-11-21 | 21/11/2026 | 21-11-2026 | 2025 (solo año)
function parseFecha(txt) {
    txt = (txt || '').trim();

    let m = txt.match(/^(\d{4})$/);
    if (m) return { y: +m[1], soloAnio: true };

    m = txt.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return { y: +m[1], mo: +m[2], d: +m[3] };

    m = txt.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (m) {
        let d = +m[1];
        let mo = +m[2];
        if (mo > 12 && d <= 12) { const t = d; d = mo; mo = t; }
        return { y: +m[3], mo: mo, d: d };
    }
    return null;
}

// Acepta: 20:00 | 20.00 | 8:00 PM
function parseHora(txt) {
    const m = (txt || '').trim().match(/^(\d{1,2})[:.](\d{2})\s*(am|pm)?/i);
    if (!m) return null;
    let h = +m[1];
    const mi = +m[2];
    if (m[3] && m[3].toLowerCase() === 'pm' && h < 12) h += 12;
    if (h > 23 || mi > 59) return null;
    return { h: h, mi: mi };
}

function leerEventos(csvText) {
    const filas = parseCSV(csvText).filter(f => f.some(c => c.trim() !== ''));
    if (!filas.length) return [];

    const cab = filas[0].map(h => h.trim().toLowerCase());
    const iF = cab.indexOf('fecha');
    const iH = cab.indexOf('hora');
    const iN = cab.indexOf('nombre');
    const iL = cab.indexOf('lugar');
    const iE = cab.indexOf('estado');
    if (iF < 0 || iN < 0) throw new Error('Faltan las columnas fecha / nombre');

    const ahora = new Date();
    const eventos = [];

    filas.slice(1).forEach(f => {
        const fecha = parseFecha(f[iF]);
        const nombre = (f[iN] || '').trim();
        if (!fecha || !nombre) return;
        if (!fecha.soloAnio && (fecha.mo < 1 || fecha.mo > 12 || fecha.d < 1 || fecha.d > 31)) return;

        const hora = fecha.soloAnio ? null : parseHora(f[iH]);
        const cancelado = /cancel/i.test(iE >= 0 ? (f[iE] || '') : '');

        let inicio, fin;
        if (fecha.soloAnio) {
            inicio = new Date(fecha.y, 11, 31, 0, 0);
            fin = new Date(fecha.y, 11, 31, 23, 59, 59);
        } else {
            inicio = new Date(fecha.y, fecha.mo - 1, fecha.d, hora ? hora.h : 0, hora ? hora.mi : 0);
            fin = new Date(fecha.y, fecha.mo - 1, fecha.d, 23, 59, 59);
        }

        eventos.push({
            fecha: fecha,
            hora: hora,
            nombre: nombre,
            lugar: iL >= 0 ? (f[iL] || '').trim() : '',
            cancelado: cancelado,
            inicio: inicio,
            pasado: ahora > fin,
            target: hora ? fecha.y + '-' + pad(fecha.mo) + '-' + pad(fecha.d) + 'T' + pad(hora.h) + ':' + pad(hora.mi) + ':00' : null
        });
    });

    eventos.sort((a, b) => a.inicio - b.inicio);
    return eventos;
}

function crearCard(ev, conBadge) {
    const dia = ev.fecha.soloAnio ? '•' : ev.fecha.d;
    const mes = ev.fecha.soloAnio ? ev.fecha.y : MESES[ev.fecha.mo - 1];

    const clases = ['evento-card'];
    if (ev.pasado || ev.cancelado) clases.push('pasado');
    if (ev.cancelado) clases.push('cancelado');

    let hora = '';
    if (!ev.pasado && !ev.fecha.soloAnio) {
        hora = ev.hora
            ? '<p class="evento-hora">🕐 ' + pad(ev.hora.h) + ':' + pad(ev.hora.mi) + ' hrs</p>'
            : '<p class="evento-tbd">🕐 Hora por confirmar</p>';
    }

    let badge = '';
    if (conBadge) {
        if (ev.cancelado) badge = '<span class="evento-badge cancelado">✕ Cancelado</span>';
        else if (ev.pasado) badge = '<span class="evento-badge realizado">✓ Realizada</span>';
        else badge = '<span class="evento-badge proximo">Próximo</span>';
    }

    const countdown = (!ev.pasado && !ev.cancelado && ev.target)
        ? '<div class="countdown" data-target="' + ev.target + '"></div>'
        : '';

    return '<div class="' + clases.join(' ') + '">' +
        '<div class="evento-fecha"><span class="dia">' + dia + '</span><span class="mes">' + mes + '</span></div>' +
        '<div class="evento-info">' +
            '<h3>' + esc(ev.nombre) + '</h3>' +
            (ev.lugar ? '<p class="evento-lugar">📍 ' + esc(ev.lugar) + '</p>' : '') +
            hora + badge + countdown +
        '</div></div>';
}

function pintarHero(ev) {
    const hero = document.getElementById('heroNext');
    if (!hero) return;

    if (!ev) {
        hero.classList.remove('show');
        hero.innerHTML = '';
        return;
    }

    const dia = ev.fecha.d;
    const mes = MESES[ev.fecha.mo - 1];
    const horaTxt = ev.hora ? pad(ev.hora.h) + ':' + pad(ev.hora.mi) + ' hrs' : 'Hora por confirmar';
    const detalle = (ev.lugar ? '📍 ' + esc(ev.lugar) + ' · ' : '') + horaTxt;

    hero.innerHTML =
        '<span class="hero-next-label">Próxima presentación</span>' +
        '<div class="hero-next-date"><span class="d">' + dia + '</span><span class="m">' + mes + '</span></div>' +
        '<div class="hero-next-info"><strong>' + esc(ev.nombre) + '</strong><span>' + detalle + '</span></div>' +
        (ev.target ? '<div class="countdown" data-target="' + ev.target + '"></div>' : '');
    hero.classList.add('show');
}

function pintarHome(eventos) {
    const grid = document.querySelector('#eventos .eventos-grid');
    const proximos = eventos.filter(e => !e.pasado && !e.cancelado);

    if (grid) {
        grid.innerHTML = proximos.length
            ? proximos.slice(0, 3).map(e => crearCard(e, false)).join('')
            : '<p class="eventos-vacio">🎭 Pronto anunciaremos nuestras próximas presentaciones. ¡Síguenos en <a href="' + INSTAGRAM_URL + '" target="_blank" rel="noopener">Instagram</a> para enterarte primero!</p>';
    }
    pintarHero(proximos[0]);
}

function pintarCalendario(eventos) {
    const gridProx = document.getElementById('proximas-grid');
    const gridReal = document.getElementById('realizadas-grid');

    const proximos = eventos.filter(e => !e.pasado);
    const realizados = eventos.filter(e => e.pasado && !e.cancelado).reverse();

    if (gridProx) {
        gridProx.innerHTML = proximos.length
            ? proximos.map(e => crearCard(e, true)).join('')
            : '<p class="eventos-vacio">Pronto anunciaremos nuevas fechas. ¡Síguenos en <a href="' + INSTAGRAM_URL + '" target="_blank" rel="noopener">Instagram</a>!</p>';
    }
    if (gridReal) {
        gridReal.innerHTML = realizados.length
            ? realizados.map(e => crearCard(e, true)).join('')
            : '<p class="eventos-vacio">Aún no hay presentaciones registradas.</p>';
    }
}

async function cargarEventos() {
    const grids = document.querySelectorAll('#eventos .eventos-grid, #proximas-grid, #realizadas-grid');
    if (!grids.length || SHEET_CSV_URL.indexOf('http') !== 0) return;

    // Oculta las tarjetas viejas mientras carga, para que no "parpadeen"
    grids.forEach(g => { g.style.visibility = 'hidden'; });
    const mostrar = () => grids.forEach(g => { g.style.visibility = ''; });
    const respaldo = setTimeout(mostrar, 4000);

    try {
        const resp = await fetch(SHEET_CSV_URL, { cache: 'no-store' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);

        const eventos = leerEventos(await resp.text());
        pintarHome(eventos);
        pintarCalendario(eventos);

        if (typeof updateCountdowns === 'function') updateCountdowns();
    } catch (err) {
        // Si algo falla, se quedan las tarjetas que ya estaban escritas en el HTML
        console.warn('No se pudo leer la planilla de eventos:', err);
    } finally {
        clearTimeout(respaldo);
        mostrar();
    }
}

cargarEventos();

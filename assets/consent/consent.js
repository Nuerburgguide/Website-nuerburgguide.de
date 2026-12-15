// Page-scoped cookie dialog for one external service (today: the RaceTicket
// booking widget, on the Race-Taxi pages only). The decision is kept in
// localStorage as {service: {v, d, a}} (version, day, accepted); no cookies,
// no IDs. Nothing of the service is requested before "accept". Texts reflect
// the setup verified on 2026-12-15; legal review pending
// (docs/WEBSITE_SECURITY_PRIVACY.md in the app repository).
(function (root) {
    'use strict';
    const KEY = 'ng.consent';
    // Proposal pending legal review: ask again after 12 months or a version bump.
    const MAX_AGE_DAYS = 365;
    const VERSION = {'raceticket': 2};
    const today = () => Math.floor(Date.now() / 864e5);
    const lang = ['de', 'en', 'es'].includes(document.documentElement.lang) ? document.documentElement.lang : 'en';
    const own = {de: '/datenschutz.html', en: '/en/datenschutz.html', es: '/es/datenschutz.html'}[lang];

    const SERVICES = {
        raceticket: {
            policies: [[lang === 'de' ? 'https://raceticket.de/datenschutz' : 'https://raceticket.de/privacy', 'RaceTicket'], ['https://www.getspeed-racetaxi.de/datenschutz', 'GetSpeed']],
            external: 'https://raceticket.de/under8-gmbh',
            text: {
                de: {
                    title: 'Cookies auf dieser Seite',
                    short: 'Für deine Race-Taxi-Buchung nutzen wir das Buchungssystem von RaceTicket. Der Anbieter GetSpeed verwendet dabei Cookies und Dienste zur Analyse und zum Marketing, darunter Google Tag Manager, Google Analytics, Google Ads und Cookiebot.\n\nBei der Nutzung dieser Dienste können personenbezogene Daten auch in den USA verarbeitet werden.\n\nDas eingebettete Buchungssystem wird nur mit deiner Zustimmung geladen. Alternativ kannst du direkt bei RaceTicket buchen.',
                    necessary: 'Nur notwendige', accept: 'Alle akzeptieren', settings: 'Weitere Informationen / Einstellungen', save: 'Auswahl speichern',
                    needTitle: 'Notwendig', needText: 'Speichert deine Auswahl auf diesem Gerät (localStorage, kein Cookie). Immer aktiv.',
                    optTitle: 'Buchungssystem mit Messung (RaceTicket / GetSpeed)',
                    optText: 'Beim Laden überträgt dein Browser unter anderem deine IP-Adresse und Browserinformationen an die RaceTicket GmbH. Das System speichert Daten in deinem Browser und lädt für den Anbieter der Fahrten, die under8 GmbH (GetSpeed), Google Tag Manager, Google Analytics, Google-Ads-Messung und Cookiebot; dabei wird ein Cookie mit einer Kennung für ein Jahr gesetzt. Eine Verarbeitung durch Google in den USA ist möglich. Das Buchungssystem lässt sich derzeit nicht ohne diese Messung laden.',
                    privacy: 'Datenschutz', ours: 'Nürburg Guide',
                    fallback: 'Das Buchungssystem ist nicht geladen.', external: 'Direkt bei RaceTicket buchen', newTab: '(öffnet neuen Tab)', change: 'Cookie-Einstellungen'
                },
                en: {
                    title: 'Cookies on this page',
                    short: 'For your race-taxi booking we use RaceTicket’s booking system. The provider GetSpeed uses cookies and analytics and marketing services, including Google Tag Manager, Google Analytics, Google Ads and Cookiebot.\n\nWhen these services are used, personal data may also be processed in the USA.\n\nThe embedded booking system only loads with your consent. Alternatively, you can book directly with RaceTicket.',
                    necessary: 'Necessary only', accept: 'Accept all', settings: 'More information / settings', save: 'Save selection',
                    needTitle: 'Necessary', needText: 'Stores your choice on this device (localStorage, no cookie). Always active.',
                    optTitle: 'Booking system with measurement (RaceTicket / GetSpeed)',
                    optText: 'Loading it sends data such as your IP address and browser information to RaceTicket GmbH. The system stores data in your browser and, for the ride provider under8 GmbH (GetSpeed), loads Google Tag Manager, Google Analytics, Google Ads measurement and Cookiebot; this sets a cookie with an identifier for one year. Processing by Google in the USA is possible. The booking system currently cannot be loaded without this measurement.',
                    privacy: 'Privacy', ours: 'Nürburg Guide',
                    fallback: 'The booking system is not loaded.', external: 'Book directly on RaceTicket', newTab: '(opens new tab)', change: 'Cookie settings'
                },
                es: {
                    title: 'Cookies en esta página',
                    short: 'Para tu reserva de Race Taxi usamos el sistema de reservas de RaceTicket. El proveedor GetSpeed utiliza cookies y servicios de análisis y marketing, entre ellos Google Tag Manager, Google Analytics, Google Ads y Cookiebot.\n\nAl usar estos servicios, los datos personales también pueden tratarse en EE. UU.\n\nEl sistema de reservas integrado solo se carga con tu consentimiento. También puedes reservar directamente en RaceTicket.',
                    necessary: 'Solo necesarias', accept: 'Aceptar todas', settings: 'Más información / ajustes', save: 'Guardar selección',
                    needTitle: 'Necesarias', needText: 'Guarda tu elección en este dispositivo (localStorage, sin cookie). Siempre activas.',
                    optTitle: 'Sistema de reservas con medición (RaceTicket / GetSpeed)',
                    optText: 'Al cargarlo, tu navegador envía datos como tu dirección IP e información del navegador a RaceTicket GmbH. El sistema guarda datos en tu navegador y, para el proveedor de los viajes, under8 GmbH (GetSpeed), carga Google Tag Manager, Google Analytics, la medición de Google Ads y Cookiebot; se crea una cookie con un identificador durante un año. Es posible un tratamiento por Google en EE. UU. Actualmente el sistema de reservas no se puede cargar sin esta medición.',
                    privacy: 'Privacidad', ours: 'Nürburg Guide',
                    fallback: 'El sistema de reservas no está cargado.', external: 'Reservar directamente en RaceTicket', newTab: '(abre una pestaña nueva)', change: 'Ajustes de cookies'
                }
            }
        }
    };

    function read() {
        try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
    }
    function write(all) {
        try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* Private mode: the decision lasts for this page only. */ }
    }
    // true = accepted, false = necessary only, null = no valid decision (ask).
    function decision(service) {
        const entry = read()[service];
        if (!entry || entry.v !== VERSION[service] || !(today() - entry.d < MAX_AGE_DAYS)) return null;
        return entry.a === true;
    }
    function decide(service, accepted) { write({...read(), [service]: {v: VERSION[service], d: today(), a: accepted}}); }

    function node(tag, className, text) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text) el.textContent = text;
        return el;
    }
    function link(href, text, className) {
        const a = node('a', className, text);
        a.href = href;
        if (/^https:/.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
        return a;
    }
    function button(text, className) {
        const b = node('button', className, text);
        b.type = 'button';
        return b;
    }
    function option(checked, disabled, title, text) {
        const label = node('label', 'ng-consent-option');
        const box = node('input');
        box.type = 'checkbox'; box.checked = checked; box.disabled = disabled;
        const copy = node('span');
        copy.append(node('strong', '', title), node('small', '', text));
        label.append(box, copy);
        return [label, box];
    }

    // slot: the booking area. onLoad runs once, after "accept".
    function gate({slot, service, onLoad}) {
        const s = SERVICES[service], t = s.text[lang];
        let loaded = false, dialog = null;
        const settingsLink = button(t.change, 'ng-consent-change');
        settingsLink.addEventListener('click', () => open(true));
        slot.after(settingsLink);

        const fallback = node('div', 'ng-consent-fallback');
        const direct = link(s.external, t.external + ' ↗', 'ng-consent-direct');
        direct.setAttribute('aria-label', `${t.external} ${t.newTab}`);
        fallback.append(node('p', '', t.fallback), direct);

        function close() { dialog?.remove(); dialog = null; }
        function apply(accepted) {
            decide(service, accepted);
            close();
            // Loaded scripts cannot be unloaded: reload so that nothing of the service runs any more.
            if (loaded && !accepted) { location.reload(); return; }
            if (accepted && !loaded) { loaded = true; fallback.remove(); onLoad(); }
        }
        function open(focus) {
            if (dialog) { dialog.querySelector('h2').focus(); return; }
            const id = `ng-consent-${service}`;
            dialog = node('section', 'ng-consent-dialog');
            dialog.setAttribute('role', 'dialog');
            dialog.setAttribute('aria-labelledby', id + '-title');
            const title = node('h2', '', t.title);
            title.id = id + '-title';
            title.tabIndex = -1;

            const details = node('div', 'ng-consent-details');
            details.id = id + '-details';
            details.hidden = true;
            const [need] = option(true, true, t.needTitle, t.needText);
            const [opt, optBox] = option(decision(service) === true, false, t.optTitle, t.optText);
            const save = button(t.save, 'ng-consent-button');
            save.addEventListener('click', () => apply(optBox.checked));
            details.append(need, opt, save);

            const actions = node('div', 'ng-consent-actions');
            const necessary = button(t.necessary, 'ng-consent-button');
            const accept = button(t.accept, 'ng-consent-button');
            const more = button(t.settings, 'ng-consent-button');
            more.setAttribute('aria-expanded', 'false');
            more.setAttribute('aria-controls', details.id);
            necessary.addEventListener('click', () => apply(false));
            accept.addEventListener('click', () => apply(true));
            more.addEventListener('click', () => {
                details.hidden = !details.hidden;
                more.setAttribute('aria-expanded', String(!details.hidden));
            });
            actions.append(necessary, accept, more);

            const links = node('p', 'ng-consent-links', t.privacy + ': ');
            links.append(link(own, t.ours), ' · ', ...s.policies.flatMap(([href, label], i) => i ? [' · ', link(href, label)] : [link(href, label)]));
            dialog.append(title, node('p', 'ng-consent-text', t.short), actions, details, links);
            // Escape closes without a decision; the dialog returns on the next visit.
            dialog.addEventListener('keydown', event => { if (event.key === 'Escape') { close(); settingsLink.focus(); } });
            document.body.append(dialog);
            if (focus) title.focus();
        }

        const stored = decision(service);
        if (stored === true) { loaded = true; onLoad(); return; }
        slot.prepend(fallback);
        if (stored === null) open(false);
    }

    root.NGConsent = Object.freeze({gate, decision});
})(globalThis);

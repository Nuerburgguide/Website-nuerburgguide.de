(function (root) {
    'use strict';
    const names = ['Tiergarten', 'T13', 'Hatzenbach', 'Quiddelbacher Höhe', 'Flugplatz', 'Schwedenkreuz', 'Aremberg', 'Fuchsröhre', 'Adenauer Forst', 'Metzgesfeld', 'Kallenhard', 'Wehrseifen', 'Breidscheid', 'Exmühle', 'Lauda-Links', 'Bergwerk', 'Kesselchen', 'Klostertal', 'Caracciola-Karussell', 'Hohe Acht', 'Hedwigshöhe', 'Wippermann', 'Eschbach', 'Brünnchen', 'Eiskurve', 'Pflanzgarten I', 'Pflanzgarten II', 'Stefan-Bellof-S', 'Schwalbenschwanz', 'Kleines Karussell', 'Galgenkopf', 'Döttinger Höhe'];
    function timestamp(value) {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)) throw new Error('Invalid UTC timestamp');
        const time = Date.parse(value);
        if (!Number.isFinite(time)) throw new Error('Invalid timestamp');
        return time;
    }
    function snapshot(data, receivedAt) {
        if (!data || !['GREEN', 'YELLOW', 'RED'].includes(data.overall_status) || !Array.isArray(data.sectors) || !Object.hasOwn(data, 'track_red')) throw new Error('Invalid snapshot');
        const serverTime = timestamp(data.server_time);
        const sectors = new Map();
        for (const item of data.sectors) {
            if (!item || item.type !== 'yellow_flag' || item.state !== 'active' || !Number.isInteger(item.sector) || item.sector < 1 || item.sector > 32) continue;
            const expiresAt = timestamp(item.expires_at);
            if (typeof item.name !== 'string' || !item.name.trim()) throw new Error('Missing sector name');
            if (expiresAt > serverTime) sectors.set(item.sector, {id: item.sector, name: item.name, expiresAt});
        }
        let red = null;
        if (data.track_red !== null) {
            if (typeof data.track_red !== 'object') throw new Error('Invalid red state');
            if (data.track_red.state === 'active') {
                const expiresAt = timestamp(data.track_red.expires_at);
                // activated_at is optional: without it no duration is shown, never an invented one.
                let activatedAt = null;
                try { activatedAt = Math.min(timestamp(data.track_red.activated_at), serverTime); } catch { /* absent or invalid */ }
                if (expiresAt > serverTime) red = {expiresAt, activatedAt};
            }
        }
        return {overallStatus: data.overall_status.toLowerCase(), serverTime, receivedAt, sectors: [...sectors.values()].sort((a, b) => a.id - b.id), red};
    }
    function project(value, now) {
        if (!value) return {status: 'unknown', sectors: [], red: null};
        const serverNow = value.serverTime + Math.max(0, now - value.receivedAt);
        const sectors = value.sectors.map(item => tick(item, serverNow)).filter(item => item.remaining > 0);
        const red = value.red && tick(value.red, serverNow);
        // Honor a global status even when its timer is absent. Known timed states
        // expire locally; the next full snapshot remains authoritative.
        const redActive = red?.remaining > 0 || (value.overallStatus === 'red' && !value.red);
        const yellowActive = sectors.length > 0 || (value.overallStatus === 'yellow' && !value.sectors.length);
        return {sectors, red: red?.remaining > 0 ? red : null, status: redActive ? 'red' : yellowActive ? 'yellow' : 'green'};
    }
    // Yellow and red end times count down; red additionally counts up from activated_at (as in the app).
    function tick(item, serverNow) {
        const next = {...item, remaining: Math.max(0, Math.ceil((item.expiresAt - serverNow) / 1000))};
        if ('activatedAt' in item) next.elapsed = item.activatedAt === null ? null : Math.max(0, Math.floor((serverNow - item.activatedAt) / 1000));
        return next;
    }
    // Same clock as the app: mm:ss, h:mm:ss from one hour.
    function format(seconds) {
        const two = value => String(value).padStart(2, '0');
        const clock = `${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
        return seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${clock}` : clock;
    }
    // App precedence: yellow, red, outside opening hours (#64D2FF), green.
    function color(id, view, available, outsideHours = false) {
        if (!available) return '#858B93';
        if (view.sectors.some(item => item.id === id)) return '#FCE91C';
        if (view.status === 'red') return '#E50000';
        return outsideHours ? '#64D2FF' : '#0DBF12';
    }
    root.TrackStatusCore = Object.freeze({names, timestamp, snapshot, project, tick, format, color});
})(globalThis);

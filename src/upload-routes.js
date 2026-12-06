const cacheKey = 'wuyan-upload-routes-v2';
const lifetime = 30 * 60 * 1000;
let rates = {};
let measuredAt = 0;
let directCooldown = 0;
let trial = 0;
try {
    const saved = JSON.parse(sessionStorage.getItem(cacheKey));
    if (saved && Date.now() - saved.at < lifetime) {
        rates = saved.rates;
        measuredAt = saved.at;
    }
} catch {}

function save() {
    measuredAt = Date.now();
    try { sessionStorage.setItem(cacheKey, JSON.stringify({at: measuredAt, rates})); } catch {}
}

export function recordComparison(direct, relay) {
    rates = {direct, relay};
    directCooldown = 0;
    save();
}

function chooseRoute() {
    if (Date.now() < directCooldown) return 'relay';
    if (Date.now() - measuredAt >= lifetime && measuredAt) {
        rates = {};
        measuredAt = 0;
        trial = 0;
    }
    if (rates.direct && rates.relay) return rates.direct >= rates.relay ? 'direct' : 'relay';
    // Compare different, useful parts on the two paths, without sending duplicate test data.
    return trial++ % 2 === 0 ? 'direct' : 'relay';
}

export async function sendOnUploadRoute(size, canSign, send) {
    if (!canSign) return send('relay');
    const first = chooseRoute();
    async function timed(route) {
        const start = performance.now();
        const receipt = await send(route);
        // Very short tail parts mostly measure request latency.
        if (size >= 1024 * 1024) {
            const rate = size / Math.max(1, performance.now() - start);
            rates[route] = rates[route] ? rates[route] * 0.6 + rate * 0.4 : rate;
            save();
        }
        return receipt;
    }
    try {
        return await timed(first);
    } catch (error) {
        if (first === 'direct') {
            directCooldown = Date.now() + 5 * 60 * 1000;
            delete rates.direct;
            save();
            return timed('relay');
        }
        if ((error.status && error.status < 500 && ![408, 429].includes(error.status)) || Date.now() < directCooldown) throw error;
        return timed('direct');
    }
}

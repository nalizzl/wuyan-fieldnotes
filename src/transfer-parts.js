const mib = 1024 * 1024;

export function speedText(bytesPerSecond) {
    if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '';
    if (bytesPerSecond >= 1e6) return (bytesPerSecond / 1e6).toFixed(2) + ' MB/s';
    if (bytesPerSecond >= 1000) return Math.round(bytesPerSecond / 1000) + ' kB/s';
    return Math.round(bytesPerSecond) + ' B/s';
}

export function transferSummary(bytes, started) {
    const seconds = Math.max(0.001, (performance.now() - started) / 1000);
    return seconds.toFixed(1) + ' 秒' + (bytes ? '，平均 ' + speedText(bytes / seconds) : '');
}

export function transferLanes(partBytes) {
    const limit = globalThis.navigator?.connection?.saveData ? 2 : 6;
    return Math.max(1, Math.min(limit, Math.floor(48 * mib / partBytes)));
}

// Stop scheduling after the first failure, and settle active writes before aborting a session.
export async function runParts(count, lanes, send) {
    let next = 0;
    let failure;
    async function run() {
        while (!failure && next < count) {
            const index = next++;
            try {
                await send(index);
            } catch (error) {
                failure ??= error;
            }
        }
    }
    await Promise.all(Array.from({length: Math.min(count, lanes)}, run));
    if (failure) throw failure;
}

// Measure the aggregate rate of actual file bytes. Some links slow down when several
// uploads share a connection, so keep a higher lane count only when it moves more data.
export async function uploadWithMeasuredConcurrency(count, partBytes, context, send) {
    const max = transferLanes(partBytes);
    const key = 'upload-lanes-v1:' + context;
    let lanes = 1, previousRate = 0, previousLanes = 1, first = 0;
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(key)); } catch {}
    if (saved && Date.now() - saved.at < 15 * 60000 && Number.isInteger(saved.lanes) && saved.lanes > 0) {
        return runParts(count, Math.min(max, saved.lanes), send);
    }
    while (first < count) {
        const wave = Math.min(lanes, count - first);
        let bytes = 0;
        const start = performance.now();
        await runParts(wave, wave, async i => { const sent = await send(first + i); bytes += sent; });
        first += wave;
        if (bytes < wave * partBytes || wave !== lanes) continue;
        const rate = bytes / Math.max(1, performance.now() - start);
        if ((previousRate && rate < previousRate * 1.1) || lanes === max) {
            const chosen = previousRate && rate < previousRate * 1.1 ? previousLanes : lanes;
            try { sessionStorage.setItem(key, JSON.stringify({at:Date.now(), lanes:chosen})); } catch {}
            return runParts(count - first, chosen, i => send(first + i));
        }
        previousRate = rate;
        previousLanes = lanes;
        lanes = Math.min(max, lanes * 2);
    }
}

export function partProgress(count, report) {
    const loaded = new Float64Array(count);
    let total = 0;
    return (index, bytes, ...details) => {
        total += bytes - loaded[index];
        loaded[index] = bytes;
        report(total, ...details);
    };
}

export function abortWhenStalled(xhr) {
    let timer;
    const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => xhr.abort(), 60000);
    };
    xhr.upload.addEventListener('progress', arm);
    xhr.addEventListener('progress', arm);
    xhr.addEventListener('loadend', () => clearTimeout(timer), {once: true});
    arm();
}

const { Novu } = require('@novu/api');

function getNovu () {
    const secretKey = process.env.NOVU_SECRET_KEY;
    if (!secretKey) return null;
    const serverURL = process.env.NOVU_SERVER_URL;
    const options = { secretKey };
    if (serverURL && serverURL.trim() !== '') {
        options.serverURL = serverURL.trim();
    }
    return new Novu(options);
}

async function notify({ workflowId, subscriberId, payload = {}, logPrefix = '[Hubspot Serverless Function]' }) {
    if (!workflowId || !subscriberId) {
        console.warn(`${logPrefix} - Novu deactivated: NOVU_WORKFLOW_ID or NOVU_SUBSCRIBER_ID are missing`);
        return { ok: false, skipped: true };
    }
    const novu = getNovu();
    if (!novu) {
        console.warn(`${logPrefix} - Novu deactivated: NOVU_SECRET_KEY is missing`);
        return { ok: false, skipped: true };
    }
    try {
        await novu.trigger({
            workflowId,
            to: { subscriberId },
            payload,
        });
        return { ok: true };
    } catch (err) {
        const msg = err?.message || String(err);
        console.error(`${logPrefix} trigger failed:`, msg);
        return { ok: false, error: msg };
    }
}
module.exports = { getNovu, notify };
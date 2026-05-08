const { Novu } = require('@novu/api');

function createNovuClient() {
    const secretKey = process.env.NOVU_SECRET_KEY;
    if (!secretKey) throw new Error('NOVU_SECRET_KEY_MISSING');

    const options = { secretKey };
    const serverURL = process.env.NOVU_SERVER_URL?.trim();
    if (serverURL) options.serverURL = serverURL;

    return new Novu(options);
}

async function notify({ workflowId, subscribers, payload = {}, logPrefix = '[Hubspot Serverless Function]', transactionId = null }) {
    if (!workflowId || !subscribers?.[0]?.subscriberId) {
        throw new Error('NOVU_WORKFLOW_ID_OR_NOVU_SUBSCRIBER_MISSING');
    }

    const novu = createNovuClient();

    try {
        await novu.trigger({ workflowId, to: subscribers, payload, transactionId });
    } catch (err) {
        console.error(`${logPrefix} trigger failed:`, err?.message ?? String(err));
        throw new Error('NOVU_TRIGGER_FAILED');
    }
}

async function notifyUser(subscribers, payload, workflowId, transactionId = '', logPrefix = '[Hubspot Serverless Function]') {
    return notify({ workflowId, subscribers, payload, logPrefix, transactionId});
}

async function notifyError(message, logPrefix = '[Hubspot Serverless Function]') {
    return notify({
        workflowId:  process.env.NOVU_WORKFLOW_ID,
        subscribers: [{ subscriberId: process.env.NOVU_SUBSCRIBER_ID }],
        payload:     { message },
        logPrefix,
    });
}

module.exports = { createNovuClient, notify, notifyUser, notifyError };
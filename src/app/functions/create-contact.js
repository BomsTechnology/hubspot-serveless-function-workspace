const axios = require('axios');
const { Novu } = require('@novu/api');

exports.main = async (context) => {
    const phoneKey = `extension_${process.env.ENTRA_EXTENSION_APP_ID}_Phone`;
    const { email } = context.body;

    // Return error if no email provided
    if (!email) {
        await notifyError('[Create Contact Function]: No email provided');
        return {
            statusCode: 400,
            body: { error: 'Email is required' },
            headers: { 'Content-Type': 'application/json' }
        };
    }

    try {
        console.log('Getting Entra access token');
        // Step 1 - Get Entra access token
        const tokenResponse = await axios.post(
            `https://login.microsoftonline.com/${process.env.ENTRA_TENANT_ID}/oauth2/v2.0/token`,
            new URLSearchParams({
                client_id: process.env.ENTRA_CLIENT_ID,
                client_secret: process.env.ENTRA_CLIENT_SECRET,
                scope: 'https://graph.microsoft.com/.default',
                grant_type: 'client_credentials'
            }).toString(),
            {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            }
        );

        const accessToken = tokenResponse.data.access_token;

        // Step 2 - Fetch user from Microsoft Graph
        const graphResponse = await axios.get(
            `https://graph.microsoft.com/v1.0/users?$filter=mail eq '${encodeURIComponent(email)}'&$select=id,givenName,surname,mail,mobilePhone,businessPhones,${phoneKey}`,
            {
                headers: { Authorization: `Bearer ${accessToken}` }
            }
        );
        const user = graphResponse.data.value[0];

        // Return error if user not found in Entra
        if (!user) {
            await notifyError('[Create Contact Function]: User not found in Entra for the email: ' + email);
            return {
                statusCode: 404,
                body: { error: 'User not found in Entra' },
                headers: { 'Content-Type': 'application/json' }
            };
        }

        // Step 3 - Create contact in HubSpot CRM
        const contactResponse = await axios.post(
            'https://api.hubapi.com/crm/v3/objects/contacts',
            {
                properties: {
                    email: user.mail,
                    firstname: user.givenName || '',
                    lastname: user.surname || '',
                    phone: user[phoneKey] || user.mobilePhone || user.businessPhones?.[0] || '',
                }
            },
            {
                headers: {
                    Authorization: `Bearer ${process.env.HUBSPOT_TOKEN}`,
                    'Content-Type': 'application/json'
                }
            }
        );

        // Return success with new contact ID
        return {
            statusCode: 200,
            body: JSON.stringify({
                success: true,
                contact: contactResponse.data,
            }),
            headers: { 'Content-Type': 'application/json' }
        };

    } catch (error) {
        // Return error message
        await notifyError('[Create Contact Function]: ' + error.message + ' for the email: ' + email);
        return {
            statusCode: 500,
            body: { error: error.message },
            headers: { 'Content-Type': 'application/json' }
        };
    }
};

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

async function notify({ workflowId, subscriber, payload = {}, logPrefix = '[Hubspot Serverless Function]' }) {
    if (!workflowId || !subscriber.subscriberId) {
        console.warn(`${logPrefix} - Novu deactivated: NOVU WORKFLOW ID or NOVU SUBSCRIBER ID are missing`);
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
            to: subscriber,
            payload,
        });
        return { ok: true };
    } catch (err) {
        const msg = err?.message || String(err);
        console.error(`${logPrefix} trigger failed:`, msg);
        return { ok: false, error: msg };
    }
}

async function notifyError(message) {
    return await notify({
        workflowId: process.env.NOVU_WORKFLOW_ID,
        subscriber: { subscriberId: process.env.NOVU_SUBSCRIBER_ID },
        payload: { message },
        logPrefix: '[Apply Now Function]',
    });
}

async function notifyUser(subscriber, payload, workflowId) {
    return await notify({
        workflowId,
        subscriber,
        payload,
        logPrefix: '[Apply Now Function]',
    });
}
const axios = require('axios');
const { Novu } = require('@novu/api');

const GUEST_WORKFLOW_ID = 'hubspot-apply-now-guest-email';
const LEADERS_WORKFLOW_ID = 'hubspot-apply-now-leaders-email';
const BRANDS = [
    {
        id: 1,
        name:"Boardwalk Lifestyle",
        logoLinks:{
            english:"https://www.bwalk.com/hubfs/Logos/lifestyle-logo_white.png",
            french:"https://www.bwalk.com/hubfs/Logos/lifestyle-logo_white-fr.png",
            localized:"https://www.bwalk.com/hubfs/Logos/lifestyle-logo_white.png"

        },
        webSiteLinks:{
            english:"https://www.bwalk.com/en-ca/brands/lifestyle",
            french:"https://www.bwalk.com/fr-ca/marques/modedevie",
            localized:"https://www.bwalk.com/en-ca/brands/lifestyle"
        },
    },
    {
        id: 2,
        name:"Boardwalk Communities",
        logoLinks:{
            english: "https://www.bwalk.com/hubfs/Logos/communities-logo_white.png",
            french: "https://www.bwalk.com/hubfs/Logos/communities-logo_white-fr.png",
            localized: "https://www.bwalk.com/hubfs/Logos/communities-logo_white.png"
        },
        webSiteLinks:{
            english: "https://www.bwalk.com/en-ca/brands/communities",
            french: "https://www.bwalk.com/fr-ca/marques/communautes/",
            localized: "https://www.bwalk.com/en-ca/brands/communities"
        },

    },
    {
        id: 3,
        name:"Boardwalk Living",
        logoLinks:{
            english:"https://www.bwalk.com/hubfs/Logos/living-logo_white.png",
            french:"https://www.bwalk.com/hubfs/Logos/living-logo_white-fr.png",
            localized:"https://www.bwalk.com/hubfs/Logos/living-logo_white.png"
        },
        webSiteLinks:{
            english:"https://www.bwalk.com/en-ca/brands/living",
            french:"https://www.bwalk.com/fr-ca/brands/vitalite",
            localized:"https://www.bwalk.com/en-ca/brands/living"
        }
    },
];

exports.main = async (context) => {
    const body = context.body || {};
    // Datas object
    const datas = {
        projectID: body.projectID,
        propertyName: body.propertyName,
        propertyEmail: body.propertyEmail,
        propertyID: body.propertyID,
        bwBrandCrossID: body.bwBrandCrossID,
        firstName: body.firstName,
        lastName: body.lastName,
        phone: body.Phone,
        email: body.Email,
        suiteType: body.suiteType,
        moveInDate: body.moveInDate,
        phoneEmailConsent: body.phoneEmailConsent,
        language: body.Language,
    };

    // Validate propertyID
    if (!datas.propertyID) {
        await notifyError('[Apply Now Function]: propertyID is required');
        return {
          statusCode: 400,
          body: JSON.stringify({ error: "propertyID is required" }),
          headers: { "Content-Type": "application/json" },
        };
    }

    // Leader payload
    const leaderPayload = {
        project : {
            name: datas.propertyName,
            suiteType: datas.suiteType,
            moveInDate: datas.moveInDate,
        },
        guest: {
            firstName: datas.firstName,
            lastName: datas.lastName,
            email: datas.email,
            phone: datas.phone,
            timestamp: new Date().toLocaleString('en-CA', { timeZone: 'America/Edmonton' }) + '(UTC-07:00)',
        }
    };
    
    // Guest payload
    const guestPayload = {
        brand: BRANDS[parseInt(datas.bwBrandCrossID) - 1] || BRANDS[2],
        ...leaderPayload,
    };

    try {
        // Get contacts for the property and send email to each contact
        const contactsResponse = await axios.get(`https://api.hubapi.com/cms/v3/hubdb/tables/bw_property_contacts/rows`, {
            headers: { Authorization: `Bearer ${process.env.HUBSPOT_TOKEN}` },
            params: { property__in: datas.propertyID, limit: 10 },
          });
        const contactRows = contactsResponse.data?.results || [];

        // Send email to each contact
        if (contactRows.length > 0) {
            for(const contact of contactRows){
                if(contact.values.email){
                    await notifyUser({ 
                        subscriberId: contact.values.email,
                        email: contact.values.email,
                        firstName: contact.values.first_name || '',
                        lastName: contact.values.last_name || '',
                        phone: contact.values.work_phone_number || contact.values.home_phone_number,
                    }, leaderPayload, LEADERS_WORKFLOW_ID);
                }else{
                    await notifyError('[Apply Now Function]: Contact email not found on HubDB: ' + contact.id);
                }
            }
        }else{
            // No contacts found for the property
            await notifyError('[Apply Now Function]: No contacts found for the property: ' + datas.propertyID);
            return {
                statusCode: 404,
                body: JSON.stringify({ error: 'No contacts found for the property' }),
                headers: { "Content-Type": "application/json" },
            };
        }

        // Send Email to community email
        if(datas.propertyEmail){
            await notifyUser({ 
                subscriberId: `PROJECT_${datas.projectID}`,
                email: datas.propertyEmail,
            }, leaderPayload, LEADERS_WORKFLOW_ID);
        }else{
            await notifyError('[Apply Now Function]: Community email not found');
        }

        // Send Guest Email
        await notifyUser({ 
            email: datas.email,
            subscriberId: datas.email,
            firstName: datas.firstName,
            lastName: datas.lastName,
            phone: datas.phone,
            locale:  datas.language ? datas.language.replace('-', '_').replace('ca', 'CA') : 'en_CA',
        }, guestPayload, GUEST_WORKFLOW_ID);

        // Return success
        return {
            statusCode: 200,
            body: JSON.stringify({ message: 'Apply Now function executed successfully' }),
            headers: { "Content-Type": "application/json" },
        };

    } catch (error) {
        // Return error
        await notifyError('[Apply Now Function]: ' + error.message + ` for the property: ${JSON.stringify(datas.propertyID)} and email: ${datas.email}`);
        return {
          statusCode: 500,
          body: JSON.stringify({ error: error.message }),
          headers: { "Content-Type": "application/json" },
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
    if (!workflowId || !subscriber || !subscriber.subscriberId) {
        console.warn(`${logPrefix} - Novu deactivated: NOVU WORKFLOW ID or NOVU SUBSCRIBER  are missing`);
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
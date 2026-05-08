const axios = require('axios');
const { handleError, jsonResponse } = require('@bwalk/utils');
const { notifyUser } = require('@bwalk/novu');

const GUEST_WORKFLOW_ID = 'hubspot-apply-now-guest-email';
const SITE_WORKFLOW_ID  = 'hubspot-apply-now-site-email';

const BRANDS = [
    {
        id: 1,
        name: 'Boardwalk Lifestyle',
        logoLinks: {
            english: 'https://www.bwalk.com/hubfs/Logos/lifestyle-logo_white.png',
            french:  'https://www.bwalk.com/hubfs/Logos/lifestyle-logo_white-fr.png',
        },
        webSiteLinks: {
            english: 'https://www.bwalk.com/en-ca/brands/lifestyle',
            french:  'https://www.bwalk.com/fr-ca/marques/modedevie',
        },
    },
    {
        id: 2,
        name: 'Boardwalk Communities',
        logoLinks: {
            english: 'https://www.bwalk.com/hubfs/Logos/communities-logo_white.png',
            french:  'https://www.bwalk.com/hubfs/Logos/communities-logo_white-fr.png',
        },
        webSiteLinks: {
            english: 'https://www.bwalk.com/en-ca/brands/communities',
            french:  'https://www.bwalk.com/fr-ca/marques/communautes/',
        },
    },
    {
        id: 3,
        name: 'Boardwalk Living',
        logoLinks: {
            english: 'https://www.bwalk.com/hubfs/Logos/living-logo_white.png',
            french:  'https://www.bwalk.com/hubfs/Logos/living-logo_white-fr.png',
        },
        webSiteLinks: {
            english: 'https://www.bwalk.com/en-ca/brands/living',
            french:  'https://www.bwalk.com/fr-ca/brands/vitalite',
        },
    },
];

exports.main = async (context) => {
    const body = context.body || {};

    const formData = {
        projectID:          body.projectID,
        propertyName:       body.propertyName,
        propertyEmail:      body.propertyEmail,
        propertyID:         body.propertyID,
        bwBrandCrossID:     body.bwBrandCrossID,
        firstName:          body.firstName,
        lastName:           body.lastName,
        phone:              body.Phone,       
        email:              body.Email,       
        suiteType:          body.suiteType,
        moveInDate:         body.moveInDate,
        phoneEmailConsent:  body.phoneEmailConsent,
        language:           body.Language,    
        recaptcha:          body.Recaptcha,   
    };

    try {
        await validateRecaptcha(formData.recaptcha, context);
        validateRequiredFields(formData);

        const [siteResult, guestResult] = await Promise.allSettled([
            notifySite(formData),
            notifyGuestEmail(formData),
        ]);

        if (siteResult.status  === 'rejected') throw siteResult.reason;
        if (guestResult.status === 'rejected') throw guestResult.reason;

        return jsonResponse(200, { message: 'Apply Now function executed successfully' });

    } catch (error) {
        const status = await handleError(error, '[Apply Now Function]');
        return jsonResponse(status, { error: error.message });
    }
};

async function validateRecaptcha(token, context) {
    if (!token) throw new Error('RECAPTCHA_VALIDATION_FAILED');

    const response = await axios.post(
        'https://www.google.com/recaptcha/api/siteverify',
        new URLSearchParams({
            secret:   process.env.RECAPTCHA_SECRET_KEY,
            response: token,
            remoteip: getClientIp(context),
        })
    );

    const { success } = response.data;

    if (!success) {
        throw new Error('RECAPTCHA_VALIDATION_FAILED');
    }
}

function validateRequiredFields(formData) {
    if (!formData.propertyID)    throw new Error('PROPERTY_ID_REQUIRED');
    if (!formData.propertyEmail) throw new Error('COMMUNITY_EMAIL_NOT_FOUND');

    const brandIndex = parseInt(formData.bwBrandCrossID, 10) - 1;
    if (isNaN(brandIndex) || brandIndex < 0 || brandIndex >= BRANDS.length) {
        throw new Error('INVALID_BRAND_ID');
    }
}

async function notifyGuestEmail(formData) {
    const payload = buildBasePayload(formData);
    payload.brand = resolveBrand(formData.bwBrandCrossID);

    await notifyUser(
        [{
            subscriberId: formData.email,
            email:        formData.email,
            firstName:    formData.firstName,
            lastName:     formData.lastName,
            phone:        formData.phone,
            locale:       normaliseLocale(formData.language),
        }],
        payload,
        GUEST_WORKFLOW_ID
    );
}

async function notifySite(formData) {
    const response = await axios.get(
        'https://api.hubapi.com/cms/v3/hubdb/tables/bw_property_contacts/rows',
        {
            headers: { Authorization: `Bearer ${process.env.HUBSPOT_TOKEN}` },
            params:  { property__contains: String(formData.propertyID).trim() },
        }
    );

    const contactRows = response.data?.results ?? [];
    if (contactRows.length === 0) throw new Error('NO_CONTACTS_FOUND');

    const subscribers = contactRows.map((contact) => {
        if (!contact.values.email) throw new Error('CONTACT_EMAIL_NOT_FOUND');
        return {
            subscriberId: contact.values.email,
            email:        contact.values.email,
            firstName:    contact.values.first_name      || '',
            lastName:     contact.values.last_name       || '',
            phone:        contact.values.work_phone_number
                       || contact.values.home_phone_number
                       || '',
        };
    });

    subscribers.push({
        subscriberId: `PROJECT_${formData.projectID}`,
        email:        formData.propertyEmail,
    });

    await notifyUser(subscribers, buildBasePayload(formData), SITE_WORKFLOW_ID, generateTransactionId(formData));
}

function buildBasePayload(formData) {
    return {
        project: {
            name:      formData.propertyName,
            suiteType: formData.suiteType,
            moveInDate: formData.moveInDate,
        },
        guest: {
            firstName: formData.firstName,
            lastName:  formData.lastName,
            email:     formData.email,
            phone:     formData.phone,
            timestamp: new Date().toLocaleString('en-CA', { timeZone: 'America/Edmonton' })
                     + ' (UTC-07:00)',
        },
    };
}

function generateTransactionId(formData) {
    const projectID = String(formData?.projectID || 'unknown-project');
    const suiteType = String(formData?.suiteType || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
    const email = String(formData?.email || 'unknown-email')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
    const timestamp = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Edmonton' });

    return `${projectID}_${suiteType}_${email}_${timestamp}`;
}

function resolveBrand(bwBrandCrossID) {
    const index = parseInt(bwBrandCrossID, 10) - 1;
    return BRANDS[index];
}

function normaliseLocale(language) {
    if (!language) return 'en_CA';
    return language.replace('-', '_').replace(/ca$/i, 'CA');
}

function getClientIp(context) {
    const headers = context?.headers ?? {};
    const xff = headers['x-forwarded-for'] ?? headers['X-Forwarded-For'];
    if (xff) return xff.split(',')[0].trim();

    return (
        headers['x-real-ip']  ??
        headers['X-Real-IP']  ??
        context?.ip           ??
        context?.request?.ip  ??
        null
    );
}
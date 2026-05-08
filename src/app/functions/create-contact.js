const axios = require('axios');
const { handleError, jsonResponse } = require('@bwalk/utils');

exports.main = async (context) => {
    const { email } = context.body ?? {};
 
    if (!email) {
        return jsonResponse(400, { error: 'Email is required' });
    }
 
    try {
        const accessToken = await getEntraAccessToken();
        const user        = await getEntraUser(email, accessToken);
        const contact     = await createHubSpotContact(user);
 
        return jsonResponse(200, { success: true, contact });
 
    } catch (error) {
        const status = await handleError(error, '[Create Contact Function]');
        return jsonResponse(status, { error: error.message });
    }
};
 
async function getEntraAccessToken() {
    const response = await axios.post(
        `https://login.microsoftonline.com/${process.env.ENTRA_TENANT_ID}/oauth2/v2.0/token`,
        new URLSearchParams({
            client_id:     process.env.ENTRA_CLIENT_ID,
            client_secret: process.env.ENTRA_CLIENT_SECRET,
            scope:         'https://graph.microsoft.com/.default',
            grant_type:    'client_credentials',
        }),
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
    return response.data.access_token;
}
 
async function getEntraUser(email, accessToken) {
    const phoneKey = `extension_${process.env.ENTRA_EXTENSION_APP_ID}_Phone`;
 
    const response = await axios.get(
        `https://graph.microsoft.com/v1.0/users?$filter=mail eq '${encodeURIComponent(email)}'&$select=id,givenName,surname,mail,mobilePhone,businessPhones,${phoneKey}`,
        {
            headers: { Authorization: `Bearer ${accessToken}` }
        }

    );
 
    const user = response.data.value[0];
    if (!user) throw new Error('USER_NOT_FOUND');
 
    user._phoneKey = phoneKey;
    return user;
}
 
async function createHubSpotContact(user) {
    const response = await axios.post(
        'https://api.hubapi.com/crm/v3/objects/contacts',
        {
            properties: {
                email:     user.mail,
                firstname: user.givenName  || '',
                lastname:  user.surname    || '',
                phone:     user[user._phoneKey] || user.mobilePhone || user.businessPhones?.[0] || '',
            },
        },
        {
            headers: {
                Authorization:  `Bearer ${process.env.HUBSPOT_TOKEN}`,
                'Content-Type': 'application/json',
            },
        }
    );
    return response.data;
}

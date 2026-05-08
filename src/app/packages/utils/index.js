const { notifyError } = require('@bwalk/novu');

const STATUS_BY_ERROR_CODE = {
    PROPERTY_ID_REQUIRED:                          400,
    USER_NOT_FOUND: 404,
    RECAPTCHA_VALIDATION_FAILED:                   403,
    NO_CONTACTS_FOUND:                             404,
    CONTACT_EMAIL_NOT_FOUND:                       422,
    COMMUNITY_EMAIL_NOT_FOUND:                     422,
    INVALID_BRAND_ID:                              422,
    NOVU_SECRET_KEY_MISSING:                       502,
    NOVU_WORKFLOW_ID_OR_NOVU_SUBSCRIBER_MISSING:   502,
    NOVU_TRIGGER_FAILED:                           502,
};

async function handleError(error, logPrefix = '[Hubspot Serverless Function]') {
    const status = STATUS_BY_ERROR_CODE[error.message] ?? 500;

    try {
        await notifyError(`${logPrefix}: ${error.message}`);
        } catch (notifyErr) {
        console.error(`${logPrefix} Failed to send error notification:`, notifyErr?.message);
    }

    return status;
}

function jsonResponse(statusCode, body) {
    return {
        statusCode,
        body:    JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
    };
}

module.exports = { handleError, jsonResponse };
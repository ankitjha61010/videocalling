// Mints short-lived Agora RTC tokens server-side. The App Certificate this depends on
// (AGORA_APP_CERTIFICATE) must only ever live as a Netlify environment variable — never in the
// repo or in any REACT_APP_-prefixed variable, since that would ship it inside the client bundle
// and let anyone mint call tokens on the account.
const { RtcTokenBuilder, RtcRole } = require('agora-token');

// Matches the room-code shape this app generates (e.g. MEET-4820) — keeps this endpoint from
// doubling as an open token mint for arbitrary channel names.
const CHANNEL_NAME_PATTERN = /^[A-Z0-9-]{3,32}$/;
const TOKEN_TTL_SECONDS = 3600;

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ success: false, error: 'Method not allowed' }) };
  }

  const appId = process.env.AGORA_APP_ID;
  const appCertificate = process.env.AGORA_APP_CERTIFICATE;
  if (!appId || !appCertificate) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ success: false, error: 'Agora credentials are not configured on the server' }),
    };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ success: false, error: 'Invalid JSON body' }) };
  }

  const { channelName, uid } = payload;
  if (!channelName || typeof channelName !== 'string' || !CHANNEL_NAME_PATTERN.test(channelName)) {
    return { statusCode: 400, headers, body: JSON.stringify({ success: false, error: 'Invalid channelName' }) };
  }

  const numericUid = Number(uid);
  if (!Number.isInteger(numericUid) || numericUid < 0) {
    return { statusCode: 400, headers, body: JSON.stringify({ success: false, error: 'uid must be a non-negative integer' }) };
  }

  try {
    const token = RtcTokenBuilder.buildTokenWithUid(
      appId,
      appCertificate,
      channelName,
      numericUid,
      RtcRole.PUBLISHER,
      TOKEN_TTL_SECONDS,
      TOKEN_TTL_SECONDS
    );

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        token,
        appId,
        uid: numericUid,
        channelName,
        expiresInSeconds: TOKEN_TTL_SECONDS,
      }),
    };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ success: false, error: err.message || 'Failed to generate token' }) };
  }
};

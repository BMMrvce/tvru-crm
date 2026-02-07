const http = require('http');
const https = require('https');

const PORT = 3001;

const server = http.createServer((req, res) => {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'POST' && req.url === '/send-email') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        const { provider, apiKey, emailBody } = payload;

        if (!provider || !apiKey || !emailBody) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Missing required fields: provider, apiKey, emailBody' }));
          return;
        }

        let hostname, path;
        if (provider === 'sendgrid') {
          hostname = 'api.sendgrid.com';
          path = '/v3/mail/send';
        } else if (provider === 'resend') {
          hostname = 'api.resend.com';
          path = '/emails';
        } else {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Unknown provider: ' + provider }));
          return;
        }

        const postData = JSON.stringify(emailBody);
        const options = {
          hostname,
          port: 443,
          path,
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + apiKey,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData),
          },
        };

        const apiReq = https.request(options, (apiRes) => {
          let responseBody = '';
          apiRes.on('data', chunk => { responseBody += chunk; });
          apiRes.on('end', () => {
            const timestamp = new Date().toISOString();
            const to = emailBody.personalizations
              ? emailBody.personalizations[0]?.to[0]?.email
              : emailBody.to?.[0];
            console.log(`[${timestamp}] ${provider.toUpperCase()} → ${to} → HTTP ${apiRes.statusCode}`);
            if (apiRes.statusCode >= 400) {
              console.log(`  Error: ${responseBody}`);
            }
            res.writeHead(apiRes.statusCode, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              status: apiRes.statusCode,
              ok: apiRes.statusCode >= 200 && apiRes.statusCode < 300,
              response: responseBody || 'OK',
            }));
          });
        });

        apiReq.on('error', (err) => {
          console.error('API request error:', err.message);
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Proxy error: ' + err.message }));
        });

        apiReq.write(postData);
        apiReq.end();

      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON: ' + e.message }));
      }
    });
  } else {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found. Use POST /send-email' }));
  }
});

server.listen(PORT, () => {
  console.log('');
  console.log('  ╔══════════════════════════════════════════╗');
  console.log('  ║   📧 Email Proxy Server Running          ║');
  console.log(`  ║   http://localhost:${PORT}/send-email       ║`);
  console.log('  ║                                          ║');
  console.log('  ║   Forwards requests to:                  ║');
  console.log('  ║   • SendGrid (api.sendgrid.com)          ║');
  console.log('  ║   • Resend   (api.resend.com)            ║');
  console.log('  ╚══════════════════════════════════════════╝');
  console.log('');
});

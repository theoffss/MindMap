const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 5010;
const DIST_DIR = path.join(__dirname, 'dist');

const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

// Security headers applied to every response
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '0',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'"
};

function setSecurityHeaders(res) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(key, value);
  }
}

const server = http.createServer((req, res) => {
  setSecurityHeaders(res);

  // Extract path without query parameters
  const urlPath = req.url.split('?')[0];
  let decodedUrl;
  try {
    decodedUrl = decodeURIComponent(urlPath);
  } catch (e) {
    res.statusCode = 400;
    res.end('Bad Request');
    return;
  }

  // A null byte makes fs.readFile throw synchronously, which would crash the whole process
  if (decodedUrl.includes('\0')) {
    res.statusCode = 400;
    res.end('Bad Request');
    return;
  }

  let filePath = path.join(DIST_DIR, decodedUrl === '/' ? 'index.html' : decodedUrl);

  // Prevent directory traversal: compare with the trailing separator, otherwise a sibling
  // directory whose name starts with "dist" (e.g. "dist-ssr") would pass the check
  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  const ext = path.extname(filePath);
  let contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT' || err.code === 'EISDIR') {
        // SPA Routing fallback
        fs.readFile(path.join(DIST_DIR, 'index.html'), (errIndex, contentIndex) => {
          if (errIndex) {
            res.statusCode = 500;
            res.end('Internal Server Error');
          } else {
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(contentIndex, 'utf-8');
          }
        });
      } else {
        console.error('File read error:', err.code, filePath);
        res.statusCode = 500;
        res.end('Internal Server Error');
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server is running on port ${PORT}`);
});

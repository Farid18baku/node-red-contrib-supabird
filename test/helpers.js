'use strict'
const http = require('http')

// A fake SupaBird API: records requests, answers from a handler list.
function startFakeApi (handler) {
  const calls = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', c => { body += c })
    req.on('end', () => {
      const call = { method: req.method, url: req.url, headers: req.headers, body: body ? JSON.parse(body) : undefined }
      calls.push(call)
      const out = handler(call, calls.length)
      res.writeHead(out.status || 200, Object.assign({ 'Content-Type': 'application/json' }, out.headers))
      res.end(JSON.stringify(out.body))
    })
  })
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({
    calls,
    url: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise(r => server.close(r))
  })))
}

module.exports = { startFakeApi }

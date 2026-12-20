'use strict'

// Runs one node action and reports the result the Node-RED way.
function handle (node, RED, done, fn) {
  return async function (msg, send, finish) {
    node.status({ fill: 'blue', shape: 'dot', text: 'working' })
    try {
      const out = await fn(msg)
      node.status({ fill: 'green', shape: 'dot', text: out.status || 'done' })
      msg.payload = out.payload
      send(msg)
      finish()
    } catch (err) {
      node.status({ fill: 'red', shape: 'ring', text: (err.code || 'error').toString().slice(0, 30) })
      if (err.status) msg.statusCode = err.status
      finish(err)
    }
  }
}

// Value from the editor field, or from msg when the field is empty.
function pick (msg, configured, msgProp) {
  if (configured !== undefined && configured !== null && configured !== '') return configured
  return msg[msgProp]
}

function splitList (v) {
  if (Array.isArray(v)) return v.map(String).map(s => s.trim()).filter(Boolean)
  if (typeof v === 'string') return v.split(',').map(s => s.trim()).filter(Boolean)
  return []
}

module.exports = { handle, pick, splitList }

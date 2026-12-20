'use strict'
const { SupaBirdClient } = require('../lib/client')

module.exports = function (RED) {
  function SupaBirdConfigNode (config) {
    RED.nodes.createNode(this, config)
    this.baseUrl = config.baseUrl || ''
    const apiKey = this.credentials && this.credentials.apiKey
    this.client = new SupaBirdClient(apiKey, { baseUrl: this.baseUrl || undefined })
  }
  RED.nodes.registerType('supabird-config', SupaBirdConfigNode, {
    credentials: { apiKey: { type: 'password' } }
  })

  // Lets the editor's "Test connection" button call GET /v1/me with the key typed in the dialog.
  RED.httpAdmin.post('/supabird/test', RED.auth.needsPermission('supabird-config.write'), async function (req, res) {
    try {
      let key = req.body && req.body.apiKey
      const id = req.body && req.body.id
      if ((!key || key === '__PWRD__') && id) {
        const existing = RED.nodes.getNode(id)
        key = existing && existing.credentials && existing.credentials.apiKey
      }
      const client = new SupaBirdClient(key, { baseUrl: (req.body && req.body.baseUrl) || undefined })
      const me = await client.me()
      res.json({ ok: true, name: me.name, x_username: me.x_username, plan: me.plan, social_sets_count: me.social_sets_count })
    } catch (err) {
      res.json({ ok: false, error: err.message })
    }
  })
}

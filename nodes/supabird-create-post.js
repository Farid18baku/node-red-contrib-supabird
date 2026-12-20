'use strict'
const { handle, pick, splitList } = require('../lib/common')

const NETWORKS = ['x', 'linkedin', 'threads', 'bluesky', 'instagram', 'tiktok', 'facebook']

module.exports = function (RED) {
  function SupaBirdCreatePostNode (config) {
    RED.nodes.createNode(this, config)
    const node = this
    const account = RED.nodes.getNode(config.account)
    if (!account) { node.status({ fill: 'red', shape: 'ring', text: 'no account' }); return }

    node.on('input', handle(node, RED, null, async (msg) => {
      const text = RED.util.evaluateNodeProperty(config.text || 'payload', config.textType || 'msg', node, msg)
      const mode = pick(msg, config.mode, 'mode') || 'draft'
      const thread = msg.thread
      if ((typeof text !== 'string' || !text.trim()) && !Array.isArray(thread)) {
        throw Object.assign(new Error('No post text. Set the text field or send a string in the property it points to.'), { code: 'no_text' })
      }

      const body = {}
      if (Array.isArray(thread)) body.thread = thread.map(String)
      else body.text = text

      const networks = splitList(pick(msg, config.networks, 'networks'))
      const bad = networks.filter(n => n !== 'all' && !NETWORKS.includes(n))
      if (bad.length) throw Object.assign(new Error('Unknown network: ' + bad.join(', ')), { code: 'invalid_network' })
      if (networks.length) body.networks = networks

      const set = pick(msg, config.socialSet, 'social_set')
      if (set) body.social_set = set
      if (Array.isArray(msg.media_urls) && msg.media_urls.length) body.media_urls = msg.media_urls.map(String)
      if (msg.platform_texts && typeof msg.platform_texts === 'object') body.platform_texts = msg.platform_texts

      if (mode === 'draft') {
        const draft = await account.client.createDraft(body)
        return { payload: draft, status: 'draft saved' }
      }
      if (mode === 'next_slot') {
        body.next_slot = true
      } else if (mode === 'schedule') {
        const when = RED.util.evaluateNodeProperty(config.scheduledAt || 'scheduled_at', config.scheduledAtType || 'msg', node, msg)
        if (!when) throw Object.assign(new Error('No schedule time. Send an ISO 8601 date-time in the property the time field points to.'), { code: 'no_time' })
        const iso = new Date(when)
        if (isNaN(iso.getTime())) throw Object.assign(new Error('Schedule time is not a valid date: ' + when), { code: 'invalid_time' })
        body.scheduled_at = iso.toISOString()
      } else {
        throw Object.assign(new Error('Unknown mode: ' + mode), { code: 'invalid_mode' })
      }
      const post = await account.client.createPost(body)
      return { payload: post, status: 'scheduled' }
    }))
  }
  RED.nodes.registerType('supabird-create-post', SupaBirdCreatePostNode)
}

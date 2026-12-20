'use strict'
const { handle, pick } = require('../lib/common')

module.exports = function (RED) {
  function SupaBirdListPostsNode (config) {
    RED.nodes.createNode(this, config)
    const node = this
    const account = RED.nodes.getNode(config.account)
    if (!account) { node.status({ fill: 'red', shape: 'ring', text: 'no account' }); return }

    node.on('input', handle(node, RED, null, async (msg) => {
      const kind = pick(msg, config.kind, 'kind') || 'scheduled'
      const limit = Number(pick(msg, config.limit, 'limit')) || 20
      const set = pick(msg, config.socialSet, 'social_set')
      const query = { limit, social_set: set, cursor: msg.cursor }
      if (kind === 'saved' && msg.source) query.source = msg.source
      const page = await account.client.list(kind, query)
      msg.has_more = page.has_more
      msg.next_cursor = page.next_cursor
      const items = page.data || []
      return { payload: items, status: items.length + ' ' + kind }
    }))
  }
  RED.nodes.registerType('supabird-list-posts', SupaBirdListPostsNode)
}

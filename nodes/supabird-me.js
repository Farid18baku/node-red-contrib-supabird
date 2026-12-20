'use strict'
const { handle } = require('../lib/common')

module.exports = function (RED) {
  function SupaBirdMeNode (config) {
    RED.nodes.createNode(this, config)
    const node = this
    const account = RED.nodes.getNode(config.account)
    if (!account) { node.status({ fill: 'red', shape: 'ring', text: 'no account' }); return }
    node.on('input', handle(node, RED, null, async () => {
      const me = await account.client.me()
      return { payload: me, status: me.name }
    }))
  }
  RED.nodes.registerType('supabird-me', SupaBirdMeNode)
}

'use strict'
const { handle, pick, splitList } = require('../lib/common')

module.exports = function (RED) {
  function SupaBirdGenerateIdeasNode (config) {
    RED.nodes.createNode(this, config)
    const node = this
    const account = RED.nodes.getNode(config.account)
    if (!account) { node.status({ fill: 'red', shape: 'ring', text: 'no account' }); return }
    const pollOptions = { intervalMs: Number(config.pollSeconds || 4) * 1000, timeoutMs: Number(config.timeoutSeconds || 300) * 1000 }

    node.on('input', handle(node, RED, null, async (msg) => {
      const body = { writing_style: pick(msg, config.writingStyle, 'writing_style') || 'myStyle', idea_source: 'user' }
      const creators = splitList(pick(msg, config.creators, 'creators')).map(c => c.replace(/^@/, ''))
      if (creators.length) {
        body.creators = creators
        body.idea_source = 'creator'
      }
      const count = Number(pick(msg, config.numberOfPosts, 'number_of_posts'))
      if (count) body.number_of_posts = count
      const instructions = pick(msg, config.instructions, 'instructions')
      if (instructions) body.instructions = String(instructions)
      const set = pick(msg, config.socialSet, 'social_set')
      if (set) body.social_set = set
      if (Array.isArray(msg.inspiration_posts)) body.inspiration_posts = msg.inspiration_posts

      const job = await account.client.generateIdeas(body, pollOptions)
      msg.job_id = job.id || job.job_id
      return { payload: job.posts || [], status: (job.posts || []).length + ' ideas' }
    }))
  }
  RED.nodes.registerType('supabird-generate-ideas', SupaBirdGenerateIdeasNode)
}

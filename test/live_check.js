'use strict'
// Live check against the real SupaBird API with the integrations test key (read from the secrets file, never printed).
// Never posts: schedules one post ~300 days out, deletes it at once and confirms it's gone from /v1/posts/scheduled.
const fs = require('fs')
const path = require('path')
const { SupaBirdClient } = require('../lib/client')

const keyFile = process.env.SUPABIRD_KEY_FILE || path.resolve(__dirname, '../../../_shared/secrets/supabird-test-api-key.txt')
const client = new SupaBirdClient(fs.readFileSync(keyFile, 'utf8').trim())
const results = []
const check = (name, ok, extra) => { results.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' - ' + extra : '')) }

async function main () {
  const me = await client.me()
  check('me', !!me.name && me.auth.type === 'api_key', me.name + ' @' + me.x_username + ' ' + me.plan)

  for (const kind of ['scheduled', 'published', 'drafts', 'saved']) {
    const page = await client.list(kind, { limit: 3 })
    check('list ' + kind, Array.isArray(page.data) && 'has_more' in page, page.data.length + ' items')
  }

  const draft = await client.createDraft({ text: 'Node-RED integration test draft, not for posting.' })
  check('create draft', !!draft.id, draft.id)
  const drafts = await client.list('drafts', { limit: 5 })
  check('draft shows in list', drafts.data.some(d => d.id === draft.id))

  const when = new Date(Date.now() + 300 * 24 * 3600 * 1000).toISOString()
  const post = await client.createPost({ text: 'Node-RED integration test, not for posting.', scheduled_at: when })
  check('schedule post 300 days out', post.status === 'scheduled', post.id + ' ' + post.scheduled_at)
  const del = await client.deletePost(post.id)
  check('unschedule', true, JSON.stringify(del).slice(0, 80))
  const sched = await client.list('scheduled', { limit: 100 })
  check('test post gone from /v1/posts/scheduled', !sched.data.some(p => p.id === post.id), sched.data.length + ' scheduled left')

  // The test account has too few posts for "my style" ideas; "creators" style needs none.
  const job = await client.generateIdeas({ writing_style: 'creators', idea_source: 'creator', creators: ['paulg'], number_of_posts: 5 }, { intervalMs: 5000 }).catch(e => e)
  if (job instanceof Error) check('generate ideas (job polled)', false, job.message)
  else check('generate ideas (job polled)', job.status === 'completed' && (job.posts || []).length > 0, (job.posts || []).length + ' ideas')

  process.exit(results.every(r => r.ok) ? 0 : 1)
}
main().catch(e => { console.log('FAIL ' + e.message); process.exit(1) })

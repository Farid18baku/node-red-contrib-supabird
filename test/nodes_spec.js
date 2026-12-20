'use strict'
const helper = require('node-red-node-test-helper')
const should = require('should')
const { startFakeApi } = require('./helpers')

helper.init(require.resolve('node-red'))

const configNode = require('../nodes/supabird-config.js')
const me = require('../nodes/supabird-me.js')
const createPost = require('../nodes/supabird-create-post.js')
const ideas = require('../nodes/supabird-generate-ideas.js')
const list = require('../nodes/supabird-list-posts.js')
const catchNode = require('@node-red/nodes/core/common/25-catch.js')
const all = [catchNode, configNode, me, createPost, ideas, list]

describe('supabird nodes', function () {
  let api
  afterEach(async function () {
    await helper.unload()
    if (api) await api.close()
    api = null
  })
  beforeEach(function (done) { helper.startServer(done) })
  afterEach(function (done) { helper.stopServer(done) })

  function flow (nodeDef, extra) {
    return [
      { id: 'cfg', type: 'supabird-config', baseUrl: api.url },
      Object.assign({ id: 'n1', account: 'cfg', wires: [['out']] }, nodeDef),
      { id: 'out', type: 'helper' },
      { id: 'c1', type: 'catch', wires: [['err']] },
      { id: 'err', type: 'helper' }
    ].concat(extra || [])
  }
  const creds = { cfg: { apiKey: 'sb_live_testkey' } }

  it('me: calls GET /v1/me with the bearer key', async function () {
    api = await startFakeApi(() => ({ body: { name: 'Mikey', x_username: 'mike', plan: 'pro' } }))
    await helper.load(all, flow({ type: 'supabird-me' }), creds)
    const out = helper.getNode('out')
    const got = new Promise(resolve => out.on('input', resolve))
    helper.getNode('n1').receive({ payload: 1 })
    const msg = await got
    msg.payload.name.should.equal('Mikey')
    api.calls[0].method.should.equal('GET')
    api.calls[0].url.should.equal('/v1/me')
    api.calls[0].headers.authorization.should.equal('Bearer sb_live_testkey')
  })

  it('create post: draft mode posts to /v1/drafts and never to /v1/posts', async function () {
    api = await startFakeApi(() => ({ status: 201, body: { id: 'd1', content: 'hi' } }))
    await helper.load(all, flow({ type: 'supabird-create-post', mode: 'draft', text: 'payload', textType: 'msg', networks: 'x, linkedin' }), creds)
    const got = new Promise(resolve => helper.getNode('out').on('input', resolve))
    helper.getNode('n1').receive({ payload: 'hello world' })
    const msg = await got
    msg.payload.id.should.equal('d1')
    api.calls.should.have.length(1)
    api.calls[0].url.should.equal('/v1/drafts')
    api.calls[0].body.should.eql({ text: 'hello world', networks: ['x', 'linkedin'] })
  })

  it('create post: schedule mode sends scheduled_at as ISO', async function () {
    api = await startFakeApi(() => ({ status: 201, body: { id: 'p1', status: 'scheduled' } }))
    await helper.load(all, flow({ type: 'supabird-create-post', mode: 'schedule', text: 'payload', textType: 'msg', scheduledAt: 'scheduled_at', scheduledAtType: 'msg' }), creds)
    const got = new Promise(resolve => helper.getNode('out').on('input', resolve))
    helper.getNode('n1').receive({ payload: 'later', scheduled_at: '2027-12-01T10:00:00Z' })
    await got
    api.calls[0].url.should.equal('/v1/posts')
    api.calls[0].body.should.eql({ text: 'later', scheduled_at: '2027-12-01T10:00:00.000Z' })
  })

  it('create post: next_slot mode, and a 202 is followed to the job result', async function () {
    api = await startFakeApi((call) => {
      if (call.method === 'POST') return { status: 202, body: { job_id: 'j1' } }
      return { body: { id: 'j1', status: 'completed', http_status: 201, result: { id: 'p9' } } }
    })
    await helper.load(all, flow({ type: 'supabird-create-post', mode: 'next_slot', text: 'payload', textType: 'msg' }), creds)
    const got = new Promise(resolve => helper.getNode('out').on('input', resolve))
    helper.getNode('n1').receive({ payload: 'slot me' })
    const msg = await got
    api.calls[0].body.should.eql({ text: 'slot me', next_slot: true })
    api.calls[1].url.should.equal('/v1/jobs/j1')
    msg.payload.result.id.should.equal('p9')
  })

  it('create post: errors without text, a time or a valid network are catchable and make no API call', async function () {
    api = await startFakeApi(() => ({ body: {} }))
    await helper.load(all, flow({ type: 'supabird-create-post', mode: 'schedule', text: 'payload', textType: 'msg', scheduledAt: 'scheduled_at', scheduledAtType: 'msg' }), creds)
    const errs = []
    helper.getNode('err').on('input', m => errs.push(m.error.message))
    const n = helper.getNode('n1')
    n.receive({ payload: '' })
    n.receive({ payload: 'x' })
    n.receive({ payload: 'x', scheduled_at: 'not a date' })
    n.receive({ payload: 'x', scheduled_at: '2027-01-01T00:00:00Z', networks: 'myspace' })
    await new Promise(r => setTimeout(r, 300))
    errs.should.have.length(4)
    errs[0].should.match(/No post text/)
    errs[1].should.match(/No schedule time/)
    errs[2].should.match(/not a valid date/)
    errs[3].should.match(/Unknown network/)
    api.calls.should.have.length(0)
  })

  it('create post: API error is reported with code and statusCode', async function () {
    api = await startFakeApi(() => ({ status: 402, body: { error: 'plan_required', message: 'Pro or trial needed' } }))
    await helper.load(all, flow({ type: 'supabird-create-post', mode: 'draft', text: 'payload', textType: 'msg' }), creds)
    const got = new Promise(resolve => helper.getNode('err').on('input', resolve))
    helper.getNode('n1').receive({ payload: 'hi' })
    const msg = await got
    msg.error.message.should.match(/plan_required/)
    msg.statusCode.should.equal(402)
  })

  it('generate ideas: starts the job and polls until completed', async function () {
    let polls = 0
    api = await startFakeApi((call) => {
      if (call.method === 'POST') return { status: 202, body: { job_id: 'jj' } }
      polls++
      return polls < 2 ? { body: { id: 'jj', status: 'running' } } : { body: { id: 'jj', status: 'completed', posts: [{ id: 'a', content: 'idea one' }] } }
    })
    await helper.load(all, flow({ type: 'supabird-generate-ideas', writingStyle: 'myStyle', numberOfPosts: 5, pollSeconds: 0.05 }), creds)
    const got = new Promise(resolve => helper.getNode('out').on('input', resolve))
    helper.getNode('n1').receive({ payload: 1 })
    const msg = await got
    msg.payload.should.eql([{ id: 'a', content: 'idea one' }])
    api.calls[0].url.should.equal('/v1/ideas')
    api.calls[0].body.should.eql({ writing_style: 'myStyle', idea_source: 'user', number_of_posts: 5 })
    polls.should.equal(2)
  })

  it('generate ideas: a failed job is an error', async function () {
    api = await startFakeApi((call) => call.method === 'POST' ? { status: 202, body: { job_id: 'jj' } } : { body: { id: 'jj', status: 'failed', error: 'too few posts' } })
    await helper.load(all, flow({ type: 'supabird-generate-ideas', pollSeconds: 0.05 }), creds)
    const got = new Promise(resolve => helper.getNode('err').on('input', resolve))
    helper.getNode('n1').receive({ payload: 1 })
    const msg = await got
    msg.error.message.should.match(/too few posts/)
  })

  it('list posts: picks the endpoint per kind and passes limit, set and cursor', async function () {
    api = await startFakeApi(() => ({ body: { data: [{ id: '1' }], has_more: true, next_cursor: 'c2' } }))
    await helper.load(all, flow({ type: 'supabird-list-posts', kind: 'drafts', limit: 5, socialSet: 'brand' }), creds)
    const got = new Promise(resolve => helper.getNode('out').on('input', resolve))
    helper.getNode('n1').receive({ cursor: 'c1' })
    const msg = await got
    msg.payload.should.eql([{ id: '1' }])
    msg.next_cursor.should.equal('c2')
    msg.has_more.should.equal(true)
    api.calls[0].url.should.equal('/v1/drafts?limit=5&social_set=brand&cursor=c1')
  })

  it('list posts: kind can come from msg, and 429 on a read is retried', async function () {
    api = await startFakeApi((call, n) => n === 1 ? { status: 429, headers: { 'Retry-After': '0' }, body: { error: 'rate_limited' } } : { body: { data: [], has_more: false, next_cursor: null } })
    await helper.load(all, flow({ type: 'supabird-list-posts', kind: '' }), creds)
    const got = new Promise(resolve => helper.getNode('out').on('input', resolve))
    helper.getNode('n1').receive({ kind: 'published' })
    await got
    api.calls.should.have.length(2)
    api.calls[1].url.should.startWith('/v1/posts/published')
  })

  it('writes are never retried after 429', async function () {
    api = await startFakeApi(() => ({ status: 429, headers: { 'Retry-After': '0' }, body: { error: 'rate_limited', message: 'slow' } }))
    await helper.load(all, flow({ type: 'supabird-create-post', mode: 'draft', text: 'payload', textType: 'msg' }), creds)
    const got = new Promise(resolve => helper.getNode('err').on('input', resolve))
    helper.getNode('n1').receive({ payload: 'hi' })
    await got
    api.calls.should.have.length(1)
  })

  it('a missing key is a clear error', async function () {
    api = await startFakeApi(() => ({ body: {} }))
    await helper.load(all, flow({ type: 'supabird-me' }), {})
    const got = new Promise(resolve => helper.getNode('err').on('input', resolve))
    helper.getNode('n1').receive({})
    const msg = await got
    msg.error.message.should.match(/No SupaBird API key/)
    api.calls.should.have.length(0)
  })
})

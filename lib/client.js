'use strict'

const DEFAULT_BASE_URL = 'https://api.supabird.io'

class SupaBirdError extends Error {
  constructor (status, body, retryAfter) {
    const code = body && body.error ? body.error : 'http_' + status
    const message = body && body.message ? body.message : 'SupaBird API answered ' + status
    super(code + ': ' + message)
    this.name = 'SupaBirdError'
    this.status = status
    this.code = code
    this.body = body
    this.retryAfter = retryAfter
  }
}

function sleep (ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

class SupaBirdClient {
  constructor (apiKey, options) {
    options = options || {}
    this.apiKey = apiKey
    this.baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '')
    this.fetch = options.fetch || globalThis.fetch
    this.maxRetries = options.maxRetries === undefined ? 2 : options.maxRetries
  }

  async request (method, path, opts) {
    opts = opts || {}
    if (!this.apiKey) {
      throw new SupaBirdError(401, { error: 'missing_credentials', message: 'No SupaBird API key is set on the config node.' })
    }
    let url = this.baseUrl + path
    if (opts.query) {
      const qs = new URLSearchParams()
      for (const [k, v] of Object.entries(opts.query)) {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
      }
      const s = qs.toString()
      if (s) url += '?' + s
    }
    const init = {
      method,
      headers: {
        Authorization: 'Bearer ' + this.apiKey,
        Accept: 'application/json',
        'User-Agent': 'node-red-contrib-supabird'
      }
    }
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(opts.body)
    }
    // Only reads are retried after a 429: a retried write could duplicate a post (the API has no idempotency key).
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetch(url, init)
      const text = await res.text()
      let data = null
      if (text) {
        try { data = JSON.parse(text) } catch (e) { data = { message: text.slice(0, 200) } }
      }
      if (res.ok) return { status: res.status, data }
      const retryAfter = Number(res.headers.get('retry-after')) || 0
      if (res.status === 429 && method === 'GET' && attempt < this.maxRetries) {
        await sleep(Math.min(retryAfter || 2, 30) * 1000)
        continue
      }
      throw new SupaBirdError(res.status, data, retryAfter)
    }
  }

  me () { return this.request('GET', '/v1/me').then(r => r.data) }

  createDraft (body) { return this.request('POST', '/v1/drafts', { body }).then(r => r.data) }

  // Returns the post, or follows a 202 job until it completes.
  async createPost (body, pollOptions) {
    const r = await this.request('POST', '/v1/posts', { body })
    return r.status === 202 ? this.waitForJob(r.data.job_id, pollOptions) : r.data
  }

  async generateIdeas (body, pollOptions) {
    const r = await this.request('POST', '/v1/ideas', { body })
    return this.waitForJob(r.data.job_id, pollOptions)
  }

  getJob (id) { return this.request('GET', '/v1/jobs/' + encodeURIComponent(id)).then(r => r.data) }

  async waitForJob (jobId, opts) {
    opts = opts || {}
    const intervalMs = opts.intervalMs || 4000
    const timeoutMs = opts.timeoutMs || 5 * 60 * 1000
    const started = Date.now()
    for (;;) {
      const job = await this.getJob(jobId)
      if (job.status !== 'running') {
        if (job.status === 'failed') {
          throw new SupaBirdError(job.http_status || 500, { error: 'job_failed', message: job.error || 'The SupaBird job failed.' })
        }
        return job
      }
      if (Date.now() - started > timeoutMs) {
        throw new SupaBirdError(504, { error: 'job_timeout', message: 'The SupaBird job ' + jobId + ' was still running after ' + Math.round(timeoutMs / 1000) + ' s.' })
      }
      await sleep(intervalMs)
    }
  }

  list (kind, query) {
    const paths = {
      scheduled: '/v1/posts/scheduled',
      published: '/v1/posts/published',
      drafts: '/v1/drafts',
      saved: '/v1/saved-posts'
    }
    if (!paths[kind]) throw new Error('Unknown list kind: ' + kind)
    return this.request('GET', paths[kind], { query }).then(r => r.data)
  }

  deletePost (id) { return this.request('DELETE', '/v1/posts/' + encodeURIComponent(id)).then(r => r.data) }
}

module.exports = { SupaBirdClient, SupaBirdError, DEFAULT_BASE_URL }

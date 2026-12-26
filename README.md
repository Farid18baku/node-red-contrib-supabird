# @supabird/node-red-contrib-supabird

[Node-RED](https://nodered.org) nodes for [SupaBird](https://supabird.io), your social media growth agent. Save drafts, schedule posts, generate post ideas and list your posts from any flow, through the SupaBird REST API.

## You need

- A SupaBird account. SupaBird is a paid app with a free trial; there is no free plan. Without a plan or trial the API answers `402 plan_required`. Sign up at https://supabird.io.
- A SupaBird API key: in the SupaBird app open **Profile → API & Apps** and create a key (it starts with `sb_live_`, and is shown once).
- Node-RED 3.0 or newer, Node.js 18 or newer.

## Install

In Node-RED: **Menu → Manage palette → Install**, search for `supabird`. Or from the Node-RED user directory (usually `~/.node-red`):

```
npm install @supabird/node-red-contrib-supabird
```

Restart Node-RED. The nodes appear in the **SupaBird** palette category.

## Nodes

| Node | What it does | API |
| --- | --- | --- |
| **supabird-config** | Holds the API key (in Node-RED's encrypted credentials, never exported with the flow) and has a *Test connection* button | `GET /v1/me` |
| **me** | Returns the account behind the key | `GET /v1/me` |
| **create post** | Saves a draft, schedules a post for a date and time, or adds it to your next free posting slot. Text, networks, social set, threads, image URLs and per-network text | `POST /v1/drafts`, `POST /v1/posts` |
| **generate ideas** | Asks SupaBird for post ideas, waits for the background job and outputs the ideas | `POST /v1/ideas`, `GET /v1/jobs/{id}` |
| **list posts** | Lists scheduled posts, published posts, drafts, or saved ideas and posts, newest first, with paging | `GET /v1/posts/scheduled`, `/posts/published`, `/drafts`, `/saved-posts` |

The *create post* node never publishes immediately: a draft stays in your SupaBird Drafts, and a scheduled post goes out at the time you chose. Networks you can name: `x`, `linkedin`, `threads`, `bluesky`, `instagram`, `tiktok`, `facebook`, or `all`.

## Quick start

1. Add a **supabird-config** node (any SupaBird node → pencil icon next to *Account*), paste your key and press **Test connection**.
2. Import the example flow: **Menu → Import → Examples → @supabird/node-red-contrib-supabird → drafts-and-ideas**, or `examples/drafts-and-ideas.json`.
3. Select the config node in each SupaBird node and deploy.

The example has injects that check the connection, save a draft, list your drafts and generate five ideas.

## Messages

`create post` reads the text from `msg.payload` (change the property in the editor) and accepts `msg.scheduled_at` (ISO 8601, in the future, at most a year ahead), `msg.networks`, `msg.social_set`, `msg.thread` (array of strings), `msg.media_urls` (array of public image URLs) and `msg.platform_texts`. The node's answer is in `msg.payload`.

`list posts` outputs an array in `msg.payload` and `msg.has_more` / `msg.next_cursor`; send `msg.cursor` for the next page. Every item has a stable `id` and `created_at`, so a flow that runs on a timer can remember the ids it has seen.

Errors are raised as normal node errors (use a **catch** node). `msg.statusCode` holds the HTTP status. Reads are retried after a `429`; writes are not, because the API has no idempotency key and a retry could duplicate a post. The API allows 60 requests a minute and 20 writes a minute per key.

## Limits of this package

- The API has no webhooks, so there is no trigger node. Poll with an inject node and *list posts*.
- It does not post immediately, edit or delete drafts, or upload video. Use SupaBird for those.
- Idea generation costs credits from your SupaBird wallet (one idea is $0.01).

## Develop

```
npm install
npm test            # node-red-node-test-helper against a fake API
npm run validate    # node-red-dev validate (Flow Library scorecard checks)
```

## Links

- SupaBird: https://supabird.io · App: https://x.supabird.io
- API docs: https://api.supabird.io/v1/docs
- Issues: https://github.com/Farid18baku/node-red-contrib-supabird/issues
- Privacy: https://supabird.io/privacy · Terms: https://supabird.io/terms

MIT licence.

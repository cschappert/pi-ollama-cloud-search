# pi-ollama-cloud-search

`web_search` and `web_fetch` tools for the [pi](https://pi.dev) coding agent, talking to
Ollama's cloud web search and fetch APIs directly, with no local Ollama daemon.

Fork of `@ollama/pi-web-search` 0.0.5 (MIT), which is hardcoded to `http://localhost:11434`.

## Tools

| Tool | Cloud endpoint | Local endpoint |
|---|---|---|
| `web_search` | `POST https://ollama.com/api/web_search` | `POST /api/experimental/web_search` |
| `web_fetch` | `POST https://ollama.com/api/web_fetch` | `POST /api/experimental/web_fetch` |

## Authentication

The API key is resolved in this order:

1. pi's auth store for provider `ollama` (what `/login` writes to `~/.pi/agent/auth.json`)
2. `OLLAMA_API_KEY`

Create a key at <https://ollama.com/settings/keys>. For loopback targets the key is optional.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PI_OLLAMA_BASE_URL` | `https://ollama.com` | API base URL. Trailing slashes are stripped. |
| `OLLAMA_API_KEY` | unset | Fallback API key source. |

A loopback base URL (`localhost`, `127.x.x.x`, `::1`) selects the local daemon endpoints
and makes the API key optional. Any other URL uses the cloud endpoints and requires a key.

## Install

```bash
# from the parent directory of this checkout
pi install ./pi-ollama-cloud-search
```

Any path works, for example `pi install /path/to/pi-ollama-cloud-search`.

## Behaviour notes

- `max_results` is passed through unchanged. The cloud endpoint caps it at 10 and returns
  no error for larger values.
- `web_fetch` may return `links: null`; this is reported as zero links.
- Tool names are `web_search` and `web_fetch`, the same as the original package. Remove
  `@ollama/pi-web-search` before installing this fork, otherwise the names collide.

## Attribution

Fork of [`@ollama/pi-web-search`](https://www.npmjs.com/package/@ollama/pi-web-search) 0.0.5,
Copyright (c) 2026 Ollama, MIT licensed. The original is published on npm and has no public
source repository.

Changes from the original:

- Default base URL is `https://ollama.com` instead of `http://localhost:11434`
- Cloud endpoints `/api/web_search` and `/api/web_fetch` instead of `/api/experimental/*`
- Bearer authentication from pi's auth store or `OLLAMA_API_KEY`
- Loopback base URLs fall back to the local daemon paths
- Response parsing tolerates a missing `results` array and `links: null`
- Connection and 401 errors describe the endpoint actually in use

`LICENSE` keeps the original copyright and permission notice, as MIT requires.

## License

MIT. See [LICENSE](LICENSE).

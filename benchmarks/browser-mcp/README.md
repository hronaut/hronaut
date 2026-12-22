# Browser MCP benchmark

Measures what a browser MCP server puts in front of a model, and how long its calls take, when Playwright MCP, Chrome
DevTools MCP and Hronaut do the same tasks on the same local pages.

There is no model in the loop. Each task is a fixed sequence of the server's own tools, and a run counts only when the
last answer proves that the task is done. Every run starts the server and its browser again. So the numbers show the cost of the tools, not how often an agent succeeds.

| Task | Page |
| --- | --- |
| `read` | Read a help page with eight sections |
| `form` | Fill in a checkout form, send it and read the confirmation |
| `table` | Find one of 200 orders, open it and read the confirmation |
| `debug` | Find why a button fails: the exception and the failed response body |

For every server the results hold:

- `definitionTokens`: names, descriptions and argument schemas of all tools, with the server instructions.
- `session`: what the server needs once before the first page, such as creating a Hronaut workspace.
- `sentTokens` and `receivedTokens`: median tokens of the tool calls and of their text answers.
- `milliseconds`: median time spent inside the tool calls, without any model time.

## Run it

You need Node.js 22.18 or later, a Chrome or Chromium, and Hronaut: the installed executable, or a checkout after
`npm ci` and `npm run build:app`. On Linux without a display, put `xvfb-run -a` in front.

```sh
cd benchmarks/browser-mcp
npm ci
node benchmark.ts --hronaut /path/to/hronaut --chrome /path/to/chrome --runs 10
```

Hronaut starts with a fresh temporary profile on port 7990 and does not touch your own. The benchmark passes
`--no-sandbox` to all three browsers so that it also runs in containers; it opens only its own local pages.

## Read the results fairly

- Tokens are counted with the public `o200k_base` tokenizer. Other models count differently, but by about the same
  factor for every server.
- Some clients load tool definitions only when they need them. With such a client, `definitionTokens` matters less.
- Playwright MCP waits after an action until the page settles, at least half a second. That costs time here and saves an
  agent from reading a page too early. Hronaut answers at once and leaves waiting to `browser_wait`.
- Hronaut's default click calls the element directly. Playwright MCP and Chrome DevTools MCP send pointer input, which
  Hronaut does with `native: true`.
- In `table`, Chrome DevTools MCP has to return the whole page, because it has no tool that searches it. An agent that
  writes its own script with `evaluate_script` would receive less.
- Hronaut's default tool set has no console or network tools, so `debug` runs only with the QA tool set.
- We make Hronaut. The task sequences are in [benchmark.ts](benchmark.ts); if one of them is not the shortest way with
  another server, please open an issue.

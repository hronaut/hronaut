# Workspace site access

Hronaut workspaces are unrestricted by default. A person can instead open the trusted workspace editor and choose **Websites → Only these** to constrain every top-level navigation in that isolated workspace. Coding agents and website content can use the resulting policy, but they cannot change it.

## Rule formats

The list starts with the websites the workspace's open tabs show. It is in force once it has a website, and its last one can only be replaced: add another first, or choose **Any**. **Add website** takes an address or a rule, several at once when separated by spaces or commas; `example.com` or a full address stands for its `https://` origin, and a loopback host for its `http://` one. The rules are:

- `https://app.example` allows one exact HTTP(S) origin, including its explicit non-default port when present.
- `*.example.com` allows HTTP or HTTPS subdomains at a real hostname boundary. It does not allow the apex `example.com` or suffix attacks such as `api.example.com.evil.test`.
- `https://*.example.com:8443` constrains a subdomain wildcard to one scheme and port.
- `http://localhost:*` allows any port on that loopback host. Port wildcards are rejected for non-loopback hosts.

Rules cannot contain credentials, paths, queries, fragments, privileged schemes, or ambiguous multiple wildcards. A `*` can only start a subdomain rule or stand for the port of a loopback host, so `http://*.localhost:*` and `https://a.*.example.com` are refused; list each loopback host instead, such as `http://app.localhost:*`. Earlier versions saved rules like these as written, where they never matched a site; a workspace saved with one stops startup with the saved-workspaces notice, which leaves the file and site data as they are. A public observer's origin cannot be a subdomain wildcard. Internationalized hostnames are stored in canonical ASCII form. `about:blank` remains available as a neutral document so a newly created or newly restricted workspace always has a safe page.

## What is enforced

The main process applies the same parsed policy to direct toolbar and MCP navigation, new tabs, HTTP redirects, page links and forms, popups, and back/forward history. Chromium's Back and Forward skip a page that opened the next one by script without the person's activation, so while a page further along is one the workspace may not open, Back and Forward go exactly one page, to the page checked. Such a page may open the next one by script again; the list Back shows still reaches the pages before it that the workspace allows. Changing a workspace to a restricted policy replaces any currently open disallowed top-level page with `about:blank` and clears its title and icon: a page that asks before leaving is replaced without asking, a sleeping tab on a disallowed page wakes on `about:blank` instead of keeping that page to wake to, a tab that is waking up is checked once its page opens, and a navigation still under way to a disallowed site is stopped, leaving the page shown before it when that page is allowed. Pages that are allowed keep loading. The policy survives application restart and workspace archive/restore. A workspace created as a copy of another is never looser than its source when it is created: **Only these** rules chosen for the copy apply when the source allows every site or lists each of those rules too, **Any** keeps the source's rules, and any other rule is refused with a message instead of being replaced. Agent forks always inherit the source's policy. Its Site access can be changed afterwards like any workspace's.

Blocked direct requests return an origin-only error. Page-driven attempts remain on the current page. Hronaut keeps at most 50 local audit entries per workspace with the target origin, decision reason, source, and time; it never stores the denied path, query, fragment, or embedded credential. The log is available only through trusted Hronaut chrome and follows the workspace through archive, restore, and restart.

## Blocking requests to other websites

**Only these** alone limits which pages open: an open page can still load from, and send to, any website. Turn on **Block requests to other websites** under the list to stop that too. Then the workspace's pages, frames, workers and service workers reach only the listed websites and those added under **Also allow requests to**, which takes the same rules. Those extra websites serve requests, such as fonts, scripts or a sign-in frame; the workspace still does not open them as pages.

- Hronaut's main process checks every HTTP and WebSocket request before it is sent, and again for each address a redirect goes on to. A refused request fails with `ERR_BLOCKED_BY_CLIENT`, which agents see in the page's network requests.
- WebRTC and WebTransport do not pass that check. Hronaut adds a `Connection-Allowlist` header to every document, by which Chromium refuses WebRTC altogether and WebTransport to websites that are not listed. The header is a draft standard, and it applies once a page is loaded, so reload pages that were open when you turned the block on. A connection that was already open stays until then.
- **Blocked visits and requests** names each website once, with **Allow** to add it to the list. In a full log, requests never push out a blocked visit.
- A copy of the workspace keeps the block, and its pages can reach no website that the source's pages cannot.
- Each request of such a workspace waits for the main process, so pages can load a little slower. Other workspaces are not affected.

## Security boundary

Without **Block requests to other websites**, Site access is a navigation guard: an allowed page can still fetch resources from other origins, submit background requests, and load subresources and frames.

With it, the limit is held by the browser, not by the operating system. Know what remains:

- A listed website can pass data on to any other, so list only the ones you trust with what the workspace is signed in to.
- Looking up a host name is not a request. A page may still cause DNS lookups of other names.
- A page that a website's service worker makes up by itself has no response of its own to carry the header, so WebRTC can work there.
- Hronaut itself, such as its update check, is not part of the workspace and is not limited by it.

Use operating-system, container, proxy, or network controls when an agent requires transport-level isolation. Review allowed pages and wildcard scope before reusing an authenticated workspace.

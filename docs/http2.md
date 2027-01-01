# Serving Pi Web Desktop over HTTP/2

Over plain HTTP a browser opens at most six connections to one origin, shared by all of its tabs. Pi Web Desktop holds one long-lived event stream per open chat, terminal and watched file. With many of them active at once, other requests (sending a message, opening Settings) wait in the browser until a stream closes.

Pi Web Desktop already lets go of a hidden tab's idle streams after 30 seconds, which is enough for most people. If you keep many active pages open at the same time, serve Pi Web Desktop over HTTP/2: one connection then carries all the streams. Browsers use HTTP/2 only over HTTPS, so this takes a reverse proxy that terminates TLS. Pi Web Desktop itself needs no change.

## Locally, with Caddy

Run `pi-web-desktop` with the default loopback address. Save the following as `Caddyfile` and start Caddy in a second terminal with `caddy run --config Caddyfile`. The [bind directive](https://caddyserver.com/docs/caddyfile/directives/bind) keeps the proxy on the same machine.

```caddyfile
{
    auto_https disable_redirects
}

localhost:8443 {
    bind 127.0.0.1 [::1]
    reverse_proxy 127.0.0.1:30141
}
```

Open <https://localhost:8443>. Your operating system may ask for permission to trust Caddy's local certificate authority (`caddy trust`). Caddy forwards event streams without buffering and keeps the `Host` header, so Pi Web Desktop's host and origin checks accept the requests.

To check, open the browser's developer tools, Network panel, and look at the Protocol column: `h2`.

## Remote access

The web service has no login. Anyone who can reach it can execute commands. Keep Pi Web Desktop bound to `127.0.0.1` and never expose it directly to the internet.

Use [Tailscale Serve with restricted access](#tailscale-serve) or a private HTTPS proxy that authenticates and authorizes requests to every page and API. Add the proxy's hostname to `PI_WEB_DESKTOP_ALLOWED_HOSTS`. TLS protects traffic and the hostname check validates the request's destination. You still need access rules for users and devices.

### Tailscale Serve

Restrict access to the HTTPS endpoint in your tailnet policy before enabling [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve). If needed, [enable HTTPS certificates](https://tailscale.com/kb/1153/enabling-https). Machine names with a certificate appear in a public log.

Start the CLI with your machine's Tailscale hostname in place of `nas.your-tailnet.ts.net`.

```sh
PI_WEB_DESKTOP_ALLOWED_HOSTS=nas.your-tailnet.ts.net pi-web-desktop --no-open --hostname 127.0.0.1 --port 30141
```

In a second terminal run `tailscale serve --bg 30141`. Open `https://nas.your-tailnet.ts.net` on an authorized device and verify that an unauthorized device cannot reach it. You can also use an [SSH tunnel](../README.md#remote-access).

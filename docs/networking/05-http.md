---
id: http
slug: /networking/http
title: HTTP
sidebar_label: 5. HTTP
description: How HTTP works, covering requests and responses, methods, status codes, headers, cookies, connections, HTTP/1.1 vs HTTP/2 vs HTTP/3, caching, CORS, proxies, WebSockets and SSE, Java and Spring Boot clients, security headers, and troubleshooting, with diagrams.
---

# HTTP

The [DNS](./01-dns.md) page turned a name into an IP address. [TCP](./02-tcp.md) opened a reliable connection to it, and [TLS](./04-tls-and-certificates.md) made that connection private. But a connection is just a pipe for bytes. **HTTP** is the language spoken inside that pipe: how a client asks for something and how a server answers. Every REST API, every web page, and most calls between microservices use it.

We will use one picture all the way through: **ordering at a restaurant**.

- You write an **order slip**: what you want to do ("order", "cancel"), which dish, a few **notes** ("no onions", "I pay by card"), and sometimes extra details.
- The kitchen sends back the **dish** with a short **status**: "here you go", "sold out", "you're not allowed in this section", "the kitchen is on fire".
- The waiter **doesn't remember you** between trips. If they need to know who you are, you show your **table token** each time.

That is HTTP. The order slip is the **request**, what you want to do is the **method**, the dish is the **path**, the notes are **headers**, the details are the **body**, the plate that comes back is the **response** with a **status code**, and the table token is a **cookie** or **token**.

:::tip[The one idea]
HTTP is a simple **request and response** protocol. The client sends a request (method, path, headers, maybe a body). The server sends one response (status code, headers, maybe a body). Each request stands **alone**: the server remembers nothing between them unless the client sends something that identifies it. Everything else on this page builds on that.
:::

---

## 1. The map: all the words on one page

Come back to this table whenever a word confuses you. Each one is explained further down.

| Word | Full form - meaning | Restaurant picture |
| --- | --- | --- |
| **HTTP** | HyperText Transfer Protocol - the request and response protocol of the web | The way orders are written and served |
| **HTTPS** | HTTP Secure - HTTP sent inside a TLS connection | Orders passed in a sealed envelope |
| **URL** | Uniform Resource Locator - the full address, such as `https://shop.example.com/orders/42?view=full` | The restaurant, table, and dish |
| **Resource** | The thing a URL points to: an order, a user, a page | A dish |
| **Request** | What the client sends: method, path, headers, optional body | The order slip |
| **Response** | What the server sends back: status, headers, optional body | The plate that comes back |
| **Method** (verb) | What to do with the resource: GET, POST, PUT, PATCH, DELETE | "Bring", "order new", "replace", "change", "cancel" |
| **Status code** | A 3-digit result, such as 200, 404, 503 | "Here you go", "no such dish", "kitchen closed" |
| **Header** | A `Name: value` line of extra information | A note on the slip |
| **Body** (payload) | The main content, such as JSON | The details of the order, or the food itself |
| **Stateless** | The server keeps no memory of earlier requests | The waiter forgets you between trips |
| **Cookie** | A small value the server asks the browser to send back on every request | A table token |
| **Idempotent** | Doing it twice has the same effect as doing it once | "Set my drink to water", not "add one more water" |
| **Keep-alive** | Reusing one connection for many requests | The waiter stays at your table |
| **Multiplexing** | Many requests in flight on one connection at once (HTTP/2 and HTTP/3) | One waiter carrying many orders at the same time |
| **QUIC** | Not an abbreviation now (first "Quick UDP Internet Connections") - the UDP-based transport under HTTP/3 | A faster corridor to the kitchen |
| **Cache** | A stored copy of a response, reused instead of asking again | Dishes ready on the counter |
| **ETag** | Entity Tag - a version label for a response, used to check if it changed | "Is this still today's soup?" |
| **CORS** | Cross-Origin Resource Sharing - the rules for a web page calling another site's API | Ordering from the restaurant next door |
| **Proxy** | A server in the middle that forwards requests | A head waiter passing orders on |
| **WebSocket** | A long-lived, two-way channel started from HTTP | A direct phone line to the kitchen |
| **SSE** | Server-Sent Events - a long-lived one-way stream from server to client | The kitchen calling out updates |
| **REST** | Representational State Transfer - a style of API design using URLs as resources and HTTP methods as actions | House rules for writing orders |

---

## 2. Where HTTP sits

HTTP is the top of a stack. Before the first HTTP byte is sent, the client has already done DNS, opened a connection, and (for HTTPS) finished a TLS handshake.

```mermaid
flowchart TB
    A["1. DNS<br/>shop.example.com → 93.184.215.14"] --> B["2. TCP connection<br/>(or QUIC for HTTP/3)"]
    B --> C["3. TLS handshake<br/>check certificate, agree keys"]
    C --> D["4. HTTP request<br/>GET /orders/42"]
    D --> E["5. HTTP response<br/>200 OK + JSON"]
```

| Layer | Job | Page |
| --- | --- | --- |
| DNS | Find the IP for a name | [DNS](./01-dns.md) |
| TCP or QUIC | Deliver bytes reliably and in order | [TCP](./02-tcp.md), and section 8 here |
| TLS | Encrypt and prove who the server is | [TLS and Certificates](./04-tls-and-certificates.md) |
| **HTTP** | Say what you want and get an answer | This page |

---

## 3. What a request and a response look like

In HTTP/1.1 a request is **plain text**. HTTP/2 and HTTP/3 send the same information in a binary form, but the meaning is identical, so the text form is the best way to learn it.

### The request

```text
POST /orders HTTP/1.1                      ← request line: method, path, version
Host: shop.example.com                     ← headers start here
Content-Type: application/json
Accept: application/json
Authorization: Bearer eyJhbGciOi...
Content-Length: 41
                                           ← one empty line: headers end
{"productId": "p-17", "quantity": 2}       ← body
```

### The response

```text
HTTP/1.1 201 Created                       ← status line: version, code, reason
Content-Type: application/json
Location: /orders/42
Cache-Control: no-store
Content-Length: 52

{"id": 42, "status": "PLACED", "quantity": 2}
```

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: POST /orders + headers + JSON body
    S->>S: Check token, validate, save
    S-->>C: 201 Created, Location: /orders/42
    C->>S: GET /orders/42
    S-->>C: 200 OK + JSON
```

| Part | Request | Response |
| --- | --- | --- |
| First line | Method, path (with query string), version | Version, status code, reason text |
| Headers | Who I am, what I accept, what I am sending | What I am sending back, how to cache it, cookies |
| Empty line | Marks the end of headers | Same |
| Body | Optional: data to create or change | Optional: the resource, or an error description |

The **URL** breaks down like this:

```text
https :// shop.example.com :443 /orders/42 ?view=full #items
  |           |              |       |          |        |
scheme       host           port    path      query   fragment (never sent to the server)
```

---

## 4. Methods: what you want to do

| Method | Meaning | Body? | Safe | Idempotent | Cacheable |
| --- | --- | --- | --- | --- | --- |
| **GET** | Read a resource | No | Yes | Yes | Yes |
| **HEAD** | Like GET, but headers only | No | Yes | Yes | Yes |
| **POST** | Create, or run an action | Yes | No | **No** | Rarely |
| **PUT** | Replace the whole resource at this URL (or create it there) | Yes | No | Yes | No |
| **PATCH** | Change part of a resource | Yes | No | Not by default | No |
| **DELETE** | Remove the resource | Usually no | No | Yes | No |
| **OPTIONS** | Ask what is allowed (used by CORS preflight, section 10) | No | Yes | Yes | No |

Two words in that table matter a lot in interviews:

- **Safe** means the request **doesn't change anything** on the server. Crawlers, caches, and prefetchers may send safe requests freely.
- **Idempotent** means sending it **twice has the same effect as once**. `DELETE /orders/42` twice still leaves order 42 deleted. `POST /orders` twice creates **two** orders.

```mermaid
flowchart TB
    R["Request timed out:<br/>did it arrive?"] --> Q{"Idempotent<br/>method?"}
    Q -->|"Yes: GET,<br/>PUT, DELETE"| Y["Safe to retry"]
    Q -->|"No: POST"| N["Retry may duplicate.<br/>Send an Idempotency-Key<br/>so repeats are ignored"]
```

:::tip[PUT vs PATCH vs POST]
**PUT** `/users/7` with a full user means "make user 7 look exactly like this". **PATCH** `/users/7` with `{"email": "..."}` means "change just the email". **POST** `/users` means "create a new user, you pick the ID". If you can't decide, ask: "would sending this twice be harmless?" If yes, PUT fits.
:::

---

## 5. Status codes: what happened

The **first digit** tells you the class. You can understand any code from its class alone.

| Class | Meaning | Restaurant picture |
| --- | --- | --- |
| **1xx** | Informational: "keep going" | "Order received, cooking" |
| **2xx** | **Success** | "Here you go" |
| **3xx** | **Redirect**: look somewhere else | "That dish moved to the other menu" |
| **4xx** | **Client error**: your request is wrong | "No such dish", "not for you" |
| **5xx** | **Server error**: the server failed | "The kitchen is broken" |

### The ones you will actually use

| Code | Name | Use it when |
| --- | --- | --- |
| **200** | OK | Normal success with a body |
| **201** | Created | POST created something. Add a `Location` header |
| **202** | Accepted | Taken for later processing (async jobs) |
| **204** | No Content | Success with no body, such as DELETE |
| **301 / 308** | Moved Permanently / Permanent Redirect | The URL changed for good. 308 keeps the method and body |
| **302 / 307** | Found / Temporary Redirect | Temporarily elsewhere. 307 keeps the method and body |
| **304** | Not Modified | Your cached copy is still good (section 9) |
| **400** | Bad Request | Malformed request: broken JSON, missing field |
| **401** | Unauthorized | **Not authenticated**: no token, or a bad or expired one |
| **403** | Forbidden | **Authenticated, but not allowed** |
| **404** | Not Found | No such resource (also used to hide resources you may not see) |
| **405** | Method Not Allowed | Wrong method for this URL |
| **409** | Conflict | Clashes with the current state, such as a duplicate |
| **412** | Precondition Failed | `If-Match` version check failed: someone changed it first |
| **413 / 431** | Content Too Large / Request Header Fields Too Large | The body or headers are too big |
| **415** | Unsupported Media Type | Wrong `Content-Type` |
| **422** | Unprocessable Content | Valid JSON, but fails business rules |
| **429** | Too Many Requests | Rate limited. Add `Retry-After` |
| **500** | Internal Server Error | A bug or unexpected failure |
| **502** | Bad Gateway | A proxy got a **bad answer** from the backend (crashed, reset the connection) |
| **503** | Service Unavailable | Overloaded or down for maintenance. Add `Retry-After` |
| **504** | Gateway Timeout | A proxy waited too long for the backend |

:::warning[401 vs 403, and 502 vs 504]
**401** means "I don't know who you are" (log in or refresh the token). **403** means "I know who you are, and the answer is no". And **502** and **504** come from a **proxy or load balancer**, not from your app: 502 means the backend gave a broken answer or closed the connection, 504 means it didn't answer in time.
:::

---

## 6. Headers: the notes on the slip

Headers are `Name: value` lines. Names are **not** case-sensitive (HTTP/2 and HTTP/3 send them in lower case). The ones that matter most:

| Header | Sent in | Meaning |
| --- | --- | --- |
| `Host` | Request | Which site on this server. Required in HTTP/1.1, because one IP hosts many sites |
| `Content-Type` | Both | The format of **this** body: `application/json`, `text/html` |
| `Accept` | Request | Formats the client **wants back** |
| `Content-Length` | Both | Body size in bytes |
| `Transfer-Encoding: chunked` | Both | The body comes in pieces, size not known up front (HTTP/1.1) |
| `Authorization` | Request | Credentials, usually `Bearer` plus a token (see [OAuth](../security/iam/02-oauth.md)) |
| `Cookie` / `Set-Cookie` | Request / Response | Send a cookie / ask the browser to store one |
| `Cache-Control` | Both | How the response may be cached |
| `ETag` / `If-None-Match` | Response / Request | Version label / "only send if it changed" |
| `Location` | Response | Where the new resource is, or where to redirect |
| `Retry-After` | Response | When to try again (with 429 and 503) |
| `User-Agent` | Request | What client software is calling |
| `Accept-Encoding` / `Content-Encoding` | Request / Response | Compression: `gzip`, `br` (Brotli), `zstd` |
| `X-Forwarded-For` / `Forwarded` | Request | Original client IP, added by proxies (section 11) |
| `traceparent` | Request | Trace ID passed between services for distributed tracing |

**Content negotiation** is the client and server agreeing on a format: the client says `Accept: application/json`, and the server answers with `Content-Type: application/json` (or **406 Not Acceptable** if it can't). Same with `Accept-Language` and `Accept-Encoding`.

---

## 7. Stateless: how a server knows who you are

HTTP itself remembers nothing. Request 2 knows nothing about request 1. That makes servers easy to scale (any instance can answer any request), but users still need to stay logged in. Two common answers:

| | Session cookie | Token in a header |
| --- | --- | --- |
| What the client holds | A random session ID in a cookie | A token, often a JWT |
| Where the user data lives | On the server (memory, Redis, database) | Inside the token itself, signed |
| Sent by | The **browser automatically**, on every request to that site | The **app code**, as `Authorization: Bearer ...` |
| Good for | Browser web apps, a BFF | APIs, mobile apps, service-to-service |
| Main risk | CSRF (another site makes the browser send the cookie) | Token theft from JavaScript storage |

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    participant St as Session store
    B->>S: POST /login (user, password)
    S->>St: Save session abc123 → user 7
    S-->>B: 200 OK + Set-Cookie: SID=abc123
    Note over B: Browser stores the cookie
    B->>S: GET /orders + Cookie: SID=abc123
    S->>St: Who is abc123?
    St-->>S: user 7
    S-->>B: 200 OK + user 7's orders
```

### Cookie attributes you should always set

```text
Set-Cookie: SID=abc123; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600
```

| Attribute | Meaning | Why |
| --- | --- | --- |
| `Secure` | Send only over HTTPS | Never leaks over plain HTTP |
| `HttpOnly` | JavaScript can't read it | A cross-site scripting (XSS) bug can't steal it |
| `SameSite=Lax` or `Strict` | Not sent on most requests started by **other** sites | Blocks most CSRF (Cross-Site Request Forgery) |
| `Domain` / `Path` | Which hosts and paths receive it | Keep the scope narrow |
| `Max-Age` / `Expires` | When it expires | No `Max-Age` means it dies when the browser closes |

The [OAuth](../security/iam/02-oauth.md) page's **BFF** (Backend for Frontend) pattern uses exactly this: the browser holds only a `Secure`, `HttpOnly` session cookie, and tokens stay on the server.

---

## 8. Connections and versions: HTTP/1.1, HTTP/2, HTTP/3

### A new connection is expensive

Before the first request, the client pays for a TCP handshake and a TLS handshake. Across an ocean, each round trip can be 100 ms or more.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: TCP SYN
    S-->>C: SYN-ACK
    C->>S: ACK + TLS ClientHello
    S-->>C: TLS ServerHello ... Finished
    C->>S: TLS Finished + GET /orders
    S-->>C: 200 OK
    Note over C,S: 2 round trips of setup before<br/>the first response (TCP + TLS 1.3)
```

That is why everything **reuses connections**:

- **Keep-alive** (default in HTTP/1.1): one connection carries many requests, one after another.
- **Connection pools** in clients (Java HTTP clients, database drivers) keep warm connections ready, so most requests skip the setup entirely.

### HTTP/1.1: one request at a time per connection

On one HTTP/1.1 connection, a second request has to **wait** for the first response to finish. One slow response blocks everything behind it. That is **head-of-line blocking**. Browsers work around it by opening about **6 connections per host**.

### HTTP/2: many requests on one connection

HTTP/2 splits every request and response into small binary **frames**, each tagged with a **stream ID**. Frames from many streams are **interleaved** on one connection, so a slow response no longer blocks others at the HTTP level.

```mermaid
flowchart TB
    subgraph H1["HTTP/1.1: one at a time per connection"]
        direction TB
        A1["Conn 1: req A ... wait ... resp A, then req B"]
        A2["Conn 2: req C ... wait ... resp C"]
    end
    subgraph H2["HTTP/2: many streams on ONE connection"]
        direction TB
        B1["frames: A1 C1 B1 A2 C2 B2 A3 ..."]
        B2["A, B, C all in flight together"]
    end
```

HTTP/2 also **compresses headers** (HPACK), which matters because every request repeats long headers such as cookies and tokens.

But HTTP/2 still runs on **one TCP connection**. If one TCP packet is lost, TCP holds back **all** later bytes until it is resent, so every stream stalls. The blocking moved down from HTTP to TCP.

### HTTP/3: HTTP over QUIC

**HTTP/3** replaces TCP with **QUIC**, which runs on **UDP** and handles reliability **per stream**. A lost packet now delays only the stream it belonged to. [UDP and QUIC](./03-udp-and-quic.md) explains QUIC in depth.

| | HTTP/1.1 (1997) | HTTP/2 (2015) | HTTP/3 (2022) |
| --- | --- | --- | --- |
| Transport | TCP | TCP | **QUIC over UDP** |
| Format | Text | Binary frames | Binary frames |
| Requests per connection | One at a time | **Many at once** | **Many at once** |
| Head-of-line blocking | At HTTP level | At TCP level (one lost packet stalls all streams) | **Only the affected stream** |
| Header compression | None | HPACK | QPACK |
| Encryption | Optional | Optional by spec, always TLS in browsers | **Always** (TLS 1.3 built into QUIC) |
| Setup round trips (new connection) | TCP + TLS | TCP + TLS | **1**, combined. 0 when resuming |
| Survives a network change (Wi-Fi to mobile) | No | No | **Yes**, connection IDs aren't tied to an IP |

How does a client pick a version? For HTTP/2, **ALPN** (Application-Layer Protocol Negotiation) inside the TLS handshake agrees on `h2`. For HTTP/3, the server advertises it with an `Alt-Svc` header or an `HTTPS` DNS record, and the client tries QUIC next time.

:::note[Inside your data centre]
HTTP/2 between services is common (gRPC requires it). HTTP/3 brings most benefit on **lossy, high-latency** networks, such as phones on the move, so it is mostly used at the edge: CDNs and big load balancers speak HTTP/3 to users and HTTP/1.1 or HTTP/2 to your services. **HTTP/2 server push** was dropped by browsers; **103 Early Hints** replaces it.
:::

---

## 9. Caching: don't ask twice

The fastest request is the one you never send. HTTP has caching built in, controlled by response headers.

```mermaid
flowchart TB
    B["Browser cache<br/>(private, one user)"] --> CDN["CDN / shared proxy cache<br/>(many users)"]
    CDN --> APP["Your server"]
```

### Cache-Control: the main switch

| Directive | Meaning |
| --- | --- |
| `max-age=600` | Fresh for 600 seconds. Reuse without asking |
| `s-maxage=600` | Same, but only for **shared** caches like CDNs |
| `no-cache` | You **may** store it, but must **check with the server** before every reuse |
| `no-store` | **Never** store it anywhere. Use for sensitive data |
| `private` | Only the user's browser may store it, not a CDN |
| `public` | Any cache may store it |
| `immutable` | Will never change. Perfect for files with a hash in the name, like `app.3f9a1c.js` |
| `stale-while-revalidate=60` | After expiry, serve the old copy for up to 60 s while fetching a new one in the background |

:::warning[no-cache does not mean "don't cache"]
The name is confusing. `no-cache` means "**check before using**". If you mean "never keep a copy", use `no-store`.
:::

### Revalidation with ETag: "is my copy still good?"

When a cached copy expires, the client doesn't have to download it all again. It asks "has this changed since version X?"

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: GET /products/17
    S-->>C: 200 OK, ETag "v5", max-age=60 + body
    Note over C: 60 s later, the copy is stale
    C->>S: GET /products/17, If-None-Match "v5"
    alt not changed
        S-->>C: 304 Not Modified (no body)
    else changed
        S-->>C: 200 OK, ETag "v6" + new body
    end
```

| Header pair | Based on |
| --- | --- |
| `ETag` → `If-None-Match` | A version label (a hash or version number) |
| `Last-Modified` → `If-Modified-Since` | A timestamp (less precise) |

The same version labels give you **optimistic locking** for writes: send `If-Match: "v5"` with a PUT, and if someone changed it to v6 first, the server answers **412 Precondition Failed** instead of overwriting their change.

`Vary` tells caches which request headers change the response. For example, `Vary: Accept-Encoding` keeps the gzip and Brotli versions separate. Getting `Vary` wrong is how one user's response ends up served to another.

---

## 10. CORS: when a web page calls another site

Browsers follow the **same-origin policy**: JavaScript loaded from one **origin** may not read responses from another origin, unless that other origin allows it. An **origin** is **scheme + host + port**.

| Page origin | Calls | Same origin? |
| --- | --- | --- |
| `https://shop.example.com` | `https://shop.example.com/api` | Yes |
| `https://shop.example.com` | `https://api.example.com` | **No**: different host |
| `https://shop.example.com` | `http://shop.example.com` | **No**: different scheme |
| `https://shop.example.com` | `https://shop.example.com:8443` | **No**: different port |

**CORS** is how the API says "yes, I allow pages from that origin". For anything beyond simple requests (for example, a JSON POST, or an `Authorization` header), the browser first sends a **preflight**: an `OPTIONS` request asking permission.

```mermaid
sequenceDiagram
    participant B as Browser (shop page)
    participant A as api.example.com
    B->>A: OPTIONS /orders (preflight)
    Note right of B: Origin: shop.example.com<br/>wants: POST, Authorization
    A-->>B: 204 + Allow-Origin, Allow-Methods
    Note over B: Allowed, send the real request
    B->>A: POST /orders + Origin
    A-->>B: 201 + Allow-Origin
    Note over B: Page may read the response
```

| Response header | Meaning |
| --- | --- |
| `Access-Control-Allow-Origin` | Which origin may read the response. `*` means any (not allowed with cookies) |
| `Access-Control-Allow-Methods` | Methods allowed for the real request |
| `Access-Control-Allow-Headers` | Request headers allowed, such as `Authorization` |
| `Access-Control-Allow-Credentials: true` | The browser may send cookies, and the page may read the response |
| `Access-Control-Max-Age` | How long the browser may cache the preflight answer |

:::warning[CORS protects users, not your API]
CORS is enforced **by the browser**. `curl`, Postman, or another server ignore it completely. It stops a random website from using **a visitor's browser** to read your API. It is not authentication. Your API still needs to check tokens. And never reflect any `Origin` back with `Allow-Credentials: true`: that lets every site on the internet act as your logged-in users.
:::

---

## 11. Proxies, load balancers, and gateways

Real requests rarely go straight from the client to your app. They pass through several **HTTP intermediaries**.

```mermaid
flowchart TB
    C["Client"] --> CDN["CDN<br/>caches, HTTP/3 to users"]
    CDN --> LB["Load balancer<br/>ends TLS, spreads traffic"]
    LB --> GW["API gateway<br/>auth, rate limits, routing"]
    GW --> S1["orders-service"]
    GW --> S2["payments-service"]
```

| Kind | Sits in front of | Example |
| --- | --- | --- |
| **Forward proxy** | **Clients**, on their way out | A corporate web proxy |
| **Reverse proxy** | **Servers**, on the way in | Nginx, Envoy, a load balancer, a CDN |
| **API gateway** | A set of APIs | Spring Cloud Gateway, Kong, AWS API Gateway |

Because each proxy opens a **new** connection to the next hop, your app sees the proxy's IP, not the user's. Proxies pass the original details in headers:

| Header | Carries |
| --- | --- |
| `X-Forwarded-For` | The chain of client IPs, original first |
| `X-Forwarded-Proto` | `https` or `http` as the client used it |
| `X-Forwarded-Host` | The host the client asked for |
| `Forwarded` | The standard version of all three in one header |

:::warning[Only trust forwarded headers from your own proxies]
A client can send a fake `X-Forwarded-For`. Configure your app (in Spring Boot, `server.forward-headers-strategy`) to trust these headers only when they come from your own load balancer.
:::

### Timeouts: the hidden cause of many 502s

Every hop has its own timeouts, and they must fit together:

| Rule | Why |
| --- | --- |
| Each caller's timeout is a bit **longer** than the one behind it | Otherwise the outer hop gives up first and the inner work is wasted |
| The backend's **keep-alive idle timeout is longer** than the load balancer's idle timeout | Otherwise the backend closes an idle connection just as the load balancer reuses it, and the user gets a random **502** |
| Always set **connect and read timeouts** in HTTP clients | A missing timeout lets one slow service hang threads across the whole system |

---

## 12. Beyond one request, one response

Plain HTTP is "ask, then answer". Some features need the **server to push** updates. There are four common ways:

| Technique | How it works | Direction | Good for |
| --- | --- | --- | --- |
| **Short polling** | Ask every few seconds | Client asks | Simple, rare updates |
| **Long polling** | Ask, and the server **holds** the request until there is news | Client asks | Older chat systems, fallbacks |
| **SSE** (Server-Sent Events) | One long response; the server writes events into it as they happen (`text/event-stream`) | Server → client | Live feeds, notifications, streaming AI responses |
| **WebSocket** | Starts as HTTP, then **upgrades** to a two-way channel | Both ways | Chat, games, collaborative editing |

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: GET /chat, Upgrade: websocket
    S-->>C: 101 Switching Protocols
    Note over C,S: No more HTTP. One open<br/>two-way channel
    C->>S: message
    S->>C: message
    S->>C: message
```

**gRPC** is another common choice between services: binary messages (Protocol Buffers) over HTTP/2, with streaming in both directions. It is fast and strongly typed, but browsers can't call it directly without a proxy.

The [Chat System](../system-design/06-chat-system.md) design uses WebSockets, and the [Notification System](../system-design/08-notification-system.md) design compares these options.

---

## 13. HTTP in Java and Spring Boot

### Calling another service with timeouts

Spring's `RestClient` can use the JDK's built-in `HttpClient`, which supports HTTP/2 and connection pooling:

```java
@Bean
RestClient catalogClient(RestClient.Builder builder) {
    HttpClient http = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(2))      // time to open the connection
        .version(HttpClient.Version.HTTP_2)         // use HTTP/2 if the server agrees
        .build();

    var factory = new JdkClientHttpRequestFactory(http);
    factory.setReadTimeout(Duration.ofSeconds(5));  // time to wait for the response

    return builder
        .baseUrl("https://catalog.internal")
        .requestFactory(factory)
        .build();
}
```

### Returning the right status, cache headers, and ETag

```java
@GetMapping("/products/{id}")
ResponseEntity<ProductDto> get(@PathVariable String id, WebRequest request) {
    Product p = products.find(id).orElseThrow(NotFoundException::new);  // → 404 via @ControllerAdvice
    String etag = "\"v" + p.version() + "\"";

    if (request.checkNotModified(etag)) {
        return null;                                // Spring sends 304 Not Modified
    }
    return ResponseEntity.ok()
        .eTag(etag)
        .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePrivate())
        .body(ProductDto.from(p));
}

@PostMapping("/orders")
ResponseEntity<OrderDto> create(@RequestBody @Valid NewOrder req) {
    Order o = orders.place(req);
    return ResponseEntity.created(URI.create("/orders/" + o.id()))  // 201 + Location
        .body(OrderDto.from(o));
}
```

### Server settings

```yaml
server:
  http2:
    enabled: true                         # HTTP/2 (needs TLS for browsers)
  compression:
    enabled: true                         # gzip responses
  forward-headers-strategy: framework     # trust X-Forwarded-* from your proxy
```

For error bodies, Spring supports **Problem Details** (RFC 9457), a standard JSON format with `type`, `title`, `status`, and `detail` fields. Turn it on with `spring.mvc.problemdetails.enabled: true`.

---

## 14. Security headers

A few response headers make browsers much safer, at almost no cost:

| Header | Full form - what it does |
| --- | --- |
| `Strict-Transport-Security` | HSTS, HTTP Strict Transport Security - always use HTTPS for this site |
| `Content-Security-Policy` | CSP - which scripts, styles, and images the page may load. The strongest defence against XSS |
| `X-Content-Type-Options: nosniff` | Don't guess the file type, trust `Content-Type` |
| `frame-ancestors` (in CSP) or `X-Frame-Options` | Who may show the page in a frame. Stops clickjacking |
| `Referrer-Policy` | How much of the current URL is sent to other sites |

Spring Security adds most of these by default.

---

## 15. When it goes wrong

`curl -v` shows every step: DNS, connection, TLS, the request headers, and the response headers.

```bash
curl -v https://shop.example.com/orders/42 -H "Authorization: Bearer $TOKEN"

# Show only the timing of each phase
curl -o /dev/null -s -w "dns %{time_namelookup}  connect %{time_connect}  tls %{time_appconnect}  first byte %{time_starttransfer}  total %{time_total}\n" https://shop.example.com/
```

| Symptom | Likely cause | What to check |
| --- | --- | --- |
| `Connection refused` | Nothing listens on that host and port | Right port? Is the app up? |
| Connect timeout | Firewall or security group drops the packets | Network rules, the correct IP |
| **401** | Missing, expired, or wrong-audience token | Token expiry and `aud` claim |
| **403** | Authenticated but lacks the scope or role | Scopes and roles |
| **CORS error** in browser console | API didn't return the right `Access-Control-Allow-*` headers | Preflight response; the request works in `curl` |
| **413 / 431** | Body or headers too big (often huge cookies or tokens) | Proxy and server size limits |
| Random **502** under light load | Backend keep-alive timeout shorter than the load balancer's | Make the backend's idle timeout longer |
| **504** | Backend slower than the proxy's timeout | Slow queries, timeout chain |
| Users see stale data | Cached with a long `max-age` at a CDN | `Cache-Control`, CDN purge, versioned file names |
| One user sees another's data | A shared cache stored a personal response | `private` or `no-store`, and correct `Vary` |

---

## 16. Interview questions

### 1. What happens when you type a URL into the browser and press Enter?

**In short:** DNS lookup, TCP (or QUIC) connection, TLS handshake, HTTP request, server work, HTTP response, then the browser renders and fetches more resources.

The browser checks its cache first. Then it resolves the name ([DNS](./01-dns.md)), connects, checks the certificate ([TLS](./04-tls-and-certificates.md)), and sends `GET /` with headers like `Host` and cookies. The request may pass a CDN, a load balancer, and a gateway. The HTML response leads to more requests for CSS, scripts, and images, mostly over the same HTTP/2 or HTTP/3 connection.

### 2. PUT vs PATCH vs POST?

**In short:** PUT replaces the whole resource at a known URL, PATCH changes part of it, and POST creates a new resource or runs an action.

PUT is idempotent, so retrying it is safe. POST isn't, so retries can create duplicates unless you use an idempotency key. PATCH isn't idempotent by default (for example "add 1 to quantity"), but it can be designed to be.

### 3. What do "safe" and "idempotent" mean, and why do they matter?

**In short:** Safe means no change on the server. Idempotent means repeating the request has the same effect as sending it once.

They decide what may be **retried** automatically after a timeout, what caches and crawlers may send freely, and which operations need idempotency keys. GET, HEAD, and OPTIONS are safe. Those plus PUT and DELETE are idempotent. POST is neither.

### 4. 401 vs 403?

**In short:** 401 means "not authenticated: I don't know who you are". 403 means "authenticated, but not allowed".

On 401 the client should log in or refresh its token. On 403 retrying with the same identity won't help. Some APIs return 404 instead of 403 to avoid revealing that a resource exists.

### 5. What is the difference between HTTP/1.1, HTTP/2, and HTTP/3?

**In short:** HTTP/1.1 sends one request at a time per connection, HTTP/2 multiplexes many requests on one TCP connection, and HTTP/3 does the same over QUIC on UDP, so one lost packet no longer stalls every stream.

HTTP/2 added binary frames and header compression. HTTP/3 also sets up faster (TLS built in, one round trip), and survives switching networks. The meaning of methods, status codes, and headers is the same in all three.

### 6. How does HTTP caching work?

**In short:** `Cache-Control` says how long a response is fresh. After that, the client revalidates with `If-None-Match` (ETag) and gets a cheap 304 if nothing changed.

Use `max-age` and `immutable` for versioned static files, `private` or `no-store` for personal or sensitive data, and `s-maxage` to tune CDNs separately. `Vary` must list request headers that change the response.

### 7. What is CORS and why does a preflight request happen?

**In short:** CORS lets an API tell browsers which other origins may read its responses. A preflight is an OPTIONS request the browser sends first, to ask permission for non-simple requests.

It is enforced only by browsers, so it is not a security control for your API. Allow only known origins, and never combine a reflected origin with credentials.

### 8. Cookies vs tokens: how does a stateless protocol keep users logged in?

**In short:** The client sends something on every request that identifies it: a session cookie pointing to server-side state, or a self-contained signed token.

Cookies are sent automatically by browsers, so protect them with `Secure`, `HttpOnly`, and `SameSite`. Tokens suit APIs and mobile apps. For browser apps, the BFF pattern keeps tokens on the server and gives the browser only a cookie.

### 9. Users report random 502 errors behind a load balancer, even at low traffic. What do you check?

**In short:** Most often the backend closes idle keep-alive connections sooner than the load balancer, so the load balancer sends a request on a connection that is just closing.

Make the backend's keep-alive timeout longer than the load balancer's idle timeout. Also check for crashing instances, failing health checks, and response headers that exceed proxy limits.

### 10. WebSockets vs Server-Sent Events vs long polling?

**In short:** WebSockets give a two-way channel, SSE is a one-way server-to-client stream over normal HTTP, and long polling simulates push with held requests.

Choose SSE when only the server sends updates: it is simple, works through proxies, and reconnects automatically. Choose WebSockets when both sides send often, such as chat or games. Long polling is a fallback when neither is possible.

---

:::info[Where to next]
You have now followed a request all the way: [DNS](./01-dns.md) finds the server, [TLS](./04-tls-and-certificates.md) secures the connection, and HTTP carries the request and response. To see who is allowed to make the request, read [OAuth 2.0 in Depth](../security/iam/02-oauth.md). Next, [Load Balancers](./06-load-balancers.md) shows how requests are spread across many servers. To see HTTP at scale with CDNs and caches, see [System Design](../system-design/index.md).
:::

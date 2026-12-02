---
id: load-balancers
slug: /networking/load-balancers
title: Load Balancers
sidebar_label: 5. Load Balancers
description: How load balancers work, covering layer 4 vs layer 7, packet forwarding modes, balancing algorithms, health checks, sticky sessions, TLS, client IPs, connection draining, long-lived connections, global load balancing, Kubernetes and microservices, high availability, and troubleshooting, with diagrams.
---

# Load Balancers

The [HTTP](./04-http.md) page followed one request to one server. Real systems run **many** copies of each service, because one server can't take all the traffic and any server can die. Something has to decide **which copy gets each request**, and stop sending to the broken ones. That is a **load balancer**. [Building Blocks](../system-design/01-building-blocks.md) introduced it in a few lines. This page goes inside.

We will use one picture all the way through: **a supermarket with many checkout counters**.

- A **floor manager** stands at the front and sends each shopper to a counter: "please go to counter 4".
- The manager checks the counters all the time. A counter whose till is broken is **closed**, and nobody is sent there.
- The manager avoids the slow cashier with the long queue, and may send a family to **the same counter** every time.
- When a counter is about to close, the manager stops sending new shoppers there, but lets the people already in the queue **finish**.

That is a load balancer. The counters are the **backends**, checking them is **health checking**, choosing a counter is the **algorithm**, sending a family to the same counter is **session affinity**, and letting the queue finish is **connection draining**.

:::tip[The one idea]
A load balancer is a **single front door** that spreads incoming work across many identical **backends**, and keeps sending only to the **healthy** ones. Everything on this page is a detail of three questions: **what does it look at** (layer 4 or layer 7), **how does it choose** (the algorithm), and **how does it know who is healthy** (health checks).
:::

---

## 1. The map: all the words on one page

Come back to this table whenever a word confuses you. Each one is explained further down.

| Word | Full form - meaning | Supermarket picture |
| --- | --- | --- |
| **Load balancer (LB)** | A component that spreads requests or connections across many servers | The floor manager |
| **Backend** / **upstream** / **target** | One server (or pod) behind the LB | One checkout counter |
| **Pool** / **target group** | The set of backends for one service | All the counters |
| **VIP** | Virtual IP - the one address clients connect to, owned by the LB | The supermarket's front door |
| **Listener** | The port and protocol the LB accepts traffic on, such as HTTPS on 443 | The door's opening hours and rules |
| **L4 / L7** | Layer 4 (transport: TCP, UDP) / Layer 7 (application: HTTP) - what the LB can see | Sees only the shopper / reads their shopping list |
| **Health check** | Regularly testing each backend to see if it can take traffic | Checking each till works |
| **Algorithm** | The rule for picking a backend | "Next counter" or "shortest queue" |
| **Session affinity** / **sticky sessions** | Sending the same client to the same backend every time | A family always goes to counter 3 |
| **Connection draining** / **deregistration delay** | Letting in-flight work finish before removing a backend | Let the queue finish before closing |
| **TLS termination** | The LB decrypts HTTPS, so backends get plain or re-encrypted traffic | The manager opens sealed orders at the door |
| **Reverse proxy** | A server that accepts requests for backends and forwards them. Every L7 LB is one | The manager who takes your list and passes it on |
| **GSLB** | Global Server Load Balancing - choosing between whole **regions** or data centres | Choosing which supermarket branch to send you to |
| **Anycast** | Many places announcing the **same IP**, so the network delivers to the nearest | The same phone number answered by the nearest branch |
| **DSR** | Direct Server Return - replies go straight from backend to client, skipping the LB | The cashier hands you the receipt directly |
| **Outlier detection** | Removing backends that start failing real requests | Closing a counter after several complaints |
| **Client-side load balancing** | The caller picks the backend itself, with no LB box in between | Shoppers can see all the queues and pick one themselves |

---

## 2. Why load balancers exist

```mermaid
flowchart TB
    U["Clients"] --> LB["Load balancer<br/>api.example.com"]
    LB --> S1["orders-1"]
    LB --> S2["orders-2"]
    LB --> S3["orders-3"]
    LB -.->|"failed check"| S4["orders-4"]
```

| Job | What it gives you |
| --- | --- |
| **Scale out** | Add servers to handle more traffic, without clients noticing |
| **Availability** | A dead server is skipped automatically |
| **Safe deployments** | Take servers out one at a time for rolling updates, with no errors |
| **One front door** | One name and IP for clients, a single place for TLS, limits, and protection |
| **Routing** | Send `/api/orders` to one service and `/api/payments` to another (layer 7) |

The trade-off: the load balancer is now in the path of every request, so it must itself be **fast** and **highly available** (section 14).

---

## 3. Load balancing happens at many levels

A request to a large system is usually balanced **several times** on its way in.

```mermaid
flowchart TB
    C["Client"] --> G["1. Global: DNS / GSLB or anycast<br/>which REGION?"]
    G --> N["2. Network LB (layer 4)<br/>which L7 proxy instance?"]
    N --> A["3. Application LB / ingress (layer 7)<br/>which SERVICE, which instance?"]
    A --> S["orders-service pod"]
    S --> M["4. Service to service:<br/>mesh sidecar or client-side LB<br/>which instance of payments?"]
    M --> P["payments-service pod"]
```

| Level | Decides | Examples |
| --- | --- | --- |
| **Global** | Which region or data centre | Route 53, Azure Traffic Manager, Cloudflare, anycast |
| **Network (L4)** | Which machine gets this TCP or UDP connection | AWS NLB, Azure Load Balancer, Google Maglev, IPVS |
| **Application (L7)** | Which service and instance gets this HTTP request | AWS ALB, Nginx, HAProxy, Envoy, Kubernetes ingress |
| **Inside** | Which instance of the next service | Kubernetes Services, Istio / Linkerd, Spring Cloud LoadBalancer |

---

## 4. Layer 4 vs layer 7

This is the most important split. It decides what a load balancer **can see**, and so what it **can do**.

```mermaid
flowchart TB
    subgraph L4["Layer 4: sees IPs and ports"]
        direction TB
        C1["Client"] -->|"TCP connection"| LB4["L4 LB<br/>picks a backend per CONNECTION<br/>forwards packets"]
        LB4 -->|"same TCP stream,<br/>bytes untouched"| B1["Backend"]
    end
    subgraph L7["Layer 7: reads the HTTP request"]
        direction TB
        C2["Client"] -->|"connection 1:<br/>TCP + TLS"| LB7["L7 LB<br/>ends the connection,<br/>reads each REQUEST"]
        LB7 -->|"connection 2:<br/>its own, often pooled"| B2["Backend for /orders"]
        LB7 -->|"connection 3"| B3["Backend for /payments"]
    end
    L4 ~~~ L7
```

| | Layer 4 (transport) | Layer 7 (application) |
| --- | --- | --- |
| Looks at | Source and destination IP and port | Everything: host, path, method, headers, cookies |
| Balances each | **Connection** (or UDP flow) | **Request** |
| Client's TCP connection | Passed through to the backend (or one per client) | **Ended at the LB**. The LB opens its own connections to backends |
| Encrypted traffic | Passes it through untouched | Usually decrypts it (TLS termination) |
| Route by URL or header | No | **Yes**: `/api/orders` → orders, `Host: admin.` → admin |
| Retries, timeouts, rewriting headers, rate limits, auth | No | **Yes** |
| Protocols | Any TCP or UDP: databases, MQTT, gaming, gRPC, HTTP | HTTP, HTTP/2, gRPC, WebSockets |
| Speed and cost | Very fast, millions of connections, little CPU | More CPU per request, more latency |
| Examples | AWS NLB, Azure Load Balancer, HAProxy in TCP mode, IPVS | AWS ALB, Nginx, Envoy, Traefik, HAProxy in HTTP mode |

:::tip[Use both]
A common shape is an **L4** network LB at the edge (fast, static IPs, handles any protocol), in front of a fleet of **L7** proxies (smart routing). The L4 layer spreads connections across the proxies, and the proxies spread requests across services.
:::

---

## 5. Inside an L4 load balancer: how packets get forwarded

An L4 balancer doesn't read requests. It only decides where the **packets** of each connection go, and remembers that choice so every packet of the same connection goes to the same backend (**connection tracking**).

| Forwarding mode | How replies travel | Trade-off |
| --- | --- | --- |
| **NAT** (Network Address Translation) | The LB rewrites the destination to the backend's IP. Replies come **back through the LB**, which rewrites them again | Simple. But the LB carries all traffic both ways |
| **DSR** (Direct Server Return) | The LB forwards requests. Backends reply **straight to the client** | Huge download capacity, since replies are usually much bigger than requests. Needs special network set-up |
| **Tunnelling** (IP-in-IP, GRE, Geneve) | The LB wraps the packet and sends it to a backend in another network | Backends can be anywhere. Used by big cloud LBs |

```mermaid
sequenceDiagram
    participant C as Client
    participant LB as L4 LB (DSR)
    participant B as Backend
    C->>LB: request to VIP
    LB->>B: forwarded
    B-->>C: big reply, direct
    Note over LB: Never sees replies,<br/>so handles far more
```

**Losing an L4 LB without losing connections:** large systems run many L4 balancer machines side by side. Each uses **consistent hashing** of the connection's 4-tuple (like Google's **Maglev**), so every machine picks the **same** backend for the same connection. If one balancer machine dies, the others keep sending each connection to the same place, and almost nothing breaks.

---

## 6. Balancing algorithms: how a backend is chosen

| Algorithm | How it picks | Good for | Watch out |
| --- | --- | --- | --- |
| **Round robin** | In turn: 1, 2, 3, 1, 2, 3 | Equal servers, similar requests | Ignores how busy each one is |
| **Weighted round robin** | In turn, but bigger servers get more turns | Mixed server sizes, canary releases (5% to the new version) | Weights must be kept right |
| **Least connections** | The backend with the fewest open connections or requests | Requests with very different durations | Needs a shared count across LB instances |
| **Least response time** (EWMA) | Lowest recent latency (EWMA: Exponentially Weighted Moving Average) | Backends of uneven speed | Can pile onto a backend that is fast because it is **failing quickly** |
| **Random** | Any backend at random | Many LB instances with no shared state | Uneven in the short term |
| **Power of two choices** | Pick **two at random**, send to the less busy of the two | Large fleets, many LB instances | Almost none: a very good default |
| **Hash** (IP, header, or cookie) | Hash a key, so the same key goes to the same backend | Affinity, caches | Adding or removing a backend moves many keys |
| **Consistent hashing** (ring hash, Maglev) | Hash on a ring, so changes move only a few keys | Cache servers, sharded data | Hot keys still overload one backend |

```mermaid
flowchart TB
    R["New request"] --> P["Pick 2 backends at random:<br/>B3 (8 active) and B7 (2 active)"]
    P --> D["Send to B7, the less busy one"]
    D --> W["Why it works: avoids the worst choice<br/>almost every time, with no global<br/>state and no herd onto one 'best' server"]
```

:::warning[The herd problem]
"Always send to the least loaded server" sounds perfect, but when **many** load balancer instances each see the same least-loaded server, they **all** send to it at once and overload it. Power of two choices adds just enough randomness to avoid that.
:::

**Slow start:** a newly started Java service is slow at first: JIT compilation hasn't happened and caches are cold. Many LBs can **ramp up** traffic to a new backend over 30 to 60 seconds instead of giving it a full share immediately.

---

## 7. Health checks: knowing who can take traffic

### Active and passive checks

| | Active health check | Passive health check (outlier detection) |
| --- | --- | --- |
| How | The LB calls each backend on a schedule, such as `GET /actuator/health/readiness` every 10 s | The LB watches **real traffic**: errors, timeouts, resets |
| Catches | Dead or not-ready backends, even with no traffic | Backends that pass the check but fail real requests |
| Reacts in | A few check intervals | A few failed requests |
| Example | ALB target health, Kubernetes readiness probe | Envoy / Istio outlier detection |

Use both. A backend can answer `/health` perfectly while every real request fails because its database pool is stuck.

### Thresholds stop flapping

```mermaid
stateDiagram-v2
    [*] --> Healthy
    Healthy --> Unhealthy: 3 checks fail in a row
    Unhealthy --> Healthy: 2 checks pass in a row
    Healthy --> Draining: deploy or scale-in starts
    Draining --> [*]: in-flight requests done
```

One failed check doesn't remove a backend, and one passed check doesn't bring it back. Typical settings: check every 5 to 10 seconds, unhealthy after 2 to 3 failures, healthy after 2 successes.

### What should the health check test?

| Check | Good idea? | Why |
| --- | --- | --- |
| "Is the process up and able to serve?" | **Yes** | The main purpose |
| "Is this instance's own critical resource OK?" (for example its DB pool can get a connection) | Usually | Takes a truly broken instance out |
| "Is every downstream service up?" | **No** | If a shared dependency goes down, **every** instance fails its check, the LB removes all of them, and a partial outage becomes a full one |

:::note[When everything looks unhealthy]
Many load balancers **fail open**: if every backend fails its health check, they send traffic to all of them anyway, on the theory that the health check is more likely broken than the whole fleet. Know what yours does.
:::

In Spring Boot, point the LB (or Kubernetes) at the **readiness** group, `/actuator/health/readiness`, which turns false during start-up and shutdown. See the Kubernetes probes section in [Kubernetes](../kubernetes.md).

---

## 8. Sticky sessions: same client, same backend

Some apps keep user state (a session, a shopping cart) **in one server's memory**. Then each user must keep hitting the same server.

| Method | How | Problem |
| --- | --- | --- |
| **LB cookie** | The LB sets a cookie naming the backend, and routes by it | Works well at L7 |
| **App cookie** | The LB routes by the app's own session cookie | Same |
| **Source IP hash** | Same client IP → same backend | Many users behind one office or mobile NAT all land on one server |

Why stickiness hurts:

- **Uneven load:** heavy users stay stuck to one server.
- **Lost state on failure:** when that server dies, its users lose their sessions anyway.
- **Slow deployments and scale-in:** a server can't be removed until its sessions expire.

:::tip[Prefer stateless backends]
Keep session state **outside** the server: in Redis (Spring Session), a database, or a signed token. Then any backend can serve any request, and the load balancer is free to spread load perfectly. Use stickiness only when you truly can't avoid it, or as a cache-locality optimization.
:::

---

## 9. TLS at the load balancer

Where HTTPS is decrypted is a design choice. [TLS and Certificates](../iam/03-tls-and-certificates.md) covers certificates. Here is what the LB does:

| Mode | LB behaviour | Use when |
| --- | --- | --- |
| **Termination** | Decrypts, sends plain HTTP to backends | Simple internal networks. Fast. Inside traffic is readable |
| **Re-encryption** | Decrypts, inspects, opens a new TLS connection to the backend | Encryption on every hop, with L7 features |
| **Passthrough** | Forwards encrypted bytes untouched (L4). The backend terminates TLS | End-to-end encryption, or mTLS straight to the backend. No L7 routing |

With termination, one LB can serve many domains on one IP: the **SNI** field in the TLS handshake tells it which certificate to present and which backend pool to use.

---

## 10. Who is the real client?

With an L7 load balancer, the backend's TCP connection comes **from the LB**, not the client. The backend sees the LB's IP. The original information travels in headers or, for L4, in a small preface:

| Mechanism | Layer | Carries |
| --- | --- | --- |
| `X-Forwarded-For` | L7 | Client IP, plus any proxies in between |
| `X-Forwarded-Proto` / `X-Forwarded-Host` | L7 | The original scheme (`https`) and host |
| `Forwarded` | L7 | The standard header with all of the above |
| **PROXY protocol** | L4 | A short header the L4 LB adds at the start of the TCP stream with the client's IP and port |

Your app must **trust these only from your own load balancers**, because clients can send fake ones. In Spring Boot, set `server.forward-headers-strategy` and the trusted proxy addresses. See [HTTP](./04-http.md).

---

## 11. Deployments without errors: connection draining

When a backend is removed (deploy, scale-in, maintenance), requests already in progress must finish, and no new ones should arrive.

```mermaid
sequenceDiagram
    participant LB as Load balancer
    participant B as Backend (old version)
    Note over B: Shutdown begins
    B->>B: Readiness → DOWN
    LB->>B: Health check fails
    Note over LB: Stop sending NEW requests
    LB->>B: In-flight requests continue
    B-->>LB: Responses complete
    Note over LB,B: Draining period ends
    B->>B: Graceful shutdown completes, exit
```

| Setting | Meaning | Typical value |
| --- | --- | --- |
| **Deregistration delay** / draining timeout (LB) | How long the LB waits for in-flight requests before dropping the backend | 30 to 300 s (AWS default 300 s, often lowered) |
| **Graceful shutdown** (app) | The app stops accepting, finishes active requests, then exits. `server.shutdown: graceful` in Spring Boot | 20 to 30 s |
| **preStop delay** (Kubernetes) | A short sleep before shutdown, so the LB and kube-proxy notice the pod is leaving before it stops accepting | 5 to 15 s |

:::warning[The classic deploy-time 502s]
In Kubernetes, removing a pod from the endpoints and sending it SIGTERM happen **in parallel**. If the app stops accepting connections instantly, the load balancer still sends a few requests to it for a moment, and those fail. A short **preStop sleep** plus **graceful shutdown** fixes it.
:::

**Timeouts must line up too.** The backend's keep-alive idle timeout must be **longer** than the LB's idle timeout (ALB's default is 60 s), or the backend may close a connection just as the LB reuses it, giving random 502s. See [HTTP](./04-http.md) and [TCP](./02-tcp.md).

---

## 12. Long-lived connections: the uneven load trap

An L4 balancer chooses a backend **once per connection**. That is fine for short connections, but **HTTP/2, gRPC, WebSockets, and database connections** can live for hours, carrying thousands of requests.

```mermaid
flowchart TB
    subgraph PROBLEM["L4 + long-lived gRPC connections"]
        direction TB
        C1["Client A: 1 connection,<br/>5,000 requests/s"] --> B1["Backend 1: overloaded"]
        C2["Client B: 1 connection,<br/>50 requests/s"] --> B2["Backend 2: idle"]
        N["New Backend 3 (just scaled up):<br/>gets nothing, all connections already placed"]
    end
```

| Fix | How |
| --- | --- |
| **L7 load balancing** | An L7 proxy (Envoy, ALB with gRPC) balances **each request** across backends, not each connection |
| **Client-side balancing** | The client opens connections to **every** backend and spreads requests itself (gRPC does this with a list of addresses) |
| **Maximum connection age** | Servers close connections after some minutes (gRPC `MaxConnectionAge`), so clients reconnect and spread out again, including onto new backends |
| **WebSockets** | Balance at connect time, cap connections per backend, and plan for reconnects when draining |

---

## 13. Global load balancing: choosing a region

Within a region, LBs pick servers. Across regions, something has to pick the **region**.

```mermaid
flowchart TB
    U1["User in Mumbai"] --> GS["Global layer:<br/>GeoDNS or anycast"]
    U2["User in London"] --> GS
    GS -->|"nearest healthy"| R1["Region: ap-south<br/>regional LB → services"]
    GS -->|"nearest healthy"| R2["Region: eu-west<br/>regional LB → services"]
    HC["Health checks per region"] -.-> R1
    HC -.-> R2
```

| Method | How | Trade-off |
| --- | --- | --- |
| **DNS-based** (GSLB) | The DNS answer is the IP of the nearest healthy region | Simple. Slow to fail over, because clients cache DNS answers (see [DNS](./01-dns.md)) |
| **Anycast** | All regions announce the **same IP**. The internet routes each user to the nearest | Fast and automatic failover. Used by CDNs, Cloudflare, Google Cloud's global LB |

Failing over a whole region also means the **data** must be available there. See multi-region in [System Design Q&A](../system-design-questions/01-how-would-you.md).

---

## 14. Load balancing in Kubernetes and microservices

```mermaid
flowchart TB
    EXT["Internet"] --> CLB["Cloud LB<br/>(Service type LoadBalancer)"]
    CLB --> ING["Ingress controller / Gateway API<br/>(L7: Nginx, Envoy, Traefik)"]
    ING --> SVC["Service: orders<br/>(kube-proxy, L4)"]
    SVC --> P1["orders pod"]
    SVC --> P2["orders pod"]
    P1 -->|"payments:8080"| SVC2["Service: payments<br/>or mesh sidecar (L7)"]
    SVC2 --> Q1["payments pod"]
    SVC2 --> Q2["payments pod"]
```

| Piece | Layer | How it balances |
| --- | --- | --- |
| **Service (ClusterIP)** | L4 | kube-proxy programs iptables, IPVS, or nftables rules on every node. iptables mode picks a pod **at random** per connection |
| **Service type LoadBalancer** | L4 | Asks the cloud for an external LB pointing at the nodes or pods |
| **Ingress / Gateway API** | L7 | An ingress controller routes by host and path, terminates TLS |
| **Service mesh** (Istio, Linkerd) | L7 | A sidecar proxy next to each pod balances **every request** (least requests, power of two), retries, outlier detection, and mTLS |
| **Client-side** (Spring Cloud LoadBalancer, gRPC) | L7 | The calling app gets the list of instances and picks one itself |

Because a Service balances **connections**, the long-lived connection trap (section 12) hits gRPC inside Kubernetes too. That is a common reason teams add a mesh, or use **headless Services** plus client-side balancing.

### Client-side balancing in Spring

```java
@Configuration
class ClientsConfig {

    @Bean
    @LoadBalanced                       // resolve "payments-service" to an instance per request
    RestClient.Builder loadBalancedBuilder() {
        return RestClient.builder();
    }

    @Bean
    RestClient paymentsClient(@LoadBalanced RestClient.Builder builder) {
        return builder.baseUrl("http://payments-service").build();   // a service name, not a host
    }
}
```

Spring Cloud LoadBalancer gets the instance list from a registry (Eureka, Consul, or Kubernetes) and picks one per request, round robin by default. Inside Kubernetes, most teams don't need this: the Service, or a mesh, already balances.

---

## 15. Who balances the load balancer?

A single LB box would be a single point of failure. Common answers:

| Approach | How |
| --- | --- |
| **Cloud-managed LBs** | AWS, Azure, and GCP run them across availability zones and scale them automatically. You get a DNS name, not a single machine |
| **Active-passive pair** | Two LB machines share a **floating IP** using VRRP (Virtual Router Redundancy Protocol), for example with keepalived. If the active one dies, the passive takes the IP in seconds |
| **Active-active with ECMP** | Several LB machines announce the same IP to routers, which spread packets over them with ECMP (Equal-Cost Multi-Path), combined with consistent hashing (section 5) |
| **DNS with several LB IPs** | Clients get several addresses and retry the next one |

### Common products

| Product | Layer | Notes |
| --- | --- | --- |
| **Nginx** | L7 (and L4) | Web server and reverse proxy. Very common ingress controller |
| **HAProxy** | L4 and L7 | Fast, very configurable, rich health checks |
| **Envoy** | L4 and L7 | Built for microservices: dynamic config, HTTP/2, gRPC, outlier detection. The proxy inside Istio and many gateways |
| **Traefik** | L7 | Auto-discovers services in Kubernetes and Docker |
| **AWS ALB / NLB / GWLB** | L7 / L4 / L3 | Application, Network, and Gateway Load Balancers (Gateway is for firewalls and appliances) |
| **Azure Application Gateway / Load Balancer / Front Door** | L7 / L4 / global L7 | |
| **Google Cloud Load Balancing** | L4 and L7, global | Anycast-based global LB |
| **F5 BIG-IP** | L4 to L7 | Hardware or virtual appliance, common in enterprise data centres |

---

## 16. When it goes wrong

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| **503** from the LB | **No healthy backends**: all failed checks, or the target group is empty | Check health check path, port, and security groups. Check why backends are failing |
| **502** from the LB | Backend closed or reset the connection, crashed, or sent an invalid response | Keep-alive timeout mismatch, app crashes, response headers too big |
| **504** from the LB | Backend slower than the LB's timeout | Find the slow dependency. Line up timeouts |
| Errors only during deploys | No draining, no preStop delay, no graceful shutdown | Section 11 |
| One backend much busier than others | Long-lived connections on L4, sticky sessions, IP hashing behind NAT, or hot keys | L7 balancing, max connection age, drop stickiness |
| New instances get no traffic after scaling up | Existing long-lived connections stay put | Max connection age, L7 balancing |
| Backends flap healthy and unhealthy | Health check too strict or too slow, GC pauses, thresholds too tight | Longer timeout, higher thresholds, lighter check |
| App logs show the LB's IP, not the client's | Not reading `X-Forwarded-For` or PROXY protocol | Configure forwarded-header handling, trust only the LB |
| Whole service down when one dependency is down | Health check includes downstream checks | Check only the instance itself |

---

## 17. Interview questions

### 1. What is a load balancer, and why do you need one?

**In short:** A single front door that spreads traffic across many identical backends and sends only to healthy ones.

It lets you scale out by adding servers, survive server failures, deploy with no downtime by draining servers one at a time, and gives one place for TLS, routing, and protection. It must itself be highly available, which is why cloud LBs run across zones.

### 2. Layer 4 vs layer 7 load balancing?

**In short:** L4 balances **connections** using only IPs and ports. L7 ends the connection, reads each HTTP **request**, and can route by path, host, or header.

L4 is faster and protocol-agnostic. L7 is smarter: per-request balancing, retries, header changes, TLS termination, and routing to different services. Large systems often put an L4 layer in front of a fleet of L7 proxies.

### 3. Which balancing algorithm would you choose?

**In short:** Round robin for equal servers and similar requests, least requests or power of two choices for uneven request durations, and consistent hashing when the same key must reach the same backend.

Power of two choices is a strong default for large fleets with several LB instances, because it avoids both random imbalance and the herd effect of everyone picking the same "least loaded" server. Add slow start so new Java instances warm up gradually.

### 4. How do health checks work, and what should they test?

**In short:** The LB probes each backend on a schedule and removes it after several failures in a row, and passive outlier detection removes backends that fail real requests.

The check should test the instance itself, such as Spring Boot's readiness endpoint, not every downstream dependency. Otherwise a shared dependency failing makes every instance unhealthy and the LB removes the whole fleet.

### 5. What are sticky sessions, and why avoid them?

**In short:** Routing a client to the same backend each time, usually by a cookie. They cause uneven load, lose sessions when that backend dies, and slow down deploys and scale-in.

Store session state outside the server (Redis, a database, or a signed token) so any backend can serve any request. Keep stickiness only when there is no alternative, or as an optional cache optimization.

### 6. How do you deploy behind a load balancer with zero errors?

**In short:** Fail readiness first so the LB stops sending new requests, let in-flight requests finish (connection draining and graceful shutdown), then stop the process.

In Kubernetes, add a short preStop sleep because endpoint removal and SIGTERM happen at the same time, enable `server.shutdown: graceful`, and use rolling updates with readiness probes so new pods only get traffic when ready.

### 7. Your gRPC service has five pods, but one is at 90% CPU and the others are idle. Why?

**In short:** gRPC uses long-lived HTTP/2 connections, and an L4 balancer (like a plain Kubernetes Service) places each **connection**, not each request, so a busy client stays pinned to one pod.

Fix it with L7 balancing (a mesh or Envoy), client-side balancing across all pod addresses with a headless Service, or a maximum connection age on the server so clients reconnect and spread out.

### 8. How does the backend know the real client IP?

**In short:** From `X-Forwarded-For` or `Forwarded` headers added by an L7 LB, or from the PROXY protocol preface added by an L4 LB.

The app must trust those only from its own LBs, since clients can forge them. Without them, logs, rate limits, and geo rules all see the LB's address.

### 9. How do you stop the load balancer itself being a single point of failure?

**In short:** Run several of them: cloud-managed LBs spread across zones, an active-passive pair sharing a floating IP, or many active instances behind ECMP with consistent hashing.

At the global level, DNS or anycast spreads users across regions, so even a whole regional LB failing only affects users until they are routed elsewhere.

### 10. DNS load balancing vs a load balancer?

**In short:** DNS can return different IPs per client, but clients cache answers and it can't see per-request health, so it is slow and coarse. A load balancer decides per connection or request, with live health checks.

Use DNS or anycast to choose a region, and real load balancers inside each region to choose servers.

---

:::info[Where to next]
Next, [API Gateways](./06-api-gateways.md) adds API policies on top of load balancing. Load balancers sit on top of everything earlier in this section: [DNS](./01-dns.md) for global routing, [TCP](./02-tcp.md) and [UDP and QUIC](./03-udp-and-quic.md) for layer 4, and [HTTP](./04-http.md) for layer 7. To see where they fit in full designs, go to [System Design](../system-design/index.md), and for Services and Ingress in a cluster, see [Kubernetes](../kubernetes.md).
:::

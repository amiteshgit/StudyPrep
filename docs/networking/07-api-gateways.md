---
id: api-gateways
slug: /networking/api-gateways
title: API Gateways
sidebar_label: 7. API Gateways
description: How API gateways work, covering routing, authentication, rate limiting, aggregation and the BFF pattern, request flow, gateway patterns and anti-patterns, Spring Cloud Gateway, products, high availability, and troubleshooting, with diagrams.
---

# API Gateways

The [Load Balancers](./06-load-balancers.md) page spread requests across **copies of one service**. But a microservice system has **many different services**: orders, payments, users, search. Clients shouldn't need to know all of them, and every service shouldn't have to repeat the same checks for tokens, rate limits, and logging. An **API gateway** is the single front door that handles those shared jobs and sends each request to the right service.

We will use one picture all the way through: **the reception desk of a large office building**.

- Every visitor comes to **one reception desk**, not straight to the departments.
- Reception **checks your ID**, gives you a **visitor badge**, and turns away people who aren't allowed in.
- It **sends you to the right floor**: "Accounts is on 4, Legal is on 7".
- It stops one visitor from coming in **a thousand times a minute**.
- If you need answers from three departments, reception can **collect them** and hand you one envelope.
- Reception does **not** do the departments' work. It only receives, checks, directs, and records.

That is an API gateway. The departments are the **services**, the ID check is **authentication**, directions are **routing**, the visit limit is **rate limiting**, and the single envelope is **aggregation**.

:::tip[The one idea]
An API gateway is a **layer 7 reverse proxy for APIs** that sits between clients and services. It does the **cross-cutting** work every request needs (routing, authentication, rate limits, logging, and protocol changes) in one place, so services can focus on business logic. It must **never** hold business logic itself.
:::

---

## 1. The map: all the words on one page

Come back to this table whenever a word confuses you. Each one is explained further down.

| Word | Full form - meaning | Reception picture |
| --- | --- | --- |
| **API gateway** | A single entry point for API clients that routes requests and applies shared policies | The reception desk |
| **Route** | A rule mapping incoming requests to a backend service | "Accounts: floor 4" |
| **Predicate** | The condition a route matches on: path, host, header, method | "Visitors for Accounts" |
| **Filter** / **policy** / **plugin** | A step that changes or checks the request or response | Badge check, sign-in book |
| **Cross-cutting concern** | A job every service needs, such as auth, logging, or limits | Things reception does for every department |
| **Rate limiting** | Capping requests per client per time window | Max visits per hour |
| **Quota** | A larger limit per period, often tied to a paid plan | Visits allowed this month |
| **API key** | A simple identifier for a calling application | A company visitor pass |
| **Token relay** | Passing the user's access token on to the backend | Your badge travels with you |
| **Aggregation** / **composition** | One client call that the gateway turns into several backend calls | Reception collects answers from three departments |
| **BFF** | Backend for Frontend - a gateway or service built for **one** kind of client | A separate desk for VIP guests |
| **Protocol translation** | Converting between protocols, such as REST outside and gRPC inside | An interpreter at the desk |
| **North-south traffic** | Traffic coming **into** the system from outside | Visitors entering the building |
| **East-west traffic** | Traffic **between** services inside | Staff walking between floors |
| **API management** | Gateway plus developer portal, keys, plans, analytics, and billing | Reception plus the visitor-pass office |
| **WAF** | Web Application Firewall - blocks common attacks such as SQL injection | A security scanner at the door |

---

## 2. Why a gateway?

### Without a gateway

```mermaid
flowchart TB
    W["Web app"] --> O["orders-service"]
    W --> P["payments-service"]
    W --> U["users-service"]
    M["Mobile app"] --> O
    M --> P
    M --> U
    X["Partner"] --> O
    N["Every service repeats:<br/>token checks, rate limits,<br/>CORS, logging, TLS"]
```

| Problem | Effect |
| --- | --- |
| Clients know every service's address | Splitting or renaming a service breaks every client |
| Every service repeats the same checks | Duplicated code, and one service eventually gets it wrong |
| Many round trips from the client | A mobile screen needing 5 services makes 5 calls over a slow network |
| Every service is exposed to the internet | A much bigger attack surface |
| No single place to see all traffic | Hard to monitor, limit, or block abuse |

### With a gateway

```mermaid
flowchart TB
    W["Web app"] --> GW["API gateway<br/>TLS, auth, rate limits,<br/>routing, logging"]
    M["Mobile app"] --> GW
    X["Partner"] --> GW
    GW -->|"/api/orders/**"| O["orders-service"]
    GW -->|"/api/payments/**"| P["payments-service"]
    GW -->|"/api/users/**"| U["users-service"]
```

Clients see **one address** and one consistent API. The services behind it can be split, merged, moved, or rewritten without clients noticing.

---

## 3. Gateway vs load balancer vs reverse proxy vs service mesh

These overlap, and products blur the lines. The difference is mainly **what each is for**.

| | Reverse proxy | L7 load balancer | API gateway | Service mesh |
| --- | --- | --- | --- | --- |
| Main job | Forward requests to servers | Spread load across **copies** of a service | Front door for **APIs**: policies and routing across **many services** | Service-to-service traffic: mTLS, retries, balancing |
| Traffic | North-south | North-south | **North-south** | **East-west** |
| Understands | HTTP | HTTP | HTTP **plus API concepts**: consumers, keys, plans, versions | HTTP and gRPC between services |
| Typical extras | Caching, compression | Health checks, draining | **Auth, rate limits per client, aggregation, transformation, developer portal** | mTLS everywhere, traffic splitting, telemetry |
| Examples | Nginx | AWS ALB, HAProxy | Spring Cloud Gateway, Kong, Apigee, AWS API Gateway | Istio, Linkerd |

They are layered, not alternatives:

```mermaid
flowchart TB
    C["Clients"] --> LB["Load balancer<br/>(L4 or L7)"]
    LB --> GW1["Gateway instance 1"]
    LB --> GW2["Gateway instance 2"]
    GW1 --> S["Services<br/>(service-to-service traffic<br/>through the mesh)"]
    GW2 --> S
```

The gateway runs as **several instances**, with a [load balancer](./06-load-balancers.md) in front of them. Inside, the [service mesh](./08-service-mesh.md) handles calls between services.

---

## 4. What a gateway does

| Group | Job | Example |
| --- | --- | --- |
| **Routing** | Send each request to the right service | `/api/orders/**` → orders-service |
| | Rewrite paths and hosts | Strip `/api` before forwarding |
| | Versioning and canaries | `/v2/` → new service, or 5% of traffic to the new version |
| **Security** | Terminate TLS | One certificate for `api.example.com` |
| | **Authenticate** | Validate JWTs, check API keys |
| | Coarse authorization | "This route needs scope `orders.read`" |
| | Block attacks | WAF rules, IP allow and deny lists, body size limits |
| | CORS | One place for allowed origins |
| **Traffic control** | Rate limits and quotas | 100 requests per minute per user, 1 million per month per partner |
| | Spike protection | Smooth sudden bursts |
| **Resilience** | Timeouts, retries, circuit breakers | Fail fast when a service is down (see [Resilience Patterns](../microservices/01-resilience-patterns.md)) |
| **Transformation** | Add, remove, or change headers | Remove internal headers from responses, add a trace ID |
| | Protocol translation | REST/JSON outside, gRPC inside |
| **Composition** | Aggregate several calls into one | A "home screen" call that fetches user, orders, and offers |
| | Cache responses | Cache the product catalogue for 60 s |
| **Observability** | Access logs, metrics, traces | Requests, latency, and errors per route and per client |
| **API management** | Consumers, keys, plans, developer portal, analytics | A partner signs up, gets a key, sees its usage |

---

## 5. One request through the gateway

Most gateways run a **chain of filters** before and after calling the service.

```mermaid
sequenceDiagram
    participant C as Client
    participant G as API gateway
    participant S as orders-service
    C->>G: GET /api/orders/42 + token
    G->>G: 1. match route
    G->>G: 2. validate JWT
    G->>G: 3. rate limit: OK
    G->>G: 4. add trace ID, strip /api
    G->>S: GET /orders/42
    S-->>G: 200 + JSON
    G->>G: 5. clean headers, log
    G-->>C: 200 + JSON
```

If any "pre" step fails, the gateway answers **immediately** and the service never sees the request:

| Failed step | Answer |
| --- | --- |
| No route matches | 404 |
| Missing or invalid token | 401 |
| Token lacks the required scope | 403 |
| Over the rate limit | 429 with `Retry-After` |
| Service down or circuit open | 503, or a fallback response |
| Service too slow | 504 |

---

## 6. Routing

A route is **predicates** (when it matches) plus **filters** (what to do) plus a **destination**.

| Route on | Example | Use |
| --- | --- | --- |
| **Path** | `/api/orders/**` → orders | The most common |
| **Host** | `partners.example.com` → partner API | Different APIs per domain |
| **Method** | `GET /products/**` → read replicas service | Split reads and writes |
| **Header** | `X-Api-Version: 2` → orders-v2 | Header-based versioning |
| **Weight** | 95% → v1, 5% → v2 | Canary releases |
| **Client** | Partner A → dedicated pool | Isolate noisy or premium clients |

Destinations are usually **service names**, resolved through service discovery or Kubernetes DNS, not hard-coded IPs. The gateway then load-balances across the instances.

---

## 7. Authentication at the gateway

The gateway is the natural place for the **first** security check. The [OAuth](../security/iam/02-oauth.md) page covers tokens in depth. The gateway's part:

```mermaid
flowchart TB
    C["Client with access token"] --> G["Gateway:<br/>signature, expiry, issuer,<br/>audience, route scope"]
    G -->|"invalid"| R["401 / 403<br/>service never called"]
    G -->|"valid: forward token<br/>(or a narrower one)"| S["Service checks AGAIN:<br/>audience, scopes, business rules"]
```

| Pattern | How | When |
| --- | --- | --- |
| **Token relay** | Forward the same access token | Simple systems |
| **Token exchange** | Swap for a narrower token per service (RFC 8693) | Least privilege across many services |
| **Phantom token** | Clients hold an **opaque** token. The gateway swaps it for a **JWT** inside | Hide token contents from outside, keep fast checks inside |
| **API keys** | Identify the calling app, often with a plan | Partner and public APIs. Not user identity |
| **BFF with cookies** | Browser holds a session cookie. The BFF holds tokens and adds them | Web apps (see the BFF section in [OAuth](../security/iam/02-oauth.md)) |

:::warning[The gateway is the first check, not the only one]
If services trust anything that comes past the gateway, then any route mistake, or anyone who gets inside the network, reaches them unchecked. **Every service still validates the token** (audience and scopes). This is the zero trust rule from the OAuth page.
:::

---

## 8. Rate limiting and quotas

The gateway sees all traffic, so it is the right place to stop abuse and protect services. The [Rate Limiter](../system-design/05-rate-limiter.md) design explains the algorithms.

| Decision | Options |
| --- | --- |
| **Limit by** | User ID, API key, client app, IP address, or route |
| **Algorithm** | Token bucket (allows short bursts), sliding window |
| **Where counters live** | Shared store such as **Redis**, so every gateway instance sees the same count |
| **What to return** | **429 Too Many Requests**, with `Retry-After` and remaining-quota headers |
| **Plans** | Free: 100 per minute. Paid: 1,000 per minute. Partner: custom |

:::tip[Limits per instance vs shared limits]
Local counters on each gateway instance are fast but inexact: with 4 instances, a "100 per minute" limit can let through nearly 400. Shared counters in Redis are exact but add a network call. Many teams use shared counters for client quotas, and local limits as a cheap safety net against floods.
:::

---

## 9. Aggregation and the BFF pattern

A mobile home screen may need data from **five** services. Five calls from a phone on a slow network is slow and drains the battery. The gateway (or a BFF) can make those calls **inside the data centre** and return one response.

```mermaid
%%{init: {"sequence": {"actorMargin": 30, "width": 100}}}%%
sequenceDiagram
    participant M as Mobile
    participant B as BFF
    participant U as users
    participant O as orders
    participant R as offers
    M->>B: GET /home
    par in parallel
        B->>U: /users/me
        B->>O: /orders
        B->>R: /offers
    end
    U-->>B: profile
    O-->>B: orders
    R-->>B: offers
    B-->>M: one JSON
```

A **BFF** (Backend for Frontend) is a gateway-like layer built for **one type of client**:

```mermaid
flowchart TB
    WEB["Web app"] --> BW["Web BFF<br/>session cookies, full data"]
    MOB["Mobile app"] --> BM["Mobile BFF<br/>small payloads, aggregation"]
    PAR["Partners"] --> PG["Partner API gateway<br/>API keys, quotas, versioning"]
    BW --> SVC["Shared services"]
    BM --> SVC
    PG --> SVC
```

| Approach | Good | Watch out |
| --- | --- | --- |
| **One gateway for everything** | Simple, one place | Grows into a "god gateway" that every team must change |
| **BFF per client type** | Each client gets exactly what it needs. Owned by that client's team | Some duplication across BFFs |
| **Gateway per domain** | Each business area owns its entry point | More pieces to run |
| **GraphQL / federation** | Clients ask for exactly the fields they need, across services | Query cost control, caching is harder |

---

## 10. Patterns and anti-patterns

| Do | Don't |
| --- | --- |
| Keep the gateway **thin**: routing, security, limits, observability | Put **business logic** in the gateway ("if order total over 1000, call fraud service") |
| Let each team own its routes through config or code review | Make one central team a bottleneck for every API change |
| Make the gateway **stateless** and run several instances | Store sessions or business data in the gateway |
| Use timeouts and circuit breakers **per route** | Let one slow service tie up all gateway threads |
| Version APIs at the edge and keep old versions until clients move | Break clients by changing routes in place |
| Validate tokens at the gateway **and** in services | Trust everything behind the gateway |

:::warning[The gateway is on every request's path]
Every millisecond it adds is added to **every** call, and if it is down, **everything** is down. Keep filters fast, avoid blocking calls inside them (which is why Spring Cloud Gateway is built on non-blocking WebFlux by default), run instances in several zones, and isolate routes so one bad backend can't exhaust shared resources.
:::

---

## 11. Spring Cloud Gateway

In Spring Cloud Gateway, a **route** is an ID, **predicates**, **filters**, and a **URI**. `lb://orders-service` means "look up `orders-service` and load-balance across its instances".

```java
@Configuration
class GatewayRoutes {

    @Bean
    RouteLocator routes(RouteLocatorBuilder builder, KeyResolver userKey) {
        return builder.routes()
            .route("orders", r -> r
                .path("/api/orders/**")                                   // predicate
                .filters(f -> f
                    .stripPrefix(1)                                       // /api/orders/42 → /orders/42
                    .tokenRelay()                                         // forward the user's token
                    .requestRateLimiter(c -> c
                        .setRateLimiter(new RedisRateLimiter(10, 20))     // 10/s, bursts to 20
                        .setKeyResolver(userKey))                         // limit per user
                    .circuitBreaker(c -> c
                        .setName("orders")
                        .setFallbackUri("forward:/fallback/orders")))
                .uri("lb://orders-service"))                              // destination
            .route("payments", r -> r
                .path("/api/payments/**")
                .filters(f -> f.stripPrefix(1).tokenRelay())
                .uri("lb://payments-service"))
            .build();
    }

    @Bean
    KeyResolver userKey() {
        return exchange -> exchange.getPrincipal().map(Principal::getName);
    }
}
```

The gateway also needs to validate tokens, as an OAuth resource server:

```java
@Bean
SecurityWebFilterChain security(ServerHttpSecurity http) {
    return http
        .authorizeExchange(ex -> ex
            .pathMatchers("/actuator/health/**").permitAll()
            .pathMatchers(HttpMethod.GET, "/api/orders/**").hasAuthority("SCOPE_orders.read")
            .anyExchange().authenticated())
        .oauth2ResourceServer(rs -> rs.jwt(Customizer.withDefaults()))
        .build();
}
```

| Concept | Meaning |
| --- | --- |
| **Predicate** | When a route matches: `Path`, `Host`, `Method`, `Header`, `Query`, `Weight`, `After` (time) |
| **GatewayFilter** | Applies to one route: `StripPrefix`, `RewritePath`, `AddRequestHeader`, `RequestRateLimiter`, `CircuitBreaker`, `Retry`, `TokenRelay` |
| **GlobalFilter** | Applies to all routes: logging, trace IDs, custom checks |
| **Variants** | The default is reactive (WebFlux). A Spring MVC (servlet) variant also exists |

Routes can also be written in YAML. Recent Spring Cloud releases renamed the gateway starters and the YAML property prefixes, so check the reference docs for the version you use.

---

## 12. Products

| Product | Type | Notes |
| --- | --- | --- |
| **Spring Cloud Gateway** | Library you deploy | Natural fit for Spring teams. Routes in Java or YAML |
| **Kong** | Self-hosted or SaaS (software as a service) | Built on Nginx, large plugin ecosystem |
| **Apigee** (Google) | Managed API management | Strong analytics, monetization, developer portal |
| **AWS API Gateway** | Managed | Pay per request, integrates with Lambda and IAM |
| **Azure API Management** | Managed | Policies in XML, developer portal |
| **Envoy-based** (Envoy Gateway, Emissary, Gloo) | Self-hosted | High performance, Kubernetes native |
| **Nginx, Traefik** | Reverse proxy with gateway features | Simpler needs |
| **Kubernetes Gateway API** | A **standard spec**, not a product | Describes gateways and routes in Kubernetes. Many products implement it |

| Choose | When |
| --- | --- |
| A managed gateway | You want no servers to run, and pay per request is fine |
| A self-hosted gateway | High volume (managed pricing grows), strict latency, or on-premises |
| Spring Cloud Gateway | Custom Java logic in filters and a Spring-skilled team |
| Full API management | You publish APIs to partners or the public, with keys, plans, and a portal |

---

## 13. When it goes wrong

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| **404** from the gateway | No route matched: wrong path, missing prefix strip, route order | Check predicates and order |
| **401** everywhere | Wrong issuer, audience, or the gateway can't fetch signing keys | Check JWT settings and network access to the keys URL |
| **429** for normal users | Limits too low, or many users share one key (same IP behind NAT) | Limit by user, not IP. Raise limits |
| **503** or fallback responses | Circuit breaker open, or no instances found by service discovery | Check the backend and discovery |
| **504** | Backend slower than the route timeout | Fix the slow call, or set a realistic timeout per route |
| Gateway latency rising for all routes | A blocking call in a filter, or one slow backend tying up shared resources | Make filters non-blocking, per-route timeouts and bulkheads |
| CORS errors | CORS configured in both gateway and services, or neither | Configure it in **one** place, usually the gateway |
| Wrong client IP in services | Forwarded headers not passed or not trusted | Pass `X-Forwarded-For`, trust only the gateway |

---

## 14. Interview questions

### 1. What is an API gateway, and why use one?

**In short:** A single entry point for clients that routes each request to the right service and handles shared concerns: authentication, rate limiting, TLS, logging, and transformation.

It hides the internal layout of services from clients, removes duplicated cross-cutting code from every service, reduces client round trips through aggregation, and shrinks the attack surface. The cost is an extra hop that must be fast and highly available.

### 2. API gateway vs load balancer vs service mesh?

**In short:** A load balancer spreads traffic across copies of a service. A gateway is the API front door, applying policies and routing across many services. A mesh manages service-to-service traffic inside.

They are layered: load balancer in front of the gateway instances, gateway for north-south traffic, mesh for east-west traffic. Products overlap, so the question is really which job each layer does.

### 3. Should authentication happen at the gateway or in each service?

**In short:** Both. The gateway rejects bad tokens early. Each service validates again, including audience and scopes, because trusting the network is unsafe.

The gateway can also swap tokens: an opaque token outside for a JWT inside (phantom token), or a narrower token per service (token exchange).

### 4. What is the BFF pattern?

**In short:** A separate backend layer for each type of client (web, mobile, partners), shaped to that client's needs and usually owned by that client's team.

It avoids one general-purpose API that serves no client well, lets mobile get small aggregated payloads, and lets the web BFF keep tokens server-side with cookies. The cost is some duplication.

### 5. How do you rate limit across many gateway instances?

**In short:** Keep counters in a shared store like Redis with a token bucket or sliding window, keyed by user or API key, and return 429 with `Retry-After`.

Local per-instance counters are faster but inexact. A common mix is shared counters for client quotas plus a cheap local limit as a flood guard.

### 6. What should NOT go in an API gateway?

**In short:** Business logic and business data.

Once the gateway decides discounts, validates orders, or stores state, it becomes a shared monolith every team must change and a single point of failure for business rules. Keep it to routing, security, limits, transformation, and observability.

### 7. How does a gateway help with API versioning and canary releases?

**In short:** It routes by path, header, or weight, so `/v1` and `/v2` can go to different services, or a small percentage of traffic can go to a new version.

Old versions stay available until clients migrate, and canaries can be rolled back by changing a weight, with no client change.

### 8. The gateway is a single point of failure. How do you make it reliable?

**In short:** Run it stateless, as several instances across zones behind a load balancer, keep filters fast and non-blocking, and isolate routes with timeouts, circuit breakers, and bulkheads.

Store rate limit counters and config outside the instances, and keep a fallback for the shared stores it depends on (for example, allow traffic if Redis is down, with local limits as a guard).

### 9. Managed gateway (AWS API Gateway, Apigee) or self-hosted (Spring Cloud Gateway, Kong)?

**In short:** Managed when you want no servers and pay-per-request suits your volume. Self-hosted when volume is high, latency is tight, you need custom logic, or you run on-premises.

Full API management products also give developer portals, keys, plans, and billing, which matter for public and partner APIs.

---

:::info[Where to next]
The gateway handles traffic **coming in**. Next, [Service Mesh](./08-service-mesh.md) covers traffic **between** services: mTLS, retries, and traffic splitting without changing code. For the security side, see [OAuth 2.0 in Depth](../security/iam/02-oauth.md), and for the algorithms behind limits, see [Rate Limiter](../system-design/05-rate-limiter.md).
:::

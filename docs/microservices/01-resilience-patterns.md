---
id: resilience-patterns
slug: /microservices/resilience-patterns
title: Resilience Patterns
sidebar_label: 1. Resilience Patterns
description: How to keep microservices working when their dependencies fail, covering cascading failures, timeouts, retries with backoff and jitter, circuit breakers, fallbacks, bulkheads, load shedding, idempotency, Resilience4j in Spring Boot, where to put each pattern, and testing with chaos, with diagrams.
---

# Resilience Patterns

The [Service Mesh](../networking/08-service-mesh.md) page showed that retries and timeouts can be set as policy for every call. This page explains **why** those patterns exist, how each one works inside, and how to combine them in a Spring Boot service. In a system of many services, something is **always** failing somewhere. Resilience is not about preventing failures. It is about stopping **one** failure from spreading into **everyone's** failure.

We will use one picture all the way through: **the electrical system of a house**.

- A **kettle timer** switches the kettle off after a few minutes, even if nobody is watching.
- A **circuit breaker** in the fuse box trips when a faulty device draws too much current, and protects the rest of the house. After a while you try switching it on again.
- The house has **separate circuits** for the kitchen and the bedrooms, so a fault in the kitchen doesn't plunge the bedrooms into darkness.
- When the power company fails, a **backup generator** keeps the essentials running: the fridge and a few lights, not the sauna.
- If the switch doesn't work the first time, you **wait a moment and try again**, but you don't keep flicking it a hundred times a second.

Those are the patterns: the timer is a **timeout**, the fuse box is a **circuit breaker**, separate circuits are **bulkheads**, the generator is a **fallback**, and trying again calmly is **retry with backoff**.

:::tip[The one idea]
**Assume every call to another service can be slow, fail, or never answer.** Put a time limit on it, retry only what is safe, stop calling something that is clearly broken, keep each dependency's damage inside its own box, and decide in advance what to do when it fails.
:::

---

## 1. The map: all the words on one page

Come back to this table whenever a word confuses you. Each one is explained further down.

| Word | Meaning | House picture |
| --- | --- | --- |
| **Resilience** | Continuing to work, perhaps in a reduced way, while parts fail | The house stays usable during a fault |
| **Cascading failure** | One failing service causing its callers to fail, and so on up the chain | One short circuit blacking out the street |
| **Timeout** | A maximum time to wait for a call | The kettle timer |
| **Deadline** | A total time budget for a whole request, passed down to every call it makes | "Dinner must be ready by 8, whatever happens" |
| **Retry** | Trying a failed call again | Flicking the switch again |
| **Backoff** | Waiting longer between each retry | Waiting a bit longer each time |
| **Jitter** | Adding randomness to the wait, so clients don't retry at the same moment | Not everyone on the street tries at exactly 8:00 |
| **Retry storm** | Retries multiplying load on a struggling service until it collapses | Everyone hammering the switch at once |
| **Circuit breaker** | Stops calling a failing dependency for a while, failing fast instead | The fuse box |
| **Fallback** | What to return when the real call fails | The backup generator |
| **Bulkhead** | Separate resource limits per dependency, so one can't use up everything | Separate circuits per room |
| **Load shedding** | A server rejecting extra work early, to keep serving what it can | Switching off the sauna when power is short |
| **Backpressure** | A slow consumer signalling producers to slow down | "Stop sending, I'm full" |
| **Idempotency** | Doing an operation twice has the same effect as once | Pressing "on" twice still means "on" |
| **Graceful degradation** | Dropping non-essential features to keep the core working | Fridge on, sauna off |
| **Chaos engineering** | Causing failures on purpose to test resilience | A planned fire drill |

---

## 2. How one failure becomes everyone's failure

The most dangerous failure isn't a service that is **down**. It is a service that is **slow**. A down service fails fast. A slow one makes every caller **wait**, holding a thread, a connection, and memory while it waits.

```mermaid
flowchart TB
    P["payments: slow, 30 s per call<br/>(database lock)"] --> O["orders: all 200 threads<br/>stuck waiting on payments"]
    O --> O2["orders can't answer anything,<br/>even requests that don't need payments"]
    O2 --> G["gateway: threads stuck waiting on orders"]
    G --> U["Whole site down<br/>because ONE dependency got slow"]
```

| Step | What happens |
| --- | --- |
| 1 | payments slows down |
| 2 | orders' calls to payments wait. No timeout, so they wait a long time |
| 3 | orders' thread pool fills up with waiting threads |
| 4 | orders stops answering **all** requests, including ones that never touch payments |
| 5 | The same happens to orders' callers. The failure climbs up the chain |

Every pattern on this page breaks one link in that chain.

| Pattern | Breaks the chain by |
| --- | --- |
| **Timeout** | Freeing the thread after a short wait |
| **Circuit breaker** | Not calling payments at all while it is broken |
| **Bulkhead** | Letting payments use only 20 of orders' 200 threads |
| **Fallback** | Still giving the user something useful |
| **Load shedding** | Letting payments reject extra work instead of slowing for everyone |

---

## 3. Timeouts: the first and most important pattern

**Every** network call needs a timeout. Many HTTP clients, JDBC drivers, and socket APIs wait **forever** by default.

| Timeout | Limits | Example |
| --- | --- | --- |
| **Connect timeout** | Opening the TCP connection | 1 to 2 s (see [TCP](../networking/02-tcp.md)) |
| **Read / response timeout** | Waiting for the answer | Based on the dependency's normal latency |
| **Connection pool wait** | Waiting for a free connection | HikariCP `connection-timeout` |
| **Overall request deadline** | The whole incoming request, including all its calls | The gateway's route timeout |

### Choosing the value

Set the read timeout a little above the dependency's **normal slowest** time (for example its p99 latency, the time 99% of calls finish within), not at a round "safe" number like 30 seconds.

```text
payments p99 latency = 300 ms
read timeout         = 800 ms   ← enough for normal slow calls, not for a stuck one
```

### Timeouts must shrink as you go deeper

```mermaid
flowchart TB
    GW["Gateway: 3 s for the whole request"] --> O["orders: has about 2.8 s left<br/>calls payments with 1 s timeout"]
    O --> P["payments: calls the bank<br/>with 700 ms timeout"]
```

If an inner timeout is **longer** than the outer one, the outer caller gives up while the inner service keeps working on an answer nobody will ever read. Even better is a **deadline**: pass the time remaining down the chain (gRPC does this built in), so each service knows how long it really has.

```java
HttpClient http = HttpClient.newBuilder()
    .connectTimeout(Duration.ofSeconds(1))
    .build();
var factory = new JdkClientHttpRequestFactory(http);
factory.setReadTimeout(Duration.ofMillis(800));

RestClient payments = RestClient.builder()
    .baseUrl("http://payments")
    .requestFactory(factory)
    .build();
```

---

## 4. Retries: only what is safe, and not too much

Many failures are **brief**: a dropped connection, a pod restarting, a moment of overload. Trying again often works.

### When to retry

| Retry | Don't retry |
| --- | --- |
| Connection refused or reset, timeouts | **400, 401, 403, 404, 422**: the request is wrong, it will fail again |
| **503** Service Unavailable, **429** (after `Retry-After`) | Errors from business rules ("insufficient funds") |
| Idempotent calls: GET, PUT, DELETE | **Non-idempotent** calls (POST) **without** an idempotency key |

### Backoff and jitter

Retrying instantly hits a struggling service again while it is still struggling. **Exponential backoff** waits longer each time. **Jitter** adds randomness so thousands of clients don't all retry at the same instant.

```mermaid
flowchart TB
    A["Attempt 1 fails"] --> W1["wait about 200 ms<br/>(random 100 to 300)"]
    W1 --> B["Attempt 2 fails"]
    B --> W2["wait about 400 ms<br/>(random 200 to 600)"]
    W2 --> C["Attempt 3 fails"]
    C --> STOP["Give up: return the error<br/>or use the fallback"]
```

### Retry storms

Retries add load exactly when a service can least handle it. Across layers, they **multiply**:

```mermaid
flowchart TB
    G["Gateway: 3 attempts"] --> O["orders: 3 attempts each"]
    O --> P["payments: 3 attempts each to the bank"]
    P --> BANK["The bank gets up to 3 × 3 × 3 = 27 calls<br/>for ONE user click"]
```

| Rule | Why |
| --- | --- |
| Retry in **one layer** per call, usually closest to the failure | Avoids multiplication |
| Keep attempts small: 2 or 3 in total | Most transient failures clear on the first retry |
| Use a **retry budget**: retries at most, say, 10% of normal traffic | Stops retries from doubling load during an outage |
| Combine with a **circuit breaker** | Stops retrying when the dependency is clearly down |

---

## 5. Circuit breaker: stop calling what is broken

If payments has failed the last 50 calls, the 51st will almost certainly fail too. Calling it anyway wastes the caller's time and adds load to a service trying to recover. A **circuit breaker** watches the results and, past a threshold, **fails fast** without calling.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: failure or slow-call rate over threshold
    Open --> HalfOpen: wait time passes (for example 30 s)
    HalfOpen --> Closed: trial calls succeed
    HalfOpen --> Open: trial calls fail
```

| State | Behaviour | House picture |
| --- | --- | --- |
| **Closed** | Calls go through normally. Results are counted in a sliding window | Power on |
| **Open** | Calls are **rejected at once** (or go to the fallback). The dependency gets time to recover | Breaker tripped |
| **Half-open** | A few **trial** calls are let through to test if it has recovered | Carefully switching it back on |

| Setting (Resilience4j name) | Meaning | Typical |
| --- | --- | --- |
| `sliding-window-size` | How many recent calls (or seconds) to look at | 20 to 100 calls |
| `minimum-number-of-calls` | Don't judge until this many calls happened | 10 |
| `failure-rate-threshold` | Percentage of failures that opens the breaker | 50% |
| `slow-call-duration-threshold` / `slow-call-rate-threshold` | Calls slower than this count as bad, and this rate opens it | 2 s / 50% |
| `wait-duration-in-open-state` | How long to stay open before testing | 10 to 60 s |
| `permitted-number-of-calls-in-half-open-state` | Trial calls | 3 to 10 |

:::note[Count slow calls, not just errors]
A dependency that answers every call **successfully but in 20 seconds** is just as harmful as one that errors. Configure the **slow-call** threshold, or the breaker will stay closed while your threads pile up.
:::

---

## 6. Fallbacks: what to do instead

When a call fails, or the circuit is open, decide **in advance** what the user gets.

| Fallback | Example | Good for |
| --- | --- | --- |
| **Cached or stale data** | Last known product price, recommendations from an hour ago | Reads where slightly old data is fine |
| **Default value** | Empty recommendations list, standard shipping estimate | Optional parts of a page |
| **Degrade the feature** | Hide "customers also bought". The page still works | Non-essential features |
| **Accept and finish later** | "Payment pending", queue the work, confirm by email | Writes that can complete asynchronously |
| **Fail fast with a clear error** | 503 with `Retry-After` | When nothing sensible can replace the answer |

:::warning[A fallback must not hide real problems]
A fallback that silently returns "0 items in stock" or "payment succeeded" is worse than an error. Fallbacks must be **honest** about what happened, and every fallback use should be **logged and counted** in metrics so someone notices.
:::

---

## 7. Bulkheads: keep each failure in its own box

Ships are divided into watertight compartments, called bulkheads, so one hole doesn't sink the whole ship. In a service, a bulkhead **limits how much of your resources one dependency can use**.

```mermaid
flowchart TB
    subgraph NOBH["Without bulkheads"]
        direction TB
        T1["200 shared threads"] --> X1["all 200 stuck on slow payments"]
        X1 --> Y1["Search, catalogue, profile:<br/>no threads left, all fail"]
    end
    subgraph BH["With bulkheads"]
        direction TB
        T2["payments: max 20 concurrent calls"] --> X2["20 stuck, the 21st rejected at once"]
        T3["Other 180 threads free"] --> Y2["Search, catalogue, profile<br/>keep working"]
    end
    NOBH ~~~ BH
```

| Kind | How | Trade-off |
| --- | --- | --- |
| **Semaphore bulkhead** | Cap the number of **concurrent** calls to a dependency. Extra callers are rejected or wait briefly | Cheap. Uses the caller's thread |
| **Thread pool bulkhead** | Each dependency gets its **own** thread pool and queue | Stronger isolation. More threads, async code |
| **Separate connection pools** | A separate HTTP or database pool per dependency | Natural with most clients |
| **Separate deployments** | Run critical and non-critical traffic on different instances | Strongest isolation. More cost |

---

## 8. Protecting yourself: load shedding and backpressure

The patterns so far protect a **caller** from its dependencies. A service also needs to protect **itself** from too much incoming work.

| Technique | How |
| --- | --- |
| **Rate limiting** | Cap requests per client (often at the [gateway](../networking/07-api-gateways.md)), answer **429** |
| **Load shedding** | When overloaded, reject extra requests **early** with **503**, instead of accepting everything and becoming slow for everyone |
| **Priority shedding** | Under load, drop low-priority work first (analytics, recommendations) and keep checkout |
| **Adaptive concurrency limits** | Measure latency and automatically lower the number of requests in progress when latency rises |
| **Bounded queues** | Every queue has a maximum size. An unbounded queue just turns overload into memory exhaustion and long waits |
| **Backpressure** | Slow consumers signal producers to slow down (Kafka consumer lag, reactive streams `request(n)`) |

:::tip[Fast rejection beats slow success]
A service that answers 30% of requests with a fast 503 and 70% normally is far healthier than one that accepts 100% and answers all of them in 40 seconds. Callers can retry or fall back on a fast 503. They can't do anything useful while waiting.
:::

---

## 9. Idempotency: making retries safe

Retries are only safe if repeating a request does no harm. For operations that aren't naturally idempotent (charging a card), make them idempotent with an **idempotency key**:

```mermaid
sequenceDiagram
    participant O as orders
    participant P as payments
    participant DB as payments DB
    O->>P: POST /charges, key ord-42
    P->>DB: key new: charge, save result
    P--xO: response lost
    O->>P: retry, same key ord-42
    P->>DB: key seen: load result
    P-->>O: saved result, no 2nd charge
```

The [Transactions Across Services](../system-design/03-distributed-transactions.md) page covers idempotent consumers and exactly-once processing in more depth.

---

## 10. Combining the patterns

Each pattern covers a different failure. Used together, the order matters. In Resilience4j's default order, the **retry** wraps everything, so each retry attempt passes through the circuit breaker and the other limits:

```mermaid
flowchart TB
    R["Retry<br/>try again on retryable failures"] --> CB["Circuit breaker<br/>fail fast if open"]
    CB --> RL["Rate limiter<br/>max N calls per period"]
    RL --> TL["Time limiter<br/>give up after T (async calls)"]
    TL --> BH["Bulkhead<br/>max concurrent calls"]
    BH --> CALL["The actual call"]
    CALL -.->|"failure"| FB["Fallback<br/>when everything above gives up"]
```

| Failure | Pattern that handles it |
| --- | --- |
| A single dropped connection | Retry |
| The dependency hangs | Timeout |
| The dependency is down for minutes | Circuit breaker + fallback |
| The dependency is slow and eating threads | Timeout + bulkhead + slow-call circuit breaker |
| Too much traffic coming in | Rate limiting, load shedding |
| A retried write | Idempotency key |

---

## 11. In code: Resilience4j with Spring Boot

**Resilience4j** is the standard Java library for these patterns. Add `resilience4j-spring-boot3` and Spring AOP, then configure instances by name:

```yaml
resilience4j:
  circuitbreaker:
    instances:
      payments:
        sliding-window-type: COUNT_BASED
        sliding-window-size: 20
        minimum-number-of-calls: 10
        failure-rate-threshold: 50
        slow-call-duration-threshold: 2s
        slow-call-rate-threshold: 50
        wait-duration-in-open-state: 30s
        permitted-number-of-calls-in-half-open-state: 3
  retry:
    instances:
      payments:
        max-attempts: 3                     # includes the first call
        wait-duration: 200ms
        enable-exponential-backoff: true
        exponential-backoff-multiplier: 2
        enable-randomized-wait: true        # jitter
        retry-exceptions:
          - java.io.IOException
          - org.springframework.web.client.ResourceAccessException
        ignore-exceptions:
          - com.example.payments.PaymentDeclinedException
  bulkhead:
    instances:
      payments:
        max-concurrent-calls: 20
        max-wait-duration: 0                # reject at once when full
```

```java
@Service
class PaymentGateway {

    private final RestClient payments;

    PaymentGateway(RestClient payments) { this.payments = payments; }

    @Retry(name = "payments")
    @CircuitBreaker(name = "payments", fallbackMethod = "pending")
    @Bulkhead(name = "payments")
    public PaymentResult charge(ChargeRequest req) {
        return payments.post()
            .uri("/charges")
            .header("Idempotency-Key", req.orderId() + "-pay")   // makes the retry safe
            .body(req)
            .retrieve()
            .body(PaymentResult.class);
    }

    // Circuit open: don't even try, mark as pending and finish later
    private PaymentResult pending(ChargeRequest req, CallNotPermittedException e) {
        return PaymentResult.pending(req.orderId());
    }

    // Any other failure after retries
    private PaymentResult pending(ChargeRequest req, Throwable t) {
        return PaymentResult.pending(req.orderId());
    }
}
```

| Point | Detail |
| --- | --- |
| Fallback signature | Same parameters, plus the exception as the last parameter. The most specific exception type wins |
| Time limits | `@TimeLimiter` only works on **async** methods (`CompletableFuture`). For normal blocking calls, rely on the HTTP client's timeouts |
| Watching it | Actuator exposes breaker states and metrics: `resilience4j.circuitbreaker.state`, call counts, and failure rates. Alert when breakers open |
| Spring's own support | Spring Cloud Circuit Breaker offers a common API over Resilience4j. Spring Framework 7 also added basic `@Retryable` and `@ConcurrencyLimit` in the core |

---

## 12. Where to put each pattern

| Pattern | In code (Resilience4j) | In the service mesh | At the gateway |
| --- | --- | --- | --- |
| Timeouts | Yes | Yes | Yes, per route |
| Retries | Yes | Yes | Sometimes |
| Circuit breaking | Yes, with fallbacks | Outlier detection, connection limits | Yes |
| **Fallbacks with business meaning** | **Yes, only here** | No | Limited |
| Bulkheads | Yes | Connection pool limits | Per-route limits |
| Rate limiting per client | Possible | Limited | **Best place** |

The rule from the [Service Mesh](../networking/08-service-mesh.md) page applies: choose **one layer** to retry each call, and put anything that needs business knowledge in code.

---

## 13. Testing resilience

Resilience you haven't tested is a guess.

| Method | How |
| --- | --- |
| **Unit and integration tests** | WireMock or Testcontainers with **Toxiproxy** to add delays, errors, and dropped connections, then check timeouts, retries, and fallbacks |
| **Fault injection** | The mesh adds delays or errors to a percentage of real calls in staging |
| **Chaos engineering** | Kill pods, block a dependency, or add latency in production-like environments, with a hypothesis and a stop button |
| **Game days** | The team practises a planned failure together, including the on-call response |
| **Load tests** | Find where load shedding starts and whether the service recovers after the load drops |

---

## 14. Common mistakes

| Mistake | Result | Fix |
| --- | --- | --- |
| No timeout on an HTTP client or JDBC call | Threads hang for ever during an incident | Set connect and read timeouts everywhere |
| Inner timeout longer than outer | Wasted work after the caller gave up | Shrink timeouts down the chain, use deadlines |
| Retrying 4xx errors | Pointless load, slower errors | Retry only transient failures |
| Retrying POST with no idempotency key | Duplicate orders or payments | Idempotency keys |
| Retries at every layer | Retry storms | One layer, small attempts, retry budget |
| Breaker counts only errors | Slow dependency never trips it | Slow-call threshold |
| Fallback hides failures silently | Wrong data, nobody notices | Honest fallbacks, metrics, alerts |
| One shared thread pool for every dependency | One slow dependency takes everything down | Bulkheads |
| Unbounded queues | Overload becomes memory exhaustion | Bounded queues, load shedding |
| Health check includes dependencies | One dependency down removes every instance (see [Load Balancers](../networking/06-load-balancers.md)) | Check only the instance itself |

---

## 15. Interview questions

### 1. What is a cascading failure, and how do you prevent it?

**In short:** One slow or failing service makes its callers wait and fail, and the failure climbs up the call chain. Prevent it with timeouts, circuit breakers, bulkheads, and fallbacks.

Slow is worse than down, because waiting callers hold threads and connections. Timeouts free them, bulkheads cap how much one dependency can take, circuit breakers stop calling a broken dependency, and load shedding keeps each service from accepting more than it can handle.

### 2. How does a circuit breaker work?

**In short:** It counts failures and slow calls in a sliding window. Past a threshold it opens and fails fast, after a wait it lets a few trial calls through, and it closes again if they succeed.

It protects the caller from waiting on something broken, and gives the dependency room to recover. Configure slow-call thresholds, not just errors, and pair it with a fallback.

### 3. When should you retry, and how?

**In short:** Retry transient failures (timeouts, resets, 503) on idempotent operations, with a few attempts, exponential backoff, and jitter.

Never retry client errors like 400 or 404. Retry in one layer only, use a retry budget so retries can't double the load during an outage, and make writes idempotent with keys.

### 4. Why add jitter to backoff?

**In short:** Without randomness, all clients that failed at the same moment retry at the same moment, hitting the recovering service with synchronized waves.

Jitter spreads retries over time, so the service sees a smooth trickle instead of spikes.

### 5. What is a bulkhead?

**In short:** A separate limit on resources per dependency (concurrent calls, threads, or connections), so one slow dependency can't use up everything.

With a 20-call bulkhead on payments, a payments outage blocks at most 20 calls. The rest of the service keeps serving search, catalogue, and profile requests.

### 6. How do you choose a timeout value?

**In short:** A little above the dependency's normal slowest latency (for example its p99), and always shorter than the caller's own remaining time.

Timeouts must shrink down the call chain. Passing a deadline (remaining time) to each downstream call is even better, so no service works on a request whose caller already gave up.

### 7. What makes a good fallback?

**In short:** Something honest and useful: cached data, a sensible default, a hidden optional feature, or "accepted, will finish later", never a fake success.

Every fallback should be counted and alerted on. Writes usually can't fall back to a fake answer, so queue them or fail clearly.

### 8. Should resilience logic live in code or in the service mesh?

**In short:** Simple, uniform timeouts, retries, and outlier detection fit the mesh. Anything that needs business knowledge, like fallbacks, belongs in code.

Whatever you choose, retry in only one layer for each call. Many teams use the mesh for mTLS and basic timeouts, and Resilience4j for breakers with fallbacks.

### 9. What is load shedding, and why reject requests on purpose?

**In short:** When overloaded, a service rejects extra requests early with 503, so it can still answer the rest quickly.

Accepting everything makes every request slow, which triggers timeouts and retries upstream and makes the overload worse. Fast rejection gives callers a clear signal to back off, retry elsewhere, or fall back.

### 10. How do you test that your resilience setup works?

**In short:** Inject the failures on purpose: delays, errors, and dropped connections in tests (WireMock, Toxiproxy), mesh fault injection in staging, and controlled chaos experiments.

Check that timeouts fire, breakers open and close, fallbacks return the right thing, and the service recovers on its own when the dependency comes back.

---

:::info[Where to next]
Many of these failures are easier to handle when services talk through events instead of direct calls. [Kafka](./02-kafka.md) explains how. To see failures as they happen, read [Observability](./03-observability.md). For consistency across services when calls fail halfway, see [Transactions Across Services](../system-design/03-distributed-transactions.md).
:::

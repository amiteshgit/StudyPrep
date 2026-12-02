---
id: kafka
slug: /microservices/kafka
title: Kafka
sidebar_label: 2. Kafka
description: How Apache Kafka works, covering topics, partitions and offsets, producers, keys and acks, brokers and replication, consumer groups and rebalancing, offset commits and delivery guarantees, exactly-once, ordering, error handling and dead letter topics, performance, Spring Kafka code, Kafka vs RabbitMQ, and troubleshooting, with diagrams.
---

# Kafka

The [Resilience Patterns](./01-resilience-patterns.md) page was about surviving failures in **direct calls**: orders calls payments and waits. Another way to connect services is with **events**: orders writes "order placed" somewhere durable, and anyone interested reads it **when they are ready**. If a reader is down for an hour, nothing is lost: it catches up later. **Apache Kafka** is the most widely used system for this. It sits at the heart of event-driven microservices, data pipelines, and streaming.

We will use one picture all the way through: **a library of notebooks where nothing is ever torn out**.

- Each subject has its own **notebook** (a **topic**). Writers only ever **add lines at the end**. Nothing is edited or removed early.
- A popular notebook is split into several **volumes** (**partitions**), so many people can write and read at once.
- Every line has a **line number** (an **offset**).
- Each reader keeps a **bookmark** (a **committed offset**), so they can stop and continue later from the same place.
- A **reading club** (a **consumer group**) shares the volumes between its members, so the club reads faster together. Another club reads the same notebook **independently**, with its own bookmarks.
- Every volume has **copies in several library branches** (**replication**), so a fire in one branch loses nothing.

:::tip[The one idea]
Kafka is a **distributed, replicated, append-only log**. Producers add events to the end. Events stay for a set time, **whether or not** anyone has read them. Consumers read at their own pace and remember their position. That simple design gives you durability, replay, many independent readers, and very high throughput.
:::

---

## 1. The map: all the words on one page

Come back to this table whenever a word confuses you. Each one is explained further down.

| Word | Meaning | Library picture |
| --- | --- | --- |
| **Event** / **record** / **message** | One fact: a key, a value, a timestamp, and headers | One line in a notebook |
| **Topic** | A named stream of events, such as `orders` | A notebook for one subject |
| **Partition** | One ordered, append-only piece of a topic | One volume of the notebook |
| **Offset** | The position of an event inside its partition | A line number |
| **Broker** | One Kafka server. A cluster has several | One library branch |
| **Producer** | An app that writes events | A writer |
| **Consumer** | An app that reads events | A reader |
| **Consumer group** | Consumers that share the work of reading a topic | A reading club |
| **Committed offset** | The saved position of a group in each partition | A bookmark |
| **Replication factor** | How many copies of each partition exist | Copies in how many branches |
| **Leader / follower** | The copy that takes reads and writes / the copies that follow it | The main copy / backup copies |
| **ISR** | In-Sync Replicas - copies that are fully up to date | Backup copies with no missing lines |
| **Retention** | How long events are kept | How long volumes stay on the shelf |
| **Compaction** | Keeping only the latest event per key | Keeping only the newest line for each customer |
| **Rebalance** | Re-sharing partitions when consumers join or leave | The club re-dividing the volumes |
| **Consumer lag** | How far a group is behind the newest event | Pages still unread |
| **DLT** | Dead Letter Topic - where events that keep failing are parked | A "problem pages" tray |
| **KRaft** | Kafka Raft - Kafka's built-in way of managing cluster metadata, replacing ZooKeeper | The libraries' own head office |

---

## 2. What Kafka is, and how it differs from a queue

```mermaid
flowchart TB
    P1["orders-service<br/>(producer)"] -->|"OrderPlaced"| T["Topic: orders<br/>partition 0 | partition 1 | partition 2"]
    P2["checkout-service<br/>(producer)"] --> T
    T --> G1["Group: billing<br/>reads everything once"]
    T --> G2["Group: shipping<br/>reads everything once"]
    T --> G3["Group: analytics<br/>reads everything, hours later"]
```

Each **consumer group** gets **every** event, independently. Inside a group, the events are **shared** among its members.

| | Traditional queue (RabbitMQ, SQS) | Kafka |
| --- | --- | --- |
| After a message is read | **Deleted** | **Kept** until retention ends (hours, days, forever) |
| Many independent readers | Copy into one queue per reader | **Built in**: each group has its own offsets |
| Replay old events | No | **Yes**: move the offset back |
| Ordering | Usually per queue, weakened by many consumers | **Per partition**, strict |
| Tracking position | The broker tracks each message | The consumer tracks **one number per partition** |
| Per-message routing, priorities, delays | Rich | Limited |
| Throughput | High | **Very high**: millions of events per second |

Kafka is best when events are **facts** that several systems care about, and when you may want to **replay** them. A classic queue is best for **tasks** that one worker should do once, with features like per-message delays and priorities.

---

## 3. Topics, partitions, and offsets

A topic is split into **partitions**. Each partition is an **ordered log** on disk. New events go to the end and get the next offset.

```text
Topic: orders
partition 0:  [0] [1] [2] [3] [4] [5] [6]  ← new events added here
partition 1:  [0] [1] [2] [3]
partition 2:  [0] [1] [2] [3] [4]
```

| Fact | Consequence |
| --- | --- |
| Order is guaranteed **within** a partition | Not across the whole topic |
| Offsets are per partition | "Offset 3" means nothing without the partition number |
| Partitions are spread across brokers | A topic can be bigger and faster than one machine |
| Partitions are the unit of parallelism | A group can have at most **one active consumer per partition** |

### Retention and compaction

| Policy | Keeps | Use for |
| --- | --- | --- |
| **Delete** (time or size) | Everything for, say, 7 days, then deletes old segments | Event streams: orders placed, clicks |
| **Compact** | At least the **latest event for each key**, forever | Current state: latest address per customer, a changelog of a table |

A compacted topic works like a table you can replay: read it from the start and you rebuild the latest value for every key. Sending an event with a key and an **empty value** (a **tombstone**) deletes that key.

---

## 4. Producers: keys, batching, and acks

### Which partition does an event go to?

```mermaid
flowchart TB
    E["Event: key = customer-17<br/>value = OrderPlaced"] --> H{"Has a key?"}
    H -->|"yes"| HP["partition = hash(key) mod 3<br/>same key → same partition, always"]
    H -->|"no"| ST["Spread across partitions<br/>(sticky batches for efficiency)"]
    HP --> P1["partition 1"]
```

**The key decides ordering.** All events with the same key go to the same partition, so they are read in order. Use the ID whose events must stay in order: order ID, customer ID, account ID.

### Batching

Producers don't send each event alone. They collect events into **batches** per partition, compress them, and send them together.

| Setting | Meaning |
| --- | --- |
| `batch.size` | Maximum bytes per batch |
| `linger.ms` | How long to wait for a batch to fill. A few milliseconds greatly increase throughput |
| `compression.type` | `lz4` or `zstd` usually give a good balance |

### Acks: when is a write "done"?

| `acks` | The producer waits for | Risk |
| --- | --- | --- |
| `0` | Nothing | Events can vanish silently |
| `1` | The leader to write it | Lost if the leader dies before followers copy it |
| **`all`** | The leader **and all in-sync replicas** | Safest. The default in modern Kafka |

### The idempotent producer

If a send times out, the producer retries, but the first attempt may actually have been written. That would create a **duplicate**. With **idempotence** (on by default in modern Kafka), each producer has an ID and numbers its batches. The broker drops any repeat of a batch it already has, so retries don't create duplicates and don't change the order.

---

## 5. Brokers and replication

Each partition has one **leader** and several **followers**, on different brokers.

```mermaid
flowchart TB
    PR["Producer"] -->|"write"| L["Broker 1<br/>partition 0 LEADER"]
    L -->|"copy"| F1["Broker 2<br/>partition 0 follower (in sync)"]
    L -->|"copy"| F2["Broker 3<br/>partition 0 follower (in sync)"]
    L -->|"read"| C["Consumer"]
```

| Setting | Typical | Meaning |
| --- | --- | --- |
| `replication.factor` | **3** | Three copies of each partition, on three brokers (ideally in three zones) |
| `min.insync.replicas` | **2** | With `acks=all`, a write needs at least 2 in-sync copies, or it is **rejected** |

With **replication factor 3, min in-sync 2, acks all**, the cluster survives losing one broker with **no data loss and no downtime**. If two brokers fail, writes are refused instead of being accepted with only one copy. That is the safe choice.

When a leader's broker dies, the cluster elects a new leader **from the in-sync replicas**, so no acknowledged event is lost.

:::note[No more ZooKeeper]
Older Kafka used a separate ZooKeeper cluster to store metadata and elect a controller. Kafka now manages this itself with **KRaft** (Kafka Raft), and Kafka 4.0 removed ZooKeeper entirely. One less system to run. The Raft idea is explained in [Distributed Systems](../system-design/02-distributed-systems.md).
:::

---

## 6. Consumers and consumer groups

Consumers in the same **group** share the partitions. Kafka assigns each partition to **exactly one** member of the group.

```mermaid
flowchart TB
    P0["orders p0"] --> C1["billing<br/>consumer 1"]
    P1["orders p1"] --> C1
    P2["orders p2"] --> C2["billing<br/>consumer 2"]
    P3["orders p3"] --> C2
    C1 -.->|"if consumer 3 joins,<br/>a rebalance moves p1"| C3["billing<br/>consumer 3"]
```

| Consumers in the group | Result with 4 partitions |
| --- | --- |
| 1 | It reads all 4 |
| 2 | 2 each |
| 4 | 1 each: maximum parallelism |
| 6 | 4 work, **2 sit idle** |

:::warning[Partitions cap your parallelism]
You can't have more active consumers in a group than partitions. Choose the partition count with future scale in mind. You can add partitions later, but that **changes which partition each key maps to**, which can break per-key ordering for a while.
:::

### Rebalancing

When a consumer joins, leaves, or crashes, the group **rebalances**: partitions are redistributed.

| Topic | Detail |
| --- | --- |
| Trigger | A member joins or leaves, misses heartbeats, or takes longer than `max.poll.interval.ms` between polls |
| Old "stop the world" rebalances | Every member paused while partitions were redistributed |
| **Cooperative** rebalancing | Only the partitions that actually move are paused |
| **New consumer protocol** (Kafka 4.0+) | The broker coordinates assignments, making rebalances faster and smoother |
| **Static membership** (`group.instance.id`) | A restarting pod keeps its partitions instead of triggering two rebalances |

:::warning[Slow processing causes rebalance storms]
If handling a batch of records takes longer than `max.poll.interval.ms` (5 minutes by default), Kafka assumes the consumer is dead, rebalances, and gives its partitions to someone else. Then the "dead" consumer commits late, and records are processed twice. Keep processing per poll short (lower `max.poll.records`), or move slow work elsewhere.
:::

---

## 7. Offsets, commits, and delivery guarantees

A consumer **commits** its offset to say "I have handled everything before this". Commits are stored in an internal topic (`__consumer_offsets`). After a restart or rebalance, reading resumes from the committed offset.

**When** you commit decides what can go wrong:

```mermaid
flowchart TB
    subgraph AMO["Commit BEFORE processing: at most once"]
        direction TB
        A1["read"] --> A2["commit"] --> A3["process: CRASH"] --> A4["event is LOST"]
    end
    subgraph ALO["Commit AFTER processing: at least once"]
        direction TB
        B1["read"] --> B2["process"] --> B3["CRASH before commit"] --> B4["event processed TWICE<br/>after restart"]
    end
    AMO ~~~ ALO
```

| Guarantee | How | Risk |
| --- | --- | --- |
| **At most once** | Commit before processing | Lost events |
| **At least once** | Commit after processing. **The usual choice** | Duplicates, so consumers must be **idempotent** |
| **Exactly once** | Kafka transactions, or at-least-once plus idempotent handling | Explained below |

:::tip[Plan for duplicates]
With at-least-once, every consumer **will** sometimes see an event twice. Make handling idempotent: store processed event IDs, use upserts, or check state before acting ("is this order already paid?"). See idempotent consumers in [Transactions Across Services](../system-design/03-distributed-transactions.md).
:::

### Exactly-once in Kafka

Kafka offers **exactly-once** for **read-from-Kafka, process, write-to-Kafka** pipelines:

| Piece | Role |
| --- | --- |
| Idempotent producer | No duplicates from producer retries |
| **Transactions** | Output events **and** the consumer's offset commit are written atomically: all or nothing |
| `isolation.level=read_committed` | Downstream consumers only see events from committed transactions |

The limit: this only covers effects **inside Kafka**. If your consumer also writes to a database or calls an API, Kafka can't make that exactly-once. Use idempotent writes for those, and the **transactional outbox** to publish events reliably after a database commit.

---

## 8. Ordering

| Situation | Ordered? |
| --- | --- |
| Events with the same key, one partition | **Yes** |
| Events across different partitions | **No** |
| Producer retries with idempotence on | Yes, order kept |
| One consumer processing a partition one record at a time | Yes |
| One consumer processing a partition's records **in parallel threads** | **No**, unless you parallelize per key |

```mermaid
flowchart TB
    E1["OrderCreated (key order-42)"] --> P["partition 2"]
    E2["OrderPaid (key order-42)"] --> P
    E3["OrderShipped (key order-42)"] --> P
    P --> C["Consumer reads them<br/>in exactly this order"]
```

:::warning[Hot partitions]
Keying by something with a few huge values (a country, or one giant customer) sends most events to **one** partition, and only **one** consumer can process it. Choose keys with many values that spread evenly, and order by the narrowest key that is enough.
:::

---

## 9. When processing fails: retries and dead letter topics

Some events fail: a bug, bad data, or a dependency down. Unlike a queue, a partition can't skip one stuck event and keep going **in order**. A **poison pill** that fails every time blocks its whole partition.

```mermaid
flowchart TB
    T["orders topic"] --> C["Consumer"]
    C -->|"success"| OK["commit, next record"]
    C -->|"failure"| R{"Transient?<br/>(dependency down)"}
    R -->|"yes"| RT["Retry with backoff<br/>(a few times)"]
    RT --> C
    R -->|"no, or retries used up"| DLT["Publish to orders.DLT<br/>with error details, then move on"]
    DLT --> FIX["Inspect, fix, replay later"]
```

| Approach | Behaviour | Trade-off |
| --- | --- | --- |
| **Blocking retries** | Retry in place a few times, then send to the DLT | Keeps order, but the partition waits during retries |
| **Retry topics** (non-blocking) | Move the failed event to `orders-retry-1`, then `orders-retry-2`, each with a delay, then the DLT | The partition keeps flowing. Order for that key is no longer guaranteed |
| **Dead letter topic** | Park events that keep failing, with error headers | Someone must monitor and replay it |

---

## 10. Why Kafka is fast, and how to size it

| Reason | Effect |
| --- | --- |
| **Sequential disk writes** | Appending to a log is very fast, even on ordinary disks |
| **OS page cache** | Recent events are served from memory without Kafka managing a cache |
| **Zero-copy** | Data goes from disk cache to the network socket without passing through the application |
| **Batching and compression** | Fewer, larger network calls and disk writes |
| **Partitioning** | Work spreads across many brokers and consumers |

| Sizing question | Guide |
| --- | --- |
| How many partitions? | Enough for the consumer parallelism you'll need, and target throughput ÷ throughput per consumer. Tens per topic is common. Thousands per topic is rarely needed |
| Too many partitions? | More open files, longer leader elections, more metadata, slower rebalances |
| Message size | Keep events small (KBs). Put big files in object storage and send a reference. The default limit is about 1 MB |
| The number to watch | **Consumer lag** per group and partition. Rising lag means consumers can't keep up |

---

## 11. Spring Kafka

```yaml
spring:
  kafka:
    bootstrap-servers: kafka-1:9092,kafka-2:9092,kafka-3:9092
    producer:
      acks: all
      key-serializer: org.apache.kafka.common.serialization.StringSerializer
      value-serializer: org.springframework.kafka.support.serializer.JsonSerializer
    consumer:
      group-id: billing
      auto-offset-reset: earliest          # where a NEW group starts
      enable-auto-commit: false            # Spring commits after the listener succeeds
      key-deserializer: org.apache.kafka.common.serialization.StringDeserializer
      value-deserializer: org.springframework.kafka.support.serializer.JsonDeserializer
      properties:
        spring.json.trusted.packages: "com.example.events"
        max.poll.records: 100
    listener:
      concurrency: 3                       # 3 consumer threads in this instance
```

Producing, with the order ID as the key so each order's events stay in order:

```java
@Service
class OrderEvents {

    private final KafkaTemplate<String, OrderPlaced> kafka;

    OrderEvents(KafkaTemplate<String, OrderPlaced> kafka) { this.kafka = kafka; }

    void publish(OrderPlaced event) {
        kafka.send("orders", event.orderId(), event)          // topic, key, value
            .whenComplete((result, ex) -> {
                if (ex != null) log.error("Publish failed for {}", event.orderId(), ex);
            });
    }
}
```

Consuming, with retries and a dead letter topic:

```java
@Component
class BillingListener {

    @KafkaListener(topics = "orders", groupId = "billing")
    void on(OrderPlaced event) {
        if (invoices.existsForOrder(event.orderId())) return;   // idempotent: skip duplicates
        invoices.create(event);
    }
}

@Configuration
class KafkaErrorConfig {

    @Bean
    DefaultErrorHandler errorHandler(KafkaTemplate<Object, Object> template) {
        var recoverer = new DeadLetterPublishingRecoverer(template);   // sends to orders.DLT
        var backOff = new ExponentialBackOffWithMaxRetries(3);
        backOff.setInitialInterval(500);
        backOff.setMultiplier(2);
        var handler = new DefaultErrorHandler(recoverer, backOff);
        handler.addNotRetryableExceptions(IllegalArgumentException.class);  // bad data: straight to DLT
        return handler;
    }
}
```

| Point | Detail |
| --- | --- |
| Commits | With auto-commit off, Spring commits offsets **after** your listener returns successfully: at-least-once |
| Error handler | Boot plugs a single `CommonErrorHandler` bean into the listener containers |
| Non-blocking retries | `@RetryableTopic` on the listener creates retry topics with delays, plus a DLT |
| Publishing reliably after a DB write | Don't rely on "save then send". Use the **outbox** pattern (see [Transactions Across Services](../system-design/03-distributed-transactions.md)) |
| Testing | Testcontainers runs a real Kafka for integration tests |

---

## 12. Kafka and the alternatives

| | Kafka | RabbitMQ | Amazon SQS / SNS |
| --- | --- | --- | --- |
| Model | Replicated log, consumers track offsets | Broker routes messages to queues, deletes when acknowledged | Managed queue (SQS) and fan-out (SNS) |
| Replay | **Yes** | No (streams add some) | No |
| Ordering | Per partition | Per queue, single consumer | FIFO queues, per group |
| Throughput | **Very high** | High | High, managed |
| Routing, priorities, delays | Basic | **Rich** | Delays, basic routing |
| Running it | You (or managed: Confluent, Amazon MSK, Aiven) | You (or managed) | Fully managed |
| Best for | Event streams, many readers, replay, data pipelines | Task queues, complex routing, request-reply | Simple decoupling on AWS |

The Kafka ecosystem also includes **Kafka Connect** (move data in and out of databases and other systems without code), **Kafka Streams** (stream processing in a Java library), and a **Schema Registry** (Avro, Protobuf, or JSON Schema, so producers can't break consumers with incompatible changes).

---

## 13. When it goes wrong

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| **Consumer lag** keeps growing | Consumers too slow, or too few | Speed up processing, add consumers (up to the partition count), add partitions |
| One consumer busy, others idle | **Hot partition** from a skewed key | Better key, or more specific keys |
| Constant **rebalances** | Processing exceeds `max.poll.interval.ms`, pods restarting, missed heartbeats | Smaller batches, static membership, cooperative rebalancing |
| **Duplicates** | At-least-once after a crash or rebalance | Idempotent consumers |
| Events **out of order** | Different keys, parallel processing within a partition, or partitions added | Key by the entity, process per key in order |
| One partition stuck | **Poison pill** failing every time | Error handler with DLT |
| `NotEnoughReplicasException` | Fewer in-sync replicas than `min.insync.replicas` | Fix failed brokers. This is protection, not a bug |
| `RecordTooLargeException` | Event bigger than the limit | Smaller events, store big payloads elsewhere |
| New consumer group reads nothing old | `auto-offset-reset: latest` | Use `earliest` for groups that need history |
| Deserialization errors crash the listener | A bad or incompatible event | `ErrorHandlingDeserializer`, Schema Registry |

---

## 14. Interview questions

### 1. What is Kafka, and how is it different from a message queue?

**In short:** Kafka is a distributed, replicated, append-only log. Events stay for a retention period after being read, consumers track their own offsets, and many consumer groups can read the same events independently, including replaying old ones.

A classic queue deletes a message once it is acknowledged and is built for handing tasks to workers. Kafka suits event streams with several readers, replay, and very high throughput.

### 2. What are partitions, and why do they matter?

**In short:** A topic is split into partitions, each an ordered log. They let a topic scale across brokers, they are the unit of consumer parallelism, and ordering is guaranteed only within a partition.

The number of partitions caps how many consumers in a group can work in parallel. The key decides the partition, so it decides what stays in order.

### 3. How do consumer groups work?

**In short:** Consumers sharing a group ID split the topic's partitions, each partition read by exactly one member. Different groups each get all events independently.

When members join or leave, the group rebalances. Extra consumers beyond the partition count sit idle.

### 4. How does Kafka guarantee messages aren't lost?

**In short:** Replication factor 3, `min.insync.replicas=2`, and `acks=all` on producers, so every acknowledged write exists on at least two brokers.

If a leader fails, a new one is elected from the in-sync replicas. Consumers must also commit offsets **after** processing, or they can skip events after a crash.

### 5. At-most-once vs at-least-once vs exactly-once?

**In short:** Commit before processing gives at-most-once (possible loss). Commit after processing gives at-least-once (possible duplicates). Exactly-once uses idempotent producers and transactions for Kafka-to-Kafka processing.

Most systems use at-least-once with idempotent consumers. Exactly-once in Kafka doesn't extend to databases or APIs, so those writes still need idempotency or the outbox pattern.

### 6. How do you keep events in order?

**In short:** Give related events the same key, so they land in the same partition, and process each partition's records in order.

Ordering across partitions isn't guaranteed. Idempotent producers keep order during retries. Adding partitions or processing a partition in parallel threads can break order.

### 7. What happens during a rebalance, and why can it cause duplicates?

**In short:** Partitions are reassigned among group members. Events processed but not yet committed by the old owner are read again by the new owner.

That is normal at-least-once behaviour, which is why consumers must be idempotent. Cooperative rebalancing, static membership, and keeping processing well under `max.poll.interval.ms` reduce how often it happens.

### 8. How do you handle a message that keeps failing?

**In short:** Retry a few times with backoff for transient errors, then send it to a dead letter topic with error details, and move on so the partition isn't blocked.

Non-retryable errors (bad data) go straight to the DLT. Non-blocking retry topics keep the partition flowing, at the cost of ordering for that event. Monitor the DLT and replay fixed events.

### 9. How do you publish an event reliably after saving to the database?

**In short:** Use the transactional outbox: write the event to an outbox table in the same database transaction as the business change, and a separate process publishes it to Kafka.

"Save, then send" can lose the event if the app crashes between the two steps, and "send, then save" can publish an event for a change that was rolled back.

### 10. Why is Kafka so fast?

**In short:** Sequential appends to disk, the OS page cache, zero-copy transfer from disk to network, batching with compression, and partitioning across many brokers.

Consumers just read forward from an offset, so the broker doesn't track per-message state, which keeps each broker simple and lets it handle very high throughput.

---

:::info[Where to next]
Events make services independent, but they also make it harder to see what is happening across them. [Observability](./03-observability.md) covers metrics, logs, and traces, including consumer lag. Go back to [Resilience Patterns](./01-resilience-patterns.md) for direct calls, or to [Transactions Across Services](../system-design/03-distributed-transactions.md) for sagas and the outbox.
:::

---
id: dns
slug: /networking/dns
title: DNS
sidebar_label: 1. DNS
description: How DNS works, from the name tree and resolvers to caching, TTLs, record types, delegation, DNS-based traffic routing, Kubernetes service discovery, Java DNS caching, security, and troubleshooting, with diagrams and commands.
---

# DNS

The [TLS and Certificates](../iam/03-tls-and-certificates.md) page started with a client connecting to `orders.example.com` and checking its certificate. But a network can't send anything to a **name**. It needs an **IP address**, such as `93.184.215.14`. Turning the name into the address is the job of **DNS**, and it happens before almost every connection you make.

We will use one picture all the way through: **finding a house in a big country**.

- You know the **name** of the place ("the Orders office, Example Street, .com city"), not its exact **map position**.
- You ask a **helper** at your hotel desk. The helper doesn't know every address, but knows **who to ask**.
- The helper asks the **national office**, which points to the **city office**, which points to the **street's own manager**, who gives the exact position.
- The helper **writes the answer in a notebook**, so the next guest asking the same thing gets an instant reply.

That is DNS. The helper is the **recursive resolver**, the national office is a **root server**, the city office is a **TLD server**, the street manager is the **authoritative name server**, and the notebook is the **cache**.

:::tip[The one idea]
DNS is a **huge, shared, cached phone book** split across millions of servers. No server knows everything. Each one knows its own part and **who is in charge of the next part down**. Caching makes it fast, and the **TTL** on every answer decides how long it may be cached.
:::

---

## 1. The map: all the words on one page

Come back to this table whenever a word confuses you. Each one is explained further down.

| Word | Full form - meaning | House picture |
| --- | --- | --- |
| **DNS** | Domain Name System - the system that turns names into IP addresses (and more) | The whole address-finding service |
| **IP address** | Internet Protocol address - the number a network uses to deliver data. IPv4 like `93.184.215.14`, IPv6 like `2606:2800:21f:cb07::1` | The exact map position |
| **Domain name** | A name in the DNS tree, such as `example.com` | The place's name |
| **FQDN** | Fully Qualified Domain Name - the complete name down from the root, such as `orders.example.com.` (with a final dot) | The full postal address |
| **TLD** | Top-Level Domain - the last part: `.com`, `.org`, `.in`, `.io` | The city |
| **Zone** | The part of the tree that one set of servers is in charge of | One street's records |
| **Record** | One entry in a zone, such as "orders.example.com has IP x" | One line in the street's book |
| **Stub resolver** | The small DNS client inside your OS that asks someone else | You, asking at the desk |
| **Recursive resolver** | The server that does the whole search for you and caches results, such as your ISP's, `8.8.8.8`, or `1.1.1.1` | The hotel helper |
| **Root server** | The top of the tree. Knows where each TLD's servers are | The national office |
| **TLD server** | Knows which servers are in charge of each domain under its TLD | The city office |
| **Authoritative name server** | Holds the real records for a zone and gives the final answer | The street's own manager |
| **TTL** | Time To Live - how many seconds an answer may be cached | "This answer is good for 1 hour" |
| **Cache** | Saved earlier answers | The helper's notebook |
| **Registrar** | The company you buy a domain from | The estate agent |
| **Registry** | The organization that runs a TLD, such as Verisign for `.com` | The city council |
| **Delegation** | A parent zone saying "for this child zone, ask these servers" | "For Example Street, ask its manager" |
| **NXDOMAIN** | Non-Existent Domain - the answer "this name does not exist" | "No such place" |
| **DNSSEC** | DNS Security Extensions - signatures on DNS answers so they can't be faked | A stamp on the answer |
| **DoH / DoT** | DNS over HTTPS / DNS over TLS - encrypted DNS queries | Asking in a sealed envelope |
| **Anycast** | Many servers sharing **one** IP address, so you reach the nearest | The same help line answered in every city |

---

## 2. Why DNS exists

Computers route by **numbers**. People remember **names**. And numbers change: servers move, scale out, and fail over to other regions. DNS sits in between, so the name stays the same while the numbers behind it change.

```mermaid
flowchart TB
    U["You type<br/>orders.example.com"] --> D["DNS"]
    D -->|"answer: 93.184.215.14"| B["Browser or app"]
    B -->|"connects to the IP,<br/>then TLS, then HTTP"| S["Server"]
```

Without DNS you would hard-code IP addresses everywhere, and every server move would break every client.

| DNS gives you | Example |
| --- | --- |
| Names people can remember | `google.com` instead of a number |
| Freedom to move servers | Change one record, clients follow |
| Several servers behind one name | Return many IPs and spread the load |
| Routing by location or health | Send users to the nearest or a healthy region |
| More than IPs | Mail servers, certificate rules, ownership proofs |

---

## 3. A name is a path in a tree

DNS names are read **right to left**, from the most general to the most specific. Every full name really ends in a **dot**, which is the **root** of the tree. You normally don't type it.

```mermaid
flowchart TB
    ROOT["root ."]
    ROOT --> COM["com"]
    ROOT --> ORG["org"]
    ROOT --> IN["in"]
    COM --> EX["example"]
    IN --> CO["co"]
    CO --> SHOP["shop"]
    EX --> ORD["orders"]
    EX --> WWW["www"]
```

```text
orders . example . com .
  |         |       |   |
  |         |       |   +-- root (the final dot)
  |         |       +-- TLD: top-level domain
  |         +-- domain you own (second-level domain)
  +-- subdomain (a host or service you name yourself)
```

Each dot can be a point where **control is handed down**. The root hands `com` to Verisign. `com` hands `example.com` to whoever owns it. The owner can create `orders.example.com` freely, or hand `eu.example.com` to another team's servers.

---

## 4. The cast: who answers what

| Server | Knows | Does not know | Run by |
| --- | --- | --- | --- |
| **Stub resolver** | Only who its recursive resolver is | Anything else | Your OS |
| **Recursive resolver** | Nothing at first, but **caches** everything it learns | | Your ISP, your company, Google `8.8.8.8`, Cloudflare `1.1.1.1`, your cloud VPC |
| **Root servers** | Where every TLD's servers are | Any domain's records | 13 named server identities (a to m), run as **well over a thousand** machines worldwide using anycast |
| **TLD servers** | Which servers are authoritative for each domain under the TLD | The records inside those domains | The registry (for example Verisign for `.com`) |
| **Authoritative servers** | The **real records** for their zone | Other zones | You, or your DNS provider (Route 53, Cloudflare, Azure DNS, and so on) |

:::note[Recursive vs authoritative: the most important split]
A **recursive** resolver **asks** on your behalf and remembers answers. An **authoritative** server **owns** the answers for its zone and never searches for anything. Most DNS confusion clears up once you ask "am I talking to a recursive or an authoritative server here?"
:::

---

## 5. One lookup, step by step

Your app wants `orders.example.com`, and nothing is cached yet.

```mermaid
%%{init: {"sequence": {"actorMargin": 30, "width": 100}}}%%
sequenceDiagram
    participant App
    participant R as Resolver
    participant Root
    participant TLD as .com TLD
    participant Auth as Authoritative
    App->>R: orders.example.com?
    R->>Root: Same question
    Root-->>R: Ask .com
    R->>TLD: Same question
    TLD-->>R: Ask example.com's servers
    R->>Auth: Same question
    Auth-->>R: 93.184.215.14, TTL 300
    R->>R: Cache for 300 s
    R-->>App: 93.184.215.14
```

Two kinds of question appear here:

| Kind | Who asks it | Meaning |
| --- | --- | --- |
| **Recursive query** | Your app to the recursive resolver | "Find the final answer for me, however many steps it takes" |
| **Iterative query** | The recursive resolver to root, TLD, and authoritative servers | "Tell me the answer, or tell me who to ask next" |

The answers "ask .com servers" and "ask example.com servers" are **referrals**: lists of **NS** records (name servers) for the next zone down.

In real life this full walk is rare. The resolver has the root and `.com` servers cached almost all the time, so most lookups take **one** step or are answered straight from cache in a millisecond.

DNS normally travels over **UDP port 53**: one small packet each way, no connection set-up. It falls back to **TCP port 53** for large answers and for copying whole zones between servers.

---

## 6. Caching and TTL

### Many layers of cache

An answer can be cached at every layer between your app and the authoritative server:

```mermaid
flowchart TB
    A["Your app<br/>(the JVM caches too, section 11)"] --> B["Browser cache"]
    B --> OS["OS cache<br/>and the hosts file"]
    OS --> R["Recursive resolver cache<br/>shared by thousands of users"]
    R --> AU["Authoritative server<br/>the real answer"]
```

Each layer checks its own cache first and only asks the next layer on a miss. That is why DNS can serve billions of lookups a day: almost all of them never reach the authoritative server.

### TTL: how long an answer is good

Every record has a **TTL** in seconds, set by the zone owner. Caches must throw the answer away after that time and ask again.

| TTL | Good | Bad |
| --- | --- | --- |
| **Short** (30 to 60 s) | Changes reach clients fast. Good for failover | More queries, slightly slower first lookups |
| **Long** (1 hour to 1 day) | Fewer queries, faster, survives a DNS outage longer | A wrong record or a moved server stays wrong for hours |

**Negative answers are cached too.** If a name doesn't exist (NXDOMAIN), resolvers remember that for a time set in the zone's **SOA** record. If you look up a name **before** creating it, the "doesn't exist" answer can stick for a while after you create it.

### "DNS propagation" is really cache expiry

People say a DNS change "takes 24 hours to propagate". Nothing actually spreads out. The authoritative server has the new answer **at once**. Resolvers around the world just keep their **old cached copy until its TTL runs out**.

:::tip[Lower the TTL before a migration]
Moving a service to new IPs? A day or two before (at least one old TTL earlier), lower the TTL to 60 seconds. Do the switch, and everyone follows within about a minute. Once it is stable, raise the TTL again.
:::

```mermaid
flowchart TB
    T1["Day 1: TTL 86400 → 60"] --> T2["Wait one old TTL (1 day)<br/>so all caches hold the short TTL"]
    T2 --> T3["Day 2: change the IP"]
    T3 --> T4["About 1 minute later:<br/>nearly all clients use the new IP"]
    T4 --> T5["Stable: raise TTL again"]
```

:::warning[Some clients ignore TTLs]
Old apps, some devices, and long-lived connection pools keep using an IP far longer than the TTL. Keep the **old servers running** for a while after a switch and watch their traffic fall to zero before turning them off.
:::

---

## 7. Record types

A zone holds many kinds of records. The common ones:

| Type | Full form - what it maps | Example |
| --- | --- | --- |
| **A** | Address - name to an **IPv4** address | `orders.example.com → 93.184.215.14` |
| **AAAA** | "Quad A" - name to an **IPv6** address | `orders.example.com → 2606:2800::1` |
| **CNAME** | Canonical Name - name to **another name** (an alias) | `www.example.com → example.cdn-provider.net` |
| **NS** | Name Server - which servers are authoritative for a zone | `example.com → ns1.dnsprovider.com` |
| **SOA** | Start of Authority - zone settings: main server, admin contact, serial number, negative-cache time | One per zone |
| **MX** | Mail Exchange - where email for the domain goes, with a priority | `example.com → 10 mail1.example.com` |
| **TXT** | Text - free text, used for proofs and email rules | `"v=spf1 include:_spf.google.com -all"` |
| **SRV** | Service - host **and port** for a named service | `_sip._tcp.example.com → 10 5 5060 sip.example.com` |
| **PTR** | Pointer - IP back to a name (**reverse DNS**) | `14.215.184.93.in-addr.arpa → orders.example.com` |
| **CAA** | Certification Authority Authorization - which CAs may issue certificates for this domain | `example.com CAA 0 issue "letsencrypt.org"` |

Here is what part of a zone looks like in the standard **zone file** format:

```text
$TTL 3600
example.com.        IN  SOA   ns1.dnsprovider.com. admin.example.com. (
                              2026112901 ; serial
                              7200 3600 1209600 300 )
example.com.        IN  NS    ns1.dnsprovider.com.
example.com.        IN  NS    ns2.dnsprovider.com.
example.com.        IN  A     93.184.215.14
orders              IN  A     10.0.4.21
orders              IN  A     10.0.5.17
www            300  IN  CNAME example.cdn-provider.net.
example.com.        IN  MX    10 mail1.example.com.
example.com.        IN  TXT   "v=spf1 include:_spf.google.com -all"
example.com.        IN  CAA   0 issue "letsencrypt.org"
```

Two A records for `orders` means **two IPs** are returned, and clients spread across them.

### CNAME rules that trip people up

A **CNAME** says "this name is really that other name, go and look that up instead". The resolver follows the chain to the final A or AAAA record.

```mermaid
flowchart TB
    Q["www.example.com?"] --> C1["CNAME →<br/>example.cdn-provider.net"]
    C1 --> C2["CNAME →<br/>edge-eu.cdn-provider.net"]
    C2 --> A["A → 151.101.1.140"]
```

| Rule | Why |
| --- | --- |
| A name with a CNAME can have **no other records** | The CNAME says the name **is** another name, so other records would conflict |
| So **no CNAME at the zone apex** (`example.com` itself) | The apex must have SOA and NS records |
| Workaround: **ALIAS / ANAME / CNAME flattening** | Provider features (Route 53 Alias, Cloudflare flattening) that look up the target and return plain A records |
| Keep chains short | Every hop is another lookup |

### TXT records do a lot of quiet work

| Use | What the TXT record holds |
| --- | --- |
| **SPF** (Sender Policy Framework) | Which servers may send email for the domain |
| **DKIM** (DomainKeys Identified Mail) | The public key that checks email signatures |
| **DMARC** (Domain-based Message Authentication, Reporting and Conformance) | What to do with email that fails SPF or DKIM |
| **Domain ownership proof** | A token for Google, Microsoft, GitHub, and others |
| **Certificate issuing** | The ACME **DNS-01** challenge (see [TLS and Certificates](../iam/03-tls-and-certificates.md)) |

---

## 8. Owning a domain: registrar, registry, and delegation

Buying a domain and hosting its DNS are **separate jobs**, often done by different companies.

```mermaid
flowchart TB
    YOU["You"] -->|"buy example.com,<br/>set its name servers"| REG["Registrar<br/>(GoDaddy, Namecheap, Route 53...)"]
    REG -->|"updates"| RY["Registry for .com<br/>(Verisign)"]
    RY -->|"publishes NS records for example.com<br/>on the .com TLD servers"| TLD[".com TLD servers"]
    TLD -.->|"delegation: ask these servers"| HOST["DNS host<br/>(Route 53, Cloudflare, Azure DNS...)<br/>holds your records"]
```

| Role | Job |
| --- | --- |
| **Registrar** | Sells you the name and passes your settings to the registry |
| **Registry** | Runs the TLD and its servers |
| **DNS host** | Runs the authoritative servers that hold your records. Can be the registrar or someone else |

**Delegation** is the parent zone publishing **NS records** that say "for `example.com`, ask `ns1.dnsprovider.com`". Moving your DNS to a new provider means copying the records there, then changing the NS records at the **registrar**.

:::note[Glue records]
What if the name server is **inside** the zone it serves, such as `ns1.example.com` for `example.com`? To find `ns1.example.com` you would need to ask... `example.com`'s servers. To break that loop, the parent zone also stores the **IP** of `ns1.example.com`. That extra address is called a **glue record**.
:::

Teams can delegate too: the main zone can hand `dev.example.com` to a separate set of servers run by the platform team, just by adding NS records for it.

---

## 9. Look it up yourself

```bash
# Ask your normal resolver for the A record
dig orders.example.com A +short

# Ask a specific resolver (here, Cloudflare)
dig @1.1.1.1 example.com MX

# Show the full walk: root → TLD → authoritative
dig +trace orders.example.com

# Ask the authoritative server directly (no cache in between)
dig @ns1.dnsprovider.com orders.example.com
```

```text
;; ANSWER SECTION:
orders.example.com.   287   IN   A   93.184.215.14
```

The `287` is the **remaining** TTL in that resolver's cache, counting down from 300.

On Windows without `dig`:

```powershell
nslookup orders.example.com
nslookup -type=MX example.com 1.1.1.1
Resolve-DnsName orders.example.com -Type A
ipconfig /displaydns      # what the Windows cache holds
ipconfig /flushdns        # clear the Windows cache
```

:::tip[The hosts file wins first]
Before any DNS query, the OS checks its **hosts file** (`/etc/hosts`, or `C:\Windows\System32\drivers\etc\hosts`). A forgotten line there explains many "it works only on my machine" mysteries.
:::

---

## 10. DNS for routing traffic

Because the authoritative server chooses the answer, it can return **different answers to different people**. That makes DNS a simple global traffic router.

| Policy | How it answers | Use |
| --- | --- | --- |
| **Round robin** | All IPs, in rotating order | Rough load spreading |
| **Weighted** | Picks IPs by percentage | Canary release: 5% to the new stack |
| **Latency / geo** | The region nearest to the user's resolver | Send Indian users to Mumbai, Europeans to Frankfurt |
| **Failover** | The primary while its **health check** passes, else the backup | Region failover |

```mermaid
flowchart TB
    U1["User in Delhi"] --> DNS["Smart DNS<br/>(Route 53, Cloud DNS, Traffic Manager)"]
    U2["User in Paris"] --> DNS
    HC["Health checks"] -.-> MUM
    HC -.-> FRA
    DNS -->|"nearest healthy:<br/>Mumbai IP"| MUM["Region: Mumbai"]
    DNS -->|"nearest healthy:<br/>Frankfurt IP"| FRA["Region: Frankfurt"]
```

| Limit of DNS routing | Why |
| --- | --- |
| Slow to react | Clients keep cached answers until the TTL ends, and some longer |
| Coarse | It sees the **resolver's** location, not always the user's (the **EDNS Client Subnet** extension helps) |
| No health per request | A server can die between the DNS answer and the connection |

That is why DNS is usually the **first, rough** step, with real load balancers behind each IP doing fine-grained routing. **Anycast** is the other big trick: one IP announced from many places, so the network itself carries each user to the nearest one. CDNs and public resolvers like `1.1.1.1` work this way. See [System Design Building Blocks](../system-design/01-building-blocks.md) for load balancers and CDNs.

---

## 11. DNS inside Kubernetes and in Java

### Kubernetes: service discovery is DNS

Every cluster runs a DNS server, usually **CoreDNS**, in the `kube-system` namespace. Each **Service** gets a name, so pods find each other by name instead of by IPs that change all the time (see [Kubernetes](../kubernetes.md)).

```text
payments.prod.svc.cluster.local
   |       |   |      |
   |       |   |      +-- cluster domain
   |       |   +-- "this is a service"
   |       +-- namespace
   +-- service name
```

```mermaid
flowchart TB
    POD["orders pod<br/>calls http://payments"] -->|"payments?"| CDNS["CoreDNS"]
    CDNS -->|"normal Service:<br/>one stable virtual IP"| SVC["Service IP 10.96.12.7"]
    CDNS -.->|"headless Service:<br/>every pod's IP"| PODS["10.1.3.4, 10.1.7.9, ..."]
    SVC --> P1["payments pod 1"]
    SVC --> P2["payments pod 2"]
```

| Service type | DNS returns | Use |
| --- | --- | --- |
| Normal (ClusterIP) | One stable virtual IP. kube-proxy spreads traffic to pods | Most services |
| **Headless** (`clusterIP: None`) | The IPs of **all ready pods** | Databases and clients that pick their own pod, StatefulSets (`db-0.db.prod.svc.cluster.local`) |

A pod's `/etc/resolv.conf` looks like this:

```text
nameserver 10.96.0.10
search prod.svc.cluster.local svc.cluster.local cluster.local
options ndots:5
```

Inside namespace `prod`, the short name `payments` works because the **search** list tries `payments.prod.svc.cluster.local` first.

:::warning[The ndots:5 trap]
`ndots:5` means "a name with **fewer than 5 dots** is tried with every search suffix first". So `api.stripe.com` (2 dots) is first tried as `api.stripe.com.prod.svc.cluster.local`, then two more suffixes, each failing, **before** the real lookup. That is several wasted queries per call, for A and AAAA. Fixes: end external names with a dot (`api.stripe.com.`), or set `dnsConfig` with a lower `ndots` in the pod spec. NodeLocal DNSCache also helps at scale.
:::

### Java: the JVM has its own DNS cache

Java caches lookups inside the JVM, on top of the OS cache:

| Setting (in `java.security` or `Security.setProperty`) | Default | Meaning |
| --- | --- | --- |
| `networkaddress.cache.ttl` | **30 seconds** (forever if a security manager is installed) | How long successful lookups are cached |
| `networkaddress.cache.negative.ttl` | 10 seconds | How long failed lookups are cached |

```java
// Set early, before the first lookup (for example at the start of main)
java.security.Security.setProperty("networkaddress.cache.ttl", "60");
```

:::warning[Connection pools hide DNS changes]
Even with a short DNS cache, an **open connection** stays connected to the **old IP**. A database failover that changes DNS isn't noticed by a connection pool until its connections are recycled. Set a max connection lifetime (for example HikariCP `maxLifetime`), and make HTTP clients retire idle connections, so new lookups happen.
:::

---

## 12. DNS security

Plain DNS was designed in the 1980s with **no encryption and no signatures**. Several fixes have been added since.

| Threat | What happens | Defence |
| --- | --- | --- |
| **Spoofing / cache poisoning** | An attacker sends a fake answer that a resolver caches, sending users to the attacker's IP | **DNSSEC**, random query IDs and ports, TLS on top (the fake server won't have a valid certificate) |
| **Snooping** | Anyone on the network sees which names you look up | **DoH** (DNS over HTTPS, port 443) or **DoT** (DNS over TLS, port 853) |
| **Registrar account takeover** | The attacker changes your NS records and takes the whole domain | MFA on the registrar, **registry lock** |
| **Dangling CNAME / subdomain takeover** | `promo.example.com` still points to a deleted cloud resource, and an attacker claims that resource name | Remove records when you delete resources, and scan for them |
| **DDoS on DNS** | Your DNS servers are flooded, so nobody can find your site | Big anycast DNS providers, and two providers for critical domains |

### DNSSEC in one picture

**DNSSEC** adds **signatures** to DNS answers, so a resolver can prove an answer came from the real zone owner and wasn't changed. It works like the certificate chain on the TLS page: each zone signs its records, and the **parent zone vouches for the child's key**, up to the root key that resolvers already trust.

```mermaid
flowchart TB
    ROOT["Root zone key<br/>trusted by resolvers"] -->|"signs a fingerprint (DS record)<br/>of the .com key"| COM[".com zone key"]
    COM -->|"signs a fingerprint (DS record)<br/>of the example.com key"| EX["example.com zone key"]
    EX -->|"signs (RRSIG records)"| REC["orders.example.com A 93.184.215.14"]
```

| | DNSSEC | DoH / DoT |
| --- | --- | --- |
| Protects against | **Fake** answers | **Spying** on queries |
| How | Signatures on records | Encrypting the connection to the resolver |
| Hides your queries? | No | Yes, from the network (not from the resolver) |
| Set up by | The **zone owner** | The **client and resolver** |

They solve different problems and can be used together.

:::note[Split-horizon DNS]
Companies often give **different answers inside and outside** the network: `orders.example.com` returns a private `10.x` IP to internal users and a public IP (or nothing) to the internet. Cloud **private hosted zones** do the same for a VPC. This is normal, but it causes "works on VPN, fails off VPN" puzzles.
:::

---

## 13. When it goes wrong

| Symptom | Likely cause | What to check |
| --- | --- | --- |
| **NXDOMAIN** | The name doesn't exist, a typo, or a cached negative answer | `dig` the name at the authoritative server directly |
| **SERVFAIL** | The resolver couldn't get an answer: authoritative servers down, broken delegation, or failed DNSSEC check | `dig +trace`. Try `dig +cd` (checking disabled): if that works, it is DNSSEC |
| Old IP after a change | Caches still hold the old answer until TTL ends | Compare the authoritative answer with your resolver's. Wait, or flush local caches |
| Works on one machine only | Hosts file entry, VPN, split-horizon DNS, or a different resolver | Check the hosts file and which resolver is used |
| Slow first request in Kubernetes | `ndots:5` search list, or CoreDNS overloaded | Use FQDNs with a final dot, NodeLocal DNSCache, scale CoreDNS |
| Java app keeps hitting a dead IP | JVM DNS cache or long-lived pooled connections | `networkaddress.cache.ttl`, connection max lifetime |
| Email lands in spam | Missing or wrong SPF, DKIM, or DMARC | Check the TXT records |

:::tip[It's always DNS]
There is a well-known joke among engineers: "It's not DNS. There's no way it's DNS. It was DNS." When many unrelated things fail at once, check name resolution early.
:::

---

## 14. Interview questions

### 1. What happens, DNS-wise, when you type a URL into the browser?

**In short:** The browser, OS, and resolver caches are checked, and on a full miss the recursive resolver walks root → TLD → authoritative server, caches the answer for its TTL, and returns the IP.

The browser then opens a TCP connection to that IP, runs the TLS handshake (checking the certificate against the name), and sends the HTTP request. With warm caches, the DNS step takes about a millisecond; a full walk takes tens of milliseconds.

### 2. What is the difference between a recursive resolver and an authoritative name server?

**In short:** A recursive resolver finds answers for clients and caches them. An authoritative server owns the records for its zone and only answers for that zone.

Your laptop talks only to a recursive resolver. The resolver talks to root, TLD, and authoritative servers using iterative queries, following referrals until it reaches the authoritative answer.

### 3. How do you change a service's IP with minimal disruption?

**In short:** Lower the TTL well before the change, switch the record, keep the old servers running until traffic stops, then raise the TTL again.

Lower the TTL at least one old-TTL period in advance so caches hold the short value. After the switch, most clients move within a minute, but some ignore TTLs and pooled connections stay on the old IP, so watch the old servers' traffic before shutting them down.

### 4. A record vs CNAME? Why can't you put a CNAME on the apex?

**In short:** An A record maps a name to an IP, a CNAME maps a name to another name. A name with a CNAME can't have other records, and the apex must have SOA and NS records.

That is why providers offer ALIAS, ANAME, or CNAME flattening, which return A records for the apex by looking up the target behind the scenes. Use CNAMEs for subdomains that point at a CDN or load balancer whose IPs change.

### 5. How does DNS-based load balancing work, and what are its limits?

**In short:** The authoritative server returns different IPs per request (round robin, weighted, geo, latency, or health-based failover).

Its limits come from caching: clients keep answers until the TTL ends and some longer, it sees the resolver's location rather than the user's, and it can't react to a server dying mid-session. Use it for coarse global routing, with real load balancers behind each address.

### 6. How does service discovery work in Kubernetes?

**In short:** CoreDNS gives every Service a name like `payments.prod.svc.cluster.local`, resolving to a stable virtual IP, or to all pod IPs for a headless Service.

Pods use short names thanks to the search list in `/etc/resolv.conf`. Watch out for `ndots:5`, which makes external lookups try every cluster suffix first. Use a final dot or lower `ndots` for heavy external traffic.

### 7. A database failed over and its DNS name now points to a new IP, but the Java app keeps failing. Why?

**In short:** The JVM caches DNS answers, and pooled connections stay attached to the old IP.

Set `networkaddress.cache.ttl` to a short value, give connection pools a max lifetime so connections reconnect and re-resolve, and add retry with reconnect on connection errors. Managed databases document this for exactly this reason.

### 8. DNSSEC vs DNS over HTTPS: what is the difference?

**In short:** DNSSEC proves answers are **genuine** with signatures. DoH and DoT **hide** queries from the network by encrypting them.

DNSSEC is enabled by the zone owner and checked by resolvers, using a chain of keys up to the root, much like a certificate chain. DoH and DoT protect the hop between client and resolver. They solve different problems and work well together.

---

:::info[Where to next]
Next, [TCP](./02-tcp.md) shows how the client opens a reliable connection to that address, and [HTTP](./04-http.md) shows what it says once connected. DNS tells the client **where** to connect. [TLS and Certificates](../iam/03-tls-and-certificates.md) shows how it then checks **who** is there and encrypts the connection. For DNS inside a cluster, see Services in [Kubernetes](../kubernetes.md). For load balancers, CDNs, and multi-region routing, see [System Design](../system-design/index.md).
:::

---
id: index
slug: /security
title: Security
sidebar_label: Overview
description: A guided path through security for backend engineers - identity and access with IAM and OAuth, transport security with TLS, and keeping dependencies patched - with links to where each topic fits.
---

# Security

Security questions in backend interviews come in a few layers: **who is calling**, **what are they allowed to do**, **is the connection safe**, and **is our own code free of known holes**. This section covers each layer, and points to the pages elsewhere that cover the rest.

:::tip[The one idea behind this section]
Security is not one feature but **several layers**, and each layer assumes the ones around it might fail. A valid token over an unencrypted connection is not safe. Perfect TLS in front of a library with a known vulnerability is not safe. Check identity, check permissions, encrypt every hop, and keep everything patched.
:::

## The layers

```mermaid
flowchart TB
    U["A user or service makes a call"] --> ID["1. Identity: who is calling?<br/>IAM Basics, OAuth"]
    ID --> AZ["2. Access: what may they do?<br/>scopes, roles, policies"]
    AZ --> TR["3. Transport: is the connection safe?<br/>TLS, mTLS"]
    TR --> CODE["4. Supply chain: is our code safe?<br/>scanning, patching, updates"]
```

## The pages

| Page | You will learn | Why it matters in interviews |
| --- | --- | --- |
| [IAM Basics](./iam/01-iam-basics.md) | Authentication vs authorization, SSO, JWT, OAuth and OIDC, access control models, AWS IAM | The vocabulary every security question uses |
| [OAuth 2.0 in Depth](./iam/02-oauth.md) | Roles, tokens, grant types, the authorization server, and how OAuth fits frontends and Java microservices | "How do your services authenticate users and each other?" |
| [Automated Vulnerability Remediation](./vulnerability-remediation/01-automated-remediation.md) | A reusable GitHub Actions workflow that scans, fixes, tests, and raises pull requests for review | "How do you handle a new critical CVE across 50 services?" |
| [Version and Patch Updates](./vulnerability-remediation/02-version-and-patch-updates.md) | Semantic versioning, Dependabot and Renovate, a shared parent POM, OpenRewrite, JDK and base image patching | Keeping a large estate up to date without breaking it |

## Related pages elsewhere

| Topic | Page |
| --- | --- |
| Encryption and server identity on every connection, certificates, mTLS | [TLS and Certificates](../networking/04-tls-and-certificates.md) |
| Checking tokens and rate limits at the edge | [API Gateways](../networking/07-api-gateways.md) |
| Automatic mTLS and policies for who may call whom | [Service Mesh](../networking/08-service-mesh.md) |
| CORS, cookies, and security headers | [HTTP](../networking/05-http.md) |
| RBAC, ServiceAccounts, and Secrets in a cluster | [Kubernetes](../kubernetes.md) |
| Spring Security and JWT in code | [Spring Boot Interview Questions](../spring-boot-interview.md) (security questions) |

## How to read this section

1. Start with [IAM Basics](./iam/01-iam-basics.md), then [OAuth 2.0 in Depth](./iam/02-oauth.md).
2. Read [TLS and Certificates](../networking/04-tls-and-certificates.md) for the transport layer they both rely on.
3. Finish with the two vulnerability remediation pages, which are practical guides you can apply to a real codebase.

---

:::info[Where to next]
Start with [IAM Basics](./iam/01-iam-basics.md). To see how all of this runs in production, continue with [Kubernetes](../kubernetes.md) and the [Microservices](../microservices/index.md) section.
:::

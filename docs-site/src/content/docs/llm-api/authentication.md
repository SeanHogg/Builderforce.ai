---
summary: "Authenticate to the Builderforce API with bfk_* keys: create, scope, rotate and revoke"
read_when:
  - Creating an API key
  - Deciding whether a key can be used from a browser
  - Rotating or revoking a key
title: "Authentication"
sidebar:
  order: 2
---

# Authentication

Every request carries a workspace key in the `Authorization` header:

```
Authorization: Bearer bfk_...
```

## Creating a key

Only a workspace **owner** can create keys. Open Settings, then API keys. A new key has:

- a **name**, so you can tell keys apart in the usage list;
- an optional **browser allowlist**. Leave it empty for a server-only key. A key used from a browser must list
  the origins allowed to use it;
- a **default baseline**, the model the router measures savings against when a call names none (see
  [Models and the router](/docs/llm-api/models));
- a **monthly budget** and a **requests-per-minute** limit (see [Limits](/docs/llm-api/limits)).

The full key is shown **once**. Store it in your server's secret store. If it leaks, revoke it and create another.

## Revoking and rotating

Revoke a key from the same page. A revoked key stops working immediately. To rotate, create the new key, deploy
it, then revoke the old one. The usage list keeps a revoked key's history.

## Keep keys on the server

A key spends your prepaid balance. Do not ship one in client-side code unless you have set an origin allowlist,
a monthly budget and a rate limit on it.

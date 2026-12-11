---
title: Honeytokens
description: Choose a type, create a honeytoken, place it, and know what Nyktus records when it fires.
---

# Honeytokens

A honeytoken is a URL or host name that nobody has a reason to open or resolve. You place it where only an intruder would look, for example as a link in a document on a file share, as an image in a mail template or as a host in a configuration file. Nyktus records an event when it is requested or resolved, and events become [incidents](/guides/incidents) that raise an [alert](/guides/alerting). This page helps you choose the type, create the honeytoken, place it and read what it records.

## Choose a type

| Type | Fires when | Typical placement |
|---|---|---|
| `web_url` | The URL is opened, for example by a click. | A link in a document, a wiki page, a bookmark or a configuration file, or a QR code. |
| `web_image` | The URL is loaded as an image. | An image in a document, a mail or an HTML page, which the viewer loads when it opens it. |
| `dns` | One of its host names is resolved. | A host in an SSH configuration, a connection string, a VPN profile or a script. See [DNS honeytokens](/guides/dns-honeytokens). |

A QR code is a `web_url` shown as a QR code. The page of the honeytoken in the console shows the code when you choose "Show QR code"; it stays hidden until then, because the URL of a honeytoken can be a secret. To make your own, encode its `trigger_url`.

A `web_url` redirects the browser after the request, so that a click lands on a page instead of an error. You choose the target with `redirect_url`. The redirect applies to a browser. A program that sends its data with `POST`, such as a log shipper, always gets an empty answer; see [Report with a POST](#report-with-a-post).

The type cannot be changed later.

## Create one

Create a honeytoken in the web console, or with [`POST /api/v1/honeytokens`](/api/reference/honeytokens#createHoneytoken) from a script. The decisions are the same:

- **Name and notes.** Write down where and why you place it in `notes`, for example `\\fs01\finance\2026\Q3 forecast.docx, link on page 2`. Notes help whoever cleans up decoys, and whoever triages an incident from it.
- **Redirect.** Whoever opens a `web_url` sees its target, usually from outside your network. Choose a public page that fits the placement. An internal address would reveal an internal host name. Without `redirect_url`, the trigger uses its default target.
- **Severity.** See below.
- **Techniques.** The MITRE ATT&CK techniques that a request suggests, for example `T1083` (File and Directory Discovery) for a link on a file share. Nyktus checks them against the ATT&CK version it ships and rejects a revoked or deprecated one.

This request creates a `web_url` for a link in a document:

```sh
curl --fail-with-body --request POST "<console-url>/api/v1/honeytokens" \
  --header "Authorization: Bearer $NYKTUS_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{
  "type": "web_url",
  "name": "Finance share: Q3 forecast link",
  "notes": "\\\\fs01\\finance\\2026\\Q3 forecast.docx, link on page 2",
  "redirect_url": "https://www.example.com/investors",
  "techniques": ["T1039", "T1083"]
}'
```

The response, with status `201`, holds the `trigger_url` of a `web_url` or `web_image`, or the `trigger_names` of a `dns` honeytoken. Place it exactly as it is.

A `dns` honeytoken needs the zones of the DNS role. Without `NYKTUS_DNS_ZONES` set for the console, the request fails with `422` and the code `dns_not_configured`.

### Severity

Every event takes the severity of its honeytoken, and an incident takes the highest severity of its events. Unless you choose one, or a deception of the catalog does, a honeytoken has the default of its type:

| Type | Default | Why |
|---|---|---|
| `web_url` | `medium` | Opening a URL is deliberate, but what it pretends to lead to is unknown. |
| `web_image` | `low` | Mail gateways, previews and scanners load images without anyone opening them. |
| `dns` | `medium` | Resolving a name is deliberate, as for a URL. |

Raise the severity of a honeytoken that nobody has a reason to touch, such as credentials in a file that only an intruder reads. Lower it where harmless access is likely. An event keeps the severity the honeytoken had when it was recorded, so a change applies to later events only.

## The URL

Every honeytoken has a trigger value of 128 random bits, 26 characters of lowercase letters and digits. The URL is the address of the trigger followed by that value, for example `https://t.example.net/q3xwz7a2kfm4ub6tyc5nre2lpa`. The URL of a `web_image` ends with `.gif`.

The value cannot be changed. If a URL has been exposed to people who should not have it, for example in a screenshot, create a new honeytoken, place its URL and delete the old one.

### Where the value can stand

The value raises an event wherever it stands in a request to the trigger, so that what carries it can look like what it pretends to be: an API key, a token or a password instead of a link. There is nothing to configure, and the trigger does not go by the name of a parameter or a header.

In the examples, `<value>` stands for the trigger value of the honeytoken.

| Place | Example |
|---|---|
| A segment of the path | `https://t.example.net/api/v2/<value>/status` |
| The query | `https://t.example.net/export?api_key=sk_<value>` |
| The value of a header | `X-Api-Key: <value>`, `Authorization: Bearer <value>`, `Cookie: sid=<value>` |
| The credentials of a URL | `https://backup:<value>@t.example.net/`, which the client sends as `Authorization: Basic` |

- **The value is a run of exactly 26 letters and digits**, delimited by anything else, and compared in lower case. A prefix with a separator counts, as in `sk_`, `key-` or `Bearer `. A value inside a longer run, such as `abc` followed by the value, does not.
- **The trigger looks up at most 8 strings of that form per request:** those of the path first, then those of the query, then those of the headers by name. The first one that belongs to a honeytoken counts, also a disabled one. Neither the body nor the `Host` header is searched.
- **The answer still follows the form of the request**, as described under [What the trigger answers](#what-the-trigger-answers). A `web_image` needs a path that ends with `.gif`, also when its value stands in the query or a header.
- **A `POST` to `/` is the report of a sensor only if its `Authorization` header has the form of the secret of a honeypot.** Every other request there, for example from a log shipper that sends the value in a header, is recorded for the honeytoken.
- **The event does not say where the value stood.**

A value in the path or the query appears in the access logs of proxies and in browser histories; a value in a header does not. Make sure that the reverse proxy in front of the trigger does not log query strings.

### The address of the trigger

`NYKTUS_TRIGGER_URL` is the public address of the trigger, and every URL starts with it. Whoever finds a honeytoken sees it, and so do the systems that loaded it.

- **Reachable from the internet.** Stolen documents are opened on the intruder's infrastructure, not in your network. A trigger that only your network reaches sees nothing of that, see [Deploy](/operate/deploy#decide-where-the-trigger-is-reachable). The console stays internal. Nyktus refuses to start when both addresses name the same host.
- **Inconspicuous.** Use a host name that names neither Nyktus nor a decoy. The [stealth considerations](/security/stealth) explain why.
- **Stable.** The address is part of every placed URL. Changing it breaks the honeytokens you have placed.

### What the trigger answers

The trigger answers by the form of the request and never by what it knows. A `POST`, to any path, gets `200` without a body. Of the other requests, a URL that ends with `.gif` gets a transparent image of one pixel, and every other URL, `/` and `/robots.txt` included, gets a redirect: to the `redirect_url` of its honeytoken, or to the default target `NYKTUS_TRIGGER_DEFAULT_REDIRECT`. An unknown value, a disabled honeytoken and an active one look the same. No answer carries a header that names Nyktus, and every answer is sent with `Cache-Control: no-store`, so that a second request reaches the trigger as well.

The trigger reads URLs in lower case, so a URL that was written in upper case on its way, for example in a QR code, still counts.

Put a reverse proxy in front of the trigger. It answers malformed requests that would otherwise reach the HTTP server of Nyktus, and it can limit the rate of requests.

## Report with a POST

A log shipper or the webhook of a cloud service cannot open a link, but it can send a `POST` to the URL of a `web_url` honeytoken. Nyktus records the request as an event together with the start of its body. [Report with a POST](/guides/post-reports) describes what the sender sees, what Nyktus stores and what it costs.

## What an event records

The trigger records an event for every `GET`, `HEAD` and `POST` request of an enabled honeytoken. Other methods get the same answer as a `GET` and are not recorded, and neither are requests of a disabled honeytoken. The DNS role records an event for every query of a name that holds the value of an enabled honeytoken.

An event of the trigger holds:

| Field | Content |
|---|---|
| Honeytoken | Its identifier and type, and the techniques, severity and scenario it had at that time. The event keeps them when you change or delete the honeytoken. |
| Time | When the trigger recorded the request. |
| Client address | The address of the client. Set `NYKTUS_TRUSTED_PROXIES` so that it is the client and not your reverse proxy. |
| Method | `GET`, `HEAD` or `POST`. |
| `User-Agent`, `Referer`, `Accept-Language` | The headers of the request, cut to 512, 1024 and 128 bytes, with unprintable characters replaced. The client chooses them, so treat them as claims. The `Referer` often shows where an image was embedded. |
| Body | For a `POST`, the first 4096 bytes of the body, as text that the client chose. See [Report with a POST](/guides/post-reports). |

Nothing else is recorded: no cookies, no other headers, and a body only for a `POST`. An event of the DNS role is described in [DNS honeytokens](/guides/dns-honeytokens#what-an-event-records).

Events contain personal data, such as client addresses. Give an integration that needs them the scope `events:read`, and keep it from the others.

A request is not recorded once 100 events of its honeytoken, over HTTP and DNS together, occurred within a minute before or after it, so that a flood of requests for one known URL cannot fill the database. The limit counts when an event occurred, not when it was recorded, so that what an [edge](/operate/edge) buffered during an outage is limited as it would have been live. The trigger counts the requests beyond the limit and logs their number once a minute as `trigger: requests not recorded` with the identifier of the honeytoken.

## Change and retire

- **Disable instead of delete** while you are unsure whether a URL is still placed somewhere. A disabled honeytoken records no events and answers as before.
- **Delete** when you have removed the URL from where you placed it. Its events remain. A request of the URL is then answered like any unknown URL and no longer recorded.
- **Scenario.** A new honeytoken stands alone. Add it to a scenario so that its events join the incident of that scenario.

To change or delete a honeytoken, see [`PATCH`](/api/reference/honeytokens#updateHoneytoken) and [`DELETE`](/api/reference/honeytokens#deleteHoneytoken). A member you leave out of a `PATCH` stays as it is, `"redirect_url": null` removes the redirect, and `"techniques": []` removes the techniques.

## Who can read honeytokens

Honeytokens and their notes are the most sensitive data of an installation: whoever reads them knows which URLs to avoid. Give integrations that do not manage honeytokens API keys without the scopes `honeytokens:read` and `honeytokens:write`, and grant the role `viewer` only to people who need to see the decoys. See [Authentication](/api/authentication#choosing-scopes).

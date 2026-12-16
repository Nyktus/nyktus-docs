---
title: Concepts
description: The terms that every page of this documentation uses, and how the things they name relate.
---

# Concepts

Nyktus uses a small set of terms with fixed meanings. This page defines them and states the rules that connect them. Read it once, then use it as a reference.

## Terms

| Term | Meaning |
|---|---|
| Honeytoken | A trigger that raises an event when it is requested or resolved: a URL, an image, a QR code or a DNS name. |
| Honeypot | A network service that the sensor emulates. It answers like the real service and offers nothing behind the login. |
| Scenario | A group of honeytokens and honeypots that together tell one believable story. It has a name and notes. |
| Deception | An example in the catalog: a story, a guide, the ATT&CK techniques that a trigger suggests, and static example files. It creates nothing, and nothing refers to it. |
| Catalog | The collection of deceptions. It ships with Nyktus and is the same in every installation. |
| Event | One recorded interaction with a honeytoken or honeypot: a request, a DNS query or a session. |
| Incident | Correlated events. You triage incidents, not events. |
| Alert | The single notification sent when an incident opens. |
| Sensor | The program `nyktus-sensor`, which runs honeypots inside a monitored network and reports their sessions. |
| Trigger | The server role that answers the URLs of honeytokens and receives the reports of sensors. |

## How the parts relate

A honeytoken or honeypot belongs to at most one scenario or stands alone. One installation serves one organization; there is no multi-tenancy.

A deception is reading matter. Its guide says which honeytokens and honeypots to create, usually in a scenario, and you create them yourself. The guide and the example files are static text; Nyktus renders and generates nothing. You replace the placeholder for a honeytoken in a file, adapt names and passwords, and place the file yourself. Nyktus does not remember which deception you set up, so a later release with a changed catalog changes neither your decoys nor the files you placed.

## From touch to alert

1. Someone requests a honeytoken, resolves its name, or connects to a honeypot. Nyktus records an **event**.
2. The event joins the open **incident** of its scenario. If the honeytoken or honeypot stands alone, it joins the open incident of that resource. If there is no open incident, the event opens one.
3. Opening an incident raises its **alert**. Later events join the incident without another alert, until someone closes it.

An incident is `open`, `acknowledged` or `closed`. Close an incident when you have finished looking into it. While it stays open, a new event of the same scenario or resource joins it silently, even if it comes from someone else. A closed incident is never opened again: the next event opens a new incident with a new alert. An incident without an event for 14 days is closed automatically; the operator can change the period or switch this off.

## ATT&CK

Techniques of MITRE ATT&CK describe attacker behavior. They are attached to honeytokens, honeypots, events and incidents, so that an alert says what the touch suggests, and a deception names the techniques that a trigger of its story suggests. The console shows a technique as identifier and name, such as `T1110 Brute Force`.

Nyktus offers a selection of techniques of ATT&CK Enterprise, those that a decoy can see, grouped by tactic. A technique outside it would claim a coverage that does not exist. Honeytokens, honeypots and the override of an incident accept only these, up to 20 each; any other gets `400` with the code `invalid_request` and the `field` `techniques` or `techniques_override`. [`GET /api/v1/attack/techniques`](/api/reference/attack#listAttackTechniques) lists them with their names and tactics, and needs `catalog:read`. In the console, you choose techniques by searching for a name or an identifier, or by ticking them under their tactic.

The techniques are no configuration of Nyktus: they document what a decoy detects.

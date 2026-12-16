---
title: Scenarios
description: Group decoys that tell one story, so that an intruder who follows it raises one incident.
---

# Scenarios

A scenario groups the decoys that tell one story, such as the honeytokens placed on one file share, or the files and hosts of one admin workstation. An intruder who follows the story touches several of them. Nyktus correlates their events into one incident with one alert, instead of one incident for each honeytoken.

A honeytoken or honeypot belongs to at most one scenario or stands alone. A scenario belongs to the team, not to the account that created it.

## Create one

Create a scenario with [`POST /api/v1/scenarios`](/api/reference/scenarios#createScenario) or in the console. It has a name and notes, nothing else. Use the notes for the story and for where the decoys are placed, so that whoever triages an incident or cleans up knows. Names need not be unique.

```sh
curl --fail-with-body --request POST "<console-url>/api/v1/scenarios" \
  --header "Authorization: Bearer $NYKTUS_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{"name": "Admin workstation ws07", "notes": "VPN and RDP files in the documents folder of the local admin"}'
```

The answer is `201` with the scenario: its `id`, `name`, `notes`, `created_at` and `updated_at`. Use the `id` as `scenario_id` below.

Honeytokens and honeypots join through their own operations, see below. A [deception of the catalog](/guides/catalog) is a guide for a story: it says which decoys to create in the scenario, but the scenario does not refer to it.

## Add decoys

A honeytoken or honeypot joins a scenario when you create it, with `scenario_id`:

```sh
curl --fail-with-body --request POST "<console-url>/api/v1/honeytokens" \
  --header "Authorization: Bearer $NYKTUS_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{"type": "dns", "name": "Jump host", "scenario_id": "<scenario-id>"}'
```

[`POST /api/v1/honeypots`](/api/reference/honeypots#createHoneypot) takes the same member. Without it, the decoy stands alone. The answer shows the scenario in `scenario_id`:

```json
{
  "id": "06c52f0c-e178-4c00-9991-a07186d6ec28",
  "type": "dns",
  "name": "Jump host",
  "notes": "",
  "enabled": true,
  "redirect_url": null,
  "techniques": [],
  "severity": "medium",
  "trigger_value": "ibnxeba62d45q733la64tk7v6e",
  "trigger_url": null,
  "trigger_names": ["ibnxeba62d45q733la64tk7v6e.d.example.net"],
  "scenario_id": "3bd4cbd0-1b32-4acc-8be2-9d5424154230",
  "created_at": "2026-11-06T17:39:08.58964Z",
  "updated_at": "2026-11-06T17:39:08.58964Z"
}
```

Two requests fail without creating anything. A scenario that does not exist gets `422`:

```json
{"error": {"code": "scenario_not_found", "message": "the scenario does not exist", "request_id": "CYQSNAWAL2MUHOZ5WVBOLR57JR"}}
```

An identifier that is not a UUID in lowercase letters gets `400` with the message `scenario_id must be a UUID in lower case`, and so does `null`.

A decoy that already exists joins through an operation of its own, not through a change of the decoy, because the scenario decides how its events are correlated:

```sh
curl --fail-with-body --request PUT "<console-url>/api/v1/honeytokens/<id>/scenario" \
  --header "Authorization: Bearer $NYKTUS_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{"scenario_id": "<scenario-id>"}'
```

[`PUT /api/v1/honeypots/<id>/scenario`](/api/reference/honeypots#assignHoneypotScenario) works the same way. The rules:

- Assigning a decoy to the scenario it already belongs to changes nothing.
- A decoy that belongs to another scenario gets `409` (`honeytoken_in_scenario` or `honeypot_in_scenario`). Remove it from that scenario first, so that nothing takes a decoy from a scenario by mistake.
- `DELETE` on the same path removes the decoy from its scenario. It stays and stands alone.

Creating a decoy in a scenario and changing its scenario need `honeytokens:write` or `honeypots:write`, not `scenarios:write`: the decoy changes, the scenario does not. The audit log records the scenario as the field `scenario_id` of `honeytoken.create`, `honeypot.create` or the update.

[`GET /api/v1/honeytokens?scenario_id=<scenario-id>`](/api/reference/honeytokens#listHoneytokens) and the same filter of [`GET /api/v1/honeypots`](/api/reference/honeypots#listHoneypots) list the decoys of a scenario.

## Incidents of a scenario

The events of every honeytoken and honeypot of a scenario join one open incident, with one alert. A request of a URL and a session on a host of the same story are one incident. The incident and its alert name the scenario as their resource, and `GET /api/v1/incidents?resource_id=<scenario-id>` lists the incidents of a scenario.

An event belongs to the scenario its decoy belonged to when the event was recorded:

- A decoy that joins a scenario while it has an open incident of its own keeps that incident open until it is triaged or closes after its inactivity. Its next events join the incident of the scenario.
- A decoy that leaves a scenario opens incidents of its own again.
- Incidents of a scenario remain when the scenario is deleted.

## Delete a scenario

[`DELETE /api/v1/scenarios/<id>`](/api/reference/scenarios#deleteScenario) deletes a scenario. The parameters `honeytokens` and `honeypots` choose what happens to each kind of member:

- `keep`, the default, removes them from the scenario. They stay and stand alone. The next events of a honeytoken open incidents of their own.
- `delete` deletes them with the scenario. Remove their URLs and names from where you placed them, and stop the honeypots on their sensor, because a deleted honeytoken or honeypot records nothing. The files you placed stay where they are; take them away yourself.

```sh
curl --fail-with-body --request DELETE \
  "<console-url>/api/v1/scenarios/<id>?honeytokens=delete&honeypots=delete" \
  --header "Authorization: Bearer $NYKTUS_API_KEY"
```

The answer is `204`. Events and incidents remain either way. The deletion and everything it removes take effect together or not at all.

`honeytokens=delete` needs `honeytokens:write` and `honeypots=delete` needs `honeypots:write`, each as well as `scenarios:write`, because honeytokens and honeypots join a scenario only through these permissions. Without the permission the request gets `403` before the scenario is looked up. The console offers the option to delete the members only if you hold both `honeytokens:write` and `honeypots:write`.

## Who can read scenarios

Names and notes tell where decoys are placed and what they are called, so they are part of the inventory. Give integrations that do not manage scenarios API keys without `scenarios:read` and `scenarios:write`. See [Authentication](/api/authentication#choosing-scopes).

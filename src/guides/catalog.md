---
title: Deception catalog
description: Choose a deception, set up the decoys that its guide names, and know what its example files can and cannot give away.
---

# Deception catalog

The catalog holds the deceptions that ship with Nyktus. A deception is an example of a story, such as remote access files whose server names are DNS honeytokens. It holds a guide, the MITRE ATT&CK techniques that a trigger suggests, and example files to adapt and place. This page helps you choose one, set it up and understand what its files give away.

A deception is reading matter. It creates nothing, and nothing refers to it: you create the honeytokens and honeypots that its guide names yourself, usually in a [scenario](/guides/scenarios), and place the files.

The catalog is part of the server binary and the same in every installation. Nyktus checks it when the server starts, and a server whose catalog does not validate does not start. Nothing is loaded at runtime, and the catalog contains no executable code. Its texts are in English. New deceptions come with new releases. To add your own, put them into `catalog/` of the source and build Nyktus yourself, as `catalog/README.md` of the repository describes.

## What a deception holds

In the console, Catalog lists the deceptions, and the page of each shows its guide, its techniques as identifier and name, such as `T1110 Brute Force`, and its example files for download.

[`GET /api/v1/catalog/deceptions`](/api/reference/catalog#listCatalogDeceptions) returns the whole list, ordered by identifier and not paged, with the summary of each deception. [`GET /api/v1/catalog/deceptions/<id>`](/api/reference/catalog#getCatalogDeception) returns one in full.

| Field | Meaning |
|---|---|
| `title`, `summary` | What the deception pretends to be and what a trigger tells. |
| `techniques` | The MITRE ATT&CK techniques that a trigger of the deception suggests, by identifier. [`GET /api/v1/attack/techniques`](/api/reference/attack#listAttackTechniques) names them. Nothing receives them: choose the techniques of your honeytokens and honeypots yourself. |
| `guide` | The instruction in Markdown, with the sections `Story`, `Setup`, `Testing`, `Limits` and, where something stays behind in a system, `Removing`. |
| `files` | The example files, each with its `name`, its `format` and its `size` in bytes. |

## Set up a deception

1. **Create a scenario** for the story, so that its decoys raise one incident, see [Scenarios](/guides/scenarios).
2. **Create the honeytokens and honeypots** that the `Setup` section of the guide names, in the scenario. In the console, Create honeytoken and Create honeypot on the page of the scenario open the form with the scenario filled in, and nothing else.
3. **Download the example files** and replace the placeholders with the values of the honeytokens, see below.
4. **Adapt names and passwords,** place the files, and write in the notes of the scenario where you placed them.
5. **Test** with the command in the `Testing` section of the guide, then close the incident that the test opened.

Nyktus does not remember which deception you set up. A later release with a changed catalog changes the guide you read, not the decoys you created or the files you placed.

## Example files

The files are static text that the catalog holds. Nyktus fills in nothing, generates nothing and stores nothing when you use a deception. [`GET /api/v1/catalog/deceptions/<id>/files/<name>`](/api/reference/catalog#downloadCatalogDeceptionFile) returns a file as an attachment with its name:

```sh
curl --fail-with-body --remote-header-name --remote-name \
  --header "Authorization: Bearer $NYKTUS_API_KEY" \
  "<console-url>/api/v1/catalog/deceptions/remote-access/files/wg0.conf"
```

The answer carries the headers `Content-Disposition: attachment; filename=wg0.conf`, `Content-Type: application/octet-stream`, `Content-Security-Policy: default-src 'none'; sandbox`, `X-Content-Type-Options: nosniff` and `Cache-Control: no-store`. The type follows the `format` of the file: `text` comes as `text/plain`, `markdown` as `text/markdown`, `html` as `text/html`, and `config`, a file that a tool reads, as `application/octet-stream`. The file is what the catalog holds, with the placeholder in it.

A file is not an inventory and not private. Three things follow, and you do them by hand:

- **Replace the placeholder.** A honeytoken stands as `Honeytoken-Domain` for a DNS honeytoken and `Honeytoken-URL` for a URL or an image. If a deception has several honeytokens of one kind, the placeholder names the honeytoken as well, such as `Honeytoken-Domain-Database`, and the `Setup` section of the guide says which placeholder belongs to which honeytoken. The value to enter stands on the page of the honeytoken and in the table of its scenario.
- **Change names and passwords.** The names and passwords in a file are the same in every installation, and the catalog is public. Anyone can look a password up. Adapt them to your environment before you place the file, and do not reuse a real one.
- **Adapt the file to its place.** Dates, owner and location are yours, see [Placement](/security/stealth#files-and-placement).

The web console never opens a file. It saves it for you, because a file of the format `html` would otherwise run in the origin of the console. The headers above keep a browser from rendering it for the same reason. Downloads are not recorded in the audit log, because the catalog holds no inventory.

A script that creates accounts, such as those of the deception `ad-decoy-accounts`, is part of the guide and not a file. It generates its passwords itself when it runs.

## What the files contain

The catalog never names Nyktus and carries no identifier of it. It rejects an example file whose name or text contains the product name, "honeytoken", "honeypot", "decoy", "deception", "canary", a short form of a Creative Commons license or the identifier of its deception, apart from the placeholders. Guides are read by you and may say what the deception is. A file only causes a DNS lookup or an HTTP request when a program uses it. It never runs code on the system that opens it.

What the catalog cannot hide is that it is public. Anyone can read the example files, so an intruder who knows the project can recognize a file that you placed unchanged. Adapt the names and the passwords, and place the file where it fits.

## Who can read the catalog

Every role reads the catalog, as do API keys with `catalog:read`. The catalog holds no inventory: it says which deceptions exist, not which ones you use.

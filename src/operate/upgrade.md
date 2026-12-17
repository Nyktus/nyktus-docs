---
title: Upgrade
description: What an upgrade within a major version keeps, and how to upgrade the server, the sensors and the edges.
---

# Upgrade

From 1.0.0 on, Nyktus follows semantic versioning: within a major version, you can upgrade to any later release without changing your scripts, your settings or your sensors. This page says what that covers and in which order to upgrade.

## What an upgrade keeps

Within a major version, an upgrade to a later release keeps:

- **The API** under `/api/v1`: its operations and the members of requests and responses keep their meaning. A release may add operations, optional members of a request and members of a response. The member `field` of an [error](/api/#errors) keeps its form; the text of `message` may change.
- **The configuration**: the environment variables and `sensor.yaml` keep their names and meaning. A new setting is optional.
- **The sensors**: a server accepts the reports of every sensor of its major version that is not newer than itself, so the sensors need not be updated with the server.
- **The database**: every release upgrades the database of an earlier one with the migrations it runs at startup.

The pages of the console, the log messages, the [metrics](/operate/metrics) and the deceptions of the catalog may change in any release.

## Upgrade an installation

1. [Back up the database](/operate/database#backup) and keep the encryption keys.
2. Upgrade the server. With the [reference installation of Compose](/operate/deploy#run-with-compose), set `NYKTUS_VERSION` in `.env` to the new version, then run `docker compose pull` and `docker compose up --detach`: the migrations run before the roles start. With binaries, run [`nyktus migrate`](/operate/database) with the owner login first, then start the roles with the new binary.
3. With [edges](/operate/edge), upgrade the collector before the edges: the collector refuses entries of a later version and waits for them.
4. Upgrade the sensors when it suits you, never to a version newer than the server.

`migrate` applies the migrations that the database does not have yet and leaves the others as they are. It stops with `applied migration has been modified` for a database of a version before 1.0.0, which has to be created anew, and for one that a build outside the releases has changed. It changes nothing then: start the previous version again, or create a new database.

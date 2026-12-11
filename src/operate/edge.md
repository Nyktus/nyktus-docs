---
title: Run the trigger in a perimeter network
description: Run the trigger and the DNS role on a host without access to the database, and let a collector inside fetch what they received.
---

# Run the trigger in a perimeter network

After this page, the trigger and the DNS role run on a host in a perimeter network that opens no connection inwards and holds no database login, and a role inside, the collector, fetches what they received and records it. Nothing else changes: honeytokens keep their URLs, and sensors report to the same address. This needs version 0.5.0 or later.

Use it when your rules allow no connection from a host that the internet reaches into the internal network. Otherwise the [usual deployment](/operate/deploy) is simpler: the trigger connects to the database with a login that can only record.

## How it works

The trigger and the DNS role run as an **edge**: they answer as always, keep what they receive in memory, and serve it on a port of their own, the fetch API. The **collector** runs inside, connects to the fetch API over HTTPS, records each entry through the same functions of the database as the trigger, and then releases it on the edge.

```text
internet ──443, 53──▶ edge host ◀──8443, 8444── collector ──▶ PostgreSQL
                                                inside
```

What a taken-over edge host gives an intruder is less than a taken-over trigger: no database login and no way inwards, and the edge learns nothing about what became of an entry, so it cannot test a value it found. What differs from a trigger with a database:

- **No redirect target of a honeytoken.** An edge does not know which value has one, so it sends every client to `NYKTUS_TRIGGER_DEFAULT_REDIRECT`.
- **Entries wait in memory for an hour at most.** If the collector cannot fetch for longer, older entries are dropped and counted. An edge that is killed loses what it holds; one that is stopped waits up to ten seconds for the collector.
- **A flood displaces.** An edge cannot tell an invented value or secret from a real one. Each kind of entry (requests, DNS queries, reports of sensors) has its own share of the buffer, 64 MiB in all by default, and a full share drops the new entry, not the first one, which raised the alert. A rate limit at the proxy bounds a single source, see [the proxy](#the-proxy-and-its-rate-limit).
- **The secret of the collector empties the buffer.** Whoever holds it can fetch and release entries, so that they are never recorded. The collector notices this and logs it, see [Logs](#logs).
- **Times.** An event keeps the time at which the edge received it, so it can be recorded up to an hour later. Lists of events are ordered by the time of recording, see [Reading incidents and events](/guides/incidents#reading-incidents-and-events).

## Before you start

- Two hosts: the edge host in the perimeter network, and an internal host with the installation of [Deploy](/operate/deploy) and access to the database.
- A firewall rule from the collector to the fetch ports of the edge host, 8443 for the trigger and 8444 for the DNS role, and no rule from the edge host inwards.
- The host name of the trigger and, for DNS honeytokens, the delegation of the zones point to the edge host.

The steps below use the reference installation in `deploy/compose` of the source, which has a file for each host. With binaries, see [Without containers](#without-containers).

## Set it up with Compose

1. **Secret.** On the internal host, in `deploy/compose`, create the secret of the collector and its hash:

   ```sh
   docker compose run --rm --no-deps migrate edge-secret
   ```

   ```text
   NYKTUS_COLLECTOR_EDGE_SECRET=<43 characters>
   NYKTUS_EDGE_SECRET_HASH=<64 hexadecimal digits>
   ```

   The first line belongs to the collector, the second to the edge. The edge keeps only the hash, so a taken-over edge reveals no secret with which another edge could be emptied. Run the command before you add the collector to `.env`, because Compose then needs the secret for every command.

2. **Certificate of the fetch API.** The edge needs a certificate for the name under which the collector reaches it. A self-signed one is enough, because the collector then trusts exactly this certificate:

   ```sh
   mkdir -p certs/edge
   openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 365 \
     -keyout certs/edge/privkey.pem -out certs/edge/fullchain.pem \
     -subj "/CN=edge.example.net" -addext "subjectAltName=DNS:edge.example.net"
   ```

   The fetch API speaks TLS 1.3 only. A new certificate takes effect when the edge restarts; when it expires, the collector stops fetching and the edge drops entries after an hour.

3. **Edge host.** Copy `edge.compose.yaml`, `edge.env.example`, `nginx/` and `certs/edge/` to the edge host, never the `.env` of the internal host. The containers run as the user 65532, so give the key to it there, after the copy, which does not keep the owner:

   ```sh
   sudo chown root:65532 certs/edge/privkey.pem && sudo chmod 0640 certs/edge/privkey.pem
   ```

   Copy `edge.env.example` to `.env` and fill it in: `NYKTUS_EDGE_BIND` is the address of the edge host that the collector reaches, never one that the internet reaches, and `NYKTUS_EDGE_SECRET_HASH` the second line of step 1. Put the certificate of the trigger host into `certs/trigger/`, list the addresses of your sensors and log shippers in `nginx/trigger-unlimited.conf` (see [the proxy](#the-proxy-and-its-rate-limit)), and start:

   ```sh
   docker compose up --detach
   ```

   The profile `trigger-proxy` starts the nginx of the trigger, and `dns` the DNS role as a second edge with the fetch port 8444. The edge refuses to start with a database URL, the encryption keys or the secret of the collector in its environment, because none of them belongs on this host.

4. **Internal host.** If this installation ran the profiles `trigger-proxy` or `dns`, stop their services first, because Compose leaves running what a removed profile started:

   ```sh
   docker compose rm --stop --force trigger-proxy dns
   ```

   Put the certificate of the edge, not its key, into `certs/collector/ca.pem`. In `.env`, remove those two profiles and fill in the settings under "Edge in a perimeter network": `COMPOSE_FILE`, `NYKTUS_COLLECTOR_EDGES` with one entry per edge, such as `trigger=https://edge.example.net:8443,dns=https://edge.example.net:8444`, the first line of step 1, a new database password, and `NYKTUS_COLLECTOR_CA_FILE`. Set `NYKTUS_TRIGGER_URL` to the address of the edge and `NYKTUS_DNS_ZONES` to its zones, then:

   ```sh
   docker compose up --detach
   ```

   The service `collector-login` creates the database login of the collector, also in a database that exists already, and ends. The internal trigger stops, because the edge takes its place.

## Without containers

The edge and the collector are the same binary with other settings, under the unit of [Deploy](/operate/deploy#run-with-systemd). On the edge host, the trigger reads these settings and no `trigger.db.env`; create that file empty, because the unit reads it. `/etc/nyktus/trigger.env`:

```sh
NYKTUS_TRIGGER_DEFAULT_REDIRECT=https://www.example.com/
NYKTUS_TRUSTED_PROXIES=127.0.0.1
NYKTUS_EDGE_ADDR=192.0.2.20:8443
NYKTUS_EDGE_TLS_CERT_FILE=/etc/nyktus/edge/fullchain.pem
NYKTUS_EDGE_TLS_KEY_FILE=/etc/nyktus/edge/privkey.pem
NYKTUS_EDGE_SECRET_HASH=<64 hexadecimal digits>
```

Make the key readable for the user `nyktus` only. A DNS role on the same host can share the process and its buffer (`--roles=trigger,dns`), or run as a second edge with an address of its own.

Inside, create the login of the collector with `setup.sh --collector`, see [Database setup](/operate/database#set-up), and start `nyktus@collector` with `/etc/nyktus/collector.env`:

```sh
NYKTUS_COLLECTOR_EDGES=trigger=https://edge.example.net:8443
NYKTUS_COLLECTOR_EDGE_SECRET=<43 characters>
NYKTUS_COLLECTOR_CA_FILE=/etc/nyktus/edge-ca.pem
```

[Configuration](/operate/configuration#edge) lists every setting of both.

## The firewall of the fetch ports

Allow only the collector to reach the fetch ports. Docker publishes ports past the rules of `ufw`, so restrict them in a firewall in front of the host, or on the host in the chain `DOCKER-USER`. A rule there sees a packet after Docker has redirected it to the container, where the fetch ports and the HTTPS of the proxy are all port 8443. Match the port that the client asked for, with `conntrack`, and only in that direction, or the rule also drops the answers of the container:

```sh
sudo iptables -I DOCKER-USER -p tcp -m conntrack --ctorigdstport 8443 --ctdir ORIGINAL ! -s 192.0.2.10 -j DROP
sudo iptables -I DOCKER-USER -p tcp -m conntrack --ctorigdstport 8444 --ctdir ORIGINAL ! -s 192.0.2.10 -j DROP
```

Replace `192.0.2.10` with the address of the collector. Make the rules permanent as your distribution does for others. The experimental nftables backend of Docker has no `DOCKER-USER` chain, see its [documentation](https://docs.docker.com/engine/network/firewall-nftables/).

## The proxy and its rate limit

The proxy of the trigger in `deploy/compose`, which the edge uses as well, passes on 30 requests a second per client address, with a burst of 60. A request beyond that never reaches the trigger and is answered as the trigger answers: a `POST` with an empty `200`, a path that ends with `.gif` with the image, anything else with the redirect. Nothing of it is recorded, and nobody sees an error.

Everyone behind one address shares its limit: the honeypots of a sensor, which can report many sessions at once when an attacker connects again and again, the log shippers of a network, and an attacker in the same network. List the addresses from which your sensors and log shippers reach the trigger in `nginx/trigger-unlimited.conf`, one `<address or network> 1;` per line, and reload the proxy after you have checked the file, because a mistake in it keeps nginx from starting:

```sh
docker compose exec trigger-proxy nginx -t && docker compose exec trigger-proxy nginx -s reload
```

While the trigger does not answer, for example during an upgrade, the proxy answers a `POST` with `502` and no body, which sensors and log shippers repeat, and everything else with the redirect.

## Check that it works

Request any URL of the trigger host and look at the log of the edge. Within a minute it counts its entries:

```text
{"time":"2026-12-05T07:46:43.161550709Z","level":"INFO","msg":"edge: entries","queued":316,"fetched":316,"waiting":0}
```

`fetched` equal to `queued` and `waiting` at `0` mean that the collector keeps up. The collector logs `collector: entries` per edge, with what it `recorded` and the other outcomes. A request of a honeytoken that exists shows as an event in the console. The metric `nyktus_edges{status="stale"}` counts the edges that the collector has not fetched from for five minutes, see [Metrics](/operate/metrics#suggested-alerts).

## Logs

[Logs](/operate/logs#edge) lists every record. Those that need an action:

| Record | Meaning | What to do |
|---|---|---|
| `collector: pulling failed` | The collector cannot reach an edge or does not accept its answer. | Check the address, the firewall and the certificate. If `error` names a report of a later version, update the collector. |
| `collector: entries released by someone else` | Someone else fetched from the edge with the secret of the collector. | Create a new secret, set it on both sides, and check who reaches the fetch port. |
| `collector: edge restarted, entries that were not fetched are lost` | The edge process started anew. | None, unless it repeats: then look at the edge host. |
| `edge: entries dropped` | The buffer was full (`full`) or an entry waited an hour (`too_old`). | Check that the collector runs and fetches; raise `NYKTUS_EDGE_BUFFER_BYTES` with the memory of the container. |

## Operate it

- **Upgrade the collector before the edges.** The collector refuses entries of a later version and waits for them; the edge then shows as stale until the collector is updated.
- **Change the secret** by creating a new one and setting both lines; the edge takes it at its next start.
- **Several collectors** may fetch from the same edges, for example one per data center: each entry is recorded once.
- **Retire an edge** by removing it from `NYKTUS_COLLECTOR_EDGES` and restarting the collector, then delete its place, or it stays stale:

  ```sh
  docker compose exec db psql --username postgres --dbname nyktus --command "DELETE FROM edge_cursors WHERE edge = 'dns'"
  ```

  Renaming an edge also starts a new place, and the collector logs `collector: entries were released before the first fetch` once.

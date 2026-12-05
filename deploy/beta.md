# LifeQuest beta — lifequest.arcnir.com

A second, fully separate copy of the app for friends & family, on the same Kali server as HQ.
Same code; its **own database, secrets, push keys, backups and Cloudflare tunnel**. HQ
(hq.ridwansharif.com) and your data in it are not touched by anything below.

```mermaid
flowchart LR
  subgraph Kali
    A["~/hq — project hq<br/>port 3100, homelab tunnel"] --> AD[(hq database)]
    B["~/lifequest-beta — project lqbeta<br/>port 3101, own tunnel"] --> BD[(beta database)]
  end
  CF1[Cloudflare: ridwansharif.com] --> A
  CF2[Cloudflare: arcnir.com] --> B
```

## 1. Cloudflare tunnel (you, in the **arcnir.com** Cloudflare account)

arcnir.com lives in a different Cloudflare account than ridwansharif.com, so it gets its own tunnel.

1. Cloudflare dashboard → the account that has **arcnir.com** → **Zero Trust** → **Networks → Tunnels**
   → **Create a tunnel** → **Cloudflared** → name it `lifequest-beta` → Save.
2. On "Install and run a connector", pick **Docker**. Copy the long token from the command shown
   (the part after `--token`). Don't run that command anywhere — our setup script takes the token.
   Click **Next**.
3. **Public hostname**: Subdomain `lifequest`, Domain `arcnir.com`, Path empty.
   Service **Type** `HTTP`, **URL** `web:3000` → **Save tunnel**.

(`web:3000` is the beta's web container on its own private network — the tunnel container sits
next to it, so this name only ever reaches the beta.)

## 2. Server (you run the script; Claude can do the rest with your go)

```bash
git clone https://github.com/Ridwan155-Akasake/LifeQuest.git ~/lifequest-beta
cd ~/lifequest-beta
bash deploy/setup-beta-env.sh          # asks: your beta admin password, the tunnel token (hidden)
mkdir -p data/uploads data/downloads backups
docker compose config --format json | grep -m1 '"name"'   # must say lqbeta, not hq
docker compose up -d --build           # db + migrate + web + ticker + backup + cloudflared
docker compose run --rm tools npm run db:seed              # your admin account's starter boards
```

Check: `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3101/login` → 200, then
https://lifequest.arcnir.com/login → 200.

## 3. Invite people

Sign in at https://lifequest.arcnir.com (username blank + your beta admin password) →
**Admin · invites** → "Who is it for: Rakib" → **Create invite link** → send it privately.

## Updating the beta later

```bash
cd ~/lifequest-beta && docker compose exec -T db pg_dump -U hq -d hq -Fc > backups/pre-update-$(date +%F_%H%M).dump
git pull --ff-only && docker compose up -d --build
```

## Undo (removes the beta and all its data)

```bash
cd ~/lifequest-beta && docker compose down && cd ~ && rm -rf ~/lifequest-beta
```
Then delete the `lifequest-beta` tunnel in Cloudflare. HQ is unaffected.

# LifeQuest

**A self-hosted personal operating system, built for an ADHD brain and powered by local AI.**

LifeQuest is a set of small apps that each do one job well and share what they know. They capture
anything instantly, show only what matters today, nudge at the right moment, and remember
everything I've read, said or decided. All of it runs on my own homelab. Cloud AI is only a fallback.

This repo holds **HQ**, the live core app, plus the plans for the whole ecosystem.

## The ecosystem

| App | Role | Status | Code |
|---|---|---|---|
| **HQ** | *Do.* Tasks, habits, reminders, focus timer, XP and "boss" overdue tasks, Android app with widgets | 🟢 live at hq.ridwansharif.com · invite-only beta at lifequest.arcnir.com | this repo |
| **SecondBrain** | *Remember.* Telegram / voice / meeting capture → transcripts → cleaned, linked notes → embeddings + RAG | 🧪 running 24/7, AI stages limited by hardware | [SecondBrain](https://github.com/Ridwan155-Akasake/SecondBrain) |
| ↳ **Meeting worker** | Meeting recordings → speaker-labelled transcripts, English translation, AI title; briefs next | 🧪 running, 60–100 min per hour of audio on CPU | [meeting-worker](https://github.com/Ridwan155-Akasake/SecondBrain/tree/main/meeting-worker) |
| **ArcReader** | *Read.* Ebook reader built for listening, with offline neural voices | 🟡 alpha | [ArcReader](https://github.com/Ridwan155-Akasake/ArcReader) |
| **WristLink** | *Reach.* Phone ⇄ watch bridge for watches with no SDK, ntfy in/out | 🟡 alpha | [WristLink](https://github.com/Ridwan155-Akasake/WristLink) |
| **Butler** | *Think.* One local AI assistant across all of the above, acting only with approval | 🧪 experimental design | [plan](docs/ecosystem/butler.md) |

## How it connects

```mermaid
flowchart TB
  subgraph Capture["Capture: anywhere, instantly"]
    TG[Telegram<br/>text · voice · photos · links]
    MEET[Meeting recordings]
    HQC[HQ quick capture<br/>web · widgets · voice]
    WATCH[Watch replies]
  end

  subgraph SB["SecondBrain: remember"]
    WH[Whisper<br/>voice notes]
    MW[Meeting worker<br/>WhisperX · diarization · translate]
    CA[Capture agent<br/>clean + tag]
    VEC[(Embeddings<br/>ChromaDB)]
    VAULT[(Obsidian vault<br/>Markdown)]
  end

  subgraph Do["HQ: do"]
    TASKS[(Tasks · habits · trackers)]
    FEED[Feed + reminders]
  end

  AR[ArcReader<br/>books · highlights]
  NTFY[ntfy bus] <--> WL[WristLink<br/>watch]
  WATCH --> WL

  TG --> WH --> CA
  TG --> CA
  MEET --> MW --> VAULT
  CA --> VAULT --> VEC
  HQC --> TASKS
  TASKS --> FEED --> NTFY

  subgraph AI["Local AI (GPU node, planned)"]
    LLM[Ollama models]
    BUT[Butler<br/>ask · brief · suggest]
  end

  VEC --> BUT
  TASKS --> BUT
  AR -.->|highlights| VEC
  LLM --- BUT
  BUT -->|task drafts, approved with one tap| TASKS
  MW -.->|meeting brief: decisions + action items| BUT
```

- **SecondBrain → HQ:** quest ideas and (soon) meeting action items arrive in HQ as drafts I approve.
- **SecondBrain bot → HQ feed:** HQ has an ingest API so bot events land on one timeline (hook being wired up).
- **HQ → WristLink:** reminders go out over self-hosted ntfy to the watch, and watch replies come back.
- **Everything → Butler:** one shared index, so a single question can search notes, meetings, tasks and books.

## Why I'm building toward a GPU node

The whole ecosystem runs on a 4-core, 2 GHz homelab APU. The apps are fine; the AI isn't. A
one-hour meeting takes 60–100 minutes to transcribe, a single embedding call takes about two minutes,
and the RAG search and meeting briefs are too slow to use. A GPU on the LAN turns these from
overnight batch jobs into features that answer while you wait.

I'm also using these pipelines as a **real-world test bench for new GPU hardware**: rendering
and FP64 simulation on one side, and porting a production speech and embedding stack on the
other. Workloads, measurements and the test plan: [`docs/ecosystem/gpu-workloads.md`](docs/ecosystem/gpu-workloads.md).

## HQ: the app in this repo

Self-hosted task tracker built for an ADHD brain: quick capture (text, voice, photo), a Today list,
repeating tasks and habits, nag-until-answered reminders, a focus timer with XP rewards, overdue
tasks as "bosses", trackers (mood, water, meds), weekly review, Google Calendar sync, and a native
Android app with home-screen widgets and full-screen alarms. Multi-user with invite links for the
friends-and-family beta.

- App code: [`web/`](web/) (Next.js 16, Prisma, Postgres 18, Tailwind 4) · Android: [`android/`](android/) (Kotlin)
- Plan, data model, phases: [`PLAN.md`](PLAN.md) · Product log: [`docs/PRODUCT-LOG.md`](docs/PRODUCT-LOG.md)
- Run it yourself: [`docs/DEPLOY.md`](docs/DEPLOY.md)

```mermaid
flowchart LR
  U[Browser / phone] -->|HTTPS| CF[Cloudflare Tunnel]
  CF --> W[web<br/>Next.js]
  W --> DB[(db<br/>postgres:18)]
  M[migrate<br/>runs on every start] --> DB
  B[backup<br/>nightly pg_dump] --> DB
  T[ticker<br/>reminders · digests · sync] --> W
```

| Service | What it does |
|---|---|
| `db` | Postgres 18. No published port; only other containers can reach it. |
| `migrate` | Applies database migrations, then exits. `web` waits for it. |
| `web` | The app (port 3000 in Docker, 3100 on the host). |
| `ticker` | Pokes HQ every minute so reminders, nags and the morning digest go out. |
| `backup` | `pg_dump` at startup and nightly, with retention. |
| `tools` | One-off jobs: seed, LifeQuest vault import. |
| `cloudflared` | Public HTTPS via Cloudflare Tunnel (optional profile). |

## Plans and docs

- [Ecosystem overview](docs/ecosystem/README.md)
- [SecondBrain: knowledge layer](docs/ecosystem/secondbrain.md)
- [Butler: local AI assistant (experimental)](docs/ecosystem/butler.md)
- [GPU workloads and test plan](docs/ecosystem/gpu-workloads.md)

Built by [Ridwan Sharif](https://ridwansharif.com): IT professional working hands-on with GPU server hardware, homelab builder.

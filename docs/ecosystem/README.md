# The LifeQuest ecosystem

LifeQuest is a personal operating system I'm building for myself: a set of small, self-hosted apps
that each do one job well and talk to each other. Everything runs on my own homelab. Local AI is
the goal, and cloud AI is only a fallback.

The idea comes from a simple problem: an ADHD brain needs to capture things instantly, see only
what matters today, and get nudged at the right moment. One big app couldn't do all of that well,
so I built several small ones that share data.

> **Status legend:** 🟢 live and used daily · 🟡 alpha, working on real devices · 🧪 beta / experimental · 📝 planned

## The apps

| App | What it does | Stack | Status | Repo |
|---|---|---|---|---|
| **HQ** | Task and life tracker: quick capture, Today list, repeats, reminders, habits, XP and "boss" overdue tasks, focus timer, Android app with widgets | Next.js 16, Prisma, Postgres 18, Kotlin (Android) | 🟢 live at hq.ridwansharif.com | this repo |
| **ArcReader** | Read-aloud ebook reader: EPUB library, sentence highlighting, background playback, offline neural voices (Piper / Kokoro) | Flutter, drift/SQLite, sherpa-onnx | 🟡 alpha | [ArcReader](https://github.com/Ridwan155-Akasake/ArcReader) |
| **WristLink** | Phone ⇄ watch bridge for watches with no app SDK (Fitbit Versa 4): media remote, "teach mode" presets, ntfy messages in/out | Kotlin (Android), self-hosted ntfy | 🟡 alpha | [WristLink](https://github.com/Ridwan155-Akasake/WristLink) |
| **SecondBrain** | Capture and knowledge pipeline: Telegram capture, Whisper transcription, note cleaning, embeddings, Obsidian vault | Python, Docker, faster-whisper, ChromaDB, Syncthing | 🧪 pipeline running, AI stages limited by hardware | [SecondBrain](https://github.com/Ridwan155-Akasake/SecondBrain) |
| ↳ **Meeting worker** | Meeting recordings → speaker-labelled transcripts, translation, AI title; meeting briefs next | WhisperX, pyannote, Ollama | 🧪 running, slow on CPU | [meeting-worker](https://github.com/Ridwan155-Akasake/SecondBrain/tree/main/meeting-worker) |
| **Butler** | Local AI assistant that connects everything above: ask questions across your notes, tasks and books, and let it act on your behalf with approval | Ollama, RAG, tool-calling agents | 🧪 experimental design | [plan](butler.md) |

## How it fits together

```mermaid
flowchart TB
  subgraph Capture["Capture: anywhere, instantly"]
    TG[Telegram bot]
    VOICE[Voice notes]
    W[Watch replies<br/>WristLink]
    HQC[HQ quick capture<br/>web + Android widgets]
  end

  subgraph Core["Core apps"]
    HQ[HQ<br/>tasks · habits · XP]
    AR[ArcReader<br/>books · highlights]
    SB[SecondBrain<br/>notes · knowledge]
  end

  subgraph Bus["Message bus"]
    NTFY[ntfy<br/>self-hosted]
  end

  subgraph AI["Butler (experimental)"]
    IDX[(Shared index<br/>embeddings)]
    LLM[Local LLM<br/>Ollama]
    AG[Agents<br/>plan · remind · summarize]
  end

  TG --> SB
  VOICE --> SB
  HQC --> HQ
  W <--> NTFY
  HQ --> NTFY
  SB --> IDX
  HQ --> IDX
  AR --> IDX
  IDX --> LLM --> AG
  AG -->|suggest tasks, needs approval| HQ
  AG -->|notify| NTFY
```

## Principles

1. **Self-hosted first.** Each app runs in Docker on my homelab. No new monthly bills.
2. **Each app works alone.** HQ is useful with no AI; ArcReader works offline; WristLink works
   without a server. Connections are optional extras, never hard dependencies.
3. **Local AI, private by default.** Personal data stays on my hardware. A cloud model is only a
   fallback, and only for tasks I choose.
4. **AI suggests, I approve.** Agents can propose tasks, summaries and reminders. Nothing gets
   written or sent without a tap from me.
5. **Built for an ADHD brain.** Fast capture, one clear next step, and nudges that come at the
   right moment.

## Infrastructure

```mermaid
flowchart LR
  PH[Phone / tablet / watch] -->|HTTPS| CF[Cloudflare Tunnel]
  PC[Windows workstation] -->|LAN| K
  CF --> K[Kali homelab server<br/>Docker Compose]
  K --> HQS[HQ + Postgres]
  K --> SBS[SecondBrain workers]
  K --> N[ntfy]
  K --> PI[Pi-hole · WireGuard · Syncthing]
  GPU[GPU workstation<br/>planned AI node] -.->|inference over LAN| K
```

The homelab server is a low-power box. It runs the apps fine but is too slow for local AI, which
is why the Butler and SecondBrain's AI stages are experimental. The next step is a GPU workstation
on the LAN that serves models to every app (see [GPU workloads](gpu-workloads.md)).

## Roadmap

| When | Milestone |
|---|---|
| Done (2026) | HQ live with Android app; invite-only friends-and-family beta at lifequest.arcnir.com; SecondBrain capture and transcription; ArcReader and WristLink alpha |
| Next | ArcReader progress sync between devices; WristLink on a real watch with ntfy; HQ in-app updates and screen time |
| 2027 | GPU AI node; Butler phase 1 (ask across notes and tasks); SecondBrain AI stages running locally |
| Later | Butler agents with approval flows; LifeQuest as one multi-user app for a closed beta |

## Plan docs

- [SecondBrain: knowledge layer](secondbrain.md)
- [Butler: local AI assistant (experimental)](butler.md)
- [GPU workloads and test plan](gpu-workloads.md)
- HQ's own plan: [`PLAN.md`](../../PLAN.md)

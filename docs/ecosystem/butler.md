# Butler: a local AI assistant for the whole ecosystem

> 🧪 **Experimental: design stage.** Parts of this exist as prototypes (RAG search in
> SecondBrain, a headless Claude agent behind the Telegram bot). The full Butler waits on a GPU
> node so it can run locally. Expect this plan to change.

## The idea

Each LifeQuest app knows one slice of my life. HQ knows my tasks and habits, SecondBrain my notes
and conversations, ArcReader what I read and highlighted, and WristLink what reaches my wrist.

The Butler is one assistant that can see across all of them. It runs **on my own hardware**,
remembers context, and helps without taking over. Think of a good butler: it knows the house,
anticipates needs, speaks up at the right moment, and never acts on something important without asking.

Examples of what it should do:

- *"What did I decide about the ntfy server?"* → answers with links to the notes and meeting it came from.
- *"I have 40 minutes and low energy."* → picks an HQ task that fits.
- *"Summarize what I highlighted in this book and turn it into study notes."*
- Morning brief: today's tasks, overdue "bosses", calendar, and anything urgent from the inbox.
- Notices a promise in a meeting transcript ("I'll send it Friday") and suggests a task, which I approve with one tap.

## Architecture

```mermaid
flowchart TB
  subgraph Sources["Sources (each app stays independent)"]
    HQ[HQ<br/>tasks · habits · trackers · feed]
    SB[SecondBrain<br/>notes · transcripts]
    AR[ArcReader<br/>books · highlights · progress]
    CAL[Calendar]
  end

  subgraph Index["Memory"]
    ING[Ingest workers<br/>change feeds, not polling]
    VEC[(Vector index<br/>embeddings)]
    GR[(Link graph<br/>note ↔ task ↔ book ↔ person)]
  end

  subgraph Brain["Butler service"]
    RT[Router<br/>small fast model]
    LLM[Main local model<br/>Ollama]
    TOOLS[Tools<br/>search · create task draft · schedule · notify]
    POL[Policy<br/>what needs approval]
  end

  subgraph Talk["Ways to talk to it"]
    TGB[Telegram]
    HQUI[HQ chat panel]
    VO[Voice<br/>Whisper in, Piper out]
    WR[Watch<br/>via WristLink + ntfy]
  end

  HQ & SB & AR & CAL --> ING --> VEC & GR
  Talk --> RT --> LLM
  LLM <--> TOOLS
  TOOLS --> VEC & GR
  TOOLS --> POL
  POL -->|approved| HQ
  POL -->|notify| WR
```

### Building blocks

| Piece | Plan |
|---|---|
| **Models** | Run with Ollama on the GPU node: a small fast model for routing and quick answers, a larger one for reasoning and summaries, plus an embedding model. Cloud models only as an opt-in fallback. |
| **Memory** | One shared vector index plus a link graph across apps. Every answer cites its sources. |
| **Tools** | Small, typed actions: `search`, `draft_task`, `schedule`, `summarize`, `notify`. Each app exposes a narrow API; the Butler never touches a database directly. |
| **Approval policy** | Reading is free. Writing creates a *draft* that I approve in HQ or Telegram. Sending anything outside the house always asks first. |
| **Voice** | Whisper for speech-to-text and Piper for text-to-speech (the same voices ArcReader uses), all offline. |
| **Audit log** | Every tool call is logged to HQ's feed, so I can see what the Butler did and why. |

## Phases

| Phase | Goal | Depends on |
|---|---|---|
| 0 ✅ | Prototypes: SecondBrain RAG (`ask.py`), Telegram → headless agent bridge, HQ feed ingest API | none |
| 1 | **Ask:** read-only Q&A across SecondBrain + HQ with citations, from Telegram and HQ | GPU node |
| 2 | **Brief:** morning and weekly briefs pushed to HQ / watch | Phase 1 |
| 3 | **Suggest:** drafts tasks from notes, meetings and highlights, approved with one tap | Phase 1, HQ draft API |
| 4 | **Act:** scheduling, reminders and routine upkeep under the approval policy | Phase 3, audit log |
| 5 | **Voice:** talk to it hands-free (phone, then a desk mic) | Phase 1 |
| 6 | **Multi-user (beta):** each LifeQuest beta user gets their own private Butler memory | LifeQuest beta accounts |

## Hardware

The homelab server is a low-power APU. It runs the apps well but takes minutes for a single
embedding call, which is why the AI parts of this plan are on hold.

```mermaid
flowchart LR
  K[Homelab server<br/>24/7 · apps · queues] -->|jobs over LAN| G[GPU workstation<br/>7800X3D · 32 GB DDR5<br/>16 GB GPU planned]
  G -->|answers · embeddings| K
  G -.-> X[Future accelerators<br/>evaluate new GPU architectures as they ship]
```

- **Plan:** a GPU workstation on the LAN serves models to every app. The server keeps the
  always-on parts (queues, bots, databases) and sends heavy jobs to the GPU when it's awake.
- **Target:** a 16 GB VRAM card, enough for 7–14B models plus embeddings and Whisper.
- **Exploring:** I want to test emerging GPU architectures (for example, path-tracing / HPC-focused
  designs like Bolt Graphics' Zeus) as a second card for rendering and compute experiments,
  and document the results.

## Open questions

- Should one model do everything, or should a small router pick between a few specialists?
- How should "memory" be scoped so the Butler forgets things I mark private?
- Where should the chat live first: HQ panel or Telegram?
- How does it behave when the GPU node is asleep: queue the job, or answer with a smaller model?

## Related

- [Ecosystem overview](README.md)
- [SecondBrain: knowledge layer](secondbrain.md)
- [GPU workloads and test plan](gpu-workloads.md)

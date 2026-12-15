# SecondBrain: the knowledge layer

> 🧪 **Beta / experimental.** The capture pipeline runs every day. The AI stages work, but the
> homelab server is too slow to run them automatically yet. Code: [SecondBrain](https://github.com/Ridwan155-Akasake/SecondBrain)
> (my own notes stay private).

SecondBrain is the part of LifeQuest that remembers. HQ answers *"what should I do now?"*;
SecondBrain answers *"what do I know, and what did I say about it?"*

## What it does today

```mermaid
flowchart LR
  subgraph Capture
    TG[Telegram bot<br/>text · photos · links · files]
    V[Voice notes]
    M[Meeting recordings]
  end
  TG --> IN[Inbox/<br/>Markdown + YAML frontmatter]
  V --> WH[Whisper worker<br/>faster-whisper, CPU int8] --> IN
  M --> MW[Meeting worker<br/>transcribe · align · diarize · title] --> IN
  IN --> CA[Capture agent<br/>clean + tag]
  CA --> CL[Cleaned/]
  CL --> EMB[(ChromaDB<br/>embeddings)]
  CL --> OB[Obsidian vault<br/>maps + lenses]
  EMB --> ASK[ask.py<br/>RAG search with citations]
  CL --> SUG[Suggested/<br/>quest ideas → LifeQuest]
  OB <-->|Syncthing| DEV[PC · phone · server]
```

| Stage | Status |
|---|---|
| Telegram capture (text, voice, photos, docs, URLs) | ✅ running 24/7 on the homelab |
| Voice transcription (faster-whisper `small.en`) | ✅ running |
| [Meeting worker](https://github.com/Ridwan155-Akasake/SecondBrain/tree/main/meeting-worker): transcript, speaker labels, English translation, AI title, personal + team drop folders | ✅ running, slow on CPU (60–100 min per hour of audio) |
| Meeting briefs (summary, decisions, action items → HQ) | 📝 planned, needs GPU |
| Capture agent (clean + tag notes) | ✅ built |
| Embeddings (ChromaDB) | ✅ ran on the full vault, too slow to keep up live |
| "Ask your brain" RAG search | 🧪 works, too slow on current hardware |
| Synthesis + priority agents (insights → quest suggestions) | 🧪 done by hand for now |
| Three-way sync (Windows ⇄ server ⇄ phone) | ✅ Syncthing |

## Design ideas worth keeping

- **Plain files are the source of truth.** Every capture is a Markdown file with frontmatter.
  Any tool, including a future one, can read it. Databases and indexes can always be rebuilt from the files.
- **Two lenses on the same notes.** *Order* is a filing cabinet (where things live) and *Meaning*
  is a mind map (how ideas connect). Each note appears in both.
- **Inbox → Cleaned → Insights → Suggested.** Each AI stage writes to its own folder, so nothing
  overwrites what I captured, and every step can be reviewed or rolled back.
- **Suggestions need approval.** Quest ideas land in `Suggested/` and only become real tasks
  when I approve them.

## Where it's going

1. **Move AI stages to the GPU node.** Embeddings, synthesis, meeting briefs and "ask your brain" run on a
   workstation GPU over the LAN instead of the low-power server (see [GPU workloads](gpu-workloads.md)).
2. **Hand capture to HQ.** HQ is taking over the Telegram bot's jobs (capture, reminders,
   approvals) one at a time. The bot stays as a thin backup.
3. **Ingest more sources:** PDFs, EPUB highlights from ArcReader, Google Docs, recordings.
4. **Vision:** send a photo and get it described, classified and filed.
5. **Become the Butler's memory.** The shared index the [Butler](butler.md) searches is built from SecondBrain.

## Stack

Python · `python-telegram-bot` · `faster-whisper` / WhisperX · pyannote · Python `watchdog` ·
ChromaDB · Ollama · Docker Compose · Syncthing · Obsidian

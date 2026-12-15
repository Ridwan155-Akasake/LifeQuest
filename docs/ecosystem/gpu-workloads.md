# GPU workloads and hardware test plan

> Why the LifeQuest ecosystem needs GPU compute, what I've measured so far, and how I plan to test
> new accelerators against real workloads, not just synthetic benchmarks.

## The bottleneck today

Every app runs on one homelab server: an **AMD A8-6410 APU (4 cores, ~2 GHz, ~10 GB RAM)**.
It's a good 24/7 host for web apps, databases and bots, and a poor one for anything with a neural network in it.

| Workload | Project | Measured on the homelab CPU | Target with a GPU |
|---|---|---|---|
| Meeting transcription: WhisperX `medium`, alignment, pyannote diarization, translation pass | [SecondBrain / meeting-worker](https://github.com/Ridwan155-Akasake/SecondBrain/tree/main/meeting-worker) | **60–100 min per hour** of audio | Under 5 min per hour; `large-v3` model |
| Meeting brief: summary, decisions, action items by a local LLM | meeting-worker → HQ | Not feasible | Brief ready minutes after the call |
| Text embedding (nomic-embed-text) | [SecondBrain / processing-agent](https://github.com/Ridwan155-Akasake/SecondBrain/tree/main/processing-agent) | **~115 s per call**, frequent timeouts | Whole vault re-embedded nightly; live related-notes |
| RAG Q&A over notes + tasks | SecondBrain `ask.py` → [Butler](butler.md) | Too slow to be practical | Answers in seconds from Telegram / HQ |
| Concurrent agents on one Ollama | capture + processing agents | Both time out | Several agents in parallel |
| Neural TTS (Kokoro) | [ArcReader](https://github.com/Ridwan155-Akasake/ArcReader) | Real-time factor ~2 on a 4-vCPU x86 emulator (slower than speech) | Server-rendered audiobooks, many voices |
| Vision: classify photos and screenshots | SecondBrain backlog | Not possible | New capture type |

These are real, daily pipelines: the capture bot and meeting worker have been running in
production on my homelab since mid-2026.

## The plan

```mermaid
flowchart LR
  K[Homelab server<br/>24/7 · apps · queues · DBs] -->|jobs over LAN| G[GPU workstation<br/>Ryzen 7 7800X3D · B850 · 32 GB DDR5]
  G --> C1[Card 1: AI inference<br/>16 GB-class GPU]
  G --> C2[Card 2: test slot<br/>new architectures]
  G -->|transcripts · embeddings · answers| K
```

- The server keeps the always-on work. Heavy jobs go into a queue and run on the workstation.
- **Card 1** handles daily AI inference (Whisper, embeddings, 7–14B LLMs).
- **Card 2 is a test slot:** a place to put emerging GPU architectures under real load and publish what I find.

## Test plan for a new accelerator (e.g. Bolt Graphics Zeus)

Zeus is aimed at **path tracing and FP64 HPC/simulation**, not AI tensor workloads, so I'd test it
on three tracks rather than forcing it into the wrong benchmark:

**1. What it's built for**
- Path-traced rendering of real scenes (Blender / DCC viewports through Bolt's tools), compared
  against the inference card on time-to-noise-free and power draw.
- FP64 simulation: a small, open, reproducible benchmark set (n-body, FDTD electromagnetic wave
  propagation, a heat-diffusion stencil) checked for IEEE-754 accuracy against CPU results.

**2. Porting a real compute stack**
- Try to run parts of my speech and embedding pipeline (PyTorch / ONNX Runtime / CTranslate2) on
  its RISC-V-based compute, and document every gap: what compiles, what falls back to CPU, what's missing.
- This is the kind of developer feedback a new platform needs: real code from a real user, not a demo.

**3. Living with it 24/7**
- Linux drivers, Docker containers and device passthrough, a consumer AM5 PCIe slot, thermals,
  power at idle and under load, and stability over weeks of unattended jobs. That's the same work I
  do professionally with GPU server hardware.

**What I'd publish**
- Open benchmark scripts and raw results in a public repo, reproducible on any card.
- Side-by-side numbers: homelab CPU vs inference GPU vs the test card.
- Bug reports and feedback to the vendor, plus build-and-test videos on a YouTube channel launching in 2027.

## Status

| Item | Status |
|---|---|
| Workloads built and running on CPU | ✅ |
| CPU baselines measured | ✅ (table above; formal benchmark scripts next) |
| Workstation (CPU, board, RAM) | ✅ bought |
| Inference GPU, PSU, case, cooling | 📝 next purchase |
| Test-slot accelerator | 📝 applying to early-access / developer programs |

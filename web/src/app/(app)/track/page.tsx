import { TrackView } from "@/components/track/track-view";
import { availablePresets, getTrackPage } from "@/lib/trackers";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Track" };

/** Mood check-ins, water, meals, meds, and your own counters — tap to log, see the last two weeks. */
export default async function TrackPage() {
  await requireUser(); // redirect before any data is read
  const [data, presets] = await Promise.all([getTrackPage(), availablePresets()]);
  return (
    <div className="mx-auto mt-4 max-w-4xl">
      <p className="font-mono text-[11px] uppercase tracking-widest text-fg-faint">How you’re doing</p>
      <h1 className="mt-1 font-display text-4xl font-extrabold">Track</h1>
      <p className="mt-1 text-sm text-fg-muted">One tap to log. Only you see this.</p>
      <TrackView days={data.days} trackers={data.trackers} presets={presets.map((p) => ({ key: p.key, name: p.name, emoji: p.emoji, group: p.group, private: !!p.private }))} />
    </div>
  );
}

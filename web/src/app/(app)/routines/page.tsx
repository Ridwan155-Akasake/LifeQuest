import { Routines } from "@/components/routines/routines";
import { listRoutines } from "@/lib/routines";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Routines" };

/** Reusable tick lists — same steps every time, fresh every day. */
export default async function RoutinesPage() {
  await requireUser(); // redirect before any data is read
  const routines = await listRoutines();
  return (
    <div className="mx-auto mt-4 max-w-3xl">
      <p className="font-mono text-[11px] uppercase tracking-widest text-fg-faint">Same steps, every time</p>
      <h1 className="mt-1 font-display text-4xl font-extrabold">Routines</h1>
      <p className="mt-1 text-sm text-fg-muted">Tick through them; they start fresh each day. Finishing one = +5 XP.</p>
      <Routines routines={routines} />
    </div>
  );
}

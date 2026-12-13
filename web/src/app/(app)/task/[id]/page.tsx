import Link from "next/link";
import { notFound } from "next/navigation";

import { StartDone } from "@/components/play/start-button";
import { OutcomeBanner, OutcomeControl } from "@/components/task/outcome";
import { StepsEditor, TitleEdit } from "@/components/task/quest-edit";
import { Chip, DueLabel, PriorityBadge, Progress } from "@/components/ui/badges";
import { fromDbDate, recurrenceLabel, todayISO } from "@/lib/dates";
import { CATEGORY_LABEL, isClosed, type Category } from "@/lib/domain";
import { getSettings, listSpaces } from "@/lib/scope";
import { db } from "@/lib/db";
import { getTask } from "@/lib/work";
import { Attachments } from "./attachments";
import { AddSteps, TaskDetails } from "./task-details";
import { TaskEdit } from "./task-edit";
import { HabitEdit } from "@/components/habits/habit-edit";
import { RandomControl } from "@/components/task/random-control";
import { randomOf } from "@/lib/random-nudges";
import { requireUser } from "@/lib/auth";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const t = await getTask((await params).id);
  return { title: t?.title ?? "Not found" };
}

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser(); // redirect before any data is read
  const { id } = await params;
  const [t, spaces, settings, areas] = await Promise.all([getTask(id), listSpaces(), getSettings(), db.area.findMany({ where: { archivedAt: null }, orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } })]);
  if (!t) notFound();
  const today = todayISO();
  const done = t.steps.filter((s) => s.status === "done").length;
  const closed = isClosed(t.status);

  const back = t.board
    ? { href: `/board/${t.board.slug}`, label: t.board.name }
    : t.parent
      ? { href: `/task/${t.parent.id}`, label: t.parent.title }
      : { href: "/", label: "Today" };

  return (
    <article className="mx-auto mt-4 max-w-3xl">
      <nav className="mb-4 font-mono text-[11px] text-fg-faint">
        <Link href={back.href} className="hover:text-fg">
          ← {back.label}
        </Link>
      </nav>
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="info">{t.kind}</Chip>
          {t.area && <Chip>{t.area.name}</Chip>}
          {t.weeklyFocus && <Chip tone="warn">★ weekly focus</Chip>}
          <span className="font-mono text-[11px] text-fg-faint">{t.column?.title ?? CATEGORY_LABEL[t.status as Category] ?? t.status}</span>
        </div>
        <TitleEdit id={t.id} title={t.title} closed={closed} />
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <PriorityBadge priority={t.priority} />
          {t.dueOn && <DueLabel dueOn={fromDbDate(t.dueOn)} today={today} closed={closed} />}
          {t.recurrence && <span className="font-mono text-[11px] text-info">↻ {recurrenceLabel(t.recurrence)}</span>}
          {t.vaultPath && (
            <span className="truncate font-mono text-[11px] text-fg-faint" title="LifeQuest vault source">
              ⇄ {t.vaultPath}
            </span>
          )}
        </div>
        {!closed && t.kind === "habit" && <StartDone task={{ id: t.id, title: t.title, kind: "habit", estimateMin: t.estimateMin }} />}
        {!closed && t.kind !== "habit" && (
          <OutcomeControl quest={t.kind === "quest"} task={{ id: t.id, title: t.title, kind: t.kind === "step" ? "step" : "task", estimateMin: t.estimateMin, steps: t.steps.map((x) => ({ id: x.id, title: x.title, done: x.status === "done" })) }} />
        )}
        {closed && <OutcomeBanner taskId={t.id} outcome={t.outcome} note={t.outcomeNote} />}
        {(t.firstStep || t.why) && !closed && (
          <div className="mt-4 flex flex-col gap-1.5 rounded-card border border-accent/30 bg-accent/5 px-4 py-3">
            {t.firstStep && (
              <p className="text-lg text-fg">
                <span className="font-mono text-[11px] uppercase tracking-wider text-accent">👣 Start with </span>
                <b>{t.firstStep}</b>
              </p>
            )}
            {t.why && <p className="text-sm text-fg-muted">💡 {t.why}</p>}
            {t.needs && <p className="text-sm text-fg-muted">🎒 {t.needs}</p>}
            {t.reward && <p className="text-sm text-fg-muted">🍬 After: {t.reward}</p>}
          </div>
        )}
        {t.kind === "habit" && (
          <div className="mt-5">
            <HabitEdit habit={{ id: t.id, title: t.title, recurrence: t.recurrence, spaceId: t.spaceId }} spaces={spaces} afterDelete="/habits" />
          </div>
        )}
        {t.kind !== "habit" && <TaskEdit id={t.id} dueOn={t.dueOn ? fromDbDate(t.dueOn) : null} dueTime={t.dueTime} recurrence={t.recurrence} priority={t.priority} backHref={back.href} spaceId={t.spaceId} estimateMin={t.estimateMin} spaces={spaces} areaId={t.areaId} areas={areas} />}
      </header>

      {t.kind !== "habit" && (
        <TaskDetails
          id={t.id}
          title={t.title}
          description={t.description}
          firstStep={t.firstStep}
          why={t.why}
          needs={t.needs}
          reward={t.reward}
          energy={t.energy}
          headsUpMin={t.headsUpMin}
          hasTime={!!t.dueTime}
          headsUpDefault={settings.reminders.headsUpMin}
        />
      )}

      {t.kind !== "step" && (() => {
        const r = randomOf(t.meta);
        return <RandomControl taskId={t.id} left={r?.left ?? []} total={r?.total ?? 0} closed={closed} />;
      })()}

      {t.kind !== "habit" && t.kind !== "step" && (
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">{t.kind === "quest" ? "Steps" : "☑ Tick list"}</h2>
            {t.steps.length > 0 && (
              <div className="w-40">
                <Progress done={done} total={t.steps.length} />
              </div>
            )}
          </div>
          <StepsEditor parentId={t.id} steps={t.steps.map((x) => ({ id: x.id, title: x.title, status: x.status, xp: x.xp, claudePrompt: x.claudePrompt, outcome: x.outcome }))} />
          <AddSteps taskId={t.id} title={t.title} quest={t.kind === "quest"} />
        </section>
      )}

      <Attachments taskId={t.id} items={t.attachments} />

      {t.activity.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-2 font-mono text-[11px] uppercase tracking-widest text-fg-faint">History</h2>
          <ul className="flex flex-col gap-1 font-mono text-[11px] text-fg-faint">
            {t.activity.map((a) => (
              <li key={a.id}>
                {a.createdAt.toISOString().slice(0, 16).replace("T", " ")} · {a.type}
                {a.xp ? ` (${a.xp > 0 ? "+" : ""}${a.xp} XP)` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

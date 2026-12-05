import { AdminPanel } from "@/components/account/admin-panel";
import { listInvites, listMembers } from "@/lib/accounts";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "Admin" };

/** Owner only: invite people, see who's here, reset / disable / delete accounts. */
export default async function AdminPage() {
  await requireAdmin();
  const [members, invites] = await Promise.all([listMembers(), listInvites()]);
  return (
    <div className="mx-auto mt-4 flex max-w-3xl flex-col gap-6">
      <div>
        <p className="font-mono text-[11px] uppercase tracking-widest text-fg-faint">Owner only</p>
        <h1 className="mt-1 font-display text-4xl font-extrabold">Admin</h1>
        <p className="mt-1 text-sm text-fg-muted">Invite people with a one-time link. They pick their own password; each account only ever sees its own data.</p>
      </div>
      <AdminPanel
        members={members.map((m) => ({ id: m.id, username: m.username, name: m.name, role: m.role, tasks: m.tasks, joined: m.createdAt.toISOString(), lastSeen: m.lastSeenAt?.toISOString() ?? null, disabled: !!m.disabledAt }))}
        invites={invites.map((i) => ({ id: i.id, kind: i.kind, note: i.note, userId: i.userId, expires: i.expiresAt.toISOString() }))}
      />
    </div>
  );
}

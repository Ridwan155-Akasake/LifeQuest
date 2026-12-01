-- Accounts (multi-user beta). Everything that existed belongs to the owner ("owner" = Ridwan,
-- who keeps logging in with the .env password). New rows must always name their owner.
-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "passwordHash" TEXT,
    "passwordSalt" TEXT,
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "disabledAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "Invite" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'join',
    "note" TEXT,
    "userId" TEXT,
    "createdBy" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("id")
);

INSERT INTO "User" ("id", "username", "name", "role", "createdAt", "updatedAt")
VALUES ('owner', 'owner', 'Ridwan', 'owner', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- DropIndex
DROP INDEX "Space_slug_key";

-- DropIndex
DROP INDEX "Area_slug_key";

-- DropIndex
DROP INDEX "Area_vaultId_key";

-- DropIndex
DROP INDEX "Board_slug_key";

-- DropIndex
DROP INDEX "Task_vaultId_key";

-- DropIndex
DROP INDEX "Label_name_key";

-- DropIndex
DROP INDEX "DailyLog_on_key";

-- DropIndex
DROP INDEX "CalendarAccount_email_key";

-- AlterTable
ALTER TABLE "Space" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Setting" DROP CONSTRAINT "Setting_pkey",
ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner',
ADD CONSTRAINT "Setting_pkey" PRIMARY KEY ("userId", "key");

-- AlterTable
ALTER TABLE "FocusSession" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Area" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Board" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Column" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "HabitCheck" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Label" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "TaskLabel" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "DailyLog" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Interaction" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "CalendarAccount" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "CalendarEvent" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "FeedItem" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "PushSubscription" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Routine" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';

-- AlterTable
ALTER TABLE "Clip" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'owner';



-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Invite_tokenHash_key" ON "Invite"("tokenHash");

-- CreateIndex
CREATE INDEX "Space_userId_idx" ON "Space"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Space_userId_slug_key" ON "Space"("userId", "slug");

-- CreateIndex
CREATE INDEX "Setting_userId_idx" ON "Setting"("userId");

-- CreateIndex
CREATE INDEX "FocusSession_userId_idx" ON "FocusSession"("userId");

-- CreateIndex
CREATE INDEX "Area_userId_idx" ON "Area"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Area_userId_slug_key" ON "Area"("userId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "Area_userId_vaultId_key" ON "Area"("userId", "vaultId");

-- CreateIndex
CREATE INDEX "Board_userId_idx" ON "Board"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Board_userId_slug_key" ON "Board"("userId", "slug");

-- CreateIndex
CREATE INDEX "Column_userId_idx" ON "Column"("userId");

-- CreateIndex
CREATE INDEX "Task_userId_idx" ON "Task"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Task_userId_vaultId_key" ON "Task"("userId", "vaultId");

-- CreateIndex
CREATE INDEX "HabitCheck_userId_idx" ON "HabitCheck"("userId");

-- CreateIndex
CREATE INDEX "Label_userId_idx" ON "Label"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Label_userId_name_key" ON "Label"("userId", "name");

-- CreateIndex
CREATE INDEX "TaskLabel_userId_idx" ON "TaskLabel"("userId");

-- CreateIndex
CREATE INDEX "Activity_userId_idx" ON "Activity"("userId");

-- CreateIndex
CREATE INDEX "DailyLog_userId_idx" ON "DailyLog"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DailyLog_userId_on_key" ON "DailyLog"("userId", "on");

-- CreateIndex
CREATE INDEX "Contact_userId_idx" ON "Contact"("userId");

-- CreateIndex
CREATE INDEX "Interaction_userId_idx" ON "Interaction"("userId");

-- CreateIndex
CREATE INDEX "Attachment_userId_idx" ON "Attachment"("userId");

-- CreateIndex
CREATE INDEX "CalendarAccount_userId_idx" ON "CalendarAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarAccount_userId_email_key" ON "CalendarAccount"("userId", "email");

-- CreateIndex
CREATE INDEX "CalendarEvent_userId_idx" ON "CalendarEvent"("userId");

-- CreateIndex
CREATE INDEX "FeedItem_userId_idx" ON "FeedItem"("userId");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

-- CreateIndex
CREATE INDEX "Routine_userId_idx" ON "Routine"("userId");

-- CreateIndex
CREATE INDEX "Clip_userId_idx" ON "Clip"("userId");

-- AddForeignKey
ALTER TABLE "Space" ADD CONSTRAINT "Space_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Setting" ADD CONSTRAINT "Setting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FocusSession" ADD CONSTRAINT "FocusSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Area" ADD CONSTRAINT "Area_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Board" ADD CONSTRAINT "Board_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Column" ADD CONSTRAINT "Column_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HabitCheck" ADD CONSTRAINT "HabitCheck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Label" ADD CONSTRAINT "Label_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskLabel" ADD CONSTRAINT "TaskLabel_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyLog" ADD CONSTRAINT "DailyLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Interaction" ADD CONSTRAINT "Interaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarAccount" ADD CONSTRAINT "CalendarAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedItem" ADD CONSTRAINT "FeedItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Clip" ADD CONSTRAINT "Clip_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- From here on the default is '' (no such user): a row without a real owner fails the foreign key.
ALTER TABLE "Space" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Setting" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "FocusSession" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Area" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Board" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Column" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Task" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "HabitCheck" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Label" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "TaskLabel" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Activity" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "DailyLog" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Contact" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Interaction" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Attachment" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "CalendarAccount" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "CalendarEvent" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "FeedItem" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "PushSubscription" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Routine" ALTER COLUMN "userId" SET DEFAULT '';
ALTER TABLE "Clip" ALTER COLUMN "userId" SET DEFAULT '';

-- ADHD details panel, transition warnings, routines.
ALTER TABLE "Task" ADD COLUMN "firstStep" TEXT,
  ADD COLUMN "why" TEXT,
  ADD COLUMN "needs" TEXT,
  ADD COLUMN "energy" TEXT,
  ADD COLUMN "reward" TEXT,
  ADD COLUMN "headsUpMin" INTEGER,
  ADD COLUMN "headsUpFor" TIMESTAMP(3);

CREATE TABLE "Routine" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "emoji" TEXT,
  "spaceId" TEXT,
  "items" JSONB NOT NULL DEFAULT '[]',
  "ticks" JSONB NOT NULL DEFAULT '{}',
  "runOn" DATE,
  "order" INTEGER NOT NULL DEFAULT 0,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Routine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Clip" (
  "id" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "pinned" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Clip_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Clip_createdAt_idx" ON "Clip"("createdAt");

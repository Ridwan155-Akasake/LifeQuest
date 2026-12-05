-- Outcomes: how a task or quest ended (done / done differently / failed / abandoned + note).
ALTER TABLE "Task" ADD COLUMN "outcome" TEXT, ADD COLUMN "outcomeNote" TEXT;
-- Everything already finished counts as plain "done".
UPDATE "Task" SET "outcome" = 'done' WHERE "status" = 'done';
UPDATE "Task" SET "outcome" = 'abandoned' WHERE "status" = 'canceled';

import { WeeklyReview } from "@/components/views/review";
import { getWeek } from "@/lib/review";
import { getScope, inScope } from "@/lib/scope";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Weekly review" };

export default async function ReviewPage() {
  await requireUser(); // redirect before any data is read
  const w = await getWeek(inScope(await getScope()));
  return <WeeklyReview w={w} />;
}

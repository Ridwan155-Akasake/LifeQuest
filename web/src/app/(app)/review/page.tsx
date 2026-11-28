import { WeeklyReview } from "@/components/views/review";
import { getWeek } from "@/lib/review";
import { getScope, inScope } from "@/lib/scope";

export const metadata = { title: "Weekly review" };

export default async function ReviewPage() {
  const w = await getWeek(inScope(await getScope()));
  return <WeeklyReview w={w} />;
}

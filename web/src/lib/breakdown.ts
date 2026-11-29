/**
 * "Break it down" — turns a scary task into tiny first steps. Free version: templates
 * picked by words in the title (no AI, no cost). Pure, so it runs in the browser.
 * The first step is always something you can do in under 2 minutes: starting is the hard part.
 */

type Template = { words: RegExp; steps: string[] };

const TEMPLATES: Template[] = [
  { words: /\b(clean|tidy|declutter|organi[sz]e)\b/i, steps: ["Put on music or a podcast", "Grab a bag for trash", "Trash first: 5 minutes only", "Put away things that have a home", "Wipe one surface", "Look at it — good enough? Done."] },
  { words: /\b(laundry|wash clothes)\b/i, steps: ["Carry the basket to the machine", "Load and start it", "Set a timer for when it ends", "Move to dryer / hang up", "Fold just the top layer", "Put away"] },
  { words: /\b(dishes)\b/i, steps: ["Clear the sink", "Load or wash glasses first", "Then plates and cutlery", "Pots last", "Wipe the counter"] },
  { words: /\b(email|reply|respond|message|inbox)\b/i, steps: ["Open the email / thread", "Write the first sentence badly", "Say the one thing they need to know", "Read once, fix typos", "Send"] },
  { words: /\b(call|phone|ring)\b/i, steps: ["Find the number", "Write 2–3 bullet points to say", "Dial", "Note what was agreed"] },
  { words: /\b(appointment|doctor|dentist|book|schedule)\b/i, steps: ["Find the number or website", "Check your calendar for free slots", "Call / book it", "Put it in HQ with a time"] },
  { words: /\b(apply|application|job|resume|cv|cover letter)\b/i, steps: ["Open the job post", "Copy the 3 main requirements", "Match one achievement to each", "Tweak resume headline + skills", "Write 3 short cover-letter paragraphs", "Submit and log it"] },
  { words: /\b(study|learn|exam|cert|course|ccna|security\+|network\+|chapter|revise)\b/i, steps: ["Open the material to the right page", "Read for 10 minutes", "Write 3 things you learned", "Do 5 practice questions", "Mark what to review next time"] },
  { words: /\b(write|essay|report|blog|post|article|draft|docs?)\b/i, steps: ["Open a blank doc and title it", "Brain-dump bullet points (5 min)", "Order the bullets", "Turn each bullet into 2 sentences", "Read once and fix the worst part", "Share / publish"] },
  { words: /\b(pay|bill|rent|invoice|tax|taxes)\b/i, steps: ["Find the bill / login", "Check the amount and due date", "Pay it", "Save the receipt / screenshot"] },
  { words: /\b(buy|shop|shopping|groceries|order)\b/i, steps: ["Write the list", "Check what you already have", "Order online or go", "Put things away"] },
  { words: /\b(cook|meal|dinner|lunch|breakfast|prep)\b/i, steps: ["Pick the recipe", "Get ingredients out on the counter", "Chop / prep everything", "Cook", "Clean as you go"] },
  { words: /\b(fix|repair|debug|bug|broken|install|setup|set up|configure)\b/i, steps: ["Write down what's wrong in one line", "Reproduce it once", "Search the exact error", "Try the first fix", "Test it works", "Note what fixed it"] },
  { words: /\b(pack|travel|trip|move|moving)\b/i, steps: ["Get the bag / boxes out", "Write the must-have list", "Pack clothes", "Pack chargers + documents", "Check the list again"] },
  { words: /\b(workout|gym|run|exercise|walk)\b/i, steps: ["Put on workout clothes", "Fill a water bottle", "Do a 5-minute warm-up", "Main workout", "Stretch 3 minutes"] },
  { words: /\b(plan|organi[sz]e week|review)\b/i, steps: ["Open your calendar and HQ", "List what's already fixed", "Pick the 3 most important things", "Give each a day", "Pick tomorrow's first task"] },
];

const GENERIC = ["Get what you need in front of you (2 min)", "Do the smallest first part", "Keep going for 10 minutes", "Check it / tidy up", "Mark it done"];

/** Suggested steps for a task title. Always returns something (falls back to a generic plan). */
export function breakDown(title: string): { steps: string[]; matched: boolean } {
  const t = TEMPLATES.find((x) => x.words.test(title));
  return t ? { steps: t.steps, matched: true } : { steps: GENERIC, matched: false };
}

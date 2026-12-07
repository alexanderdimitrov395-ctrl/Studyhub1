"use client";

import { Archive, CalendarDays, Check, MessageSquareText, Search, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { FilingDemo } from "@/components/landing/filing-demo";
import { LevelsDemo } from "@/components/landing/levels-demo";
import { useAuth } from "@/components/providers";
import { LanguagePicker } from "@/components/language-picker";
import { ThemeToggle } from "@/components/theme-toggle";
import { ButtonLink, Logo } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatPrice, PAYMENTS_ENABLED, PLANS } from "@/config/plans";
import { useT } from "@/lib/i18n";

const NAV = [
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#levels", label: "Who it's for" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
];

const STEPS = [
  {
    title: "Upload it",
    body: "Take a photo of a worksheet or drop in a PDF, a Word file or a slide deck. Several at once is fine.",
  },
  {
    title: "STUDYSPACE reads it",
    body: "It recognizes the subject, topic and type of document, and pulls out dates, formulas and key ideas.",
  },
  {
    title: "It's filed and ready",
    body: "The original is kept untouched in the right folder, next to notes and a summary you can edit.",
  },
];

const CREATED = [
  "Structured notes",
  "A plain-language summary",
  "Key concepts and terminology",
  "Likely exam topics",
  "Questions to practise",
];

const FEATURES = [
  {
    icon: Archive,
    title: "A permanent archive",
    body: "Every year, semester and subject stays in place. When a new year starts, the old one is still one click away.",
  },
  {
    icon: MessageSquareText,
    title: "MR CHAT",
    body: "An assistant that answers from your own documents, cites which ones it used, and says so when something is missing.",
  },
  {
    icon: Search,
    title: "Search by meaning",
    body: "Ask for “the worksheet about photosynthesis” without remembering what the file was called.",
  },
  {
    icon: CalendarDays,
    title: "Planner",
    body: "Exams, homework and deadlines in one place. Dates found in uploads are suggested, never added without asking.",
  },
];

const BENEFITS = [
  {
    title: "No more folder housekeeping",
    body: "You never decide where something goes or what to call it. You only confirm when the filing is uncertain.",
  },
  {
    title: "Your originals stay originals",
    body: "AI output lives beside your document, clearly labelled, and never replaces what you uploaded.",
  },
  {
    title: "Last year is still useful",
    body: "New material is linked to what you covered before, so revision starts from what you already know.",
  },
];

const FAQ = [
  {
    q: "What works today?",
    a: "STUDYSPACE is in early access. You can create an account, set up your education profile, and get a personalized workspace with your subjects and deadlines. Smart Upload, MR CHAT, search and the calendar are being built next, in that order.",
  },
  {
    q: "Does it work with my country's school system?",
    a: "Yes. Setup adapts to where you study: a Swiss Sekundarschule, a French lycée and a US high school each get their own stages, year names and terms. If your system isn't built in yet, you describe it in your own words and the workspace follows.",
  },
  {
    q: "Who can see my documents?",
    a: "Only you. Every file and note is tied to your account and stored privately. You can export your data or delete your account, and everything in it, at any time.",
  },
  {
    q: "What happens if the AI can't read something?",
    a: "It tells you. Unreadable handwriting or a blurry photo is marked as unreadable rather than guessed, and you can always correct a wrong subject, topic or summary.",
  },
  {
    q: "Can I keep using it when I change school or start university?",
    a: "Yes. Your archive is organized by institution and academic year, so a new school is a new branch and nothing earlier is lost.",
  },
  {
    q: "Is the free plan really free?",
    a: "Yes, with monthly limits on uploads and AI requests. Paid plans raise those limits; none of them is unlimited, because AI processing has real costs.",
  },
];

function SectionHeading({ title, lead, className }: { title: string; lead?: string; className?: string }) {
  return (
    <div className={cn("max-w-2xl", className)}>
      <h2 className="text-[28px] font-semibold leading-[1.15] sm:text-[36px]">{title}</h2>
      {lead && <p className="mt-4 text-[17px] leading-relaxed text-muted">{lead}</p>}
    </div>
  );
}

export default function LandingPage() {
  const tr = useT();
  const { status } = useAuth();
  const router = useRouter();

  // Already signed in on this device: skip the landing page and open the workspace.
  useEffect(() => {
    if (status === "signedIn") router.replace("/app");
  }, [status, router]);

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-5 sm:px-8">
          <Logo />
          <nav aria-label={tr("Sections")} className="hidden items-center gap-6 lg:flex">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="text-sm text-muted transition-colors hover:text-ink">
                {tr(item.label)}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <LanguagePicker compact />
            <ThemeToggle />
            <span className="hidden sm:block">
              <ButtonLink href="/login" variant="ghost" size="sm">
                {tr("Log in")}
              </ButtonLink>
            </span>
            <ButtonLink href="/signup" size="sm">
              {tr("Get started")}
            </ButtonLink>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl gap-14 px-5 pb-20 pt-14 sm:px-8 sm:pt-20 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-center lg:gap-10 lg:pb-28">
          <div>
            <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[56px] lg:text-[60px]">
              {tr("Stop organizing your school documents. Let AI do it.")}
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
              {tr("Upload your notes, worksheets and documents. STUDYSPACE automatically organizes your entire education and keeps everything accessible.")}
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <ButtonLink href="/signup" size="lg">
                {tr("Get started for free")}
              </ButtonLink>
              <ButtonLink href="#how" variant="secondary" size="lg">
                {tr("See how it works")}
              </ButtonLink>
            </div>
            <p className="mt-5 text-sm text-faint">{tr("Free plan, no card needed. From primary school to university.")}</p>
          </div>
          <FilingDemo />
        </section>

        {/* Product explanation */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
            <p className="max-w-4xl text-[26px] font-medium leading-[1.3] tracking-[-0.02em] text-ink sm:text-[34px]">
              {tr("A school career produces thousands of pages. Most end up in a bag, a camera roll or a downloads folder.")}
              <span className="text-muted">
                {" "}
                {tr("STUDYSPACE is one workspace that takes every page, understands what it is, and keeps it findable for years.")}
              </span>
            </p>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24 sm:px-8">
          <SectionHeading title={tr("Upload it. We'll organize it.")} lead={tr("Three steps, and you only do the first one.")} />
          <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-8">
            {STEPS.map((step, i) => (
              <li key={tr(step.title)} className="relative">
                <div className="mb-5 flex items-center gap-4">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-on-accent">
                    {i + 1}
                  </span>
                  {i < STEPS.length - 1 && <span className="hidden h-px flex-1 bg-line-strong md:block" aria-hidden />}
                </div>
                <h3 className="text-lg font-semibold">{tr(step.title)}</h3>
                <p className="mt-2 leading-relaxed text-muted">{tr(step.body)}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
            <SectionHeading
              title={tr("Built around one promise")}
              lead={tr("A student uploads a photo. STUDYSPACE understands it, organizes it, saves it and makes it useful for the future.")}
            />
            <div className="mt-14 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="rounded-3xl bg-accent p-8 text-on-accent sm:p-10">
                <Upload className="size-7" aria-hidden />
                <h3 className="mt-6 text-2xl font-semibold">{tr("Smart Upload")}</h3>
                <p className="mt-3 max-w-md leading-relaxed text-white/85">
                  {tr("Photos, PDFs, Word documents and presentations. Each one is read, filed under the right subject and topic, and turned into material you can study from.")}
                </p>
                <p className="mt-8 text-sm font-medium text-white/85">{tr("Created for every upload")}</p>
                <ul className="mt-3 space-y-2.5">
                  {CREATED.map((item) => (
                    <li key={item} className="flex items-center gap-3 text-[15px]">
                      <Check className="size-4 shrink-0 text-white/80" aria-hidden />
                      {tr(item)}
                    </li>
                  ))}
                </ul>
              </div>
              <ul className="divide-y divide-line rounded-3xl border border-line bg-bg">
                {FEATURES.map(({ icon: Icon, title, body }) => (
                  <li key={title} className="flex gap-5 p-6 sm:p-7">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <div>
                      <h3 className="font-semibold">{tr(title)}</h3>
                      <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{tr(body)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Benefits */}
        <section className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
          <SectionHeading title={tr("What changes for you")} />
          <div className="mt-12 grid gap-10 md:grid-cols-3 md:gap-0 md:divide-x md:divide-line">
            {BENEFITS.map((b, i) => (
              <div key={tr(b.title)} className={cn("md:px-8", i === 0 && "md:pl-0", i === BENEFITS.length - 1 && "md:pr-0")}>
                <h3 className="text-lg font-semibold">{tr(b.title)}</h3>
                <p className="mt-2.5 leading-relaxed text-muted">{tr(b.body)}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Levels */}
        <section id="levels" className="scroll-mt-20 border-y border-line bg-surface-2/50">
          <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
            <SectionHeading
              title={tr("One workspace, from first grade to final thesis")}
              lead={tr("Your archive follows the structure of your own school system, in the words your school uses. Pick an example.")}
            />
            <div className="mt-12">
              <LevelsDemo />
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24 sm:px-8">
          <SectionHeading
            title={tr("Start free. Upgrade when you outgrow it.")}
            lead={tr("Every plan has clear monthly limits, so you always know what you get.")}
          />
          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            {PLANS.map((plan) => (
              <div
                key={plan.id}
                className={cn(
                  "flex flex-col rounded-3xl border bg-surface p-7 sm:p-8",
                  plan.highlighted ? "border-accent shadow-pop ring-1 ring-accent" : "border-line shadow-card",
                )}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">{plan.name}</h3>
                  {plan.highlighted && (
                    <span className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
                      {tr("Most students")}
                    </span>
                  )}
                </div>
                <p className="mt-5 flex items-baseline gap-1.5">
                  <span className="text-[40px] font-semibold tracking-[-0.03em]">{formatPrice(plan.monthlyPrice)}</span>
                  <span className="text-sm text-muted">{plan.monthlyPrice === 0 ? tr("forever") : tr("per month")}</span>
                </p>
                <p className="mt-2 text-[15px] text-muted">{tr(plan.summary)}</p>
                <ul className="mt-7 flex-1 space-y-3">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex gap-3 text-[15px]">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                      {tr(feature)}
                    </li>
                  ))}
                </ul>
                {plan.monthlyPrice === 0 || PAYMENTS_ENABLED ? (
                  <ButtonLink href="/signup" variant={plan.highlighted ? "primary" : "secondary"} className="mt-8">
                    {plan.monthlyPrice === 0 ? tr("Get started for free") : tr("Choose {plan}", { plan: plan.name })}
                  </ButtonLink>
                ) : (
                  <p className="mt-8 rounded-[10px] bg-surface-2 px-4 py-2.5 text-center text-sm text-muted">
                    {tr("Opens after early access")}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 border-t border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-24 sm:px-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
            <SectionHeading title={tr("Questions students ask")} />
            <div className="divide-y divide-line border-y border-line">
              {FAQ.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex list-none items-center justify-between gap-6 py-5 text-[17px] font-medium [&::-webkit-details-marker]:hidden">
                    {tr(item.q)}
                    <span
                      aria-hidden
                      className="relative size-4 shrink-0 text-faint before:absolute before:left-0 before:top-1/2 before:h-px before:w-4 before:bg-current after:absolute after:left-1/2 after:top-0 after:h-4 after:w-px after:bg-current after:transition-transform group-open:after:rotate-90"
                    />
                  </summary>
                  <p className="max-w-2xl pb-6 leading-relaxed text-muted">{tr(item.a)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Closing call to action */}
        <section className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
          <div className="rounded-[28px] bg-ink px-8 py-16 text-center dark:bg-surface dark:ring-1 dark:ring-line sm:px-12">
            <h2 className="mx-auto max-w-2xl text-[30px] font-semibold leading-[1.12] text-bg dark:text-ink sm:text-[42px]">
              {tr("Your entire education. One intelligent workspace.")}
            </h2>
            <p className="mx-auto mt-5 max-w-lg text-[17px] text-bg/70 dark:text-muted">
              {tr("Set up your workspace in two minutes. It will still be here when you graduate.")}
            </p>
            <ButtonLink href="/signup" size="lg" className="mt-9">
              {tr("Get started for free")}
            </ButtonLink>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <Logo />
          <p>{tr("Your documents stay yours: private by default, exportable, deletable.")}</p>
          <div className="flex gap-5">
            <Link href="/login" className="hover:text-ink">
              {tr("Log in")}
            </Link>
            <Link href="/signup" className="hover:text-ink">
              {tr("Sign up")}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

# DeadlineDesk — UI/UX references & inspiration board

Collected 2026-12-20 for the redesign discussion. Review later and pick a direction.
Live app: https://deadlinedesk.zeroij.workers.dev

## Installed UI/UX skills (global, OpenCode)

Installed via `npx skills add ... -g -a opencode -y`:

| Skill | What it gives the agent | Source |
|---|---|---|
| `frontend-design` | Distinctive, intentional visual design; anti-template typography/aesthetic direction | anthropics/skills |
| `impeccable` | Design vocabulary: critique, audit, polish, simplify, DESIGN.md/tokens, UX copy, motion, a11y | pbakaus/impeccable |
| `ui-ux-pro-max` | Searchable local design data: 80 styles, 194 palettes, 74 font pairings, 141 UX rules, stacks | nextlevelbuilder/ui-ux-pro-max-skill |
| `web-design-guidelines` | Review UI code against Web Interface Guidelines (a11y, UX, interaction details) | vercel-labs/agent-skills |
| `design-taste-frontend` | Anti-AI-slop art direction + responsive browser check | Leonxlnx/taste-skill |

Use them by asking the agent to load the skill, or run `/skills` (OpenCode) and pick one.

---

## 1. Direct analogues — notices/messages → deadlines/tasks

These are the closest products to DeadlineDesk. Study flows, copy, and how they
show trust in extracted dates.

| Product | Link | Why it matters / what to borrow |
|---|---|---|
| **DueMate** | https://duemate-dashboard.vercel.app/ | WhatsApp deadline assistant for university students. Strong narrative ("deadlines are already written down, just buried"), WhatsApp chat mock, timetable, and an explicit **"Review it once, then it's tracked"** confirmation step for extracted deadlines. Closest positioning to ours. |
| **Noted** (open source) | https://github.com/SkjOO5/Noted | Android app turning WhatsApp messages into calendar/notes/reminders with one swipe. Hinglish/Devanagari date parsing, labels (Quiz/Exam/Deadline/Assignment), **"asks to confirm ambiguous dates instead of guessing"**, links every event back to original message. Great feature/UX checklist. |
| **Kinboard** | https://kinboard.netlify.app/ | "Snap a notice, paste a WhatsApp message… You approve each date." Today / This week / Later grouping, colour per person, Review queue before things land. Calm family-logistics tone. |
| **Chatnalyxer** | https://chatnalyxer.app/ | WhatsApp group chat → tasks/deadlines/reminders; message cards + "AI Processing" + reminder mockups. Coming-soon landing, useful for hero/copy ideas. |
| **Study Rescue** | https://github.com/sayyedkashaf/studyrescue | WhatsApp export → tracked assignments/exams/submissions, LLM extraction + **deterministic date resolution** (same architecture as ours). |
| **My School Agent** | https://myschoolagent.com/whatsapp | Forward WhatsApp messages → clear calendar/briefing for parents. Privacy-first copy ("we only process messages you send"). |
| **SAM4Parents** | https://sam4parents.com/ | School emails/WhatsApp/PDFs → one simple list + reminders for parents. Good "one clear list" messaging. |
| **Okul Takip** | https://galklabs.com/zh-hans/okultakip/ | WhatsApp/school messages/screenshots → calendar + reminders; family sharing. |
| **Akiflow** | https://akiflow.com/task-management | Universal inbox: Slack/email → tasks, command bar, natural language, calendar time-blocking. Good capture-speed patterns. |
| **Shortwave** | https://www.shortwave.com/ | Gmail with AI todos; "Add to Todo" keeps task linked to the source email. Source-linked task cards. |
| **Superhuman Mail** | https://superhuman.com/ | Fast inbox triage, AI task extraction, keyboard-first UX. |
| **Motion** | https://www.usemotion.com/ | Email/calendar → auto-scheduled tasks; strong "deadline → plan" story. |

### Student planners / deadline trackers

| Product | Link | What to borrow |
|---|---|---|
| **MyStudyLife** | https://www.mystudylife.com/ | Class timetable + homework + exams; the default student-planner mental model. |
| **Todoist** | https://todoist.com/ | Natural-language due dates, clean task rows, priority flags, "Today/Upcoming" views. |
| **Notion Calendar** | https://www.notion.com/product/calendar | Deadlines beside calendar events; calm monochrome calendar UI. |
| **TickTick** | https://ticktick.com/ | Task list + calendar + habits; compact chips/filters. |
| **Shovel** | https://shovelapp.io/ | Syllabus PDF → time-blocked study plan. |
| **Structured** | https://structured.app/ | Minimal timeline/day planner with strong visual hierarchy. |
| **Tiimo** | https://www.tiimoapp.com/ | Friendly visual schedule, calm colors, accessibility-first. |
| **Amie** | https://www.amie.so/ | Playful, polished calendar/todo aesthetic (contrast reference, not to copy). |
| **Sunsama** | https://www.sunsama.com/ | Calm daily planning ritual; realistic workload messaging. |

---

## 2. Visual/design references — white, blue, mono, minimal

| Site | Link | What to borrow |
|---|---|---|
| **Notion Developer Platform** | https://www.notion.com/product/dev | Already captured in `design-refs/notion-dev*.png`: electric blue `#1313BA`, white cards, dashed boxes, mono labels, terminal hero. Our current palette source. |
| **PlanetScale** | https://planetscale.com/ | Whole homepage set in monospace on near-white `#fafafa`, README/terminal feel, dotted rules, ASCII diagrams. **Very close to an all-OpenMono direction done well.** |
| **Linear** | https://linear.app/ | Hairline borders, generous whitespace, tight type, product UI as hero. Discipline reference. |
| **Vercel** | https://vercel.com/ | Near-monochrome editorial minimalism, large tight headline, tiny precise controls, huge whitespace. |
| **Stripe** | https://stripe.com/ | Clean docs typography, white + deep navy, one accent used sparingly. |
| **Raycast** | https://www.raycast.com/ | Keyboard-first product, real UI mockups, small shortcut chips (`kbd`). |
| **Resend** | https://resend.com/ | Sparse dark/light editorial layout, one serif/display moment, hairline panels. |
| **Supabase** | https://supabase.com/ | Light ground + single mint accent; docs/landing clarity. |
| **Cursor** | https://cursor.com/ | Product-first landing, restrained palette, real editor/diff UI. |
| **Warp** | https://www.warp.dev/ | Terminal-inspired hero, typed sequences, mono labels. |
| **Zed** | https://zed.dev/ | Crisp typography, minimal panels, editorial touches. |
| **Clerk** | https://clerk.com/ | Light ground + one violet accent, clean component marketing. |
| **Railway** | https://railway.com/ | Dark/editorial layout with product screenshots; good section rhythm. |
| **Notion** | https://www.notion.com/ | Calm document-first UI; white space and simple task/table views. |

### Galleries / pattern libraries to browse later

- **Style Gallery — Developer Tool direction**: https://style.gallery/library/expression/directions/developer-tool/ (tokens, hairlines, mono labels, one accent, keyboard path)
- **PageProofer — Precision Dark / light analogues**: https://pageproofer.com/inspiration/precision-dark/
- **Arche — measured design systems (Linear, Stripe, Notion, Cursor…)**: https://arche.directory/design-systems
- **Ping DESIGN.md files**: https://ping.design/design-md/
- **Godly**: https://godly.website/ (high-end web design inspiration)
- **Land-book**: https://land-book.com/ (landing page gallery)
- **SiteInspire**: https://www.siteinspire.com/ (editorial/minimal sites)
- **Awwwards collections**: https://www.awwwards.com/websites/minimal/ and https://www.awwwards.com/websites/clean/
- **Cosmos**: https://www.cosmos.so/ (search: `editorial minimal`, `swiss typography`, `off-white interface`, `monospace`)
- **Pinterest queries**: `minimal editorial web design`, `swiss grid poster layout`, `notion style landing page minimal`, `monochrome website off white`, `clean dashboard ui minimal typography`, `monospace interface`
- **Mobbin**: https://mobbin.com/ (mobile/web app flows — search "task manager", "calendar", "notes")
- **Refero**: https://refero.design/ (real app screenshots by flow)
- **Typewolf**: https://www.typewolf.com/ (font pairing and type-led sites)
- **Fonts In Use**: https://fontsinuse.com/ (mono/editorial typography examples)
- **Dribbble search**: https://dribbble.com/search/minimal-blue-white-ui and https://dribbble.com/search/monospace-ui
- **Behance**: https://www.behance.net/search/projects?search=minimal%20blue%20white%20web%20design

---

## 3. Patterns worth stealing for DeadlineDesk

1. **"Review it once, then it's tracked"** (DueMate, Kinboard): show extracted tasks in a quick confirmation state before they feel "saved" — our `Needs confirmation` block already does this; make it feel like a first-class step.
2. **Source-linked cards** (Noted, Shortwave): every task visibly tied to the original message/line. We already have `L#` + source line; could make it a quoted snippet block.
3. **Today / This week / Later grouping** (Kinboard, Todoist): beyond status filters, a time-based grouping reads more natural to students than "confirmed/ambiguous".
4. **One swipe / one click actions** (Noted): clear, mark done, copy, export — each task row should have obvious primary action + quiet secondary actions.
5. **Counts as navigation** (Todoist, Linear): filter chips with counts — already implemented; keep them sticky or prominent.
6. **Mono-as-design** (PlanetScale, Notion dev page, Warp): OpenMono everywhere can look intentional if spacing/weight contrast is strong; avoid tiny 10px labels that hurt readability.
7. **Whitespace + hairlines over boxes** (Linear, Vercel): fewer nested dashed borders; use spacing and single dividers to group, reserve boxes for interactive cards.
8. **Calm empty states** (Sunsama, Tiimo): friendly, short copy that tells the student exactly what to do next.
9. **One accent for state only** (Style Gallery): keep blue for primary actions/links; use tinted backgrounds/badges for warnings instead of extra colors.
10. **Human privacy line** (DueMate, My School Agent): "No account · nothing stored on a server" builds trust with students.

---

## 4. Open questions for the redesign review

- What specifically did the teammate dislike about the current UI? (layout density, too much mono, blue saturation, two-column vs single column, task cards, copy?)
- Pick a direction:
  - **A. Notion-dev bold blue** — big blue hero band, white cards, dashed dividers (current direction, more polish).
  - **B. PlanetScale mono-editorial** — all-OpenMono, near-white paper, single column, README/terminal feel, minimal boxes.
  - **C. Calm student planner** — soft white/blue, larger friendly cards, Today/This week/Later grouping, less technical chrome.
  - **D. Product-UI dashboard** — left rail or top tabs, compact rows, keyboard-first, Linear-like precision.
- Which references feel right? Keep the list short (2–3) before changing code.

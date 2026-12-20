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

## 4. More references — deliberately distinct directions

These are *not* more white/blue SaaS clones. Each row is a different visual
language you could pick if the teammate wants a real change.

### 4a. Campus / Indian student context (research + real products)

| Reference | Link | Why it's distinct / what to steal |
|---|---|---|
| **NID Connect** (case study) | https://daravath-saathvik.pages.dev/work/nid-connect | Campus app for notices, deadlines, attendance. **Black & white only; red appears only for deadlines/alerts, green only for done** — "with no other colour around, a deadline jumps out instantly." Also: calm attendance copy ("You can miss 3 more days" instead of red warnings), 44px touch targets, search on every screen, 84% of 50 students wanted one place. Very relevant to a student utility. |
| **IIT Madras Students App redesign** | https://uxplanet.org/how-i-redesigned-my-colleges-students-application-for-a-better-user-experience-a-ux-case-study-e0f068c34b3b | Research-led campus app redesign; notices, timetable, mess, events; "one day on one screen" stacked card schedule; share + add-to-calendar actions on event cards. |
| **Mailer Daemon — IIT Dhanbad** | https://shawshxnk.com/mailer-daemon | Utility app redesign from 62 student interviews; News tab, save articles, search, notifications in one place; clear hierarchy and navigation lessons. |
| **KGPellence — IIT Kharagpur** | https://medium.com/@anupjvc5128/designing-kgpellence-crafting-a-mobile-ui-ux-experience-for-9-000-users-764faa14d19d | Academic utility app for 9,000+ users: timetable, course tracking, GPA, notices; neutral light theme, rounded cards, clear hierarchy. |
| **Coolage UI/UX case study** | https://uxplanet.org/coolage-ui-ux-case-study-b76feb633c5e | College campus app case study (NIT Jalandhar) — campus community + utility patterns. |
| **Campus Connect (Behance)** | https://www.behance.net/gallery/231683077/Campus-Connect | Modern academic mobile app for students & faculty (SRKR Engineering College) — visual exploration. |
| **College Noticeboard Android app** | https://medium.com/@gouranshi/designing-a-college-campus-based-noticeboard-android-app-a6ef4d7ac0e9 | IIT Roorkee noticeboard app: why mobile, filtering notices by type/date, screenshots-sharing pain, notification fatigue. |
| **College notices newsletter UX** | https://medium.com/design-bootcamp/engaging-the-college-community-ux-case-study-34d548fe79e0 | Notices/circulars getting lost; designing a responsive notice platform — problem framing language. |

### 4b. Neo-brutalist / playful / loud (if "clean" felt boring)

| Reference | Link | Style notes |
|---|---|---|
| **Brainfish** (DESIGN.md) | https://design.fish/design-md/brainfishai-com | "Stickers on construction paper": white canvas, vivid lime accent, pastel full-bleed bands (teal/mint/cobalt), hard 2px offset shadows, thin black borders, wavy SVG dividers, line-art clouds/fish illustrations. |
| **Control** (cntrl.site) | https://curated.design/sites/s/2450/ | White canvas as editable poster: oversized cropped black type, fluorescent editing marks, lime CTA, tiny mono labels, 0px radius, construction lines. |
| **Brut** (WPTom template) | https://docs.wptom.com/templates/brut/ | Free neo-brutalist animated template: thick ink outlines, zero-blur hard shadows, lime/pink/sky blocks, graph paper, Bauhaus tile hero, marquee tickers. |
| **NoGood Studio** | https://curated.design/sites/s/6747/ | Acid chartreuse field + near-black hairline grids + zine-like utility + pixel-era display + Supply Mono labels. |
| **Gumroad style** (via Screenrove) | https://screenrove.com/styles | Off-white ground, black rules, 96px headlines, outlined 3D coin stickers, flat comic illustrations in full-bleed pink/yellow/teal/periwinkle blocks. |
| **Curated.design** | https://curated.design/ | Gallery of measured style references with DESIGN.md/tokens. |

### 4c. Editorial / print / zine / typographic

| Reference | Link | Style notes |
|---|---|---|
| **Nofilter.space** (DESIGN.md) | https://design.fish/design-md/nofilter-space | Brutalist fashion zine on white: zero color, one near-black `#333`, weight 400 only, 3-column editorial grid, hairline borders, 0 radius, no shadows. "The grid is the design." |
| **Bread Zine** (Awwwards) | https://www.awwwards.com/sites/bread-zine | Zine-style editorial layout, bold black/green palette (`#00D64F` on black), dynamic type loader, horizontal swipe navigation. |
| **AntJanus — 100 redesigns** | https://antjanus.com/redesigns | One site rebuilt in 100 design directions: Swiss International, Editorial Magazine, Web Brutalism, Neo-Brutalism, Bento, Glassmorphism, Terminal/CLI, Kinetic Typography, DIY Zine, Risograph Print, Broadsheet Newspaper, Personal Dashboard. Browse this first for range. |
| **Exat typeface** | https://www.awwwards.com/sites/exat-typeface | Two-color (`#1C1D1E` / `#EEEFEB`) kinetic typographic site — proof a strict 2-color system can still feel alive. |
| **Kinetic typography examples** | https://save.design/elements/kinetic-typography | 77 type-led sections: oversized static type, split reveals, scroll-driven type, variable-font motion, ASCII globe. |
| **Brutalism — Awwwards** | https://www.awwwards.com/awwwards/collections/brutalism/ | Curated brutalist web work — raw grids, exposed structure, playful hover details. |
| **Nofilter / Swiss / print searches** | https://www.awwwards.com/websites/minimal/ · https://www.siteinspire.com/ · https://fontsinuse.com/ | Editorial, type-led, print-inspired web references. |

### 4d. Warm paper / calm stationery (the opposite of cold tech blue)

| Reference | Link | Style notes |
|---|---|---|
| **SayBriefly** (Refero style) | https://refero.design/styles/e98fa587-e618-4bd7-b201-87523e80dc02 | Hand-drawn software identity on warm paper `#fcfaf5`, forest-green ink `#173300`, lemon marker `#ffeb5b`, lavender/aqua stages, dashed rules, playful editorial illustrations, dense comparison tables. |
| **STRUT** (Refero style) | https://refero.design/styles/779c44e1-816c-4e8c-8629-7dc2ced051e5 | Studio pinboard energy: warm cream `#f3f0e8` + near-black, acid yellow `#dfff3f`, violet, pastel blocks, heavy geometric sans + italic serif + tiny mono annotations + paper collages. |
| **Margin — Paper & Ink notes** | https://sleek.design/templates/note-taking-app | Warm paper off-white, near-black ink, graphite metadata, single saffron accent; no cards/shadows — hairline rules, serif titles + humanist sans, notebook margin rail. |
| **Cadence — paper planner** | https://sleek.design/templates/productivity-app | Warm paper `#F6F3EC`, ink `#1A1A17`, sage completed tasks, tangerine only for today/due-now; ruled rows instead of cards, circular checkboxes, mono date stamps, "today" left-edge rule. |
| **Juggle — ADHD planner** | https://draftscreens.com/templates/juggle | Warm paper `#faf7f2`, white cards, ink pill buttons, task type colours as 4px left bars + pills (coral/lilac/teal/amber); Now card, brain dump, time-left hour-block bar, gentle guilt-free done list. |
| **Inkwell — journal** | https://draftscreens.com/templates/inkwell | Cream laid paper, Prussian ink blue `#14224a`, wax-red postmark stamps, ruled lines, cyanotype photos; warm analogue feel with one blue accent. |
| **Craft homepage** (design notes) | https://www.shadcn.io/design/craft/raw | Stationery page: beige `#fcf9f7` canvas, serif headline, real document mockup, one pastel per feature block, near-black pill CTA. |
| **Voicenotes** (Musterlab) | https://musterlab.space/style/b8a0cf11-0468-4efd-ab97-c7f74b762d94 | Cream parchment `#faf9f5`, editorial serif + Inter UI, one green check as the only vivid mark, hairline borders instead of shadows. |
| **Apple Notes spec** | https://www.spectr.to/gallery/apple-notes | Warm cream canvas, SF Pro hierarchy, orange folder strokes, calm note-list/editor patterns. |

### 4e. Experimental / alternative interaction models

| Reference | Link | Idea |
|---|---|---|
| **Terminal / CLI aesthetic** (AntJanus #0xx) | https://antjanus.com/redesigns | Whole site as a shell session: prompt-line nav, `ls -l` lists, neofetch hero, tmux status bar, ⌘K palette. Could suit an all-OpenMono "notice terminal" for DeadlineDesk. |
| **Bento grid layouts** (AntJanus) | https://antjanus.com/redesigns | Every page as one board of rounded mixed-size tiles — could show summary counts, next deadline, needs-confirmation, and task list as tiles. |
| **Swiss International Style** (AntJanus #001) | https://antjanus.com/redesigns | One visible 12-column grid, one grotesque, black on paper, single Swiss red — rigorous grid as the identity. |
| **Glassmorphism 2.0** (AntJanus) | https://antjanus.com/redesigns | Frosted rim-lit panels over drifting mesh — probably wrong for a utility, but useful to see the opposite extreme. |
| **Broadsheet newspaper** (AntJanus #036) | https://antjanus.com/redesigns | Blackletter flag, column rules, datelines, front-page layout — a "college notice gazette" concept could be memorable. |
| **Risograph print** (AntJanus #015) | https://antjanus.com/redesigns | Two-drum riso: fluorescent pink over blue on cream, halftone photos, honest misregistration. |
| **DIY zine** (AntJanus #0xx) | https://antjanus.com/redesigns | Ransom-note masthead, label-maker nav, xerox halftones, taped clippings, tear-off flyer. |

---

## 5. Five concrete distinct directions for DeadlineDesk

If the teammate wants a real change, pick one of these and stay strict:

1. **"Campus Signal" (black & white, red = deadline, green = done)** — inspired by NID Connect. White paper, near-black type, red only on deadlines/alerts, green only on done. Strongest for instant scanability; least "tech blue".
2. **"Notice Gazette" (print/newspaper)** — inspired by Broadsheet Newspaper / Nofilter / Bread Zine. Masthead wordmark, dateline "TODAY · 20 DEC 2026", column rules, notices as classifieds, stamp-like "NEEDS CONFIRMATION".
3. **"Ink & Stamp" (warm paper + Prussian blue + wax red)** — inspired by Inkwell / Margin / Cadence. Warm cream paper, blue ink text, red postmark for vague deadlines, ruled lines, serif headings or OpenMono for dates. Calmest, most student-notebook-like.
4. **"Notice Terminal" (all OpenMono, near-white, single column)** — inspired by PlanetScale + Notion dev + Terminal aesthetic. README/CLI feel: `[01] paste notices`, `[02] results`, `STATUS: NEEDS CONFIRMATION`, monospace everything, hairline boxes. Very close to current direction but can be pushed further with bigger type contrast and fewer boxes.
5. **"Sticker Board" (neo-brutalist, loud)** — inspired by Brainfish / Control / Brut / Gumroad. Hard offset shadows, thick black borders, lime + pastel accents, sticker chips, chunky buttons. Memorable and fun, but busiest for reading 30+ tasks.

Each direction can keep the same product flow (paste → extract → review → confirm → mark done → export) — only the visual language changes.

---

## 6. Open questions for the redesign review

- What specifically did the teammate dislike about the current UI? (layout density, too much mono, blue saturation, two-column vs single column, task cards, copy?)
- Pick a direction:
  - **A. Notion-dev bold blue** — big blue hero band, white cards, dashed dividers (current direction, more polish).
  - **B. PlanetScale mono-editorial** — all-OpenMono, near-white paper, single column, README/terminal feel, minimal boxes.
  - **C. Calm student planner** — soft white/blue, larger friendly cards, Today/This week/Later grouping, less technical chrome.
  - **D. Product-UI dashboard** — left rail or top tabs, compact rows, keyboard-first, Linear-like precision.
- Which references feel right? Keep the list short (2–3) before changing code.

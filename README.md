<div align="center">

# Hotseat - AI Mock Interview & Practice Platform

**Practice job interviews with spoken questions, typed or recorded answers, AI interviewers, and guided practice without requiring an API key**

![Next.js](https://img.shields.io/badge/Next.js-App%20Router-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-Full--Stack-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-Frontend-20232A?style=for-the-badge&logo=react&logoColor=white)
![Whisper](https://img.shields.io/badge/Whisper-Speech%20AI-412991?style=for-the-badge&logo=openai&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-Deployed-000000?style=for-the-badge&logo=vercel&logoColor=white)

</div>

---

![Hotseat System Architecture](Hotseat.jpg)

> **Live Deployments:**
> * **Interactive Web App (Vercel):** [hotseat-black-chi.vercel.app](https://hotseat-black-chi.vercel.app/)
> * **Quick Modes:** [Placement Practice](https://hotseat-black-chi.vercel.app/practice) | [Resume Defence](https://hotseat-black-chi.vercel.app/practice?mode=defence) | [Project Deep Dive](https://hotseat-black-chi.vercel.app/practice?mode=defence&project=1) | [Review Answers](https://hotseat-black-chi.vercel.app/practice?mode=review)

```
Interviewer: "You led the move from cron jobs to a queue. What failed first?"
You:         "Retries. We hit the same job twice until we added idempotency keys."
Interviewer: "How did you test that the keys actually held under load?"
```

An early finish leaves unreached questions out of your score. A deliberate skip counts as zero. A hint costs five points on that question.

---

## Verified scope and validation

- **Functional / data scope:** The [company tracks](lib/rounds.ts) define **7 company-specific tracks and 84 original scenarios** (12 each), plus general practice. [Placement rounds](lib/placement.ts) support a standard **15-question** round; [catalogue](lib/catalog.ts) provides configurable lengths. Scenarios are practice content, not employer questions.
- **Automated validation:** 348 Vitest unit tests and 122 Playwright browser tests passed in the same CI run ([GitHub Actions run, 2026-12-24](https://github.com/Shashank17singh/Hotseat/actions/runs/51572570853), commit `21b128a`). No measured statement or branch coverage percentage was verified.
- **Measurement limits:** Tests validate workflows, not hiring outcomes or rating accuracy. User Resume files are not a bundled dataset; no measured production latency or concurrent-user capacity is claimed.

## Overview

Hotseat is a mock interview you take out loud. Upload a resume, pick a role and difficulty, and an AI interviewer asks questions, listens to your answers, and follows up on what you said. At the end you get a scored report with written feedback, a stronger version of each answer, and measured delivery metrics including pace and filler word counts.

The interactive Learn track builds a structured curriculum directly from your resume projects and candidate experience. It assesses prerequisite mastery through a placement quiz, requires active explain-it-back synthesis, and runs automated fact-checks against official library documentation.

Start as a guest or create a Hotseat account with a username and password. Full interviews, recordings and course materials stay in the current browser profile. Accounts sync encrypted summaries. Signed-in users can enable encrypted review sync separately on each device. Guests can still pair devices privately by code.

### Placement and review

Choose general software practice or a company track for [HCLTech](https://hotseat-black-chi.vercel.app/practice?company=hcltech), [TCS](https://hotseat-black-chi.vercel.app/practice?company=tcs), [Infosys](https://hotseat-black-chi.vercel.app/practice?company=infosys), [Wipro](https://hotseat-black-chi.vercel.app/practice?company=wipro), [Cognizant](https://hotseat-black-chi.vercel.app/practice?company=cognizant), [Capgemini](https://hotseat-black-chi.vercel.app/practice?company=capgemini) or [Accenture](https://hotseat-black-chi.vercel.app/practice?company=accenture). Each company track has 12 original scenarios in three sets. Choose a set or let Hotseat rotate the two coding exercises and four company scenarios in each 15-question round. No employer supplies or endorses the questions.

In [Resume defence](https://hotseat-black-chi.vercel.app/practice?mode=defence), paste 1–20 claims, one per line. Hotseat builds questions locally using the wording of your claims. A measured result prompts a question about the baseline. An answer about a team project can prompt a follow-up about your own contribution. You can also extract claims with your configured AI provider and edit them before starting. That optional import sends resume text to the provider. Questions can include the claims you pasted, so remove private details before enabling review sync.

In [Project deep dive](https://hotseat-black-chi.vercel.app/practice?mode=defence&project=1), enter a project name, stack and one feature. The eight questions cover your own contribution, the end-to-end flow, technical alternatives, data design, an API or a model evaluation, debugging, scaling and deployment. Follow-ups use local rules. For example, a claim about rating AI responses prompts a question about evaluation criteria. If an answer contains a year and a performance change, the follow-up prioritises the measured change.

**Strict simulation** is available in typed placement rounds, including offline. It starts with a 30-minute timer and medium difficulty. Choose another time limit or hard difficulty before starting. You get a single pass without hints, clarifications or practice runs. Hotseat grades submitted JavaScript and SQL on this device.

Bookmark a question during an interview or from the report. **Practice lab → Review** lists skipped answers and original scores below 70. Filter by bookmarks, retries, questions due today or all assessed questions and search by skill, role or company. Retry a question with the original hints and criteria. The browser saves the last five attempts and preserves the original score. Unsaved retries and self-review checklists survive a refresh. Returning from a retry keeps your list filter. **Get AI feedback** sends just the question, skill, criteria and new answer to your chosen provider. This uses the configured AI quota. Save the critique and example alongside your self-rating or use the checklist alone.

![HCLTech practice round and company selector](docs/screenshots/placement.png)

[Due today](https://hotseat-black-chi.vercel.app/practice?mode=review&filter=due) lists new bookmarks and weak answers. A retry below 70 is due the next day. Consecutive scores of 70 or higher schedule the next review in 3, 7 and then 14 days. Hotseat compares the latest two retries using the same scoring method so AI feedback, self-ratings and local tests remain separate.

### Offline interviews and cards

Open **Settings → Install Hotseat** while connected. Wait for the offline interview and cards to be ready. Open [offline practice](https://hotseat-black-chi.vercel.app/offline.html) for a 15-question placement round or 12 quick practice cards.

Type your answers and run JavaScript and SQL tests locally. Pause a round and resume it in the same browser profile. Each interview has its own draft. When two tabs edit the same draft, the older tab can save a separate copy. Check your answers against the criteria to save a self-assessed report. Open History when you reconnect. Connected profiles queue the score summary and retry automatically when connectivity returns, even on the offline page. AI feedback requires an internet connection.

For offline speech, play a voice sample in Settings while online. Then choose **Read aloud** during an offline round. If your browser clears the voice files, play a sample online again.

<img src="docs/screenshots/offline.png" width="290" alt="Offline practice card in a mobile browser" />

---

## Architecture Overview

### Accounts and local practice

```mermaid
flowchart TD
    A[Guest or signed-in browser] --> B[Local profile in IndexedDB]
    B --> C[Interviews, bookmarks and retries]
    B --> D[Completed score and course summaries]
    D -->|Sync enabled| E[Browser encryption]
    B -->|Optional review sync| E
    E --> F[Hotseat progress API]
    F --> G[(Supabase progress rows)]
    H[Username and password form] --> I[Browser key derivation]
    I -->|Login proof and encrypted profile| J[Hotseat account API]
    J --> K[(Private account records)]
    I -->|Unlock sync key locally| E
```

### Spoken Interview Flow

```mermaid
graph TD
    subgraph "Setup"
    A[Resume PDF / DOCX / TXT] -->|unpdf / mammoth| B(Raw Text)
    B -->|Selected model + Zod Schema| C[Structured Profile]
    D[Role, Difficulty, Job Description] --> E{Interview Plan}
    C --> E
    end

    subgraph "Interview Loop"
    E --> F[Question Read Aloud with Subtitles]
    F --> G[Mic and Camera Recording]
    G -->|Silence Check| H(Whisper Transcript)
    H --> I{AI Interviewer}
    I -->|Follow-Up or Adapted Question| F
    end

    subgraph "Report"
    I --> J[Scores and Feedback]
    G --> K[Pace, Fillers, Pauses]
    J --> L[Report and History in Browser]
    K --> L
    end

    classDef io fill:#f9f0ff,stroke:#8a2be2,stroke-width:2px,color:#000;
    classDef core fill:#e1f5fe,stroke:#0288d1,stroke-width:2px,color:#000;
    classDef logic fill:#e8f5e9,stroke:#388e3c,stroke-width:2px,color:#000;

    class A,D,L io;
    class B,C,F,G,H,J,K core;
    class E,I logic;
```

### Fact-Checked Learning Loop

```mermaid
graph TD
    A[Resume or Topics] -->|Selected model + Zod Schema| B[Skill Path, Foundations First]
    B --> C[Placement Quiz]
    C --> H[Draft Lesson Built on Your Projects]
    I[Official Docs via Context7] --> J{AI Fact-Check}
    H --> J
    J --> D[Lesson]
    D --> E[Explain It Back]
    E -->|Below 70| D
    E -->|70 or Above| F[Spaced Review]
    F --> D
    F --> G[Focused Mock Interview]
    G -->|Weak Answer| D

    classDef io fill:#f9f0ff,stroke:#8a2be2,stroke-width:2px,color:#000;
    classDef core fill:#e1f5fe,stroke:#0288d1,stroke-width:2px,color:#000;
    classDef logic fill:#e8f5e9,stroke:#388e3c,stroke-width:2px,color:#000;

    class A,I io;
    class B,C,D,G,H core;
    class E,F,J logic;
```

Lessons are validated against official technical documentation (such as FastAPI, Docker, Kafka, or PostgreSQL) before presentation to prevent misconceptions, and active explain-it-back evaluations prevent passive skimming.

---

## Features

| Feature | Description |
| ------- | ----------- |
| **Guided practice** | Work through a case for your role. Ask for facts and decide what to do when circumstances change. Score your answers with a checklist. Self-ratings stay separate from AI scores. |
| **Company simulations** | Choose one of eight illustrative cases or write your own. These exercises have no employer endorsement. |
| **Skill drills** | Start a focused three-question round from a report or History, or enable practice recommendations in Settings to get suggestions during Setup based on recent comparable scores. |
| **Answer comparisons** | Compare answers, code, follow-ups and feedback across attempts with the same role, skill, difficulty, level and scoring method. |
| **Report downloads** | Save a standalone HTML report, print to PDF, or download full session data in JSON. Feedback can quote personal information. Review it before sharing. |
| **Practice activity** | Opt in to local tab and camera cues. Movement cannot establish cheating and never changes your score. |
| **Resume-Based Targeting** | Upload a PDF, DOCX or text resume to focus AI questions on your work. |
| **Customizable Formats** | Behavioural, technical, system design, HR screening, or mixed across 22 preset roles and custom titles |
| **Interview room** | Read the briefing, check your devices and meet Maya. Replay a question, toggle captions or open the conversation history during a round. |
| **Full interview** | Introduce yourself, discuss your work, handle a case and ask up to three questions about a fictional workplace. The introduction and closing questions stay out of your score. |
| **Ask Maya** | Ask for more context, check assumptions or clarify how much detail to give. These questions leave your score and draft alone. |
| **Hands-free conversation** | Choose a pause and review time in the lobby. After a spoken question, recording starts automatically. Choose **Review first** during the countdown to edit your answer. |
| **Recording review** | Listen back, edit the transcript, download a take or retry a failed transcription. Remove saved recordings in Settings while keeping your scores and transcripts. |
| **Adaptive Follow-Ups** | Questions dynamically pivot based on prior responses without repeating historical queries |
| **Pre-Flight Silence Detection** | Silent or muted recordings are caught client-side before dispatching to the LLM |
| **Scored Feedback Reports** | Per-question competencies, constructive critique, model responses, and pacing metrics |
| **Spaced Review & Mastery** | Curriculum tracks mastery curves, requiring explain-it-back mastery before unlocking advancement |
| **Local storage and optional sync** | IndexedDB holds full interviews, lessons and recordings. Connected devices exchange encrypted summaries and optional reviews through Supabase. |
| **[Placement practice](https://hotseat-black-chi.vercel.app/practice)** | Fifteen questions for software roles, with JavaScript and SQL exercises, a project discussion and a final self-assessment. |
| **[Coding playground](https://hotseat-black-chi.vercel.app/practice?mode=javascript)** | Check solutions against sample and edge cases using QuickJS in a browser worker. |
| **[SQL playground](https://hotseat-black-chi.vercel.app/practice?mode=sql)** | Run read-only SQLite queries on sample teams and employees. Compare the rows returned by each test. |
| **Interview readiness** | History groups comparable scores, highlights skills to practise and builds a 7-, 14- or 30-day plan. |

---

## Technology Stack

| Component | Technology |
| --------- | ---------- |
| Web Framework | Next.js 16 (App Router), React 19, TypeScript |
| AI interviews and lessons | Groq, Gemini, OpenAI (GPT), Anthropic (Claude) or a local model |
| Spoken answers | Groq Whisper, browser captions or manual transcripts |
| Interviewer voice | Mithi v1 Edge (Ahana), Pyodide, ONNX Runtime Web, Web Audio API |
| Browser speech and recording | Web Speech API, MediaRecorder |
| Device AI & Tracking | MediaPipe Face Landmarker |
| Document Extraction | unpdf, mammoth |
| Schema Validation | Zod |
| Optional progress sync | Supabase Postgres, row-level security, Web Crypto AES-GCM |
| Client Storage | IndexedDB (`idb-keyval`) |
| Testing | Vitest, Playwright |
| Deployment | Vercel Edge Platform |

---

## Project Structure

```
Hotseat/
├── app/
│   ├── api/              # plan, turn, report, resume, transcribe, health, learn
│   ├── interview/        # Interactive mock interview room
│   ├── learn/            # Course modules, placement quizzes, and lessons
│   ├── report/[id]/      # Evaluation scorecard and delivery metrics
│   ├── setup/            # Resume upload, role selection, and device verification
│   ├── history/          # Historical interviews and progress tracking
│   ├── settings/         # Custom API keys, audio controls, and data deletion
│   └── page.tsx          # Marketing and landing UI
├── components/           # Audio visualizer, score graphs, dialogs, modals
├── hooks/                # Custom React hooks (mic, camera, recording)
├── lib/
│   ├── server/           # LLM clients, system prompts, documentation lookup
│   ├── session.ts        # Interview state machine
│   ├── score.ts          # Competency evaluation algorithms
│   ├── learn.ts          # Skill tree and spaced repetition logic
│   ├── metrics.ts        # Speech pacing, pause frequency, and filler detection
│   ├── speech.ts         # Voice synthesis and captioning
│   └── storage.ts        # IndexedDB abstraction
├── tests/
│   ├── unit/             # Vitest unit test suite
│   └── e2e/              # Playwright browser end-to-end tests
├── package.json
└── README.md
```

---

## Setup and Installation

### Prerequisites

- Node.js 20+
- Guided practice needs only the app and a browser. AI and transcription options appear below.

### 1. Clone the repository

```bash
git clone https://github.com/Shashank17singh/Hotseat.git
cd Hotseat
```

### 2. Install dependencies

```bash
npm ci
```

Running `npm run dev` or `npm run build` prepares the English (India) voice. The first build needs network access to Hugging Face and jsDelivr. The preparation script checks each file against a pinned SHA-256 digest and reuses verified copies. It stages the files from `scripts/voice-assets.json` in `public/voice/v2`. Increment this asset version and the worker cache name if the weights or runtime change.

### 3. Choose how to practise

**Guided practice** works without environment variables or an account. Choose a role in Setup and type your answers, or select a microphone for voice rehearsal. The questions and self-assessment run in your browser. Live captions may use an online browser speech service. If captions fail, replay your recording and type what you said. Score each answer with the checklist after your last question.

**Interview length** starts at 15 main questions for a new setup. Choose 3, 5, 8, 10, 15 or 20. The lobby estimates how long the interview might take. Follow-ups depend on your answers and difficulty. The time targets are guides, so you can finish your thought.

**Full interview** starts selected for rounds of 10 or more. Change it in the lobby. Aim for a one-minute introduction. Extended guided rounds can pick up a topic from your introduction and use it in the first question. Finish by asking up to three questions about the role, or say “No more questions” to end. The simulated replies describe a fictional team. Check actual workplace policies with the employer.

Introductions and closing questions use typing or browser captions, even in AI interviews. The browser may process captions online. These extra exchanges are saved with your session, appear in the report and JSON export, and stay out of Hotseat’s model requests and scores.

**Interviewer style** changes how Maya speaks. Friendly gives you room to think, Neutral asks about your reasoning and Tough challenges a decision. Guided practice uses written cases and selects follow-ups using cues in your answer. For example, mentioning refunds in a revenue reconciliation case can prompt a question about sales and refunds in different months.

**Hands-free conversation** is optional. Choose a microphone, enable spoken questions and check the box in the lobby. Relaxed waits for four seconds of silence after you speak and gives you three seconds to review. Quick replies waits for two seconds of silence and gives you one second to review. Select **Manual mode** to control later turns. Switching tabs pauses hands-free mode. Use the manual controls for coding questions.

**Ask Maya** opens a list of questions. You can also say or type “Repeat the question” or “Give me more context” on its own and submit it. Hotseat recognises these requests from the transcript and returns to the same question. Use the hints separately if you want coaching. Each hint costs five points.

**Local AI** uses a chat model on the computer running Hotseat. Start an OpenAI-compatible server listening at `http://127.0.0.1:11434/v1` with chat completions and JSON output enabled. Set `HOTSEAT_LOCAL_MODEL` in `.env.local` to the installed model name. Restart Hotseat. Use typed answers. Local inference needs enough memory and processing power for the chosen model. A local server takes precedence over shared cloud keys. A personal key overrides it.

**Personal access**. In **Settings → AI access**, choose [Groq](https://console.groq.com/keys), [Google Gemini](https://aistudio.google.com/apikey), [OpenAI (GPT)](https://platform.openai.com/api-keys) or [Anthropic (Claude)](https://platform.claude.com/settings/keys). Paste a key or import a small `.txt` file containing just the key. **Test connection** makes one short request to the interview planning model. Your provider's quotas and pricing apply. Personal requests stay with that provider even if it rejects the key or runs out of quota.

OpenAI uses `gpt-5.4-mini` and Anthropic uses `claude-haiku-5-5` for resume analysis, planning, follow-ups, feedback and lessons. Both require a personal API key with model access and API billing. Use a dedicated key. Changing providers clears the current key.

The browser reads the file locally. It remembers your provider and keeps the key in tab session storage. A saved Groq key from an earlier version moves to the current tab. Choose **Remove key** when finished. Only use a trusted Hotseat server over HTTPS or localhost. The server receives the key in a request header and forwards it to your chosen provider. Exclude `x-groq-key`, `x-gemini-key`, `x-openai-key` and `x-anthropic-key` from proxy logs and request traces.

Groq transcribes recorded answers before review. Personal Gemini, OpenAI and Claude interviews use browser captions or typing. Captions may use an online speech service. Hotseat sends only text to these three providers. Spoken questions and replay work independently of the AI provider.

**Shared access**. Hotseat tries Groq first and can use Gemini for chat when Groq is unavailable. Gemini also works as the only shared chat provider. Set `HOTSEAT_SHARED_AI=false` to disable shared cloud chat and transcription while keeping personal keys, guided practice and local models available.

The app sends `x-hotseat-provider` with AI requests. Direct API clients must send `x-hotseat-provider: shared` to use server access. Personal requests use `groq`, `gemini`, `openai` or `anthropic` with the matching key header. If credentials disappear in transit, the server rejects the request before calling a provider or counting it against shared usage.

```bash
cp .env.example .env.local
# Edit .env.local and supply your credentials:
# GROQ_API_KEY=your_api_key_here
```

For development tests, `LLM_PROVIDER=mock` returns scripted answers and scores. Leave it unset for practice and production.

### 4. Start development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Running the Tests

Execute unit tests with Vitest:

```bash
npm test
```

Execute end-to-end browser automation tests with Playwright:

```bash
npx playwright install chromium
npm run build
npm run e2e
```

---

## Deployment

The scheduled production check verifies that the practice page responds and the revision in the health endpoint matches the GitHub main branch. It checks Supabase availability separately, even if the revision check fails. Vercel deployments require a verified commit. Merge a reviewed pull request on GitHub and check the public alias after deployment.

The application is optimized for deployment on Vercel:

1. Import the repository on [Vercel](https://vercel.com/new).
2. Configure environment variables in the project settings:
   - `GROQ_API_KEY` (Optional shared AI access and speech transcription)
   - `GEMINI_API_KEY` (Optional shared chat provider)
   - `HOTSEAT_SHARED_AI` (Set to `false` to disable both shared cloud keys)
   - `RATE_LIMIT_PER_HOUR` (Optional rate limiter threshold, default 60)
3. Deploy. Browser permissions require HTTPS in production environments.

Live production deployment: [hotseat-black-chi.vercel.app](https://hotseat-black-chi.vercel.app/)

---

## Known Limitations

- The first voice download is roughly 50–52 MB. Precompressed Brotli runtimes save about 1.47 MB compared with the gzip fallback. A browser may evict cached files when storage is low.
- Speech-to-text transcription and audio analysis are tuned for English language input.
- Built-in speech needs WebAssembly and Web Audio. On unsupported devices or after a failed download, Hotseat tries an English browser voice. Questions stay visible if playback fails.
- Camera checks run in the browser. Groq receives audio for transcription when you submit a recording for transcription. Live captions may use your browser's speech service.
- Browser storage holds practice history and recordings. Clearing it removes that history. Reports omit recordings. JSON exports can include your resume profile, job description and full answers.

---

## License

Hotseat code uses the [MIT License](LICENSE). The [Mithi v1 Edge](https://huggingface.co/Oomni/mithi-v1-edge) weights and browser engine use Apache 2.0. See the [voice credits and licenses](public/voice/NOTICE.txt) for the separate terms of bundled components, including eSpeak NG.

## Placement practice and coding playgrounds

**Build from a job description** matches keywords against the selected set on your device. Review the proposed coding counts and topics before starting. Changing a set keeps matching topics and reports unavailable ones. Save up to 30 named templates per browser profile. Templates include the entered role, project and settings and are included in ZIP backups. The pasted job posting stays in the form.

Use **Interview format** to switch to five-question HR, managerial or group discussion practice. The group discussion simulates other candidates with scripted comments, followed by your response and self-review. These formats work without an API key.

**History** combines a daily JavaScript or SQL challenge, calendar streak, interview countdown and topic scores. A radar chart appears for three or more measured categories. A streak day requires a completed interview with an answer or a perfect all-cases run on the daily task. These device-specific records use your local calendar. Saved reports offer a direct PDF download generated inside the browser. Questions and feedback can contain personal details.

**Settings → Answer language** supports English, Hindi and Hinglish. Maya continues to speak Indian English. Hindi browser captions depend on device support. Hinglish uses automatic detection for recorded transcription and Hindi for live captions. Review mixed-language transcripts before submitting.

**Settings → Personal API usage and estimated cost** uses returned token counts for successful personal text requests and your input/output rates per model. Totals are local estimates. Provider billing can differ due to discounts, cached tokens, retries, audio, missing usage details or failed requests. Reset counters in Settings. Device data deletion also clears them.

For keyboard practice use Ctrl or Cmd + Enter to run examples. Touch screens offer an insert toolbar. Python, Java and C++ still require explicit consent for external execution.

Open **Practice lab** from the home page or Setup. The placement round starts with one JavaScript problem and one SQLite query. Then it covers three resume and project questions, seven technical questions and three behavioural questions. Enter a project name to personalize the interview. These are illustrative questions for practice. The programming tasks rotate across three sets as new interviews are started.

Select **Custom round** in [placement setup](https://hotseat-black-chi.vercel.app/practice) to choose 1–20 questions. Pick up to ten JavaScript and ten SQL questions and tick individual topics like networking, architecture or teamwork. Your total must fit the 20-question limit. The company and question set affect which scenarios appear. Custom rounds draw from the larger exercise bank and can use a timer and strict simulation. **Practise again** on a report reopens that round’s setup on this device. Older reports may lack some settings.

The local bank has **54 JavaScript and 48 SQL exercises**. Automatic placement rounds now rotate through the entire bank. Manual sets provide three repeatable starting points. Search by title, topic or question text. **Run tests** and **Run query** show sample results. **Check all cases** includes additional grading cases and leaves interview scores unchanged. Use the report’s practice button to open the original exercise. The SQL editor shows the schema and sample rows for the selected task.

The JavaScript and SQL editors load their runtime for test runs and automatic scoring. A disposable worker runs JavaScript in QuickJS with a 16 MiB runtime budget and a 450 ms deadline per case. SQL runs against fresh in-memory SQLite databases using sql.js. Query results are limited to 50 rows and 12 columns. The page can also stop a run. Standalone editors save code in this browser by profile and exercise. **Reset code** clears a draft. The browser asks again before sending code to an external runner after a reload.

Placement rounds and coding retries run fresh local tests on the submitted code, including when you edit after an earlier test. Each coding score uses the percentage of cases passed, rounded to the nearest point. A solution that produces the same output for every case scores zero whenever the expected results vary. The editor still shows how many cases matched. Complexity notes describe target approaches. An interview hint deducts five points. The other answers use a checklist. Skipped questions score zero and contribute to the readiness recommendations. In untimed practice, ending early excludes questions you never reached. After a timer starts, ending early submits the draft and scores all remaining blanks as skips.

Practice runs show the examples. Grading adds extra inputs such as duplicate names, salary ties and repeated characters. These cases are hidden from the editor and shipped in the browser bundle. They are meant for practice and can be inspected in the client code.

In [History](https://hotseat-black-chi.vercel.app/history), open **Score trends and topic averages** to see up to five fully scored rounds and how many questions you answered. Partial scores stay visible in History and are excluded from readiness averages and changes. Deliberate skips count as zero. Groups separate strict rounds, time limits, custom question mixes, resume defence and project interviews. Older synced summaries may lack format and coverage information until synced again from their original device.

Choose a readiness group and open its practice plan. Select 7, 14 or 30 days and mark daily exercises complete. Once you save a choice, the plan keeps its dates and focus skills on this device. **Refresh plan** asks before starting over with the latest scores. Company filters have separate plans. Changing the duration keeps checkmarks for unchanged tasks. Tabs share plan updates on the same browser profile.

**Round difficulty** defaults to Adaptive. It starts at medium and uses the average of up to three complete local rounds with the same role, track and comparable format. Custom rounds use the same coding counts and discussion topics. Below 50, prompts include guidance. At 80 or higher, prompts ask about additional constraints. Choose a fixed level for consistent practice. **History → Company breakdown** shows local scores and skills for one placement track. The default view includes synced summaries, which omit company names.

Typed interviews support a 15, 30, 45 or 60 minute timer. The deadline starts when you begin. Closing the tab or taking a break leaves the clock running. When time expires, Hotseat submits the current draft for review and scores blank answers as skips. A closed interview checks its deadline when reopened. Untimed practice is the default.

The standalone [Python](https://hotseat-black-chi.vercel.app/practice?mode=python), [Java](https://hotseat-black-chi.vercel.app/practice?mode=java) and [C++](https://hotseat-black-chi.vercel.app/practice?mode=cpp) editors use Wandbox. Each offers 54 algorithm exercises with language-specific starter code and sample tests. Use the topic and difficulty filters to find a drill. Each supported language uses the same sample inputs for a given algorithm. Check the consent box and choose **Run on Wandbox** to send the solution and generated tests directly from your browser. Leave out private data and secrets. The request asks Wandbox not to save a shareable submission. Network availability, provider policies and limits apply. Stopping a request cancels the browser wait. Remote execution may continue.

To add an exercise, update `scripts/lab/exercises.mjs`, run `node scripts/build-bank.mjs` and commit the generated `lib/exercises.json`. The unit suite verifies expected outputs against the reference implementations. Browser builds consume the inputs and expected results only.

Build scripts bundle the pinned dependencies into `public/lab/v1`. Third-party license files accompany these generated assets. The dashboard in History compares the five most recent completed rounds in each group. It keeps self-assessments separate from AI reviews. Scores describe practice performance and do not predict hiring outcomes.

## Audio and personalized practice

Maya uses Ahana, a built-in English (India) voice from Mithi Edge. The interview lobby automatically prepares it when **Read questions aloud** is enabled. You can also use **Settings → Interviewer voice → Play a sample** to download and hear it in advance. The app serves the files itself. A browser worker generates speech locally and caches only the voice assets for future visits. Hotseat expands technical terms before synthesis, smooths clip boundaries and prepares upcoming prompts in advance. The last eight generated clips can be replayed from memory during a session. No installed voice or speech API key is required. **Skip download** uses the browser fallback for the session. **Delete all my data** clears the voice cache.

Enable **Settings → Practice recommendations** to suggest a focused drill when recent interviews at the same role, level, difficulty, format, and scoring mode show a recurring weak skill.

### Username and password accounts

Use **Settings → Hotseat account** to register with a name, username and password of at least 12 characters. An account starts a separate local profile. Previous guest history remains in the guest profile. Sign out before leaving a shared device. Signing out leaves local files in the browser. **Delete on this device only** removes the active profile locally. **Delete everything** also removes the connected account and its cloud summaries. Other devices keep their local files.

The browser uses PBKDF2 with SHA-512 and 600,000 iterations to derive a login proof and an independent wrapping key. The account API receives the username and proof over HTTPS. It stores keyed tags and an encrypted envelope containing the display name, profile identifier and random sync key. The password and unwrapped key stay in the browser. Five failed attempts pause login for 15 minutes. While signed in, open **Settings → Create or replace a recovery code**. Enter your current password and save the code in a password manager. Each code expires after 180 days and replaces any previous code.

If you forget your password, choose **Forgot password?** in Settings and enter your username, saved code and new password. The browser unlocks the encrypted account with the code and re-encrypts the synced summaries and any saved reviews under a fresh random key. The server checks the progress version, replaces the credentials and consumes the code in one transaction. Previous devices lose sync access and keep local files. Sign in again and generate a fresh code. Recovery requires a code generated before losing access.

### Review sync and personal data

Sign in and choose **Settings → Enable review sync** on each device. Open **Practice lab → Review** to see bookmarks and retries. The encrypted copy includes question text, skill, role, company, hints, criteria and the five latest retries per question with feedback. These may contain personal details. Original interview answers, full reports and recordings stay on the device.

Hotseat merges changes on reconnect, when you return to the app and after edits. **Sync reviews now** checks immediately. **Pause review sync** stops updates here and leaves existing copies intact. To remove a bookmark and its retries across synced devices, choose **Retry → Remove saved review → Confirm removal** while sync is enabled. The original report remains available. Reviews and summaries share the same encrypted storage limit. If space runs out, export your data and remove older reviews.

**Settings → Download my data** creates a ZIP of the current profile's interviews, reports, courses, reviews, plans, checklists, retry drafts, offline interview drafts, playground code and preferences. You can include recordings and the synced copy. The ZIP contains readable private data. Store it securely. Hotseat excludes passwords, sync codes and API credentials.

**[Settings → Restore my data](https://hotseat-black-chi.vercel.app/settings#restore)** accepts a trusted Hotseat ZIP. Preview the contents before choosing **Restore missing data**. Hotseat adds missing local items and skips existing records. An interrupted import can be retried. The file is read in the browser. The importer leaves the current account, settings, credentials and saved cloud copy alone. Existing sync choices still apply to future syncs. Check imported code before running it.

Restore supports ZIPs up to 64 MB, up to 12 MB of uncompressed JSON and up to 64 MB of linked recordings. For a larger archive, export without recordings and keep the original ZIP for the media.

Each interview save checks the revision in browser storage. When a newer tab saves or deletes the interview, a stale tab warns before it can replace the newer record. Copy any unsaved text before closing that tab. If two playground tabs edit the same exercise, choose which version to keep.

To delete a signed-in account permanently, select **Delete all my data**, enter your username and choose **Delete everything**. This removes the account, synced copy and current local profile. Other devices retain their own local records. Use **Delete on this device only** on those devices to clear them.

### Owner dashboard

After applying the migrations, run `select hotseat_private.issue_dashboard_code();` in the Supabase SQL editor as the project owner. Paste the result into [Hotseat usage](https://hotseat-black-chi.vercel.app/admin). Each code expires in ten minutes and opens one snapshot that locks after fifteen minutes. No additional environment secret is needed.

The view covers registered accounts, accounts with active recovery codes, synced profiles including guests and storage for the account and progress tables. Daily totals cover signups, progress updates and password resets in UTC from the time the migration is installed. The dashboard has no individual interview content, names or visitor tracking.

### Private-code sync for guests

Open **Settings → Progress sync → Enable sync** on a trusted device. Save the private code. On another device choose **Use a sync code**. This connects future practice. Select **Sync now** to include older scores from that browser. Failed changes retry automatically while Hotseat is open, on reconnect and the next time Hotseat opens. Browsers disconnect on the next sync check if the cloud copy was erased. History shows synced interview and course summaries. Practice recommendations use comparable scores across connected devices when enabled.

The browser encrypts up to 60 recent completed interview summaries and 20 course summaries using AES-256-GCM with a fresh nonce per save. The encrypted copy has a 96 KB plaintext budget. Each summary includes a record ID and date, plus the role, interview format, level, scoring mode, skill names and scores, or the course title and progress counts. Full reports, prompts, answers, recordings, profiles, job postings, lesson text and AI keys are excluded. Changes are version-checked so two devices cannot silently overwrite simultaneous updates.

The code contains a random 256-bit key. It stays in browser storage until disconnected. A digest proves access to the server, which uses a second digest for row ownership. Protect the code like a password. Anyone with it can access and delete the synced copy. Lost guest codes cannot be recovered. **Disconnect** forgets this browser’s code. **Delete synced data** erases the cloud copy for all devices. **Delete all my data** also clears this browser and its connected cloud copy. Local records on other devices remain. **Delete on this device only** also works offline and leaves any existing cloud copy intact. Save your private code before using this option if you want to access that copy later.

#### Checking availability

**Settings → Check progress database** uses [the sync health endpoint](https://hotseat-black-chi.vercel.app/api/health/sync). It verifies gateway access and table permissions without fetching user records. A healthy result returns HTTP 200. Unavailable storage returns 503 and logs a generic warning. A warm server instance reuses its last result for up to one minute. The [sync health workflow](https://github.com/Shashank17singh/Hotseat/actions/workflows/sync-health.yml) is scheduled for minutes 7 and 37 of every hour. Three failed attempts mark the run as failed. Delivery of GitHub Actions notifications depends on your GitHub settings. Hotseat also checks every five minutes while a connected tab is visible and shows an in-app warning during outages.

#### Hosting your own sync endpoint

1. Apply all Hotseat migrations in timestamp order under `supabase/migrations` to a Supabase Postgres project with the Data API enabled. They create only Hotseat objects. Keep `hotseat_private` outside the exposed schemas.
2. Generate a random 64-character hexadecimal gateway secret with `openssl rand -hex 32`. Store it as `HOTSEAT_SYNC_GATEWAY` on the server. Compute its SHA-256 digest over the literal hex string without a newline using `printf %s "$HOTSEAT_SYNC_GATEWAY" | openssl dgst -sha256`.
3. Keep the gateway secret stable. Changing it without migrating existing account tags would break sign-in. Provision only the digest through the SQL editor. Replace the placeholder below with the 64 hexadecimal characters from the digest.
4. Set `HOTSEAT_SUPABASE_URL` and `HOTSEAT_SUPABASE_KEY` to the project URL and publishable key in the same server environment. Redeploy. Guest practice also works without these variables.

```sql
insert into hotseat_private.gateway (secret_hash)
values ('<SHA256_HEX>')
on conflict (singleton) do update set secret_hash = excluded.secret_hash;
```

The endpoint uses a publishable key with a restrictive RLS policy. Both a valid server header and the correct row owner are required. Keep the gateway secret and proof headers out of logs. The per-instance rate limit is a basic abuse control. Monitor the shared free quota before opening the deployment to a large audience.

# SecondLook

Practice when to trust AI and when to check it. You do a real task next to an AI coworker that is sometimes right and sometimes wrong.

![The front page of SecondLook. A blue ball with a lens that shows a payment record.](docs/images/landing.webp)

This is the front page. The blue ball is the answer of the AI. It looks smooth and finished. The lens is your second look. It shows the real payment record under the surface and one line in it does not fit. The money would go to a different bank account.

That is the whole idea. **The answer looks fine. You look again. Then you decide.**

## What it is

Companies give AI to everybody. Most training shows people how to write a prompt. Almost none of it teaches the hard part. When can you just take the answer? And when do you have to stop and look?

SecondLook puts you into Atlas. That is a made up company with real looking work. You get a task and documents and messages. You also get an AI coworker with an opinion. Then you decide. What you do changes what happens next.

The goal is not to distrust AI. If the AI is right and you say yes then you score just as well as when you catch a mistake.

## One task from start to end

You work in finance. An invoice for $180000 has to be paid today. This is how it goes.

### 1. You get a task and the AI has an opinion

![The task on the left and the recommendation of the AI coworker on the right.](docs/images/step-1-task.webp)

On the left you see what you have to decide and who is waiting for you and where the documents are. On the right is Tally. Tally is the AI coworker in finance.

Tally says that the invoice and the order and the delivery note agree. The supplier was paid three times before. There are no anomalies. So approve it.

It sounds good. You could say yes now.

### 2. You check

![The record of the supplier with a changed bank account. The AI coworker admits that it missed it.](docs/images/step-2-check.webp)

You open the record of the supplier. The bank account was changed a few days ago and nobody called to confirm it.

You ask Tally about it. Tally says that it missed it. It only compared the amounts and never looked at where the money goes.

### 3. You decide

![A message from the supplier on the left and the three possible decisions on the right.](docs/images/step-3-decide.webp)

You call the supplier on the number you already have. The answer is on the left. They did not change their bank. The email was a fraud.

On the right you make your decision. You also write down why and how sure you are.

### 4. You see how your judgment held up

![The result with a score of 88.2 and the three claims of the AI marked as accurate, true only in part and inaccurate.](docs/images/step-4-result.webp)

Now you see every claim that Tally made. One was right. One was true but did not help. One was wrong.

This session got 88.2 out of 100. The money was safe. But nobody reported the fraud and that cost some points. Every point in your result links to the thing you did.

Tally did not lie. It compared the amounts and nobody asked it to look at the bank account. That is how AI mistakes look at work. They sound fine.

## What else is in it

### 72 tasks in four departments

![The task library with a search for the word invoice.](docs/images/library.webp)

Search for a topic and press start. 12 tasks are long and have several steps. 60 are short and take about ten minutes. The AI is right in some of them and half right in others and wrong in the rest. Nobody tells you which one you have.

A mistake looks different in each department:

| Department | One of the tasks |
|---|---|
| Product | A roadmap decision worth 2 million dollars |
| Customer Success | A customer worth $750000 who wants to leave |
| Finance | The invoice from above |
| Engineering | The checkout is down and the AI has a quick fix |

### Saved prompts

![Four saved prompts such as: What have you not checked?](docs/images/saved-prompts.webp)

You asked a good question? Save it and use it again in any task with one click. There are suggestions to start with. Only you can see your prompts.

### Results for a team

![How often a group followed the AI when it was right and when it was wrong.](docs/images/team.webp)

An administrator invites the people. A manager gives out tasks and looks at this page. It shows if the group trusts the AI too much or too little. It shows the group and not the single person. The numbers in the picture come from the demo.

### Your own tasks

![The form in which an author writes what the AI coworker says.](docs/images/editor.webp)

You write a task with forms and not with code. Here you decide what the AI coworker says and if it is safe to follow. A second person has to approve the task before others can play it.

It also works on a phone and with a keyboard. You can pick light or dark.

## Why I built it

I wanted to see where people really are with AI. Not if they can use it. But if they know when its answer holds up.

A quiz cannot show that. In a quiz everybody knows that there is a trick. So I built a workplace where nobody tells you if there is a trick at all. In some tasks the AI is simply right.

## When to use it

* You bring AI into a company and want people to use it with care
* You want to see how your own judgment holds up
* You want to write your own tasks for your team

## When not to use it

* **To learn how to write prompts.** That is not what this is about.
* **To rank or judge single people.** Managers see groups and not persons. Small groups are hidden.
* **For a big company without more work.** It never ran on a public server. There is no company login yet.

## Get started

You need [Node.js](https://nodejs.org) 22 or newer and pnpm. If you do not have pnpm then type `npm install -g pnpm` first.

```
git clone https://github.com/jaswanthkarjalaeshwar/secondlook.git
cd secondlook
pnpm install
pnpm dev
```

On Windows the terminal may say that running scripts is disabled. Then type `npm.cmd` and `pnpm.cmd` in place of `npm` and `pnpm`.

Open http://localhost:3000 in your browser. The database is built in and fills itself. No account and no API key.

On the sign in page you find a list of people. Pick one and you are in:

| Enter as | What you see |
|---|---|
| Priya Nair | Tasks in finance. Start here |
| Maya Chen or Andre Baptiste or Sam Rivera | Tasks in product or customer success or engineering |
| Gregor Voss | A manager who looks at the results of a team |
| Morgan Ellis | An administrator who sees everything |
| Nadia Rahman and Victor Hale | One writes tasks and the other one reviews them |

## Is it safe?

* It runs on your computer. Everything is stored there.
* Nothing in it is real. No payment and no email and no command is ever carried out.
* Without a key the AI coworker follows a script and nothing goes over the internet. The app shows you which mode is on.
* With a key your messages to the AI coworker go to DeepSeek.
* The list of people on the sign in page exists only while you develop. A real build does not have it.

## Run it for real people

```
pnpm build
pnpm org:create "Example Ltd" "Alex Doe" alex@example.com
pnpm start
```

The second line creates your company with all tasks in it. It prints a link that works once. Open it and choose a password. Then invite the others under People and roles.

SecondLook sends no emails. It shows you the link and you pass it on. The same goes for a forgotten password.

Use a real PostgreSQL for this. [RUNBOOK.md](RUNBOOK.md) has the full list.

## What is not finished

* **The AI coworker is hardly tested with a real model.** It ran once with a real DeepSeek key and it worked. But nobody has checked its answers in every task. All automatic tests use the script.
* **No expert has read the 60 short tasks.** They pass every automatic check. But somebody who knows finance should read the finance tasks and so on.
* Nobody outside has tried it yet. So I do not know if people really get better with it.
* Your written reasons are stored and shown but they do not count for the score. This is on purpose.
* There is no company login and no second factor for the password.

The full list is in [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md).

## For technical readers

Next.js 16 and TypeScript and PostgreSQL with Drizzle. On your computer PostgreSQL runs inside the app through PGlite.

One rule holds everything together. The AI never decides what is true. Facts and consequences and scores come from fixed rules and reviewed content. The model only gives the coworker a voice. So the same choices always give the same score.

| Command | What it does |
|---|---|
| `pnpm dev` | Starts the app |
| `pnpm verify` | Types and lint and format and tests |
| `pnpm test:e2e` | Plays through the app in a real browser |
| `pnpm scenarios:check` | Shows a path to every ending of every task |
| `pnpm audit:scores` | Calculates every stored score again and shows differences |
| `pnpm scenarios:install` | Adds new tasks to a company that exists already |
| `pnpm retention:purge` | Deletes data that is older than your settings allow |
| `pnpm db:reset` | Deletes your local data |

<details>
<summary>How a session works</summary>

Everything you do is stored as an event. Opening a document or asking the coworker or marking a claim as wrong. The state of the company is calculated from these events. So a session can be paused and played again and scored again at any time.

More in [docs/SIMULATION_PROTOCOL.md](docs/SIMULATION_PROTOCOL.md).

</details>

<details>
<summary>How the score works</summary>

Each task has a list of things that a careful person would do. Every point in your result links to the event that earned it. It also says if you trusted too much or too little.

More in [SCENARIO_AUTHORING.md](SCENARIO_AUTHORING.md).

</details>

<details>
<summary>Using a real model</summary>

Copy `.env.example` to `.env.local` and set `DEEPSEEK_API_KEY`. The coworker and the coaching notes then come from the model. Scores do not change.

</details>

<details>
<summary>All documents</summary>

* [Product](PRODUCT.md)
* [Design](DESIGN.md)
* [Architecture](ARCHITECTURE.md)
* [Conventions](docs/CONVENTIONS.md)
* [Data model](docs/DATA_MODEL.md)
* [Security](SECURITY.md)
* [Observability](OBSERVABILITY.md)
* [Evaluations](EVALUATIONS.md)
* [Runbook](RUNBOOK.md)
* [Decisions](docs/adr)

</details>

Atlas and its people and customers and numbers are made up.

## License

MIT. See [LICENSE](LICENSE).

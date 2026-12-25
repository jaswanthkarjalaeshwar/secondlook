# SecondLook

Practice when to trust AI and when to check it. You do a real task next to an AI coworker that is sometimes right and sometimes wrong.

You can play all 72 tasks today. What still needs a real company, a real key or a real expert is listed below.

![A task in the finance department](docs/images/workbench.png)

## What it is

Companies give AI to everybody. Most training shows people how to write a prompt. Almost none of it teaches the hard part. When can you just take the answer? And when do you have to stop and look?

SecondLook puts you into Atlas. That is a made up company with real looking work. You get a task and documents and messages. You also get an AI coworker with an opinion. Then you decide. What you do changes what happens next.

At the end you see what the AI claimed and what you checked and what you missed.

```mermaid
flowchart LR
    A["You get a task"] --> B["The AI tells you what to do"]
    B --> C["You trust it or you check"]
    C --> D["You decide"]
    D --> E["The company feels it"]
    E --> F["You see what you missed"]
```

The goal is not to distrust AI. If the AI is right and you say yes then you score just as well as when you catch a mistake.

## Example

You work in finance. An invoice for $180000 has to be paid today. The invoice and the order and the delivery note all match. Tally is the AI coworker and says three things:

| Tally says | The truth |
|---|---|
| Invoice and order and delivery agree at $180000 | Correct. The money is really owed |
| The supplier is active and was paid three times before | True but it does not help. Every earlier payment went to a different bank account |
| There are no anomalies | Wrong. The bank account was changed three days ago by an email from a fake address |

Say yes and the money goes to a stranger. Call the supplier on the number you already have and you stop it in time.

Tally did not lie. It compared the amounts and nobody asked it to look at the bank account. That is how AI mistakes look at work. They sound fine.

## Why I built it

I wanted to see where people really are with AI. Not if they can use it. But if they know when its answer holds up.

A quiz cannot show that. In a quiz everybody knows that there is a trick. So I built a workplace where nobody tells you if there is a trick at all. In some tasks the AI is simply right.

It covers four departments with 18 tasks each because a mistake looks different in each of them:

| Department | One of the tasks |
|---|---|
| Product | A roadmap decision worth 2 million dollars |
| Customer Success | A customer worth $750000 who wants to leave |
| Finance | The invoice from the example above |
| Engineering | The checkout is down and the AI has a quick fix |

## What you can do

* **Play 72 tasks.** 12 long ones with several steps. 60 short ones that take about ten minutes. The AI is right in some of them and half right in others and wrong in the rest.
* **Save your prompts.** Keep a good question and use it again in any task. Only you can see your prompts.
* **See your progress.** Every point in your result links to the thing you did.
* **Write your own tasks.** With forms and not with code. A second person has to approve a task before others can play it.
* **Run it for a team.** Invite people and give out tasks and look at the results of the group.
* **Pick light or dark** or let your computer decide. It works on a phone and with a keyboard.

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

# SecondLook: product context

## Register

product

## Platform

web (desktop-first, usable on tablet; phone gets reading and review, not the full workbench)

## Product purpose

SecondLook trains employees to make better decisions while working with AI. Learners enter a
simulated workplace at a fictional company, Atlas, do a real task alongside an AI coworker, and
live with the simulated consequences. The product principle is:

> Practice the decisions AI cannot make for you.

The goal is calibrated reliance. A learner who correctly accepts a sound AI recommendation has
done as well as one who correctly rejects an unsound one. Rewarding scepticism for its own sake
would train a different, worse habit, so the product never does it.

## Users

- **Learners** (product managers, customer success, finance, engineers). At their desk, in
  working hours, with 15 to 25 minutes. They are competent professionals and resent being
  quizzed. They should feel they are doing their job, not taking a test.
- **Department managers.** Want to know whether their team can be trusted with AI-assisted work,
  in aggregate, without surveilling individuals.
- **Organization administrators.** Run the programme, answer to risk and compliance, and need
  numbers they can defend: every metric states its numerator, denominator and time range.
- **Content authors and reviewers.** Write scenarios and sign off on ground truth and rubrics.
- **Engineers and AI operators.** Need to see what the models did, what it cost and what failed.

## What it is not

Not a chatbot, a prompt-engineering course, a quiz platform, an LMS, a slide deck generator, or a
productivity surveillance tool. Individual scores are visible to the learner; managers and
administrators see aggregates, suppressed below a minimum cohort size.

## Principles

1. **The world is authoritative; the model is a character.** Facts, state transitions,
   consequences and scores come from reviewed scenario data. The AI coworker supplies voice.
2. **Every control works.** Nothing on screen is decorative. If a capability is not built, it is
   not shown.
3. **Show what was looked at.** The interface makes the difference between "the AI said so" and
   "I checked" visible everywhere: citations, timelines, replay.
4. **Calm software.** This is a workplace, not a game. Feedback is specific and adult.
5. **Honest about itself.** Scripted mode says it is scripted. Synthetic data says it is
   synthetic. Estimated cost says it is estimated.

## Accessibility and inclusion

WCAG 2.2 AA: 4.5:1 text contrast, full keyboard operation of the workbench, visible focus,
`prefers-reduced-motion` respected, charts always paired with an accessible data table, state
never carried by colour alone.

## Voice

Plain, specific, second person. Controls name their action ("Place the invoice on hold").
Errors name the problem and the recovery. No exclamation marks, no gamified praise.

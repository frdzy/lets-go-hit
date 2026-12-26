---
name: architecture-review
description: Check a design before it is planned. Use after the person approves a design and before an implementation plan is written, or when they ask for an architecture review.
---

# Architecture review

Turns an approved design into two things that the person can check before any code exists: `docs/architecture.md`, which traces how the parts work together through real use cases, and a list of the choices that you would otherwise make alone.

Do not write an implementation plan until the person approves the review.

## Steps

1. Read the approved design, and `docs/architecture.md` if it exists.
2. Size the review to the design. A change to one file gets one use case, one diagram, one or two parts and at most a few choices. Add a use case only when it uses other parts or another path. Never pad.
3. Write or update `docs/architecture.md`. Keep the use cases that still hold, rewrite the ones that this design changed, and delete the ones that it drops. Describe the present only.
4. Add `## Decisions the agent will make` to the end of the design.
5. Name both files to the person. Their viewer draws the diagrams, so do not draw them again.
6. Ask the person to mark each choice "fine" or "show me", and to approve the review.
7. After the approval, write the plan. Each "show me" becomes a stop in the plan, where the person sees that choice before the work goes on.

## Layout of docs/architecture.md

One file for the whole project.

````markdown
# Architecture

## Parts

| Part | Owns | Must never know |
| --- | --- | --- |
| <part> | <what it is responsible for> | <what it must not depend on> |

## Use cases

### <use case, in the person's words>

1. <Part> does <step>.
2. <Part> does <step>.

Does not touch: <parts that this use case never reaches, or "none">

```mermaid
sequenceDiagram
    participant A as <Part>
    participant B as <Part>
    A->>B: <call>
```

## Last reviewed

<YYYY-MM-DD>, against `<path of the design>`.
````

- Every part has something in "Must never know".
- The use cases differ from each other. When the design has a failure or an optional path, include one.
- Every step names the part that does it. The diagram uses the same parts with the same names.

## Layout of the list of choices

```markdown
## Decisions the agent will make

- [ ] fine / [ ] show me — <choice>: <what the design leaves open>
```

- A choice belongs here when the design says what to do but not how, and another answer would change what the person gets or what is costly to change later: a data format, a library, what happens on an error, a name that other parts use.
- Leave out what is trivial or already settled. Three real choices are better than ten padded ones. If there are none, write "None".

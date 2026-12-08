# Lens: UI behaviour

**What correct means.** What the user sees is what the system holds, what the user enters is what the system
receives, every state of a view is shown as itself, and nothing the user did is lost without them being told.
This lens applies where the change touches something a person operates (a screen, a form, a command-line
dialogue) or what one shows or sends: a response shape, field or message an existing view reads. If it touches
none of these, say so and stop.

## Inventory

Every view, form, control and displayed value the change adds or alters. For each:
- where its data comes from (a request, a cache, local state, a default) and what refreshes it;
- each piece of state the view keeps itself, with everything that sets it and everything that resets it;
- each action the user can take, the request it produces, and what the view does with each possible answer;
- each condition the view can be in: loading, empty, failed, partly loaded, out of date, read-only, holding
  unsaved input.
Read the server side of each request as well: the handler, its validation, and the schema that describes it.

## Obligations

1. **What is shown is what is held.** Follow each displayed value from the stored state to the screen, and
   establish that they agree after loading, after a successful save, after a failed save, after the same data
   changes elsewhere, and after leaving and coming back.
2. **What is sent is what was entered.** Take each field through the full circle: entry, local state, request,
   storage, reload, display. Establish what each conversion, default, omitted field and empty value does to it.
3. **Input is never lost silently.** For everything that re-renders, reloads, resets or replaces a view while
   the user has unsaved input in it, establish what happens to that input.
4. **Every condition of a view is shown as itself.** No condition in the inventory is displayed as another, and
   none leaves the view blank or stuck.
5. **Every action reports its outcome, and can be taken only when it is valid.** Establish what the user sees on
   success, on each kind of failure, and when the action is taken twice or while an earlier one is in flight.
6. **Client and server agree.** The values the client can send, the checks it applies and the shapes it expects
   match what the server accepts, checks and returns, in both directions, and match the published schema.
7. **Everyone the project supports can operate it:** by keyboard, with assistive technology, at the sizes and
   in the languages the project supports.

# Lens: security

**What correct means.** No party gains anything the system did not intend to give them: not information, not
influence over behaviour, not the ability to consume or deny resources. Every finding names the party, what
they control, and what they gain.

## Inventory

- Every point where data enters that the code's author does not control. Include data that arrives indirectly:
  stored earlier, produced by another component, or supplied by the environment.
- Every point where data is interpreted rather than merely carried: wherever it becomes part of a command, a
  query, a path, markup, a pattern, or a decision.
- Every action that not everyone is meant to be able to perform.

## Obligations

1. **Data from outside never changes the meaning of what interprets it.** Trace each entry to each interpreting
   point and establish that, by the rules of that interpreter, the data can only ever be data.
2. **Each restricted action is authorised where it executes,** against the state that holds at that moment.
3. **Nothing private leaves.** Follow secrets and private content to everything that outlives the operation or
   can be read by others, and establish that access restrictions exist from the moment of creation.
4. **Nothing is trusted merely for being where it is expected.** For anything the code finds in its environment
   rather than creates, establish who else could have put it there or altered it.
5. **Each party's cost to the system is bounded per party.** Establish how much one party can make the system
   spend, of every kind of resource, and whether the limit applies to them or is shared with everyone.
6. **Interpreters withstand input that breaks their assumptions.** For each parser or decoder, list what it
   assumes about its input (size, structure, type, encoding, uniqueness, termination) and work out what it does with input
   violating each assumption in turn.
7. **Failure denies.** Establish what each check does when it cannot complete.

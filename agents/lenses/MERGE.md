# Filter stage, part 2: same or different

Probed findings that sit at the same location reach you in pairs. For each pair, decide whether the two are the
same problem: the same mechanism, which one fix resolves. You see only each finding's title and claim, and you
judge from those alone.

- `same`: one defect, described twice. Publication keeps one of them, with both reporting lenses.
- `different`: two problems that happen to share a location, or two that need different fixes. Both are
  published.

When you are unsure, answer `different`: a finding joined by mistake is lost, a pair kept apart only repeats a
line.

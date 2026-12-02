# Lens: resource bounds and lifetime

**What correct means.** Everything the code acquires or retains is limited by a bound that reflects its real
cost, and is given back when it is no longer needed, on every path out.

## Inventory

- Everything the change acquires or keeps: anything that occupies memory, storage, handles, processes or time.
  For each: who owns it, what bounds it, what ends it.
- Every quantitative statement about cost or limits, wherever it appears: in code, comments, tests, docs, or
  the PR text.

## Obligations

1. **Every quantitative statement holds over the whole supported range.** Derive the range from the code: which
   values the configuration, the data and the platform actually admit. Do not take the range from the examples
   the statement itself gives; the cases an author tabulates are the ones the author thought of. Recompute the
   statement at the extremes of the real range and report the figures.
2. **The bound limits what actually costs.** Compare the unit the limit is expressed in with the unit of the
   cost. When they differ, establish how much the cost of one unit can vary.
3. **Behaviour at the limit is sound.** Just below it, exactly at it, and beyond it: what the system does on
   reaching the limit, what that does to the operation in progress and to the ones that follow, and whether
   anything can get past the limit.
4. **Release happens on every exit.** Success, each kind of failure, cancellation, and the end of the owner's
   life. "Released" means given back when the owner declares it is done, not whenever the runtime eventually
   notices. Find everything that still refers to the resource after that point.
5. **Nothing grows without limit.** Anything that is only ever added to.
6. **Values survive their representation.** Wherever a value moves into a form with less range or precision,
   find the values that do not survive and what becomes of them.
7. **Totals account for multiplicity.** Establish how many instances of each resource can exist at once, and
   per what. A stated total must be the total over all of them.

# Independent scoring for pfBlockerNG/pfBlockerNG#3517

The two lens runs found **40 of 46** distinct issues. The three area runs found **27 of 46**. All 27 also appeared in the lens union. Each union counts a pool ID once if at least one member received `found`. Two partial matches across runs contribute zero.

| Run or union | Major (4) | Minor (21) | Nit (21) | Found (46) |
| --- | ---: | ---: | ---: | ---: |
| A | 4 | 18 | 13 | 35 |
| B | 4 | 17 | 14 | 35 |
| A ∪ B | 4 | 20 | 16 | 40 |
| r1 | 4 | 12 | 8 | 24 |
| r2 | 4 | 10 | 4 | 18 |
| r3 | 4 | 11 | 4 | 19 |
| r1 ∪ r2 | 4 | 13 | 9 | 26 |
| r1 ∪ r3 | 4 | 13 | 8 | 25 |
| r2 ∪ r3 | 4 | 13 | 5 | 22 |
| r1 ∪ r2 ∪ r3 | 4 | 14 | 9 | 27 |

### Pool and evidence

The R11 directory supplies the key in separate files. `findings.json` supplies the 48 issue descriptions and source claims. The three `judge-*.json` files give 32 majority-confirmed issues and 14 majority-`valid_declined` issues. I22 and I39 lack a qualifying majority. Severity follows the median among judges agreeing on the verdict. For I41 the two confirming judges split between minor and nit. I used the upper middle grade, minor. Choosing nit moves I41 between those two columns for every row and leaves all totals intact.

The TSV records each run's own entry IDs. A blank entry field accompanies a miss. Multiple IDs can document separate parts of one issue within a run.

### Issues found exclusively by one method

**Lens only (13)**

- **I3** — Module docstring repeats argparse help.
- **I9** — Unused `TYPE_SRV` and `Message.opcode`.
- **I10** — Duplicate `_free_port` helper.
- **I15** — Clause-shape test depends on a PHP test file and private helpers.
- **I16** — Fresh upstream connection retry rule lacks a regression test.
- **I27** — No-module cap tests duplicate connection-limit tests.
- **I29** — Tests do not observe upstream socket closes.
- **I32** — Missing test for trailing bytes inside a CNAME’s declared RDATA.
- **I34** — Successful `uninstall()` lacks a callback-clearing assertion.
- **I38** — PR description still gives the superseded checkbox placement.
- **I42** — Busy-port fixture assumes the same port is free at a second address.
- **I43** — Empty observer qname rejection is unpinned.
- **I44** — Overload warning rearms only at zero occupancy.

**Area only (0).**

### Decisions at the scoring boundary

| Pool ID | Reason for the decision |
| --- | --- |
| I1 | Serial pipelining delays later queries on one connection. I1 requires already-buffered reads and drains to run without yielding to other clients. No entry identified that mechanism. |
| I2, I19 | B-117 identifies persistent forgery by any process able to write to the socket, and R1-51 identifies the same-UID writer explicitly. A-43 and R2-41 identify forgery during the bind-to-chmod window, earning full credit for I19 and partial for I2. The same-UID writer retains access after chmod. |
| I3, I10 | A-211 identifies specific defaults repeated in the module documentation and argparse. A-213 explicitly calls out a copied port picker, although its primary location points to the clause fixture. Entries describing a port being released before use address a separate defect. |
| I8, I9, I28 | I8 pools several independently reported sets of unused shim members. An entry identifying particular dead fields from those reports substantiates that cleanup. I9 enumerates two specific dnswire symbols. A, r1 and r2 identify only the opcode property. B identifies both. R2-66 likewise covers the test-only serve parameters in I28 and omits the separate frontend constructor parameters. |
| I15 | A-181 and A-213 identify the PHP literal extraction and private-helper import. B-228 flags the cross-language fixture coupling and proposes the shared fixture used by the fix. R3-64 identifies the extraction but its defect is an oracle that can pass when the generator regresses. A shared fixture alone leaves that oracle unchanged. |
| I16, I17 | B-45 explicitly includes a retry on the first, never-connected attempt. A-233 describes repeated attempts after a fresh failure. R3-86 covers an extra retry after a failed reconnect and omits the initially fresh case. B-274 recognizes the TLS minimum matches the runtime default but omits the surviving deletion and coverage gap. |
| I18 | A-17 explicitly includes empty upstream TCP frames and no-module relay. R2-19 states that exact combination. B-36, R1-22 and R3-15 describe malformed frames being relayed but leave the zero-length case unspecified. The empty UDP datagram tests use a different transport path. |
| I20 | A-30 identifies synchronous report decoding on the proxy loop but omits the uncapped stream of well-formed reports invoking the module callback. Findings about JSON serialization in Unbound describe work on the sender. |
| I23, I25 | B-272 names duplicated header unpacking but never locates the second copy in `Frontend.resolve`. Extracting an opcode directly is incidental evidence. No run identified the redundant PROXYv2 family check. |
| I24, I31 | Dropping CD during the SafeSearch chase is an independently documented instance of I24. For I31 the adjudication identifies lost CD in the error serializer and missing AA coverage on replacement replies. R2-105 checks CD on the replacement path only, earning partial. R1-106 and R3-88 explicitly include errors. |
| I30, I33 | Failure to create or configure the observer socket during init is the test gap in I33. I30 requires a test capable of detecting a live sender left blocking. Exercising an init error would not detect that regression. |
| I32 | The reviewed packet parser already rejects surplus bytes at `_expand_rdata`’s final length check. The judges confirmed the missing regression test. A-270 identifies the exact case. B-177 identifies surplus within RDLENGTH for MX/SOA through the same shared check, so a CNAME stray-octet test would catch the same deletion. R2-55 and R3-33 concern a different helper, `name_from_rdata`. |
| I34, I36 | B-138 describes uninstall clearing earlier callbacks but never flags the missing assertion for clearing callbacks. R2-51 and R3-70 identify the actual group-clearing syscall and the same-user documentation error. They omit the separate promise that supplementary groups will be set to the target account’s groups. |
| I38 | B-230 expressly connects the old PR-body toggle to the amended top-level tab. R2-49 says the PR describes the old design but leaves the required placement unspecified. A-129, R1-68 and R3-65 discuss the implemented GUI, without identifying a defect in the PR description. |
| I41, I42 | A TCP bind followed by a failed UDP bind exercises I41. I42 concerns a fixture holding one address while assuming that port is free on another. B-196 identifies the cross-address assumption. Generic probe-and-release races occur after the probe socket closes. |
| I44 | A-109 identifies the zero-occupancy reset condition and the suppression of a later burst under continuous load. The other runs’ latch tests concern restoration after a full drain. Those tests could pass while I44 persists. |
| I46, I47 | I46 specifically concerns missing punctuation escaping, including semicolons and parentheses. The related entries identify presentation differences but leave the specific escaping rule unspecified or describe placeholder substitution. For I47, B-135 and R1-97 call out the missing chroot coverage. A-53 mentions the disabled chroot while diagnosing permissions. |

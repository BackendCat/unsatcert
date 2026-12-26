# Verification

What is proved about unsatcert, what the proofs rest on, and how to run every check again.

## Theorems

If `verify(formula, certificate)` returns `Ok`, the bytes `formula` are a DIMACS file, and no assignment satisfies the formula
that they describe. This holds for every two lists of bytes. The clause is `result ≡ Ok tt → UnsatisfiableText formula.now`, in
`checker/src/lib.rt`. To know what it says, read two files:

- `checker/specs/Dimacs.antt`, down to `UnsatisfiableText`: what a DIMACS file says. It begins with an example. It is a
  description and not a program: it splits the text into lines of words, drops comments, and says how the header and the numbers
  have to agree with the formula. `checker/proofs/DimacsExamples.antt` proves that it describes a sample, and that no formula is
  described by a text with a carriage return in a comment. The five other bad texts there are checked against `read`, the
  reader's own definition in `checker/specs/Reading.antt`, and not against this one. `describes_one` in
  `checker/proofs/Claim.antt` proves that a text describes one formula at most.
- `checker/specs/Lib.antt`, down to `Unsatisfiable`: every assignment of truth values to the natural numbers makes some clause
  false.

The rest of `checker/specs/` and `checker/proofs/` is what the proofs are made of.

The parts of `verify` promise the same for a caller who has a formula in memory:

- `read_dimacs`: a formula that it returns is one that the bytes describe.
- `replay` and `check`: `Ok`, or `true`, only if the formula has no satisfying assignment, for every formula and every list of
  steps, with no precondition on ids, hints, variables or clauses.
- `Checker`, step by step: if `is_refuted()` returns `true`, the formula that was given to `Checker::new` has no satisfying
  assignment, whatever calls to `add`, `add_rat` and `remove` came in between. That rests on the clauses of its five functions:
  `new` starts with this formula, no other one changes it, and `is_refuted` speaks of it.
- `add` returning `Ok` means that the clause is entailed by the formula, as long as no RAT step was accepted. A clause from a
  RAT step need not be entailed. From the first one on `implied` is false, and `add` promises nothing about single clauses.

The invariant behind RAT is `Keeps` in `checker/specs/Lib.antt`: if an assignment satisfies the formula, then some assignment,
perhaps another one, satisfies every stored clause. A step that adds an entailed clause keeps that, a deletion keeps it, and
`checker/proofs/Rat.antt` proves that a RAT step keeps it. With the empty clause in the store nothing satisfies the store, so
nothing satisfies the formula.

A step that is not accepted leaves no value for the next one to see, which the proofs need: each propagation records its values
under a stamp of its own, and the checker's invariant is that every recorded stamp is older than the next one. That such a step
leaves its id free is tested (`accepts_a_step_again_under_the_id_of_a_rejected_one`, and
`a_rejected_step_leaves_no_values_for_the_next` for the values), not proved. The stamp is a `usize`: after 2^64 - 2
propagations, one for each step and one for each resolvent of a RAT step, every step fails with `TooManySkippedIds`, which no
certificate comes near.

`follows_from` in `example/src/lib.rt` builds on `check`. It answers whether a literal follows from some clauses, and its clause
says so: `result ≡ true → Entails premises [ conclusion ]`.

The proved build of `checker/`, `example/` and `cli/` passes with no axiom, no `unproved` module and no `partial`
function in the library; `checker/` and `example/` are `#![total]`.

The command uses `judge_files`, `judge` and `read_certificate`.
`Blocks::new` links a clean initial state to the formula bytes.
`push` preserves that formula and cannot clear a recorded error.
A successful `finish` requires a clean state and proves that the stored
formula has no satisfying assignment. These clauses leave the choice of
steps open. The separate call to `verify` with an empty certificate
decides whether to try printing the empty-clause note.

`main` in `cli/` has two clauses over its system call log. Read their definitions in
[cli/specs/Lib.antt](../cli/specs/Lib.antt). After the program name, two paths select a plain answer.
With a leading `--digest` and two more, `paths_in` selects a digest answer for those two paths. For any other
word there it names no file.

1. `Judging` constrains every call, even an attempted write that fails. `IsNext.says_verified` requires
   `IsRefuted paths bytes earlier`. There must exist two byte strings F and C such that
   `Inputs paths F C earlier`, `UnsatisfiableText F` and `bytes = answer paths.digest F C verified`.
   Sessions 1 and 2 opened the two paths and returned F and C, respectively, through EOF.
   After successful reads a read with room for at least one byte must have returned zero.
   In digest mode `answer` prepends two comments to `s VERIFIED` and its LF. They contain, in order,
   `hex (sha256 F)` and `hex (sha256 C)`. Thus the formula hash is over the very bytes that
   describe an unsatisfiable formula. `IsRefusal` ties the hashes to the reads for
   `s NOT VERIFIED: ` and a printable reason. Other messages start with `unsatcert_cli` on either stream.
2. If `main` returns 0, either the sole argument was `--version` or `--help` (`IsQuestion`), or
   `IsSaid` holds. This includes `IsRefuted` and a write to descriptor 1 in session 3 whose count
   equals the length of that very answer, including the comments when requested and the final LF.
3. If it returns 1, `IsDenied` holds. The same write condition holds for `IsRefusal`.
   Every other normal return has status 2. This does not say the checker had to
   refuse, that a refused formula is satisfiable, or that a later write cannot fail.

The claim is `Kept (Judging paths)`, and `Kept` is Rattle's: the calls of one session are on one file, from its `openat` to its
`close`. `Judging` alone does not say that.

## What the proofs rest on

The theorem holds if these are right: `checker/specs/Dimacs.antt`, `checker/specs/Lib.antt` and the clauses above; the AnTT
checker with its native extension `nat`; Rattle's front end (the translation of source to its intermediate form is not
verified), its logic and library contracts; the compiler executable, which is not itself verified; the model of x86
and Linux; Bazel and its rules. For the command also `cli/specs/Lib.antt` and the
[passhash SHA-256 definition](https://github.com/BackendCat/passhash/blob/6b1ea952a0d8c188460449b521560f891eab5dfa/hashing/sha256/specs/Lib.antt).
Its implementation is proved against that definition. FIPS 180-4 specifies messages shorter than 2^64 bits.
Upstream calls Rattle a
research preview and says that it is not security audited. Its `rattle/docs/THREAT_MODEL.md` says of the front end: "The
front end's correctness is best effort, and it silently miscompiles some programs, for example by picking a different
method than you would expect. These programs can still be verified, since the proof describes the MIR that the front end
produced rather than the source as you read it."

## What the command assumes of the system

The proof about `main` holds for runs in which all of this is so. The program does not check it. The list is from "The machine"
in Rattle's `rattle/docs/THREAT_MODEL.md`, which has more on each point.

- Standard input, output and error are open when the program starts. If one is closed, a file that the program opens can get its
  number. The proof does not say that the formula's descriptor is above 2, since the contract of `File::open` does not.
- Both names lead to ordinary files, also through links, and not to a special one such as the program's own memory in `/proc`.
- The processor has x86-64-v3, not only AVX2, and Rattle's model covers it. The kernel behaves as Linux 6.18 intends.
- No debugger is attached, and no other process changes the program's memory, registers or executable.
- Resource limits leave room to start, no seccomp filter blocks a call that it needs, and no signals come but those such as
  `SIGKILL`.

The tests that close or fill the output are about how the program behaves then. They add nothing to the proof.

## Outside the theorems

- What else the command-line program does. That it ends, and that it says `s NOT VERIFIED` with the right reason, is tested and
  not proved. A write may also be cut short, so a part of the line `s VERIFIED` can be the last output of a run that exits with
  2, even all of it but the line feed. So ask for exit status 0. If another program changes the formula's file while it is read,
  the verdict is about the bytes that the reads gave.
- The LRAT readers, text and binary. They are proved to return without a panic, not to read right. No theorem needs it, because
  the positive contracts for both `Blocks` and `replay` hold regardless of the steps selected. That also covers how the two
  forms are told apart. The text reader lets a step span lines, with comments between, which the reference model of the tests
  does not.
- What `read_dimacs` refuses. It is proved that what it accepts is described by `Dimacs`, not that it accepts all that is. It
  refuses what it does not know instead of skipping it: only a line whose first word begins with `c` is a comment, and a form
  feed is not a blank. CaDiCaL also reads a comment behind a clause, a form feed in the header and a header on several lines.
  Counts above 2147483647 are refused too.
- File identity outside the check. An in-place change could mix two versions in one read sequence.
  A path can be replaced after opening. Neither the solver's input nor the producer's intent follows from
  a digest. Matching an independently trusted hash relies on the security of SHA-256. A successful write
  does not guarantee durable storage or delivery through another program.
- Completeness. A rejection means that this certificate was not accepted. It does not mean that the formula is satisfiable. A
  checker that rejects everything meets every clause above. That valid certificates are accepted is tested, not proved (see
  below).
- What comes after the empty clause. Replay can stop there, or skip every step for an initial empty clause.
  The command checks for that case by parsing the accepted formula again in memory with an empty certificate.
  It tries to warn on standard error. In digest mode even an unused certificate is hashed in full.
- Deletion. Deleting any clause at any time keeps the theorem. Whether a deletion made sense is not checked.
- Resources. The checker takes 16 bytes for each variable number up to the largest one so far, used or not, and one slot of 24
  bytes for each id up to the largest. Each step of a certificate can skip 2^24 variables (256 MB) or ids (384 MB). So a small
  file can use up memory: 43 bytes that name variable 100000000 take 1.5 GB. The largest variable that the program reads,
  2147483647, would take 32 GiB. It keeps the formula and any unfinished certificate step, which can take the whole file. Bound both downloads before checking them. Running out of memory or stack is an abort and not a
  verdict. The program reserves 256 MB of addresses when it starts, so below `ulimit -v 270000` it crashes at once. Time can
  grow with the square of a file's size. Different steps can use the same long clause, and a RAT step may visit every stored
  clause. Within one chain of hints, the checker scans each clause of at least 64 literals only once. To reach a repeat it
  must have found a unit and set it true. Later units cannot change that value without a conflict ending the chain.

## Building and the program

You need the Rattle compiler built from source at the pinned upstream commit
`3237c1496bb7566637d2bacf51c67d8c984d4e56` of https://github.com/anthropics/rattle. Upstream's instructions are in its
`rattle/README.md` ("Building from source"); it quotes four to six hours on 12 cores with 32 GiB of memory. It took us
3 h 15 min on 8 vCPUs. The executable we got has sha256
`f33002fbf311d44a0c1d4df229dbcbed5bdb06e401a992fb12f615fdc35747e0`.

Besides it: Linux on an x86-64-v3 processor, about 16 GiB of memory and 10 GB of disk for a proved build, gcc, and Bazelisk
installed as `bazel` (the repository pins Bazel 9.3.1 in `.bazelversion`).

From a fresh clone, point two untracked links at your checkout of upstream (`UPSTREAM` is its root; the compiler is
`UPSTREAM/rattle/build/rattle`):

    mkdir .cache
    ln -s UPSTREAM/rattle .cache/rattle      # MODULE.bazel overrides the module `rattle` with this path
    ln -s UPSTREAM .cache/upstream           # for the AnTT-only checks
    # optional: Bazel options such as --jobs and memory, read from .cache/toolchain.bazelrc if the file exists

Then:

    bazel build //checker:unsatcert //example:example //cli:unsatcert_cli   # the proofs; the first build also checks Rattle's library
    bazel test //checker:unsatcert_test //example:example_test              # 51 #[test] functions, themselves proved safe
    bazel-bin/cli/unsatcert_cli formula.cnf certificate.lrat
    bazel-bin/cli/unsatcert_cli --digest formula.cnf certificate.lrat

On our machine the library proofs took 206 s the first time and the three crates 2 to 4 s each after that.

How the released archive is made is in `.github/workflows/release.yml`. On GitHub's machines it makes the build with all proofs
from a clean checkout, packs the program, and runs the program's tests and the comparison with CaDiCaL on what it unpacks from
the archive. The planted bugs follow, and then a job of its own signs which workflow and which commit the archive is from. For a
tag, it is attached to a draft that a person publishes. What this does not show is that the compiler is right: the workflow
downloads ours from [rattle-prebuilt](https://github.com/BackendCat/rattle-prebuilt) and checks its hash. On our laptop, a build
without proofs gives the same bytes in two folders, and a repeated one with proofs too. `tools/release.sh` packs the same
program into the same archive.

The [README](../README.md#identify-the-inputs) gives the exact output format. A short write can leave
any prefix. Take only a full match and status 0 in a release script. Use separate log files and no fallback
checker. Test upgrades on a known satisfiable formula too.

The program prints `s VERIFIED` and exits 0, or `s NOT VERIFIED: reason` and exits 1. It exits 2 and tries to report an error if it cannot read a file, if the formula is not DIMACS text, or if it cannot write the verdict.
It reads DIMACS text, and LRAT as text or binary. The `p cnf V C` line must agree with the body: C clauses, no variable above V.
Neither count may be above 2147483647, the limit of solvers for a variable. The `%` line at the end of SATLIB files is refused.
Do any intended conversion before the producer records the hash. Check a suspect transfer at the source.

CaDiCaL exits with 20 if the formula is unsatisfiable. We used CaDiCaL 3.1.1, commit `601d873c26b9061c6f35a5a39d59a18ed175010e`.
With `--lrat` it writes binary LRAT unless told `--no-binary`, and RAT steps with new variables only with `--factor=1`. Both forms and both
kinds of steps are accepted. Before 1.9.0 it wrote binary ids in another form, which is not read.

CaDiCaL can also read options such as `c --no-elim` in comments before the header. Review those when
recording solver settings. Status 20 alone does not guarantee a complete proof file. On a syntax error
near the end, check for a short write as well as a wrong format.

## Running the checks

`tests/run.sh` runs the proved build and its tests, the AnTT check, both sets of planted bugs, the model and the program on the
hand-written certificates, the program's refusals, and the comparison with `lrat-trim` and CaDiCaL described below. A step whose
tool is not named in the environment is skipped, and the large certificates are skipped unless `regenerate.sh --large` has made
them. It also runs the README's example and compares what it prints. A run that skipped something exits 3 and says in how many
steps (`--allow-skips` makes that 0). For the whole of it:

    (cd UPSTREAM/antt && cargo build --release -p antt)          # the AnTT checker
    (cd UPSTREAM/rattle && bazel build --output_groups=code //library/{core,os,access,heap,global,alloc,std})
                                                                 # the library's interfaces, for a build without proofs
    tests/certificates/regenerate.sh [--large]                   # builds CaDiCaL and lrat-trim, makes the certificates
    ln -s /path/to/passhash .cache/passhash                     # passhash v0.3.0 as pinned in MODULE.bazel
    tests/program/build.sh                                       # the program without proofs, into .cache/unsatcert_cli

    ANTT_CHECK="UPSTREAM/antt/target/release/antt check" UNSATCERT_WORKSPACE=DIR \
      UNSATCERT_PROGRAM=$PWD/.cache/unsatcert_cli tests/run.sh

For the proved program skip the unproved build and its links and set `UNSATCERT_PROGRAM` to the proved executable. `DIR` is a Bazel workspace whose `MODULE.bazel` depends on
this module (`bazel_dep(name = "unsatcert")` with a `local_path_override` to this folder, and the same for `rattle`), so that
Rattle's library proofs are checked once. See the [workflow](../.github/workflows/proved.yml).
`BUILD_COMMAND` replaces `bazel` there. The scripts need `tsx`, git, make, GNU coreutils, `cmp`, `prlimit` and C and C++ compilers.
`tests/check.sh` and `tests/mutants/` also run alone.

- 51 `#[test]` functions in Rattle: accepting and rejecting certificates through `verify`, `replay`, `check` and `Checker`, one
  per rejection reason, the readers, and two for the example.
- 42 hand-written certificates in `tests/certificates/small/`, each with the line that the program has to print, every number
  included. They run on a reference model written in TypeScript (`tests/model/`) and on the compiled program, where the exit
  status and both outputs have to match to the byte. 40 of them also run in binary. The other two are no LRAT, so there is
  nothing to encode.
- What the program says and how it exits when it refuses a formula, cannot write, has too little memory, gets other arguments or
  is asked for its version, and six binary certificates that are broken byte by byte (`tests/program/`).
- `tests/program/digest.test.mts` compares bytes with Node's SHA-256 at padding and read boundaries. It checks
  ignored binary tails, a shortened but valid formula, refusals and short writes. `gate.test.mts` runs the ten
  shell lines in the README with CaDiCaL and tests changes to the inputs, tools, output and statuses.
- CaDiCaL's DRAT proof of each formula, turned into LRAT by `drat-trim -L`: the program has to accept it. drat-trim reads
  comments among the clauses in another way, so none of these formulas has any.
- CaDiCaL's certificates and changed copies of them: a hint dropped, two swapped, a literal flipped, a RAT step moved to another
  literal or with one resolvent not named, an id repeated, the last step cut off, a clause replaced by a tautology. The program,
  given text and binary, has to answer as the model says, to the byte. CaDiCaL has to find each accepted formula unsatisfiable.
  `lrat-trim` at commit `4231949`, told to check every addition, has to accept what the model accepts, but for the exception
  below. Any other end of a tool, a crash for example, fails the run.

The 7 certificates that are checked in have 192 changed copies, all different. The model rejects 171 and accepts 21, since a
change does not always break a proof. `lrat-trim` accepts 15 of the 21. The other 6 are RAT steps of `parity-12` in which one
resolvent is not named. In 25 copies the change makes the formula satisfiable, and all of them are rejected. With the 6 large
certificates that `regenerate.sh --large` makes, up to 22 MB, it is 372 copies of 13, 330 rejected and 42 accepted, 24 of them
by `lrat-trim` too, and the other 18 are again RAT steps that do not name a resolvent.

Checkers of LRAT differ in what they accept, also on correct refutations. These small cases show where. "All" is `lrat-trim
--forward --no-trim`, which checks every addition, `cake_lpr` is at `2f20b14`, and `lrat-check` is the one of drat-trim at
`2e3b2dc`:

| Case | unsatcert | `lrat-trim` | all | `cake_lpr` | `lrat-check` |
|---|---|---|---|---|---|
| a new clause whose second literal is pure, and not the first | refuses | accepts | accepts | refuses | refuses |
| a RAT step that names every resolvent and gives each its hints | accepts | refuses | refuses | accepts | accepts |
| a RAT step that leaves out a resolvent that needs no hints | accepts | refuses | refuses | refuses | refuses |
| a wrong addition that no later step uses | refuses | accepts | refuses | refuses | refuses |
| a clause deleted twice, or one that never was | accepts | refuses | refuses | accepts | accepts |
| the id of an added and deleted clause used again | refuses | refuses | refuses | accepts | accepts |
| a tautology without hints | accepts | accepts | accepts | refuses | refuses |

`lrat-check` at this commit also prints `c VERIFIED` for the satisfiable formula `p cnf 1 1`, `1 0` and the one step `2 0 1 0`,
whose hints end without a conflict, so it is no reference in the tests.

Passing these shows that we accept what CaDiCaL writes on these files. It does not prove that every valid
certificate is accepted.

## Speed

Measured on 2026-12-25 on a laptop with a Core Ultra 9 285H, 16 cores and a mean load of 3 to 4 from other programs. The five
commands took turns, 21 rounds. The numbers are medians of the wall time in milliseconds, with the start of the process:

| Certificate | Size | unsatcert | `lrat-trim -q` | `lrat-trim -q -S --no-trim` | `lrat-check` | `cake_lpr` |
|---|---|---|---|---|---|---|
| pigeonhole-8, text | 5.7 MB | 49.4 | 51.4 | 45.9 | 104.7 | 697 |
| pigeonhole-8, binary | 2.6 MB | 40.7 | 46.4 | 40.4 | -- | 523 |
| pigeonhole-8 with RAT steps, text | 3.1 MB | 35.7 | 37.3 | 33.7 | 80.2 | 377 |
| pigeonhole-8 with RAT steps, binary | 1.4 MB | 31.6 | 32.4 | 30.1 | -- | 324 |
| parity-24, text | 0.6 MB | 12.0 | 11.8 | 11.3 | -- | 166 |
| parity-24, binary | 0.2 MB | 8.7 | 7.9 | 8.3 | -- | 151 |
| random-250, text | 13.9 MB | 108.9 | 110.3 | 102.5 | 182.8 | 1560 |
| random-250, binary | 6.6 MB | 90.4 | 93.4 | 89.5 | -- | 953 |
| random-250, seed 1, text | 22.0 MB | 148.7 | 150.9 | 137.7 | 255.1 | 1771 |
| random-250, seed 1, binary | 10.2 MB | 116.6 | 128.0 | 117.0 | -- | 2264 |

`--` stands where `lrat-check` does not accept the file: it reads no binary, and it refuses `parity-24`. With `-S --no-trim`
`lrat-trim` checks every addition, as unsatcert does. By default it checks only those that the refutation needs. A run varies by
a third and more on such a machine, so differences of a few percent mean nothing. `cake_lpr` ran with its default sizes of heap
and stack. It took up to 883 MB of memory, and the others up to 34 MB. Most of the time of `lrat-check` goes into reading
numbers with `fscanf`, so its distance says little about the checking.

The files are from CaDiCaL 3.1.1. The checkers are at the commits named under "Running the checks", built as their makefiles
say.

### Cost of digest

On 2026-12-26, one CPU of a Core Ultra 9 285H, Linux, proved builds. The three commands took turns
in random order. Each cell gives median elapsed milliseconds including startup and median peak RSS in KiB
over 21 runs after one warmup. These runs were separate from the comparison above.

| Input | 0.2.1 | 0.3.0 | 0.3.0 with `--digest` |
|---|---:|---:|---:|
| random-250 seed 1, text LRAT, 22.0 MB | 99.97 / 29272 | 100.36 / 29276 | 143.98 / 29276 |
| same, binary LRAT, 10.2 MB | 71.82 / 16224 | 71.98 / 16220 | 92.00 / 16220 |
| 16 MiB comment before opposite units, ten-byte LRAT | 19.20 / 16836 | 18.90 / 16836 | 51.73 / 16836 |

These measurements predate the block reader. The new executable is 184328 bytes.
It feeds each certificate block to `Blocks` and, in digest mode, also to SHA-256. Both modes
continue to EOF even after an empty clause. Digest mode adds 156 output bytes.
Neither mode reopens either path.

## Planted bugs

`tests/mutants/patches/` has 37 small changes to the code, each of which makes the code wrong: a `scan` that calls a clause unit
when two literals are open, a `follows` that says `Ok` when the hints run out, a RAT scan that skips the first clause, an
`add_rat` that still promises entailment, a DIMACS reader that swaps the sign, lets a comment swallow the lines behind it,
ignores the clause count or lets a stray carriage return through, a binary number that shifts too far, a `main` that exits with
0 on a refusal, stops at a short read, prints a verdict behind the reason of a refusal or says 0 after a short write, and
others. The six digest changes take any word of eight bytes for the option, hash the wrong file, take only the first 65536 bytes, omit the last 64 bytes of each read,
ignore the flag or put the verdict first. Each build must stop at an open goal or a written proof that no longer
fits. The latter is weaker evidence, since a harmless edit can also break a proof. `tests/mutants/lemmas.sh`
does the same to six definitions of the specification.

    UNSATCERT_WORKSPACE=DIR tests/mutants/proved.sh      # DIR as above

## Layout

- `checker/` -- the library: `src/lib.rt` (the checker and `verify`), `src/dimacs.rt`, `src/lrat.rt`, `src/tests.rt`, `specs/`,
  `proofs/`. `BUILD.bazel` in the root names it `//:unsatcert`.
- `checker/check/` -- lets the AnTT checker see the specs and lemmas alone, in a second, with no Rattle compiler. Its
  `unsatcert/types.antt` is written by hand: it stands in for the types that the compiler generates from `src/`. The
  proved build does not read it.
- `example/` -- `follows_from`, a small use of `check` with a theorem of its own.
- `cli/` -- the command-line program, a `main` around the block reader, with `specs/` and `proofs/` of its own.
- `tests/` -- as above.

## Related work

`ozanerdem/sattle` has a proved RUP checker in Rattle (read by us at commit `31d99a2`, not rebuilt): its certificate is a
list of clauses without ids or hints. This library checks LRAT, the format with ids, hints and deletions that solvers
such as CaDiCaL write.

Verified LRAT checkers exist outside Rattle: the one in ACL2's community books (`projects/sat/lrat`), `lrat_isa` in Isabelle,
`cake_lpr` in CakeML, whose format extends LRAT, and the one behind Lean's `bv_decide`.

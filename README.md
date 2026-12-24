# unsatcert

A checker for LRAT unsatisfiability certificates, written in Rattle and proved against a specification written in AnTT.
Give it a CNF formula and an LRAT file from a SAT solver; if it accepts, the formula has no satisfying assignment, and
for the library that is a theorem about the code and not a test result.

[![proved build](https://github.com/BackendCat/unsatcert/actions/workflows/proved.yml/badge.svg)](https://github.com/BackendCat/unsatcert/actions/workflows/proved.yml)

## What is proved

If `check(formula, steps)` returns `true`, the formula has no satisfying assignment. This holds for every formula and every
list of steps, with no precondition on ids, hints, variables or clauses. The clause is
`result ≡ true → specs.Unsatisfiable formula`, in `checker/src/lib.rt`.

A caller that does not want the whole certificate in memory, such as the command-line program, uses `Checker` step by step:
if `Checker::is_refuted()` returns `true`, the formula that was given to `Checker::new` has no satisfying assignment,
whatever calls to `add` and `remove` came in between. That rests on the clauses of its four functions:

- `new`: the checker, seen from a contract, is the formula it was given (`ensures { result ≡ formula }`).
- `add` and `remove`: neither changes that formula (`ensures unchanged`, `ensures { self.new ≡ self.old }`).
- `is_refuted`: `result ≡ true → specs.Unsatisfiable self.now`.

"No satisfying assignment" is `Unsatisfiable` in `checker/specs/Lib.antt`: every assignment of the natural numbers to
truth values makes some clause false. To know what is claimed, read that file down to `Unsatisfiable` and these clauses.
The rest of `checker/specs/Lib.antt` and `checker/proofs/` are what the proofs are made of.

One more promise, from a clause and not from tests: `add` returning `Ok` means that the clause is entailed by the formula
(`ensures derived`).

Two programs build on it. `follows_from` in `example/src/lib.rt` answers whether a literal follows from some clauses, and
its clause says so: `result ≡ true → Entails premises [ conclusion ]`. The command-line program's `lrat::replay` returns `Ok`
only if the checker's formula is unsatisfiable.

The proved build of `checker/`, `example/` and `cli/` passes with no axiom, no `unproved` module and no `partial`
function; `checker/` and `example/` are `#![total]`. `cli/` is proved safe as a program, with `main` and its two printing
helpers, `print` and `give_up`, marked `#[unconfined]` because they read files and write.

## What is not proved or covered

- **The readers.** The theorem is about the `Vec<Clause>` that `new` receives. The DIMACS and LRAT readers in `cli/` are
  proved safe, not correct: a reader that adds a clause, or loses or changes a literal, could make a satisfiable file look
  refuted. They are tested, not proved. The DIMACS reader refuses what it does not know instead of skipping it: only a
  line that starts with `c` is a comment, and a form feed or a carriage return that ends no line is not a blank. The LRAT
  reader is more lenient about line breaks than the reference model of the tests: it lets a step span lines. That is
  harmless, because `replay` is proved for any bytes.
- **The file.** If the solver solved another formula than the one you check, the verdict is about yours.
- **Completeness.** A rejection means that this certificate was not accepted. It does not mean that the formula is
  satisfiable. A checker that rejects everything meets every clause above. What we offer is evidence: see the tests below.
- **RAT steps.** Only unit-propagation (RUP) steps are accepted. A negative hint, which marks a RAT step, is rejected.
  CaDiCaL's `--factor=1` proofs contain such steps. Binary LRAT is not read. The program is tested with CaDiCaL's output;
  drat-trim's example files use RAT steps and are refused (one of them for a variable that its formula lacks).
- **What comes after the empty clause.** The verdict comes as soon as the empty clause is derived. The rest of the
  certificate is not looked at, and neither is any of it if the formula itself has an empty clause.
- **Deletion.** Covered: deleting any clause at any time keeps the theorem. Whether a deletion made sense is not checked.
- **Resources.** The checker takes 16 bytes for each variable number up to the largest one in the formula, used or not, and
  one slot for each skipped id, at most 2^24 of them in one step. So a small file can use up memory: 43 bytes that name
  variable 100000000 take 1.5 GB. The largest variable that the program reads, 2147483647, would take 32 GiB. Running out of
  memory or stack is an abort and not a verdict.
- **The trusted base.** The theorem holds if these are right: `checker/specs/Lib.antt` and the clauses above; the AnTT
  checker with its native extension `nat`; Rattle's front end (the translation of source to its intermediate form is not
  verified), its logic and library contracts; the compiler executable, which is not itself verified; the model of x86
  and Linux; Bazel and its rules. For the command-line program also its two readers and `main`. Upstream calls Rattle a
  research preview and says that it is not security audited. Its `rattle/docs/THREAT_MODEL.md` says of the front end: "The
  front end's correctness is best effort, and it silently miscompiles some programs, for example by picking a different
  method than you would expect. These programs can still be verified, since the proof describes the MIR that the front end
  produced rather than the source as you read it."

## Build and run

There is no prebuilt compiler to download. You need the Rattle compiler built from source at the pinned upstream commit
`3237c1496bb7566637d2bacf51c67d8c984d4e56` of https://github.com/anthropics/rattle. Upstream's instructions are in its
`rattle/README.md` ("Building from source"); it quotes four to six hours on 12 cores with 32 GiB of memory. It took us
3 h 15 min on 8 vCPUs. The executable we got has sha256
`f33002fbf311d44a0c1d4df229dbcbed5bdb06e401a992fb12f615fdc35747e0`.

Besides it: x86-64 Linux with AVX2, about 16 GiB of memory and 10 GB of disk for a proved build, gcc, and Bazelisk
installed as `bazel` (the repository pins Bazel 9.3.1 in `.bazelversion`).

From a fresh clone, point two untracked links at your checkout of upstream (`UPSTREAM` is its root; the compiler is
`UPSTREAM/rattle/build/rattle`):

    mkdir .cache
    ln -s UPSTREAM/rattle .cache/rattle      # MODULE.bazel overrides the module `rattle` with this path
    ln -s UPSTREAM .cache/upstream           # for the AnTT-only checks
    # optional: Bazel options such as --jobs and memory, read from .cache/toolchain.bazelrc if the file exists

Then:

    bazel build //checker:unsatcert //example:example //cli:unsatcert_cli   # the proofs; the first build also checks Rattle's library
    bazel test //checker:unsatcert_test //example:example_test              # 28 #[test] functions, themselves proved safe
    bazel-bin/cli/unsatcert_cli formula.cnf certificate.lrat

On our machine the library proofs took 206 s the first time and the three crates 2 to 4 s each after that.

The program prints `s VERIFIED` and exits 0, or `s NOT VERIFIED: reason` and exits 1. It exits 2, with a message on standard
error and no verdict, if it cannot read a file, if the formula is not DIMACS text, or if it cannot write the verdict.
It reads LRAT text and DIMACS text. The `p cnf V C` line must agree with the body: C clauses, no variable above V. Neither
count may be above 2147483647, the limit of solvers for a variable. The `%` line that ends SATLIB's files is refused, as
CaDiCaL refuses it: remove it and what follows.

### Use the library

In a workspace with this repository's `.bazelrc` options, and in `MODULE.bazel` beside the same two lines for `rattle`:

    bazel_dep(name = "unsatcert")
    local_path_override(module_name = "unsatcert", path = "PATH/TO/unsatcert")

The crate then has `deps = ["@unsatcert//checker:unsatcert", "@rattle//library/std"]`, and after
`use unsatcert::{Literal, Step, check};` calls `check`:

```rattle
let x = Literal { variable: 1, negated: false };
let not_x = Literal { variable: 1, negated: true };
let empty_clause = Step::Add { id: 3, clause: vec![], hints: vec![1, 2] };
assert!(check(vec![vec![x], vec![not_x]], vec![empty_clause]));
```

### A certificate from CaDiCaL

    cadical --lrat --no-binary -q formula.cnf certificate.lrat      # exit code 20: unsatisfiable
    bazel-bin/cli/unsatcert_cli formula.cnf certificate.lrat

CaDiCaL writes binary LRAT by default, so `--no-binary` is needed. We used CaDiCaL 3.1.1, commit
`601d873c26b9061c6f35a5a39d59a18ed175010e`. Leave `--factor=1` off.

### Speed

Wall time, median of 21 runs, and the memory peak, on an Intel Core Ultra 9 285H, Linux 7.3.5; `lrat-check` is the C checker
from drat-trim at `2e3b2dc`, built with `gcc -O2`. Certificates are CaDiCaL's, made by
`tests/certificates/regenerate.sh --large`.

| Certificate | Size | `unsatcert_cli` | `lrat-check` |
|---|---|---|---|
| pigeonhole 8 | 5.7 MB | 0.026 s, 15 MB | 0.073 s, 34 MB |
| random 3-SAT, 250 variables, seed 7 | 13.9 MB | 0.074 s, 18 MB | 0.145 s, 35 MB |
| random 3-SAT, 250 variables, seed 1 | 22.0 MB | 0.095 s, 27 MB | 0.222 s, 35 MB |

Both tools do the same forward replay up to the empty clause, and `lrat-check` also supports RAT steps. The difference is not
a claim about the algorithm.

## Tests

`tests/run.sh` runs the proved build and its tests, the AnTT check, both sets of planted bugs, the model and the program on
the hand-written certificates, the program's refusals, and the comparison with `lrat-check` and CaDiCaL described below. A
step whose tool is not named in the environment is skipped, and the large certificates are skipped unless
`regenerate.sh --large` has made them. A run that skipped something exits 3 and says in how many steps (`--allow-skips` makes
that 0). For the whole of it:

    (cd UPSTREAM/antt && cargo build --release -p antt)          # the AnTT checker
    (cd UPSTREAM/rattle && bazel build --output_groups=code //library/{core,os,access,heap,global,alloc,std})
                                                                 # the library's interfaces, for a build without proofs
    tests/certificates/regenerate.sh [--large]                   # builds CaDiCaL and lrat-check, makes the certificates
    tests/program/build.sh                                       # the program without proofs, into .cache/unsatcert_cli

    ANTT_CHECK="UPSTREAM/antt/target/release/antt check" UNSATCERT_WORKSPACE=DIR \
      UNSATCERT_PROGRAM=$PWD/.cache/unsatcert_cli tests/run.sh

`UNSATCERT_PROGRAM` can also name the proved build's executable. `DIR` is a Bazel workspace whose `MODULE.bazel` depends on
this module (`bazel_dep(name = "unsatcert")` with a `local_path_override` to this folder, and the same for `rattle`), so that
Rattle's library proofs are checked once and not for each planted bug. `BUILD_COMMAND` replaces `bazel` there. The scripts
need `tsx`, git, make and a C and C++ compiler. `tests/check.sh` and `tests/mutants/` also run alone.

- 28 `#[test]` functions in Rattle: accepting and rejecting certificates through `check` and through `Checker`, one per
  rejection reason, and two for the example.
- 30 hand-written certificates in `tests/certificates/small/`, each with its exact verdict and reason, run on a
  reference model written in TypeScript (`tests/model/`) and on the compiled program.
- What the program says and how it exits when it refuses a formula or cannot write (`tests/program/`).
- 6 CaDiCaL certificates and 156 corrupted copies (a hint dropped or swapped, a literal flipped, an id repeated,
  a truncation, a clause replaced by a tautology): the program and the model agree on all 162. They reject 132 of the
  copies. The other 24 are accepted, by `lrat-check` too (a corruption does not always break a proof), and CaDiCaL finds the
  formula of every accepted file unsatisfiable. In 19 copies the change makes the formula satisfiable; all 19 are rejected.
- The same for the large certificates and their copies, if they are there. The program, the model and `lrat-check` accept all
  the originals, small and large, and CaDiCaL finds their formulas unsatisfiable.

`lrat-check` alone would be weak evidence. At that commit it does not refuse a step whose hints end without a conflict: for the
satisfiable formula `p cnf 1 1`, `1 0` and the one step `2 0 1 0` it prints `c VERIFIED`. So the run asks CaDiCaL as well.

Passing these shows that we accept what CaDiCaL writes by default on these files. It does not prove that every valid
certificate is accepted.

### Planted bugs

`tests/mutants/patches/` has 9 small changes to the code, each of which makes the code wrong: a `scan` that calls a clause
unit when two literals are open, a `follows` that says `Ok` when the hints run out, an `is_false` that ignores the stamp, a `new`
that sets `refuted` for every formula, and five more. The proved build must fail on each, and it does: 5 stop at an open
goal, and 4 because the proof written by hand no longer fits. The second kind is weaker evidence, since a harmless edit
can also break a proof.

    UNSATCERT_WORKSPACE=DIR tests/mutants/proved.sh      # DIR as above

## Layout

- `checker/` -- the library: `src/lib.rt`, `src/tests.rt`, `specs/Lib.antt`, `proofs/`.
- `checker/check/` -- lets the AnTT checker see the specs and lemmas alone, in a second, with no Rattle compiler. Its
  `unsatcert/types.antt` is written by hand: it stands in for the types that the compiler generates from `src/lib.rt`. The
  proved build does not read it.
- `example/` -- `follows_from`, a small use of `check` with a theorem of its own.
- `cli/` -- the command-line program with the DIMACS and LRAT readers.
- `tests/` -- as above.

## Related work

`ozanerdem/sattle` has a proved RUP checker in Rattle (read by us at commit `31d99a2`, not rebuilt): its certificate is a
list of clauses without ids or hints. This library checks LRAT, the format with ids, hints and deletions that solvers
such as CaDiCaL write.

Verified LRAT checkers exist outside Rattle: the one in ACL2's community books (`projects/sat/lrat`), `lrat_isa` in Isabelle,
`cake_lpr` in CakeML, whose format extends LRAT, and the one behind Lean's `bv_decide`.

## Licence

MIT, see `LICENSE`.

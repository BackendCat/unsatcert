# unsatcert: calls, clauses and names for proofs

Every public item with its types and clauses, and what a caller proves on top of them. The clauses are the ones in
`checker/src/lib.rt`, `checker/src/lrat.rt` and `checker/src/dimacs.rt`; the definitions they use are in `checker/specs/`.

## Build the library example

You need Rattle at commit `3237c1496bb7566637d2bacf51c67d8c984d4e56`: [rattle-prebuilt](https://github.com/BackendCat/rattle-prebuilt) has it built, unofficially, or [build it](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/README.md#building-from-source), which its README gives four to six hours on 12 cores, with 32 GiB of memory. You also need an x86-64-v3 processor and [Bazelisk](https://bazel.build/install/bazelisk) as `bazel`.

Then make a folder with six files. `.bazelversion` and `.bazelrc` are copies of the ones in this repository, and `src/main.rt` is the [example above the table](../README.md#library). `MODULE.bazel` names both dependencies:

```starlark
bazel_dep(name = "unsatcert")
git_override(
    module_name = "unsatcert",
    remote = "https://github.com/BackendCat/unsatcert.git",
    tag = "v0.4.0",
)

bazel_dep(name = "rattle")
local_path_override(
    module_name = "rattle",
    # the rattle/ folder in the checkout
    path = "/path/to/rattle/rattle",
)
```

Start `proofs/Lib.antt` with the [first two lines of the example](../example/proofs/Lib.antt#L1-L2).
Add this third line to set the default tactic.

```antt
pub from Rattle.core.specs.Lemmas.Auto use auto as default_tactic
```

`BUILD.bazel` describes the program:

```starlark
load(
    "@rattle//bazel:rules.bzl",
    "rattle_binary",
)

rattle_binary(
    name = "program",
    deps = [
        "@unsatcert//:unsatcert",
        "@rattle//library/std",
    ],
)
```

`bazel run //:program` proves, compiles and runs it. The first run also checks Rattle's library: minutes, up to 14 GiB.

## From files

| Call | Types | Clauses |
|---|---|---|
| `verify(formula, certificate)` | `(&[u8], &[u8]) -> Result<(), Refusal>` | `result ≡ Ok tt → UnsatisfiableText formula.now` |
| `Blocks::new(formula)` | `(&[u8]) -> Blocks` | `result.bad = None` implies that the bytes describe the stored formula |
| `push(bytes)` | `(&mut Blocks, &[u8])` | Keeps the formula. Once an error is recorded, some error remains. Its identity is covered by [compatibility tests](stable.md) only. |
| `finish()` | `(Blocks) -> Result<(), Refusal>` | `Ok` implies no prior error and unsatisfiability of the stored formula. |
| `read_dimacs(bytes)` | `&[u8] -> Result<Formula, NotDimacs>` | `(formula : specs.Formula) → result ≡ Ok formula → Dimacs bytes.now formula` |
| `read_lrat(bytes)` | `&[u8] -> Result<Vec<Step>, NotLrat>` | none: it returns, and does not panic |

`Dimacs text formula` says that the bytes `text` describe `formula`, and `UnsatisfiableText text` that they describe one which
no assignment satisfies. Both are in `Rattle.unsatcert.specs.Dimacs`, which begins with an example. A text describes one
formula at most; that is proved in `checker/proofs/Claim.antt`.

`verify` reads and replays one step after another and stops at the empty clause, so what comes behind it may be anything.
Use `Blocks::new` for certificate input in pieces. Call `push` for each piece in order, then `finish` once.
A number, deletion, clause or comment may cross any boundary. The CLI also reads to EOF for the digest.
`read_lrat` reads to the end. A certificate that begins with the byte `a` or `d` is binary, and any other is text. A binary one
is a list of `a` id literals 0 hints 0 and `d` ids 0, and each number `x` is LEB128 of `2|x| + (x < 0)`.

`Refusal` is `Formula(NotDimacs)`, `Certificate(NotLrat)` or `Proof(Failure)`. `NotLrat { offset }` is the byte of the certificate
where reading stopped.

The certificate readers take more than solvers write, and no guarantee needs them to be strict. In text, a comment may stand
wherever a number may, a step may span lines, and `2 d99 0` is a deletion. In binary, the byte 01, a zero with the sign bit, is
0 too, and a number takes nine bytes at most. The literal -2147483648 is read as "not x2147483648", although a formula's file
cannot name that variable.

`NotDimacs` says what is wrong:

| `NotDimacs` | Cause |
|---|---|
| `StrayReturn` | a carriage return without a line feed behind it, in a comment too |
| `NoHeader` | the first line that is not a comment is not `p cnf VARIABLES CLAUSES` |
| `CountTooLarge` | a count in the header is above 2147483647 |
| `WrongClauseCount` | the header gives another number of clauses |
| `VariableAboveHeader` | a variable is above the header's number of variables |
| `OpenClause` | the last clause does not end in 0 |
| `NotALiteral` | a word after the header is not a number; a comment needs a line of its own |
| `PercentLine` | a `%`, as at the end of SATLIB files |

## From values

`Literal { variable: u32, negated: bool }` can be written out. `Literal::from_dimacs(number: i32) -> Option<Literal>` takes `3`
for x3 and `-3` for "not x3", and gives `None` for 0 only. Its clauses are `result ≡ None → number ≡ pos 0` and
`(l : types.Literal) → result ≡ Some l → number ≡ specs.dimacs_number l`. A `Clause` is a `Vec<Literal>`, and a `Formula` a `Vec<Clause>`.

| Call | Types | Clauses |
|---|---|---|
| `replay(formula, steps)` | `(Formula, Vec<Step>) -> Result<(), Failure>` | `result ≡ Ok tt → specs.Unsatisfiable formula` |
| `check(formula, steps)` | `(Formula, Vec<Step>) -> bool` | `result ≡ true → specs.Unsatisfiable formula` |
| `Checker::new(formula)` | `Formula -> Checker` | `result ≡ record { formula = formula; implied = true }` |
| `add(id, clause, hints)` | `(&mut self, usize, Clause, &[usize]) -> Result<(), Rejection>` | `self.new ≡ self.old`; `result ≡ Ok tt → self.old.implied ≡ true → specs.Entails self.old.formula clause` |
| `add_rat(id, clause, hints, resolvents)` | `(&mut self, usize, Clause, &[usize], &[Resolvent]) -> Result<(), Rejection>` | `self.new.formula ≡ self.old.formula`; `self.new.implied ≡ true → self.old.implied ≡ true`; `result ≡ Ok tt → self.new.implied ≡ true → specs.Entails self.old.formula clause` |
| `remove(id)` | `(&mut self, usize)` | `self.new ≡ self.old` |
| `is_refuted()` | `&self -> bool` | `result ≡ true → specs.Unsatisfiable self.now.formula` |

A contract sees a `Checker` as a `Replay`: the formula it was given, and `implied`, whether each clause accepted so far follows
from that formula. `implied` starts as true. A program that never calls `add_rat` can therefore rely on `Entails` for each clause
that `add` accepts. `is_refuted` means the same in both cases. If `implied` is false, nothing is said: the clauses may still
follow. In fact only a RAT step that `add_rat` accepts ends `implied`, but its clauses do not promise that. By them, a call that
returns `Err` may end it too, so a proof cannot use `implied` behind any call of `add_rat`.
That a step which is not accepted leaves its id free is tested (`accepts_a_step_again_under_the_id_of_a_rejected_one`), not
proved. Every call returns and none panics, whatever the arguments.

The first clauses of a formula have the ids 1, 2 and so on, in order. A step takes an id above every id used before, at most
2^24 above the next one. It may name new variables, at most 2^24 above the next one, which is the first above all in the formula
and in the accepted steps. Steps that were not accepted do not count, and neither does the order of literals. The hints are ids of
stored clauses, in the order of propagation: each must have all its literals false but one, or all of them false (the
conflict). Hints after the conflict are not looked at. A clause with a literal and its negation needs no hints.

`add_rat` first does what `add` does. If the hints end without a conflict, it tries a RAT step on the first literal of the
clause: for each stored clause with the negation of that literal, it joins the two without that negation and propagates again,
starting from what `hints` gave, through the hints that `resolvents` has for this clause. Each has to end in a conflict.
`Resolvent { clause: usize, hints: Vec<usize> }` names a stored clause and its hints. A clause that needs no hints of its own can
be left out. The first `Resolvent` for a clause counts and later ones for it are not looked at, so the order of `resolvents`
matters only if a clause is there twice.

`replay` goes through the steps in order, with `add_rat` for each `Step::Add`. It returns `Ok(())` as soon as the empty clause is
derived, and does not look at later steps. `Step::Remove(id)` forgets a clause and counts as a step. An id that is not stored is
ignored.

## Why a step fails

`Rejection` is what `add` and `add_rat` return, and `Failure::Rejected { step, id, reason }` is what `replay` returns, with `step`
counting from 0 in `steps` and `id` from the step itself. All of them print with `{}`.

| `Rejection` | Printed as | Cause |
|---|---|---|
| `IdNotIncreasing` | a clause id does not increase | `id` is not above every id used |
| `TooManySkippedIds` | a step skips too many ids | `id` is more than 2^24 above the next one, or the checker has propagated 2^64 - 2 times |
| `TooManySkippedVariables` | a step skips too many variables | a variable more than 2^24 above the next one |
| `UnknownHint { hint }` | the hint 7 names no stored clause | a hint 0, a removed id, an id not yet added |
| `HintNotUnit { hint }` | the hint 7 is not unit | the hinted clause has two literals that are not false |
| `NoConflict` | the hints end without a conflict | the hints ran out; from `add_rat`, only for the empty clause |
| `ResolventNotRefuted { clause }` | the hints end without a conflict, and the resolvent with clause 7 is not refuted | the hints ran out, and the step is no RAT step either, because of this stored clause |

`Failure::NoEmptyClause` is printed as "the certificate ends without the empty clause".

A hint too few in a certificate without RAT steps mostly shows as `ResolventNotRefuted`, since nothing in LRAT marks a RAT step.

## Prove your own function

[`example/`](../example/src/lib.rt) has `follows_from`, a function built on `check`. Its file begins with the line
`ghost { from Rattle.unsatcert.specs use Entails };`, and its clause is
`ensures { result ≡ true → Entails premises [ conclusion ] }`. The proofs folder of the same crate:

```antt
from RattleGenerated.Prelude use ThisTarget
mod proofs ⦃this_target : ThisTarget⦄ where

from Rattle.core.specs.Lemmas.Auto use auto
from Rattle.example.crate.needs use follows_from-returns-goal
from Rattle.unsatcert.specs use Assignment, Formula, formula_holds
from Rattle.unsatcert.specs.Dimacs use Dimacs, UnsatisfiableText
from Rattle.unsatcert.specs.Lemmas use holds_append
from RattleGenerated.Prelude use [], ◌∷◌
from std.Path use ap

pub ruleset default_tactic = (auto)

pub follows_from-returns {𝓁} : follows_from-returns-goal {𝓁}
follows_from-returns known accepted a sat =
  grind_qf (known.push.ensures.value, known.vec!from_array.ensures.value, known.check.ensures.value accepted a,
    ap (formula_holds a) known.push.ensures.value, holds_append a known.args.premises [ known.vec!from_array.result ])
```

- Name a definition of the specification with `from Rattle.unsatcert.specs use ...`, inside `ghost { }` in a `.rt` file. Messages
  print it as `specs.Entails`, but in your crate `specs` is your own module.
- The build tells you each goal that `default_tactic` leaves open, with the line to put in `proofs/` to answer it. The
  answer here is named `follows_from-returns`, after the function and the goal `returns`, and takes the facts of the
  function's body as `known.<name>`.
- `holds_append a one two` is `formula_holds a (one ++ two) ≡ (formula_holds a one && formula_holds a two)`: it is the step
  from "the formula you built is refuted" to "its parts are". `Rattle.unsatcert.specs.Lemmas` has no other lemma.
- No clause of the library promises that a certificate is accepted, so `ensures { result ≡ true }` for a certificate that you
  hold cannot be proved. Test it, or prove only the direction that the clauses give.

## First mistakes

- A `Step::Add` without `resolvents` does not compile. Write `resolvents: vec![]` for a step that is no RAT step.
- A hint 0 or one that counts from 0 gives `the hint 0 names no stored clause`, since the ids start at 1.
- In a clause, `self.now` of a `Checker` is a record since 0.2.0: write `self.now.formula` where 0.1 had `self.now`.

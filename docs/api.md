# unsatcert: calls, clauses and names for proofs

Every public item with its types and clauses, and what a caller proves on top of them. The clauses are the ones in
`checker/src/lib.rt`; the definitions they use are in `checker/specs/Lib.antt`.

## The calls

`Literal { variable: u32, negated: bool }` has no constructor: write the fields. A `Clause` is a `Vec<Literal>`.

| Call | Types | Clauses |
|---|---|---|
| `replay(formula, steps)` | `(Vec<Clause>, Vec<Step>) -> Result<(), Failure>` | `result ≡ Ok tt → specs.Unsatisfiable formula` |
| `check(formula, steps)` | `(Vec<Clause>, Vec<Step>) -> bool` | `result ≡ true → specs.Unsatisfiable formula` |
| `Checker::new(formula)` | `Vec<Clause> -> Checker` | `result ≡ formula` |
| `add(id, clause, hints)` | `(&mut self, usize, Clause, &[usize]) -> Result<(), Rejection>` | `self.new ≡ self.old`; `result ≡ Ok tt → specs.Entails self.old clause` |
| `remove(id)` | `(&mut self, usize)` | `self.new ≡ self.old` |
| `is_refuted()` | `&self -> bool` | `result ≡ true → specs.Unsatisfiable self.now` |

A contract sees a `Checker` as the formula it was given. So `self.new ≡ self.old` says that the formula does not change, and
says nothing of the ids: a rejected `add` leaves its id free, and that is tested (`accepts_a_step_again_under_the_id_of_a_rejected_one`), not
proved. Every call returns and none panics, whatever the arguments.

The first clauses of a formula have the ids 1, 2 and so on, in order. `add` takes an id above every id used before, at most
2^24 above the next one. The hints are ids of stored clauses, in the order of propagation: each must have all its literals
false but one, or all of them false (the conflict). Hints after the conflict are not looked at.

`replay` goes through the steps in order. It returns `Ok(())` as soon as the empty clause is derived, and does not look at
later steps. `Step::Remove(id)` forgets a clause and counts as a step. An id that is not stored is ignored.

## Why a step fails

`Rejection` is what `add` returns, and `Failure::Rejected { step, reason }` is what `replay` returns, with `step` counting
from 0 in `steps`. Both print with `{}`.

| `Rejection` | Printed as | Cause |
|---|---|---|
| `IdNotIncreasing` | a clause id does not increase | `id` is not above every id used |
| `TooManySkippedIds` | a step skips too many ids | `id` is more than 2^24 above the next one, or the checker has taken 2^64 - 1 steps |
| `UnknownVariable` | a clause names a variable that the formula lacks | a variable above the largest in the formula |
| `UnknownHint` | a hint names no stored clause | a hint 0, a removed id, an id not yet added |
| `HintNotUnit` | a hint clause is not unit | the hinted clause has two literals that are not false |
| `NoConflict` | the hints end without a conflict | the hints ran out |

`Failure::NoEmptyClause` is printed as "the certificate ends without the empty clause". The variants carry no
hint, so `UnknownHint` does not say which one: count the hints of the step named by `step`.

## Prove your own function

[`example/`](../example/src/lib.rt) has `follows_from`, a function built on `check`. Its file begins with the line
`ghost { from Rattle.unsatcert.specs use Entails };`, and its clause is
`ensures { result ≡ true → Entails premises [ conclusion ] }`. The proofs folder of the same crate:

```antt
from RattleGenerated.Prelude use ThisTarget
mod proofs ⦃this_target : ThisTarget⦄ where

from Rattle.core.specs.Lemmas.Auto use auto
from Rattle.example.crate.needs use follows_from-returns-goal
from Rattle.unsatcert.specs use formula_holds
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

## Mistakes that the compiler reports

- For the label `@unsatcert//:unsatcert`: ``ERROR: Skipping '@unsatcert//:unsatcert': no such package '@@unsatcert+//':
  BUILD file not found in directory '' of external repository @@unsatcert+.`` The label is `@unsatcert//checker:unsatcert`.
- `` `Rejection` doesn't implement `Display` `` is from 0.1.0. From 0.1.1 it does, as does `Failure`.
- A hint 0 or one that counts from 0 gives `a hint names no stored clause`, since the ids start at 1.
- Retrying `add` with the same id after a rejection gave `a clause id does not increase` in 0.1.0. It is accepted from 0.1.1.

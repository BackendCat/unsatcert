# Changelog

## 0.1.1

- New `replay(formula, steps) -> Result<(), Failure>`: like `check`, and on failure it says which step (counting from 0) was
  not accepted and why, or that none derived the empty clause. `check` is unchanged and now calls it.
- `Rejection` and the new `Failure` print with `{}`, and each variant of `Rejection` has a doc comment.
- A rejected `Checker::add` no longer uses up its id: the same id can be tried again. Each call now records its values under a
  stamp of its own, not under the id. After 2^64 - 1 calls `add` rejects every step with `TooManySkippedIds`.
- New lemma `holds_append` in `Rattle.unsatcert.specs.Lemmas`, and the proof of `follows_from` in `example/` shrank to use it.
- New `docs/api.md` with every call, its clauses and the first mistakes. New example `example/refute`, the program of the README.
- The README follows the layout of the README standard. Added `CONTRIBUTING.md` and `SECURITY.md`.
- Planted bugs: 10 patches. Four were rewritten for the new `add` and `replay`, and one is new.

The speed numbers in `docs/verification.md` are those of 0.1.0 and are to be measured again.

## 0.1.0

First public version.

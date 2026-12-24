# unsatcert

Check that a SAT solver was right to answer "unsatisfiable". unsatcert is a Rattle library and a command-line program that
replay the solver's LRAT certificate against the CNF formula. The library is proved: if `check` returns `true`, the formula
has no satisfying assignment.

Here `x` and `not x` are two clauses, and the certificate derives the empty clause from them:

```rattle
let x = Literal { variable: 1, negated: false };
let not_x = Literal { variable: 1, negated: true };
let empty_clause = Step::Add { id: 3, clause: vec![], hints: vec![1, 2] };
assert!(check(vec![vec![x], vec![not_x]], vec![empty_clause]));
```

## Usage

### From your own crate

unsatcert is a Bazel module, fetched from GitHub. Rattle itself is a local checkout with its compiler built (see
[Building and testing](#building-and-testing)), and the path names the `rattle/` folder in it. In `MODULE.bazel`:

```python
bazel_dep(name = "rattle")
local_path_override(module_name = "rattle", path = "/path/to/rattle/rattle")

bazel_dep(name = "unsatcert")
archive_override(
    module_name = "unsatcert",
    strip_prefix = "unsatcert-0.1.0",
    urls = ["https://github.com/BackendCat/unsatcert/archive/refs/tags/v0.1.0.tar.gz"],
)
```

In `BUILD.bazel`:

```python
load("@rattle//bazel:rules.bzl", "rattle_binary")

rattle_binary(
    name = "program",
    deps = [
        "@unsatcert//checker:unsatcert",
        "@rattle//library/std",
    ],
)
```

Copy `.bazelversion` and `.bazelrc` from this repository. The code above needs `use unsatcert::{Literal, Step, check};` and goes
into the `main` of `src/main.rt`, marked `#[unconfined]`. `bazel run //:program` proves it, compiles it and runs it.

### From the command line

```sh
cadical --lrat --no-binary -q formula.cnf certificate.lrat
bazel-bin/cli/unsatcert_cli formula.cnf certificate.lrat
```

It prints `s VERIFIED` and exits with 0, or `s NOT VERIFIED: reason` and 1. If it cannot read its input or write the verdict, it
exits with 2. A 22 MB certificate takes 0.095 s and 27 MB of memory, where the C checker `lrat-check` takes 0.222 s and 35 MB
([measurements](docs/verification.md#speed)).

## API

| Item | |
|---|---|
| `check(formula, steps)` | replays a whole certificate and returns whether it refutes the formula |
| `Checker::new(formula)` | starts a replay, for certificates that you read piece by piece; clauses get the ids 1, 2 and so on |
| `Checker::add(id, clause, &hints)` | derives a clause by unit propagation over the hinted ones, or returns a `Rejection` |
| `Checker::remove(id)` | forgets a clause |
| `Checker::is_refuted()` | whether the empty clause was derived |
| `Literal { variable, negated }` | a literal; a `Clause` is a `Vec<Literal>` |
| `Step::Add { id, clause, hints }`, `Step::Remove(id)` | the steps that `check` takes |

[`example/`](example/src/lib.rt) builds on `check`: `follows_from` tells whether a literal follows from some clauses, and has a
proof of its own.

## Guarantees

The compiler proves the following in every proved build:

- If `check` returns `true`, every assignment of the variables makes some clause of the formula false. This holds for any
  formula and any steps, however malformed.
- If `is_refuted` returns `true`, the same holds for the formula given to `Checker::new`, whatever was added and removed since.
- If `add` returns `Ok`, the added clause follows from the formula.
- Clauses can be removed at any time without affecting any of this.
- Every call to the library returns, and none panics.
- The program's replay accepts a certificate, whatever its bytes, only if the formula it is given is unsatisfiable.

The program's DIMACS and LRAT readers are proved safe, but that they read a file correctly is tested and not proved. The tests
also compare the program with a reference model on CaDiCaL's certificates and 156 corrupted copies, and CaDiCaL confirms that
every accepted formula is unsatisfiable. Details and how to re-check: [docs/verification.md](docs/verification.md).

## Limitations

- RAT steps are rejected, so leave CaDiCaL's `--factor=1` off. Binary LRAT is not read, which is why `--no-binary` is there.
- A rejection means that this certificate was not accepted. The formula may still be unsatisfiable.
- Memory grows with the largest variable number, at 16 bytes each, and with skipped clause ids. A tiny file that names
  variable 100000000 takes 1.5 GB. Running out of memory or stack aborts without a verdict.
- The `p cnf` line has to match the formula, and the `%` line that ends SATLIB's files has to be removed.
- The proofs rely on Rattle's compiler, a research preview whose front end is not verified.

## Building and testing

The Rattle compiler has to be built from source, at commit `3237c1496bb7566637d2bacf51c67d8c984d4e56` of
https://github.com/anthropics/rattle. That takes three to six hours. Ours has the sha256
`f33002fbf311d44a0c1d4df229dbcbed5bdb06e401a992fb12f615fdc35747e0`. You also need x86-64 Linux with AVX2, gcc, Bazelisk, 16 GiB
of memory and 10 GB of disk.

```sh
mkdir -p .cache && ln -s /path/to/rattle .cache/upstream   # the folder that has rattle/ and antt/
ln -s /path/to/rattle/rattle .cache/rattle
bazel build //checker:unsatcert //example:example //cli:unsatcert_cli
bazel test //checker:unsatcert_test //example:example_test
```

The first proved build also proves Rattle's library and takes a few minutes. `tests/run.sh` runs all other checks.

## License

MIT, see [LICENSE](LICENSE).

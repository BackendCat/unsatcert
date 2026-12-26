# Check a solver reply across two buffers

This caller uses the public unsatcert tag `v0.4.0`. Refusal includes an unfinished hint list. It cannot establish satisfiability. Wait for the transport to finish too. The separate proof imports holds_append to combine two sets of constraints under one assignment. It does not connect the network buffers to a solver.

Start in an empty directory on x86-64 Linux with AVX2. Use Bash, Git, GCC, Python 3, curl,
GNU tar, zstd, sha256sum and Bazelisk installed as `bazel`. The compiler
archive is the unofficial Rattle build used in CI. The root module supplies
all overrides, including those needed by dependencies.

```bash
set -euo pipefail
mkdir -p .cache/upstream src proofs
curl -fsSL https://github.com/BackendCat/rattle-prebuilt/releases/download/rattle-3237c1496/rattle-3237c1496-linux-x86_64.tar.zst -o .cache/compiler.tar.zst
echo 'b731d6d0c3fdf9127c165cf757b36b632e22212b0be28afb4628922cb0bb698f  .cache/compiler.tar.zst' | sha256sum -c -
tar --zstd -xf .cache/compiler.tar.zst -C .cache/upstream
echo .cache > .bazelignore
cat > .bazelversion <<'END'
9.3.1
END
cat > .bazelrc <<'END'
build --incompatible_strict_action_env
build --sandbox_default_allow_network=false
build --keep_going
# This takes your options for Rattle's folder.
try-import %workspace%/.cache/upstream/rattle/user.bazelrc
END
cat > MODULE.bazel <<'END'
module(name = "useunsatcert")
bazel_dep(name = "unsatcert")
git_override(
    module_name = "unsatcert",
    remote = "https://github.com/BackendCat/unsatcert.git",
    tag = "v0.4.0",
)

bazel_dep(name = "rattle")
local_path_override(
    module_name = "rattle",
    path = ".cache/upstream/rattle",
)
END
cat > BUILD.bazel <<'END'
load("@rattle//bazel:rules.bzl", "rattle_binary")

rattle_binary(
    name = "check",
    deps = ["@unsatcert//:unsatcert", "@rattle//library/std"],
)
END
cat > src/main.rt <<'END'
#![targets("x86_64-linux")]

use unsatcert::Blocks;

// Gate a solver result arriving in two network buffers.
fn release_answer(formula: &[u8], first: &[u8], last: &[u8]) -> bool {
    let mut blocks = Blocks::new(formula);
    blocks.push(first);
    blocks.push(last);
    blocks.finish().is_ok()
}

#[unconfined]
fn main() -> u8 {
    let f = b"p cnf 1 2\n1 0\n-1 0\n";
    if !release_answer(f, b"3 0 1", b" 2 0\n") || release_answer(f, b"3 0 1", b"") { return 1; }
    println!("require final hints");
    0
}
END
cat > proofs/Lib.antt <<'END'
from RattleGenerated.Prelude use ThisTarget
mod proofs ⦃this_target : ThisTarget⦄ where
pub from Rattle.core.specs.Lemmas.Auto use auto as default_tactic

from Rattle.unsatcert.specs use Assignment, Formula, formula_holds
from Rattle.unsatcert.specs.Lemmas use holds_append
from std.List use ◌++◌
from std.Bool use ◌&&◌
from std.Path use ◌≡◌, sym

-- Two independent jobs share the base rows.
pub joined-constraints : (a : Assignment) (base left right : Formula)
    → (formula_holds a base && formula_holds a (left ++ right)) ≡ formula_holds a (base ++ (left ++ right))
joined-constraints a base left right = sym (holds_append a base (left ++ right))
END
bazel build //:check
"$PWD/bazel-bin/check"
```

Expect `require final hints` and exit status 0. A nonzero exit means a check or
setup step failed.

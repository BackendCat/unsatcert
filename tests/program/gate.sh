sha256sum -c tools.sha256 >&2 || exit 2
cnf=$(sha256sum formula.cnf) || exit 2
[ "${cnf%% *}" = "$expected" ] || exit 2
rc=0
timeout 60 ./cadical --lrat -q formula.cnf certificate.lrat >solver.log || rc=$?
[ "$rc" -eq 20 ] || exit 2
proof=$(sha256sum certificate.lrat) || exit 2
printf 'c %s  formula\nc %s  certificate\ns VERIFIED\n' "$expected" "${proof%% *}" >wanted || exit 2
timeout 60 ./unsatcert_cli --digest formula.cnf certificate.lrat >actual || exit 2
cmp -s wanted actual || exit 2

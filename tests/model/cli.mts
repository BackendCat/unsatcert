// Usage: tsx tests/model/cli.mts FORMULA.cnf CERTIFICATE.lrat -- prints "accepted" or "rejected: Reason (line N)".
import { readFileSync } from "node:fs";
import { checkFiles } from "./model.mts";

const [formulaPath, certificatePath] = process.argv.slice(2);
const verdict = checkFiles(readFileSync(formulaPath, "utf8"), readFileSync(certificatePath, "utf8"));
console.log(verdict.accepted ? "accepted" : `rejected: ${verdict.reason} (line ${verdict.line})`);
process.exit(verdict.accepted ? 0 : 1);

cd /c/code/other/Builderforce.ai
L=.ci-logs
r(){ echo "$1 exit=$2" >> $L/exits.txt; }
: > $L/exits.txt
(cd clients/vscode && node ../../scripts/ensure-linked-builds.mjs > ../../$L/01-linked.log 2>&1); r 01 $?
(cd clients/vscode && npm run type-check > ../../$L/02-vscode-typecheck.log 2>&1); r 02 $?
(cd clients/vscode && NODE_OPTIONS=--max-old-space-size=6144 npm test > ../../$L/03-vscode-test.log 2>&1); r 03 $?
for p in knowledge-graph-view stage3d agent-world; do
 (cd packages/$p && npm test > ../../$L/05-$p-test.log 2>&1); r 05-$p $?
done
(cd frontend && npm run type-check > ../$L/06-frontend-typecheck.log 2>&1); r 06 $?
(cd frontend && npm test > ../$L/07-frontend-test.log 2>&1); r 07 $?
node scripts/check-tests-unchanged.mjs > $L/08-tests-unchanged.log 2>&1; r 08 $?
echo DONE >> $L/exits.txt

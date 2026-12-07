#!/usr/bin/env bash
# For each unmerged remote branch: noop (merge adds nothing to main), clean (adds changes, no conflict), conflict.
cd "$1"
main_tree=$(git rev-parse origin/main^{tree})
git branch -r --no-merged origin/main | grep -v HEAD | sed 's#^ *origin/##' | while read b; do
  out=$(git merge-tree --write-tree --no-messages origin/main "origin/$b" 2>/dev/null); rc=$?
  tree=$(echo "$out" | head -1)
  if [ $rc -eq 0 ]; then
    if [ "$tree" = "$main_tree" ]; then echo "noop $b"; else echo "clean $b $(git diff --shortstat origin/main $tree | sed 's/ files\? changed/f/;s/ insertions\?(+)/+/;s/ deletions\?(-)/-/')"; fi
  else echo "conflict $b"; fi
done

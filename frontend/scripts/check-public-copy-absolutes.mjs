export { PUBLIC_NAMESPACES, NON_COPY_NAMESPACES } from './lib/copyRule.mjs';
import { checkOne } from './fileRules.mjs';
checkOne('check:public-copy-absolutes');

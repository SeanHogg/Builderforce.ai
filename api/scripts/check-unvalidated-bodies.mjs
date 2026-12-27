import { reportGuard } from '../../scripts/lib/fileRules.mjs';
import { bodyRule, checkFileRules } from './fileRules.mjs';

reportGuard(checkFileRules([bodyRule])[0]);

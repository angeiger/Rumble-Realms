/** Runs before every test file: the tests expect German texts, whatever the machine's language is. */
import { setLocale } from './i18n/index.ts';

setLocale('de');

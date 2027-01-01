import * as config from '../../src/shared/config';
import * as hostResults from '../../src/shared/hostResults';
import * as filters from '../../src/shared/filters';
import * as matcher from '../../src/content/darkrule/matcher';

(globalThis as unknown as { __shared: unknown }).__shared = { config, hostResults, filters, matcher };

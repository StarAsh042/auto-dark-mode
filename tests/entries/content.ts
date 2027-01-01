import * as content from '../../src/content/content';

const w = window as unknown as { __adm: typeof content; __admInit: Promise<void> };
w.__adm = content;
w.__admInit = content.init();

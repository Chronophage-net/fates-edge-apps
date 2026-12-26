import { describe, it, assertEqual } from '../runner.js';
import { boundHarm } from '../../js/features/spellcraft/summoning-rules.js';

describe('bound creatures', () => {
    it('deal their bestiary Harm, up to their Cap', () => {
        assertEqual(boundHarm(2, 2), 1);
        assertEqual(boundHarm(4, 6), 3);
        assertEqual(boundHarm(1, 6), 1);
        assertEqual(boundHarm(undefined, 3), 1);
    });
});

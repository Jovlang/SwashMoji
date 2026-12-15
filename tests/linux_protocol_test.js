import {canSubmit, validPayload} from '../linux/protocol.js';

function check(ok, description) {
    if (!ok)
        throw new Error(description);
}

const combination = '🏃🏻‍♀️‍➡️'.repeat(8);
const limit = '🚀'.repeat(256);
check(validPayload('emoji', limit), '512 UTF-16 units');
for (const text of ['', limit + 'a', '🚀\n', 'a\0b', 'a\u0085'])
    check(!validPayload('emoji', text), 'invalid payload accepted');
check(validPayload('letters', 'ü'), 'single letter');
check(!validPayload('letters', 'üé'), 'multiple letters');
check(!validPayload('unknown', 'a'), 'unknown mode');

const request = {mode: 'emoji', id: 'active', sequence: 2};
check(canSubmit(request, 'active', 2, combination), 'eight catalog variants');
check(!canSubmit(null, 'active', 2, combination), 'ended activation');
check(!canSubmit(request, 'previous', 2, combination), 'stale activation');
check(!canSubmit(request, 'active', 1, combination), 'duplicate sequence');
check(!canSubmit(request, 'active', 3, combination), 'skipped sequence');
check(!canSubmit({...request, checking: true}, 'active', 2, combination), 'pending sender check');
check(!canSubmit({...request, invocation: {}}, 'active', 2, combination), 'pending commit');

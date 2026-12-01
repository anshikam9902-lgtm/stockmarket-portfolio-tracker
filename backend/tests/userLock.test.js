const { test } = require('node:test');
const assert = require('node:assert/strict');
const { withUserLock } = require('../utils/userLock');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('jobs for the same key never overlap, and run in call order', async () => {
    const log = [];
    let running = 0;
    let maxRunning = 0;
    const job = (name, ms) => async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        log.push(`start ${name}`);
        await sleep(ms);
        log.push(`end ${name}`);
        running--;
        return name;
    };

    const results = await Promise.all([
        withUserLock('u1', job('a', 30)),
        withUserLock('u1', job('b', 5)),
        withUserLock('u1', job('c', 1)),
    ]);

    assert.deepEqual(results, ['a', 'b', 'c']);
    assert.equal(maxRunning, 1);
    assert.deepEqual(log, ['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
});

test('different keys run in parallel', async () => {
    let running = 0;
    let maxRunning = 0;
    const job = async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await sleep(20);
        running--;
    };
    await Promise.all([withUserLock('x', job), withUserLock('y', job)]);
    assert.equal(maxRunning, 2);
});

test('a failing job rejects its own caller but does not block the next one', async () => {
    const failing = withUserLock('u2', async () => {
        throw new Error('boom');
    });
    const next = withUserLock('u2', async () => 'ok');
    await assert.rejects(failing, /boom/);
    assert.equal(await next, 'ok');
});

test('the same-user oversell race is closed: two concurrent SELLs of 6 from 10 held', async () => {
    // Mimics addTransaction: read position, check, then write (with a gap between).
    let held = 10;
    const sell = (qty) =>
        withUserLock('u3', async () => {
            const current = held; // check
            await sleep(10); // gap where the other request would sneak in
            if (qty > current) throw new Error('insufficient');
            held = current - qty; // write
        });

    const outcomes = await Promise.allSettled([sell(6), sell(6)]);
    assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1);
    assert.equal(held, 4);
});

test('without the lock the same scenario oversells (proves the test is meaningful)', async () => {
    let held = 10;
    const sell = async (qty) => {
        const current = held;
        await sleep(10);
        if (qty > current) throw new Error('insufficient');
        held = current - qty;
    };
    const outcomes = await Promise.allSettled([sell(6), sell(6)]);
    // Both passed the check, so 12 shares were sold from 10.
    assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 2);
    assert.equal(held, 4);
});

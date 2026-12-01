/**
 * Serialises async work per key (here: per user) inside ONE server process.
 *
 * Why: "check the position, then write" is two steps. Two simultaneous SELLs
 * could both pass the check and together sell more than the user owns. Running
 * one user's writes one-at-a-time closes that window.
 *
 * Limit: the lock lives in process memory. If you run several server
 * instances, use a MongoDB transaction (needs a replica set) instead.
 */
const tails = new Map();

const withUserLock = (key, fn) => {
    const previous = tails.get(key) || Promise.resolve();
    // A failure in the previous job must not block the next one.
    const run = previous.then(fn, fn);
    const tail = run.then(() => undefined, () => undefined);
    tails.set(key, tail);
    tail.then(() => {
        if (tails.get(key) === tail) tails.delete(key); // don't leak memory
    });
    return run;
};

module.exports = { withUserLock };

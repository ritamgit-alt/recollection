# To the Best of My Recollection

![Two sheets of ruled paper for 28 November. Blue, from memory: "Probably stayed in my dorm…". Red, from my photos: "Army trucks, then a huge crowd."](docs/cover.jpg)

On 31 December 2026 I wrote down my whole year from memory and locked it, so I couldn't change a word. Then a public
dice draw picked eleven dates, I added 10 March, and I wrote and locked what I thought I did on those twelve days. Only
then did I check what I had written against my emails, photos and browser history.

This is the site that shows both versions: blue is what I remembered, red is what the records say.

**[Open the site](https://to-the-best-of-my-recollection.vercel.app)** or [watch the demo video](https://youtu.be/KAZMoChutv8).

Made for the [DEV New Year Challenge](https://dev.to/challenges/new-year-2026-12-30).

## What came out

I locked 52 entries to check.

| Result | Entries |
|---|---|
| Right | 30 |
| Wrong date | 5 |
| Wrong | 1 |
| No record either way | 11 |
| Kept private | 5 |

From memory I could name 14 days of the year. The records gave me 24 more.

![The wall after the turn: 38 sheets left on red, the rest gone](docs/records.jpg)

## What you can do on the site

- Say what you did on 10 March 2026, before you see any of mine.
- Point at any of the 365 sheets, pull one off the wall, or turn it over.
- Decide whether you believe five things I was sure about.
- Turn over the twelve days picked after the lock.
- Change my answer for 28 November and watch the pile come apart, because its code no longer matches.
- Fill in your own 2026, save it as a picture, and get a code to post if you want to lock it too. It stays on your device.

## Run it

You need Node 22 or newer. I tested it on 23.7.

```
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # writes the finished site to dist/
npm test         # 58 tests
```

It uses React, three.js and Vite. The wall is one instanced mesh of 365 sheets with its own shader. The paper sounds are
made in the browser from filtered noise, and stay off until you turn them on.

## How the lock works

1. Each entry gets 32 random bytes, and its code is `sha256(random bytes + id + "\n" + text)`.
2. All the codes go into one file, `public/lock1.json` or `public/lock2.json`.
3. The sha256 of that file goes into a memo on Solana's test network (devnet), which stamps the time.
4. The dates come from a [drand](https://drand.love) round named before it existed, so I couldn't choose them.

| | Time (UTC, 31 December 2026) | Where |
|---|---|---|
| My year | 11:07:35 | [lock 1 on Solana](https://explorer.solana.com/tx/5KNZnCqbqJPYEswAunmxwpvU5iaWKcFtDWeh5hFbGzKMGkJ3zAaEA7WC2W5sv7ZyCSvqyUJFyX5KozJjHXwUQLNB?cluster=devnet) |
| The dice | 12:07:30 | drand round 6776261, in `public/dice.json` |
| The twelve days | 12:59:10 | [lock 2 on Solana](https://explorer.solana.com/tx/3PgTZ8JMM9ffghCH6kEUqx2XsZ4XPbHDYPehgGzMGPLGnhtq2WcqtqgzUNJVbWcyaaUivmpcZ4bsvejbrqau5LL8?cluster=devnet) |

"Check the proof" on the site repeats all of this in your browser. It recomputes the code of every entry shown, reads both
memos from Solana, and draws the dates again. You don't need an account or a wallet.

![The pile of sheets flying apart after one answer was changed](docs/proof.jpg)

### What it can't prove

It can't prove that I didn't look first. I had seen parts of my 2026 in the days before, and I locked a note saying so.
The site shows that note in full. Devnet can also be wiped, so both lock files are kept here too.

## What is in here

| Folder | What it holds |
|---|---|
| `public/` | The two lock files, their Solana receipts, the dice result and the marking rules |
| `site/` | The entries I'm sharing with their verdicts (`data.json`), and the code that checks the proof |
| `web/` | The site |
| `tool/` | The command line tool that locked everything, and the script that builds `data.json` |
| `test/` | The tests |

Not in here: the entries I kept private, and the emails, photos and screenshots I checked against. `npm run data` rebuilds
`site/data.json` from those private files, so it only works on my computer. It stops if any word on my private list would
end up in the result.

## Lock your own year

The tool needs only Node. It never overwrites a lock, so move my `lock*.json` and `dice.json` out of `public/` first.

| Step | Command |
|---|---|
| 1. Make the writing file | `node tool/lock.mjs start` |
| 2. Check it is complete | `node tool/lock.mjs check` |
| 3. Lock the memories and name a future dice round | `node tool/lock.mjs lock1` |
| 4. Publish that lock's code before the dice fall | `node tool/lock.mjs publish 1 --yes` |
| 5. Draw 11 dates (10 March is added, not drawn) | `node tool/lock.mjs dice` |
| 6. Lock the twelve day answers | `node tool/lock.mjs lock2` |
| 7. Publish the second code | `node tool/lock.mjs publish 2 --yes` |
| Show one entry with its proof | `node tool/lock.mjs reveal C01` |

Publishing needs a throwaway key (`node tool/lock.mjs key --yes`) and free test SOL. Everything you write stays in
`private/`, which git ignores.

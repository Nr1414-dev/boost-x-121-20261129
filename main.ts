// Boost X entry program (Node 22, standard library only, no network).
//
// It reads POSTS.json from the repository root, checks the entry's post list
// against the bounty rules that can be checked offline, and writes the
// validated list to the output directory for the grader.
//
// The entry itself is the posts on X: up to 4 posts of one public account,
// each quoting or replying directly to a different one of make.fun's newest
// posts on x.com/makefunai, carrying make.fun (a link or written out) and/or
// the tag @makefunai plus the entrant's play code. The house reads each post
// from X to check the quote target, the play code, the mention and the
// counts; nothing this program writes is scored.
//
// Run the way the grader does:
//   mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts
// Exits 0 on success and writes out/POSTS.json byte for byte.

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BOT_DIR = process.env.MAKEFUN_BOT_DIR ?? '/bot';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const POSTS_FILE = 'POSTS.json';

// Pool floor: the first @makefunai post of the bounty pool. X ids grow with
// time and exceed Number.MAX_SAFE_INTEGER, so compare them as BigInt.
const FLOOR_ID = 2126921423385944263n;
const POST_URL_RE = /^https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/(\d+)(?:[/?#].*)?$/;

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

// Guard 1: the list holds 1 to 4 posts, every address well-formed, all from
// one X account (never @makefunai), no repeats, every id at or above the
// pool floor. Anything else is refused by the house, so fail loudly here.
function validatePosts(posts: unknown[]): string[] {
  if (posts.length > 4) {
    fail(`${POSTS_FILE} names ${posts.length} posts; at most 4 are allowed`);
  }
  const addresses: string[] = [];
  let account: string | null = null;
  const seenIds = new Set<string>();
  for (const entry of posts) {
    if (typeof entry !== 'string') {
      fail(`${POSTS_FILE} holds a non-string entry: ${JSON.stringify(entry)}`);
    }
    const match = POST_URL_RE.exec(entry);
    if (match === null) {
      fail(`not a post address: ${entry}`);
    }
    const handle = match[1].toLowerCase();
    const idText = match[2];
    if (handle === 'makefunai') {
      fail(`a post by @makefunai itself cannot be entered: ${entry}`);
    }
    if (account === null) {
      account = handle;
    } else if (handle !== account) {
      fail(`posts come from more than one X account (@${account} and @${handle})`);
    }
    if (seenIds.has(idText)) {
      fail(`duplicate post in ${POSTS_FILE}: ${entry}`);
    }
    seenIds.add(idText);
    if (BigInt(idText) < FLOOR_ID) {
      fail(`post id ${idText} is below the pool floor ${FLOOR_ID}: ${entry}`);
    }
    addresses.push(`https://x.com/${match[1]}/status/${idText}`);
  }
  return addresses;
}

// Guard 2: the file written to the output directory must round-trip byte
// for byte, so the grader reads exactly the list that was validated.
function verifyWritten(path: string, expected: string): void {
  const actual = readFileSync(path, 'utf8');
  if (actual !== expected) {
    fail(`${path} does not match the validated list`);
  }
}


function main(): void {
  const sourcePath = join(BOT_DIR, POSTS_FILE);
  if (!existsSync(sourcePath)) {
    fail(`no ${POSTS_FILE} found in ${BOT_DIR}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(sourcePath, 'utf8'));
  } catch (err) {
    fail(`${POSTS_FILE} is not valid JSON: ${(err as Error).message}`);
  }

  if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as { posts?: unknown }).posts)) {
    fail(`${POSTS_FILE} must be JSON of the form {"posts": ["https://x.com/<handle>/status/<id>", ...]}`);
  }
  const posts = (parsed as { posts: unknown[] }).posts;
  if (posts.length === 0) {
    fail(`${POSTS_FILE} names no posts`);
  }
  const addresses = validatePosts(posts);

  mkdirSync(OUTPUT_DIR, { recursive: true });
  const outputPath = join(OUTPUT_DIR, POSTS_FILE);
  const outputText = JSON.stringify({ posts: addresses }, null, 2) + '\n';
  writeFileSync(outputPath, outputText, 'utf8');
  // The grader reads this file as another user: make it world-readable.
  chmodSync(outputPath, 0o644);
  verifyWritten(outputPath, outputText);

  console.log(`main.ts: wrote ${addresses.length} post(s) from @${addresses[0].split('/')[3]} to ${outputPath}`);
}

main();

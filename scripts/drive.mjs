/**
 * Driving the app in a real browser, one command at a time.
 *
 * `screenshot-flow.mjs` proves a change works by running the whole book from
 * intake to export and exiting. That is the right shape for a regression check
 * and the wrong one for working *on* something: it cannot be stopped at the
 * design gate and asked a question. This keeps the browser open and takes
 * commands, so a gate can be looked at, answered, and looked at again.
 *
 * It speaks the same verbs as the repository bridge and goes through the same
 * surface — `window.__pdbfAgent`, published by `useAgentSurface` in dev builds
 * only. That is deliberate: a driver that clicked buttons while the bridge set
 * state would be two implementations of the flow, and they would disagree
 * exactly where it mattered.
 *
 * Usage:
 *   node scripts/drive.mjs serve &        # holds the browser open
 *   node scripts/drive.mjs open           # load the test fixture
 *   node scripts/drive.mjs wait gate-identity
 *   node scripts/drive.mjs state
 *   node scripts/drive.mjs answer orthography preserve
 *   node scripts/drive.mjs advance
 *   node scripts/drive.mjs evidence 'terms#0' word.png
 *   node scripts/drive.mjs shot design
 *   node scripts/drive.mjs quit
 */
import { readJson, readJsonSync, readText, stripBom } from './lib/json-file.mjs'
import { findBookPictures, findPicture, picturePlaces } from './lib/book-pictures.mjs'
import { houseLookBeside } from './lib/house-look.mjs'
import { secondOptions } from './lib/second-options.mjs'
import {
  readSectionFile,
  sectionAddOptions,
  sectionAmendOptions,
  sectionDropOptions
} from './lib/section-options.mjs'
import { tickRecon } from './lib/drive-ticker.mjs'
import { toolsRefusal } from './lib/tools-guard.mjs'
import { reconReport, statusReport } from './lib/recon-report.mjs'
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import {
  createReadStream,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, resolve } from 'node:path'

const PORT = Number(process.env.DRIVE_PORT ?? 7788)
const URL_BASE = process.env.APP_URL ?? 'http://localhost:5173'
/**
 * Which Chromium to drive.
 *
 * `CHROMIUM_PATH` wins when it is set. Otherwise the sandbox's vendored
 * browser is used **if it is actually there**, and where it is not — any
 * machine that is not this container — the value is left undefined so
 * Playwright launches the copy it installed itself. Hardcoding the sandbox
 * path was invisible here and fatal anywhere else: the launch fails with a
 * missing executable, which reads like a broken install rather than a path
 * that was only ever right on one machine.
 */
const VENDORED = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'
const EXECUTABLE = process.env.CHROMIUM_PATH ?? (existsSync(VENDORED) ? VENDORED : undefined)
const OUT = process.env.DRIVE_OUT ?? 'screenshots'
const REPO = resolve(import.meta.dirname, '..')

/**
 * The directory the shelf actually holds a book in, read off a checkout.
 *
 * A book's shelf path used to be computed from its key alone, and nine of the
 * sixteen books here sit in a directory a person renamed to something a reader
 * can see — `Blavatsky-TheTheosophicalGlossary-1s37ewg` for a key whose file is
 * a SHA. The app's own listing is where that is normally learnt, and the
 * driver's Chromium has no shelf token and no listing to learn it from; a
 * checkout is the one place this side can look. Returns null when there is no
 * checkout or no card matching the key, and the caller keeps the computed name
 * — which is right for a book the shelf has never held.
 */
function shelfDirForKey(key) {
  const shelf = process.env.SHELF ?? '/home/user/Public-Domain-Books-Storage'
  const books = resolve(shelf, 'books')
  if (!existsSync(books)) return null
  for (const dir of readdirSync(books)) {
    const card = resolve(books, dir, 'about.json')
    if (!existsSync(card)) continue
    try {
      if (readJsonSync(card).key === key) return dir
    } catch {
      // A card that will not parse names no book; the next one might.
    }
  }
  return null
}
/** Where the browser keeps its storage between runs. See `launchPersistentContext`. */
const PROFILE = process.env.DRIVE_PROFILE ?? resolve(REPO, '.drive-profile')

const [verb, ...rest] = process.argv.slice(2)

if (!verb || verb === 'serve') await serve()
else await send(verb, rest)

/** Client mode: hand the command to the browser that is already open. */
//
// `node:http` rather than `fetch`, because `fetch` gives up on a reply whose
// headers have not arrived in five minutes — and `second` over a whole book,
// `ocr fresh`, or a recon takes far longer. It then landed in the catch below
// and reported "Nothing is listening", while the browser carried on with the
// command and wrote its output with nobody waiting. A verb here takes as long
// as it takes; only a refused connection means the driver is not running.
async function send(verb, args) {
  // Said by the client, so it is said even by a `serve` started before this
  // line existed: a green `finish` was read as "ready" before.
  if (verb === 'finish') {
    console.error(
      'This is not the readiness check: "checked" and "ready to upload" come only from ' +
        '`node scripts/readiness.mjs <book-dir>`.'
    )
  }
  // A whole-book reading answers only at the end; say how far it has got.
  if (verb === 'recon' && !args.includes('--status')) tickRecon(PORT)
  const { request } = await import('node:http')
  const body = JSON.stringify({ verb, args })
  const { status, text } = await new Promise((done, fail) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: PORT,
        method: 'POST',
        path: '/',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
      },
      (res) => {
        let text = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => (text += chunk))
        res.on('end', () => done({ status: res.statusCode ?? 0, text }))
        res.on('error', fail)
      }
    )
    req.setTimeout(0)
    req.on('error', fail)
    req.end(body)
  }).catch((err) => {
    if (err?.code === 'ECONNREFUSED') {
      console.error(
        `Nothing is listening on ${PORT}. Start the browser first:\n` +
          '  node scripts/drive.mjs serve &'
      )
    } else {
      console.error(`The driver on ${PORT} did not answer: ${err?.message ?? err}`)
    }
    process.exit(1)
  })
  console.log(text)
  process.exit(status >= 200 && status < 300 ? 0 : 1)
}

async function serve() {
  await mkdir(OUT, { recursive: true })
  // A *persistent* profile, so IndexedDB outlives the driver process.
  //
  // Everything the app keeps — the loaded run, the scan, and the recon
  // checkpoint written every twenty leaves — lives in the browser's storage.
  // With the throwaway profile `chromium.launch()` gives you, restarting the
  // driver for any reason threw all of it away, which on a real book means
  // re-running hours of OCR to get back to where you were. The checkpoint
  // exists precisely so a stopped reading can be carried on; it can only do
  // that if the storage holding it survives.
  const context = await chromium.launchPersistentContext(PROFILE, {
    executablePath: EXECUTABLE,
    args: ['--no-sandbox'],
    viewport: { width: 1360, height: 900 }
  })
  const browser = context
  const page = context.pages()[0] ?? (await context.newPage())

  // Every verb hands `REPO` to the page, which imports `/@fs${repo}/src/…`.
  // On Windows `REPO` is `C:\Users\…`, which makes `/@fsC:\Users\…` — a URL
  // Vite does not serve, so every verb failed to import its first module. The
  // page is given the URL form (`/C:/Users/…`) instead, in this one place,
  // so the node side keeps the native path for its own file reads.
  const PAGE_REPO = process.platform === 'win32' ? '/' + REPO.replace(/\\/g, '/') : REPO
  const evaluateIn = page.evaluate.bind(page)
  page.evaluate = (fn, arg) =>
    evaluateIn(
      fn,
      arg === REPO
        ? PAGE_REPO
        : Array.isArray(arg)
          ? arg.map((a) => (a === REPO ? PAGE_REPO : a))
          : arg
    )

  // The profile keeps IndexedDB, and it kept the HTTP cache with it.
  //
  // That is a trap with a long fuse. Edit a module in `src/core`, restart Vite,
  // restart the driver, and the page still lays the book out with the code from
  // before the edit, because Chromium served the module from its own disk cache
  // and nothing in any report says so. It cost an afternoon here: the unit tests
  // passed on the new code while every rendered page came out on the old.
  //
  // Cleared once at startup rather than by throwing the profile away, because
  // the profile is holding the run, the scan and the recon checkpoint, which is
  // the whole reason it is persistent.
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.clearBrowserCache')
  await cdp.detach()

  /**
   * Which book a verb means, decided in one place.
   *
   * Before this, three different answers were in use at once. `open` handed a
   * scan to the app; `leaf`, `draft`, `ocr` and `sheet` rendered from the
   * *stored* scan of whatever run was saved most recently; `transcribe` keyed
   * off the path on the command line. So a session could open one book, read a
   * second book's pixels, and file the result under a third — and it did, for
   * an afternoon, with nothing in any report saying so, because no verb named
   * the book its pixels came from.
   *
   * `window.__pdbfBook` is the current book's key, set by `open`, `load` and
   * `use`. When it is set, every verb uses it. When it is not, a single stored
   * book is taken as obvious and **anything more is refused by name** rather
   * than guessed at: picking the newest is what caused the fault, and a driver
   * that cannot tell which book it means should say so.
   *
   * Installed with `addInitScript` so it survives navigation, which the bridge
   * tests do routinely.
   */
  await page.addInitScript(() => {
    // Kept in `localStorage`, not only on `window`. A page global is forgotten
    // by every reload and every restart of the browser this driver holds, and
    // the symptom is not an error a session recognises: the next verb says
    // "more than one book is stored here and none is current", which reads as
    // a book that was never chosen rather than one that was and got lost.
    const KEY = 'pdbf.drive.book'
    Object.defineProperty(window, '__pdbfBook', {
      configurable: true,
      get() {
        try {
          return localStorage.getItem(KEY)
        } catch {
          return null
        }
      },
      set(value) {
        try {
          if (value) localStorage.setItem(KEY, value)
          else localStorage.removeItem(KEY)
        } catch {
          /* a driver that cannot remember still works, one verb at a time */
        }
      }
    })

    window.__pdbfPickBook = async (runStore) => {
      const wanted = window.__pdbfBook ?? null
      if (wanted) {
        const summary = await runStore.loadRunSummary(wanted)
        return summary ?? { key: wanted, fileName: wanted.split('\u0000')[0] }
      }
      const runs = await runStore.listRuns()
      if (runs.length > 1) {
        throw new Error(
          'More than one book is stored here and none is current, so this verb ' +
            'cannot tell which you mean. Run `use <scan.pdf>` first.\n' +
            runs.map((r) => `  ${r.fileName}`).join('\n')
        )
      }
      return runs[0]
    }
  })

  /** Kept rather than printed: a controller asks for them when something looks wrong. */
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const url = m.location()?.url ?? ''
    // The same two expected refusals `screenshot-flow` ignores: the batch
    // endpoints declining a browser origin, and GitHub's 404-as-"not there
    // yet". Both are the app asking a question it is allowed to be told no to.
    if (url.includes('api.anthropic.com')) return
    if (url.includes('api.github.com') && /404/.test(m.text())) return
    errors.push(m.text())
  })

  /**
   * A repository in memory, for driving the other bridge.
   *
   * The repository transport is the one a person actually uses — an assistant
   * writing commands into a git repo the user owns. Proving it works needs a
   * repository, and pointing the harness at a real one would put test traffic
   * in somebody's history. So the contents API is answered from a Map, the
   * same way `screenshot-flow` answers it for the shelf.
   */
  const repoFiles = new Map()
  await page.route('https://api.github.com/**', (route) => {
    const url = route.request().url()
    if (/\/repos\/[^/]+\/[^/]+$/.test(url)) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ full_name: 'local/control', default_branch: 'main', private: true })
      })
    }
    const path = decodeURIComponent(/\/contents\/([^?]+)/.exec(url)?.[1] ?? '')
    if (route.request().method() === 'PUT') {
      repoFiles.set(path, JSON.parse(route.request().postData() ?? '{}').content)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ content: { sha: `sha-${repoFiles.size}` } })
      })
    }
    const stored = repoFiles.get(path)
    if (stored === undefined) return route.fulfill({ status: 404, body: '{}' })
    if ((route.request().headers()['accept'] ?? '').includes('raw')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/octet-stream',
        body: Buffer.from(stored, 'base64')
      })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ sha: 'sha-existing', content: stored, encoding: 'base64' })
    })
  })

  await page.goto(URL_BASE, { waitUntil: 'networkidle' })

  /** The app's own command surface, or a clear reason it is not there. */
  const run = async (command) => {
    const present = await page.evaluate(() => Boolean(window.__pdbfAgent))
    if (!present) {
      throw new Error(
        'window.__pdbfAgent is not published. It is dev-only — check the page is being served ' +
          'by `npm run dev` rather than from a production build.'
      )
    }
    return page.evaluate((c) => window.__pdbfAgent.run(c), command)
  }

  /**
   * The assembled book, pristine and edited, in the strings an edit must be
   * written in terms of. Shared by `body` and `corrections`, because two
   * readers of the same run that assembled it separately would disagree
   * exactly where a correction sits.
   */
  const readBody = () =>
    page.evaluate(
      async ([repo]) => {
        const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
        const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
        const edits = await import(`/@fs${repo}/src/core/edits/index.ts`)
        const markup = await import(`/@fs${repo}/src/core/transcribe/index.ts`)
        const newest = await window.__pdbfPickBook(runStore)
        if (!newest) throw new Error('No book open on this device.')
        const run = await runStore.loadRun(newest.key)
        const bare = assemble.assembleBook(run.transcriptions)
        const applied = edits.applyEdits(bare, run.edits ?? [])
        const say = (blocks) =>
          blocks.map((b) => ({
            id: b.id,
            kind: b.kind,
            pages: b.sourcePages,
            // Both faces, always. This is the text a correction is written
            // against — `correct` matches on exactly these strings and
            // replaces the block with what comes back — so a face left out
            // here is a face the next correction silently deletes. That is not
            // hypothetical: it is what cost this volume 188 emphasis runs when
            // corrections were typed from the bare text.
            text: markup.withMarkup(b.text, b.emphasis, b.strong, b.smallCaps, b.parts)
          }))
        // The book's own footnotes, both faces, carrying the leaf that printed
        // each: a note's id (`fn12`) does not say, and the corrections sheet
        // needs it. The editor's notes are left out; they are not corrections.
        const sayNotes = (notes) =>
          notes
            .filter((n) => n.originalMarker)
            .map((n) => ({
              id: n.id,
              leaf: n.pageIndex,
              text: markup.withMarkup(n.text, n.emphasis, n.strong, n.smallCaps, n.parts)
            }))
        return {
          edited: say(applied.blocks),
          pristine: say(bare.blocks),
          notes: { edited: sayNotes(applied.footnotes), pristine: sayNotes(bare.footnotes) },
          // The original contents' descriptions, whole, keyed by the contents
          // block each opened with: the strings a `synopsis-text` edit is
          // written against, page references as the original prints them.
          synopses: {
            edited: edits.synopsesOf(applied).map((s) => ({
              id: s.id,
              entry: s.name,
              pages: s.pages,
              text: s.text
            })),
            pristine: edits.synopsesOf(bare).map((s) => ({
              id: s.id,
              entry: s.name,
              pages: s.pages,
              text: s.text
            }))
          },
          // What the contents and the running heads will be built from. A
          // chapter opened by a number over a name is one entry here and two
          // heading blocks above, which is worth being able to see rather
          // than infer from a rendered page.
          chapters: applied.chapters.map((c) => ({
            id: c.id,
            label: c.label ?? null,
            title: c.title,
            level: c.level,
            // Whether the original contents' description reached this
            // chapter. Reported because a synopsis that failed to match is
            // silent otherwise: the contents still prints, just plainer, and
            // nothing says the prose was read and then dropped.
            synopsis: c.synopsis ? `${c.synopsis.slice(0, 60)}…` : null,
            synopsisId: c.synopsisSource?.id ?? null
          })),
          // A description read off the original contents that no chapter
          // claimed. Silent otherwise: the contents still prints, only
          // plainer, so nothing looks broken and the prose was read and
          // thrown away.
          // A letter the contents names by its number has no title.
          synopsesUnmatched: applied.synopsesUnmatched.map((x) => x.title || x.label),
          sections: applied.sections.map((s) => ({
            id: s.id,
            placement: s.placement,
            title: s.title,
            blocks: s.blocks.length
          }))
        }
      },
      [REPO]
    )

  /**
   * What a shelf book is called, for the head of a sheet started from nothing:
   * the export answers' title with its series line, or the directory's name
   * when the book has not reached that gate.
   */
  const bookTitle = async (where) => {
    try {
      const book = await readJson(resolve(where, 'book.json'))
      const exp = book.answers?.export ?? {}
      if (exp.title) return exp.seriesLine ? `${exp.title}*, *${exp.seriesLine}` : exp.title
    } catch {
      /* no book file, or not one this reads */
    }
    return basename(where)
  }

  /**
   * Ask the shelf map (`src/core/sync/shelf.ts`) a question about paths, in
   * the page like every other core call, so the driver and the tests run the
   * same rules. The arguments travel inside an object: `page.evaluate` swaps
   * a bare `REPO` for its URL form, and these are this machine's own paths.
   */
  const askShelfMap = (fn, ...args) =>
    page.evaluate(
      async ([repo, call]) => {
        const shelf = await import(`/@fs${repo}/src/core/sync/shelf.ts`)
        return shelf[call.fn](...call.args)
      },
      [REPO, { fn, args }]
    )
  const REPO_REAL = realpathSync(REPO)
  // Core's picture rule, asked in the page like the rest of the shelf map, so
  // `load` and `save` need no Node that strips TypeScript.
  const pictureRule = (bookFile, picture) => askShelfMap('pictureCandidates', bookFile, picture)

  /**
   * The `book.json` each book was loaded from, kept in the page's storage
   * under the book's key, beside `pdbf.drive.book`: so it outlives a restart
   * of this driver and follows `use` from one book to another.
   *
   * It is what every sheet is written beside. The sheets used to default to
   * a bare name resolved against this repository, which is public, and they
   * quote the book. `load` sets it; `save` sets it only for a book that has
   * none yet (a new book saved to the shelf for the first time), so a copy
   * saved elsewhere does not take the sheets with it.
   *
   * Beside it, under `BOOK_SHA`, the SHA-256 of that file's bytes as `load`
   * read them or `save` wrote them: `readiness.mjs` runs its driver checks
   * only when it is the fingerprint of the file it checks, so a stale copy
   * cannot pass for today's book.
   */
  const BOOK_FILE = 'pdbf.drive.file.'
  const BOOK_SHA = 'pdbf.drive.sha.'
  const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
  const currentBookFile = () =>
    page.evaluate(
      async ([repo, prefix]) => {
        const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
        const picked = await window.__pdbfPickBook(runStore)
        if (!picked) throw new Error('No book open on this device.')
        let file = null
        try {
          file = localStorage.getItem(prefix + picked.key)
        } catch {
          /* no storage: no book file known */
        }
        return { key: picked.key, file }
      },
      [REPO, BOOK_FILE]
    )
  const rememberBookFile = (key, file, onlyIfNone, sha) =>
    page.evaluate(
      ([k, f, prefix, soft, s, shaPrefix]) => {
        try {
          const had = localStorage.getItem(prefix + k)
          if (soft && had && had !== f) return
          localStorage.setItem(prefix + k, f)
          localStorage.setItem(shaPrefix + k, s)
        } catch {
          /* a driver that cannot remember refuses sheets instead of misplacing them */
        }
      },
      [key, file, BOOK_FILE, onlyIfNone, sha, BOOK_SHA]
    )

  /**
   * A path through its real folder, so a shelf reached by a link is judged by
   * where it really is.
   */
  const realTarget = (target) => {
    try {
      return resolve(realpathSync(dirname(target)), basename(target))
    } catch {
      return target // the folder is not there yet; the write will say so
    }
  }

  /**
   * Refuse a sheet aimed inside the tools. The shelf map answers for this
   * checkout, with a message naming the folder the sheet belongs in; then
   * `lib/tools-guard.mjs`, the guard every script that writes book work
   * shares, answers for any copy of the tools (another checkout, a worktree)
   * and for a link into one at any depth.
   */
  const refuseInsideTools = async (target, bookFile) => {
    const refused =
      (await askShelfMap('sheetRefusal', realTarget(target), REPO_REAL, bookFile)) ??
      toolsRefusal(target, 'this sheet, which quotes the book,')
    if (refused) throw new Error(refused)
  }

  /**
   * Where the working files go when no path is named: a scratch folder under
   * the system's temporary folder, outside every repository. They carry the
   * book's text, and they used to default to a bare name in this repository,
   * which is public.
   */
  const WORK_DIR = resolve(tmpdir(), 'pdbf-work')

  /**
   * Where a working file made from the current book goes (`body`, `truth`,
   * `chunks`, `concordance`, `witness`, `second`, `cleantrial`), settled
   * before any work: at the path the session named, resolved as a sheet's is,
   * or `name` in `WORK_DIR`. Never inside the tools: the same two guards as
   * the sheets, with its own message.
   */
  const workTarget = async (name, given) => {
    const target = given ? resolve(REPO, given) : resolve(WORK_DIR, name)
    const refused =
      (await askShelfMap('workFileRefusal', realTarget(target), REPO_REAL, WORK_DIR)) ??
      toolsRefusal(target, "this working file, which carries the book's text,")
    if (refused) throw new Error(refused)
    await mkdir(dirname(target), { recursive: true })
    return target
  }

  /**
   * A working file a later verb reads (`witness second.json`): a name that is
   * not absolute is looked for in `WORK_DIR` first, where the verb that made
   * it put it, and otherwise read as given.
   */
  const workInput = (given) => {
    const scratch = resolve(WORK_DIR, given)
    return !isAbsolute(given) && existsSync(scratch) ? scratch : resolve(REPO, given)
  }

  /**
   * Where a sheet made from the current book goes, settled before any work:
   * at the path the session named, or beside the book file it was loaded
   * from, and never inside this repository either way. With neither, refused,
   * naming the shelf folder that holds the book when a checkout says so.
   * `folder` is the book's real folder, for the shelf paths a verb reports.
   */
  const sheetTarget = async (sheet, given) => {
    const book = await currentBookFile()
    let target
    if (given) target = resolve(REPO, given)
    else if (book.file) target = await askShelfMap('sheetPath', book.file, sheet)
    else throw new Error(await askShelfMap('sheetNeedsBook', sheet, shelfDirForKey(book.key)))
    await refuseInsideTools(target, book.file)
    const folder = book.file ? await askShelfMap('bookFolder', book.file) : shelfDirForKey(book.key)
    return { target, key: book.key, file: book.file, folder }
  }

  const handlers = {
    /** The gate on screen, as the controller sees it. */
    state: () => run({ op: 'state' }),

    /**
     * Answer by id. The value is read as JSON when it parses and as a plain
     * string when it does not, so `answer trim 6x9` and
     * `answer terms '{"t1":{"action":"accept"}}'` both work.
     */
    answer: ([id, ...value]) => {
      const raw = value.join(' ')
      let parsed = raw
      try {
        parsed = JSON.parse(raw)
      } catch {
        /* a bare word is a string */
      }
      return run({ op: 'answer', id, value: parsed })
    },

    advance: () => run({ op: 'advance' }),

    /** Fetch the pixels behind a ref and write them where they can be looked at. */
    evidence: async ([ref, name]) => {
      const reply = await run({ op: 'evidence', ref })
      if (reply.outcome !== 'done' || !reply.image) return reply
      const file = `${OUT}/${name ?? ref.replace(/[^\w.-]+/g, '_')}`
      await writeFile(file, Buffer.from(reply.image.base64, 'base64'))
      return { outcome: reply.outcome, wrote: file, mediaType: reply.image.mediaType }
    },

    /** A picture of the whole screen — the app's chrome, not the book's pixels. */
    shot: async ([name = 'drive']) => {
      const file = `${OUT}/${name}.png`
      await page.screenshot({ path: file, fullPage: true })
      return { wrote: file }
    },

    /** Load a book. The 8-page fixture unless another path is named. */
    /**
     * Make a book current, and store its scan so the pixel verbs can reach it.
     *
     * Both halves matter. Without the first, verbs guess; without the second,
     * `open` leaves the app holding a scan that nothing else can render from,
     * so `leaf` falls back to some other book's stored file — which is the
     * fault this whole change exists to remove.
     *
     * The scan is sent only when it is not already there: it is tens of
     * megabytes of base64 across the wire, and reopening the same book to
     * answer one more question should not pay for it twice.
     */
    _adopt: async (path) => {
      const full = resolve(REPO, path)
      const { stat } = await import('node:fs/promises')
      const meta = await stat(full)
      const file = {
        name: basename(full),
        size: meta.size,
        lastModified: Math.floor(meta.mtimeMs)
      }
      const key = [file.name, file.size, file.lastModified].join('\u0000')

      const held = await page.evaluate(
        async ([repo, k]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          window.__pdbfBook = k
          return Boolean(await runStore.loadSourceFile(k))
        },
        [REPO, key]
      )
      if (!held) {
        // Fetched by the page rather than base64'd into this call. See the
        // GET /file route: a 357 MB scan is 476 MB of base64, and the tab
        // does not survive being handed it.
        await page.evaluate(
          async ([repo, f, url]) => {
            const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
            const res = await fetch(url)
            if (!res.ok) throw new Error(`fetching the scan: ${res.status}`)
            const raw = new Uint8Array(await res.arrayBuffer())
            if (raw.length !== f.size) {
              throw new Error(`scan arrived as ${raw.length} bytes, expected ${f.size}`)
            }
            await runStore.saveSourceFile(
              [f.name, f.size, f.lastModified].join('\u0000'),
              new File([raw], f.name, { type: 'application/pdf' })
            )
          },
          [REPO, file, `http://127.0.0.1:${PORT}/file?path=${encodeURIComponent(full)}`]
        )
      }
      return { file, key, scanStored: true }
    },

    /**
     * Say which book every later verb means.
     *
     * The escape hatch for a device holding several books, and the thing the
     * resolver names when it refuses to guess.
     */
    use: async ([path]) => {
      if (!path) throw new Error('use <scan.pdf>')
      const adopted = await handlers._adopt(path)
      return { using: adopted.file.name, key: adopted.key }
    },

    /**
     * Which book is current, and what else is stored here.
     *
     * `book clear` forgets the current one, which puts the resolver back to
     * refusing rather than guessing whenever more than one book is stored. Not
     * only for tests: a session moving between books is safer being made to say
     * which than being handed whichever was saved last.
     */
    book: async ([action]) => {
      return page.evaluate(
        async ([repo, arg, bookFilePrefix, bookShaPrefix]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const provenance = await import(`/@fs${repo}/src/core/provenance/index.ts`)
          const queriesMod = await import(`/@fs${repo}/src/core/queries/index.ts`)
          const runs = await runStore.listRuns()
          if (arg === 'clear') window.__pdbfBook = null
          else if (arg) {
            // Naming a book already stored here, which `use` cannot do: `use`
            // adopts a file from disk, and a scan loaded in an earlier session
            // is in the store and nowhere on this filesystem. Without this, a
            // second book on the device makes every verb refuse and there is
            // no way to answer it short of fetching the scan again.
            const matches = runs.filter((r) => r.fileName === arg || r.key === arg)
            if (matches.length === 0) {
              throw new Error(
                `No book here is called \`${arg}\`. Stored: ` +
                  runs.map((r) => r.fileName).join(', ')
              )
            }
            if (matches.length > 1) {
              throw new Error(
                `${matches.length} books here are called \`${arg}\`. Name one by its key instead.`
              )
            }
            window.__pdbfBook = matches[0].key
          }
          const wanted = window.__pdbfBook ?? null
          // Comments waiting on the assistant, said here so a session starting
          // cold sees them without having to think to ask — the memo channel
          // only works if reading it is part of finding out where you are.
          const run = wanted ? await runStore.loadRun(wanted) : null
          const memos = (run?.edits ?? []).filter((e) => e.kind === 'memo')
          // The reading, for the same reason as the comments: a session that
          // starts cold and does not think to ask will write the notes off the
          // text rather than off the passages the editor stopped at, which is
          // the whole defect the reading pass exists to fix.
          const marked = (run?.edits ?? []).filter((e) => e.kind === 'highlight')
          return {
            current: wanted
              ? (runs.find((r) => r.key === wanted)?.fileName ?? wanted.split('\u0000')[0])
              : null,
            scanStored: wanted ? Boolean(await runStore.loadSourceFile(wanted)) : false,
            // The `book.json` it was loaded from: where its sheets are written.
            bookFile: wanted ? localStorage.getItem(bookFilePrefix + wanted) : null,
            // The SHA-256 of that file as it was loaded or last saved.
            bookSha: wanted ? localStorage.getItem(bookShaPrefix + wanted) : null,
            commentsOpen: memos.filter((m) => !m.resolved).length,
            commentsAnswered: memos.filter((m) => m.resolved).length,
            marked: marked.length,
            // Decisions waiting, and how many of them a standing ruling holds
            // an answer for — said here for the reason the comments are.
            ...(run
              ? (() => {
                  const raised = queriesMod.collectQueries(run.transcriptions)
                  const waiting = queriesMod.outstanding(raised, run.rulings ?? [])
                  return {
                    queriesWaiting: waiting.length,
                    queriesHeld: queriesMod.held(raised, run.rulings ?? []).length,
                    // Owed a proposal each, by the editor's standing
                    // instruction; `queries` names them.
                    queriesWithoutProposal: waiting.filter(
                      (q) =>
                        queriesMod.usableProposals(queriesMod.proposalsFor(q, run.proposals ?? []))
                          .length === 0
                    ).length
                  }
                })()
              : {}),
            // What the book is made of and which route that puts it on, so a
            // session starting cold reads the flow off the book rather than
            // deciding it afresh (docs/FLOW.md). Named as missing when it is.
            shape: run?.shape
              ? { ...run.shape, route: provenance.routeKey(run.shape) }
              : run
                ? 'not recorded — `node scripts/shape.mjs <book-dir> --write`'
                : null,
            ...(memos.some((m) => !m.resolved)
              ? {
                  next: '`memos` lists what the editor asked for; sweep them before anything else.'
                }
              : marked.length > 0
                ? { next: '`reading` is what the editor marked; brief the notes pass from it.' }
                : {}),
            stored: runs.map((r) => r.fileName)
          }
        },
        [REPO, action ?? '', BOOK_FILE, BOOK_SHA]
      )
    },

    /**
     * The queries a standing ruling holds an answer for, and their approval.
     *
     * The editor's ruling on standing rulings: *pre-filled and held, never
     * applied unasked*. `held` lists each waiting query the covers of a
     * standing ruling reach, with the decision it would be given. `held
     * approve --yes` files those rulings — the same rulings the gate's
     * "Approve all" button files — and the `--yes` is the approval: without
     * it the verb only lists. Every filed ruling names the standing ruling
     * it came from in its reasoning.
     */
    held: async ([action, ...flags]) => {
      const approve = action === 'approve'
      if (action && !approve) throw new Error('held [approve --yes]')
      if (approve && !flags.includes('--yes')) {
        throw new Error(
          'held approve files rulings, so it wants the approval said: `held approve --yes`. ' +
            'Run `held` alone to see what would be filed.'
        )
      }
      return page.evaluate(
        async ([repo, approve]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const queriesMod = await import(`/@fs${repo}/src/core/queries/index.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')
          const raised = queriesMod.collectQueries(run.transcriptions)
          const rulings = run.rulings ?? []
          const holding = queriesMod.held(raised, rulings)
          const rows = holding.map(({ query, ruling }) => ({
            leaf: query.pageIndex,
            quote: query.quote,
            kind: query.kind,
            under: ruling.quote,
            wouldBe: ruling.decision,
            ...(ruling.correction ? { correction: ruling.correction } : {})
          }))
          if (!approve || holding.length === 0) {
            return {
              held: rows.length,
              rows,
              next:
                rows.length === 0
                  ? 'Nothing is held.'
                  : 'These are filed only on approval: `held approve --yes`, or the gate one at a time.'
            }
          }
          const decidedOn = new Date().toISOString().slice(0, 10)
          let next = rulings
          for (const { query, ruling } of holding) {
            next = queriesMod.withRuling(next, {
              pageIndex: query.pageIndex,
              quote: query.quote,
              kind: query.kind,
              decision: ruling.decision,
              ...(ruling.decision === 'corrected' && ruling.correction
                ? { correction: ruling.correction }
                : {}),
              because: queriesMod.heldBecause(ruling),
              ...(ruling.mention ? { mention: true } : {}),
              decidedOn
            })
          }
          const saved = await runStore.saveRun(
            project.createSavedRun({
              ...run,
              images: new Map(run.images.map((i) => [i.id, i.bytes])),
              savedAt: new Date().toISOString(),
              rulings: next
            })
          )
          return {
            approved: rows.length,
            rows,
            rulings: next.length,
            stored: saved === true,
            waiting: queriesMod.outstanding(raised, next).length,
            next: 'Run `queries` to rewrite the sheets, then `save` to push them.'
          }
        },
        [REPO, approve]
      )
    },

    open: async ([path = 'public/test-book.pdf']) => {
      // The *path*, never a buffer. A run key is name\0size\0modified, and
      // Playwright only preserves the file's real modification time when it is
      // handed a path — given a buffer it stamps one, so the key would differ
      // from the one `load` seeded against the same file and the app would
      // offer nothing back.
      const full = resolve(REPO, path)
      const { stat } = await import('node:fs/promises')
      const meta = await stat(full)
      // Not `setInputFiles`: it carries the file across the debug protocol as
      // base64 and the tab dies well below the size of a scanned volume. The
      // bytes are fetched by the page and put on the input as a `File`, which
      // raises the same change event the app gets when a person picks one —
      // so this is still the app's own intake path and not a second one.
      //
      // `lastModified` is set from the file's real mtime because a run key is
      // `name\0size\0modified`: a stamped time would file the reading under a
      // key nothing later would find, which is the fault `_adopt` exists to
      // avoid.
      await page.evaluate(
        async ({ url, name, size, lastModified }) => {
          const res = await fetch(url)
          if (!res.ok) throw new Error(`fetching the scan: ${res.status}`)
          const buf = await res.arrayBuffer()
          if (buf.byteLength !== size) {
            throw new Error(`scan arrived as ${buf.byteLength} bytes, expected ${size}`)
          }
          const file = new File([buf], name, { type: 'application/pdf', lastModified })
          const input = document.querySelector('input[type=file]')
          if (!input) throw new Error('no file input on the page')
          const dt = new DataTransfer()
          dt.items.add(file)
          input.files = dt.files
          input.dispatchEvent(new Event('change', { bubbles: true }))
        },
        {
          url: `http://127.0.0.1:${PORT}/file?path=${encodeURIComponent(full)}`,
          name: basename(full),
          size: meta.size,
          lastModified: Math.floor(meta.mtimeMs)
        }
      )
      // Current from here on, and its scan stored, so no later verb has to
      // guess which book it means or fall back to another one's pixels.
      const adopted = await handlers._adopt(path)
      return { opened: adopted.file.name, bytes: meta.size, current: adopted.file.name }
    },

    /**
     * Stand up a paid transcription for free.
     *
     * Everything past the transcribe gate needs a reading of the book, and a
     * reading costs money. So one is written straight into the run store, the
     * same way `screenshot-flow` does it, and the app then offers it back as
     * "you have already paid for this". Deliberately *short* text: the
     * cross-check against OCR flags a page whose transcription has far fewer
     * words than the scan does, which is what puts leaves in front of the
     * uncertainty gate — the one place a controller is not allowed to press
     * the forward button.
     *
     * The key comes from the app's own `fileKey`, never from a copy of its
     * format here: a harness that reimplements the thing it drives passes
     * while the two drift apart.
     */
    seed: async ([path = 'public/test-book.pdf', pages = '9']) => {
      const { stat } = await import('node:fs/promises')
      const full = resolve(REPO, path)
      const meta = await stat(full)
      const name = basename(path)
      return page.evaluate(
        async ([repo, file, count]) => {
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const key = project.fileKey(file)
          // No `deleteRun` first: `saveRun` does a `put` on a keyed store,
          // which replaces. The delete bought nothing and turned "the save
          // failed, you still have what was there" into "the save failed and
          // there is nothing left".
          const saved = await runStore.saveRun(
            project.createSavedRun({
              key,
              fileName: file.name,
              pageCount: count,
              transcriptions: Array.from({ length: count }, (_, i) => ({
                pageIndex: i,
                role: i === 0 ? 'title-page' : 'body',
                blocks: [{ kind: 'paragraph', text: `Page ${i + 1}.` }],
                uncertain: [],
                furniture: {}
              })),
              failures: [],
              usage: { inputTokens: 1000, outputTokens: 2000, cacheReadTokens: 0 },
              modelId: 'claude-opus-5',
              identityAnswers: { orthography: 'preserve' }
            })
          )
          // The scan too, as a real reading leaves it when scans are kept.
          // Without it the harness could only ever exercise the half of the
          // shelf push that has no pixels to send.
          const res = await fetch(`/${file.name}`)
          const blob = await res.blob()
          await runStore.saveSourceFile(key, new File([blob], file.name, { type: blob.type }))
          return { seeded: saved, key, scanStored: true }
        },
        [REPO, { name, size: meta.size, lastModified: Math.floor(meta.mtimeMs) }, Number(pages)]
      )
    },

    /**
     * Load a book saved to the shelf, so its flags can be worked offline.
     *
     * This is the whole point of the offline path. The transcription is the
     * part that costs money and it has already been bought; everything the
     * uncertainty gate needs besides it — the render, the OCR, the word boxes,
     * the cross-check findings — is free and is redone here from the scan.
     *
     * The run is **re-keyed**. A key is `name\0size\0modified`, and the scan
     * on this disk has a different modification time from the one on the
     * machine that read it, so the stored key would name a file this browser is
     * never going to see and the app would offer nothing. Re-keying to what
     * *this* copy of the scan will produce is what makes the saved run findable.
     * Nothing else about the run is touched.
     *
     * The **pictures come with it**. A book file names its plates rather than
     * carrying them (`images/<digest>.png`, written once so a re-save costs
     * kilobytes), and `parseBookFile` hands those names back as `imagePaths`
     * for whoever holds the repository to fetch. The driver holds it — the
     * shelf is a directory on this disk — so it reads them here. Without this
     * every plate lays out as an empty box and `proof` reports it dropped,
     * which is a false alarm indistinguishable from a real one.
     */
    load: async ([bookPath, scanPath]) => {
      const { stat } = await import('node:fs/promises')
      const bookFile = resolve(REPO, bookPath)
      const bytes = await readFile(bookFile)
      const json = stripBom(bytes.toString('utf8'))
      const scan = resolve(REPO, scanPath)
      const meta = await stat(scan)
      const name = basename(scanPath)

      // Each picture is looked for where the app looks (core's rule, through
      // `lib/book-pictures.mjs`): beside the book, then at the top of the
      // shelf. A book file outside a shelf finds the pictures beside it.
      const named = await findBookPictures(bookFile, JSON.parse(json).images, pictureRule)
      const missing = named.lost
      // Named by URL, not base64'd into the call: the scan's own rule, for the
      // same reason. Thirty plates on the Theosophical Glossary are 84 MB of
      // PNG, 112 MB of base64, and the tab died on `load` with `Target page,
      // context or browser has been closed` every time.
      const pictures = named.found.map((p) => ({
        id: p.id,
        url: `http://127.0.0.1:${PORT}/file?path=${encodeURIComponent(p.file)}`
      }))

      // The scan itself, when the browser has not already got it. Everything
      // that looks at pixels — `leaf`, `ocr`, `sheet`, every crop a correction
      // is checked against — reads it back out of the run store, and `load`
      // stored the book without it. The rule the app is built on is that no
      // text is repaired without pixels; a loader that leaves the pixels behind
      // makes following that rule impossible rather than merely inconvenient.
      const alreadyStored = await page.evaluate(
        async ([repo, file]) => {
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const held = await runStore.loadSourceFile(project.fileKey(file))
          return held !== null && held.size === file.size
        },
        [REPO, { name, size: meta.size, lastModified: Math.floor(meta.mtimeMs) }]
      )

      const loaded = await page.evaluate(
        async ([repo, text, file, pictures]) => {
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const book = project.parseBookFile(text)
          const key = project.fileKey(file)
          const held = await runStore.loadRun(key)
          const fetched = []
          for (const p of pictures) {
            const res = await fetch(p.url)
            if (!res.ok) throw new Error(`fetching picture ${p.id}: ${res.status}`)
            fetched.push({ id: p.id, bytes: new Uint8Array(await res.arrayBuffer()) })
          }
          const run = {
            ...book.run,
            key,
            fileName: file.name,
            images: [...book.run.images, ...fetched]
          }
          // What this book is about to displace, counted before it does.
          //
          // `transcribe` never pushes to the shelf — `save` is a separate verb
          // — so a session that lands eight batches and dies before saving has
          // all of them sitting here and nowhere else. Loading the shelf's copy
          // over the top is how that work disappears, and it used to happen in
          // silence: `load` reported only the incoming book.
          //
          // And no `deleteRun` first. `saveRun` puts on a keyed store, which
          // replaces; the delete bought nothing and opened a window in which
          // the old run was gone and the new one had not landed.
          const displaced = held
            ? {
                leaves: held.transcriptions.length,
                edits: held.edits.length,
                images: held.images.length,
                complete: held.complete
              }
            : null
          const saved = await runStore.saveRun(run)
          // The gate answers travel with the book — they are what the user
          // already decided, and re-asking them would be the app forgetting.
          if (book.answers && Object.keys(book.answers).length > 0) {
            localStorage.setItem(`pdbf.review.${key}`, JSON.stringify(book.answers))
          }
          return {
            saved,
            key,
            pages: run.pageCount,
            edits: run.edits.length,
            images: run.images.length,
            complete: run.complete,
            savedAt: book.savedAt,
            // Named, never silent. A session is entitled to know that loading
            // the shelf's copy has just replaced work this device held.
            ...(displaced ? { displaced } : {})
          }
        },
        [REPO, json, { name, size: meta.size, lastModified: Math.floor(meta.mtimeMs) }, pictures]
      )
      // Sent after the run, and only when it is not already there: re-loading
      // the same book to answer one more question should not pay for the scan
      // twice.
      //
      // **Fetched by the page, not base64'd into this call.** `use` was fixed
      // to do that and this verb was not, which left the fault the GET /file
      // route exists to prevent sitting in the one verb a session actually
      // opens a book with: a 357 MB scan is 476 MB of base64, the tab dies
      // somewhere between 32 and 110 MB, and what comes back is
      // `Target page, context or browser has been closed` — which reads
      // exactly like the flake the first command after a restart throws, so it
      // was retried rather than diagnosed. Measured on Vol. I of *Isis
      // Unveiled*: dead twice through the protocol, fine over HTTP.
      if (!alreadyStored) {
        await page.evaluate(
          async ([repo, file, url]) => {
            const project = await import(`/@fs${repo}/src/core/project/index.ts`)
            const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
            const res = await fetch(url)
            if (!res.ok) throw new Error(`fetching the scan: ${res.status}`)
            const raw = new Uint8Array(await res.arrayBuffer())
            // The length is checked because a truncated scan is a book whose
            // later leaves render blank rather than a book that fails to open.
            if (raw.length !== file.size) {
              throw new Error(`scan arrived as ${raw.length} bytes, expected ${file.size}`)
            }
            await runStore.saveSourceFile(
              project.fileKey(file),
              new File([raw], file.name, { type: 'application/pdf' })
            )
          },
          [
            REPO,
            { name, size: meta.size, lastModified: Math.floor(meta.mtimeMs) },
            `http://127.0.0.1:${PORT}/file?path=${encodeURIComponent(scan)}`
          ]
        )
      }

      // Current from here on, the way `open` is. Phase 0 gave the driver one
      // notion of the current book and this verb was missed: `load` wrote a run
      // and left `__pdbfBook` pointing at whichever book was current before, so
      // with two books on the device every later verb went on reading the old
      // one. It is the quiet version of the fault Phase 0 was about — no error,
      // no warning, and a report that looks exactly like a real one. Caught by
      // loading a second book and getting the first book's page count back,
      // to the page, twice.
      await page.evaluate(
        ([key]) => {
          window.__pdbfBook = key
        },
        [loaded.key]
      )
      // And where it came from, which is where its sheets go, with the
      // fingerprint of the bytes read.
      await rememberBookFile(loaded.key, bookFile, false, sha256(bytes))
      // Whether the free reading every cross-check compares against is here.
      // Loading never starts it; `recon` does, and this says so.
      const reading = await page.evaluate(
        async ([repo, key, beside]) =>
          (await import(`/@fs${repo}/src/platform/browser/recon-run.ts`)).reconStatusLine(
            key,
            beside
          ),
        [REPO, loaded.key, existsSync(resolve(dirname(bookFile), 'recon.json.gz'))]
      )

      const out = {
        ...loaded,
        scanStored: true,
        current: loaded.key.split('\u0000')[0],
        bookFile,
        reading
      }
      return missing.length > 0 ? { ...out, missingImages: missing } : out
    },

    /**
     * Every flagged spot in the book, with its pixels on disk.
     *
     * A gate read one command at a time is forty round trips before anything
     * can be judged. This takes the whole gate in one pass and writes a crop
     * per disagreement, so the words on the paper can actually be looked at —
     * which is the only basis on which any of these should be decided. Text
     * alone is exactly what this app refuses to repair from.
     */
    flags: async ([dir = 'flags']) => {
      const { mkdir, writeFile } = await import('node:fs/promises')
      const out = `${OUT}/${dir}`
      await mkdir(out, { recursive: true })
      const reply = await run({ op: 'state' })
      const view = reply.view
      if (!view || view.step !== 'gate-uncertainties') {
        return { outcome: 'failed', reason: `At “${view?.step}”, not the uncertainty gate.` }
      }

      const leaves = new Map()
      for (const q of view.questions) {
        const m = /^page-(\d+)(?:-(gaps|fix))?$/.exec(q.id)
        if (!m) continue
        const pageIndex = Number(m[1])
        const leaf = leaves.get(pageIndex) ?? { pageIndex, why: [], gaps: [], passages: [] }
        leaves.set(pageIndex, leaf)
        if (!m[2]) {
          // The *reason* the leaf was flagged — the word-count drift, the
          // confidently-read words that are absent. This is what any verdict
          // here has to be made against, so it is the one field that must not
          // be missing.
          leaf.prompt = q.prompt
          leaf.why = q.help ?? ''
          leaf.verdicts = (q.options ?? []).map((o) => o.value)
          // The whole leaf, fetched on demand rather than written now: forty
          // page renders to answer one question is the scan all over again.
          const scan = q.evidence.find((e) => e.kind === 'image')
          if (scan) leaf.scanRef = scan.ref
        } else if (m[2] === 'gaps') {
          for (const row of q.rows ?? []) {
            const crop = row.images?.[0]
            let wrote = null
            if (crop) {
              const got = await run({ op: 'evidence', ref: crop.ref })
              if (got.outcome === 'done' && got.image) {
                wrote = `${out}/p${pageIndex}-${row.id}.png`
                await writeFile(wrote, Buffer.from(got.image.base64, 'base64'))
              }
            }
            leaf.gaps.push({ id: row.id, ocrRead: row.text, context: row.notes, crop: wrote })
          }
        } else {
          leaf.passages = (q.rows ?? []).map((r) => ({ id: r.id, kind: r.kind, text: r.text }))
        }
      }
      return { leaves: [...leaves.values()].sort((a, b) => a.pageIndex - b.pageIndex) }
    },

    /**
     * Write the book back out, corrections and all.
     *
     * Read from the run store rather than rebuilt from what is on screen, the
     * same way the app's own shelf save does it: the file that goes back is
     * then the record the app holds, and the two cannot drift into disagreeing
     * about what the book says.
     *
     * The gate *answers* travel too, and for corrections made at the
     * uncertainty gate they are the whole point. A fix typed there is folded
     * into the edit list when the gate is left, but the edit list is not
     * persisted until the proof step ends — the durable record in between is
     * the answer itself, which the app re-derives the edit from on the way back
     * in. Carrying the answers back means a verdict reached here survives
     * without having to walk the rest of the book to make it stick.
     */
    save: async (args) => {
      // Flags are taken out first, so `save book.json --force` cannot end up
      // writing the book to a file called `--force`.
      const flags = args.filter((a) => a.startsWith('--'))
      let [bookPath, out] = args.filter((a) => !a.startsWith('--'))
      const { writeFile } = await import('node:fs/promises')
      // With no output named, the book goes back where it came from. The old
      // default was `book.out.json` in the current directory — which, run from
      // the formatter checkout, wrote a book file and an `images/` tree into
      // the repository, where `git add -A` found them.
      if (!out) {
        if (!bookPath || bookPath === '-') {
          throw new Error('save <book.json> [out.json] — with no book to read, say where to write')
        }
        out = bookPath
      }
      // The second argument is where the book goes, and a session that took
      // it for a commit message wrote three megabytes of book to a file
      // called `the count across the book` in the checkout, twice. A book
      // file ends in `.json`; anything else here is almost certainly prose.
      if (!/\.json$/iu.test(out)) {
        throw new Error(
          `save writes the book to its second argument, and \`${out}\` does not look like ` +
            'a book file. There is no message argument: the commit is yours to write.'
        )
      }
      // No original when one is being made for the first time — writing a book
      // file out of a seeded run is how the round trip gets something to test
      // against without a real book having been read.
      const original =
        bookPath && bookPath !== '-'
          ? await readJson(resolve(REPO, bookPath))
          : { run: {}, answers: {}, voice: {}, notesCheckpoint: null, scan: null }
      const result = await page.evaluate(
        async ([repo, was]) => {
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const sync = await import(`/@fs${repo}/src/core/sync/index.ts`)
          const shelf = await import(`/@fs${repo}/src/platform/browser/shelf.ts`)
          // Through the same resolver every other verb uses. Picking the
          // most recently saved run was the last place left where "the current
          // book" meant something different from what `book` reports — which
          // is how an afternoon's reading once landed against the wrong scan.
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No run in the store to save.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That run could not be read back.')
          // The key and the scan pointer are the shelf's, not this machine's:
          // re-keying was a local necessity and must not travel back, or the
          // book would stop matching the scan it was read from.
          let answers = was.answers ?? {}
          try {
            const stored = localStorage.getItem(`pdbf.review.${newest.key}`)
            if (stored) answers = { ...answers, ...JSON.parse(stored) }
          } catch {
            /* a review record that will not parse is not worth losing the book over */
          }
          // Pictures go *beside* the book under their own digest, not inside
          // it. `serializeBookFile` writes them inline when it is given no
          // paths, which is right for a download — one file, nowhere else for
          // the pixels to be — and wrong here, because this destination is a
          // directory in a repository. Left inline, one advertisement plate
          // made `clairvoyance/book.json` 29.8 MB against 788 KB of book, and
          // git keeps every version, so each save wrote the whole plate again.
          //
          // The digest and the path come from the app's own `digestOf` and
          // `imagePath`, so a picture written here and the same picture pushed
          // to a shelf get the same name rather than two conventions that
          // agree until one of them changes.
          // Chunked, because `String.fromCharCode(...bytes)` spreads every byte
          // as an argument and a 21 MB plate overflows the call stack — which
          // fails as a RangeError in the middle of a save rather than as
          // anything that names a picture.
          const toBase64 = (bytes) => {
            let binary = ''
            for (let i = 0; i < bytes.length; i += 0x8000) {
              binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
            }
            return btoa(binary)
          }
          const imagePaths = {}
          const pictures = []
          for (const image of run.images ?? []) {
            const bytes =
              image.bytes instanceof Uint8Array ? image.bytes : new Uint8Array(image.bytes)
            const path = sync.imagePath(await shelf.digestOf(bytes.buffer))
            imagePaths[image.id] = path
            pictures.push({ path, base64: toBase64(bytes) })
          }
          return {
            json: project.serializeBookFile({
              run: {
                ...run,
                key: was.run.key ?? run.key,
                fileName: was.run.fileName ?? run.fileName,
                // The shape is written into the book file by \`shape.mjs\`,
                // which never touches this browser's store — so the run
                // here usually has none, and spreading it over the file
                // erased a shape the file had. The Key to Theosophy lost
                // its recorded shape to the next save exactly that way.
                shape: run.shape ?? was.run.shape ?? null
              },
              answers,
              voice: was.voice ?? {},
              notesCheckpoint: was.notesCheckpoint ?? null,
              scan: was.scan ?? null,
              imagePaths
            }),
            pictures,
            key: newest.key
          }
        },
        [REPO, original]
      )
      const { json, pictures } = result
      const path = resolve(REPO, out)

      // Refuse a save that would delete a decision made since this book was
      // loaded.
      //
      // `save` writes the browser's run over the book file wholesale, so a
      // session that loaded a book at ten past and saves it at twenty has
      // written the file as it was at ten past — and every ruling the editor
      // filed from the tablet in between is simply gone, with the commit
      // message saying whatever the session was doing. That is the fault
      // `landed.ts` guards the *app's* flush against, word for word, and the
      // desktop side of the same door had nothing on it at all.
      //
      // It came within one step of happening: a session took the Glossary's
      // `corrections.md` while the editor was ruling in the app, worked out
      // for itself that it must not write `book.json`, and was right. The
      // next session's instinct is not a mechanism.
      //
      // Refusing costs a reload; writing costs work the editor will never
      // know is gone. Rulings are matched by leaf and quote and edits by id,
      // which is what each is keyed by everywhere else. `--force` is for the
      // one case this cannot tell from a loss: a book file being rebuilt on
      // purpose from a run that is meant to supersede it.
      const proposed = JSON.parse(json)
      if (bookPath && bookPath !== '-') {
        const ruleKey = (r) => `${r.pageIndex}\u0000${(r.quote ?? '').trim().toLowerCase()}`
        const had = original.run?.rulings ?? []
        const has = new Set((proposed.run?.rulings ?? []).map(ruleKey))
        const lostRulings = had.filter((r) => !has.has(ruleKey(r)))
        const hasEdits = new Set((proposed.run?.edits ?? []).map((e) => e.id))
        const lostEdits = (original.run?.edits ?? []).filter((e) => !hasEdits.has(e.id))
        if ((lostRulings.length > 0 || lostEdits.length > 0) && !flags.includes('--force')) {
          throw new Error(
            `Refusing to write ${out}: the book file on disk carries ` +
              `${lostRulings.length} ruling(s) and ${lostEdits.length} edit(s) this run does ` +
              'not have, so saving would delete them. That is what it looks like when the ' +
              'editor has been working in the app since this book was loaded. Re-load the ' +
              'book from the shelf and redo the work, or pass `--force` if this run is meant ' +
              'to supersede the file.' +
              (lostRulings.length > 0
                ? ` First ruling that would go: leaf ${lostRulings[0].pageIndex}, ` +
                  `“${(lostRulings[0].quote ?? '').slice(0, 60)}”.`
                : '')
          )
        }
      }
      // Written once and skipped ever after, the scan's own rule: the bytes are
      // named by their content, so a picture already where `load` would find
      // it (beside the book or at the top of the shelf) is that picture, and
      // writing it again would only store it twice. A new one goes beside the
      // book, the first place the rule looks.
      const written = []
      for (const picture of pictures) {
        if (await findPicture(path, picture.path, pictureRule)) continue
        const [target] = await picturePlaces(path, picture.path, pictureRule)
        if (!target) throw new Error(`The shelf's rule refuses the picture name ${picture.path}.`)
        await mkdir(dirname(target), { recursive: true })
        await writeFile(target, Buffer.from(picture.base64, 'base64'))
        written.push(picture.path)
      }
      await writeFile(path, json)
      // A book that was never loaded from a file (one being put on the shelf
      // for the first time) has its sheets beside where it now is. A book
      // that was loaded keeps the file it came from: a copy saved somewhere
      // else does not take its sheets with it. Saved over the file it came
      // from, the fingerprint follows the bytes now there.
      await rememberBookFile(result.key, path, true, sha256(Buffer.from(json, 'utf8')))
      const parsed = proposed
      const verdicts = parsed.answers?.['gate-uncertainties'] ?? {}
      const fixes = Object.entries(verdicts).filter(
        ([id, v]) => /-fix$/.test(id) && v && Object.keys(v).length > 0
      )
      return {
        wrote: path,
        bytes: Buffer.byteLength(json),
        // Named rather than counted, and the ones already there are named too:
        // "3 pictures" beside a book file that is still tens of megabytes says
        // nothing about whether they were carried or referenced, which is the
        // only thing this report exists to answer.
        pictures: pictures.map((p) => p.path),
        picturesWritten: written,
        edits: (parsed.run?.edits ?? []).length,
        leavesJudged: Object.keys(verdicts).filter((id) => /^page-\d+$/.test(id)).length,
        leavesRetyped: fixes.length,
        blocksRetyped: fixes.reduce((n, [, v]) => n + Object.keys(v).length, 0)
      }
    },

    /**
     * Wait for the app to reach a step, or just to stop working.
     *
     * Recon is a real OCR run and the paid steps are real requests, so a
     * controller that fired the next command straight after `open` would be
     * answering the previous gate. `busy` is what the surface reports for
     * exactly this.
     */
    wait: async ([target = 'idle', seconds = '120']) => {
      const until = Date.now() + Number(seconds) * 1000
      let last = null
      while (Date.now() < until) {
        const reply = await run({ op: 'state' })
        last = reply.view
        if (last && !last.busy && (target === 'idle' || last.step === target)) {
          return { step: last.step, title: last.title, waited: true }
        }
        await new Promise((r) => setTimeout(r, 1000))
      }
      return {
        outcome: 'failed',
        reason: `Still at “${last?.step}”${last?.busy ? ` (${last.busy})` : ''} after ${seconds}s.`
      }
    },

    /**
     * Turn the repository bridge on, against the stub above.
     *
     * The same settings a person fills in, written where Settings writes them,
     * so what runs afterwards is the real poll loop and the real transport.
     */
    bridge: async ([session = 'harness']) => {
      await page.evaluate((s) => {
        localStorage.setItem(
          'pdbf.shelf',
          JSON.stringify({ repo: 'local/control', branch: 'main', token: 'github_pat_harness' })
        )
        localStorage.setItem(
          'pdbf.control',
          JSON.stringify({ enabled: true, session: s, repo: '', branch: '', token: '' })
        )
      }, session)
      await page.reload({ waitUntil: 'networkidle' })
      return { bridge: 'on', session }
    },

    /** Write a command into the stubbed inbox, the way a controller would. */
    post: ([session, ...rest]) => {
      const raw = rest.join(' ')
      const commands = JSON.parse(raw)
      const body = JSON.stringify(
        { version: 1, commands: Array.isArray(commands) ? commands : [commands] },
        null,
        2
      )
      repoFiles.set(`control/${session}/inbox.json`, Buffer.from(body).toString('base64'))
      return { wrote: `control/${session}/inbox.json` }
    },

    /** Read back what the app answered. */
    replies: ([session]) => {
      const stored = repoFiles.get(`control/${session}/outbox.json`)
      if (!stored) return { replies: [] }
      return JSON.parse(Buffer.from(stored, 'base64').toString())
    },

    /** A picture of one part of the screen, scrolled into view first. */
    shotOf: async ([selector, name = 'area']) => {
      const target = page.locator(selector).first()
      await target.scrollIntoViewIfNeeded()
      await page.waitForTimeout(200)
      const file = `${OUT}/${name}.png`
      await target.screenshot({ path: file })
      return { wrote: file }
    },

    /** Press a button by its visible text — for UI a command cannot reach. */
    click: async ([...text]) => {
      const label = text.join(' ')
      const button = page.locator('button', { hasText: label }).first()
      await button.click({ timeout: 10000 })
      await page.waitForTimeout(400)
      return { clicked: label }
    },

    /**
     * Render any leaf of the open book, flagged or not.
     *
     * A gate only carries evidence for what it is asking about, which is right
     * on screen and wrong when the job is checking somebody's working: a leaf
     * already accepted has no question, so no `ref`, so no way to look at it.
     * The scan is on the device either way.
     */
    leaf: async ([n, name, dpi = '150', crop = '', ...rest]) => {
      const pageIndex = Number(n)
      const resolution = Number(dpi)
      // `leaf 45 out 300 - whole` renders everything the page draws rather than
      // what its box shows. A scan placed larger than its page box is a leaf
      // this app only half has, and the page-box render gives no sign of it.
      const whole = crop === 'whole' || rest.includes('whole')
      // `x,y,w,h` as fractions of the leaf, for cutting a plate out of a scan:
      // a cover with a later owner's label pasted across the foot, a page with
      // a digitiser's watermark along the bottom. Fractions rather than pixels
      // so the same crop survives a change of resolution.
      const box = (crop === 'whole' ? '' : crop)
        .split(',')
        .map(Number)
        .filter((v) => Number.isFinite(v))
      const url = await page.evaluate(
        // `crop`, never `window`: naming this parameter `window` shadowed the
        // global inside the callback, so the moment every verb started
        // resolving its book through `window.__pdbfPickBook` this one called it
        // on the crop-box array instead and threw for every invocation, cropped
        // or not — taking `crops`, and with it the whole adjudication path,
        // down beside it.
        async ([repo, index, atDpi, crop, wholeImage]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const pdf = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const file = await runStore.loadSourceFile(newest.key)
          if (!file) throw new Error('The scan is not stored on this device.')
          if (crop.length !== 4 && !wholeImage) {
            return pdf.renderPageToObjectUrl(file, index, atDpi)
          }
          const doc = await pdf.openPdf(file)
          const rendered = await pdf.renderPage(doc, index, atDpi, { wholeImage })
          if (crop.length !== 4) {
            const asIs = await new Promise((r) => rendered.canvas.toBlob(r, 'image/png'))
            const url = URL.createObjectURL(asIs)
            rendered.canvas.width = 0
            rendered.canvas.height = 0
            await doc.destroy()
            return url
          }
          const [fx, fy, fw, fh] = crop
          const cut = document.createElement('canvas')
          cut.width = Math.round(rendered.canvas.width * fw)
          cut.height = Math.round(rendered.canvas.height * fh)
          cut
            .getContext('2d')
            .drawImage(
              rendered.canvas,
              Math.round(rendered.canvas.width * fx),
              Math.round(rendered.canvas.height * fy),
              cut.width,
              cut.height,
              0,
              0,
              cut.width,
              cut.height
            )
          rendered.canvas.width = 0
          rendered.canvas.height = 0
          return await new Promise((resolve) =>
            cut.toBlob((b) => resolve(URL.createObjectURL(b)), 'image/png')
          )
        },
        [REPO, pageIndex, resolution, box, whole]
      )
      const bytes = await page.evaluate(async (u) => {
        const res = await fetch(u)
        const buf = new Uint8Array(await (await res.blob()).arrayBuffer())
        URL.revokeObjectURL(u)
        return [...buf]
      }, url)
      const { writeFile } = await import('node:fs/promises')
      const file = `${OUT}/${name ?? `leaf-${String(pageIndex).padStart(3, '0')}`}.png`
      await writeFile(file, Buffer.from(bytes))
      return { wrote: file, pageIndex }
    },

    /**
     * Lay the whole book out and write the PDF, then say what happened.
     *
     * The last thing that was only reachable by clicking through the wizard,
     * and the one that actually decides whether a piece of work is sound. Three
     * things it answers that nothing else can: how many pages the book runs to,
     * whether any footnote or picture could not be placed (`notesDropped` is
     * reported and never silently swallowed, which is the rule the engine is
     * built around), and whether every glyph the text uses has a width in the
     * embedded fonts. That last one is why this exists at all: `renderPdf`
     * raises rather than write a book with holes in it, so a character the
     * faces cannot set is a thrown error here instead of a full em of white
     * space discovered in print.
     *
     * `proof 3 4 120` also writes those pages as PNGs, which is the only
     * honest way to check that a footnote sits where it should.
     *
     * **The look is the book's own.** This used to lay out with
     * `defaultStyleProfile()`, which meant the pages the assistant looked at
     * were set in a typeface, at a size and on a trim the export was never
     * going to use — ornaments off, drop capitals off, running heads from a
     * different pair of answers. A proof of a different book. The design gate's
     * answers travel in the book file, so `appliedLook` rebuilds exactly what
     * the export gate would build from them. A book with none inherits the
     * house look from the top of its shelf (`renderInLook`), and says so.
     *
     * An argument with an `=` in it is a **tweak on top**, in the same ids the
     * gate's "anything you'd change?" panel uses: `proof 40 dropCap=true
     * bodyFontSize=10.5`. It changes this proof only. Deciding a look means
     * writing the answer into the book file, where the app will read it too.
     */
    proof: async ([...wanted]) => {
      const shots = wanted
        .filter((a) => !a.includes('='))
        .map(Number)
        .filter(Number.isFinite)
      // `proof pdf=book.pdf` writes the file the export screen would download.
      // The same bytes this verb has always built and thrown away: the design
      // gate's whole claim is that the preview *is* the PDF, so a book anybody
      // wants to read has to be gettable without opening the app.
      const pdfOut = wanted.find((a) => a.startsWith('pdf='))?.slice(4) ?? null
      // `answers=<book.json>` takes the look from the book file rather than
      // from this browser. The app keeps a book's design answers in
      // `localStorage`, which is per-device — so a book fetched from the shelf
      // onto a machine that has never seen it proofs with the *defaults* and
      // says nothing. It cost two wrong PDFs: Clairvoyance is set in Libre
      // Caslon with drop capitals and ornamented openers, and came out in
      // Crimson Pro with neither, 47 pages short.
      const answersFrom = wanted.find((a) => a.startsWith('answers='))?.slice(8) ?? null
      let fromFile = null
      if (answersFrom) {
        fromFile = (await readJson(resolve(REPO, answersFrom))).answers ?? {}
      }
      // A book with no design answers of its own inherits the house look,
      // kept at the top of the shelf its book file sits on.
      const lookFrom = answersFrom ? resolve(REPO, answersFrom) : (await currentBookFile()).file
      const house = lookFrom ? houseLookBeside(lookFrom, await askShelfMap('houseLookPath')) : null
      const noHouse = lookFrom
        ? 'no house look on the book file’s shelf'
        : 'no book file is known for it, so no shelf was looked in'
      const tweaks = Object.fromEntries(
        wanted
          .filter((a) => a.includes('=') && !a.startsWith('pdf=') && !a.startsWith('answers='))
          .map((a) => {
            const [k, ...v] = a.split('=')
            const raw = v.join('=')
            return [k, raw === 'true' ? true : raw === 'false' ? false : raw]
          })
      )
      const result = await page.evaluate(
        async ([repo, pageNumbers, tweaks, wantPdf, fromFile, house, noHouse]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const wizard = await import(`/@fs${repo}/src/core/wizard/index.ts`)

          const newest = await window.__pdbfPickBook(runStore)
          const run = await runStore.loadRun(newest.key)
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          // The whole edition, not just its title. A copyright page is built
          // from the imprint, the copyright holder, the edition statement, the
          // ISBN and the public-domain notice, and `proof` used to hand over
          // none of them — so the leaf came out blank and looked like a bug in
          // the engine rather than an answer nobody had given. Through
          // `editionFromAnswers`, which is what the export gate itself uses.
          const stored = localStorage.getItem(`pdbf.review.${newest.key}`)
          const saved = fromFile ?? (stored ? JSON.parse(stored) : {})
          const meta = run.transcriptions.flatMap((t) => (t.metadata ? [t.metadata] : []))
          const exportMod = await import(`/@fs${repo}/src/core/export/index.ts`)
          const edition = exportMod.editionFromAnswers({
            title: meta.find((m) => m.title)?.title ?? 'Untitled',
            author: meta.find((m) => m.author)?.author ?? '',
            ...(saved.export ?? {})
          })
          // Through the app's own path rather than a second assembly of the
          // same steps, so this cannot report a book the export would not write.
          // The pixels travel beside the document rather than in it, so they
          // have to be handed over explicitly. Without them a book with plates
          // lays out with the space reserved and every picture reported
          // missing, which is a quieter failure than it sounds: the page count
          // is right, nothing is dropped, and the plate is simply blank.
          const images = new Map((run.images ?? []).map((i) => [i.id, i.bytes]))
          // The same call the design gate and the export make, off the answers
          // the book carries — so a look that proofs here is the look that
          // prints. With none, the house look (`renderInLook`).
          const looks = await import(`/@fs${repo}/src/platform/browser/house-look.ts`)
          const { built, profile, from, design, houseLine, headsQuestion } =
            await looks.renderInLook(doc, {
              own: saved.design,
              house: house ? looks.readHouseLook(house.path, house.text) : null,
              tweaks,
              profileOf: (d) =>
                wizard.appliedLook({ ...wizard.initialState(), styleProfiles: [] }, d).style,
              options: { edition, orphanNotes: 'collect', images }
            })

          const shots = []
          if (pageNumbers.length > 0) {
            const pdfMod = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
            const file = new File([built.bytes], 'proof.pdf', { type: 'application/pdf' })
            const opened = await pdfMod.openPdf(file)
            for (const n of pageNumbers) {
              const rendered = await pdfMod.renderPage(opened, n - 1, 150)
              shots.push([n, rendered.canvas.toDataURL('image/png')])
              rendered.canvas.width = 0
              rendered.canvas.height = 0
            }
          }
          return {
            title: edition.title,
            look: `${profile.trimSize}in · ${profile.bodyFont} ${profile.bodyFontSize}pt · ${
              profile.dropCap ? 'drop cap' : 'no drop cap'
            } · ${profile.ornaments.chapterOpener ?? 'no chapter ornament'} · heads ${
              profile.runningHeads.verso
            }/${profile.runningHeads.recto}`,
            pages: built.pageCount,
            // Where those pages went. A total on its own cannot say why an
            // edition runs to the length it does; the body is the only part it
            // shares with the book it was set from.
            sections: built.sectionPages,
            // Where each chapter opens, so a leaf can be asked for by name
            // rather than found by bisecting the book. `side` is the check
            // that matters when chapters are set to open recto: a right-hand
            // page is an odd one, and one chapter landing verso is the kind of
            // fault nobody sees until the proof copy arrives.
            // With its level: the heads are chosen by what divides the
            // level-1 headings, so a reading that makes its parts level 1
            // is judged by its parts (docs/process/export.md).
            chapters: built.chapterPages.map((c) => ({
              title: c.title,
              level: c.level,
              page: c.pageIndex + 1,
              side: (c.pageIndex + 1) % 2 === 1 ? 'recto' : 'verso'
            })),
            notesPlaced: built.notesPlaced,
            notesCollected: built.notesCollected,
            notesDropped: built.notesDropped,
            // With the page, so a figure can be looked at without bisecting
            // the book for it: `proof <page>` renders the leaf it names.
            imagesPlaced: built.imagesPlaced.map((i) => ({
              id: i.id,
              page: i.pageIndex + 1,
              dpi: Math.round(i.dpi),
              widthIn: Number((i.widthPt / 72).toFixed(2))
            })),
            imagesDropped: built.imagesDropped,
            warnings: built.warnings.length,
            // The first few, with their pages. A count alone cannot tell an
            // overfull line from a figure the engine could not set as asked,
            // and those want different people.
            warningsFirst: built.warnings
              .slice(0, 8)
              .map((w) => ({ page: w.pageIndex + 1, text: w.text })),
            // Characters drawn as an empty box, which every count above is
            // blind to: the Glossary printed its Greek this way for a month.
            unprintable: built.unprintable,
            substitutions: built.substitutions,
            bytes: built.bytes.length,
            // Never silent about this. A book proofed with the defaults looks
            // finished and is not the book.
            designFrom:
              from === 'book'
                ? fromFile
                  ? 'the book file'
                  : 'this browser'
                : from === 'house'
                  ? houseLine
                  : `DEFAULTS — no design answers, and ${houseLine ?? noHouse}`,
            // Inherited, not yet the book's own: `answers` with these as
            // `design`, then `save`, keeps them in the book file.
            ...(from === 'house' ? { inherited: design } : {}),
            // Chapters that open with lists of topics: the owner's question
            // (docs/process/export.md), never the tools' guess.
            ...(headsQuestion ? { askOwner: headsQuestion } : {}),
            // Topic heads shortened to fit, each wanting a short form.
            ...(built.headsShortened
              ? {
                  headsShortened: built.headsShortened.map((h) => ({
                    text: h.text,
                    setAs: h.setAs,
                    pages: h.pageIndexes.map((i) => i + 1)
                  }))
                }
              : {}),
            // Base64 rather than an array of numbers: a three-hundred-page
            // book is megabytes, and a JSON array of bytes is four characters
            // for each of them.
            ...(wantPdf
              ? {
                  pdf: btoa(Array.from(built.bytes, (b) => String.fromCharCode(b)).join(''))
                }
              : {}),
            shots
          }
        },
        [REPO, shots, tweaks, pdfOut !== null, fromFile, house, noHouse]
      )
      const { writeFile } = await import('node:fs/promises')
      const wrote = []
      for (const [n, dataUrl] of result.shots) {
        const file = `${OUT}/proof-${String(n).padStart(3, '0')}.png`
        await writeFile(file, Buffer.from(dataUrl.split(',')[1], 'base64'))
        wrote.push(file)
      }
      delete result.shots
      let wrotePdf = null
      let pdfSha256 = null
      if (pdfOut && result.pdf) {
        const { writeFile } = await import('node:fs/promises')
        const { createHash } = await import('node:crypto')
        const bytes = Buffer.from(result.pdf, 'base64')
        await writeFile(resolve(REPO, pdfOut), bytes)
        wrotePdf = pdfOut
        // The fingerprint of the exact file written, so a kept report is tied
        // to that file: `readiness.mjs --export-report` refuses one that names
        // another PDF, and sends one that names none to a person.
        pdfSha256 = createHash('sha256').update(bytes).digest('hex')
      }
      delete result.pdf
      return { ...result, wrote, ...(wrotePdf ? { wrotePdf, pdfSha256 } : {}) }
    },

    /**
     * Land a transcription that was made in a session, one batch at a time.
     *
     * There is no API any more: the reading happens in a conversation, in
     * batches, by subagents that each see a handful of leaves and die. This is
     * where those batches land, and it is deliberately the only door — a
     * harness that wrote to the store itself would be a second implementation
     * of the one thing that must not have two.
     *
     * Three properties, each of them load-bearing.
     *
     * **Validated through the app's own parser.** Every page goes through
     * `parsePageTranscription`, which is what the API path used and what the
     * schema means. A page that will not parse fails the whole call rather than
     * landing half-read: a partly-understood transcription looks exactly like a
     * whole one and prints with holes in it.
     *
     * **Merged, never replaced.** A batch covering leaves 40 to 47 leaves the
     * other three hundred alone. That is what makes a session that dies or hits
     * a limit cost one batch rather than a book, and it is why `pageIndex` is
     * required on every page instead of being taken from array position — a
     * batch has to be able to say which leaves it is.
     *
     * **Checked against OCR before it is believed.** `verifyPage` compares each
     * page to what Tesseract read off the same leaf. OCR is not a language
     * model, so it has no shared blind spots with whoever wrote the batch, and
     * with the API gone it is the only independent witness left. The findings
     * are reported, not enforced — this is a place to look, not a gate — but a
     * batch that comes back with half its leaves flagged is a batch to re-read.
     * What *is* enforced is that the check can run: leaves no cached reading
     * covers are refused, naming `drive.mjs recon`, unless the session passes
     * `--without-ocr-check` (`ocrGateRefusal`). A book with no scan is never
     * refused; its report says the check does not apply.
     */
    transcribe: async (argv) => {
      // `--without-ocr-check` lands leaves no cached reading covers, said in
      // as many words; without it they are refused (`ocrGateRefusal`).
      const flags = argv.filter((a) => a.startsWith('--'))
      const withoutCheck = flags.includes('--without-ocr-check')
      const [scanPath, pagesPath, mode = 'merge'] = argv.filter((a) => !a.startsWith('--'))
      if (!scanPath || !pagesPath || flags.some((f) => f !== '--without-ocr-check')) {
        throw new Error('transcribe <scan.pdf> <pages.json> [merge|replace] [--without-ocr-check]')
      }
      const { stat } = await import('node:fs/promises')
      // `-` means the book this session is working on, resolved the way every
      // other verb resolves it. A scan loaded in an earlier session lives in
      // the store and nowhere on this filesystem, so demanding a path made the
      // one verb that lands work unusable on exactly the books that have any.
      let file = null
      if (scanPath !== '-') {
        const meta = await stat(resolve(REPO, scanPath))
        file = {
          name: basename(scanPath),
          size: meta.size,
          lastModified: Math.floor(meta.mtimeMs)
        }
      }
      const raw = await readJson(resolve(REPO, pagesPath))
      const pages = Array.isArray(raw) ? raw : (raw.pages ?? [])
      if (!Array.isArray(pages) || pages.length === 0) {
        throw new Error(`${pagesPath}: no pages. Expected an array, or { "pages": [...] }.`)
      }

      return page.evaluate(
        async ([repo, named, pages, replace, withoutCheck]) => {
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const schema = await import(`/@fs${repo}/src/core/transcribe/index.ts`)
          const coherence = await import(`/@fs${repo}/src/core/coherence/index.ts`)
          const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const pdfMod = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)

          // `findRunForFile` rather than `fileKey`, because the app itself
          // opens books that way and a batch has to land in the run the app
          // will open. The timestamp is the one part of a key that moves for
          // reasons having nothing to do with the book — a re-download, a
          // restore, a sync — and Playwright's `setInputFiles` and Node's
          // `stat` need not agree on it to the millisecond. Keying on the exact
          // triple alone put this batch in a run of its own that nothing would
          // ever open: no error, no book, and a session that believed it had
          // just filed a leaf.
          const current = named ? null : await window.__pdbfPickBook(runStore)
          if (!named && !current) throw new Error('No book on this device to land this batch in.')
          const file = named ?? {
            name: current.fileName,
            size: Number(current.key.split('\u0000')[1] ?? 0),
            lastModified: Number(current.key.split('\u0000')[2] ?? 0)
          }
          // The *whole* run, not the summary `__pdbfPickBook` hands back.
          // `held` is what every field of the held run is carried from, and a
          // summary has no `transcriptions`, no `edits` and no `rulings` — so
          // reading one here made the merge believe it was starting a fresh
          // book and silently threw away twelve leaves, two corrections and
          // three rulings. It reported `landed: 72` while doing it.
          const existing = named
            ? await runStore.findRunForFile(file)
            : { run: await runStore.loadRun(current.key), key: current.key }
          const key = existing?.key ?? project.fileKey(file)
          const foundBy = !existing
            ? 'nothing on this device — this batch starts a new run'
            : !named
              ? 'the book this session is working on'
              : existing.key === project.fileKey(file)
                ? 'name, size and date'
                : 'name and size — the stored date differs'

          // Parsed before anything is *written*, so a bad batch changes
          // nothing. The run lookup above runs first and is deliberately a
          // read: the whole batch has to be understood before a single page of
          // it lands, because a partly-understood transcription looks exactly
          // like a whole one and prints with holes in it. If a write is ever
          // added above this line, that property is gone.
          const parsed = pages.map((entry, i) => {
            const at = entry?.pageIndex
            if (typeof at !== 'number' || !Number.isInteger(at) || at < 0) {
              throw new Error(
                `Page ${i + 1} of this batch has no pageIndex. ` +
                  'A batch must say which leaves it read; position in the array is not that.'
              )
            }
            return {
              ...schema.parsePageTranscription(entry, at),
              pageIndex: at,
              _draftNotes: schema.carriesDraftNotes(entry)
            }
          })

          const held = existing?.run ?? null

          // The guard that would have caught the above, and catches the next
          // one of its shape. A run exists at this key and yet nothing was
          // read back from it: whatever is wrong, merging now writes a book
          // with only this batch in it and calls that a merge.
          if (!held && (await runStore.loadRunSummary(key))) {
            throw new Error(
              `A run is stored at this key and could not be read back, so merging ` +
                `this batch would replace ${
                  (await runStore.loadRunSummary(key))?.pageCount ?? 'every'
                } leaf of it with the ${pages.length} here. Nothing was written.`
            )
          }
          // The independent witness, read before anything is written, so a
          // batch no reading covers is refused with nothing changed. Cached
          // OCR only: re-reading the scan here would turn landing a batch into
          // a ten-minute job. A book with no scan (an EPUB) is never refused:
          // the check does not apply to it, and the report says why.
          const leaves = [...new Set(parsed.map((p) => p.pageIndex))]
          const doesNotApply = project.reconDoesNotApply({
            fileName: file.name,
            shape: held?.shape
          })
          const cached = doesNotApply ? null : await cacheMod.loadReconCache(key, recon.BOOK_RECON)
          const refusal = project.ocrGateRefusal({
            doesNotApply,
            reading: cached,
            leaves,
            withoutCheck
          })
          if (refusal) throw new Error(refusal)
          // How long the book is, or 0 when nobody knows — never a floor.
          // A floor stored is a floor read back next time as a known number,
          // which is how `complete: true` came out of a book sixteen leaves
          // into three hundred. `mergeBatchIntoRun` refuses to persist a guess.
          // `leafCount`, never `pageCount`. The wizard writes the *read* count
          // into `pageCount` when it checkpoints a partial reading, and taking
          // that for the book's length reported sixteen leaves of a
          // three-hundred-leaf book as finished.
          let pageCount = held?.leafCount ?? 0
          let countFrom = 'the run already on this device'
          if (!pageCount) {
            const source = await runStore.loadSourceFile(key)
            if (source) {
              pageCount = (await pdfMod.openPdf(source)).numPages
              countFrom = 'the scan'
            } else {
              // The open book, if it is this one. `open` hands the scan to the
              // app without storing it — only `load` stores — so a book being
              // worked on right now routinely has no source file in the store
              // while the app knows perfectly well how many leaves it has.
              //
              // Name *and* size. Name alone is what `keyMatchesFile` forbids in
              // as many words — two scans of the same title share a name
              // constantly — and matching on it here would take an eight-leaf
              // sample's page count for a three-hundred-leaf book.
              const view = window.__pdbfAgent?.run
                ? (await window.__pdbfAgent.run({ op: 'state' }))?.view
                : null
              if (
                view &&
                view.fileName === file.name &&
                view.fileSize === file.size &&
                view.pageCount > 0
              ) {
                pageCount = view.pageCount
                countFrom = 'the book open in the app'
              } else {
                countFrom = 'nothing here knows how long the book is'
              }
            }
          }

          // The merge, the carry-across and every number in the report are a
          // pure function in core — `src/core/project/merge-batch.ts`. They
          // lived here, inside `page.evaluate`, which made them untestable by
          // construction, and three of the four bugs found in them were the
          // same shape: a field claiming a check had happened, or a book was
          // finished, when neither was true. They are unit tests now.
          // The draft's own annotations, stripped before anything is stored: a
          // transcription is not the place for the list of things a draft
          // guessed. Counted first, because a batch still carrying them has
          // very likely not been checked against the render.
          const unchecked = parsed.filter((p) => p._draftNotes).map((p) => p.pageIndex)
          const clean = parsed.map((page) => {
            const stripped = { ...page }
            delete stripped._draftNotes
            return stripped
          })

          const merged = project.mergeBatchIntoRun({
            held,
            parsed: clean,
            key,
            fileName: file.name,
            pageCount,
            replace
          })
          const run = project.createSavedRun(merged.init)
          const saved = await runStore.saveRun(run)

          // The independent witness, `cached` above: each landed leaf against
          // the words OCR read off the same page.
          const checked = []
          // Distinct leaves, not batch entries: `parsed.length` counted an
          // entry twice when a batch named a leaf twice, so `ocr` claimed three
          // leaves checked where one had landed.
          const compared = new Set()
          const wordless = new Set()
          if (cached) {
            for (const p of parsed) {
              const words = cached.words.filter((w) => w.pageIndex === p.pageIndex)
              // No cached words for this leaf is not a pass. Counted apart, so
              // `ocr` cannot report "checked" over leaves nothing was compared
              // against — a check that claims success on work it skipped is
              // worse than no check, because it stops anyone looking again.
              if (words.length === 0) {
                wordless.add(p.pageIndex)
                continue
              }
              compared.add(p.pageIndex)
              const findings = schema.verifyPage(p, words)
              if (findings.length > 0) {
                checked.push({
                  pageIndex: p.pageIndex,
                  findings: findings.map((f) => ({ code: f.code, detail: f.detail }))
                })
              }
            }
            recon.releaseRecon(cached)
          }

          return {
            saved,
            // Never "landed" over a failed save. "Landed" means "is in the
            // store", and saying it after `saveRun` returned false is the same
            // untruth as reporting a check that never ran.
            ...(saved
              ? merged.report
              : {
                  landed: 0,
                  why: 'The run could not be written — a full quota, or storage off. Nothing landed.'
                }),
            pageCountFrom: countFrom,
            matchedRunBy: foundBy,
            queriesRaised: clean.reduce((n, p) => n + (p.queries?.length ?? 0), 0),
            // Not a refusal — a reader may have checked a leaf and left the
            // list alone — but a draft landed uncorrected is the one thing this
            // door exists to make hard, so it is never silent.
            ...(unchecked.length > 0
              ? {
                  stillCarriesDraftNotes: unchecked,
                  check:
                    "These leaves arrived with the draft's `structural` list still on them. Was the draft checked against the render?"
                }
              : {}),
            ocr: project.ocrReport({
              doesNotApply,
              reading: cached !== null,
              leaves: leaves.length,
              compared: compared.size,
              wordless: [...wordless].sort((a, b) => a - b),
              withoutCheck
            }),
            flagged: checked,
            // A runover given a marker of its own is a note with no mark in the
            // body, and the pairing is positional: it waits, takes the next
            // mark of its marker anywhere in the book, and moves every note of
            // that marker after it by one. Leaf 330 of Isis Vol. I did that to
            // 239 † notes. Named the moment the leaf lands, over the leaves
            // that landed, because a check that has to be remembered is the
            // check that is not run. A floor, not a verdict — the leaf decides.
            continuationShaped: coherence.checkNoteContinuations(parsed),
            // The conversion damage on the leaves that just landed: garbled
            // Greek, a table set as prose, a mark a note prints of its own.
            // On *The Secret Doctrine* all three were found by a sweep weeks
            // after the leaves were read, and each was cheaper on its leaf.
            // Over the assembled book, because a seam joins leaves; reported
            // for the landed leaves only. PROCESS-reading, Stage 4b.
            damage: await (async () => {
              if (!saved) return null
              const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
              const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
              const doc = editsMod.applyEdits(
                assemble.assembleBook(run.transcriptions),
                run.edits ?? []
              )
              const landed = new Set(parsed.map((p) => p.pageIndex))
              const here = coherence
                .checkDamage(doc)
                .filter((f) => f.kind !== 'italics-absent' && f.pages.some((p) => landed.has(p)))
              const by = {}
              for (const f of here) by[f.kind] = (by[f.kind] ?? 0) + 1
              return {
                total: here.length,
                by,
                first: here.slice(0, 12).map((f) => `${f.kind} ${f.blockId}: ${f.found}`)
              }
            })()
          }
        },
        [REPO, file, pages, mode === 'replace', withoutCheck]
      )
    },

    /**
     * Every way the book disagrees with itself, deterministically.
     *
     * The free half of the coherence work, and the half that runs first: a
     * name spelled two ways, a word or a line set twice, a quotation that never
     * closes, a cross-reference to a chapter the book has not got. No model, no
     * spend, and nothing here proposes a reading — each finding is a place
     * where the book contradicts itself, which is a fact about the text rather
     * than an opinion about it, so it needs somebody to look rather than a
     * second reader to adjudicate.
     *
     * Runs over the *assembled* document, because a doubled line and a name
     * variant both live at page seams and a raw leaf cannot show you a seam.
     */
    /**
     * The note apparatus, counted.
     *
     * "A note that cannot be placed is reported, never dropped" is the rule,
     * and until now nothing in this driver could say how many there were or how
     * many were adrift — `body` hands back blocks and divisions, and assembly
     * takes footnotes *out* of the block flow, so a book could lose half its
     * notes to a marker convention and every report here would stay green.
     * CLAUDE.md's standing question — has this book got the apparatus the last
     * one got? — had no way to be asked.
     *
     * Orphaned means the note's marker appears nowhere in the body, so the
     * engine cannot place it and prints it as a collected endnote at the back.
     * A handful is normal in a book whose reference marks OCR mangles; a run of
     * them on one leaf usually means the markers on that leaf were assigned in
     * the wrong order, and the leaf numbers are here so somebody can go and
     * look rather than nod at a total.
     */
    notes: async (argv) => {
      // `notes [out] [--full]` — with `--full` each record carries the note's
      // whole text in the notation `sweep` matches against, because `body`
      // hands back blocks only and a count taken without the notes is not a
      // count of the book.
      const full = argv.includes('--full')
      const out = argv.find((a) => !a.startsWith('--')) ?? ''
      const found = await page.evaluate(
        async ([repo, full]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const markup = await import(`/@fs${repo}/src/core/transcribe/markup.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const run = await runStore.loadRun(newest.key)
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          return doc.footnotes.map((n) => ({
            id: n.id,
            marker: n.originalMarker,
            pageIndex: n.pageIndex,
            orphaned: n.orphaned,
            words: n.text.split(/\s+/u).filter(Boolean).length,
            opening: n.text.slice(0, 60),
            ...(full
              ? { text: markup.withMarkup(n.text, n.emphasis, n.strong, n.smallCaps, n.parts) }
              : {})
          }))
        },
        [REPO, full]
      )
      if (out) {
        const { writeFile } = await import('node:fs/promises')
        await writeFile(resolve(REPO, out), JSON.stringify(found, null, 1))
      }
      const orphaned = found.filter((n) => n.orphaned)
      const byMarker = {}
      for (const n of found) byMarker[n.marker] = (byMarker[n.marker] ?? 0) + 1
      const perLeaf = {}
      for (const n of orphaned) perLeaf[n.pageIndex] = (perLeaf[n.pageIndex] ?? 0) + 1
      return {
        ...(out ? { wrote: out } : {}),
        notes: found.length,
        leavesWithNotes: new Set(found.map((n) => n.pageIndex)).size,
        byMarker,
        orphaned: orphaned.length,
        // Named, not counted. A run of orphans on one leaf is a marker sequence
        // gone wrong and is worth a person; a scatter of ones is ordinary.
        orphanedLeaves: Object.entries(perLeaf)
          .map(([leaf, n]) => ({ leaf: Number(leaf), notes: n }))
          .sort((a, b) => b.notes - a.notes || a.leaf - b.leaf)
      }
    },

    /**
     * What the engine actually paired: each reference mark, the words it sits
     * on, and the note that claimed it.
     *
     * `checkFootnotePairing` counts marks against notes **per leaf**, which is
     * the right question to ask of a transcription and the wrong one to ask
     * after a correction: a correction is keyed to an assembled block, and an
     * assembled block that crosses a page seam belongs to two leaves at once.
     * So the counting check can only ever be run over the pristine reading, and
     * it goes on naming leaves whose fault has since been fixed.
     *
     * This asks the other question, over the book as it will print. It does not
     * re-derive the rule — it reads `prepareFootnotes`' own output, which is
     * what the page is set from — so a pairing it reports right is right. Each
     * row carries the tail of the body text before the mark and the head of the
     * note, because a note set under the wrong reference is obvious when the
     * two are on one line and invisible in any count.
     *
     * Bare marks go in, and must: a declaration this did not carry would make
     * the check report the fault it was written to prove fixed. That happened
     * — this verb predates the declaration by an hour and said nothing had
     * changed after one was made.
     *
     * `pairs [out.json] [leaf...]` — the whole book, or only references whose
     * block began on the named leaves.
     */
    pairs: async ([out = '', ...only]) => {
      const wanted = only.map(Number).filter(Number.isFinite)
      const found = await page.evaluate(
        async ([repo, leaves]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const notesMod = await import(`/@fs${repo}/src/core/layout/footnotes.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const run = await runStore.loadRun(newest.key)
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          const prepared = notesMod.prepareFootnotes(doc.blocks, doc.footnotes, doc.bareMarks)
          const byId = new Map(doc.footnotes.map((n) => [n.id, n]))
          const rows = []
          doc.blocks.forEach((block, i) => {
            const leaf = block.sourcePages?.[0]
            if (leaves.length > 0 && !leaves.includes(leaf)) return
            const out = prepared.blocks[i]
            if (!out) return
            // `wordIndex` counts words in the *rewritten* text, which is the
            // text with the original marker taken out — so the words before it
            // are the words the reader meets before the mark.
            const words = out.text.split(/\s+/u).filter(Boolean)
            for (const ref of out.references) {
              const note = prepared.notes.get(ref.noteId)
              rows.push({
                leaf,
                blockId: block.id,
                mark: ref.mark,
                printed: byId.get(ref.noteId)?.originalMarker ?? null,
                before: words.slice(Math.max(0, ref.wordIndex - 9), ref.wordIndex + 1).join(' '),
                note: (note?.text ?? '').slice(0, 90)
              })
            }
          })
          return {
            references: rows.length,
            notes: doc.footnotes.length,
            // A note whose marker is nowhere in the body. It is collected as an
            // endnote rather than dropped, and it is the one number here that
            // should be read before the rows.
            orphans: prepared.orphans.map((n) => ({
              marker: n.originalMarker,
              leaf: n.pageIndex,
              opening: n.text.slice(0, 70)
            })),
            rows
          }
        },
        [REPO, wanted]
      )
      if (out) {
        const { writeFile } = await import('node:fs/promises')
        await writeFile(out, JSON.stringify(found, null, 1))
      }
      return {
        ...(out ? { wrote: out } : {}),
        references: found.references,
        notes: found.notes,
        orphaned: found.orphans.length,
        orphans: found.orphans,
        ...(out ? {} : { rows: found.rows })
      }
    },

    consistency: async ([out = 'consistency.json', which = 'edited']) => {
      // `consistency out.json pristine` runs over the transcription before any
      // correction. That is the *normal* occasion for these checks — they exist
      // to find what wants correcting — and running only over the edited text
      // means a check can only ever confirm that work already done was done.
      const found = await page.evaluate(
        async ([repo, which]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const coherence = await import(`/@fs${repo}/src/core/coherence/index.ts`)
          const quotes = await import(`/@fs${repo}/src/core/layout/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const run = await runStore.loadRun(newest.key)
          const bare = assemble.assembleBook(run.transcriptions)
          const doc = which === 'pristine' ? bare : editsMod.applyEdits(bare, run.edits ?? [])
          // Through the quote pass first, because the unclosed-quote check
          // counts printer's marks: a straight mark opens and closes with the
          // same character and cannot be counted at all.
          return coherence.checkConsistency(quotes.withTypographicQuotes(doc))
        },
        [REPO, which]
      )
      const { writeFile } = await import('node:fs/promises')
      await writeFile(out, JSON.stringify(found, null, 1))
      const byKind = {}
      for (const f of found) byKind[f.kind] = (byKind[f.kind] ?? 0) + 1
      return { wrote: out, over: which, findings: found.length, byKind }
    },

    /**
     * The book cut into chapters, ready for readers who each see one.
     *
     * A three-hundred-page book will not fit in one context and should not: the
     * failure this pass exists to avoid is a reader who has absorbed an author
     * so thoroughly it can write him. A chapter is the unit because coherence is
     * what is being tested and a chapter is a thing that coheres.
     *
     * The register travels with every chunk — the names and terms the book has
     * already established, drawn from its own text. Without it each reader meets
     * "Panchadasi" and "akasha" cold and files them as incoherent, which is the
     * commonest way a sense pass drowns in findings nobody wants.
     */
    chunks: async ([given]) => {
      const out = await workTarget('chunks.json', given)
      const built = await page.evaluate(
        async ([repo]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const coherence = await import(`/@fs${repo}/src/core/coherence/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const run = await runStore.loadRun(newest.key)
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          return coherence.chunkForSense(doc)
        },
        [REPO]
      )
      const { writeFile } = await import('node:fs/promises')
      await writeFile(out, JSON.stringify(built, null, 1))
      return {
        wrote: out,
        chunks: built.chunks.length,
        words: built.chunks.reduce((n, c) => n + c.words, 0),
        register: built.register.length,
        chapters: built.chunks.map((c) => ({ title: c.title, blocks: c.blocks.length }))
      }
    },

    /**
     * Every passage the book prints twice, and where the two copies disagree.
     *
     * The second witness for a book that has no pixels. Two copies of one
     * sentence a hundred leaves apart were converted independently, so where
     * they point a word two different ways, one of them is wrong — and the
     * book said so itself, for nothing.
     *
     * Measured on the finished _Patterns_ Vol. I: 1,535 blocks, **12 repeated
     * passages, 6 of which point a word two ways**, in a fifth of a second.
     * Two of the six corroborate a `damage` finding that was `shape` on its
     * own evidence, which is the promotion this exists for.
     *
     * A repeated passage is **not** a fault — that book is a training manual
     * and sets its examples out again on purpose. Only a pointing difference
     * is reported as one; words present in one copy and not the other are
     * listed under it as the author's own revision.
     *
     *   parallels               write parallels.md beside the book file
     *   parallels out.md        somewhere else, outside this repository
     */
    parallels: async (args) => {
      const { target: out } = await sheetTarget(
        'parallels.md',
        args.find((a) => !a.startsWith('--'))
      )
      const built = await page.evaluate(
        async ([repo]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const coherence = await import(`/@fs${repo}/src/core/coherence/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const run = await runStore.loadRun(newest.key)
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          const found = coherence.findParallels(doc)
          const text = new Map(doc.blocks.map((b) => [b.id, b.text.replace(/<[^>]*>/gu, '')]))
          return {
            pairs: found.map((p) => ({
              here: p.here,
              there: p.there,
              similarity: p.similarity,
              pointing: p.pointing,
              wording: p.wording,
              hereText: text.get(p.here) ?? '',
              thereText: text.get(p.there) ?? ''
            }))
          }
        },
        [REPO]
      )
      const pointed = built.pairs.filter((p) => p.pointing.length > 0)
      const lines = [
        '# Passages the book prints twice',
        '',
        'Two copies of one passage were converted independently, so where they',
        'point a word two different ways one of them is wrong — and no',
        'photograph was needed to say so.',
        '',
        '**A repeat is not a fault.** Only a pointing difference is. Words one',
        'copy has and the other lacks are listed under it as the revision they',
        'usually are.',
        '',
        `${built.pairs.length} repeated · **${pointed.length} pointing the same word two ways**.`,
        '',
        '---',
        ''
      ]
      for (const p of pointed) {
        lines.push(
          `## \`${p.here}\` against \`${p.there}\` — ${(p.similarity * 100).toFixed(1)}% the same words`,
          ''
        )
        for (const d of p.pointing) lines.push(`- \`${d.here}\` here, \`${d.there}\` there`)
        if (p.wording.length > 0) {
          lines.push('', 'Wording, which is usually the author:')
          for (const d of p.wording)
            lines.push(`- \`${d.here || '(nothing)'}\` here, \`${d.there || '(nothing)'}\` there`)
        }
        lines.push('', `> ${p.hereText}`, '', `> ${p.thereText}`, '')
      }
      await writeFile(out, lines.join('\n'))
      return {
        wrote: out,
        repeated: built.pairs.length,
        pointing: pointed.length,
        rows: pointed.map((p) => ({
          here: p.here,
          there: p.there,
          differences: p.pointing.map((d) => `${d.here} | ${d.there}`)
        }))
      }
    },

    /**
     * What a reader is handed in place of a crop, on a book with no pixels.
     *
     * `crops` is the safeguard of the sense pass and it does not work on a
     * born-digital PDF: rendering such a leaf draws the **text layer again**,
     * so the adjudicator is given back the exact characters the finding was
     * raised on and asked whether that is what the page says. It will agree,
     * every time. A pass that reports a book adjudicated that way has
     * manufactured confidence, which is worse than adjudicating nothing.
     *
     * So this is the other door, and it carries the same strip: the paragraph,
     * the paragraphs either side, and every passage the book prints in nearly
     * the same words with the differences named — and **no `why`, no
     * `expected`**. Shown a proposed reading a model confirms; shown the
     * evidence it reads.
     *
     * What it cannot do is promise what a crop promises. A parallel passage is
     * a real second witness and settles a finding outright; the neighbouring
     * paragraphs are context, and a finding they merely make plausible is a
     * **query for the editor**, not a correction. The manifest says which is
     * which by whether `parallels` is empty.
     *
     * Named apart from `witness`, which is a different and stronger thing: a
     * second **digitisation** of the same book by somebody else. Where one can
     * be had, reach for it first — it shares no blind spots with our reading
     * at all, where this shares every one a single conversion introduced
     * twice. Two things called `witness` is how a tool stops being one tool.
     *
     *   concordance findings.json [out.json]
     */
    concordance: async ([path = 'findings.json', given]) => {
      const out = await workTarget('concordance.json', given)
      const raw = await readJson(workInput(path))
      const built = await page.evaluate(
        async ([repo, raw]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const coherence = await import(`/@fs${repo}/src/core/coherence/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const run = await runStore.loadRun(newest.key)
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          const findings = raw.map((f, i) => coherence.parseSenseFinding(f, i))
          const blocks = new Map(doc.blocks.map((b) => [b.id, b.text]))
          const located = coherence.locateFindings(findings, blocks)
          const unplaced = located.filter((f) => f.at === null)
          // Only the place and the words travel. Passing the finding itself
          // would carry `why` and `expected` into the manifest, which is the
          // one thing this door exists to prevent.
          const places = located
            .filter((f) => f.at !== null)
            .map((f) => ({ blockId: f.blockId, quote: f.quote }))
          return {
            concordance: coherence.concordanceFor(places, doc),
            unplaced: unplaced.map((f) => ({ blockId: f.blockId, quote: f.quote }))
          }
        },
        [REPO, raw]
      )
      await writeFile(out, JSON.stringify(built.concordance, null, 1))
      const withParallel = built.concordance.filter((w) => w.parallels.length > 0).length
      return {
        wrote: out,
        places: built.concordance.length,
        settledByAParallel: withParallel,
        contextOnly: built.concordance.length - withParallel,
        unplaced: built.unplaced,
        note:
          'No hypothesis in the manifest. Ask only what the book says. ' +
          'A place with no parallel has context and no second reader: it raises ' +
          'a query for the editor, never a correction.'
      }
    },

    /**
     * A crop for every finding, and a manifest that does **not** carry the guess.
     *
     * This is the safeguard, in the one place it can be enforced rather than
     * asked for. Shown a crop and a proposed reading, a model confirms; shown a
     * crop alone, it reads. The difference is invisible in the output and total
     * in what it is worth — so `expected` and `why` are stripped here, and the
     * adjudicator is handed the leaf, the span as the book currently has it, and
     * one question: what does the paper say?
     *
     * A finding whose quote is not in the block it names comes back `unplaced`
     * and gets no crop. That is a paraphrase rather than a quotation, and a
     * paraphrase cannot be cropped, so it cannot be adjudicated, so it must not
     * be acted on.
     */
    crops: async ([path = 'findings.json', dir = 'crops', dpi = '200']) => {
      const { writeFile, mkdir } = await import('node:fs/promises')
      const raw = await readJson(resolve(REPO, path))
      const { shape, located } = await page.evaluate(
        async ([repo, raw]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const coherence = await import(`/@fs${repo}/src/core/coherence/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          const run = await runStore.loadRun(newest.key)
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          const findings = raw.map((f, i) => coherence.parseSenseFinding(f, i))
          const blocks = new Map(doc.blocks.map((b) => [b.id, b.text]))
          const pages = new Map(doc.blocks.map((b) => [b.id, b.sourcePages]))
          return {
            shape: run.shape ?? null,
            located: coherence.locateFindings(findings, blocks).map((f) => ({
              blockId: f.blockId,
              quote: f.quote,
              at: f.at,
              pages: [...(pages.get(f.blockId) ?? [])]
            }))
          }
        },
        [REPO, raw]
      )
      // On a book with no pixels a "crop" is the text layer drawn again: the
      // adjudicator is handed back the characters the finding was raised on
      // and asked whether that is what the page says, agrees every time, and
      // the pass reports a book adjudicated against itself. Refused by the
      // shape rather than by a session remembering (docs/FLOW.md).
      if (shape && !shape.pixels) {
        throw new Error(
          `This book has no pixels (${shape.textLayer} text, ${shape.how}), so a crop of a leaf is ` +
            'not evidence. Use `concordance` — the paragraph, its neighbours and its parallels — ' +
            'and raise a query where the book cannot answer.'
        )
      }

      // Crops go beside every other rendered leaf, under the driver's own
      // output directory, so one `.gitignore` line covers all of them.
      const into = `${OUT}/${dir}`
      await mkdir(resolve(REPO, into), { recursive: true })
      const manifest = []
      const unplaced = []
      for (const [i, f] of located.entries()) {
        if (f.at === null || f.pages.length === 0) {
          unplaced.push({ blockId: f.blockId, quote: f.quote })
          continue
        }
        const leaves = []
        for (const n of f.pages) {
          const stem = `${dir}/f${String(i).padStart(3, '0')}-leaf${n}`
          await handlers.leaf([String(n), stem, dpi])
          leaves.push(`${OUT}/${stem}.png`)
        }
        // What the adjudicator is given: the leaves, and the span as the book
        // currently has it. No reason, and above all no hypothesis.
        manifest.push({ blockId: f.blockId, quote: f.quote, leaves })
      }
      const at = `${into}/manifest.json`
      await writeFile(at, JSON.stringify(manifest, null, 1))
      return {
        wrote: at,
        cropped: manifest.length,
        unplaced,
        note: 'The manifest carries no hypothesis. Ask only what the paper says.'
      }
    },

    /**
     * The sheet a person reads before anything reaches the book.
     *
     * The last gate, and the only one that is not a model. Every finding with
     * its crop, what the paper was read to say, what was proposed, and what the
     * two together came to — in one place, so that looking is cheap. The ledger
     * at the foot is what says whether the pass is earning its keep: a hundred
     * findings of which sixty survive is a good check, and a hundred of which
     * fifteen survive is noise wearing a check's clothes.
     *
     * `review [findings.json] [verdicts.json] [out.md]`: the sheet is
     * `sense.md` beside the book file, or `out.md` outside this repository.
     */
    review: async ([findingsPath = 'findings.json', verdictsPath = 'verdicts.json', given]) => {
      const { target: out } = await sheetTarget('sense.md', given)
      const { writeFile } = await import('node:fs/promises')
      const rawFindings = await readJson(resolve(REPO, findingsPath))
      const rawVerdicts = await readJson(resolve(REPO, verdictsPath))
      const built = await page.evaluate(
        async ([repo, rawFindings, rawVerdicts]) => {
          const coherence = await import(`/@fs${repo}/src/core/coherence/index.ts`)
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          const run = await runStore.loadRun(newest.key)
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          const findings = rawFindings.map((f, i) => coherence.parseSenseFinding(f, i))
          const verdicts = rawVerdicts.map((v, i) => coherence.parseVerdict(v, i))
          const blocks = new Map(doc.blocks.map((b) => [b.id, b.text]))
          // Unplaced findings are set aside rather than settled. Their quote is
          // not in the block they name, so no crop was ever cut and nothing
          // adjudicated them — settling them would report a crop that could not
          // be read, which is a different fault wanting different work.
          const located = coherence.locateFindings(findings, blocks)
          const unplaced = located.filter((f) => f.at === null)
          const placed = located.filter((f) => f.at !== null)
          const settled = coherence.settleAll(placed, verdicts)
          return {
            settled,
            unplaced: unplaced.map((f) => ({
              blockId: f.blockId,
              quote: f.quote,
              kind: f.kind,
              why: f.why
            })),
            ledger: coherence.scoreSense(settled, unplaced.length)
          }
        },
        [REPO, rawFindings, rawVerdicts]
      )

      const order = { corrected: 0, unreadable: 1, 'as-printed': 2 }
      const rows = [...built.settled].sort((a, b) => order[a.outcome] - order[b.outcome])
      const lines = ['# The sense pass, for reading', '']
      const l = built.ledger
      const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
      lines.push(
        `${l.raised} raised · **${plural(l.corrected, 'correction', 'corrections')}** · ` +
          `${l.asPrinted} as printed · ${l.unreadable} unreadable · ${l.unplaced} unplaced`,
        '',
        l.precision === null
          ? 'Nothing adjudicated yet, so no precision to report.'
          : `Precision ${(l.precision * 100).toFixed(0)}% of what was judged. ` +
              `The hypothesis was right ${l.hypothesisAgreed} of ${l.corrected} times.`,
        '',
        '---',
        ''
      )
      for (const row of rows) {
        const f = row.finding
        lines.push(`## ${row.outcome} — \`${f.blockId}\` (${f.kind})`, '')
        lines.push(`**The book has:** ${f.quote}`, '')
        if (row.verdict?.legible) lines.push(`**The paper says:** ${row.verdict.reads}`, '')
        else lines.push('**The paper:** could not be read.', '')
        lines.push(`**Why it was raised:** ${f.why}`, '')
        if (f.expected) {
          lines.push(
            `**Proposed** (a guess, and not what would be applied): ${f.expected}` +
              (row.outcome === 'corrected' && !row.hypothesisAgreed ? ' — and it was wrong.' : ''),
            ''
          )
        }
        if (row.correction) lines.push(`**Would become:** ${row.correction}`, '')
        lines.push('')
      }
      if (built.unplaced.length > 0) {
        lines.push(
          '## Could not be located',
          '',
          'The quoted words are not in the block named, so no crop could be cut and',
          'nothing has adjudicated these. A paraphrase rather than a quotation —',
          'nothing here may be acted on.',
          ''
        )
        for (const f of built.unplaced) {
          lines.push(`- \`${f.blockId}\` (${f.kind}) — “${f.quote}” · ${f.why}`)
        }
        lines.push('')
      }
      await writeFile(out, lines.join('\n'))
      return { wrote: out, ...built.ledger }
    },

    /**
     * The book as it will be set, one block to a record.
     *
     * The gates show a leaf at a time and the export shows a PDF; neither is
     * the thing a proofreader actually needs, which is the running text with
     * the corrections already in it and a handle on every block. The handle is
     * the point: a `text` edit is keyed to an *assembled* block and carries
     * that block's whole text, so a correction typed against a raw page would
     * silently truncate a paragraph the seam had joined. This hands back the
     * ids and the strings an edit must be written in terms of — emphasis
     * included, as the `<i>` tags `applyEdits` reads back — so a list of fixes
     * can be checked before any of it is written.
     */
    body: async ([given]) => {
      const out = await workTarget('body.json', given)
      const doc = await readBody()
      const { writeFile } = await import('node:fs/promises')
      await writeFile(out, JSON.stringify(doc, null, 1))
      return { wrote: out, blocks: doc.edited.length }
    },

    /**
     * Rewrite the entries of a shelf book's `corrections.md` from the book as
     * it stands, keeping the prose the editor wrote above them.
     *
     * The entries quote the assembled body, which is why `book-files.mjs`
     * cannot build them without being handed one; this verb has the browser
     * and does. The derivation itself is `@core/edits` and shared with that
     * script's `--body` check, so the sheet on the shelf and the check that
     * it is still true cannot disagree about what an entry is. `--check`
     * writes nothing and exits non-zero when the file on the shelf differs.
     */
    /**
     * Every condition for "done", from where the work is actually done.
     *
     * `book-files.mjs --finish` is the definition of finished, and two of its
     * conditions need the assembled body — the glossary marks and the entries
     * of `corrections.md` both quote text that exists only after assembly. Run
     * from a shell it can only *ask* for that body; run from here it has one,
     * and it adds the one check that needs the browser outright: whether any
     * conversion damage is left in the text.
     *
     * So this is the whole list, in one place, and it exits non-zero on the
     * first thing owed. Which is the point: the rule this repository keeps
     * finding is that a check which runs gets followed and a sentence does
     * not, and a check that has to be assembled from three commands is a
     * sentence with extra steps.
     *
     *   finish <shelf-book-directory>
     */
    finish: async ([dir]) => {
      if (!dir) throw new Error('finish <shelf-book-directory>')
      const { execFile } = await import('node:child_process')
      const { promisify } = await import('node:util')
      const { tmpdir } = await import('node:os')
      const { join } = await import('node:path')
      const where = resolve(REPO, dir)

      // The body, written once and handed to the entries check.
      const body = await readBody()
      const bodyPath = join(tmpdir(), `pdbf-body-${process.pid}.json`)
      await writeFile(bodyPath, JSON.stringify(body))

      // The glossary marks, checked here rather than by the script. The
      // script *can* be asked (`--marks`), and since `resolve-ts.mjs` that
      // path loads from plain Node too; this verb keeps its own because it
      // already holds the assembled body, which the script would have to be
      // handed. The headwords come off the book file exactly as the script
      // reads them, so the two doors cannot disagree about what the glossary
      // holds.
      const book = await readJson(join(where, 'book.json'))
      const glossary = (book.run?.edits ?? []).find(
        (e) => e.kind === 'section' && /glossar/iu.test(e.title ?? '')
      )
      const marks = glossary
        ? await page.evaluate(
            async ([repo, sectionText, blocks]) => {
              const m = await import(`/@fs${repo}/src/core/annotate/marks.ts`)
              const report = m.checkGlossaryMarks(m.glossaryHeadwords(sectionText), blocks)
              return {
                marked: report.marked.length,
                unmarked: report.unmarked.map((v) => `${v.entry} — "${v.term}" is in ${v.blockId}`),
                absent: report.absent.length
              }
            },
            [REPO, glossary.text ?? '', body.edited]
          )
        : null

      // A `corrected` ruling the book does not yet read.
      //
      // The editor decides at the gate and the decision does nothing until an
      // edit lands — `rulings.ts` keeps the two apart on purpose, precisely so
      // this can be checked rather than assumed. Nothing was checking it: a
      // desktop session reported ten of the editor's Glossary rulings filed
      // and unapplied, found by reading `queries`' output rather than by
      // anything that would have said so on its own. That is the gap where a
      // book quietly keeps an error its editor is certain was fixed, and it
      // grows every time he rules.
      //
      // Here rather than in `book-files.mjs` because `unapplied` wants the
      // assembled, corrected text — which this verb already holds, and which a
      // shell script would have to be handed.
      //
      // The document is assembled and corrected here rather than synthesised
      // from the body's blocks, and that is not fussiness: `book-text.ts`
      // records what synthesising cost. Handed `doc.blocks` alone, this check
      // reported three of eight corrections on *Isis Unveiled* as outstanding
      // after they had been made — a correction that landed in a **footnote**
      // is invisible to a document with no notes on it, and a guard that cries
      // wolf is what stops anyone reading the guard. `queries` builds it this
      // way already; one recipe, so the two cannot disagree.
      const notApplied = await page.evaluate(
        async ([repo]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const q = await import(`/@fs${repo}/src/core/queries/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          return q
            .unapplied(run.rulings ?? [], doc)
            .map(
              (r) =>
                `leaf ${r.pageIndex}: “${(r.quote ?? '').slice(0, 50)}” should read ` +
                `“${(r.correction ?? '').slice(0, 50)}”`
            )
        },
        [REPO]
      )

      // The conversion damage still in the text: the one condition only the
      // browser can answer, and the one no shell script can ask for.
      const damage = await handlers.damage(['--check']).then(
        () => null,
        (err) => (err instanceof Error ? err.message : String(err))
      )

      const run = promisify(execFile)
      const script = resolve(REPO, 'scripts/book-files.mjs')
      let out = ''
      let code = 0
      try {
        const r = await run(process.execPath, [script, where, '--finish', '--body', bodyPath], {
          maxBuffer: 1 << 24
        })
        out = `${r.stdout}${r.stderr}`
      } catch (err) {
        code = typeof err.code === 'number' ? err.code : 1
        out = `${err.stdout ?? ''}${err.stderr ?? ''}`
      }
      const noise = /MODULE_TYPELESS|Reparsing as ES|eliminate this warning|trace-warnings/u
      const lines = out.split('\n').filter((l) => !noise.test(l))
      // The script's own "run with --marks" line is the ask this verb has just
      // answered; every other owed line stands.
      const owed = lines
        .filter((l) => /^ {2}· /u.test(l) && !/run with --marks/u.test(l))
        .map((l) => l.replace(/^ {2}· /u, ''))
      const stale = lines.filter((l) => /^ {2}(STALE|MISSING|DRIFTED|UNMARKED|WALL)\b/u.test(l))
      if (marks !== null) for (const u of marks.unmarked) owed.push(`glossary mark missing: ${u}`)
      if (notApplied.length > 0) {
        owed.push(
          `${notApplied.length} ruling(s) the editor made say the book should read something ` +
            `it does not — apply them with \`sweep --was … --now …\`:\n      ` +
            notApplied.slice(0, 8).join('\n      ') +
            (notApplied.length > 8 ? `\n      …and ${notApplied.length - 8} more` : '')
        )
      }
      if (damage !== null) owed.push(damage)

      // The script exits non-zero when it owes anything, the ask above
      // included, so its exit code alone would fail every book with a
      // glossary for a question this verb has already answered. A failure
      // counts when the script owed something else, or died before saying.
      const askedOnly =
        lines.some((l) => /^ {2}· .*run with --marks/u.test(l)) &&
        !lines.some((l) => /^ {2}· /u.test(l) && !/run with --marks/u.test(l))
      const finished = owed.length === 0 && stale.length === 0 && (code === 0 || askedOnly)
      if (finished) {
        return {
          finished: true,
          checked: lines.filter((l) => /^ {2}ok\b/u.test(l)).length,
          glossary: marks === null ? 'none' : `${marks.marked} marked, ${marks.absent} never used`
        }
      }
      // A guard's fallback has to report. If the script died before saying
      // what it owed, its last lines are the finding, not "not finished —".
      const detail =
        owed.length + stale.length > 0
          ? [...owed.map((o) => `  · ${o}`), ...stale]
          : lines
              .filter((l) => l.trim().length > 0)
              .slice(-8)
              .map((l) => `  ${l}`)
      throw new Error(
        `${dir.split('/').filter(Boolean).pop()}: not finished —\n${detail.join('\n')}`
      )
    },

    /**
     * The proofed book, projected back onto its leaves.
     *
     * What the two measurement plans score a reading against, built once.
     * Corrections are keyed to assembled blocks and a block joined across a
     * seam belongs to two leaves, so "the proofed text of leaf 120" does not
     * exist until something puts each corrected word back on the leaf it was
     * read from — `leafTruth`, in `@core/witness`, aligned with the witness
     * module's own aligner so a ground truth and a witness report cannot
     * disagree about where a word is.
     *
     * Per leaf: the body words with punctuation intact, the leaf's notes and
     * its furniture kept apart, the blocks that contributed, how many words
     * could not be placed (a merge across leaves — reported, never guessed),
     * and whether a query on the leaf is still unruled — a "proofed" text the
     * editor has not finished deciding is one a measurement should skip.
     *
     *   truth [out.json]
     */
    truth: async ([given]) => {
      const out = await workTarget('truth.json', given)
      const built = await page.evaluate(
        async ([repo]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const gt = await import(`/@fs${repo}/src/core/witness/ground-truth.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const run = await runStore.loadRun(newest.key)
          const bare = assemble.assembleBook(run.transcriptions)
          const applied = editsMod.applyEdits(bare, run.edits ?? [])
          const leaves = gt.leafTruth(run.transcriptions, bare, applied, run.rulings ?? [])
          return {
            book: newest.fileName,
            leaves,
            bodyWords: applied.blocks
              .filter((b) => b.sourcePages.length > 0)
              .reduce((n, b) => n + (b.text.match(/\S+/gu) ?? []).length, 0)
          }
        },
        [REPO]
      )
      await writeFile(out, JSON.stringify(built, null, 1))
      const placed = built.leaves.reduce((n, l) => n + l.words.length, 0)
      const unplaced = built.leaves.reduce((n, l) => n + l.unplaced, 0)
      return {
        wrote: out,
        book: built.book,
        leaves: built.leaves.length,
        // The invariant: every body word lands on exactly one leaf, or is
        // reported unplaced. A total off by more than the seam-healed words
        // is a projection that dropped or doubled something.
        bodyWords: built.bodyWords,
        placed,
        unplaced,
        unsettled: built.leaves.filter((l) => l.unsettled).map((l) => l.pageIndex),
        emptyLeaves: built.leaves.filter((l) => l.words.length === 0).length
      }
    },

    corrections: async ([dir, ...flags]) => {
      if (!dir) throw new Error('corrections <shelf-book-directory> [--check]')
      const { readFile, writeFile } = await import('node:fs/promises')
      const where = resolve(REPO, dir)
      const path = resolve(where, 'corrections.md')
      let existing = null
      try {
        existing = await readFile(path, 'utf8')
      } catch {
        /* a book with no sheet yet */
      }
      const doc = await readBody()
      const built = await page.evaluate(
        async ([repo, existing, title, doc]) => {
          const edits = await import(`/@fs${repo}/src/core/edits/index.ts`)
          // The body, the book's own footnotes and the original contents'
          // descriptions: a sheet built from the body alone listed no note
          // correction at all, and none of the contents' either.
          const rows = edits.correctionRows(
            [...doc.pristine, ...(doc.notes?.pristine ?? []), ...(doc.synopses?.pristine ?? [])],
            [...doc.edited, ...(doc.notes?.edited ?? []), ...(doc.synopses?.edited ?? [])]
          )
          return {
            text: edits.correctionsMarkdown(edits.correctionsHeader(existing, title), rows),
            words: rows.words.length,
            marks: rows.marks.length
          }
        },
        [REPO, existing, await bookTitle(where), doc]
      )
      const same = existing === built.text
      if (flags.includes('--check')) {
        if (!same)
          throw new Error(
            `${path} differs from the book: ${built.words} corrections, ${built.marks} reference marks`
          )
        return { path, upToDate: true, corrections: built.words, marks: built.marks }
      }
      // A shelf book's sheet, which quotes the book: never into this repository.
      await refuseInsideTools(path, null)
      if (!same) await writeFile(path, built.text)
      return { wrote: same ? null : path, corrections: built.words, marks: built.marks }
    },

    /**
     * Marks in the book that the printing trade does not set.
     *
     * The free pass, and the one that should run before any paid reading. It
     * costs nothing, holds no opinion, and on a finished 121-leaf volume that
     * had already been through a full reading, 465 corrections, 14 rulings and
     * an export it found **24 faults still in the text** — ten words the
     * conversion had split, seven stray full stops and seven apostrophes
     * standing where commas belong.
     *
     * Runs over the *assembled* book rather than the leaves, because the
     * vocabulary that settles a split word is the whole volume's and a word
     * broken across a page seam is only whole after assembly.
     *
     *   damage                       write damage.md beside the book file, with the counts
     *   damage out.md                somewhere else, outside this repository
     *   damage --book <shelf-dir>    name the sheet after the edition
     *   damage --check               write nothing, exit non-zero if anything is found
     *
     * `--check` is what makes this a gate rather than a habit: a book with
     * conversion damage still in it should not reach an export, and the way to
     * ensure that is a non-zero exit rather than somebody remembering.
     *
     * **Nothing here is applied.** An `attested` finding carries what the
     * book's own vocabulary says the word was, and that is a hypothesis until
     * a person agrees with it — `sweep --was … --now …` is how it lands, one
     * class at a time, with every change reported.
     */
    damage: async (args) => {
      const flags = args.filter((a) => a.startsWith('--'))
      const check = flags.includes('--check')
      const at = args.indexOf('--book')
      // The folder after `--book` is not the output path, though it does not
      // start with `--` either.
      const given = args.find((a, i) => !a.startsWith('--') && (at === -1 || i !== at + 1))
      // Settled before the work, so a refusal costs nothing. `--check` writes
      // nothing, so it needs no book file and asks for none.
      const out = check ? null : (await sheetTarget('damage.md', given)).target
      // The edition's own title where a shelf directory is named, and the file
      // the run came from where none is. Never the checkout's directory name,
      // which is what a bare `resolve(REPO, '.')` would put at the head of the
      // sheet — true of nothing and confusing on a shelf of eleven books.
      const title = at === -1 ? null : await bookTitle(resolve(REPO, args[at + 1] ?? '.'))
      const built = await page.evaluate(
        async ([repo, title]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const coherence = await import(`/@fs${repo}/src/core/coherence/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const run = await runStore.loadRun(newest.key)
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          // A finding the editor has ruled as printed, on its own leaf, is
          // the book's and not the conversion's: it leaves the count and is
          // listed on the sheet as honoured, never dropped in silence.
          const { kept: found, honoured } = coherence.honourRulings(
            coherence.checkDamage(doc),
            run.rulings ?? [],
            doc
          )
          const by = {}
          for (const f of found) by[f.kind] = (by[f.kind] ?? 0) + 1
          return {
            text: coherence.damageSheet(found, doc, title ?? newest.fileName, honoured),
            total: found.length,
            honoured: honoured.length,
            attested: found.filter((f) => f.confidence === 'attested').length,
            by,
            rows: found.map((f) => ({
              kind: f.kind,
              confidence: f.confidence,
              blockId: f.blockId,
              found: f.found,
              expected: f.expected ?? null
            }))
          }
        },
        [REPO, title]
      )
      if (check) {
        // `greek` is a reading list and never a gate: measured on the shelf it
        // names a handful of real garblings among a book's rare names and
        // Greek-born English, and a gate that fails on `Fylfot` gets switched
        // off. It is reported here so it is not forgotten.
        const greek = built.by.greek ?? 0
        const faults = built.total - greek
        if (faults > 0)
          throw new Error(
            `${faults} conversion faults still in the book: ` +
              Object.entries(built.by)
                .filter(([k]) => k !== 'greek')
                .map(([k, n]) => `${n} ${k}`)
                .join(', ') +
              (greek > 0 ? ` (and ${greek} possible Greek garblings to read, not counted)` : '')
          )
        return greek > 0
          ? {
              clean: true,
              toRead: `${greek} possible Greek garblings: run without --check for the sheet`
            }
          : { clean: true }
      }
      await writeFile(out, built.text)
      return { wrote: out, ...built }
    },

    /**
     * What OCR reads off a leaf, as plain text.
     *
     * The word crops answer "is this word really printed like that?"; they
     * cannot answer "is this word really *missing*?" A dropped `is`, a doubled
     * phrase or a stray `and` has no box to cut. So this hands back the
     * independent witness's own reading of whole leaves, to be set beside the
     * transcription: where the two agree the page says it, and where they
     * differ the place is worth a picture.
     */
    /**
     * OCR's word boxes for named leaves, as measurements.
     *
     * `ocr` hands back what a leaf says; this hands back where each word sits
     * and how tall it is, which is what a rule in `@core/draft` has to be set
     * from. Every constant in that module is supposed to come off real pages
     * rather than off a guess, and until this verb existed there was no way to
     * read those numbers out of a book without a one-off `page.evaluate`.
     *
     * `words --out [<file>] [leaf...]` writes every leaf's boxes instead, in
     * the form `slant-witness.ts --words` reads (`witnessPages`), so the
     * italic witness can measure a scan with no text layer. A working file
     * (the words are the book's), in the scratch folder unless named.
     */
    words: async ([...ns]) => {
      const at = ns.indexOf('--out')
      if (at !== -1) {
        const named = /^[^-\d]/u.test(ns[at + 1] ?? '') ? ns[at + 1] : null
        const out = await workTarget('boxes.json', named)
        const leaves = ns
          .filter((a, i) => i !== at && !(named && i === at + 1))
          .map(Number)
          .filter(Number.isInteger)
        const built = await page.evaluate(
          async ([repo, leaves]) => {
            const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
            const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
            const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
            const project = await import(`/@fs${repo}/src/core/project/index.ts`)
            const image = await import(`/@fs${repo}/src/core/image/index.ts`)
            const newest = await window.__pdbfPickBook(runStore)
            if (!newest) throw new Error('No book open on this device.')
            const cached = await cacheMod.loadReconCache(newest.key, recon.BOOK_RECON)
            if (!cached) {
              throw new Error(
                'No finished reading of this book on this device. Run `node scripts/drive.mjs recon` first.'
              )
            }
            recon.releaseRecon(cached)
            const pages = image.witnessPages(cached.words, recon.BOOK_RECON.dpi, leaves)
            // Gzipped across the protocol: a whole book's boxes are tens of MB.
            const stream = new Blob([JSON.stringify(pages)])
              .stream()
              .pipeThrough(new CompressionStream('gzip'))
            return {
              base64: project.toBase64(new Uint8Array(await new Response(stream).arrayBuffer())),
              pages: pages.length,
              words: pages.reduce((n, p) => n + p.words.length, 0),
              leaves: cached.pageCount,
              outside: leaves.filter((n) => n < 0 || n >= cached.pageCount)
            }
          },
          [REPO, leaves]
        )
        const { gunzipSync } = await import('node:zlib')
        await writeFile(out, gunzipSync(Buffer.from(built.base64, 'base64')))
        return {
          wrote: out,
          leavesWithWords: built.pages,
          words: built.words,
          ofLeaves: built.leaves,
          ...(built.outside.length > 0 ? { notInTheReading: built.outside } : {}),
          boxes: 'pixels of the 300-DPI render; pages are the scan leaves, counted from 0',
          // Beside the boxes, never in this public checkout: the witness quotes the book.
          next: `npx vite-node --config vitest.config.ts scripts/slant-witness.ts <scan.pdf> ${resolve(dirname(out), 'w.json')} --words ${out}`
        }
      }
      const list = ns.map(Number)
      return page.evaluate(
        async ([repo, leaves]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const cached = await cacheMod.loadReconCache(newest.key, recon.BOOK_RECON)
          if (!cached) throw new Error('No cached reading on this device.')
          // Which leaves the cache actually covers, because an empty array
          // means two opposite things: a leaf with no words on it, and a leaf
          // the reading has not reached yet. `ocr` counts its words for the
          // same reason. Reporting one as the other is how a measurement gets
          // taken off a leaf nothing has read.
          const covered = new Set(cached.words.map((w) => w.pageIndex))
          const out = {}
          const absent = []
          for (const n of leaves) {
            if (!covered.has(n)) {
              absent.push(n)
              continue
            }
            out[n] = cached.words
              .filter((w) => w.pageIndex === n)
              .map((w) => ({
                text: w.text,
                confidence: w.confidence,
                x0: Math.round(w.bbox.x0),
                y0: Math.round(w.bbox.y0),
                x1: Math.round(w.bbox.x1),
                y1: Math.round(w.bbox.y1),
                // Only a born-digital reading has this, and only where the
                // file says so. Omitted rather than defaulted to false: a
                // scanned leaf cannot answer the question at all, and a reader
                // shown `false` would take that for "checked, and roman".
                ...(w.italic === undefined ? {} : { italic: w.italic }),
                ...(w.bold === undefined ? {} : { bold: w.bold })
              }))
          }
          return {
            read: 'the cached reading',
            leavesInCache: covered.size,
            ...(absent.length > 0
              ? {
                  notInTheCache: absent,
                  warning:
                    'Those leaves are not in the cached reading at all — either the ' +
                    'reading has not reached them or nothing read them. They are not ' +
                    'leaves with no words on them.'
                }
              : {}),
            words: out
          }
        },
        [REPO, list]
      )
    },

    /**
     * Cut the crop that goes beside each query, once, for a book with no scan
     * on the shelf.
     *
     * The gate promises the pixels beside every decision, and keeps that
     * promise by rendering the leaf — which works right up until the scan is
     * too large for the shelf to hold. Vol. I of *Isis Unveiled* is 357 MB, so
     * the app opens it with no pixels at all and the gate asks seventy-nine
     * editorial questions over a passage of type and nothing else.
     *
     * So the crops are cut here, by the one session that does have the paper,
     * and written beside the book where the gate can fetch them one at a time.
     * Nothing about the gate changes for a book whose scan *is* on the device:
     * that route still renders the leaf, and this is the fallback.
     *
     * **What it will not do is guess.** `locateQuote` refuses a match below its
     * floor, and a query it cannot place is reported rather than cropped from
     * somewhere plausible — a crop of the wrong three lines is not a weaker
     * version of the right one, because the editor rules on it.
     *
     * `querycrops <outDir> [leaf...]` — all outstanding queries, or only those
     * on the named leaves. Given in batches because each leaf is a render plus
     * an OCR pass and a book's worth is minutes, not seconds.
     *
     * Each crop is the passage's lines and three whole lines either side
     * (`--lines <n>` for more or fewer, `--pad <px>` for the paper beside
     * them), with the passage marked and its place written into the JPEG, so
     * the query screen opens it scrolled to the passage. Crops cut before that
     * still work; cutting them again gives the marked, taller ones.
     *
     * **`--from <scan.pdf>` cuts from another copy of the same edition**, which
     * is the only route for a book that was never read off pixels. *Instant
     * Rapport* was read from an EPUB and a photographed copy of the 1989 Warner
     * printing arrived afterwards; `figure cut --from` already takes that
     * second file, and a query gate promising the paper beside every decision
     * has the same need. Without it such a book's queries reach the editor as a
     * passage of type and nothing else, which is the condition this whole verb
     * exists to end.
     *
     * What changes with it is **where the page number comes from**. A query's
     * `pageIndex` names a leaf of the file the book was read from, and that
     * file is not this one: the EPUB's leaf 2 is a chapter and the scan's page
     * 2 is a half-title. So the quote is *searched for* — every page of the
     * scan read through its own text layer, scored by `locateQuote`, best page
     * wins — and a quote the scan cannot place is reported rather than cropped
     * from the page the query happened to name. That is the same refusal the
     * verb already makes inside a leaf, applied to choosing one.
     *
     * The layer only chooses the page. The crop is cut exactly as it is for a
     * book's own scan — rendered at `RECON_DPI`, read by the app's own OCR,
     * boxed by `locateQuote` — because a box measured by one engine and a box
     * measured by another are not the same box, and everything downstream here
     * assumes the first.
     */
    querycrops: async (argv) => {
      const flag = (name) => {
        const i = argv.indexOf(`--${name}`)
        return i === -1 ? null : argv[i + 1]
      }
      const positional = argv.filter(
        (a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')
      )
      const outDir = positional[0] ?? 'querycrops'
      const wanted = positional.slice(1).map(Number).filter(Number.isFinite)
      // `--lines <n>`: whole printed lines kept above and below the passage
      // (three unless asked, `CROP_LINES_AROUND`), and `--pad <px>`: paper kept
      // beside them. The crop is planned in lines by core's `planQueryCrop`,
      // because a fixed 120 pixels was one line either side, sliced through
      // the middle of the lines at both edges, and on a phone too little to
      // judge from. A query about more than a passage asks for more: a boxed
      // notice of eight lines that the editor has to keep or drop whole wants
      // `--lines 8`.
      const linesAround = flag('lines') === null ? null : Number(flag('lines'))
      if (linesAround !== null && !(linesAround >= 0)) throw new Error('--lines is zero or more.')
      const padPx = flag('pad') === null ? null : Number(flag('pad'))
      if (padPx !== null && !(padPx >= 0)) throw new Error('--pad is pixels, zero or more.')
      // The pixels ride the /file route, as `load` and `figure cut --from`
      // fetch a scan — never base64 through the debug protocol, which is how a
      // large file kills the tab with an error that reads like a navigation.
      const fromPath = flag('from')
      let fromUrl = null
      if (fromPath) {
        const { existsSync } = await import('node:fs')
        const full = resolve(REPO, fromPath)
        if (!existsSync(full)) throw new Error(`No file at ${full}.`)
        fromUrl = `http://127.0.0.1:${PORT}/file?path=${encodeURIComponent(full)}`
      }
      const result = await page.evaluate(
        async ([repo, leaves, fromUrl, around, pad]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const queriesMod = await import(`/@fs${repo}/src/core/queries/index.ts`)
          const ocrMod = await import(`/@fs${repo}/src/platform/browser/ocr.ts`)
          const pdfMod = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
          const reconMod = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const cutMod = await import(`/@fs${repo}/src/platform/browser/query-crop.ts`)

          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no stored reading.')
          let file = null
          if (fromUrl) {
            const got = await fetch(fromUrl)
            if (!got.ok) throw new Error(`Could not read that file: ${got.status}`)
            file = new File([await got.blob()], 'from.pdf', { type: 'application/pdf' })
          } else {
            file = await runStore.loadSourceFile(newest.key)
            if (!file) throw new Error('The scan is not stored on this device.')
          }

          const raised = queriesMod.collectQueries(run.transcriptions)
          let waiting = queriesMod.outstanding(raised, run.rulings ?? [])
          if (leaves.length > 0) waiting = waiting.filter((q) => leaves.includes(q.pageIndex))

          const engine = new ocrMod.OcrEngine()
          await engine.init()
          const cut = []
          const unplaced = []
          /** Queries given the whole leaf because the passage could not be found. */
          const whole = []
          /** Which page of a `--from` scan each query was found on, for the report. */
          const foundOn = []
          try {
            const doc = await pdfMod.openPdf(file)

            /**
             * Which page of this file each query is on.
             *
             * Without `--from` that is what the query says and nothing has to
             * be searched. With it the query's leaf names a page of a
             * *different* file — the EPUB the book was read from — so the only
             * honest answer is to go and find the words. Every page is read
             * through its own text layer, which costs milliseconds against the
             * seconds an OCR pass costs, and the best-scoring page wins.
             *
             * A quote no page clears `locateQuote`'s floor for gets no page at
             * all. Falling back to the leaf the query named would be the one
             * mistake this verb refuses everywhere else: a crop of the wrong
             * page is not a weaker version of the right one, because the
             * editor rules on what is in front of them.
             */
            const byLeaf = new Map()
            const put = (n, q) => {
              const list = byLeaf.get(n) ?? []
              list.push(q)
              byLeaf.set(n, list)
            }
            if (!fromUrl) {
              for (const q of waiting) put(q.pageIndex, q)
            } else {
              const best = new Map(waiting.map((q) => [q, { page: -1, score: 0 }]))
              for (let n = 0; n < doc.numPages; n++) {
                let read
                try {
                  read = await pdfMod.extractPageWords(doc, n, reconMod.RECON_DPI)
                } catch {
                  continue
                }
                if (read.words.length === 0) continue
                for (const q of waiting) {
                  const hit = queriesMod.locateQuote(q.quote, read.words)
                  if (hit && hit.score > best.get(q).score)
                    best.set(q, { page: n, score: hit.score })
                }
              }
              for (const [q, where] of best) {
                if (where.page < 0) {
                  unplaced.push({ key: queriesMod.queryKey(q), leaf: q.pageIndex, quote: q.quote })
                  continue
                }
                foundOn.push({
                  key: queriesMod.queryKey(q),
                  leaf: q.pageIndex,
                  page: where.page,
                  score: Number(where.score.toFixed(2))
                })
                put(where.page, q)
              }
            }

            for (const [pageIndex, queries] of [...byLeaf.entries()].sort((a, b) => a[0] - b[0])) {
              // OCR at the resolution the boxes are meant to be read in. Any
              // other scale and every box points at the wrong pixels.
              const rendered = await pdfMod.renderPage(doc, pageIndex, reconMod.RECON_DPI)
              // `recognize` already flattens to `OcrWord[]` with the boxes on
              // them, which is the whole reason OCR is the witness here.
              const words = (await engine.recognize(rendered.canvas, pageIndex)).words

              // Cut from the canvas already in hand.
              //
              // `cropWordsFromPage` is the obvious call and the wrong one at
              // this size: it opens the PDF and renders the page *itself*, so a
              // batch of twelve leaves opened thirteen documents over a 357 MB
              // file and rendered every leaf twice. The tab died with
              // `Execution context was destroyed`, which reads like a
              // navigation and is actually memory. One render, one document,
              // and the canvas released before the next leaf.
              //
              // Planned in whole printed lines (`planQueryCrop`), cut from the
              // original render and marked without touching the ink
              // (`cutQueryCrop`). Wide as the *lines*, not as the phrase: the
              // first crops of the Glossary read `The Demiurgos, who, like`,
              // which is a passage nobody can rule on.
              const leafSize = { width: rendered.canvas.width, height: rendered.canvas.height }
              const options = {
                ...(around === null ? {} : { around }),
                ...(pad === null ? {} : { pad })
              }
              for (const query of queries) {
                const key = queriesMod.queryKey(query)
                const found = queriesMod.locateQuote(query.quote, words)
                const plan = found
                  ? queriesMod.planQueryCrop(words, found.words, leafSize, options)
                  : null
                // A passage OCR could not place still gets its pixels: the
                // whole leaf, rather than a crop of lines that might be the
                // wrong ones. The five this happened to on Vol. I are all
                // Latin and ligatures (`Hæc murus æneus`, `Phædras`), which is
                // exactly where OCR reads worst and where the editor most
                // wants to look at the paper. Reported either way: the sheet
                // says which crops point at the passage and which are a leaf.
                if (!plan) whole.push({ key, leaf: pageIndex, quote: query.quote })
                const bytes = await cutMod.cutQueryCrop(
                  rendered.canvas,
                  plan ?? {
                    crop: { x0: 0, y0: 0, x1: leafSize.width, y1: leafSize.height },
                    passage: [],
                    lines: 0
                  },
                  reconMod.RECON_DPI
                )
                cut.push({
                  key,
                  leaf: pageIndex,
                  score: found ? Number(found.score.toFixed(2)) : 0,
                  lines: plan ? plan.lines : null,
                  bytes: [...bytes]
                })
              }
              // A 300 DPI leaf is ~19 MB of pixels. Released before the next is
              // rendered, which is the rule recon itself follows.
              rendered.canvas.width = 0
              rendered.canvas.height = 0
            }
            await doc.destroy()
          } finally {
            await engine.dispose()
          }

          return {
            book: run.fileName,
            outstanding: waiting.length,
            cut,
            unplaced,
            whole,
            foundOn
          }
        },
        [REPO, wanted, fromUrl, linesAround, padPx]
      )

      const { writeFile, mkdir } = await import('node:fs/promises')
      // An absolute path is where the crops go; a relative one is under DRIVE_OUT.
      const dir = isAbsolute(outDir) ? outDir : `${OUT}/${outDir}`
      await mkdir(dir, { recursive: true })
      let bytesWritten = 0
      for (const crop of result.cut) {
        const buf = Buffer.from(crop.bytes)
        bytesWritten += buf.length
        await writeFile(`${dir}/${crop.key}.jpg`, buf)
      }
      return {
        book: result.book,
        outstanding: result.outstanding,
        wrote: result.cut.length,
        into: dir,
        bytes: bytesWritten,
        weakest: result.cut.length ? Math.min(...result.cut.map((c) => c.score)) : null,
        // Never a silent miss. A query with no crop is a query the editor will
        // rule on from the words alone, and they are owed the list.
        ...(result.unplaced.length > 0 ? { unplaced: result.unplaced } : {}),
        // Named rather than counted: a whole leaf is evidence and a crop is
        // evidence pointed at the passage, and the editor is owed the
        // difference.
        ...(result.whole.length > 0 ? { wholeLeaf: result.whole } : {}),
        // Which page of the other copy each crop came off, with the score that
        // chose it. The leaf a query names and the page its words are on are
        // two different numbers here, and a session that does not print both
        // has no way to check the search picked the right page.
        ...(result.foundOn.length > 0 ? { from: fromPath, foundOn: result.foundOn } : {})
      }
    },

    /**
     * Cut a figure out of the scan and set it where the original set it.
     *
     * The engine's own rule for a picture — after the last text that shared
     * its leaf, as wide as the measure — is the most the scan can say. A
     * session that has looked at the leaf can say where the figure actually
     * stood, and this is how it says so: the pixels come off the render at
     * `CROP_DPI`, exactly as the structure gate cuts them, and travel as a
     * *supplied* picture (`image` edit plus bytes on the run), because a book
     * whose scan is too large for any shelf has no leaf to re-cut them from.
     *
     * ```
     * figure cut 564 0.391,0.122,0.289,0.117 --after p564b0                 # between blocks, at its printed width
     * figure cut 520 0.426,0.153,0.226,0.152 --in p520b0 --at "which embraces"   # mid-sentence; text resumes below
     * figure cut 193 0.527,0.532,0.389,0.175 --beside p193b1 --at "various kinds" --side right
     * figure add plates/3.jpg --plate p32b4 --caption "The Emerald Tablet"   # a leaf of its own after the block
     * figure add plates/1.jpg --frontispiece --caption "O. G. M. H. A. B."   # facing the title page
     * figure list
     * figure drop <imageId>
     * ```
     *
     * The crop is `x,y,w,h` as fractions of the leaf, the same box `leaf`
     * takes; measure it off the pixels rather than reading it off the screen.
     * `--width <in>` overrides the printed size, which defaults to the crop's
     * own width at the render DPI — so a figure cut at 300 DPI and set at
     * that size prints at 300 DPI, and the KDP check agrees. `--at` is a
     * phrase in the host block's text; it must occur once, and the figure
     * begins at the word it starts with. `--caption` sets one under the
     * picture; a caption the leaf already carries as a block is left where
     * it is, which prints the same.
     *
     * `figure add <image>` takes the pixels from a picture file instead of a
     * leaf — a plate the scan left out and another printing supplied — copied
     * pixel for pixel, never resampled; its printed width defaults to its own
     * width at `--dpi` (300). `--plate <block>` gives it a leaf of its own
     * after the block, as a plate is, whatever size the page; `--frontispiece`
     * sets it on the verso facing the title page, and needs no block.
     *
     * Nothing leaves this device: `save` writes the book and its pictures to
     * a shelf directory, `shelf push` sends them up.
     */
    figure: async (argv) => {
      const flag = (name) => {
        const i = argv.indexOf(`--${name}`)
        return i === -1 ? null : argv[i + 1]
      }
      // A flag that takes no value: the word after it is not its argument.
      const BARE = new Set(['--frontispiece'])
      const positional = argv.filter(
        (a, i) => !a.startsWith('--') && !(argv[i - 1]?.startsWith('--') && !BARE.has(argv[i - 1]))
      )
      const action = positional[0]

      // `figure set <imageId> [--caption-file <file>] [--after <blockId>]
      // [--alt "<text>" | --alt-file <file>]`: change what a supplied picture
      // says under it, the block it follows, or what it shows to a reader who
      // cannot see it (the EPUB's alt text, never printed), without cutting it
      // again. A caption of several lines is the figure's key, set as notes
      // are (`captionKey` in the engine).
      if (action === 'set') {
        const imageId = positional[1]
        if (!imageId)
          throw new Error(
            'figure set <imageId> [--caption-file <file>] [--after <blockId>] [--alt "<text>" | --alt-file <file>]'
          )
        const captionFile = flag('caption-file')
        const after = flag('after')
        const altFile = flag('alt-file')
        const { readFile } = await import('node:fs/promises')
        const caption =
          captionFile === null ? null : (await readFile(resolve(REPO, captionFile), 'utf8')).trim()
        const alt =
          altFile !== null
            ? (await readFile(resolve(REPO, altFile), 'utf8')).replace(/\s+/g, ' ').trim()
            : flag('alt')
        return page.evaluate(
          async ([repo, imageId, caption, after, alt]) => {
            const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
            const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
            const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
            const project = await import(`/@fs${repo}/src/core/project/index.ts`)
            const newest = await window.__pdbfPickBook(runStore)
            if (!newest) throw new Error('No book on this device.')
            const run = await runStore.loadRun(newest.key)
            if (!run) throw new Error('That book has no reading stored here.')
            const had = (run.edits ?? []).find((e) => e.kind === 'image' && e.imageId === imageId)
            if (!had) throw new Error(`No supplied picture \`${imageId}\` on this book.`)
            if (after !== null) {
              const doc = editsMod.applyEdits(
                assemble.assembleBook(run.transcriptions),
                run.edits ?? []
              )
              if (!doc.blocks.some((b) => b.id === after)) {
                throw new Error(`No block \`${after}\` in the book as it stands.`)
              }
            }
            const edits = (run.edits ?? []).map((e) =>
              e === had
                ? {
                    ...e,
                    ...(after !== null ? { afterBlockId: after } : {}),
                    ...(caption !== null ? { caption } : {}),
                    ...(alt !== null ? { alt } : {})
                  }
                : e
            )
            const next = project.createSavedRun({
              ...run,
              images: new Map(run.images.map((i) => [i.id, i.bytes])),
              savedAt: new Date().toISOString(),
              edits
            })
            const stored = await runStore.saveRun(next)
            const doc = editsMod.applyEdits(assemble.assembleBook(run.transcriptions), edits)
            const fig = doc.illustrations.find((i) => i.id === imageId)
            return {
              set: imageId,
              stored: stored === true,
              after: fig?.anchorAfterBlockId ?? null,
              caption: fig?.caption ?? null,
              alt: fig?.alt ?? null
            }
          },
          [REPO, imageId, caption, after, alt]
        )
      }

      if (action === 'list' || action === 'drop') {
        const imageId = positional[1] ?? null
        if (action === 'drop' && !imageId) throw new Error('figure drop <imageId>')
        return page.evaluate(
          async ([repo, action, imageId]) => {
            const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
            const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
            const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
            const project = await import(`/@fs${repo}/src/core/project/index.ts`)
            const newest = await window.__pdbfPickBook(runStore)
            if (!newest) throw new Error('No book on this device.')
            const run = await runStore.loadRun(newest.key)
            if (!run) throw new Error('That book has no reading stored here.')
            if (action === 'list') {
              const doc = editsMod.applyEdits(
                assemble.assembleBook(run.transcriptions),
                run.edits ?? []
              )
              return {
                figures: doc.illustrations.map((i) => ({
                  id: i.id,
                  origin: i.origin ?? 'scan',
                  after: i.anchorAfterBlockId ?? null,
                  leaf: i.pageIndex,
                  px: `${i.sourceWidth}x${i.sourceHeight}`,
                  placement: i.placement ?? 'the engine’s rule: after its block, to the measure',
                  caption: i.caption
                }))
              }
            }
            const had = (run.edits ?? []).some((e) => e.kind === 'image' && e.imageId === imageId)
            if (!had) throw new Error(`No supplied picture \`${imageId}\` on this book.`)
            const edits = (run.edits ?? []).filter(
              (e) =>
                !(e.kind === 'image' && e.imageId === imageId) &&
                !(e.kind === 'retouch' && e.illustrationId === imageId) &&
                !(e.kind === 'place' && e.illustrationId === imageId)
            )
            const images = new Map(
              run.images.filter((i) => i.id !== imageId).map((i) => [i.id, i.bytes])
            )
            const next = project.createSavedRun({
              ...run,
              images,
              savedAt: new Date().toISOString(),
              edits
            })
            const stored = await runStore.saveRun(next)
            return { dropped: imageId, stored: stored === true, edits: edits.length }
          },
          [REPO, action, imageId]
        )
      }

      const where =
        '(--after <block> | --in <block> --at "<phrase>" | --beside <block> --at "<phrase>" ' +
        '--side left|right | --plate <block> | --frontispiece) [--width <in>] [--caption "…"]'
      if (action !== 'cut' && action !== 'add') {
        throw new Error(
          `figure cut <leaf> <x,y,w,h> ${where} [--from <pdf>]\nfigure add <image> ${where} [--dpi <n>]`
        )
      }
      // `add` takes a picture file; `cut` a box off a leaf.
      let leaf = null
      let box = null
      let imageUrl = null
      if (action === 'add') {
        const { existsSync } = await import('node:fs')
        const full = resolve(REPO, positional[1] ?? '')
        if (!positional[1] || !existsSync(full))
          throw new Error(`figure add <image> — no file at ${full}.`)
        imageUrl = `http://127.0.0.1:${PORT}/file?path=${encodeURIComponent(full)}`
      } else {
        leaf = Number(positional[1])
        box = (positional[2] ?? '')
          .split(',')
          .map(Number)
          .filter((v) => Number.isFinite(v))
        if (!Number.isFinite(leaf) || box.length !== 4) {
          throw new Error('figure cut <leaf> <x,y,w,h> — four fractions of the leaf')
        }
      }
      const after = flag('after')
      const within = flag('in')
      const beside = flag('beside')
      const plate = flag('plate')
      const frontispiece = argv.includes('--frontispiece')
      const chosen = [after, within, beside, plate, frontispiece].filter(Boolean)
      if (chosen.length !== 1) {
        throw new Error(
          'Say exactly one of --after <block>, --in <block>, --beside <block>, --plate <block>, --frontispiece.'
        )
      }
      const phrase = flag('at')
      const side = flag('side')
      if ((within || beside) && !phrase) throw new Error('--in and --beside need --at "<phrase>".')
      if (beside && side !== 'left' && side !== 'right') {
        throw new Error('--beside needs --side left or --side right.')
      }
      const widthIn = flag('width') === null ? null : Number(flag('width'))
      if (widthIn !== null && !(widthIn > 0)) throw new Error('--width is inches, greater than 0.')
      const caption = flag('caption')
      const dpi = Number(flag('dpi') ?? '300')
      // `--from <pdf>`: cut from another copy of the same edition rather than
      // the book's own source. Instant Rapport was read from an EPUB, which
      // has no pages to cut, and its charts came back only when a scan of the
      // same printing arrived. The pixels are fetched over the /file route, as
      // `load` fetches a scan, never pushed through the debug protocol.
      const fromPath = flag('from')
      let fromUrl = null
      if (fromPath) {
        const { existsSync } = await import('node:fs')
        const full = resolve(REPO, fromPath)
        if (!existsSync(full)) throw new Error(`No file at ${full}.`)
        fromUrl = `http://127.0.0.1:${PORT}/file?path=${encodeURIComponent(full)}`
      }

      return page.evaluate(
        async ([
          repo,
          leaf,
          box,
          blockId,
          mode,
          phrase,
          side,
          widthIn,
          caption,
          dpi,
          fromUrl,
          imageUrl
        ]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const pdf = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')
          const file = imageUrl
            ? null
            : fromUrl
              ? await fetch(fromUrl).then(async (r) => {
                  if (!r.ok) throw new Error(`fetching the other copy: ${r.status}`)
                  return new File([await r.arrayBuffer()], 'from.pdf', { type: 'application/pdf' })
                })
              : await runStore.loadSourceFile(newest.key)
          if (!file && !imageUrl) throw new Error('The scan is not stored on this device.')

          // The host block, against the book as it stands — the same text
          // `body` hands back, so an offset found here is the offset the
          // engine will read.
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          // A frontispiece faces the title page and reads no block; it is
          // anchored to the first so the edit has somewhere to stand.
          const block =
            mode === 'frontispiece' && !blockId
              ? doc.blocks[0]
              : doc.blocks.find((b) => b.id === blockId)
          if (!block) throw new Error(`No block \`${blockId}\` in this book.`)

          let at = null
          if (mode === 'within' || mode === 'beside') {
            const first = block.text.indexOf(phrase)
            if (first < 0) {
              throw new Error(`\`${phrase}\` is not in block ${blockId}. Nothing was cut.`)
            }
            if (block.text.indexOf(phrase, first + 1) >= 0) {
              throw new Error(
                `\`${phrase}\` appears more than once in block ${blockId}. Give a longer phrase.`
              )
            }
            // The figure begins at a word: back up to the start of the one the
            // phrase begins inside, so a phrase typed mid-word cannot put a
            // picture into the middle of it.
            at = first
            while (at > 0 && !/\s/u.test(block.text[at - 1])) at--
          }

          let png
          let width
          let height
          if (imageUrl) {
            // A picture file, copied pixel for pixel: drawn once at its own
            // size, so nothing is resampled on the way to the PNG.
            const blob = await fetch(imageUrl).then(async (r) => {
              if (!r.ok) throw new Error(`fetching the picture: ${r.status}`)
              return r.blob()
            })
            const bitmap = await createImageBitmap(blob)
            const cut = document.createElement('canvas')
            cut.width = bitmap.width
            cut.height = bitmap.height
            cut.getContext('2d').drawImage(bitmap, 0, 0)
            bitmap.close()
            width = cut.width
            height = cut.height
            const out = await new Promise((r) => cut.toBlob(r, 'image/png'))
            png = new Uint8Array(await out.arrayBuffer())
            cut.width = 0
            cut.height = 0
          }
          // Cut at the render's own resolution, as the structure gate does.
          if (!imageUrl) {
            const opened = await pdf.openPdf(file)
            try {
              const rendered = await pdf.renderPage(opened, leaf, dpi)
              const [fx, fy, fw, fh] = box
              const cut = document.createElement('canvas')
              cut.width = Math.max(1, Math.round(rendered.canvas.width * fw))
              cut.height = Math.max(1, Math.round(rendered.canvas.height * fh))
              cut
                .getContext('2d')
                .drawImage(
                  rendered.canvas,
                  Math.round(rendered.canvas.width * fx),
                  Math.round(rendered.canvas.height * fy),
                  cut.width,
                  cut.height,
                  0,
                  0,
                  cut.width,
                  cut.height
                )
              rendered.canvas.width = 0
              rendered.canvas.height = 0
              width = cut.width
              height = cut.height
              const blob = await new Promise((r) => cut.toBlob(r, 'image/png'))
              png = new Uint8Array(await blob.arrayBuffer())
              cut.width = 0
              cut.height = 0
            } finally {
              await opened.destroy()
            }
          }

          const printedIn = widthIn ?? width / dpi
          const placement =
            mode === 'inline' || mode === 'plate' || mode === 'frontispiece'
              ? { kind: mode, widthIn: printedIn }
              : mode === 'within'
                ? { kind: 'within', widthIn: printedIn, at }
                : { kind: 'beside', widthIn: printedIn, at, side }
          const imageId = `fig${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
          const edit = {
            kind: 'image',
            imageId,
            afterBlockId: block.id,
            sourceWidth: width,
            sourceHeight: height,
            ...(caption ? { caption } : {}),
            placement
          }
          const edits = editsMod.withEdit(run.edits ?? [], edit)
          const images = new Map(run.images.map((i) => [i.id, i.bytes]))
          images.set(imageId, png)
          const next = project.createSavedRun({
            ...run,
            images,
            savedAt: new Date().toISOString(),
            edits
          })
          const stored = await runStore.saveRun(next)
          return {
            imageId,
            leaf,
            block: block.id,
            placement,
            ...(at !== null ? { beginsAt: block.text.slice(at, at + 40) } : {}),
            px: `${width}x${height}`,
            bytes: png.length,
            // The resolution it will print at, at the size it was told to
            // print at. Cut at 300 and set at its own width, this is 300.
            dpi: Math.round(width / printedIn),
            stored: stored === true,
            next: '`proof` lays it out; `save` writes it beside the book; nothing has left this device.'
          }
        },
        [
          REPO,
          leaf,
          box,
          after ?? within ?? beside ?? plate,
          after
            ? 'inline'
            : within
              ? 'within'
              : beside
                ? 'beside'
                : plate
                  ? 'plate'
                  : 'frontispiece',
          phrase,
          side,
          widthIn,
          caption,
          dpi,
          fromUrl,
          imageUrl
        ]
      )
    },

    /**
     * Every picture the reading found, leaf by leaf.
     *
     * The detection is not new and this verb runs none: `detectIllustrations`
     * has already looked at every leaf, inside recon's loop while the page was
     * rendered and about to be thrown away, and the candidates are in the recon
     * cache beside the words. What was missing is a way to *ask* — so a plate
     * reached the book only when a reader happened to notice one, and on this
     * volume four did while five hundred leaves went by without the question
     * being put at all.
     *
     * That is the shape CLAUDE.md names: a step done for one book is not done
     * for the next, and habits skip. A number nobody can read is a check nobody
     * is running.
     *
     * `ink` is the fraction of the region that is ink, which is why it was
     * offered rather than how sure anything is — an ink test cannot tell a
     * woodcut from a table of figures, and is not asked to. What the verb is
     * for is putting a short list of leaves in front of someone with the
     * renders, not deciding.
     */
    figures: async ([out = '', minInk = '0']) => {
      const found = await page.evaluate(
        async ([repo, floor]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const cached = await cacheMod.loadReconCache(newest.key, recon.BOOK_RECON)
          if (!cached) throw new Error('No cached reading on this device.')
          // The same distinction `words` and `ocr` draw: a leaf with no picture
          // and a leaf the reading never reached look identical from here, and
          // reporting one as the other is how a book is declared plateless on
          // the strength of a cache that stops at leaf 200.
          const covered = [...new Set(cached.words.map((w) => w.pageIndex))].sort((a, b) => a - b)
          const rows = (cached.illustrations ?? [])
            .filter((c) => c.ink >= floor)
            .map((c) => ({
              leaf: c.region.pageIndex,
              ink: Math.round(c.ink * 1000) / 1000,
              x: Math.round(c.region.bbox.x0),
              y: Math.round(c.region.bbox.y0),
              w: Math.round(c.region.bbox.x1 - c.region.bbox.x0),
              h: Math.round(c.region.bbox.y1 - c.region.bbox.y0)
            }))
            .sort((a, b) => a.leaf - b.leaf || b.ink - a.ink)
          return {
            book: newest.fileName,
            leavesRead: covered.length,
            firstLeafRead: covered[0] ?? null,
            lastLeafRead: covered[covered.length - 1] ?? null,
            candidates: rows.length,
            leavesWithCandidates: [...new Set(rows.map((r) => r.leaf))],
            rows
          }
        },
        [REPO, Number(minInk)]
      )
      if (out) {
        const lines = [
          `# Pictures the reading found — ${found.book}`,
          '',
          `${found.candidates} candidate(s) on ${found.leavesWithCandidates.length} leaf/leaves, ` +
            `out of ${found.leavesRead} leaves read (${found.firstLeafRead}–${found.lastLeafRead}).`,
          '',
          'Ink is the fraction of the region that is ink — why it was offered, not how sure',
          'anything is. Look at each on the render before deciding it is a picture.',
          '',
          '| Leaf | Ink | Box (x, y, w × h) |',
          '| ---: | ---: | --- |',
          ...found.rows.map((r) => `| ${r.leaf} | ${r.ink} | ${r.x}, ${r.y}, ${r.w} × ${r.h} |`)
        ]
        writeFileSync(resolve(REPO, out), lines.join('\n') + '\n')
        return { ...found, wrote: resolve(REPO, out) }
      }
      return found
    },

    ocr: async ([...ns]) => {
      // `ocr 37 fresh` re-reads the pixels instead of the cache, which is how
      // to tell a leaf the cache has no words for from a leaf Tesseract cannot
      // read. The two look identical from outside and want opposite work: one
      // is a hole in the cache to refill, the other is a leaf that needs eyes.
      const fresh = ns.includes('fresh')
      // `--clean=<preset>` reads the leaves through that cleaning, on the
      // same path recon takes, so this verb measures what recon does.
      const cleanFlag = ns.find((n) => n.startsWith('--clean='))
      const clean = cleanFlag ? cleanFlag.slice('--clean='.length) : null
      const pages = ns.filter((n) => n !== 'fresh' && !n.startsWith('--')).map(Number)
      return page.evaluate(
        async ([repo, list, ignoreCache, clean]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
          const ocrMod = await import(`/@fs${repo}/src/platform/browser/ocr.ts`)
          const pdfMod = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const cleanupMod = await import(`/@fs${repo}/src/core/image/cleanup.ts`)
          const leafMod = await import(`/@fs${repo}/src/platform/browser/cleanup.ts`)
          const leafMod2 = await import(`/@fs${repo}/src/core/project/leaves.ts`)
          const preset =
            clean === null ? cleanupMod.DEFAULT_CLEANUP : cleanupMod.parseCleanupPreset(clean)
          if (!preset) {
            throw new Error(
              `\`${clean}\` is not a cleaning preset: ${cleanupMod.CLEANUP_PRESETS.join(', ')}.`
            )
          }
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const file = await runStore.loadSourceFile(newest.key)
          if (!file) throw new Error('The scan is not stored on this device.')
          const cached =
            ignoreCache || clean !== null
              ? null
              : await cacheMod.loadReconCache(newest.key, {
                  dpi: recon.RECON_DPI,
                  maxPages: null,
                  cleanup: preset
                })
          const text = {}
          const words = {}
          const say = (found) => found.map((w) => w.text).join(' ')
          // Counted beside the text, because an empty string is the one answer
          // that means two opposite things: a leaf the cache has no words for
          // (a hole to refill) and a leaf the engine could not read (a leaf
          // that needs eyes). Both print as `""` and want different work.
          const note = (n, found) => {
            text[n] = say(found)
            words[n] = found.length
          }
          if (cached) {
            for (const n of list)
              note(
                n,
                cached.words.filter((w) => w.pageIndex === n)
              )
            return { source: 'cache', text, words }
          }
          const engine = new ocrMod.OcrEngine()
          let doc = await pdfMod.openPdf(file)
          const leaves = doc.numPages
          // Refused here, before a single page is rendered. Leaves count from
          // zero and nothing used to say so, so a batch asking for 1..N got
          // the second page onward, lost the first, and reported the count it
          // was asked for. See `checkLeafRange`.
          const range = leafMod2.checkLeafRange(list, leaves)
          if (range.message !== '') throw new Error(range.message)
          const widened = []

          // pdf.js keeps per-page state on the document, and `page.cleanup()`
          // frees the page's own intermediates without emptying that. Over a
          // few hundred leaves it accumulates until the renderer is killed —
          // which is what took this down mid-sweep on leaf 110 of a 328-leaf
          // book, and again at 280. Read one at a time, every one of those
          // leaves is fine; it was never a bad leaf.
          //
          // So the document is closed and reopened every so often. The file is
          // already in memory, so reopening costs a parse of the cross-reference
          // table and nothing else, and it holds the working set flat the way
          // `renderPage` already holds one page's pixels flat.
          const RECYCLE_AFTER = 40
          let sinceOpen = 0

          try {
            for (const n of list) {
              if (sinceOpen >= RECYCLE_AFTER) {
                await doc.destroy()
                doc = await pdfMod.openPdf(file)
                sinceOpen = 0
              }
              sinceOpen++
              if (n < 0 || n >= leaves) {
                text[n] = ''
                words[n] = null
                continue
              }
              const rendered = await pdfMod.renderPage(doc, n, recon.RECON_DPI)
              const result = await leafMod.recognizeLeaf(engine, rendered.canvas, n, preset)

              // Does the frame cut through ink? A leaf printed with margins
              // has bare paper at its edges, so ink hard against the frame
              // means the frame is not the leaf — the capture is placed so
              // that the page box shows only part of it. Leaf 57 of *The
              // Human Aura* loses the right half of every line that way and
              // reads as 113 words of a 202-word page: not empty, which is why
              // "did it read nothing?" is the wrong question, and a check that
              // asked it would have passed this leaf.
              //
              // Measured rather than assumed, and measured on the leaf's own
              // paper tone, which is what `inkProfile` does — old paper is
              // cream, foxed and unevenly lit, and a fixed threshold reads a
              // blank leaf as ink on one book and misses type on the next.
              const w = rendered.canvas.width
              const h = rendered.canvas.height
              const strip = Math.max(2, Math.round(w * 0.006))
              const edges = [
                { x0: w - strip, y0: h * 0.1, x1: w, y1: h * 0.9 },
                { x0: 0, y0: h * 0.1, x1: strip, y1: h * 0.9 }
              ].map((box) => pdfMod.inkProfile(rendered.canvas, box).fraction)
              const cutsInk = Math.max(...edges) > 0.06

              rendered.canvas.width = 0
              rendered.canvas.height = 0
              if (result.words.length > 0 && !cutsInk) {
                note(n, result.words)
                continue
              }

              // Render everything the page draws and keep whichever reading
              // found more. Not the default: it costs a second OCR pass, and
              // the wider frame moves every word box — which is the unit the
              // crops and the illustration cuts are measured in.
              const whole = await pdfMod.renderPage(doc, n, recon.RECON_DPI, { wholeImage: true })
              const second = await leafMod.recognizeLeaf(engine, whole.canvas, n, preset)
              whole.canvas.width = 0
              whole.canvas.height = 0
              const better = second.words.length > result.words.length
              note(n, better ? second.words : result.words)
              if (better) widened.push(n)
            }
          } finally {
            await engine.dispose()
            // Never left open. This verb held a document for the life of the
            // page and freed it only when the page died.
            await doc.destroy()
          }
          // Said out loud: these words were read in a different frame from
          // every other leaf's, so their boxes do not line up with the cached
          // reading and a crop taken from one will not land where it should.
          return { source: 'pixels', cleanup: preset, leaves, text, words, readWhole: widened }
        },
        [REPO, pages, fresh, clean]
      )
    },

    /**
     * The second reader over the named leaves (all by default), as the file
     * `witness` consumes.
     *
     *   second [leaf…] [--out second.json] [--tier tiny|small] [--layer] [--boxes boxes.json]
     *
     * Writes `{ "<leaf>": "text" }` — exactly the contract `witness` already
     * takes — and reports per leaf the lines found and the time taken, naming
     * the book and run the pixels came from. `--layer` reads the file's own
     * text layer instead of running the engine: on a scan carrying somebody's
     * OCR (five of ten books on the shelf) that layer is already a second
     * digitisation, and the same file lets the two witnesses be scored against
     * each other. Each leaf is rendered at the recon DPI, read, and released;
     * the engine reads the original render, never a cleaned one.
     *
     * Cached in `localStorage` under the file, the DPI and the model id, so a
     * whole book read once is not read again; a record under another model or
     * DPI is never served. Not the recon store: that store is capped and
     * evicts oldest-first, and a book's worth of second-reader text must not
     * push a ten-minute OCR reading out. Text only, so a long book is under a
     * megabyte; a full quota skips the cache and says so.
     */
    second: async (args) => {
      const { writeFile } = await import('node:fs/promises')
      // The arguments, `--boxes` and its rules included: `lib/second-options.mjs`.
      const asked = secondOptions(args)
      const { leaves, tier, layer, boxes, rereadCached } = asked
      const out = await workTarget('second.json', asked.out)
      // `--boxes <file>` also keeps each line's box, in recon pixels (the
      // reader's own `{ text, x, y, width, height }`, by leaf), for cutting
      // crops of the places this reading disagrees with another. A working
      // file like `--out`, since it carries the lines' text too.
      const boxesOut = boxes === null ? null : await workTarget('boxes.json', boxes)
      const built = await page.evaluate(
        async ([repo, leaves, tier, layer, withBoxes, rereadCached]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const pdfMod = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const secondMod = await import(`/@fs${repo}/src/platform/browser/second-reader.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const file = await runStore.loadSourceFile(newest.key)
          if (!file) throw new Error('The scan is not stored on this device.')
          if (!layer && !secondMod.SECOND_READER_TIERS.includes(tier)) {
            throw new Error(
              `\`${tier}\` is not a tier: ${secondMod.SECOND_READER_TIERS.join(', ')}.`
            )
          }
          const model = layer ? 'text-layer' : secondMod.secondReaderModelId(tier)
          const cacheKey = `pdbf.second.${newest.key}\u0000${model}\u0000${recon.RECON_DPI}`
          let texts = {}
          try {
            const cached = JSON.parse(localStorage.getItem(cacheKey) ?? 'null')
            if (cached && cached.model === model && cached.dpi === recon.RECON_DPI)
              texts = { ...cached.texts }
          } catch {
            texts = {}
          }
          const doc = await pdfMod.openPdf(file)
          const wanted =
            leaves.length > 0 ? leaves : Array.from({ length: doc.numPages }, (_, i) => i)
          const per = []
          const boxes = {}
          try {
            for (const n of wanted) {
              if (n < 0 || n >= doc.numPages) continue
              // The cache holds text alone: a leaf whose boxes are wanted is read again.
              if (typeof texts[n] === 'string' && !rereadCached) {
                per.push({ leaf: n, cached: true })
                continue
              }
              const t0 = performance.now()
              if (layer) {
                const read = await pdfMod.extractPageWords(doc, n, recon.RECON_DPI)
                texts[n] = read.text
                per.push({
                  leaf: n,
                  words: read.words.length,
                  ms: Math.round(performance.now() - t0)
                })
              } else {
                const rendered = await pdfMod.renderPage(doc, n, recon.RECON_DPI)
                try {
                  const read = await secondMod.readLeafSecond(rendered.canvas, n, tier)
                  texts[n] = read.text
                  if (withBoxes) boxes[n] = read.lines
                  per.push({
                    leaf: n,
                    lines: read.lines.length,
                    ms: Math.round(read.ms),
                    meanConfidence: Math.round(read.meanConfidence * 1000) / 1000
                  })
                } finally {
                  rendered.canvas.width = 0
                  rendered.canvas.height = 0
                }
              }
            }
          } finally {
            await doc.destroy()
          }
          let cachedOk = true
          try {
            localStorage.setItem(cacheKey, JSON.stringify({ model, dpi: recon.RECON_DPI, texts }))
          } catch {
            cachedOk = false
          }
          return {
            book: newest.fileName,
            key: newest.key,
            model,
            per,
            texts,
            boxes,
            leaves: doc.numPages,
            cachedOk
          }
        },
        [REPO, leaves, tier, layer, boxesOut !== null, rereadCached]
      )
      // The contract `witness` takes: leaf → text, nothing else.
      const second = {}
      for (const n of Object.keys(built.texts).sort((a, b) => Number(a) - Number(b))) {
        if (leaves.length === 0 || leaves.includes(Number(n))) second[n] = built.texts[n]
      }
      await writeFile(out, JSON.stringify(second, null, 1))
      if (boxesOut) await writeFile(boxesOut, JSON.stringify(built.boxes))
      const fresh = built.per.filter((p) => !p.cached)
      return {
        wrote: out,
        ...(boxesOut ? { boxes: boxesOut } : {}),
        book: built.book,
        model: built.model,
        read: fresh.length,
        cached: built.per.length - fresh.length,
        msPerLeaf: fresh.length
          ? Math.round(fresh.reduce((n, p) => n + p.ms, 0) / fresh.length)
          : null,
        ...(built.cachedOk ? {} : { note: 'localStorage is full; this reading was not cached.' }),
        per: built.per.slice(0, 12)
      }
    },

    /**
     * Measure the cleaning presets against the proofed text, leaf by leaf.
     *
     *   cleantrial trial.json --truth truth.json --leaves 13,27,51 [--presets off,gentle]
     *
     * For each named leaf: one render, then one read per preset through
     * `recognizeLeaf` — the same call recon makes — and each reading aligned
     * against that leaf's proofed words from `truth` (`drive.mjs truth`),
     * with `compareWitnesses`. What is recorded per leaf and preset is what
     * the plan asks for: words, agreeing, substantive disagreements, joined
     * ones, mean confidence, and the milliseconds cleaning and reading took.
     * `scripts/cleanup-ledger.mjs` turns the files into the ledger's table.
     *
     * The truth text is the leaf's furniture, body words and notes in that
     * order, because the engine reads the running head first and the notes
     * last, and an alignment that left the furniture out would charge every
     * preset the same few words for reading the page correctly.
     */
    cleantrial: async (args) => {
      const { writeFile } = await import('node:fs/promises')
      const isFlagValue = (list, a) => {
        const at = list.indexOf(a)
        return at > 0 && list[at - 1].startsWith('--')
      }
      const out = await workTarget(
        'cleantrial.json',
        args.find((a) => !a.startsWith('--') && !isFlagValue(args, a))
      )
      const value = (flag) => {
        const at = args.indexOf(flag)
        return at === -1 ? null : (args[at + 1] ?? null)
      }
      const truthPath = value('--truth')
      const leavesArg = value('--leaves')
      if (!truthPath || !leavesArg) {
        throw new Error('cleantrial [out.json] --truth <truth.json> --leaves 1,2,3 [--presets a,b]')
      }
      const truth = await readJson(workInput(truthPath))
      const leaves = leavesArg.split(',').map(Number)
      const presets = (value('--presets') ?? 'off,gentle,gentle+despeckle,binarise').split(',')
      const byLeaf = new Map(truth.leaves.map((l) => [l.pageIndex, l]))
      const wanted = leaves.map((n) => {
        const l = byLeaf.get(n)
        if (!l) throw new Error(`truth.json has no leaf ${n}`)
        return { pageIndex: n, text: [...l.furniture, ...l.words, ...l.notes].join(' ') }
      })
      const rows = await page.evaluate(
        async ([repo, wanted, presets]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const ocrMod = await import(`/@fs${repo}/src/platform/browser/ocr.ts`)
          const pdfMod = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const cleanupMod = await import(`/@fs${repo}/src/core/image/cleanup.ts`)
          const leafMod = await import(`/@fs${repo}/src/platform/browser/cleanup.ts`)
          const witness = await import(`/@fs${repo}/src/core/witness/index.ts`)
          for (const p of presets) {
            if (!cleanupMod.parseCleanupPreset(p)) throw new Error(`\`${p}\` is not a preset.`)
          }
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const file = await runStore.loadSourceFile(newest.key)
          if (!file) throw new Error('The scan is not stored on this device.')
          const engine = new ocrMod.OcrEngine()
          const doc = await pdfMod.openPdf(file)
          const rows = []
          try {
            for (const { pageIndex, text } of wanted) {
              const rendered = await pdfMod.renderPage(doc, pageIndex, recon.RECON_DPI)
              for (const preset of presets) {
                const read = await leafMod.recognizeLeaf(engine, rendered.canvas, pageIndex, preset)
                const report = witness.compareWitnesses(read.text, text, {
                  confidence: read.words.map((w) => w.confidence)
                })
                rows.push({
                  book: newest.fileName,
                  leaf: pageIndex,
                  preset,
                  truthWords: text.split(/\s+/u).filter(Boolean).length,
                  words: report.words,
                  agreeing: report.agreeing,
                  substantive: report.disagreements.filter((d) => d.kind === 'substantive').length,
                  joined: report.disagreements.filter((d) => d.kind === 'joined').length,
                  meanConfidence: Math.round(read.meanConfidence * 10) / 10,
                  cleanupMs: Math.round(read.cleanupMs),
                  ocrMs: Math.round(read.ocrMs)
                })
              }
              rendered.canvas.width = 0
              rendered.canvas.height = 0
            }
          } finally {
            await engine.dispose()
            await doc.destroy()
          }
          return rows
        },
        [REPO, wanted, presets]
      )
      await writeFile(out, JSON.stringify(rows, null, 1))
      const by = {}
      for (const r of rows) {
        const b = (by[r.preset] ??= { leaves: 0, substantive: 0, agreeing: 0, words: 0 })
        b.leaves += 1
        b.substantive += r.substantive
        b.agreeing += r.agreeing
        b.words += r.words
      }
      return { wrote: out, leaves: leaves.length, presets, by }
    },

    /**
     * What shelf this device is connected to, and putting the book on it.
     *
     * `save` writes a book file to *this filesystem*, and two places in this
     * driver said it pushed to the shelf. It never has, and the difference is
     * the whole point of having a shelf: this container is reclaimed when the
     * session ends, and a book that only ever reached a local file was work
     * done into a machine that is about to be thrown away.
     *
     * `shelf` says what is configured. `shelf push` sends the current book
     * through `pushBookToShelf` — the same call the app makes when a reading
     * finishes, so a book put up by hand is byte-for-byte the one put up
     * automatically.
     *
     * No credential ever crosses this channel in either direction: the token is
     * the app's, read from where the app keeps it, and it is never reported.
     */
    shelf: async ([action, what = 'the reading, from a session']) => {
      return page.evaluate(
        async ([repo, action, what]) => {
          const settings = await import(`/@fs${repo}/src/platform/browser/settings.ts`)
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const shelfSave = await import(`/@fs${repo}/src/platform/browser/shelf-save.ts`)
          const sync = await import(`/@fs${repo}/src/core/sync/index.ts`)

          // `ShelfConfig` is `{ repo, branch, token }` and `repo` is the whole
          // `owner/name`. This read `config.owner`, which the shape has never
          // had: `connected` was therefore false for every browser that ever
          // ran it, `repository` was always null, and `shelf push` refused a
          // properly connected shelf with a message saying none was connected.
          const config = settings.loadShelf()
          const connected = Boolean(config?.repo && config?.token)
          const where = config?.repo || null
          if (action !== 'push') {
            // The token is never in this reply, only whether there is one.
            return { connected, repository: where, branch: config?.branch ?? null }
          }
          if (!connected) {
            throw new Error(
              'No shelf is connected in this browser. Connect one in the app’s Settings ' +
                'panel first — the token is yours and never travels through this driver.'
            )
          }

          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')

          // The app's own by-hand path, not a second assembly of the same
          // steps: a book put up from here has to be the same file as one put
          // up from the Settings panel, or opening it later would depend on
          // which button was pressed months earlier.
          const result = await shelfSave.pushStoredBook(config, newest.key, what)
          return {
            repository: where,
            pushed: result.path ?? null,
            note: result.note ?? null,
            queries: sync.queriesPath(newest.key),
            rulings: sync.rulingsPath(newest.key)
          }
        },
        [REPO, action ?? '', what]
      )
    },

    /**
     * Write the rest of a shelf directory beside a `book.json` already saved
     * there — the catalogue card and the two editorial sheets.
     *
     * `shelf push` needs a token in the browser, and a token must never travel
     * through this driver. A session working in a container therefore puts a
     * book up the other way: `save - <shelf>/books/<slug>/book.json` writes the
     * book and its pictures, and this writes the three files that go beside it.
     *
     * Everything here comes out of the app's own functions: core's
     * `catalogueCard` and `cardText` (which `scripts/shelf-card.ts` and
     * `scripts/shelf-new-book.ts` also write with), `editorialSheets`, and
     * `sync`'s path rules. A shelf whose directories were written two ways
     * would list the same book differently depending on which door it went
     * up through. The card is built from the
     * `book.json` **on disk** rather than from the run in this browser, so it
     * cannot describe a file that is not there. For the card alone, with no
     * browser and no sheet touched, `shelf-card.ts`.
     */
    card: async ([dir]) => {
      if (!dir) throw new Error('card <shelf-book-directory>')
      const { writeFile } = await import('node:fs/promises')
      const where = resolve(REPO, dir)
      // The sheets written here quote the book: never into this repository.
      await refuseInsideTools(resolve(where, 'queries.md'), null)
      const json = await readText(resolve(where, 'book.json'))
      // The sheets are headed with the book's name, as `queries` heads them:
      // the export title where the book has reached that gate, else whatever
      // a person already wrote at the head of the sheet. The run in this
      // browser carries the scan's on-disk name, `<sha256>.pdf`, which is
      // what three sheets on Patterns Vol. I were retitled to by this verb.
      const onSheet = (() => {
        try {
          const head = readFileSync(resolve(where, 'queries.md'), 'utf8').split('\n')[0] ?? ''
          const named = / — (.+)$/u.exec(head)?.[1] ?? null
          return named && !/\.(pdf|epub)$/iu.test(named) ? named : null
        } catch {
          return null
        }
      })()
      const sheetTitle = JSON.parse(json).answers?.export?.title
        ? `*${await bookTitle(where)}*`
        : onSheet
      const built = await page.evaluate(
        async ([repo, json, sheetTitle]) => {
          const shelfSave = await import(`/@fs${repo}/src/platform/browser/shelf-save.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const sync = await import(`/@fs${repo}/src/core/sync/index.ts`)
          const parsed = project.parseBookFile(json)
          const key = parsed.run.key
          // Everything both the card and the sheets read is in the book file
          // — its transcriptions, its rulings, its proposals — so both are
          // built from the file **on disk** and from nothing in this
          // browser. The sheets used to come from the run cached here under
          // the file's key, and a cache is whatever some earlier session
          // left in it: on Patterns Vol. II that run predated four rulings
          // the book file already held, and `card` rewrote rulings.md
          // without them, with nothing to say so. It also meant a book
          // whose scan no shelf can hold, and so has no run here at all
          // (Vol. I of *Isis Unveiled*), got a card and no sheets.
          const card = sync.catalogueCard(key, json, parsed.scan?.path ?? null)
          return {
            card,
            cardText: sync.cardText(card),
            sheets: shelfSave.editorialSheets({
              ...parsed.run,
              identityAnswers: {
                ...(parsed.run.identityAnswers ?? {}),
                ...(sheetTitle ? { title: sheetTitle } : {})
              }
            }),
            cardOnly: false
          }
        },
        [REPO, json, sheetTitle]
      )
      const wrote = []
      // Written exactly as the app writes it (`cardText`: two spaces, no final
      // newline), or every card this verb touches turns into a whole-file diff
      // the next time a ruling from the tablet rewrites it.
      await writeFile(resolve(where, 'about.json'), built.cardText)
      wrote.push('about.json')
      if (built.sheets) {
        for (const [name, text] of [
          ['queries.md', built.sheets.queries],
          ['rulings.md', built.sheets.rulings],
          // Its own file and never a column of `queries.md`: what the reader
          // would answer, for the editor to look at away from the gate.
          ['proposals.md', built.sheets.proposals]
        ]) {
          if (!text) continue
          await writeFile(resolve(where, name), text.endsWith('\n') ? text : `${text}\n`)
          wrote.push(name)
        }
      }
      return { directory: where, wrote, card: built.card, cardOnly: built.cardOnly }
    },

    /**
     * Our reading of every leaf set beside somebody else's, and the places
     * the two could not agree.
     *
     * The argument for OCR has always been that it is not a language model, so
     * it shares no blind spots with whatever else read the page. That does not
     * stop at one engine: a book digitised twice — by archive.org's OCR, by a
     * Project Gutenberg volunteer — carries independent readings of the same
     * setting, and where two of them agree word for word that is evidence
     * neither could give alone.
     *
     * `second.json` is `{ "<leaf>": "text" }`. What comes back is, per leaf,
     * how far the two agree and every place they do not, **sorted worst-first
     * by our own engine's confidence** — a real probability (SPEC §4), and the
     * one honest way to say which disagreements are Tesseract stumbling and
     * which are the compositor and the other transcription genuinely differing.
     *
     * This does not skip the pixels and does not adopt anybody's text. It turns
     * "check every word of every leaf against the scan" into "check the places
     * two readers could not agree on", which is an order of magnitude shorter
     * with the hardest cases at the top.
     */
    witness: async ([secondPath, given, ...ns]) => {
      if (!secondPath) throw new Error('witness <second.json> [out.json] [leaf...] [--ours <f>]')
      const { writeFile } = await import('node:fs/promises')
      const out = await workTarget('witness.json', given)
      const second = await readJson(workInput(secondPath))
      // `--ours <file>` compares a reading of our own that is not the raw OCR
      // — a draft, with the running head and folio already taken off the top.
      // Without it the commonest disagreement on every single leaf is the page
      // furniture, which the other transcription strips and ours keeps: eighty
      // rows of `"14 the human aura" -> ""` burying the real ones.
      //
      // The cost is honest and reported: a supplied reading carries no word
      // confidences, so nothing can be sorted by which of them our engine was
      // unsure about.
      const oursAt = ns.indexOf('--ours')
      const oursPath = oursAt === -1 ? null : ns[oursAt + 1]
      const ours = oursPath ? await readJson(workInput(oursPath)) : null
      const only = ns
        .filter((_, i) => i !== oursAt && i !== oursAt + 1)
        .map(Number)
        .filter(Number.isFinite)
      const report = await page.evaluate(
        async ([repo, second, only, ours]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const witnessMod = await import(`/@fs${repo}/src/core/witness/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const cached = await cacheMod.loadReconCache(newest.key, recon.BOOK_RECON)
          // Only when this needs *our* reading. A supplied one (`--ours`) is
          // already a reading; the cache would add nothing but the per-word
          // confidences, which a supplied reading has none of anyway. Demanding
          // it regardless made the verb refuse every book read before the cache
          // existed — which is exactly the set of books most in need of a
          // second opinion.
          if (!cached && !ours) {
            throw new Error(
              'No cached reading here and no `--ours` given, so there is nothing of ours to ' +
                'compare. Run recon, or supply a reading with `--ours <file>`.'
            )
          }

          const byLeaf = new Map()
          for (const w of cached?.words ?? []) {
            if (!byLeaf.has(w.pageIndex)) byLeaf.set(w.pageIndex, [])
            byLeaf.get(w.pageIndex).push(w)
          }

          const leaves = []
          for (const key of Object.keys(second)) {
            const leaf = Number(key)
            if (!Number.isFinite(leaf)) continue
            if (only.length > 0 && !only.includes(leaf)) continue
            const words = byLeaf.get(leaf) ?? []
            const supplied = ours ? String(ours[key] ?? '') : null
            const report = witnessMod.compareWitnesses(
              supplied ?? words.map((w) => w.text).join(' '),
              String(second[key] ?? ''),
              supplied === null ? { confidence: words.map((w) => w.confidence) } : {}
            )
            leaves.push({
              leaf,
              ourWords: report.words,
              agreement: Number(report.agreement.toFixed(3)),
              needEyes: report.needEyes,
              // Worst first: where two readers differ *and* the one holding the
              // pixels was unsure is the top of any list worth working.
              disagreements: report.disagreements
                .filter((d) => d.kind !== 'joined')
                .sort((a, b) => (a.confidence ?? 101) - (b.confidence ?? 101)),
              joins: witnessMod.joinsSettled(report).length
            })
          }
          leaves.sort((a, b) => a.leaf - b.leaf)
          return {
            leaves,
            // A leaf our engine read nothing on cannot disagree with anybody,
            // so it scores a perfect nothing and would sit quietly at the top
            // of a sorted list. Named separately, because it is the one row
            // here that means "this leaf was never checked".
            unread: leaves.filter((l) => l.ourWords === 0).map((l) => l.leaf),
            agreement: Number(
              (leaves.reduce((n, l) => n + l.agreement, 0) / Math.max(1, leaves.length)).toFixed(3)
            ),
            needEyes: leaves.reduce((n, l) => n + l.needEyes, 0)
          }
        },
        [REPO, second, only, ours]
      )
      await writeFile(out, JSON.stringify(report, null, 1), 'utf8')
      return {
        wrote: out,
        ours: oursPath ?? 'the cached OCR, furniture and all',
        leaves: report.leaves.length,
        agreement: report.agreement,
        needEyes: report.needEyes,
        unread: report.unread,
        worst: [...report.leaves]
          .sort((a, b) => a.agreement - b.agreement)
          .slice(0, 8)
          .map((l) => ({ leaf: l.leaf, agreement: l.agreement, needEyes: l.needEyes }))
      }
    },

    /**
     * Put the file's own emphasis onto a batch somebody has already corrected.
     *
     * Seven readers corrected the structure of half of _Patterns of the
     * Hypnotic Techniques_ Vol. I before `DraftWord.italic` existed, and on
     * this book the italics are not decoration: leaf 20 says outright that
     * they mark the interspersed hypnotic suggestions, so on the interspersal
     * technique the italic run *is* the content. Reading those leaves again to
     * get them is hours of work for something the file states.
     *
     * So the leaf is re-drafted — which now carries the emphasis — and the two
     * are lined up by their words. A corrected block is a *re-division* of the
     * draft's words, joined and split and moved into cells, so positions are
     * worth nothing here and tokens are worth everything; see
     * `@core/draft/emphasis`, which is the same walk the draft itself uses.
     *
     * Nothing is written to the store and no text is changed: this reads a
     * batch and writes a batch, with `emphasis` on the blocks that have any.
     * Land it with `transcribe` afterwards, as usual.
     *
     * The report to read is `unmatched`. A scatter of ones is a reader having
     * typed a word the file lost; a **run** of them on one leaf means that
     * leaf's blocks were lined up against the wrong part of the draft — which
     * is what a reader turning a paragraph into a table looks like, since that
     * moves the words — and the emphasis on that leaf is not to be trusted.
     */
    emphasis: async ([inPath, outPath]) => {
      if (!inPath) throw new Error('emphasis <done.json> [out.json]')
      const { writeFile } = await import('node:fs/promises')
      const batch = await readJson(resolve(REPO, inPath))
      const pages = Array.isArray(batch) ? batch : (batch.pages ?? [])
      if (pages.length === 0) throw new Error(`${inPath} holds no pages.`)

      const marked = await page.evaluate(
        async ([repo, given]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const draftMod = await import(`/@fs${repo}/src/core/draft/index.ts`)
          const emphasisMod = await import(`/@fs${repo}/src/core/draft/emphasis.ts`)
          const schema = await import(`/@fs${repo}/src/core/transcribe/index.ts`)
          const pdfMod = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const cached = await cacheMod.loadReconCache(newest.key, recon.BOOK_RECON)
          const covered = new Set((cached?.words ?? []).map((w) => w.pageIndex))

          // The cache is a convenience here and never the source. A face is a
          // fact this verb reads out of the *file*, and for the only kind of
          // book that states one — born-digital, no pixels — the reading is
          // `extractPageWords`, which is the same call recon itself makes and
          // takes milliseconds a leaf. So a cache that cannot serve (none at
          // all, a leaf it never reached, or one written before this app read
          // the face being asked for) falls back to reading the leaf rather
          // than refusing the book: refusing sends a session away to rebuild a
          // cache for an answer the file will give directly.
          let doc = null
          const wordsFor = async (n) => {
            if (covered.has(n)) return cached.words.filter((w) => w.pageIndex === n)
            if (doc === null) {
              const file = await runStore.loadSourceFile(newest.key)
              if (!file) return null
              doc = await pdfMod.openPdf(file)
            }
            if (n >= doc.numPages) return null
            const read = await pdfMod.extractPageWords(doc, n, recon.RECON_DPI)
            return read.words
          }

          const report = []
          for (const leaf of given) {
            const n = leaf.pageIndex
            const words = await wordsFor(n)
            if (!words || words.length === 0) {
              report.push({ leaf: n, read: false })
              continue
            }
            // No vocabulary and no expected folio: this is not a draft anybody
            // reads, only a stream of words with faces on them, and hyphen
            // healing here would put the source *further* from the corrected
            // text rather than nearer it.
            const drafted = draftMod.draftPage(words)
            const source = drafted.blocks.flatMap((b) =>
              emphasisMod.asSource(b.text, b.emphasis, b.strong)
            )
            // A table's cells, never its flattened view: the reader's own
            // division is what the indices have to come back in.
            // Markup first. Some readers on this volume marked the italics
            // they could see by hand, in `<i>` tags, which is the notation the
            // app reads everywhere else — so the text carries `<i>Syntactic`
            // as a *word* and matches nothing. `normalizeMarkup` is the one
            // reader of that notation and turns it back into text plus
            // indices, which is also what makes the hand marking usable as a
            // second witness below.
            const texts = []
            const spans = []
            // `normalizeTable` first, because a batch may name a table by its
            // cells alone and leave the flattened view to be derived — which
            // is allowed, and which leaves `text` undefined for the markup
            // reader to trip over.
            leaf.blocks = (leaf.blocks ?? []).map((b) =>
              schema.normalizeMarkup(schema.normalizeTable(b))
            )
            for (const block of leaf.blocks) {
              const cells = block.cells?.flat()
              spans.push({
                block,
                from: texts.length,
                cells: cells?.length ?? 0,
                byHand: block.emphasis
              })
              texts.push(...(cells ?? [block.text]))
            }
            const read = emphasisMod.emphasisForTexts(texts, source)
            // The bold by the same walk over the same alignment. Kept apart
            // from the italic because on this book they mean different things:
            // the italic marks a quotation, the bold marks the portion of it
            // the hypnotist marks analogically, and leaf 14 tells the reader
            // to notice "the portion in bold type".
            const readBold = emphasisMod.emphasisForTexts(texts, source, 'bold')
            let put = 0
            let putBold = 0
            let byHand = 0
            let agreed = 0
            for (const { block, from, cells, byHand: hand } of spans) {
              const mine =
                cells > 0 ? read.emphasis.slice(from, from + cells) : [read.emphasis[from] ?? []]
              const flat =
                cells > 0
                  ? emphasisMod.flattenCellEmphasis(block.cells ?? [], mine)
                  : (mine[0] ?? [])
              // Where a reader marked by hand, the two are compared before
              // the file's answer replaces it. The file *states* the face, and
              // a reader was looking at a render drawn from that same file, so
              // the file is the better witness — but a hand marking the file
              // does not carry is a place to look, and the comparison is free.
              if (hand) {
                byHand += hand.length
                const has = new Set(flat)
                agreed += hand.filter((i) => has.has(i)).length
              }
              if (flat.length > 0) {
                block.emphasis = flat
                put += flat.length
              } else delete block.emphasis

              const mineBold =
                cells > 0
                  ? readBold.emphasis.slice(from, from + cells)
                  : [readBold.emphasis[from] ?? []]
              const flatBold =
                cells > 0
                  ? emphasisMod.flattenCellEmphasis(block.cells ?? [], mineBold)
                  : (mineBold[0] ?? [])
              // A heading's weight belongs to the design, never to the file.
              // `headingStyle` decides the size, the centring and the small
              // capitals of every heading in the book, and a converted file
              // tags whichever display lines its producer happened to set
              // heavy — on this volume 49 of 78, which would have printed as
              // two kinds of heading for a reason no reader could see. An
              // italic in a heading is kept, because there it names a thing
              // (an article's title) rather than saying "this is a heading".
              if (block.kind === 'heading') {
                delete block.strong
              } else if (flatBold.length > 0) {
                block.strong = flatBold
                putBold += flatBold.length
              } else delete block.strong
            }
            report.push({
              leaf: n,
              read: true,
              marked: put,
              bold: putBold,
              inDraft: drafted.blocks.reduce((k, b) => k + (b.emphasis?.length ?? 0), 0),
              of: read.total,
              byHand,
              agreed,
              unmatched: read.unmatched.map((u) => u.is)
            })
          }
          return { pages: given, report }
        },
        [REPO, pages]
      )

      const out = outPath ?? inPath
      await writeFile(
        resolve(REPO, out),
        JSON.stringify(
          Array.isArray(batch) ? marked.pages : { ...batch, pages: marked.pages },
          null,
          1
        ) + '\n'
      )
      const put = marked.report.reduce((n, r) => n + (r.marked ?? 0), 0)
      const inDraft = marked.report.reduce((n, r) => n + (r.inDraft ?? 0), 0)
      return {
        wrote: out,
        leaves: marked.report.length,
        marked: put,
        // What the draft had to give, beside what landed. The two differ when
        // a leaf was re-divided in a way that moved its words, and that gap is
        // the number to look at before landing the batch.
        inDraft,
        unread: marked.report.filter((r) => !r.read).map((r) => r.leaf),
        // Where a reader marked the italics by hand, what the file made of the
        // same words. A free second witness, and the one number here that says
        // anything about whether the file's faces are worth believing.
        byHand: marked.report.reduce((n, r) => n + (r.byHand ?? 0), 0),
        byHandAgreed: marked.report.reduce((n, r) => n + (r.agreed ?? 0), 0),
        leavesWithUnmatched: marked.report
          .filter((r) => (r.unmatched?.length ?? 0) > 0)
          .map((r) => ({
            leaf: r.leaf,
            lost: r.unmatched.length,
            of: r.of,
            words: r.unmatched.slice(0, 12)
          }))
      }
    },

    /**
     * An EPUB's spine documents as a batch for `transcribe`, read by the app's
     * own importer.
     *
     * A book put on the shelf by `shelf-new-book.ts` holds its first leaf and
     * nothing more, and the wizard's EPUB door builds a fresh run rather than
     * filling one that exists. So the rest of the spine had no way in except a
     * session converting the markup itself — a second implementation of
     * `openEpub`, disagreeing with the first about what a `<blockquote>` is.
     * This runs `openEpub` in the page and writes the named documents (all of
     * them by default) as `{ pages }`, with the text-quality verdict beside
     * them. Nothing is stored: `transcribe` is still the one verb that lands.
     *
     *   epub <book.epub> <out.json> [spine index...]
     */
    epub: async ([epubPath, out, ...ns]) => {
      if (!epubPath || !out) throw new Error('epub <book.epub> <out.json> [spine index...]')
      const { writeFile } = await import('node:fs/promises')
      const full = resolve(REPO, epubPath)
      const wanted = ns.map(Number)
      if (wanted.some((n) => !Number.isInteger(n) || n < 0)) {
        throw new Error('Spine indices are whole numbers, counted from 0.')
      }
      const read = await page.evaluate(
        async ([repo, url, list]) => {
          const epub = await import(`/@fs${repo}/src/platform/browser/epub.ts`)
          const res = await fetch(url)
          if (!res.ok) throw new Error(`fetching the EPUB: ${res.status}`)
          const opened = await epub.openEpub(await res.arrayBuffer())
          const pages = opened.transcriptions.filter(
            (t) => list.length === 0 || list.includes(t.pageIndex)
          )
          return {
            spine: opened.transcriptions.length,
            pictures: opened.pictures.length,
            quality: opened.quality,
            pages
          }
        },
        [REPO, `http://127.0.0.1:${PORT}/file?path=${encodeURIComponent(full)}`, wanted]
      )
      await writeFile(resolve(REPO, out), JSON.stringify({ pages: read.pages }, null, 1))
      return {
        wrote: out,
        spine: read.spine,
        documents: read.pages.map((p) => ({ pageIndex: p.pageIndex, blocks: p.blocks.length })),
        pictures: read.pictures,
        quality: read.quality
      }
    },

    /**
     * The free reading, shaped like a page and ready to be corrected.
     *
     * With no API there is nothing that turns a leaf into blocks, and asking a
     * session to type one out from the render is the generative act this whole
     * design exists to avoid — a reader producing text from an image alone has
     * nothing to be wrong against. So the draft comes from the OCR that recon
     * already did and cached: every character is what Tesseract read off the
     * pixels, and what `draftPage` adds is the geometry it measured and threw
     * away — which lines sit together, which are indented, which are centred.
     *
     * The job that remains is therefore *"here is an image and here is a text,
     * where do they differ"*, which is the one shape of reading that cannot
     * confabulate a paragraph. Correct the draft against `leaf <n>`, then land
     * it with `transcribe`.
     *
     * `structural` is the reading order for that check: it lists what was
     * guessed rather than measured, so the correcting starts where the draft is
     * weakest. Nothing here is believed by anything downstream — the draft is
     * not saved, and only `transcribe` writes to the store.
     */
    draft: async ([out, ...ns]) => {
      if (!out || ns.length === 0) throw new Error('draft <out.json> <leaf> [leaf...]')
      const pages = ns.map(Number)
      if (pages.some((n) => !Number.isInteger(n) || n < 0)) {
        throw new Error('Leaves are whole numbers, counted from 0.')
      }
      const drafted = await page.evaluate(
        async ([repo, list]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const draftMod = await import(`/@fs${repo}/src/core/draft/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          // The cache first, because it is instant and because it is the
          // same reading every crop and word box on this device was built
          // from. Falling back to reading the leaves afresh rather than
          // refusing: the cache is only written once the user has agreed to
          // book data being kept here, and a session that declined that should
          // still be able to draft a page. Same DPI either way — a draft read
          // at a different one would put every box somewhere other than the
          // crops its corrections are checked against.
          const cached = await cacheMod.loadReconCache(newest.key, recon.BOOK_RECON)
          // The book's own vocabulary, which is what settles a line-break
          // hyphen: `ad-`/`vanced` and `thought-`/`transference` are the same
          // two marks on the page and different words in the book. Built here
          // rather than passed in because the evidence is already on this
          // device and weighing a chapter against itself is much weaker than
          // weighing it against the volume — recon has OCR'd all of it whether
          // or not any of it has been read.
          //
          // Leaves already transcribed go in first and matter more: they have
          // been corrected against the pixels, where the cache is raw OCR. Both
          // are used, because a book barely started has almost no transcription
          // and would otherwise get no rule at all.
          const run = await runStore.loadRun(newest.key)
          const readAlready = (run?.transcriptions ?? []).flatMap((t) =>
            (t.blocks ?? []).map((b) => b.text)
          )
          const vocabulary = cached
            ? draftMod.buildVocabulary([...readAlready, cached.words.map((w) => w.text).join(' ')])
            : null
          // The volume's numbering, voted rather than assumed.
          //
          // Leaves already transcribed vote first and count for most: their
          // folios were confirmed by a reader with the render. The leaves being
          // drafted now vote too, from a throwaway first pass — which costs
          // nothing, being geometry over boxes already in memory — so a book
          // with no transcription at all still gets an offset.
          //
          // `folioOffset` refuses below a quorum rather than trusting two
          // sightings, and names the leaves that dissent: on Chapter I those
          // were exactly the two whose folios OCR had misread, so the offset
          // and the list of leaves to look at fall out of the same count.
          const sightings = (run?.transcriptions ?? [])
            .filter((t) => typeof t.furniture?.folio === 'string')
            .map((t) => ({ pageIndex: t.pageIndex, folio: t.furniture.folio }))
          const firstPass = (pageIndex, words) => draftMod.draftPage(words).furniture.folio
          const drafts = new Map()
          if (cached) {
            for (const n of list) {
              const words = cached.words.filter((w) => w.pageIndex === n)
              drafts.set(n, words)
              const folio = firstPass(n, words)
              if (typeof folio === 'string') sightings.push({ pageIndex: n, folio })
            }
          }
          const numbering = draftMod.folioOffset(sightings)

          const draftOf = (pageIndex, words) => ({
            pageIndex,
            words: words.length,
            ...draftMod.draftPage(words, {
              ...(vocabulary ? { vocabulary } : {}),
              ...(numbering.offset === null
                ? {}
                : { expectedFolio: draftMod.folioFor(pageIndex, numbering.offset) })
            })
          })
          if (cached) {
            return {
              read: 'the cached reading',
              numbering: {
                rule:
                  numbering.offset === null
                    ? 'not voted — too few folios agree, so no leaf is rescued or checked by it'
                    : `leaf = folio + ${numbering.offset}`,
                agreed: numbering.agreed,
                votes: numbering.votes,
                // The leaves whose folio disagrees with the winner: the check
                // and the correction come out of the same count.
                dissenting: numbering.dissenting
              },
              // Said out loud: a draft weighed against 60,000 of the book's own
              // words and one weighed against nothing are different drafts, and
              // the second leaves every hyphen for a person.
              vocabulary: vocabulary.size,
              pages: list.map((n) => draftOf(n, drafts.get(n)))
            }
          }
          const file = await runStore.loadSourceFile(newest.key)
          if (!file) throw new Error('No cached reading and no scan on this device.')
          const ocrMod = await import(`/@fs${repo}/src/platform/browser/ocr.ts`)
          const pdfMod = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
          const engine = new ocrMod.OcrEngine()
          const doc = await pdfMod.openPdf(file)
          const out = []
          try {
            for (const n of list) {
              const rendered = await pdfMod.renderPage(doc, n, recon.RECON_DPI)
              const result = await engine.recognize(rendered.canvas, n)
              out.push(draftOf(n, result.words))
              rendered.canvas.width = 0
              rendered.canvas.height = 0
            }
          } finally {
            await engine.dispose()
          }
          return { read: 'the leaves, read again just now', pages: out }
        },
        [REPO, pages]
      )

      const { writeFile } = await import('node:fs/promises')
      // The batch is written as the array `transcribe` takes, with the guesses
      // kept beside each page rather than stripped: a draft handed on without
      // its `structural` list looks exactly like a checked transcription, and
      // that is the one confusion that would put an unread leaf in a book.
      await writeFile(resolve(REPO, out), JSON.stringify(drafted.pages, null, 2) + '\n', 'utf8')
      return {
        wrote: out,
        read: drafted.read,
        // How much of the book the hyphen rule had to weigh against, said out
        // loud: a draft settled on 60,000 of the book's own words and one
        // settled on nothing are different drafts, and only one of them leaves
        // every break for a person.
        vocabulary: drafted.vocabulary ?? 'none — every line-break hyphen is left for a reader',
        // What the volume's own numbering settled, and what it could not.
        numbering: drafted.numbering ?? 'not voted — no cached reading to vote from',
        leaves: drafted.pages.map((d) => ({
          pageIndex: d.pageIndex,
          role: d.role,
          blocks: d.blocks.length,
          words: d.words,
          uncertain: d.uncertain.length,
          // Named as three numbers rather than one: the ones left over are the
          // only ones anybody has to look at, and burying them in a total is
          // how a report stops being read.
          hyphens: {
            joined: d.hyphens.filter((h) => h.decision === 'join').length,
            kept: d.hyphens.filter((h) => h.decision === 'keep').length,
            unsettled: d.hyphens.filter((h) => h.decision === 'unsettled').length
          }
        })),
        next: `Check each against \`leaf <n>\`, correct the text, then \`transcribe\`.`
      }
    },

    /**
     * A contact sheet of words, cut from the pages they are printed on.
     *
     * The rule is that text is never repaired without pixels, and the honest
     * way to honour it for a list of suspect spellings is to look at every one.
     * Done a page at a time that is two dozen full-page renders to check two
     * dozen words. This crops each word out of its own leaf and stacks them
     * into a single image, with what the transcription says beside it, so the
     * whole list can be read at once and any of them argued with.
     *
     * The boxes come from the reading already in hand — OCR gave every word one
     * — so this is a lookup plus one render per leaf, not a second reading.
     * Matching is on letters only: OCR's own text is what the box is filed
     * under, and it will have its own punctuation.
     *
     * Takes `page:word` pairs, e.g. `sheet typos 28:occulist 227:arrivd`.
     */
    sheet: async ([name = 'sheet', ...pairs]) => {
      const wanted = pairs.map((p) => {
        const [page, ...rest] = p.split(':')
        return { pageIndex: Number(page), word: rest.join(':') }
      })
      const dataUrl = await page.evaluate(
        async ([repo, list]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
          const crops = await import(`/@fs${repo}/src/platform/browser/word-crops.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)

          const newest = await window.__pdbfPickBook(runStore)
          const file = await runStore.loadSourceFile(newest.key)
          // `BOOK_RECON` is "the whole book", the conditions the app asks
          // with. A record written for a partial reading is deliberately
          // refused, so this has to match rather than be left out.
          const cached = await cacheMod.loadReconCache(newest.key, recon.BOOK_RECON)

          // No stored reading is the ordinary case rather than a failure: it is
          // written only as a convenience and only when the device is keeping
          // book data, so it is routinely absent. Reading the handful of leaves
          // actually asked about costs a minute; re-reading the book to get at
          // them would cost hours.
          const pages = [...new Set(list.map((i) => i.pageIndex))]
          let words = cached ? cached.words : []
          if (!cached) {
            const ocrMod = await import(`/@fs${repo}/src/platform/browser/ocr.ts`)
            const pdfMod = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
            const engine = new ocrMod.OcrEngine()
            const doc = await pdfMod.openPdf(file)
            try {
              for (const n of pages) {
                const rendered = await pdfMod.renderPage(doc, n, recon.RECON_DPI)
                const result = await engine.recognize(rendered.canvas, n)
                words = words.concat(result.words)
                rendered.canvas.width = 0
                rendered.canvas.height = 0
              }
            } finally {
              await engine.dispose()
            }
          }

          // Digits kept. Stripping to letters alone made every all-digit word
          // normalise to the empty string, and an empty needle matches the
          // first empty haystack: asking for the `3` on leaf 47 cut out the
          // folio `48` and showed it as evidence. A crop of the wrong word is
          // worse than no crop, because it is looked at and believed.
          const plain = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, '')
          const byPage = new Map()
          for (const item of list) {
            const want = plain(item.word)
            // Nothing to look for is not a licence to show anything.
            if (want === '') continue
            const onPage = words.filter((w) => w.pageIndex === item.pageIndex)
            // Exact first. Failing that, the word is very likely broken at a
            // line end — the printer hyphenated it and OCR filed the halves
            // separately — so take the longest half that is a piece of it.
            // Showing the half that carries the misspelling is what the crop is
            // for; showing nothing because the word wrapped is not.
            const found =
              onPage.find((w) => plain(w.text) === want) ??
              onPage
                .filter((w) => {
                  const t = plain(w.text)
                  return t.length >= 3 && (want.startsWith(t) || want.endsWith(t))
                })
                .sort((a, b) => plain(b.text).length - plain(a.text).length)[0]
            if (!found) continue
            const group = byPage.get(item.pageIndex) ?? []
            // A little air either side, so the word is seen in its own ink
            // rather than shaved to the glyphs.
            group.push({
              id: `${item.pageIndex}:${item.word}`,
              words: [{ id: found.id, bbox: found.bbox }]
            })
            byPage.set(item.pageIndex, group)
          }

          const images = []
          for (const [pageIndex, groups] of byPage) {
            const cut = await crops.cropWordsFromPage(file, pageIndex, groups, {
              dpi: recon.RECON_DPI
            })
            for (const [id, url] of cut) {
              const bmp = await createImageBitmap(await (await fetch(url)).blob())
              URL.revokeObjectURL(url)
              images.push({ id, bmp })
            }
          }
          if (images.length === 0)
            throw new Error('None of those words were found on those leaves.')

          const pad = 10
          const labelW = 260
          const rowH = Math.max(...images.map((i) => i.bmp.height)) + pad
          const canvas = document.createElement('canvas')
          canvas.width = labelW + Math.max(...images.map((i) => i.bmp.width)) + pad * 2
          canvas.height = rowH * images.length + pad
          const ctx = canvas.getContext('2d')
          ctx.fillStyle = '#fff'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.fillStyle = '#000'
          ctx.font = '20px monospace'
          images.forEach((img, i) => {
            const y = pad + i * rowH
            ctx.fillText(img.id, pad, y + img.bmp.height / 2 + 7)
            ctx.drawImage(img.bmp, labelW, y)
            img.bmp.close()
          })
          return canvas.toDataURL('image/png')
        },
        [REPO, wanted]
      )
      const { writeFile } = await import('node:fs/promises')
      const file = `${OUT}/${name}.png`
      await writeFile(file, Buffer.from(dataUrl.split(',')[1], 'base64'))
      return { wrote: file, words: wanted.length }
    },

    /**
     * Crop sheets cut from boxes, for places a witness and our reading differ.
     *
     *   boxsheets <list.json> <out-dir> [per-sheet=12]
     *
     * `sheet` finds a word by its spelling; this takes the box itself, because
     * the places worth looking at are often the ones OCR spelt as nonsense or
     * did not read at all. Each entry is `{ pageIndex, bbox, label }`, the box
     * `{ x0, y0, x1, y1 }` in recon pixels (300 DPI), as OCR word boxes are.
     * Each crop is the box widened to show its neighbours, with the box itself
     * ringed in red and the label in blue above it: the shape the
     * `sheet-reader` agent reads. The label is a hint and the ring is the
     * question; the print decides. The arithmetic (which entries are sound,
     * which sheet each goes on, where a crop and its ring sit) is core's
     * `witness/box-sheets.ts`.
     *
     * A list with any unsound entry is refused whole, each fault named. Each
     * leaf is rendered once per sheet, its crops cut, and released before the
     * next (core's `cutLeafByLeaf`). Sheets are written as
     * `<out-dir>/sheet-001.png` and on, in list order, the folder made with
     * the first; they show the book's print, so the folder is never inside
     * this repository (`workTarget`).
     */
    boxsheets: async ([listPath, outDir, perArg]) => {
      if (!listPath || !outDir) throw new Error('boxsheets <list.json> <out-dir> [per-sheet]')
      const { writeFile, mkdir: mk } = await import('node:fs/promises')
      const raw = await readJson(workInput(listPath))
      const plan = await page.evaluate(
        async ([repo, raw, perArg]) => {
          const witness = await import(`/@fs${repo}/src/core/witness/box-sheets.ts`)
          const read = witness.readBoxList(raw)
          const numbered = read.entries.map((entry, i) => ({ at: i + 1, entry }))
          return {
            problems: read.problems,
            sheets: witness.boxSheets(numbered, witness.perSheet(perArg))
          }
        },
        [REPO, raw, perArg ?? null]
      )
      if (plan.problems.length > 0) {
        throw new Error(`${listPath}: ${plan.problems.join('; ')}. Nothing was cut.`)
      }
      const dir = await workTarget('boxsheets', outDir)
      const written = []
      for (const sheet of plan.sheets) {
        let dataUrl
        try {
          dataUrl = await page.evaluate(
            async ([repo, items]) => {
              const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
              const pdf = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
              const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
              const witness = await import(`/@fs${repo}/src/core/witness/box-sheets.ts`)
              const S = witness.BOX_SHEET
              const newest = await window.__pdbfPickBook(runStore)
              if (!newest) throw new Error('No book open on this device.')
              const file = await runStore.loadSourceFile(newest.key)
              if (!file) throw new Error('The scan is not stored on this device.')
              const doc = await pdf.openPdf(file)
              let cut
              try {
                // Each leaf rendered once and let go before the next, each
                // crop cut out small first: the order is core's, and tested.
                cut = await witness.cutLeafByLeaf(items, doc.numPages, {
                  render: async (leaf) => (await pdf.renderPage(doc, leaf, recon.RECON_DPI)).canvas,
                  cut: (src, i) => {
                    const crop = witness.boxCrop(i.entry.bbox, src)
                    if (!crop) return null
                    const piece = document.createElement('canvas')
                    piece.width = Math.round(crop.width * crop.scale)
                    piece.height = Math.round(crop.height * crop.scale)
                    piece
                      .getContext('2d')
                      .drawImage(
                        src,
                        crop.x0,
                        crop.y0,
                        crop.width,
                        crop.height,
                        0,
                        0,
                        piece.width,
                        piece.height
                      )
                    return { crop, piece, label: i.entry.label }
                  },
                  release: (src) => {
                    src.width = 0
                    src.height = 0
                  }
                })
              } finally {
                await doc.destroy()
              }
              const { pieces, off } = cut
              if (off.length > 0) throw new Error(off.join('; '))
              const ordered = items.map((i) => pieces.get(i.at))
              const size = witness.sheetSize(ordered.map((p) => p.crop))
              const canvas = document.createElement('canvas')
              canvas.width = size.width
              canvas.height = size.height
              const ctx = canvas.getContext('2d')
              ctx.fillStyle = '#fff'
              ctx.fillRect(0, 0, canvas.width, canvas.height)
              let y = S.top
              for (const p of ordered) {
                ctx.fillStyle = '#1a4fd6'
                ctx.font = 'bold 20px monospace'
                ctx.fillText(p.label, S.margin, y + 22)
                y += S.labelHeight
                ctx.drawImage(p.piece, S.margin, y)
                ctx.strokeStyle = '#e00'
                ctx.lineWidth = 2
                const ring = p.crop.ring
                ctx.strokeRect(S.margin + ring.x, y + ring.y, ring.width, ring.height)
                y += p.crop.height * p.crop.scale + S.gap
                p.piece.width = 0
                p.piece.height = 0
              }
              const url = canvas.toDataURL('image/png')
              canvas.width = 0
              canvas.height = 0
              return url
            },
            [REPO, sheet.entries]
          )
        } catch (err) {
          // The page's own words, without the browser's wrapping and stack.
          const said = String(err?.message ?? err)
            .replace(/^page\.evaluate: (Error: )?/u, '')
            .split('\n')[0]
          const so = written.length > 0 ? ` Written before it: ${written.join(', ')}.` : ''
          throw new Error(`${sheet.file}: ${said}. Nothing more was cut.${so}`)
        }
        const file = resolve(dir, sheet.file)
        // Made with its first sheet, so a call that stops before one leaves
        // no empty folder behind to look like a finished one.
        if (written.length === 0) await mk(dir, { recursive: true })
        await writeFile(file, Buffer.from(dataUrl.split(',')[1], 'base64'))
        written.push(file)
      }
      const crops = plan.sheets.reduce((n, s) => n + s.entries.length, 0)
      return { sheets: written.length, crops, first: written[0], last: written.at(-1) }
    },

    /**
     * The recon store's own records, read raw: every key, and the stamp on
     * each. `loadReconCache` *deletes* a record whose stamp does not match
     * what it was asked for, so asking through it is not a way to find out
     * why a reading is refused. This reads the object store directly and
     * changes nothing.
     */
    /**
     * The free first reading of the current book, cached for every later
     * cross-check: `recon [--fresh] [--status]`.
     *
     * Nothing else in the driver starts it (`load` stores the book and its
     * scan and stops), and without it every `transcribe` reported its OCR
     * cross-check NOT CHECKED. What it does is `planRecon`'s decision in
     * core, carried out in the page by `reconBook`
     * (`src/platform/browser/recon-run.ts`) with the app's own recon
     * functions: nothing when a finished reading is cached; load the book's
     * `recon.json.gz` when it is a reading of this scan; otherwise read,
     * carrying on from a checkpoint. A long book takes most of an hour: the
     * client prints progress while it waits, `--status` answers at once, and
     * a reading cut off part way resumes from its last checkpoint.
     */
    recon: async (args) => {
      const unknown = args.filter((a) => a !== '--fresh' && a !== '--status')
      if (unknown.length > 0)
        throw new Error(`recon [--fresh] [--status], not ${unknown.join(' ')}`)
      if (args.includes('--status')) {
        const underWay = await page.evaluate(
          async ([repo]) =>
            (await import(`/@fs${repo}/src/platform/browser/recon-run.ts`)).reconUnderWay(),
          [REPO]
        )
        return statusReport(underWay, Date.now())
      }
      const book = await currentBookFile()
      const beside = book.file ? resolve(dirname(book.file), 'recon.json.gz') : null
      const shelfUrl =
        beside && existsSync(beside)
          ? `http://127.0.0.1:${PORT}/file?path=${encodeURIComponent(beside)}`
          : null
      const outcome = await page.evaluate(
        async ([repo, key, opts]) =>
          (await import(`/@fs${repo}/src/platform/browser/recon-run.ts`)).reconBook(key, opts),
        [REPO, book.key, { fresh: args.includes('--fresh'), shelfUrl }]
      )
      return reconReport(outcome, { beside })
    },

    /**
     * Load a reading of the scan that a browser put on the shelf.
     *
     * The editor's own browser reads scans while they are away — one book or a
     * queue of them — and puts each reading beside its book as
     * `recon.json.gz`. This loads one into the driver's recon cache under the
     * book's key, so `draft`, `ocr` and the landing checks use it at once
     * instead of spending ten minutes reading the scan again here.
     *
     * The words, the text of each leaf and the vocabulary travel; the crops and
     * thumbnails do not (they are cut from the scan when wanted). The file is
     * refused, not half-loaded, if it is a checkpoint or was taken by an app
     * whose words have a different shape (`parseReconHandoff`).
     */
    reconimport: async ([file] = []) => {
      if (!file) throw new Error('reconimport <books/<dir>/recon.json.gz>')
      // Unzipped in the page, so the reading (the book's words) is never
      // written out as a loose file in this checkout on the way in.
      const path = resolve(file)
      statSync(path)
      return page.evaluate(
        async ([repo, url]) => {
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const reconRun = await import(`/@fs${repo}/src/platform/browser/recon-run.ts`)
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const res = await fetch(url)
          if (!res.ok || !res.body) throw new Error(`reading the file: ${res.status}`)
          const json = await new Response(
            res.body.pipeThrough(new DecompressionStream('gzip'))
          ).text()
          const handoff = project.parseReconHandoff(JSON.parse(json))
          // Filed under the run this device holds for the same file. A key is
          // name, size and modification time, and the time is the one part
          // that moves between devices — the driver's copy of a scan is not
          // the editor's — so the book is matched on name and size, the way
          // the app itself opens books (`findRunForFile`).
          const runs = await runStore.listRuns()
          const prefix = handoff.key.split('\u0000').slice(0, 2).join('\u0000') + '\u0000'
          const here = runs.filter((r) => r.key === handoff.key || r.key.startsWith(prefix))
          const key = here.length === 1 ? here[0].key : handoff.key
          const saved = await reconRun.saveHandoffAsCache(key, handoff)
          return {
            saved,
            key: key.split('\u0000')[0],
            ...(key !== handoff.key
              ? { rekeyed: 'to the run this device holds for the same file' }
              : {}),
            leaves: handoff.pageCount,
            words: handoff.words.length,
            source: handoff.source,
            readOn: handoff.savedAt,
            // The cache is keyed by the book; without its run here, no verb
            // will look for it until the book is loaded.
            bookLoadedHere: here.length === 1,
            ...(here.length > 1
              ? {
                  warning: `${here.length} runs here for this file; filed under the reading's own key`
                }
              : {})
          }
        },
        [REPO, `http://127.0.0.1:${PORT}/file?path=${encodeURIComponent(path)}`]
      )
    },

    /**
     * Write this device's reading of the current book as the shelf's hand-off
     * file, the other direction from `reconimport`.
     *
     * The app puts a finished reading beside its book through
     * `pushReconToShelf`, but only from a browser holding a shelf token, and
     * the driver's never does. So a book recon'd here lived in
     * `.drive-profile` alone: a container reset cost an hour of Tesseract on
     * _The Mahatma Letters_ (540 leaves). This builds the same file through the
     * same `reconHandoff` and writes it to disk for the session to commit,
     * so a checkpoint is refused here on the same terms as there.
     */
    reconexport: async ([out] = []) => {
      if (!out || !/\.json\.gz$/u.test(out)) {
        throw new Error('reconexport <books/<dir>/recon.json.gz>')
      }
      const built = await page.evaluate(
        async ([repo]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book open on this device.')
          const wanted = recon.BOOK_RECON
          const result = await cacheMod.loadReconCache(newest.key, wanted)
          if (!result) {
            throw new Error(
              'No finished reading of this book here. A checkpoint is not one; let recon finish.'
            )
          }
          // The cache mints object URLs for its crops and thumbnails, and
          // none of them is wanted here.
          for (const m of [result.crops, result.contextCrops, result.thumbnails]) {
            for (const url of m?.values() ?? []) URL.revokeObjectURL(url)
          }
          const handoff = project.reconHandoff({
            key: newest.key,
            fileName: newest.key.split('\u0000')[0],
            dpi: wanted.dpi,
            cleanup: wanted.cleanup,
            pageCount: result.pageCount,
            source: result.source,
            ...(result.shape ? { shape: result.shape } : {}),
            words: result.words,
            lexicon: result.lexicon,
            pageText: result.pageText
          })
          const json = JSON.stringify(handoff)
          // Read back through the parser `reconimport` uses, so a file this
          // writes is one that verb takes.
          project.parseReconHandoff(JSON.parse(json))
          const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))
          const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
          return {
            base64: project.toBase64(bytes),
            key: newest.key.split('\u0000')[0],
            leaves: result.pageCount,
            words: result.words.length,
            source: result.source
          }
        },
        [REPO]
      )
      const path = resolve(out)
      await mkdir(dirname(path), { recursive: true })
      const bytes = Buffer.from(built.base64, 'base64')
      await writeFile(path, bytes)
      return {
        wrote: path,
        bytes: bytes.length,
        key: built.key,
        leaves: built.leaves,
        words: built.words,
        source: built.source
      }
    },

    cachestat: async ([sub, scan] = []) => {
      // `cachestat recount <scan.pdf>` puts a checkpoint's true length back.
      // Before the fix in `ReconPartial.pageCount` every checkpoint was written
      // with its own progress as the book's length, so a recon that stopped
      // at leaf 660 of 747 was stored as 660 of 660 and opened as the whole
      // book. The count is measured off the file, never typed: pdf.js opens
      // it here, in Node, and the record keeps every leaf it has so a reopen
      // resumes at 661 rather than starting again.
      if (sub === 'recount') {
        if (!scan) throw new Error('cachestat recount <scan.pdf>')
        const path = resolve(scan)
        const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
        const doc = await getDocument({ data: new Uint8Array(readFileSync(path)) }).promise
        const pages = doc.numPages
        await doc.destroy()
        const prefix = `${basename(path)}\u0000${statSync(path).size}\u0000`
        return page.evaluate(
          async ([prefix, pages]) => {
            const db = await new Promise((ok, no) => {
              const r = indexedDB.open('pdbf')
              r.onsuccess = () => ok(r.result)
              r.onerror = () => no(r.error)
            })
            const store = () => db.transaction('recon', 'readwrite').objectStore('recon')
            const rows = await new Promise((ok, no) => {
              const r = store().getAll()
              r.onsuccess = () => ok(r.result)
              r.onerror = () => no(r.error)
            })
            const hits = rows.filter((r) => typeof r.key === 'string' && r.key.startsWith(prefix))
            if (hits.length !== 1) return { error: `${hits.length} readings of that file here` }
            const rec = hits[0]
            const was = { pagesDone: rec.pagesDone, pageCount: rec.pageCount }
            if (rec.pagesDone > pages)
              return { error: 'the reading has more leaves than the file', was, pages }
            if (rec.pageCount === pages) return { unchanged: true, was, pages }
            rec.pageCount = pages
            await new Promise((ok, no) => {
              const r = store().put(rec)
              r.onsuccess = () => ok()
              r.onerror = () => no(r.error)
            })
            return {
              key: rec.key,
              was,
              now: { pagesDone: rec.pagesDone, pageCount: pages },
              resumesAt: rec.pagesDone
            }
          },
          [prefix, pages]
        )
      }
      return page.evaluate(async () => {
        const db = await new Promise((ok, no) => {
          const r = indexedDB.open('pdbf')
          r.onsuccess = () => ok(r.result)
          r.onerror = () => no(r.error)
        })
        const out = { stores: [...db.objectStoreNames], recon: [] }
        if (!db.objectStoreNames.contains('recon')) return out
        const rows = await new Promise((ok, no) => {
          const r = db.transaction('recon', 'readonly').objectStore('recon').getAll()
          r.onsuccess = () => ok(r.result)
          r.onerror = () => no(r.error)
        })
        for (const rec of rows) {
          out.recon.push({
            key: rec.key,
            version: rec.version,
            dpi: rec.dpi,
            maxPages: rec.maxPages,
            pagesDone: rec.pagesDone,
            pageCount: rec.pageCount,
            cleanup: rec.cleanup,
            source: rec.source,
            words: Array.isArray(rec.words) ? rec.words.length : null,
            savedAt: rec.savedAt
          })
        }
        const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null
        out.quota = est ? { usage: est.usage, quota: est.quota } : null
        return out
      })
    },

    /** What this browser is actually holding, when something says it is not. */
    diag: async () => {
      return page.evaluate(
        async ([repo]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const cacheMod = await import(`/@fs${repo}/src/platform/browser/recon-cache.ts`)
          const recon = await import(`/@fs${repo}/src/platform/browser/recon.ts`)
          // `diag` is the one verb that legitimately wants every run rather
          // than the current one — it exists to say what is on the device.
          const runs = await runStore.listRuns()
          const newest = await window.__pdbfPickBook(runStore)
          const whole = newest ? await cacheMod.loadReconCache(newest.key, recon.BOOK_RECON) : null
          // The same `wanted` the whole-reading load uses. Called without it,
          // this threw on every book — a verb whose only job is to say what is
          // on the device, failing to say anything.
          const part = newest
            ? await cacheMod.loadReconCheckpoint(newest.key, recon.BOOK_RECON)
            : null
          return {
            runs: runs.map((r) => ({ key: r.key, pages: r.pageCount, savedAt: r.savedAt })),
            wholeReading: whole ? { words: whole.words.length } : null,
            checkpoint: part ? { pagesDone: part.pagesDone ?? null } : null,
            dpi: recon.RECON_DPI
          }
        },
        [REPO]
      )
    },

    /**
     * Which faces a born-digital leaf is set in, and which of them are italic.
     *
     * The question this exists to answer is not curiosity. Emphasis on such a
     * book is *stated* rather than recovered, so it comes down to whether
     * pdf.js has resolved the font object at all — and when it has not, every
     * word comes back roman with nothing raised anywhere. That failure is
     * silent by construction, and this is the one command that distinguishes
     * "this book sets nothing in italic" from "the fonts were never loaded".
     *
     * It also answers the question that decides what a book's italics are
     * worth: how many italic faces are there? On _Patterns_ Vol. I there is
     * exactly one, `TimesNewRoman,Italic`, which is why the conversion damage
     * in that file (a lone italic `of` mid-sentence, 164 times) cannot be told
     * from the author's own emphasis by the font — only by the shape of the
     * run. See `spuriousItalic` in `@core/draft/emphasis`.
     */
    fontprobe: async ([n = '7']) => {
      return page.evaluate(
        async ([repo, leaf]) => {
          const pdfMod = await import(`/@fs${repo}/src/platform/browser/pdf.ts`)
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          const file = await runStore.loadSourceFile(newest.key)
          if (!file) throw new Error('The scan is not stored on this device.')
          const doc = await pdfMod.openPdf(file)
          const page1 = await doc.getPage(Number(leaf) + 1)
          const out = { ops: null, names: [], lookups: [] }
          try {
            await page1.getOperatorList()
            out.ops = 'ok'
          } catch (e) {
            out.ops = String(e)
          }
          const content = await page1.getTextContent()
          out.names = [
            ...new Set(content.items.filter((i) => i.str?.trim()).map((i) => i.fontName))
          ]
          for (const nm of out.names) {
            try {
              const f = page1.commonObjs.get(nm)
              out.lookups.push({ nm, name: f?.name, italic: f?.italic })
            } catch (e) {
              out.lookups.push({ nm, threw: String(e).slice(0, 120) })
            }
          }
          return out
        },
        [REPO, n]
      )
    },

    /**
     * Forget the verdicts stored for the open book, so the gate shows every
     * flagged leaf again.
     *
     * A leaf that has been answered is settled and drops out of the gate, which
     * is right for working through a book and wrong for checking the working.
     * The verdicts themselves are in the book file on the shelf; this only
     * clears the copy this browser is holding.
     */
    /**
     * Set the open book's gate answers from a file: its design, its edition.
     *
     *   node scripts/drive.mjs answers a.json     # { "design": {...}, "export": {...} }
     *
     * The answers live in this browser's review record until `save` writes
     * them into `book.json`, and the wizard was the only thing that could
     * write that record, so a book designed from the conversation had no way
     * to keep its design. Each section given is merged over what the book
     * already holds, key by key; a section not given is left alone.
     *
     * A book with no design of its own is set in the house look, so a few
     * design answers merged over nothing would become its whole design and
     * drop every other house setting for the engine's defaults, while `proof`
     * went on saying "the book file". That is refused, naming what would be
     * lost (core's `houseSettingsLost`): write `proof`'s `inherited` answers
     * as the design instead. `--partial` writes them anyway, for a design
     * really meant to start from the defaults.
     */
    answers: async ([from, ...flags]) => {
      if (!from) {
        throw new Error('answers <file.json> [--partial]  ({ "design": {...}, "export": {...} })')
      }
      const given = await readJson(resolve(REPO, from))
      const partial = flags.includes('--partial')
      const bookFile = given.design ? (await currentBookFile()).file : null
      const house = bookFile ? houseLookBeside(bookFile, await askShelfMap('houseLookPath')) : null
      return page.evaluate(
        async ([repo, given, house, partial]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const style = await import(`/@fs${repo}/src/core/style/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const key = `pdbf.review.${newest.key}`
          const had = JSON.parse(localStorage.getItem(key) ?? '{}')
          const next = { ...had }
          for (const [section, values] of Object.entries(given)) {
            next[section] = { ...(had[section] ?? {}), ...values }
          }
          const parsed = house ? style.parseHouseLook(house.text) : null
          const lost =
            given.design && parsed && 'look' in parsed
              ? style.houseSettingsLost(had.design, next.design, parsed.look)
              : []
          if (lost.length > 0 && !partial) {
            throw new Error(
              `This book has no design of its own, so it is set in the house look (${house.path}). ` +
                'These answers would become its whole design and it would lose the house ' +
                `look's ${lost.join(', ')}, laid out in the engine's defaults for them. Write the ` +
                'answers `proof` reports as `inherited` as the design (they carry the running ' +
                'heads too), with any change laid over them; or add --partial if a design ' +
                'from the defaults is really meant. Nothing was written.'
            )
          }
          localStorage.setItem(key, JSON.stringify(next))
          return {
            book: newest.fileName,
            sections: Object.keys(given),
            answers: next,
            ...(lost.length > 0 ? { leftTheHouseLook: lost } : {}),
            next: '`save` writes them into the book file.'
          }
        },
        [REPO, given, house, partial]
      )
    },

    forget: async () => {
      return page.evaluate(() => {
        const keys = Object.keys(localStorage).filter((k) => k.startsWith('pdbf.review.'))
        for (const k of keys) localStorage.removeItem(k)
        return { cleared: keys }
      })
    },

    /**
     * A link that opens this book, on any device, where the decisions are.
     *
     * The whole point of the deployed app: the editor works from a phone, and
     * without this, looking at one flagged word costs opening the app,
     * connecting the shelf, finding the book, waiting for the scan to be
     * fetched and re-read, answering the offer of the saved transcription, and
     * walking gates that were settled days ago — to arrive at a screen that
     * could have been the first one.
     *
     * The link names the book by its shelf slug and the place by its step, and
     * it **answers nothing**: every question still outstanding is still asked
     * when it gets there.
     *
     * `link review`, `link proof`, `link review 42` for one leaf.
     */
    link: async ([at = 'review', leaf]) => {
      const site =
        process.env.PDBF_SITE ?? 'https://lazmcspaz.github.io/Public-Domain-Book-Formatter/'
      const found = await page.evaluate(
        async ([repo, base, where, whichLeaf]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const shelf = await import(`/@fs${repo}/src/platform/browser/shelf.ts`)
          const wizard = await import(`/@fs${repo}/src/core/wizard/index.ts`)
          const queriesMod = await import(`/@fs${repo}/src/core/queries/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          // The directory the shelf *holds* this book in, not the one computed
          // from its key. Nine of sixteen books sit in a directory a person
          // renamed to something readable, and a link built from the computed
          // name is unreadable at best — `c77f699e…-1s37ewg` for the
          // Theosophical Glossary — and names a book nobody can find on the
          // shelf at worst. The app matches a link on either, so this is
          // legibility first; the reach matters the day the match stops being
          // generous. Falls back to the computed name, which is right for a
          // book the shelf has never held.
          const slug = shelf.knownShelfDir(newest.key)
          const raised = run ? queriesMod.collectQueries(run.transcriptions) : []
          // What is *waiting*, not what was raised. This said 109 for a book
          // with 32 of them already ruled on — a number that is wrong in the
          // direction that stops anybody looking, since a sheet that never goes
          // down reads as a sheet nobody is working through.
          const waiting = queriesMod.outstanding(raised, run?.rulings ?? [])
          return {
            url: wizard.deepLink(base, {
              slug,
              at: where,
              ...(Number.isFinite(Number(whichLeaf)) ? { leaf: Number(whichLeaf) } : {})
            }),
            book: run?.fileName ?? newest.fileName,
            key: newest.key,
            slug,
            queriesRaised: raised.length,
            queriesWaiting: waiting.length,
            // Said out loud because a link to a book the shelf has never seen
            // opens the intake screen and looks broken.
            onTheShelf:
              'This only works once the book has been pushed to the shelf — `shelf push` does ' +
              'that. `save` writes a book file to this filesystem and sends nothing anywhere.'
          }
        },
        [REPO, site, at, leaf ?? '']
      )
      // The page can only know a renamed directory if it has listed the shelf,
      // and the driver's Chromium has no token to list one with. A checkout
      // does know, so ask it and rewrite the slug in place. Belt and braces:
      // whichever of the two answers, the link names the directory the shelf
      // really holds rather than the name computed from the key.
      const onShelf = shelfDirForKey(found.key)
      if (onShelf && onShelf !== found.slug) {
        found.url = found.url.replace(
          `book=${encodeURIComponent(found.slug)}`,
          `book=${encodeURIComponent(onShelf)}`
        )
        found.computedSlug = found.slug
        found.slug = onShelf
      }
      return found
    },

    /**
     * The decisions waiting on the editor, as a sheet to read.
     *
     * Written to a file rather than printed, because a query that lives only in
     * a session survives exactly as long as the session does — and the whole
     * reason to raise one is that nobody should have to remember it. The shelf
     * wants it at `books/<slug>/queries.md`; `queriesPath` says so.
     *
     * Written beside the book file `load` was given, with `rulings.md`,
     * `review.md` and, when the reader has offered any, `proposals.md` — or at
     * the path named, never inside this repository. See `sheetTarget`.
     *
     * Nothing in `queries.md` proposes a fix. That is the point of the
     * channel; the reader's answers are their own sheet.
     */
    queries: async ([given]) => {
      const { target: out, folder, file } = await sheetTarget('queries.md', given)
      // Written beside a shelf book, the sheets take the edition's title from
      // its book file. The run in the browser knows only the scan's file name,
      // which on a shelf is a SHA, and every regeneration put it at the head
      // of all three sheets in place of the title somebody had typed there.
      // Where the book file names no title, a title already on the sheet is
      // kept, unless it is itself a file name.
      const { existsSync, readFileSync } = await import('node:fs')
      const besideBook = dirname(out)
      const exportTitle = (() => {
        try {
          return readJsonSync(resolve(besideBook, 'book.json')).answers?.export?.title
            ? 'book'
            : null
        } catch {
          return null
        }
      })()
      const onSheet = existsSync(out)
        ? (/ — (.+)$/u.exec(readFileSync(out, 'utf8').split('\n')[0] ?? '')?.[1] ?? null)
        : null
      const shelfTitle = exportTitle
        ? `*${await bookTitle(besideBook)}*`
        : onSheet && !/\.(pdf|epub)$/iu.test(onSheet)
          ? onSheet
          : null
      const rendered = await page.evaluate(
        async ([repo, shelfTitle, folder]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const queriesMod = await import(`/@fs${repo}/src/core/queries/index.ts`)
          const shelf = await import(`/@fs${repo}/src/core/sync/index.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')
          const raised = queriesMod.collectQueries(run.transcriptions)
          const rulings = run.rulings ?? []
          // A `corrected` ruling is a decision that has not happened until an
          // edit lands. The gap between the two is where a book quietly keeps
          // the error its editor is certain was fixed, so it is measured
          // against the assembled text rather than assumed.
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          const notYet = queriesMod.unapplied(rulings, doc)
          const waiting = queriesMod.outstanding(raised, rulings)
          const holding = queriesMod.held(raised, rulings)
          // The editor's standing instruction (5 October 2026): every query
          // reaches the gate with the reader's answer offered beside it, so
          // taking it costs a tap. Counted through the same functions that
          // build the gate's options, and named, because a list is something
          // to act on.
          const unanswered = waiting.filter(
            (q) =>
              queriesMod.usableProposals(queriesMod.proposalsFor(q, run.proposals ?? [])).length ===
              0
          )
          const title =
            shelfTitle ??
            (typeof run.identityAnswers?.title === 'string' && run.identityAnswers.title
              ? run.identityAnswers.title
              : run.fileName)
          const book = { title, fileName: run.fileName }
          return {
            markdown: queriesMod.queriesMarkdown(book, raised, rulings),
            rulingsMarkdown: queriesMod.rulingsMarkdown(book, rulings),
            reviewMarkdown: queriesMod.reviewMarkdown(book, raised, rulings),
            // Only when there is something in it, as `card` writes it: an
            // empty sheet would overwrite a real one with nothing.
            proposalsMarkdown:
              queriesMod.usableProposals(run.proposals ?? []).length > 0
                ? queriesMod.proposalsMarkdown(book, run.proposals ?? [])
                : null,
            raised: raised.length,
            // What is actually left, which is the number a session should act
            // on. `raised` counts the ones already settled too, and a report
            // that only gave the total would send somebody back to decisions
            // the editor has made.
            waiting: waiting.length,
            // Of the waiting, how many a standing ruling holds an answer for.
            // A nod each rather than a decision: `held approve --yes` files
            // them, or the gate does one at a time.
            held: holding.length,
            ruled: rulings.length,
            byKind: queriesMod.countQueries(waiting),
            // Non-empty means the book does not yet read the way the editor
            // decided it should. Named rather than counted: a count here is
            // something to nod at and a list is something to act on.
            decidedButNotPrinted: notYet.map((r) => ({ leaf: r.pageIndex, quote: r.quote })),
            // Waiting queries the gate would show with no proposal: owed one
            // each, `drive.mjs propose` (docs/PROCESS-reading.md, Stage 9).
            withoutProposal: unanswered.map((q) => ({ leaf: q.pageIndex, quote: q.quote })),
            leaves: [...new Set(waiting.map((q) => q.pageIndex))],
            // From the book's real folder, never from the key alone: a key
            // carries whatever the scan was called where it was read, and a
            // folder named from it is a folder the shelf does not have.
            shelfPath: shelf.queriesPath(newest.key, folder ?? undefined),
            rulingsShelfPath: shelf.rulingsPath(newest.key, folder ?? undefined),
            reviewShelfPath: shelf
              .rulingsPath(newest.key, folder ?? undefined)
              .replace(/rulings\.md$/u, 'review.md')
          }
        },
        [REPO, shelfTitle, folder]
      )
      const { writeFile } = await import('node:fs/promises')
      // The other sheets sit beside this one: `rulings.md` beside
      // `queries.md`, or `<name>.rulings.md` beside a sheet named otherwise.
      const besideSheet = (name) => {
        const named = out.replace(/queries\.md$/u, name)
        return named === out ? `${out}.${name}` : named
      }
      await writeFile(out, rendered.markdown, 'utf8')
      const alongside = besideSheet('rulings.md')
      await refuseInsideTools(alongside, file)
      await writeFile(alongside, rendered.rulingsMarkdown, 'utf8')
      // The third sheet, for somebody checking the edition rather than working
      // through it: every query in book order with what became of it. The other
      // two are complementary halves — `queries.md` empties as it is answered
      // and `rulings.md` only ever grows — so a settled question is on one and
      // off the other, which is right for doing the work and wrong for auditing
      // it.
      const review = besideSheet('review.md')
      await refuseInsideTools(review, file)
      await writeFile(review, rendered.reviewMarkdown, 'utf8')
      // The reader's answers, on their own sheet and never under the
      // questions. `propose` stores them; this is what writes them out.
      let proposals = null
      if (rendered.proposalsMarkdown) {
        proposals = besideSheet('proposals.md')
        await refuseInsideTools(proposals, file)
        await writeFile(proposals, rendered.proposalsMarkdown, 'utf8')
      }
      const report = { ...rendered }
      delete report.markdown
      delete report.rulingsMarkdown
      delete report.reviewMarkdown
      delete report.proposalsMarkdown
      return {
        wrote: out,
        wroteRulings: alongside,
        wroteReview: review,
        wroteProposals: proposals,
        ...report
      }
    },

    /**
     * The notes the editor left for the assistant, and what became of each.
     *
     * The reverse of `queries`: a query is a decision waiting on the *editor*,
     * because the judgment is theirs; a memo is work waiting on the
     * *assistant* — "this page breaks badly", "check this word against the
     * scan" — left in the document so an editing pass never stalls on
     * something outside the word processor's vocabulary. A memo never prints:
     * `applyEdits` has no path from one to a page.
     *
     * Resolution is a ledger, not a deletion. `resolve` records what was done
     * and the memo stays, outcome attached, for the editor to read; `clear`
     * removes one and is the editor's move — use it only when they say so, or
     * when withdrawing a memo of your own. A memo that asks for prose gets a
     * *proposal* in its resolution, never a landed edit: a decision that is
     * the editor's is raised, not taken, in both directions.
     *
     * ```
     * memos                                    # the sheet, as JSON
     * memos resolve mm123 "Widow fixed by …; re-exported and checked p. 214."
     * memos clear mm123                        # the editor has seen it
     * ```
     */
    memos: async ([action, memoId, ...outcomeParts]) => {
      if (action === 'resolve' || action === 'clear') {
        const outcome = outcomeParts.join(' ').trim()
        if (!memoId || (action === 'resolve' && !outcome)) {
          throw new Error('memos resolve <memoId> <what was done> | memos clear <memoId>')
        }
        return page.evaluate(
          async ([repo, action, memoId, outcome]) => {
            const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
            const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
            const project = await import(`/@fs${repo}/src/core/project/index.ts`)
            const newest = await window.__pdbfPickBook(runStore)
            if (!newest) throw new Error('No book on this device.')
            const run = await runStore.loadRun(newest.key)
            if (!run) throw new Error('That book has no reading stored here.')
            const held = editsMod.memosOf(run.edits ?? []).find((m) => m.memoId === memoId)
            // Refused rather than silently a no-op: `resolveMemo` on a missing
            // id changes nothing, and a session that believes it answered a
            // memo nobody can find has done work into the void.
            if (!held) throw new Error(`No memo \`${memoId}\` on this book.`)
            const edits =
              action === 'resolve'
                ? editsMod.resolveMemo(run.edits ?? [], memoId, outcome)
                : editsMod.clearMemo(run.edits ?? [], memoId)
            const next = project.createSavedRun({
              ...run,
              images: new Map(run.images.map((i) => [i.id, i.bytes])),
              savedAt: new Date().toISOString(),
              edits
            })
            const stored = await runStore.saveRun(next)
            return {
              memoId,
              [action === 'resolve' ? 'resolved' : 'cleared']: true,
              stored: stored === true,
              ...(action === 'resolve' ? { outcome, ask: held.text } : {}),
              next: '`shelf push` sends it to the shelf; nothing has left this device yet.'
            }
          },
          [REPO, action, memoId, outcome]
        )
      }
      if (action !== undefined) {
        throw new Error('memos | memos resolve <memoId> <what was done> | memos clear <memoId>')
      }
      return page.evaluate(
        async ([repo]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')
          // Against the book as it stands, sections included — a memo on a
          // glossary entry is anchored in a block that exists nowhere else.
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          const sheet = editsMod.memoSheet(doc, run.edits ?? [])
          return {
            book: run.fileName,
            open: sheet.filter((m) => !m.resolved).length,
            answered: sheet.filter((m) => m.resolved).length,
            memos: sheet
          }
        },
        [REPO]
      )
    },

    /**
     * Drag over words in the reading view, as a finger would.
     *
     * The one gesture that surface has, and the one thing no other verb could
     * reach: `click` presses a button, and a highlight begins with a selection
     * rather than with a press. Without this the reading view could only be
     * looked at, never worked — and a UI checked by looking at a screenshot of
     * its empty state is a UI shipped blind.
     *
     * ```
     * select p2b0 5 19        # characters 5 to 19 of that passage
     * select p2b0 "candle flame"   # or the words themselves
     * ```
     *
     * Offsets are in the passage's **plain text**, which is where every anchor
     * in this app is measured — the same coordinates a highlight stores, so
     * what this selects is what gets marked.
     */
    select: async ([blockId, a, b]) => {
      if (!blockId) throw new Error('select <blockId> <from> <to> | select <blockId> "<words>"')
      const result = await page.evaluate(
        ([blockId, a, b]) => {
          const host = document.querySelector(`[data-passage="${CSS.escape(blockId)}"]`)
          if (!host) {
            throw new Error(`No passage \`${blockId}\` on screen. The reading view has to be open.`)
          }
          const text = host.textContent ?? ''
          let from = Number(a)
          let to = Number(b)
          if (!Number.isFinite(from) || b === undefined) {
            const words = String(a ?? '')
            from = text.indexOf(words)
            if (from === -1) throw new Error(`\`${words}\` is not in that passage.`)
            to = from + words.length
          }

          // Walk to the text node holding each offset: a range is addressed by
          // node and offset, and the passage's own offsets are a sum across
          // every text node in it.
          const point = (at) => {
            let seen = 0
            const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT)
            let node = walker.nextNode()
            while (node) {
              const length = node.nodeValue?.length ?? 0
              if (seen + length >= at) return { node, offset: at - seen }
              seen += length
              node = walker.nextNode()
            }
            return null
          }
          const start = point(from)
          const end = point(to)
          if (!start || !end) throw new Error('That range is past the end of the passage.')

          const range = document.createRange()
          range.setStart(start.node, start.offset)
          range.setEnd(end.node, end.offset)
          const sel = window.getSelection()
          sel.removeAllRanges()
          sel.addRange(range)
          // `selectionchange` is what the surface listens on, and it does not
          // fire for a selection made from script in every engine — so it is
          // dispatched here rather than hoped for.
          document.dispatchEvent(new Event('selectionchange'))
          return { blockId, from, to, selected: sel.toString() }
        },
        [blockId, a, b]
      )
      await page.waitForTimeout(200)
      return result
    },

    /**
     * The reading: every passage the editor marked, as a sheet or as a brief.
     *
     * ```
     * reading                       # the whole reading, as Markdown on stdout
     * reading --tag intro           # one tag, which is one pass's brief
     * reading --json                # the rows, for handing to a writing agent
     * reading out.md                # written to a file instead
     * ```
     *
     * This is what the reading pass is *for*. Of the 23 footnotes in the first
     * book published here, 22 hang on a proper name, because a reader scanning
     * for annotation opportunities finds the entities it already knows — and
     * the places a person actually stops are not entities. `--tag intro`
     * replaces the evenly spaced extracts the introduction used to be written
     * from, which sample a book rather than read it.
     *
     * Every row is located against the book *as it stands*, by its words rather
     * than by the offset it was made at, and says which of the three anchor
     * states it is in. Nothing is dropped: a highlight whose passage was
     * retyped since it was marked comes back flagged, because the editor's
     * reading is the one artefact here that cannot be produced again by
     * running something.
     */
    reading: async (argv) => {
      const tagIndex = argv.indexOf('--tag')
      const tag = tagIndex === -1 ? null : (argv[tagIndex + 1] ?? null)
      const asJson = argv.includes('--json')
      const out = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--tag') ?? null

      const result = await page.evaluate(
        async ([repo, tag]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')
          if (tag && !editsMod.isHighlightTag(tag)) {
            throw new Error(
              `\`${tag}\` is not a tag. Known: ${editsMod.HIGHLIGHT_TAGS.join(', ')}.`
            )
          }
          // Against the book as it stands, sections included — the same
          // document the memo sheet is built from, for the same reason.
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          const all = editsMod.highlightSheet(doc, run.edits ?? [])
          const sheet = tag ? all.filter((h) => h.tag === tag) : all
          const title =
            typeof run.identityAnswers?.title === 'string' && run.identityAnswers.title
              ? run.identityAnswers.title
              : run.fileName
          return {
            book: run.fileName,
            marked: all.length,
            byTag: editsMod.highlightCounts(run.edits ?? []),
            // Said on every run, not only when it is non-zero: a count that
            // appears when there is bad news and vanishes otherwise is a count
            // nobody learns to look for.
            lostAnchors: all.filter((h) => h.anchor === 'lost').length,
            movedAnchors: all.filter((h) => h.anchor === 'moved').length,
            markdown: editsMod.readingMarkdown({ title, fileName: run.fileName }, sheet),
            rows: sheet
          }
        },
        [REPO, tag]
      )

      const body = asJson ? JSON.stringify(result.rows, null, 2) : result.markdown
      if (out) {
        const { writeFile } = await import('node:fs/promises')
        await writeFile(resolve(REPO, out), body.endsWith('\n') ? body : `${body}\n`, 'utf8')
      }
      const counts = {
        book: result.book,
        marked: result.marked,
        byTag: result.byTag,
        lostAnchors: result.lostAnchors,
        movedAnchors: result.movedAnchors
      }
      return {
        ...counts,
        ...(tag ? { tag } : {}),
        ...(out ? { written: out } : { sheet: asJson ? result.rows : result.markdown }),
        next:
          result.marked === 0
            ? 'Nothing marked yet. The reading view is where highlights are made.'
            : '`shelf push` puts the reading on the shelf; nothing has left this device yet.'
      }
    },

    /**
     * Land a correction on one block, in the words `body` handed back.
     *
     * The one thing the driver could not do. A ruling that says a page should
     * read differently is a decision that has not happened until an edit lands,
     * and the only route to landing one was `save`, hand-editing the JSON, and
     * `load`ing it back — three steps around a file, each of which can go wrong
     * quietly, to change one word.
     *
     * ```
     * correct p10b2 replace.txt          # the block's whole new text, from a file
     * correct p11b2 --was radioative --now radio-active
     * ```
     *
     * The `--was/--now` form is a **substitution within the block**, not a
     * search of the book: it fails rather than guessing when the words appear
     * more than once, because a correction that silently changed two places is
     * indistinguishable from one that changed the right one. A `text` edit
     * replaces a block *entirely*, so the whole string is always what is
     * written — the substitution is a way of composing that string without
     * retyping four hundred words, never a way of editing part of a block.
     */

    /**
     * Say that a reference mark the page prints refers to no note.
     *
     * The pairing is positional and runs the length of the book — the k-th
     * occurrence of a marker takes the k-th waiting note of it — so a surplus
     * mark does not stand harmlessly. It takes the next note of its marker
     * anywhere in the book, and every note of that marker after it is set one
     * reference early. Old books have surplus marks: leaf 106 of *Isis
     * Unveiled* Vol. I sets `‡` twice with one `‡` note under it.
     *
     * The decision is the editor's every time and cannot be anything else —
     * nothing in a text distinguishes a mark the compositor set in error from
     * a note the reading failed to find. So this verb only records a decision
     * already made; `pairs` is what shows the case for one.
     *
     *   bare list                        — every mark now declared bare
     *   bare p164b3 ‡ 2                  — the 2nd ‡ in that block prints alone
     *   bare p164b3 ‡ 2 --undo           — take it back
     *
     * The occurrence, not a character offset: every later correction shifts
     * the characters in a block, and an offset would come to name whatever
     * then sat there. It is also the coordinate the claiming walk itself
     * counts in, so what is recorded is what the engine reads.
     */
    bare: async ([blockId, marker, nth, ...flags]) => {
      const undo = flags.includes('--undo')
      return page.evaluate(
        async ([repo, blockId, marker, nth, undo]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const notesMod = await import(`/@fs${repo}/src/core/layout/footnotes.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')

          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          if (blockId === 'list' || !blockId) {
            const prepared = notesMod.prepareFootnotes(doc.blocks, doc.footnotes, doc.bareMarks)
            return {
              bare: (doc.bareMarks ?? []).map((m) => {
                const block = doc.blocks.find((b) => b.id === m.blockId)
                return { ...m, text: (block?.text ?? '').slice(0, 90) }
              }),
              // A declaration that no longer applies puts the original fault
              // back, silently, so it leads the reply rather than trailing it.
              missed: prepared.bareMarksMissed
            }
          }

          const n = Number(nth)
          if (!Number.isInteger(n) || n < 1) {
            throw new Error(`\`${nth}\` is not an occurrence number. The first mark is 1.`)
          }
          const block = doc.blocks.find((b) => b.id === blockId)
          if (!block) throw new Error(`No block \`${blockId}\` in this book.`)

          // Refused rather than recorded when the block has no such
          // occurrence. It would be *reported* later by `bareMarksMissed`, but
          // reported as a mark the block has lost rather than as one it never
          // had — and the session that wrote it would have gone away believing
          // the ruling had landed.
          const found = [...block.text.matchAll(/[*†‡§‖¶⁂]+/gu)].filter((m) => m[0] === marker)
          if (!undo && found.length < n) {
            throw new Error(
              `Block ${blockId} prints \`${marker}\` ${found.length} time(s), not ${n}. ` +
                'Nothing was recorded.'
            )
          }

          const edits = editsMod.withEdit(run.edits ?? [], {
            kind: 'bare-mark',
            blockId,
            marker,
            nth: n,
            bare: !undo
          })
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            edits
          })
          const stored = await runStore.saveRun(next)
          const after = editsMod.applyEdits(assemble.assembleBook(run.transcriptions), edits)
          const prepared = notesMod.prepareFootnotes(after.blocks, after.footnotes, after.bareMarks)
          const at = after.blocks.find((b) => b.id === blockId)
          return {
            blockId,
            marker,
            nth: n,
            bare: !undo,
            stored: stored === true,
            occurrences: found.length,
            where: (at?.text ?? '').slice(0, 120),
            orphans: prepared.orphans.length,
            missed: prepared.bareMarksMissed,
            edits: edits.length,
            next: '`shelf push` sends it to the shelf; nothing has left this device yet.'
          }
        },
        [REPO, blockId, marker, nth, undo]
      )
    },

    /**
     * A footnote the *editor* wrote, hung after a phrase in a block.
     *
     * The `note` edit has existed since the proof step was built, and only the
     * galley and the notes gate could make one, so a session that settled how a
     * passage should be set and owed the reader a sentence saying so had to
     * hand the sentence to the editor to type. This is that sentence's door.
     *
     *   node scripts/drive.mjs annotate p289b7 --after "Triangle." note.txt
     *   node scripts/drive.mjs annotate drop ed-columns
     *
     * Located by the words, as everything here is: `--after` names the phrase
     * the mark follows, and a phrase the block does not print exactly once is
     * refused rather than guessed. The text may carry `<i>`. `--id` names the
     * note, so running it again replaces rather than adding a second mark;
     * `drop` takes one out.
     */
    // `insert <afterBlockId> <kind> <file> [--id <id>] [--header] [--level <n>]`:
    // a block the editor wrote, standing in the body after the named block. A
    // table's file is rows on lines and cells divided by `|`; `--header` makes
    // the first row its column heads. A heading is level 1, a chapter, unless
    // `--level` says otherwise (2 for a subheading inside a chapter).
    // `insert drop <id>` takes one out.
    insert: async (argv) => {
      const flag = (name) => {
        const i = argv.indexOf(`--${name}`)
        return i === -1 ? null : argv[i + 1]
      }
      const positional = argv.filter(
        (a, i) => !a.startsWith('--') && argv[i - 1] !== '--id' && argv[i - 1] !== '--level'
      )
      const dropping = positional[0] === 'drop'
      const insertId = dropping ? positional[1] : (flag('id') ?? `ins-${Date.now().toString(36)}`)
      const [afterBlockId, blockKind, from] = dropping ? [] : positional
      if (dropping ? !insertId : !afterBlockId || !blockKind || !from) {
        throw new Error(
          'insert <afterBlockId> <kind> <file> [--id <id>] [--header] [--level <n>] | insert drop <id>'
        )
      }
      const levelGiven = flag('level')
      const level = levelGiven === null ? null : Number(levelGiven)
      if (level !== null && (blockKind !== 'heading' || !Number.isInteger(level) || level < 1)) {
        throw new Error('--level is for a heading, and is a whole number from 1 (a chapter)')
      }
      let text = null
      if (from) {
        const { readFile } = await import('node:fs/promises')
        text = (await readFile(resolve(REPO, from), 'utf8')).trim()
        if (!text) throw new Error(`${from} is empty.`)
      }
      const headerRow = argv.includes('--header')
      return page.evaluate(
        async ([repo, insertId, afterBlockId, blockKind, text, headerRow, dropping, level]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')
          const prior = run.edits ?? []
          const others = prior.filter((e) => !(e.kind === 'insert' && e.insertId === insertId))
          if (dropping && others.length === prior.length) {
            throw new Error(`No inserted block \`${insertId}\` in this book.`)
          }
          const edits = dropping
            ? others
            : [
                ...others,
                {
                  kind: 'insert',
                  insertId,
                  afterBlockId,
                  blockKind,
                  text,
                  ...(headerRow ? { headerRow: true } : {}),
                  ...(level !== null ? { level } : {})
                }
              ]
          const doc = editsMod.applyEdits(assemble.assembleBook(run.transcriptions), edits)
          // A footnote leaves the body for the notes, so that is where to look.
          const block =
            blockKind === 'footnote'
              ? doc.footnotes.find((n) => n.id === `fn-ins/${insertId}`)
              : doc.blocks.find((b) => b.id === `ins/${insertId}`)
          if (!dropping && !block) {
            throw new Error(`No block \`${afterBlockId}\` to follow in the book as it stands.`)
          }
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            edits
          })
          const stored = await runStore.saveRun(next)
          return {
            insertId,
            dropped: dropping,
            stored: stored === true,
            kind: block?.kind ?? null,
            rows: block?.cells?.length ?? null,
            edits: edits.length
          }
        },
        [REPO, insertId, afterBlockId ?? null, blockKind ?? null, text, headerRow, dropping, level]
      )
    },

    annotate: async (argv) => {
      const flag = (name) => {
        const i = argv.indexOf(`--${name}`)
        return i === -1 ? null : argv[i + 1]
      }
      const positional = argv.filter(
        (a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')
      )
      const dropping = positional[0] === 'drop'
      const blockId = dropping ? null : positional[0]
      const from = dropping ? null : positional[1]
      const after = flag('after')
      const noteId = dropping ? positional[1] : (flag('id') ?? `ed-${Date.now().toString(36)}`)
      if (dropping ? !noteId : !blockId || !from || after === null) {
        throw new Error(
          'annotate <blockId> --after "<phrase>" <file> [--id <noteId>] | annotate drop <noteId>'
        )
      }
      let text = null
      if (from) {
        const { readFile } = await import('node:fs/promises')
        text = (await readFile(resolve(REPO, from), 'utf8')).trim()
        if (!text) throw new Error(`${from} is empty. A note with no words is not a note.`)
      }

      return page.evaluate(
        async ([repo, blockId, after, noteId, text, dropping]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')
          const prior = run.edits ?? []

          let edits
          let at = null
          if (dropping) {
            edits = prior.filter((e) => !(e.kind === 'note' && e.noteId === noteId))
            if (edits.length === prior.length) {
              throw new Error(`No note \`${noteId}\` of the editor's in this book.`)
            }
          } else {
            // Against the book as it stands, edits included, because `at` is
            // an offset into the block's *current* text.
            const doc = editsMod.applyEdits(assemble.assembleBook(run.transcriptions), prior)
            const block = doc.blocks.find((b) => b.id === blockId)
            if (!block) throw new Error(`No block \`${blockId}\` in this book.`)
            const parts = block.text.split(after)
            if (parts.length !== 2) {
              throw new Error(
                `\`${after}\` appears ${parts.length - 1} time(s) in block ${blockId}, ` +
                  'not once. Name a phrase the block prints exactly once.'
              )
            }
            at = parts[0].length + after.length
            edits = [
              ...prior.filter((e) => !(e.kind === 'note' && e.noteId === noteId)),
              { kind: 'note', noteId, blockId, at, text }
            ]
          }
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            edits
          })
          const stored = await runStore.saveRun(next)
          return {
            noteId,
            blockId,
            at,
            dropped: dropping,
            stored: stored === true,
            edits: edits.length,
            next: '`save` writes it to the book file; nothing has left this device yet.'
          }
        },
        [REPO, blockId, after, noteId, text, dropping]
      )
    },

    correct: async (argv) => {
      // `correct --batch <file.json>`: many whole-block replacements in one
      // save, each `{ "id": "p12b3" | "fn40", "text": "<marked text>" }`. Made
      // for restoring italics a conversion dropped, which is thousands of
      // blocks on one volume and one save per block was an hour of saves.
      // The same guard as the single form: no entry may take a block's tags
      // to zero.
      if (argv[0] === '--batch') {
        const entries = await readJson(resolve(REPO, argv[1]))
        return page.evaluate(
          async ([repo, entries]) => {
            const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
            const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
            const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
            const markup = await import(`/@fs${repo}/src/core/transcribe/markup.ts`)
            const project = await import(`/@fs${repo}/src/core/project/index.ts`)
            const newest = await window.__pdbfPickBook(runStore)
            if (!newest) throw new Error('No book on this device.')
            const run = await runStore.loadRun(newest.key)
            if (!run) throw new Error('That book has no reading stored here.')
            const doc = editsMod.applyEdits(
              assemble.assembleBook(run.transcriptions),
              run.edits ?? []
            )
            const blocks = new Map(doc.blocks.map((b) => [b.id, b]))
            const notes = new Map(doc.footnotes.map((n) => [n.id, n]))
            const tags = (t) => (t.match(/<(?:i|b|strong|em)>/gu) ?? []).length
            let edits = run.edits ?? []
            let changed = 0
            const refused = []
            for (const { id, text } of entries) {
              const isNote = /^fn\d+$/u.test(id)
              const block = isNote ? notes.get(id) : blocks.get(id)
              if (!block) {
                refused.push(`${id}: no such ${isNote ? 'note' : 'block'}`)
                continue
              }
              const before = markup.withMarkup(
                block.text,
                block.emphasis,
                block.strong,
                undefined,
                markup.partsIn(block.parts, ['italic', 'strong'])
              )
              if (text === before) continue
              if (tags(before) > 0 && tags(text) === 0) {
                refused.push(`${id}: would drop every tag`)
                continue
              }
              const moved = editsMod.bareMarksMoved(run.edits ?? [], id, before, text)
              if (moved.length) {
                refused.push(`${id}: moves the bare-mark declaration for ${moved.join(', ')}`)
                continue
              }
              edits = editsMod.withEdit(
                edits,
                isNote
                  ? { kind: 'note-text', noteId: id, text }
                  : { kind: 'text', blockId: id, text }
              )
              changed++
            }
            const next = project.createSavedRun({
              ...run,
              images: new Map(run.images.map((i) => [i.id, i.bytes])),
              savedAt: new Date().toISOString(),
              edits
            })
            const stored = await runStore.saveRun(next)
            return {
              entries: entries.length,
              changed,
              refused,
              stored: stored === true,
              edits: edits.length
            }
          },
          [REPO, entries]
        )
      }
      const flag = (name) => {
        const i = argv.indexOf(`--${name}`)
        return i === -1 ? null : argv[i + 1]
      }
      const positional = argv.filter(
        (a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')
      )
      const blockId = positional[0]
      const from = positional[1] ?? null
      const was = flag('was')
      const now = flag('now')
      const bare = argv.includes('--bare')
      const marksChecked = argv.includes('--marks-checked')
      if (!blockId || (!from && was === null)) {
        throw new Error(
          'correct <blockId|fnN> <file> | correct <blockId|fnN> --was <text> --now <text>'
        )
      }

      let replacement = null
      if (from) {
        replacement = (await readText(resolve(REPO, from))).replace(/\n+$/u, '')
      }

      return page.evaluate(
        async ([repo, blockId, replacement, was, now, bare, marksChecked]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const markup = await import(`/@fs${repo}/src/core/transcribe/markup.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')

          // Against the book *as it stands*, edits included — the same text
          // `body` hands back. A correction written against the raw pages
          // would truncate every paragraph a seam had joined, and one written
          // against the pristine text would silently undo an earlier fix.
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          // A footnote is named by its id (`fn12`, as `notes` hands it back) and
          // corrected through the `note-text` record, which is what a sweep
          // writes for one. Wanted when a note-text edit has landed on the
          // wrong note (its number moved under it) and two notes now carry
          // the same words, which no sweep can tell apart.
          const isNote = /^fn\d+$/u.test(blockId)
          const block = isNote
            ? doc.footnotes.find((n) => n.id === blockId)
            : doc.blocks.find((b) => b.id === blockId)
          if (!block)
            throw new Error(`No ${isNote ? 'note' : 'block'} \`${blockId}\` in this book.`)
          // With the `<i>` and `<b>` tags on, exactly as `body` hands it back
          // and exactly as `applyEdits` reads it in — a correction typed
          // against the bare text would strip every emphasis in the block.
          const before = markup.withMarkup(
            block.text,
            block.emphasis,
            block.strong,
            block.smallCaps,
            block.parts
          )

          let text = replacement
          if (text === null) {
            const parts = before.split(was)
            if (parts.length === 1) {
              throw new Error(`\`${was}\` is not in block ${blockId}. Nothing was changed.`)
            }
            if (parts.length > 2) {
              throw new Error(
                `\`${was}\` appears ${parts.length - 1} times in block ${blockId}. ` +
                  'Give the whole block instead, so which one is meant is not a guess.'
              )
            }
            text = parts.join(now ?? '')
          }
          if (text === before) {
            return { blockId, changed: false, why: 'That is what the block already says.' }
          }
          // **A whole-block replacement that carries no tags throws the block's
          // italics away**, silently, and `applyEdits` has no way to know it was
          // not meant. It happened: 44 blocks of *Patterns of the Hypnotic
          // Techniques* Vol. I were corrected from bare text and lost 188
          // emphasis runs between them — every book title in the bibliography,
          // every quoted phrase under discussion — and the book file, the
          // export report and the KDP checks were all perfectly happy. The
          // `--was`/`--now` form cannot do this, because it splices into the
          // marked-up string; only the file form can.
          //
          // Refused rather than warned, because a warning on a run of forty is
          // a line of output nobody reads. `--bare` is the way to say it was
          // meant, which is a real case: `Erick <i>son</i>` is one word the
          // conversion broke and italicised half of.
          const tags = (t) => (t.match(/<(?:i|b|strong|em|sc)>/gu) ?? []).length
          if (!bare && tags(before) > 0 && tags(text) === 0) {
            throw new Error(
              `Block ${blockId} sets ${tags(before)} run(s) in italic or bold and the ` +
                'replacement has no tags in it, so every one would be dropped. Write the ' +
                'replacement with the tags `body` hands back, or pass --bare if that is meant.'
            )
          }

          // **A bare-mark declaration counts occurrences** ("the second `*`
          // in this block"), so a correction that adds or removes that mark
          // moves the declaration onto a different one. Taking OCR junk
          // asterisks out of *The Secret Doctrine* did exactly that: notes
          // unclaimed, one under the wrong reference, `orphaned` still 0.
          // Refused until the declarations have been looked at again.
          const moved = editsMod.bareMarksMoved(run.edits ?? [], blockId, before, text)
          if (moved.length && !marksChecked) {
            throw new Error(
              `Block ${blockId} carries a bare-mark declaration for ${moved.join(', ')} and this ` +
                'correction changes how many of them it prints, which moves the declaration onto ' +
                'another mark. Re-declare with `bare`, run `pairs`, and pass --marks-checked.'
            )
          }
          const edits = editsMod.withEdit(
            run.edits ?? [],
            isNote ? { kind: 'note-text', noteId: blockId, text } : { kind: 'text', blockId, text }
          )
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            edits
          })
          const stored = await runStore.saveRun(next)
          return {
            blockId,
            changed: true,
            stored: stored === true,
            before,
            after: text,
            edits: edits.length,
            next: '`shelf push` sends it to the shelf; nothing has left this device yet.'
          }
        },
        [REPO, blockId, replacement, was, now, bare, marksChecked]
      )
    },

    /**
     * Say what a block *is*, or take it out of the book altogether.
     *
     * `correct` and `sweep` change what a block says and nothing else, and
     * `applyEdits` has had `retype` and `drop` since the proof step was built
     * — but only the wizard could reach them, so a session working a book from
     * the conversation could fix every word of a paragraph and not say it was
     * a heading.
     *
     * The job that needs `drop` is a figure. A diagram drawn out of rules and
     * letters — a syntactic tree, a brace over a derivation — comes off the
     * leaf as scrambled word fragments, and cutting it as a picture leaves
     * those fragments in the text beside the picture, saying the same thing
     * twice and saying it wrongly once. `figure cut` had no way to take them
     * out; this is it.
     *
     *   node scripts/drive.mjs block p74b12 drop
     *   node scripts/drive.mjs block p97b5 retype heading 2
     *   node scripts/drive.mjs block p216b5 merge      # join the block after it on
     *
     * `merge` is the other half of a figure: a diagram set mid-paragraph on the
     * leaf breaks the paragraph in two, and once the garbled labels between the
     * halves are dropped the halves can be one paragraph again. It joins the
     * block that follows *as the book stands now*, after every earlier edit,
     * and says which block that was, because a merge applied before the drops
     * would swallow a caption instead.
     *
     * Reversible, like every other edit here: both are entries on the edit
     * list, and `withEdit` collapses a second one on the same block.
     */
    block: async ([blockId, action, blockKind, level]) => {
      if (!blockId || !action) {
        throw new Error('block <blockId> drop | merge | retype <kind> [level]')
      }
      if (action !== 'drop' && action !== 'retype' && action !== 'merge') {
        throw new Error(`\`${action}\` is not a thing to do to a block. Try drop, merge or retype.`)
      }
      if (action === 'retype' && !blockKind) throw new Error('block <blockId> retype <kind>')

      return page.evaluate(
        async ([repo, blockId, action, blockKind, level]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const schema = await import(`/@fs${repo}/src/core/transcribe/index.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')

          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )
          const block = doc.blocks.find((b) => b.id === blockId)
          // Refused rather than recorded to be reported later as an edit
          // nothing answers — the same rule `bare` follows. An edit naming a
          // block the book has not got changes nothing and says it did.
          if (!block) throw new Error(`No block \`${blockId}\` in this book.`)
          const following = doc.blocks[doc.blocks.indexOf(block) + 1]
          if (action === 'merge' && !following) throw new Error(`\`${blockId}\` is the last block.`)

          if (action === 'retype' && !schema.BLOCK_KINDS.includes(blockKind)) {
            throw new Error(
              `\`${blockKind}\` is not a kind of block. One of: ${schema.BLOCK_KINDS.join(', ')}.`
            )
          }

          const edit =
            action === 'drop'
              ? { kind: 'drop', blockId }
              : action === 'merge'
                ? { kind: 'merge', blockId }
                : {
                    kind: 'retype',
                    blockId,
                    blockKind,
                    ...(level === undefined || level === null ? {} : { level: Number(level) })
                  }
          const edits = editsMod.withEdit(run.edits ?? [], edit)
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            edits
          })
          const stored = await runStore.saveRun(next)
          return {
            blockId,
            was: block.kind,
            did: action,
            ...(action === 'retype' ? { now: blockKind } : {}),
            ...(action === 'merge'
              ? { joined: following.id, joinedText: following.text.slice(0, 90) }
              : {}),
            text: block.text.slice(0, 90),
            stored: stored === true,
            edits: edits.length,
            next: '`shelf push` sends it to the shelf; nothing has left this device yet.'
          }
        },
        [REPO, blockId, action, blockKind ?? null, level ?? null]
      )
    },

    /**
     * The edits that name a block, and a way to take one back.
     *
     * `block`, `correct` and `split` all check their block against the book as
     * it stands, which is right for a new edit and wrong for undoing one: a
     * block retyped to `footnote` has left the body, so nothing could name it
     * again to put it back. `edits <blockId>` lists every edit keyed to the
     * block; `edits <blockId> drop <kind>` withdraws that block's edits of that
     * kind, so the book reads as if they had never been made.
     */
    edits: async ([blockId, action, kind]) => {
      if (!blockId) throw new Error('edits <blockId> [drop <kind>]')
      if (action && (action !== 'drop' || !kind)) throw new Error('edits <blockId> drop <kind>')
      return page.evaluate(
        async ([repo, blockId, kind]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')
          const all = run.edits ?? []
          const names = (e) =>
            e.blockId === blockId || e.noteId === blockId || e.insertId === blockId
          const mine = all.filter(names)
          if (!kind) return { blockId, edits: mine }
          const dropped = mine.filter((e) => e.kind === kind)
          if (dropped.length === 0) throw new Error(`No \`${kind}\` edit names \`${blockId}\`.`)
          const edits = all.filter((e) => !(names(e) && e.kind === kind))
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            edits
          })
          const stored = await runStore.saveRun(next)
          return { blockId, dropped, stored: stored === true, edits: edits.length }
        },
        [REPO, blockId, kind ?? null]
      )
    },

    /**
     * Put back a hard line break the conversion dropped.
     *
     * A born-digital PDF's text layer has no line structure, so matter the
     * compositor set on its own lines — a list of example sentences, a
     * numbered list, an address, a transcript of an exchange — arrives as one
     * run-on block. On *Patterns of the Hypnotic Techniques* Vol. I the three
     * example sentences under "Selectional Restrictions" printed as a single
     * line reading `The man drank the rock The flower was angry The happy
     * chair sang a love song`, which is not a sentence in any language.
     *
     * The break is named by **the words the second half begins with**, never
     * by a character offset, for the reason a highlight and a bare mark are:
     * every correction before it shifts the characters, and an offset recorded
     * against yesterday's text names whatever sits there today. The match is
     * on letters and digits alone so a phrase read off the scan's own word
     * boxes still finds a passage the reading has since corrected.
     *
     * Several phrases split one block into several pieces, applied in order
     * and each resolved against the document as the one before it left it —
     * because a split renames its halves (`p79b5` becomes `p79b5/1` and
     * `p79b5/2`) and the caller should not have to track that.
     *
     * ```
     * split p79b5 "The flower was angry" "The happy chair sang"
     * ```
     */
    split: async ([blockId, ...phrases]) => {
      if (!blockId || phrases.length === 0) {
        throw new Error('split <blockId> "<words the next line starts with>" [more…]')
      }
      return page.evaluate(
        async ([repo, blockId, phrases]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')

          const key = (s) => s.toLowerCase().replace(/[^a-z0-9]+/gu, '')
          // Word starts, so a matched phrase maps back to a character offset
          // in the text `applyEdits` will actually slice.
          const wordsOf = (text) => {
            const out = []
            const re = /\S+/gu
            let m
            while ((m = re.exec(text)) !== null) out.push({ at: m.index, key: key(m[0]) })
            return out.filter((w) => w.key.length > 0)
          }
          const offsetOf = (text, phrase) => {
            const want = wordsOf(phrase).map((w) => w.key)
            const have = wordsOf(text)
            if (want.length === 0) return null
            const n = Math.min(want.length, 6)
            const hits = []
            for (let i = 0; i + n <= have.length; i++) {
              let ok = true
              for (let k = 0; k < n; k++)
                if (have[i + k].key !== want[k]) {
                  ok = false
                  break
                }
              if (ok) hits.push(have[i].at)
            }
            // Two places in one block that start the same way is a break this
            // cannot place, and placing it at a guess is how a paragraph gets
            // cut in the wrong half.
            if (hits.length !== 1) return null
            return hits[0] === 0 ? null : hits[0]
          }

          let edits = run.edits ?? []
          const done = []
          const missed = []
          for (const phrase of phrases) {
            const doc = editsMod.applyEdits(assemble.assembleBook(run.transcriptions), edits)
            const inside = doc.blocks.filter(
              (b) => b.id === blockId || b.id.startsWith(`${blockId}/`)
            )
            if (inside.length === 0) throw new Error(`No block \`${blockId}\` in this book.`)
            let placed = null
            for (const b of inside) {
              const at = offsetOf(b.text, phrase)
              if (at !== null) {
                if (placed) {
                  placed = null
                  break
                } // ambiguous across halves
                placed = { id: b.id, at }
              }
            }
            if (!placed) {
              missed.push(phrase)
              continue
            }
            edits = editsMod.withEdit(edits, { kind: 'split', blockId: placed.id, at: placed.at })
            done.push({ phrase, blockId: placed.id, at: placed.at })
          }

          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            edits
          })
          const stored = await runStore.saveRun(next)
          const after = editsMod
            .applyEdits(assemble.assembleBook(run.transcriptions), edits)
            .blocks.filter((b) => b.id === blockId || b.id.startsWith(`${blockId}/`))
            .map((b) => ({ id: b.id, text: b.text.slice(0, 80) }))
          return {
            blockId,
            split: done.length,
            // Named, never counted away: a phrase that could not be placed is
            // a line break that is still missing from the book.
            missed,
            pieces: after,
            stored: stored === true,
            edits: edits.length
          }
        },
        [REPO, blockId, phrases]
      )
    },

    /**
     * Find — and optionally replace — across the whole book.
     *
     * The recurring OCR misreading is the case this exists for: the same
     * wrong word appears dozens of times in one scan, and `correct` fixes one
     * block at a time. Without `--now` this is a dry run and only reports the
     * matches, each with context; with it, every match is replaced — body
     * blocks as ordinary `text` edits, written divisions by rewriting their
     * own record, the book's notes and the original contents' descriptions
     * through `note-text` and `synopsis-text` — and the count per block is
     * reported so nothing changes in
     * silence. The search reads through the notation the way a person reads
     * the page, and the replacement keeps the emphasis around it
     * (`@core/edits/sweep`).
     *
     * ```
     * sweep --was "belleves"                     # where is it? free, changes nothing
     * sweep --was "belleves" --now "believes"    # fix them all
     * sweep --was "Occulist" --now "Oculist" --case
     * ```
     */
    sweep: async (argv) => {
      const flag = (name) => {
        const i = argv.indexOf(`--${name}`)
        return i === -1 ? null : argv[i + 1]
      }
      const was = flag('was')
      const now = flag('now')
      const matchCase = argv.includes('--case')
      if (!was) throw new Error('sweep --was <text> [--now <text>] [--case]')

      return page.evaluate(
        async ([repo, was, now, matchCase]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const markup = await import(`/@fs${repo}/src/core/transcribe/markup.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')

          // Against the book as it stands, the same text `body` hands back.
          const doc = editsMod.applyEdits(
            assemble.assembleBook(run.transcriptions),
            run.edits ?? []
          )

          const found = []
          let edits = run.edits ?? []
          let replaced = 0

          for (const block of doc.blocks) {
            const text = markup.withMarkup(
              block.text,
              block.emphasis,
              block.strong,
              block.smallCaps,
              block.parts
            )
            const matches = editsMod.findMatches(text, was, matchCase)
            if (matches.length === 0) continue
            found.push({
              blockId: block.id,
              pages: block.sourcePages,
              matches: matches.map((m) => m.context)
            })
            if (now !== null) {
              const swept = editsMod.sweepText(text, was, now, matchCase)
              edits = editsMod.withEdit(edits, {
                kind: 'text',
                blockId: block.id,
                text: swept.text
              })
              replaced += swept.count
            }
          }

          // Written divisions hold their own text; swept in place, once each.
          for (const edit of run.edits ?? []) {
            if (edit.kind !== 'section') continue
            const matches = editsMod.findMatches(edit.text, was, matchCase)
            if (matches.length === 0) continue
            found.push({
              section: edit.sectionId,
              title: edit.title,
              matches: matches.map((m) => m.context)
            })
            if (now !== null) {
              const swept = editsMod.sweepText(edit.text, was, now, matchCase)
              edits = editsMod.withEdit(edits, { ...edit, text: swept.text })
              replaced += swept.count
            }
          }

          // The book's own footnotes — not blocks, so swept through the
          // `note-text` record that exists for exactly this reach.
          for (const note of doc.footnotes) {
            if (!note.originalMarker) continue
            const text = markup.withMarkup(
              note.text,
              note.emphasis,
              note.strong,
              note.smallCaps,
              note.parts
            )
            const matches = editsMod.findMatches(text, was, matchCase)
            if (matches.length === 0) continue
            found.push({
              note: note.id,
              marker: note.originalMarker,
              matches: matches.map((m) => m.context)
            })
            if (now !== null) {
              const swept = editsMod.sweepText(text, was, now, matchCase)
              edits = editsMod.withEdit(edits, {
                kind: 'note-text',
                noteId: note.id,
                text: swept.text
              })
              replaced += swept.count
            }
          }

          // And the editor's own notes, swept through their own records.
          for (const edit of run.edits ?? []) {
            if (edit.kind !== 'note') continue
            const matches = editsMod.findMatches(edit.text, was, matchCase)
            if (matches.length === 0) continue
            found.push({ authoredNote: edit.noteId, matches: matches.map((m) => m.context) })
            if (now !== null) {
              const swept = editsMod.sweepText(edit.text, was, now, matchCase)
              edits = editsMod.withEdit(edits, { ...edit, text: swept.text })
              replaced += swept.count
            }
          }

          // The original contents' descriptions — read off the contents leaves
          // and carried on their chapters, never blocks — swept through the
          // `synopsis-text` record that exists for exactly this reach. The text
          // is the description as printed, page references and all, so a ruling
          // quoted from the contents is found here as written.
          for (const synopsis of editsMod.synopsesOf(doc)) {
            const matches = editsMod.findMatches(synopsis.text, was, matchCase)
            if (matches.length === 0) continue
            found.push({
              synopsis: synopsis.id,
              entry: synopsis.name,
              pages: synopsis.pages,
              matches: matches.map((m) => m.context)
            })
            if (now !== null) {
              const swept = editsMod.sweepText(synopsis.text, was, now, matchCase)
              edits = editsMod.withEdit(edits, {
                kind: 'synopsis-text',
                synopsisId: synopsis.id,
                text: swept.text
              })
              replaced += swept.count
            }
          }

          if (now === null || found.length === 0) {
            return {
              dryRun: now === null,
              was,
              matches: found.reduce((n, f) => n + f.matches.length, 0),
              found
            }
          }

          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            edits
          })
          const stored = await runStore.saveRun(next)
          return {
            was,
            now,
            replaced,
            in: found.length,
            stored: stored === true,
            found,
            next: '`shelf push` sends it to the shelf; nothing has left this device yet.'
          }
        },
        [REPO, was, now, matchCase]
      )
    },

    /**
     * Raise a query on a leaf that has already been read.
     *
     * Queries were only ever attachable at the moment a leaf was transcribed,
     * which is the one moment they are least likely to be noticed. Most of them
     * turn up later — proofing the set page, or running the consistency checks
     * over the assembled book — and until now there was nowhere to put one
     * except a chat session, which is the one place a decision must not live.
     *
     * ```
     * query 163 "the moment at which he awoke." printers-error "why this needs you"
     * ```
     *
     * The quoted words must be on the leaf, checked here rather than trusted: a
     * query whose quote is not in the book is one nobody can look up, and the
     * sheet it lands on is read months later by someone with only the words.
     *
     * There is deliberately no argument for a proposed fix. A suggestion beside
     * a question is an answer in all but name, and the answer is the editor's.
     */
    /**
     * Withdraw a query whose premise was wrong.
     *
     * A query is a question for the editor about *the book*, and it is raised
     * and never taken — that rule stands. But a query raised because the
     * reader misread the paper is not a question about the book at all: on
     * leaf 117 of Isis Vol. I a note came back as `Sec Huxley` with a query
     * asking whether an 1877 compositor's slip should be carried, and the crop
     * at 600 DPI reads `See`, with two `e`s. There was never a decision there.
     *
     * So this is not `rule`. A ruling is the editor's answer to a real
     * question and lives forever in `rulings.md`; this says the question
     * should not have been asked, and the reason has to be evidence — the
     * words the crop actually shows. It is refused without one, because "the
     * sheet is long" is not a reason to shorten it.
     *
     * The correction itself is a separate act. This removes the question; the
     * text is mended with `sweep` or `correct` like any other reading, and
     * the report says so rather than letting a withdrawn query look like a
     * fixed book.
     */
    unquery: async ([leaf, quote, because = '']) => {
      const pageIndex = Number(leaf)
      if (!Number.isInteger(pageIndex) || !quote || !because) {
        throw new Error(
          'unquery <leaf> <quote> <what the crop actually shows> — evidence, not tidiness'
        )
      }
      return page.evaluate(
        async ([repo, pageIndex, quote, because]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const queriesMod = await import(`/@fs${repo}/src/core/queries/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')

          const leafAt = run.transcriptions.find((t) => t.pageIndex === pageIndex)
          if (!leafAt) throw new Error(`Leaf ${pageIndex} has not been read.`)
          const held = (leafAt.queries ?? []).find((q) => q.quote === quote)
          if (!held) {
            throw new Error(
              `No query on leaf ${pageIndex} carries those words. Check the quote against ` +
                '`queries`; nothing was changed.'
            )
          }

          const transcriptions = run.transcriptions.map((t) =>
            t.pageIndex === pageIndex
              ? { ...t, queries: (t.queries ?? []).filter((q) => q.quote !== quote) }
              : t
          )
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            transcriptions
          })
          const stored = await runStore.saveRun(next)
          const raised = queriesMod.collectQueries(transcriptions)
          return {
            pageIndex,
            withdrawn: held,
            because,
            stored: stored === true,
            queriesOnThisBook: raised.length,
            waiting: queriesMod.outstanding(raised, run.rulings ?? []).length,
            next: 'The question is gone. The text is not mended — use `sweep` for that.'
          }
        },
        [REPO, pageIndex, quote, because]
      )
    },

    query: async ([leaf, quote, kind = 'unclear', why = '']) => {
      const pageIndex = Number(leaf)
      if (!Number.isInteger(pageIndex) || !quote || !why) {
        throw new Error('query <leaf> <quote> <printers-error|inconsistent|unclear> <why>')
      }
      if (!['printers-error', 'inconsistent', 'unclear'].includes(kind)) {
        throw new Error(`\`${kind}\` is not a kind of query.`)
      }
      return page.evaluate(
        async ([repo, pageIndex, quote, kind, why]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const queriesMod = await import(`/@fs${repo}/src/core/queries/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')

          const leafAt = run.transcriptions.find((t) => t.pageIndex === pageIndex)
          if (!leafAt) throw new Error(`Leaf ${pageIndex} has not been read.`)

          // Against the leaf's own blocks, and against them as stored rather
          // than as assembled: a query names a place on a leaf, and the leaf is
          // what somebody will go and look at.
          const onTheLeaf = leafAt.blocks.map((b) => b.text).join(' ')
          if (!onTheLeaf.includes(quote)) {
            throw new Error(
              `Those words are not on leaf ${pageIndex}. A query nobody can look up is worse ` +
                'than none, so nothing was written.'
            )
          }
          const already = (leafAt.queries ?? []).some((q) => q.quote === quote)
          if (already) {
            return { pageIndex, raised: false, why: 'That query is already on this leaf.' }
          }

          const transcriptions = run.transcriptions.map((t) =>
            t.pageIndex === pageIndex
              ? { ...t, queries: [...(t.queries ?? []), { quote, why, kind }] }
              : t
          )
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            transcriptions
          })
          const stored = await runStore.saveRun(next)
          const raised = queriesMod.collectQueries(transcriptions)
          return {
            pageIndex,
            raised: true,
            stored: stored === true,
            queriesOnThisBook: raised.length,
            waiting: queriesMod.outstanding(raised, run.rulings ?? []).length,
            next: 'Run `queries` to rewrite the sheet.'
          }
        },
        [REPO, pageIndex, quote, kind, why]
      )
    },

    /**
     * Amend a section the editor wrote — the introduction, a glossary.
     *
     * `correct` reaches the blocks of the *book*; nothing reached the prose
     * this edition adds to it. That prose lives twice — as a `section` edit
     * inside the book, which is what prints, and as Markdown on the shelf,
     * which is what a person reads — and the two can drift. They did: a
     * correction landed, the shelf's `introduction.md` was updated to say
     * eighty-one, and the book went on printing eighty.
     *
     * ```
     * section introduction --was "Eighty errors" --now "Eighty-one errors"
     * section introduction --from intro.md          # replace it wholesale
     * section                                       # list what there is
     * section add --title "Introduction" --front --from intro.txt --id intro
     * section add --title "A Note on This Edition" --after intro --from note.txt --lines
     * section drop edition                          # take one out
     * ```
     *
     * A substitution refuses rather than guesses when the words appear more
     * than once, for the same reason `correct` does.
     *
     * `section add` makes a section the book does not have yet, which before
     * only the app's galley could: a chat session holding an approved
     * introduction had no way to land it. It writes the record the galley
     * writes (core's `newSection`, through `addSection`), set in its place:
     * `--front` or `--back` puts it last in that matter, `--before <id>` or
     * `--after <id>` beside a section already there. The arguments and the
     * file are read by `lib/section-options.mjs`; a title the matter already
     * has, an id already taken, a place naming no section, and an empty or
     * missing file are refused, so running it twice never makes two. The text
     * is set exactly as the file gives it, paragraphs at its blank lines, the
     * same as `--from` here; `--lines`, with either, takes each line as a
     * paragraph, as Etsu's drafts are written (core's `sectionFromFile`).
     *
     * `section drop <id>` takes back a section added by mistake (core's
     * `dropSection`): an unknown id, or a section a note or picture points
     * into, is refused. `section` alone lists the sections as the book reads
     * them, the front matter first and then the back, each in the order it
     * prints (core's `listSections`). Every form's arguments are read by
     * `lib/section-options.mjs`.
     */
    section: async (argv) => {
      if (argv[0] === 'add') {
        const asked = sectionAddOptions(argv.slice(1))
        const raw = await readSectionFile(resolve(REPO, asked.from), asked.from)
        return page.evaluate(
          async ([repo, asked, raw]) => {
            const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
            const assemble = await import(`/@fs${repo}/src/core/assemble/index.ts`)
            const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
            const project = await import(`/@fs${repo}/src/core/project/index.ts`)
            const newest = await window.__pdbfPickBook(runStore)
            if (!newest) throw new Error('No book on this device.')
            const run = await runStore.loadRun(newest.key)
            if (!run) throw new Error('That book has no reading stored here.')

            const read = editsMod.sectionFromFile(raw, { lines: asked.lines })
            if (!read.ok) throw new Error(`${read.why} Nothing was added.`)
            const added = editsMod.addSection(run.edits ?? [], {
              title: asked.title,
              text: read.text,
              place: asked.place,
              ...(asked.sectionId !== null ? { sectionId: asked.sectionId } : {})
            })
            if (!added.ok) {
              throw new Error(
                added.existing
                  ? `${added.why} Nothing was added. To replace its text: ` +
                      `\`section ${added.existing} --from <file>\`.`
                  : `${added.why} Nothing was added.`
              )
            }
            const next = project.createSavedRun({
              ...run,
              images: new Map(run.images.map((i) => [i.id, i.bytes])),
              savedAt: new Date().toISOString(),
              edits: added.edits
            })
            const stored = await runStore.saveRun(next)
            // Read back off the book as it now prints, so the count is the
            // paragraphs a reader gets, not the ones the file seemed to have.
            const doc = editsMod.applyEdits(assemble.assembleBook(run.transcriptions), added.edits)
            const printed = doc.sections.find((x) => x.id === added.section.sectionId)
            return {
              sectionId: added.section.sectionId,
              title: added.section.title,
              placement: added.section.placement,
              added: true,
              stored: stored === true,
              paragraphs: printed?.blocks.length ?? 0,
              words: added.section.text.split(/\s+/u).filter(Boolean).length,
              order: added.order,
              next:
                '`save` writes it to the book file; `proof` gives the page it opens on. ' +
                `\`section ${added.section.sectionId} --from <file>\` replaces its text.`
            }
          },
          [REPO, asked, raw]
        )
      }
      if (argv[0] === 'drop') {
        const { sectionId } = sectionDropOptions(argv.slice(1))
        return page.evaluate(
          async ([repo, sectionId]) => {
            const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
            const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
            const project = await import(`/@fs${repo}/src/core/project/index.ts`)
            const newest = await window.__pdbfPickBook(runStore)
            if (!newest) throw new Error('No book on this device.')
            const run = await runStore.loadRun(newest.key)
            if (!run) throw new Error('That book has no reading stored here.')

            const dropped = editsMod.dropSection(run.edits ?? [], sectionId)
            if (!dropped.ok) throw new Error(`${dropped.why} Nothing was removed.`)
            const next = project.createSavedRun({
              ...run,
              images: new Map(run.images.map((i) => [i.id, i.bytes])),
              savedAt: new Date().toISOString(),
              edits: dropped.edits
            })
            const stored = await runStore.saveRun(next)
            return {
              sectionId,
              title: dropped.section.title,
              placement: dropped.section.placement,
              removed: true,
              stored: stored === true,
              words: String(dropped.section.text ?? '')
                .split(/\s+/u)
                .filter(Boolean).length,
              order: dropped.order,
              next: '`save` writes the change to the book file.'
            }
          },
          [REPO, sectionId]
        )
      }
      const asked = sectionAmendOptions(argv)
      // Read as `section add` reads its file, and set the same way (core's
      // `sectionFromFile`), so a piece lands alike whichever verb lands it.
      const replacement =
        asked.from !== null ? await readSectionFile(resolve(REPO, asked.from), asked.from) : null

      return page.evaluate(
        async ([repo, asked, replacement]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const editsMod = await import(`/@fs${repo}/src/core/edits/index.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')

          const { sectionId, was, now } = asked
          if (sectionId === null) {
            // The front matter first, then the back, each in the order it
            // prints: the order a reader meets them.
            return {
              order: 'front matter, then back matter, each in the order it prints',
              sections: editsMod.listSections(run.edits ?? []).map((s) => ({
                sectionId: s.sectionId,
                title: s.title,
                placement: s.placement,
                words: String(s.text ?? '')
                  .split(/\s+/u)
                  .filter(Boolean).length
              }))
            }
          }
          const sections = (run.edits ?? []).filter((e) => e.kind === 'section')
          const found = sections.find((s) => s.sectionId === sectionId)
          if (!found) {
            throw new Error(
              `No section \`${sectionId}\`. There is: ${sections.map((s) => s.sectionId).join(', ') || 'none'}`
            )
          }

          let text = null
          if (replacement !== null) {
            const read = editsMod.sectionFromFile(replacement, { lines: asked.lines })
            if (!read.ok) throw new Error(`${read.why} Nothing was changed.`)
            text = read.text
          } else {
            const parts = String(found.text ?? '').split(was)
            if (parts.length === 1) {
              throw new Error(`\`${was}\` is not in the ${sectionId}. Nothing was changed.`)
            }
            if (parts.length > 2) {
              throw new Error(
                `\`${was}\` appears ${parts.length - 1} times in the ${sectionId}. ` +
                  'Give the whole section with `--from` instead.'
              )
            }
            text = parts.join(now)
          }
          if (text === found.text) {
            return { sectionId, changed: false, why: 'That is what it already says.' }
          }

          const edits = editsMod.withEdit(run.edits ?? [], { ...found, text })
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            edits
          })
          const stored = await runStore.saveRun(next)
          return {
            sectionId,
            title: found.title,
            changed: true,
            stored: stored === true,
            wordsBefore: String(found.text ?? '')
              .split(/\s+/u)
              .filter(Boolean).length,
            wordsAfter: text.split(/\s+/u).filter(Boolean).length,
            next: 'The Markdown on the shelf is a mirror: update it to match.'
          }
        },
        [REPO, asked, replacement]
      )
    },

    /**
     * Record what the editor decided about a query.
     *
     * The other half of a channel that was, until now, one-way: the question
     * reached a file on the shelf and the answer reached a chat session, which
     * is the one place it must not live. A ruling made in conversation and
     * nowhere else means the next session raises the same question, and the
     * introduction has to be told from memory what the edition decided.
     *
     * ```
     * rule 12 radioative corrected radioactive "A plain compositor's slip." mention
     * rule 8 "the centre" as-printed - "Keep the mixed spelling."
     * rule standing "British/American spelling" noted - "..." covers:centre,colors
     * ```
     *
     * The `correction` argument is `-` for anything but `corrected`, and it is
     * the one field a *query* is forbidden to have — a ruling is the answer, so
     * it may carry one.
     */
    /**
     * What the reader would answer, written where the gate can offer it.
     *
     * The editor's instruction, in his words: the reader has a sense of the
     * right answer most of the time and is thinking about it anyway, so taking
     * it should cost a tap rather than a paragraph of dictation. A proposal is
     * **not** a ruling and this verb cannot make one — `@core/queries/proposals`
     * holds the four properties that keep a menu a menu, and the one this verb
     * is responsible for is that nothing it writes has any effect on the book
     * until a person picks it at the gate.
     *
     * A file rather than a command line, because the unit is a sitting: fifty
     * nine queries typed one `rule`-shaped command at a time is the dictation
     * this exists to remove. The file is an array of
     * `{ leaf, quote, decision, correction?, because }`.
     *
     * Three refusals, each because the alternative is silent. A proposal whose
     * words match no query raised on that leaf reaches nothing and looks
     * exactly like one that does. A proposal on a query the editor has already
     * ruled on is an option on a screen nobody will see. And `corrected` with
     * no wording, or anything with no reasoning, is a dead choice —
     * `usableProposals` drops both at the gate and `parseProposals` drops them
     * off the record, so writing one is writing something that will vanish
     * without a word.
     *
     * `propose <file.json> [--by "<who>"] [--replace]` — `--replace` clears
     * this book's existing proposals first, which is what a session that has
     * re-read the whole sheet wants; without it the file is folded in, each
     * query's proposals replaced by the ones the file gives for it.
     */
    propose: async ([file, ...flags]) => {
      if (!file) throw new Error('propose <file.json> [--by "<who>"] [--replace]')
      const by = flags.find((f) => f.startsWith('--by='))?.slice('--by='.length) ?? ''
      const replace = flags.includes('--replace')
      const raw = readJsonSync(resolve(file))
      const given = Array.isArray(raw) ? raw : Array.isArray(raw?.proposals) ? raw.proposals : null
      if (!given) throw new Error('That file is not an array of proposals.')
      const proposals = given.map((p) => ({
        pageIndex: typeof p.leaf === 'number' ? p.leaf : p.pageIndex,
        quote: String(p.quote ?? ''),
        decision: String(p.decision ?? ''),
        ...(p.correction ? { correction: String(p.correction) } : {}),
        because: String(p.because ?? ''),
        ...(by || p.by ? { by: String(p.by ?? by) } : {}),
        proposedOn: new Date().toISOString().slice(0, 10)
      }))
      return page.evaluate(
        async ([repo, incoming, clear]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const queriesMod = await import(`/@fs${repo}/src/core/queries/index.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')

          const raised = queriesMod.collectQueries(run.transcriptions)
          const waiting = queriesMod.outstanding(raised, run.rulings ?? [])
          const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

          const taken = []
          const refused = []
          for (const p of incoming) {
            const asked = raised.find((q) => q.pageIndex === p.pageIndex && same(q.quote, p.quote))
            if (!asked) {
              refused.push({ ...p, why: 'no query was raised on that leaf with those words' })
              continue
            }
            if (!waiting.some((q) => q.pageIndex === p.pageIndex && same(q.quote, p.quote))) {
              refused.push({ ...p, why: 'that query has already been ruled on' })
              continue
            }
            if (!['as-printed', 'corrected', 'noted'].includes(p.decision)) {
              refused.push({ ...p, why: `\`${p.decision}\` is not a decision` })
              continue
            }
            if (p.decision === 'corrected' && !(p.correction ?? '').trim()) {
              refused.push({ ...p, why: 'a corrected proposal has to say what it should read' })
              continue
            }
            if (!p.because.trim()) {
              refused.push({ ...p, why: 'a proposal with no reasoning asks for trust' })
              continue
            }
            taken.push(p)
          }

          // Folded in per query: the ones this file gives for a query replace
          // whatever that query had, and every other query keeps its own. A
          // plain append would stack a re-read sitting's answers on top of the
          // first sitting's and push the good ones past MAX_PROPOSALS, where
          // the editor would never see them.
          const touched = new Set(taken.map((p) => `${p.pageIndex}\u0000${p.quote.toLowerCase()}`))
          const kept = clear
            ? []
            : (run.proposals ?? []).filter(
                (p) => !touched.has(`${p.pageIndex}\u0000${p.quote.toLowerCase()}`)
              )
          const proposals = [...kept, ...taken]
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            proposals
          })
          const stored = await runStore.saveRun(next)
          // What the gate will actually show, counted through the same
          // function that builds the options — a number measured anywhere else
          // is a number about a different screen.
          const offered = waiting.filter(
            (q) => queriesMod.usableProposals(queriesMod.proposalsFor(q, proposals)).length > 0
          ).length
          return {
            taken: taken.length,
            refused,
            proposals: proposals.length,
            queriesWaiting: waiting.length,
            queriesWithAnOption: offered,
            stored: stored === true,
            next:
              'Run `save` to write them into the book file, then `queries` to write ' +
              '`proposals.md` beside it, and push.'
          }
        },
        [REPO, proposals, replace]
      )
    },

    rule: async ([leaf, quote, decision, correction = '-', because = '', ...flags]) => {
      if (!quote || !decision) {
        throw new Error(
          'rule <leaf|standing> <quote> <as-printed|corrected|noted> [correction|-] ' +
            '[why] [mention] [covers:a,b] [kind:inconsistent]'
        )
      }
      const kind = flags.find((f) => f.startsWith('kind:'))?.slice('kind:'.length)
      if (kind && !['printers-error', 'inconsistent', 'unclear'].includes(kind)) {
        throw new Error(`\`${kind}\` is not a kind of query.`)
      }
      const covers = flags
        .filter((f) => f.startsWith('covers:'))
        .flatMap((f) =>
          f
            .slice('covers:'.length)
            .split(',')
            .map((c) => c.trim())
        )
        .filter(Boolean)
      const ruling = {
        pageIndex: leaf === 'standing' ? null : Number(leaf),
        quote,
        decision,
        correction: correction === '-' ? undefined : correction,
        because: because || undefined,
        covers: covers.length > 0 ? covers : undefined,
        kind: kind || undefined,
        mention: flags.includes('mention'),
        decidedOn: new Date().toISOString().slice(0, 10)
      }
      if (ruling.pageIndex !== null && !Number.isInteger(ruling.pageIndex)) {
        throw new Error(`\`${leaf}\` is not a leaf number, and not \`standing\`.`)
      }
      // Checked here rather than left to `parseRulings`, which drops what it
      // does not recognise: a ruling silently discarded on the next reload
      // looks exactly like one that was never made.
      if (!['as-printed', 'corrected', 'noted'].includes(decision)) {
        throw new Error(`\`${decision}\` is not a decision. Use as-printed, corrected or noted.`)
      }
      if (decision === 'corrected' && !ruling.correction) {
        throw new Error('A `corrected` ruling has to say what the page should read.')
      }
      return page.evaluate(
        async ([repo, proposed]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const queriesMod = await import(`/@fs${repo}/src/core/queries/index.ts`)
          const project = await import(`/@fs${repo}/src/core/project/index.ts`)
          const newest = await window.__pdbfPickBook(runStore)
          if (!newest) throw new Error('No book on this device.')
          const run = await runStore.loadRun(newest.key)
          if (!run) throw new Error('That book has no reading stored here.')

          const raised = queriesMod.collectQueries(run.transcriptions)
          // The kind comes off the *question* rather than the command line: a
          // ruling that named a kind of its own could disagree with the query
          // it answers, and a ruling that matches nothing settles nothing
          // while looking exactly like one that does.
          const asked = raised.find(
            (q) =>
              q.pageIndex === proposed.pageIndex &&
              q.quote.trim().toLowerCase() === proposed.quote.trim().toLowerCase()
          )
          // A standing ruling has no one question to take it from, so it takes
          // it from the questions its `covers` actually reach. Refused rather
          // than guessed when they reach none or disagree — a standing ruling
          // filed under a kind nothing asked about is a decision that has been
          // made and will be asked for again.
          const covered =
            proposed.pageIndex !== null
              ? []
              : [
                  ...new Set(
                    raised
                      .filter((q) =>
                        (proposed.covers ?? []).some(
                          (c) => c.trim() && q.quote.toLowerCase().includes(c.toLowerCase())
                        )
                      )
                      .map((q) => q.kind)
                  )
                ]
          const kind = asked?.kind ?? proposed.kind ?? (covered.length === 1 ? covered[0] : null)
          if (!kind) {
            throw new Error(
              proposed.pageIndex === null
                ? `Nothing this covers is a single kind of query (${covered.join(', ') || 'none matched'}). ` +
                    'Say which with `kind:printers-error`, `kind:inconsistent` or `kind:unclear`.'
                : `No query was raised on leaf ${proposed.pageIndex} with those words. ` +
                    'Say which kind this is with `kind:...`, or check the quote against `queries`.'
            )
          }
          const ruling = { ...proposed, kind }
          for (const key of Object.keys(ruling)) {
            if (ruling[key] === undefined) delete ruling[key]
          }

          // Replace rather than append when the same thing is ruled on twice:
          // two rulings on one query is a file that says the edition decided
          // two things, and nothing downstream could pick.
          const kept = (run.rulings ?? []).filter(
            (r) =>
              !(
                r.pageIndex === ruling.pageIndex &&
                r.quote.trim().toLowerCase() === ruling.quote.trim().toLowerCase()
              )
          )
          const rulings = [...kept, ruling]
          const next = project.createSavedRun({
            ...run,
            images: new Map(run.images.map((i) => [i.id, i.bytes])),
            savedAt: new Date().toISOString(),
            rulings
          })
          const saved = await runStore.saveRun(next)
          const waiting = queriesMod.outstanding(raised, rulings)
          return {
            recorded: ruling,
            matchedAQuery: Boolean(asked),
            rulings: rulings.length,
            replaced: kept.length !== (run.rulings ?? []).length,
            waiting: waiting.length,
            stored: saved === true,
            savedAt: next.savedAt,
            next: 'Run `queries` to rewrite both sheets, then `save` to push them.'
          }
        },
        [REPO, ruling]
      )
    },

    /**
     * Every reading on this device, and a way to drop one.
     *
     * `transcribe` can write a run, so something has to be able to unwrite one:
     * a batch landed against a mistyped file, or a run stranded under a key
     * nothing will look up again, otherwise sits in the store forever and — far
     * worse — is what `listRuns()` hands back as "the newest", which is how
     * every other verb here finds the book. A stray run does not sit quietly
     * beside the real one; it *replaces* it for anything sorting by date.
     *
     * Named rather than matched: dropping a reading is the one destructive
     * thing this driver does, and the transcription is the half of the work
     * that costs money.
     */
    runs: async ([action, which]) => {
      return page.evaluate(
        async ([repo, verb, target]) => {
          const runStore = await import(`/@fs${repo}/src/platform/browser/run-store.ts`)
          const summaries = (await runStore.listRuns()).sort((a, b) =>
            b.savedAt.localeCompare(a.savedAt)
          )
          // Only what a summary actually carries. It has no count of leaves
          // read — `pageCount` is how long the book is — so there is no
          // "transcribed" here to report, and standing one up out of
          // `pageCount` would have every partial reading on the device
          // announcing itself as finished.
          const shown = summaries.map((r, i) => ({
            at: i,
            key: r.key,
            fileName: r.fileName,
            pageCount: r.pageCount,
            complete: r.complete,
            failedPages: r.failedPages,
            savedAt: r.savedAt
          }))
          if (verb !== 'drop') return { runs: shown, newest: shown[0]?.fileName ?? null }
          const at = Number(target)
          const chosen = shown[at]
          if (!chosen) throw new Error(`No run at ${target}. Run \`runs\` to see them.`)
          await runStore.deleteRun(chosen.key)
          return { dropped: chosen, left: shown.length - 1 }
        },
        [REPO, action ?? 'list', which]
      )
    },

    /** What the stubbed repository holds, so a push can be checked. */
    repo: () => ({
      files: [...repoFiles.keys()].sort(),
      bytes: Object.fromEntries(
        [...repoFiles.entries()].map(([k, v]) => [k, Buffer.from(v, 'base64').length])
      )
    }),

    goto: async ([url = URL_BASE]) => {
      await page.goto(url.startsWith('http') ? url : `${URL_BASE}${url}`, {
        waitUntil: 'networkidle'
      })
      return { at: page.url() }
    },

    /** Whatever the page has complained about since it loaded. */
    errors: () => ({ errors }),

    quit: () => ({ closing: true })
  }

  const server = createServer((req, res) => {
    // Bytes for the page, over HTTP rather than through the debug protocol.
    //
    // Playwright's `setInputFiles` and a base64 argument to `page.evaluate`
    // both carry the whole file across CDP as text, a third larger again, and
    // the tab dies somewhere between 32 MB and 110 MB — measured, on a fresh
    // browser, both ways. A scanned volume of Isis Unveiled is 357 MB. The
    // *page* holds that comfortably: fetching it and taking a full copy
    // besides, 714 MB in all, was measured to work. So the file arrives the
    // way any other resource does, and the protocol carries only the URL.
    if (req.method === 'GET' && req.url.startsWith('/file?')) {
      const wanted = new URL(req.url, 'http://127.0.0.1').searchParams.get('path')
      try {
        const meta = statSync(wanted)
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Length': meta.size,
          'Access-Control-Allow-Origin': '*'
        })
        createReadStream(wanted).pipe(res)
      } catch (err) {
        res.writeHead(404, { 'Access-Control-Allow-Origin': '*' })
        res.end(String(err))
      }
      return
    }
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      void (async () => {
        try {
          const { verb, args = [] } = JSON.parse(body || '{}')
          const handler = handlers[verb]
          if (!handler) {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            res.end(
              JSON.stringify({
                error: `No such verb “${verb}”. Try: ${Object.keys(handlers)
                  .filter((v) => !v.startsWith('_'))
                  .join(', ')}`
              })
            )
            return
          }
          const result = await handler(args)
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify(result, null, 2))
          if (verb === 'quit') {
            server.close()
            await browser.close()
            process.exit(0)
          }
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
        }
      })()
    })
  })

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`driving ${URL_BASE} — commands on ${PORT}`)
    console.log(`  node scripts/drive.mjs open`)
    console.log(`  node scripts/drive.mjs state`)
  })
}

# Frontend

The party site and the studio, as two Next.js apps that share one package.

```
apps/web/          the party site, published at /
apps/studio/       the studio, published at /studio/ without its converter
packages/shared/   song sheets, search, line-up, stage drawing, styles, pictures
run.mjs            starts both apps and the converter
publish.mjs        builds the public site into ../_site/
```

## Run it on this computer

Once, and again after an update:

```bash
npm ci
```

Then, from this folder:

```bash
npm start
```

The party is at <http://localhost:4173> and the studio at
<http://localhost:4174>. <kbd>Ctrl</kbd><kbd>C</kbd> stops everything. While
changing the code, `npm run dev` shows each change as you save it. `PORT` and
`STUDIO_PORT` in front use other ports.

Party keys: <kbd>Space</kbd> play or pause, <kbd>N</kbd> next singer,
<kbd>F</kbd> full screen.

The studio needs `../backend/setup.sh` to have been run. Without it the party
still works, and the studio page says what to do.

## Publish

```bash
npm run publish:site
```

This builds both apps into plain files in `../_site/`, the party at `/` and the
studio at `/studio/`. They hold only the songs in `../songs/` that have a track
and permission.

Nothing runs behind the public studio (`apps/studio/lib/published.ts`), so there:

- **Request a song** takes the place of **Add song**.
- It opens the published songs. **Save** keeps changes in that browser, and
  **More** downloads the song sheet or goes back to the published words.
- **Send it in** sends those changes to GitHub. See [Help with words and timing](#help-with-words-and-timing).
- Videos, pictures and subtitle files are left out.

The address comes from `GITHUB_REPOSITORY`, or from
`BASE_PATH` (`/` for a domain of your own). `npm run check:songs` checks the
songs without building.

## Getting around

The logo always goes home, to the songbook and the playlist. In the studio it goes
back to the party, saving first. **Go back** on a request, **Back to songs** on the
countdown or a song, and the browser's Back button do the same. A song that was on goes back to
the front of the playlist.

## Line-up

Add who's singing with the **Line-up** button in the header, or type a new name while
adding a song. The names stay in that browser for 12 hours after the last change
to them (`SINGER_HOURS` in `packages/shared/lineup.js`). A new song starts
with **Everyone** chosen.

## Put it on GitHub

Push the whole `mike-eka` folder to a repository, then once:

```bash
./frontend/tools/setup-github.sh owner/repo
```

It makes the labels, lets Actions open pull requests, turns on GitHub Pages and
creates the Audio inbox. Pages is free for public repositories.

## How a song gets in

1. Someone uses **Request a song** on the site. GitHub opens with a filled-in issue.
   The original artist, cover artist, lyrics and chords are optional. Lyrics or
   chords too long for a link get a **Copy** button to paste them in on GitHub.
   The form is `.github/ISSUE_TEMPLATE/song-request.yml`. Its ids and labels must match
   `packages/shared/requests.js` and `.github/scripts/new-song.mjs`.
2. A maintainer puts a recording they're allowed to use in the **Audio inbox**
   (Releases, then edit the draft), named after the request: `12.mp3` for #12.
3. They add the `accepted` label to the issue.
4. A pull request opens for the song, with any lyrics and chords from the request
   in its song sheet, and CI strips the vocals and adds the track.
5. They fill in `permission` in `songs/<id>/song.json`, and merge. It has to cover
   the words too, because the site shows them.
6. If the words or times are missing, visitors can help. To do it before merging,
   open the pull request's branch on your computer and use the studio.

The site publishes a song only when it has a track and a `permission` note. If the recording wasn't in the inbox in time, add it and put
the `convert` label on the pull request.

If someone other than the original singer is singing, add `"cover": "Their name"`.

`tags` can be any of `party`, `slow` and `duet`.

## Help with words and timing

A published song with missing words or times has a **Help needed** flag in the
songbook. It can still be sung: until every line is timed, all its words show on one
page to scroll, by hand or with **Auto-scroll**. Any song's words can be fixed the same way:

1. A visitor opens the song and follows the link to the studio, where they fix the
   words or tap the times.
2. **Send it in** opens a filled-in GitHub issue for them to submit. Long songs are
   packed into a code so they fit in the link. The form is
   `.github/ISSUE_TEMPLATE/song-fix.yml`. Its ids and labels must match
   `packages/shared/requests.js` and `.github/scripts/fix-song.mjs`.
3. Submitting it opens a pull request with the new words, credited to them, so the
   changes can be read line by line (`.github/workflows/fix.yml`). Only the lines of a
   song that's already published can change this way.
4. A maintainer merges it, and the site updates. The flag goes once every line is timed.

## Size

A four-minute track is about 5 MB and GitHub Pages allows 1 GB, so there is room
for roughly 200 songs.

## How it fits together

- On this computer, the studio page only talks to its own server, which passes `/api/` on to the
  Python converter after checking that the request came from the studio page.
- Files named `*.local.ts` are routes that exist only on this computer.
- Each app keeps its state in one object and redraws when an action calls
  `draw()` (`packages/shared/store.ts`). Lyrics and the waveform change many
  times a second, so they're drawn straight into the page.

## Tests

```bash
npm test
```

```bash
npm run typecheck
```

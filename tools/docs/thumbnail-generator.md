# Thumbnail Studio

## Choose a post layout

For an X graphic, pick the layout before browsing character recipes. All
four chart types use **Posts → Data report**. A collection can have zero
report recipes and still support charts.

| What the reader needs | Layout | Starting point |
| --- | --- | --- |
| Counts by category | `report` | `horizontal` bars in [report.json](https://github.com/whykusanagi/site/blob/main/tools/thumbnail-generator/studio/posts/report.json) |
| Columns or a trend | `report` | `vertical` or `line` in the same example |
| Two periods with signed changes | `report` | `comparison` in [night.json](https://github.com/whykusanagi/site/blob/main/tools/thumbnail-generator/studio/posts/night.json) |
| Named credits | `thanks` | [example.json](https://github.com/whykusanagi/site/blob/main/tools/thumbnail-generator/studio/posts/example.json) |
| Character announcement | `panel`, `stack`, `vertical`, `closeup`, `chopped`, `thirst` | Choose the composition first. The `vertical` poster rotates text. |

## Single graphics

Open [Graphics](https://whykusanagi.xyz/tools/thumbnail-generator/studio/#graphics)
for a standalone draft. Choose a format, edit the example and use **Feed size**
to check legibility. **Load JSON** reopens a saved graphic. **Draft ZIP** includes
the PNG, editable JSON, caption, alt text and review receipt.

| Format | Output | CLI example |
| --- | --- | --- |
| X guide | 1080 × 1350 with four automatically numbered steps and a literal code block in step 3 | `guide` |
| YouTube thumbnail | 1920 × 1080 without a calendar date | `thumbnail` |
| YAP article preview | 1200 × 630 with a two-line headline option | `yap` |
| Discord message card | 1080 × 320 with a portrait, label, headline and status line | `discord-card` |
| Discord server banner | 1920 × 1080 without text and with room for the server name | `discord` |
| X comparison | 1080 × 1350 with a Queen header and two sets of paired bars | `comparison` |

The comparison template opens in [Post Studio](https://whykusanagi.xyz/tools/thumbnail-generator/studio/posts/#comparison).
Use **Load draft** there for `studio-post/1`. Use Graphics for `studio-graphic/1`.
Keep each step title free of numbering. Preserve code literally and use one string per line.
For a server banner, follow [Discord’s recommendations](https://support.discord.com/hc/en-us/articles/360028716472-Server-Banners).

From the site checkout, use Node 22 or later to discover formats and save an
example in a new file in your private working directory.

```sh
npm run --silent studio:draft -- --capabilities
npm run --silent studio:draft -- --graphic-schema
npm run --silent studio:draft -- --example guide > ../private/guide.json
```

Replace the sample copy. Install dependencies with `npm ci --include=dev`.
For guides and Discord message cards run `npx playwright install chromium`.
Other formats use Chrome. Compare each line to the approved copy, including
the plain text on both sides of styled words.

```sh
npm run --silent studio:draft -- --preview ../private/guide.json ../private/guide.png
```

To test against the live website, supply `THUMBNAIL_STUDIO_PASSWORD` privately
in the environment and run the command below from the checkout. It opens
the production Studio in a fresh browser session. Unzip the result and verify
the PNG against the SHA-256 in `receipt.json`. Keep the state `needs_review`.

```sh
npm run --silent studio:draft -- ../private/guide.json ../private/guide.zip
```

Offline previews support built-in standalone artwork and fresh pink reports
with Queen or seal artwork. The hosted catalog, pinned drafts and ZIP export
require a session. See [Agent quick start](#agent-quick-start).

Use `npm run studio:verify -- ../private/references` to replay a folder of
matching JSON and PNG pairs in a fresh browser per image. It reports changed
pixels and exits with an error on any difference. Save chosen references
outside the public checkout and keep the browser and fonts consistent.

## Discord message cards

In **Graphics → Discord · Message card**, choose a rotation slot. Each slot
keeps its own edits while the tab is open. Edit the series label, headline
and status. Studio adds **CELESTE /** before the label. Check the face and
copy at feed size, then save one PNG and draft ZIP per slot. The bot adds
the message and buttons separately.

Choose slots 1–3 for `nikke`, `bd2`, `lostsword`, `bluearchive`, `promilia`,
`silverpalace` or `gacha`. Choose slots 1–2 for `live` and `schedule`.
The browser API lists complete examples in
`api.postCapabilities().graphics['discord-card'].cards`.

```sh
npm run --silent studio:draft -- --example discord-card live-1 > ../private/live.json
npm run --silent studio:draft -- --preview ../private/live.json ../private/live.png
npm run --silent studio:draft -- ../private/live.json ../private/live.zip
```

Examples use built-in portraits. For a specific face, choose **Local headshot**
and select a transparent square PNG or WebP. The draft stores its SHA-256 ID.
Keep the original privately and select it again when reopening the draft,
or append its filename to the preview or export command. The CLI uses Chrome
for custom portraits in `nikke-1` and `lostsword-1` to match those original
exports. Other message cards use bundled Chromium.

## Open Studio

[Open Thumbnail Studio](https://whykusanagi.xyz/tools/thumbnail-generator/studio/) and enter the shared password.

The old generator links now open the studio without applying the old settings.
To restore an exported week, add the original stills in **Hero library**, then
use **Import JSON** to load the saved schedule.

The [automation guide](https://whykusanagi.xyz/tools/thumbnail-generator/studio/contract.txt)
includes the current schedule format, image requirements and a working export example.

## Kuroki artwork

In **Hero library**, set **Filter collection** to **Kuroki**. Pick an outfit
and choose **full** for a full-length shot or **bust** for a portrait.

In **Posts**, choose **Kuroki** under **Character**, then select an outfit and
pose. For a data report, choose **Custom portrait from library** under
**Header artwork** first. Kuroki uses custom layouts without a starting recipe.

## Data reports

Open **Posts → Data report** for a 4:5 graphic. Choose the seal, the Studio
portrait or a library pose. Edit the sample charts on the left and the
headline, metrics and source on the right. Each numbered tab selects a chart.
Choose horizontal bars, vertical bars, a line or comparison bars. **Move up** changes the chart order. Use a short label for each
point and the optional detail for a second figure or a unit.

Use **Load draft** to open a [sample report](https://whykusanagi.xyz/tools/thumbnail-generator/studio/posts/report.json)
or your own [post JSON](https://whykusanagi.xyz/tools/thumbnail-generator/studio/posts/schema.json).
Review the caption, alt text and chart values before exporting. **Draft ZIP**
includes the PNG, editable draft, caption, alt text and receipt.

## End-of-night posts

Open [End-of-night charts](https://whykusanagi.xyz/tools/thumbnail-generator/studio/posts/#night)
after unlocking Studio. The sample compares two streams, plots viewers
over time, and shows raids, gifted subs and bits. Replace all sample data.
Use **Thank you** for individual credits on a separate card.

## Agent quick start

Any agent can prepare a draft using the [post schema](https://github.com/whykusanagi/site/blob/main/tools/thumbnail-generator/studio/posts/schema.json),
[chart example](https://github.com/whykusanagi/site/blob/main/tools/thumbnail-generator/studio/posts/report.json)
and [stream example](https://github.com/whykusanagi/site/blob/main/tools/thumbnail-generator/studio/posts/night.json).
The [full contract](https://github.com/whykusanagi/site/blob/main/tools/thumbnail-generator/studio/contract.txt)
covers validation, rendering and review. Hosted exports require a session.

```json
{
  "version": "studio-post/1",
  "layout": "report",
  "model": "queen",
  "seed": 42,
  "headline": "Tonight’s highlights",
  "report": {
    "artwork": "queen",
    "charts": [{
      "type": "comparison",
      "title": "Stream recap",
      "previousLabel": "Last time",
      "currentLabel": "Tonight",
      "points": [
        { "label": "Peak viewers", "previous": 200, "value": 240 },
        { "label": "New followers", "previous": 28, "value": 24 }
      ]
    }]
  }
}
```

Supply one to three charts, each with a title and up to eight ordered points.

| Type | Point fields | Use |
| --- | --- | --- |
| `horizontal` | `label`, nonnegative `value`, optional `detail` | Compare categories |
| `vertical` | Same as horizontal | Show counts per interval |
| `line` | `label`, numeric `value`, optional `detail` | Plot at least two equally spaced observations |
| `comparison` | `label`, integer `previous` and `value` | Compare two nonnegative counts and calculate their difference |

For paired bars, name both periods on the chart. Use single bars when the
prior count is unknown. Keep source data private and validate every total.
Open the unlocked Studio root and use the following browser module calls
with the draft object as `input`.

```js
const api = await import('./api.js')
const capabilities = api.postCapabilities()
const draft = api.resolvePost(input, await api.postCatalog())
const { canvas, issues, flags } = await api.previewPost(draft)
if (issues.length) throw Error(issues.join(' · '))
const { archive, receipt, post, png } = await api.renderDraft(draft)
```

For a file-based run from the site checkout, set
`THUMBNAIL_STUDIO_PASSWORD` privately and run
`npm run studio:draft -- ../private/night.json ../private/night.zip`.
Use a new destination. Check the image, flags, caption and alt text and
keep the ZIP private for review. Rendering does not publish anything.

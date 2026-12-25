# Thumbnail Studio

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
covers validation, rendering and review. Studio requires a session to render.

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

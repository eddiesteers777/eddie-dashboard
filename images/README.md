# Site photos

Upload photos into this folder with these exact filenames (lowercase, `.jpg`). Each one shows up on the site automatically; until then, that spot shows a styled placeholder.

| Filename | Where it appears | Best shape |
|---|---|---|
| `eddie-portrait.jpg` | Home "Your coach" and the About page | Square, a clear headshot or upper-body shot |
| `soccer-one-on-one.jpg` | Home, Soccer, About, Get started: one-on-one | Landscape (3:2) |
| `soccer-small-group.jpg` | Home, Soccer, About: small group | Landscape (3:2) |
| `soccer-sunset.jpg` | Home, "Work to take home" | Square |
| `soccer-line.jpg` | Soccer page, behind the headline | Landscape (16:9) |
| `soccer-field.jpg` | Contact page, behind the form | Landscape (16:9) |
| `hero-field.jpg` | Home, the film at the top | Landscape (16:9) |
| `offer-online-coaching.jpg` | Running and strength page, Free tools | Landscape (16:10) |
| `offer-running-strength.jpg`, `offer-soccer-group.jpg`, `eddie-hero.jpg` | Free tools, photo cards above the footer | Landscape |

Photos are cropped to fit automatically, so keep the subject near the center. Around 1600px on the long side is plenty. Phone photos are fine, but large originals slow the page down.

After adding or replacing one, run `python3 scripts/build-images.py` and then `npm run manifest`.

## Where the free ones came from

All free to use on a business site, no credit required: `hero-field` Pexels 27307529, `soccer-one-on-one` Pexels 7187841 (RDNE Stock project), `soccer-small-group` Pexels 30585239 (Franco Monsalvo, crest on the ball softened), `soccer-sunset` Pexels 32709247 (Talha Resitoglu), `soccer-line` Pexels 12585829 (BOOM Photography), `soccer-field` Unsplash kgObV4clRF0 (Amina). `eddie-portrait` is Eddie's own.
